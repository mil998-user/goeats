import { billingIdentity, isPassportNumber, normalizePassport } from "../../utils/identity";
import { getEffectivePrice, isPromoComplete } from "../../utils/promotions";
import { hasPlus } from "../../utils/plus";
import { claimOrderKey, DUPLICATE_ORDER_MESSAGE, itemsSignature, releaseOrderKey } from "../../utils/orderDedup";
import { Request, Response, NextFunction } from "express";
import { prisma } from "../../config/database";
import { SHOPPERS } from "../../utils/shoppers";
import { OrderType, OrderStatus, OrderItemStatus, Prisma, Role } from "@prisma/client";
import { NotificationService } from "../notifications/notification.service";
import { ADDRESS_TOO_LONG_MESSAGE, buildDeliveryText, isValidCedula, isValidPhone, parseAmount, readCustomerName, roundMoney } from "../../utils/validation";
import { canEditOrder, getCancelError, getStatusChangeError, hideDeliveryPin, isOrderPaid, waitsForAcceptance } from "../../utils/orderRules";
import { CANCEL_REASON_MESSAGE, cancelOrderAndNotify, readCancelReason } from "./orderCancel";
import { getGroupNumbers, lockOpenBills, OPEN_TABLE_STATUSES, readForTable, releaseTable, resolveOrderTable, tableName, tableNumbers, tableWithGroup } from "../../utils/tables";
import { notifyDeliveryBoard } from "../../config/realtime";
import { closeOrder, lockRestaurant } from "../sales/closeOrder";
import { getActiveDeliveryRate } from "../delivery/delivery.controller";
import { chooseDish, dishFields, isForAdults } from "../../utils/choiceLists";
import { keepChoices, parseChoices, stringifyChoices } from "../../utils/dishOptions";
import { addMoveTicket, announceTickets, syncKitchenTicket } from "../kitchen/kitchenTickets";
import { checkDailyLimits } from "../../utils/dailyLimit";
import { readItemComments, readOrderNote, splitTakeAway } from "../../utils/takeAway";


export async function createOrder(req: Request, res: Response, next: NextFunction) {
  let orderKey: string | null = null;
  try {
    const restaurantId = req.restaurantId;
    const userId = req.user?.userId;

    if (!restaurantId || !userId) {
      return res.status(400).json({ success: false, message: "Restaurant context and user auth required" });
    }

    const { type, tableId, customerName, comments, items, deliveryAddress, deliveryReference, deliveryObservation, deliveryPhone, shippingCost } = req.body;

    if (!type || !customerName || !Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: "Type, customerName, and non-empty items are required" });
    }

    if (!Object.values(OrderType).includes(type)) {
      return res.status(400).json({ success: false, message: "Invalid order type" });
    }

    // The waiter only serves tables: take-away and delivery are for the cashier (bosses, 17 nov)
    if (req.user?.role === Role.MOZO && (type !== OrderType.DINE_IN || !tableId)) {
      return res.status(403).json({ success: false, message: "El mesero solo toma pedidos de mesa. Elige una mesa." });
    }

    // A delivery entered by the staff without shipping uses the base rate: the driver lives on it
    const costEnvio =
      type === OrderType.DELIVERY ? parseAmount(shippingCost ?? (await getActiveDeliveryRate()).basePrice, { allowZero: true }) : 0;
    if (costEnvio === null || costEnvio > 20) {
      return res.status(400).json({ success: false, message: "Costo de envío no válido (de $0 a $20)" });
    }
    const cleanName = readCustomerName(customerName);
    if (!cleanName) {
      return res.status(400).json({ success: false, message: "Escribe el nombre del cliente (hasta 100 letras)." });
    }
    // A delivery taken by phone needs where to go and whom to call
    const deliveryText = type === OrderType.DELIVERY ? buildDeliveryText(deliveryAddress, deliveryReference, deliveryObservation) : null;
    if (type === OrderType.DELIVERY) {
      if (typeof deliveryAddress !== "string" || deliveryAddress.trim().length < 5 || !isValidPhone(deliveryPhone)) {
        return res.status(400).json({ success: false, message: "Para un domicilio escribe la dirección y un teléfono válido." });
      }
      if (!deliveryText) {
        return res.status(400).json({ success: false, message: ADDRESS_TOO_LONG_MESSAGE });
      }
    }

    const candidateKey = [restaurantId, userId, type, tableId ?? "-", cleanName.toLowerCase(), itemsSignature(items)].join("|");
    if (!claimOrderKey(candidateKey)) {
      return res.status(409).json({ success: false, message: DUPLICATE_ORDER_MESSAGE });
    }
    orderKey = candidateKey;

    // Restaurants that charge first leave table orders waiting for the register
    const settings = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { payBeforeEating: true } });
    const startStatus = type === OrderType.DINE_IN && settings?.payBeforeEating ? OrderStatus.PENDING : OrderStatus.PREPARING;

    // Only the cashier or owner can send part of a table order as take-away
    const canTakeAway = type === OrderType.DINE_IN && req.user?.role !== Role.MOZO;

    // Run transaction
    let ticketed = false;
    const order = await prisma.$transaction(async (tx) => {
      await checkDailyLimits(tx, items);

      // 1. Calculate total and validate items
      let calculatedTotal = 0;
      let needsId = false;
      const orderItemsData = [];

      for (const item of items) {
        const variantId = parseInt(item.variantId, 10);
        const quantity = Number(item.quantity);

        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) {
          throw new Error("La cantidad de cada plato debe ser de 1 a 99.");
        }

        const variant = await tx.menuItemVariant.findFirst({
          where: { id: variantId, menuItem: { isActive: true, category: { restaurantId } } },
          include: { menuItem: { select: dishFields } },
        });

        if (!variant) {
          throw new Error("Uno de los platos ya no está disponible. Actualiza el menú e inténtalo de nuevo.");
        }

        // The server charges the promotion while it lasts
        const chosen = await chooseDish(tx, restaurantId, variant, item.choices);
        needsId ||= isForAdults(variant, chosen.choices);
        const price = roundMoney(getEffectivePrice(variant) + chosen.extra);
        const subtotal = price * quantity;
        calculatedTotal += subtotal;

        orderItemsData.push({
          variantId,
          quantity,
          price,
          comments: readItemComments(item, canTakeAway),
          choices: stringifyChoices(chosen.choices),
          forTable: null as string | null,
          status: OrderItemStatus.PENDING,
        });
      }

      // 2. Dine-in table handling. A joined table sends the order to the main table of the group
      let orderTableId: number | null = null;
      if (type === OrderType.DINE_IN && tableId) {
        const parsedTableId = parseInt(tableId, 10);
        orderTableId = await resolveOrderTable(tx, parsedTableId, restaurantId);

        if (!orderTableId) {
          throw new Error(`Table ID ${parsedTableId} not found`);
        }

        const group = await getGroupNumbers(tx, orderTableId);
        if (group.length > 0) {
          // One bill for the group: a second waiter continues the one that is open
          const [bill] = await lockOpenBills(tx, [orderTableId], restaurantId);
          if (bill) throw new GroupBillError(bill.id);
          orderItemsData.forEach((item, index) => (item.forTable = readForTable(items[index].forTable, group)));
        }

        // Set table status to occupied
        await tx.table.update({
          where: { id: orderTableId },
          data: { status: "OCCUPIED" },
        });
      }

      // 3. Create the order
      const newOrder = await tx.order.create({
        data: {
          type,
          status: startStatus,
          tableId: orderTableId,
          mozoId: userId,
          customerName: cleanName,
          needsId,
          comments: readOrderNote(comments),
          shippingCost: costEnvio,
          shippingPaidToDriver: type === OrderType.DELIVERY,
          isPlusOrder: false,
          total: roundMoney(calculatedTotal + costEnvio),
          deliveryAddress: deliveryText?.address ?? null,
          deliveryObservation: deliveryText?.observation ?? null,
          deliveryPhone: type === OrderType.DELIVERY || type === OrderType.TAKEOUT ? (typeof deliveryPhone === "string" && deliveryPhone.trim() ? deliveryPhone.trim().slice(0, 20) : null) : null,
          restaurantId,
          items: {
            create: orderItemsData,
          },
        },
        include: {
          items: {
            include: {
              variant: {
                include: { menuItem: true },
              },
            },
          },
          table: tableWithGroup,
          mozo: {
            select: { id: true, name: true, role: true },
          },
        },
      });

      ticketed = await syncKitchenTicket(tx, newOrder.id, { isNew: true });
      return newOrder;
    });

    // Send real-time Socket notification to kitchen and cashiers
    const io = req.app.get("io");
    if (io) {
      notifyDeliveryBoard(io);
      io.to(`restaurant-${restaurantId}`).emit("new-order", hideDeliveryPin(order));
      if (ticketed) announceTickets(io, restaurantId);
      console.log(`[Socket] Emitted new-order for restaurant-${restaurantId}`);
    }

    return res.status(201).json({ success: true, message: "Order created successfully", order: hideDeliveryPin(order) });
  } catch (error: any) {
    // Si el pedido no se guardó, se puede volver a intentar de inmediato
    releaseOrderKey(orderKey);
    if (error instanceof GroupBillError) {
      return res.status(409).json({ success: false, code: "TABLE_HAS_BILL", orderId: error.orderId, message: error.message });
    }
    return res.status(400).json({ success: false, message: error.message || "Failed to create order" });
  }
}

export async function getOrders(req: Request, res: Response, next: NextFunction) {
  try {
    const restaurantId = req.restaurantId;
    const { status, type, active } = req.query;
    // closed=N (Pedidos screen): every order still open plus the last N finished ones, not the whole history
    const closedLimit = req.query.closed === undefined ? null : Math.min(Math.max(Math.trunc(Number(req.query.closed)) || 0, 1), 500);
    const search = typeof req.query.q === "string" ? req.query.q.trim().slice(0, 100) : "";
    const orderNumber = Number(/^#?(\d{1,9})$/.exec(search)?.[1] ?? 0);

    if (!restaurantId) {
      return res.status(400).json({ success: false, message: "Restaurant context is required" });
    }

    if ((status && !Object.values(OrderStatus).includes(status as OrderStatus)) || (type && !Object.values(OrderType).includes(type as OrderType))) {
      return res.status(400).json({ success: false, message: "Filtro no válido" });
    }

    const where: Prisma.OrderWhereInput = {
      restaurantId,
      mergedIntoId: null, // its dishes are in another bill
      // active=1: only orders still open, so the floor does not download the whole history
      status:
        active === "1"
          ? { notIn: [OrderStatus.DELIVERED, OrderStatus.CANCELLED] }
          : status
            ? (status as OrderStatus)
            : undefined,
      type: type ? (type as OrderType) : undefined,
      ...(search ? { OR: [{ customerName: { contains: search } }, ...(orderNumber ? [{ id: orderNumber }, { splitFromId: orderNumber }] : [])] } : {}),
    };
    const query = {
      // The receipt is a heavy picture: the screen asks for it when it opens the order
      omit: { paymentReceipt: true },
      include: {
        items: {
          include: {
            variant: {
              include: { menuItem: true },
            },
            preparedBy: { select: { id: true, name: true } },
          },
        },
        table: tableWithGroup,
        mozo: {
          select: { id: true, name: true, role: true },
        },
      },
      orderBy: { createdAt: "desc" },
    } satisfies Prisma.OrderFindManyArgs;

    let hasMore = false;
    let orders;
    if (closedLimit === null) {
      orders = await prisma.order.findMany({ where, ...query });
    } else {
      // A refund still to be paid back is pending work, no matter how old it is
      const finished: Prisma.OrderWhereInput = {
        status: { in: [OrderStatus.DELIVERED, OrderStatus.CANCELLED] },
        paymentStatus: { not: "REFUND_PENDING" },
      };
      const [pending, closed] = await Promise.all([
        prisma.order.findMany({ where: { AND: [where, { NOT: finished }] }, ...query }),
        prisma.order.findMany({ where: { AND: [where, finished] }, ...query, take: closedLimit + 1 }),
      ]);
      hasMore = closed.length > closedLimit;
      orders = [...pending, ...closed.slice(0, closedLimit)].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    }

    const withReceipt = new Set(
      (await prisma.order.findMany({ where: { id: { in: orders.filter((o) => o.paymentMethodString === "TRANSFER").map((o) => o.id) }, paymentReceipt: { not: null } }, select: { id: true } })).map((o) => o.id)
    );
    return res.status(200).json({ success: true, hasMore, orders: orders.map((order) => ({ ...hideDeliveryPin(order), hasReceipt: withReceipt.has(order.id) })) });
  } catch (error) {
    next(error);
  }
}

// Only the customer of an order from this restaurant, never a free search across all platform users
export async function getBillingCustomer(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;
    if (isNaN(id) || !restaurantId) {
      return res.status(400).json({ success: false, message: "Invalid ID or restaurant context missing" });
    }

    const order = await prisma.order.findFirst({
      where: { id, restaurantId },
      select: {
        customer: { select: { name: true, cedula: true, passport: true, billingRuc: true, email: true, phone: true, deliveryAddress: true } },
      },
    });
    if (!order) {
      return res.status(404).json({ success: false, message: "Pedido no encontrado" });
    }

    const customer = order.customer;
    const identity = customer && billingIdentity(customer);
    if (!customer || !identity) {
      return res.json({ success: true, customer: null });
    }
    return res.json({
      success: true,
      customer: {
        name: customer.name,
        ...identity,
        email: customer.email || "",
        phone: customer.phone || "",
        address: customer.deliveryAddress || "",
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getOrderById(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;

    if (isNaN(id) || !restaurantId) {
      return res.status(400).json({ success: false, message: "Invalid ID or restaurant context missing" });
    }

    const order = await prisma.order.findFirst({
      where: { id, restaurantId },
      include: {
        items: {
          include: {
            variant: {
              include: { menuItem: true },
            },
            preparedBy: { select: { id: true, name: true } },
          },
        },
        table: tableWithGroup,
        mozo: {
          select: { id: true, name: true, role: true },
        },
        sale: true,
      },
    });

    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    return res.status(200).json({ success: true, order: hideDeliveryPin(order) });
  } catch (error) {
    next(error);
  }
}

export async function updateOrderStatus(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;
    const { status, paymentStatus } = req.body;

    if (isNaN(id) || !restaurantId || !status) {
      return res.status(400).json({ success: false, message: "Invalid inputs" });
    }

    if (!Object.values(OrderStatus).includes(status)) {
      return res.status(400).json({ success: false, message: "Invalid status value" });
    }

    const order = await prisma.order.findFirst({
      where: { id, restaurantId },
      include: { sale: { select: { id: true } }, restaurant: { select: { payBeforeEating: true, kitchenMode: true } } },
    });
    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    const statusError = getStatusChangeError(
      order,
      status,
      req.user?.role as Role | undefined,
      paymentStatus,
      order.restaurant.payBeforeEating,
      order.restaurant.kitchenMode
    );
    if (statusError) {
      return res.status(statusError.code).json({ success: false, message: statusError.message });
    }

    if (status === OrderStatus.CANCELLED) {
      const cancelError = getCancelError(order, !!order.sale, req.user?.role as Role | undefined);
      if (cancelError) {
        return res.status(409).json({ success: false, message: cancelError });
      }

      const rejectedPayment = paymentStatus === "REJECTED";
      const reason = readCancelReason(req.body?.cancelReason);
      if (!reason && !rejectedPayment) {
        return res.status(400).json({ success: false, message: CANCEL_REASON_MESSAGE });
      }
      const cancelledOrder = await cancelOrderAndNotify(req.app.get("io"), order, {
        by: waitsForAcceptance(order) ? "rejected" : req.user?.role === Role.SUPER_ADMIN ? "admin" : "restaurant",
        reason: reason ?? "El comprobante de la transferencia no es válido",
        rejectedPayment,
        alreadyCooked: req.body?.alreadyCooked === true,
      });
      if (!cancelledOrder) {
        return res.status(409).json({ success: false, message: "El pedido cambió. Revísalo e intenta de nuevo." });
      }
      return res.status(200).json({ success: true, message: "Pedido cancelado", order: cancelledOrder });
    }

    const updateData: Prisma.OrderUncheckedUpdateManyInput = { status };
    // Starts the timer that offers a delivery to the nearest drivers first
    if (status === OrderStatus.READY) {
      updateData.readyAt = new Date();
    }
    if (paymentStatus) {
      updateData.paymentStatus = paymentStatus;
    }
    // A QR order gets the first waiter who handles it
    if (!order.mozoId && req.user?.role === Role.MOZO) {
      updateData.mozoId = req.user.userId;
    }

    let ticketed = false;
    const updatedOrder = await prisma.$transaction(async (tx) => {
      if (status === OrderStatus.DELIVERED) await lockRestaurant(tx, restaurantId);
      const claimed = await tx.order.updateMany({ where: { id, status: order.status }, data: updateData });
      if (claimed.count === 0) return null;

      // Paid from the app: it becomes a sale when it is handed over. One charged at the register already is
      if (status === OrderStatus.DELIVERED) {
        await closeOrder(tx, { orderId: id, channel: order.type === OrderType.TAKEOUT ? "TAKEOUT" : "REGISTER" });
      }

      if (status === OrderStatus.READY) {
        // Whoever closes the whole order in the kitchen prepared the dishes nobody had taken. With printed tickets it is the register who says it
        if (req.user?.userId && order.restaurant.kitchenMode === "SCREEN") {
          await tx.orderItem.updateMany({
            where: { orderId: id, preparedById: null, status: { in: [OrderItemStatus.PENDING, OrderItemStatus.PREPARING] } },
            data: { preparedById: req.user.userId },
          });
        }
        await tx.orderItem.updateMany({
          where: { orderId: id, status: { in: [OrderItemStatus.PENDING, OrderItemStatus.PREPARING] } },
          data: { status: OrderItemStatus.READY, readyAt: new Date() },
        });
      }

      if (status === OrderStatus.DELIVERED && order.type === OrderType.DINE_IN && order.tableId) {
        await releaseTable(tx, order.tableId, order.id);
      }

      if (status === OrderStatus.PREPARING) ticketed = await syncKitchenTicket(tx, id);

      return tx.order.findUnique({
        where: { id },
        include: {
          items: {
            include: {
              variant: {
                include: { menuItem: true },
              },
            },
          },
          table: tableWithGroup,
          customer: { select: { id: true, name: true, email: true } },
          restaurant: { select: { id: true, name: true } },
        },
      });
    });

    if (!updatedOrder) {
      return res.status(409).json({ success: false, message: "El pedido cambió. Revísalo e intenta de nuevo." });
    }

    const safeOrder = hideDeliveryPin(updatedOrder);

    // Notify kitchen/front-desk
    const io = req.app.get("io");
    if (io) {
      notifyDeliveryBoard(io);
      io.to(`restaurant-${restaurantId}`).to(`order-${id}`).emit("order-status-updated", safeOrder);
      if (ticketed) announceTickets(io, restaurantId);
    }

    // Disparar correos al cliente según cambio de estado (Sección 2 del Plan)
    if (updatedOrder.customer?.email) {
      if (status === OrderStatus.PREPARING) {
        NotificationService.notifyOrderPreparing(
          { id: updatedOrder.id, restaurant: { name: updatedOrder.restaurant.name } },
          { id: updatedOrder.customer.id, name: updatedOrder.customer.name, email: updatedOrder.customer.email }
        ).catch((e) => console.warn("[Email] Error order preparing notification:", e));
      }
    }

    return res.status(200).json({ success: true, message: `Order status updated to ${status}`, order: safeOrder });
  } catch (error) {
    next(error);
  }
}

export async function changeTable(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;
    const parsedNewTableId = parseInt(req.body?.newTableId, 10);

    if (isNaN(id) || !restaurantId || isNaN(parsedNewTableId)) {
      return res.status(400).json({ success: false, message: "Elige la mesa nueva." });
    }

    const order = await prisma.order.findFirst({
      where: { id, restaurantId, type: OrderType.DINE_IN, status: { in: OPEN_TABLE_STATUSES } },
      include: { table: tableNumbers },
    });
    if (!order) {
      return res.status(404).json({ success: false, message: "Pedido de mesa abierto no encontrado." });
    }
    if (order.tableId === parsedNewTableId) {
      return res.status(400).json({ success: false, message: "El pedido ya está en esa mesa." });
    }

    const newTable = await prisma.table.findFirst({
      where: { id: parsedNewTableId, diningArea: { restaurantId } },
    });
    if (!newTable) {
      return res.status(404).json({ success: false, message: "Mesa no encontrada en este restaurante." });
    }
    if (newTable.joinedToId) {
      return res.status(400).json({ success: false, message: "Esa mesa está unida a otra. Elige la mesa principal del grupo." });
    }
    if (newTable.status === "OCCUPIED") {
      return res.status(400).json({ success: false, message: "Esa mesa está ocupada. Para juntar los pedidos, une las mesas." });
    }

    let ticketed = false;
    await prisma.$transaction(async (tx) => {
      await tx.order.update({ where: { id }, data: { tableId: parsedNewTableId } });
      ticketed = await addMoveTicket(tx, id, order.table ? tableName(order.table) : "Sin mesa");
      await tx.table.update({ where: { id: parsedNewTableId }, data: { status: "OCCUPIED" } });
      if (order.tableId) {
        await releaseTable(tx, order.tableId);
      }
    });

    const updatedOrder = await prisma.order.findUnique({
      where: { id },
      include: { table: tableWithGroup, items: true },
    });

    const io = req.app.get("io");
    if (io) {
      io.to(`restaurant-${restaurantId}`).emit("order-table-changed", hideDeliveryPin(updatedOrder!));
      if (ticketed) announceTickets(io, restaurantId);
    }

    return res.status(200).json({ success: true, message: `Pedido cambiado a la mesa ${newTable.number}.`, order: hideDeliveryPin(updatedOrder!) });
  } catch (error) {
    next(error);
  }
}

// The restaurant gave the money back to the customer of a cancelled order
export async function markRefunded(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;
    const done = await prisma.order.updateMany({
      where: { id, restaurantId, status: OrderStatus.CANCELLED, paymentStatus: "REFUND_PENDING" },
      data: { paymentStatus: "REFUNDED" },
    });
    if (done.count === 0) return res.status(409).json({ success: false, message: "Este pedido no tiene una devolución pendiente." });
    const io = req.app.get("io");
    io?.to(`restaurant-${restaurantId}`).to(`order-${id}`).emit("order-status-updated", { orderId: id, paymentStatus: "REFUNDED" });
    return res.status(200).json({ success: true, message: "Devolución registrada." });
  } catch (error) {
    next(error);
  }
}

// At the register: the customer says they are Plus and the dishes on promotion take the Plus price
export async function applyPlusPrices(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;
    const cedula = typeof req.body?.cedula === "string" ? req.body.cedula.trim() : "";
    // A customer from another country says the passport number
    const passport = normalizePassport(cedula);
    if (isNaN(id) || !restaurantId) return res.status(400).json({ success: false, message: "Pedido no válido." });
    const byCedula = isValidCedula(cedula);
    if (!byCedula && !isPassportNumber(passport)) return res.status(400).json({ success: false, message: "Escribe una cédula de 10 números o un pasaporte." });

    const found = await prisma.user.findMany({
      where: { ...(byCedula ? { cedula } : { passport: { endsWith: `:${passport}` } }), role: { in: SHOPPERS }, isActive: true },
      select: { id: true, name: true },
      take: 2,
    });
    const member = found.length === 1 ? found[0] : null;
    if (!member || !(await hasPlus(member.id))) {
      return res.status(404).json({ success: false, message: "Esa identificación no tiene GoEats Plus activo." });
    }

    const result = await prisma.$transaction(async (tx) => {
      const order = await tx.order.findFirst({
        where: { id, restaurantId },
        include: { items: { include: { variant: true } }, sale: { select: { id: true } } },
      });
      if (!order) return { status: 404, message: "No encontramos ese pedido." };
      const readyDelivery = order.type === OrderType.DELIVERY && order.status === OrderStatus.READY;
      if (order.mergedIntoId || order.sale || !canEditOrder(order) || isOrderPaid(order) || order.deliveryDriverId || readyDelivery) {
        return { status: 409, message: "Este pedido ya no se puede cambiar." };
      }
      if (order.customerId && order.customerId !== member.id) {
        return { status: 409, message: "Este pedido ya es de otro cliente de GoEats." };
      }

      // Only what is on promotion now and was charged at the promotion price
      const changed = order.items.flatMap((item) => {
        if (item.giftFor || !isPromoComplete(item.variant)) return [];
        const extra = parseChoices(item.choices).reduce((sum, choice) => sum + choice.price, 0);
        if (item.price !== roundMoney(getEffectivePrice(item.variant) + extra)) return [];
        return [{ id: item.id, price: roundMoney(getEffectivePrice(item.variant, { isPlus: true }) + extra) }];
      });
      const prices = new Map(changed.map((item) => [item.id, item.price]));
      const dishes = order.items.reduce((sum, item) => sum + (prices.get(item.id) ?? item.price) * item.quantity, 0);
      const total = roundMoney(dishes + (order.shippingCost || 0));

      const claimed = await tx.order.updateMany({
        where: { id, status: order.status, updatedAt: order.updatedAt, sale: null, deliveryDriverId: null },
        data: { customerId: member.id, total },
      });
      if (claimed.count === 0) return { status: 409, message: "El pedido cambió mientras lo revisabas. Intenta de nuevo." };
      for (const item of changed) await tx.orderItem.update({ where: { id: item.id }, data: { price: item.price } });
      return { status: 200, total, saved: roundMoney(order.total - total) };
    });
    if (result.status !== 200) return res.status(result.status).json({ success: false, message: result.message });

    req.app.get("io")?.to(`restaurant-${restaurantId}`).to(`order-${id}`).emit("order-status-updated", { orderId: id });
    return res.status(200).json({ success: true, name: member.name, total: result.total, saved: result.saved });
  } catch (error) {
    next(error);
  }
}

// A waiter takes a QR order that nobody is attending yet
export async function attendOrder(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;
    const userId = req.user?.userId;
    if (isNaN(id) || !restaurantId || !userId) {
      return res.status(400).json({ success: false, message: "Invalid inputs" });
    }

    const claimed = await prisma.order.updateMany({
      where: { id, restaurantId, mozoId: null, status: { notIn: [OrderStatus.CANCELLED, OrderStatus.DELIVERED] } },
      data: { mozoId: userId },
    });
    if (claimed.count === 0) {
      const exists = await prisma.order.findFirst({ where: { id, restaurantId }, select: { id: true } });
      return exists
        ? res.status(409).json({ success: false, message: "Este pedido ya tiene mesero o ya terminó." })
        : res.status(404).json({ success: false, message: "Order not found" });
    }

    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        items: { include: { variant: { include: { menuItem: true } }, preparedBy: { select: { id: true, name: true } } } },
        table: tableWithGroup,
        mozo: { select: { id: true, name: true, role: true } },
      },
    });
    const io = req.app.get("io");
    if (io && order) {
      notifyDeliveryBoard(io);
      io.to(`restaurant-${restaurantId}`).emit("order-status-updated", hideDeliveryPin(order));
    }
    return res.status(200).json({ success: true, message: "Ahora atiendes este pedido.", order: order && hideDeliveryPin(order) });
  } catch (error) {
    next(error);
  }
}

export async function cancelOrder(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;

    if (isNaN(id) || !restaurantId) {
      return res.status(400).json({ success: false, message: "Invalid ID" });
    }

    const order = await prisma.order.findFirst({
      where: { id, restaurantId },
      include: { sale: { select: { id: true } } },
    });
    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    const cancelError = getCancelError(order, !!order.sale, req.user?.role as Role | undefined);
    if (cancelError) {
      return res.status(409).json({ success: false, message: cancelError });
    }
    const reason = readCancelReason(req.body?.cancelReason);
    if (!reason) {
      return res.status(400).json({ success: false, message: CANCEL_REASON_MESSAGE });
    }

    const updatedOrder = await cancelOrderAndNotify(req.app.get("io"), order, {
      by: waitsForAcceptance(order) ? "rejected" : req.user?.role === Role.SUPER_ADMIN ? "admin" : "restaurant",
      reason,
      alreadyCooked: req.body?.alreadyCooked === true,
    });
    if (!updatedOrder) {
      return res.status(409).json({ success: false, message: "El pedido cambió. Revísalo e intenta de nuevo." });
    }

    return res.status(200).json({ success: true, message: "Order cancelled successfully", order: updatedOrder });
  } catch (error) {
    next(error);
  }
}

export async function updateOrder(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;

    if (isNaN(id) || !restaurantId) {
      return res.status(400).json({ success: false, message: "Invalid ID or restaurant context missing" });
    }

    const { customerName, comments } = req.body;
    // The birthday gift stays as it is: nobody changes it nor takes it out
    const items = Array.isArray(req.body.items) ? req.body.items.filter((item: { isGift?: unknown }) => item?.isGift !== true) : null;
    // Platos que tenia la pantalla al abrir la cuenta. Si mientras tanto el cliente sumo platos por QR
    // (o alguien mas guardo), no se pisan: se avisa y la pantalla recarga la cuenta (18 dic)
    const expectedItemIds = Array.isArray(req.body?.expectedItemIds)
      ? req.body.expectedItemIds.map((x: unknown) => Number(x)).filter((x: number) => Number.isInteger(x))
      : null;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ success: false, message: "Items array is required" });
    }
    const newName = customerName === undefined || customerName === null || customerName === "" ? null : readCustomerName(customerName);
    if (customerName && !newName) {
      return res.status(400).json({ success: false, message: "Escribe el nombre del cliente (hasta 100 letras)." });
    }

    const existingOrder = await prisma.order.findFirst({
      where: { id, restaurantId },
      include: { items: true, sale: { select: { id: true } } },
    });

    if (!existingOrder) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    if (existingOrder.mergedIntoId) {
      const { orderId, message } = new GroupBillError(existingOrder.mergedIntoId);
      return res.status(409).json({ success: false, code: "TABLE_HAS_BILL", orderId, message });
    }
    if (!canEditOrder(existingOrder) || existingOrder.sale || isOrderPaid(existingOrder)) {
      return res.status(409).json({ success: false, message: "Este pedido ya no se puede modificar" });
    }
    if (req.user?.role === Role.MOZO && existingOrder.type !== OrderType.DINE_IN) {
      return res.status(403).json({ success: false, message: "El mesero solo modifica pedidos de mesa" });
    }
    const gifts = existingOrder.items.filter((item) => item.giftFor);
    const dishes = existingOrder.items.filter((item) => !item.giftFor);
    // A ready delivery is waiting for a driver: changing it now would change what the driver pays and collects
    if (existingOrder.type === OrderType.DELIVERY && existingOrder.status === OrderStatus.READY) {
      return res.status(409).json({ success: false, message: "El pedido ya está listo para el motorizado y no se puede modificar" });
    }

    const canTakeAway = existingOrder.type === OrderType.DINE_IN && req.user?.role !== Role.MOZO;
    // The bill of a Plus member keeps their prices when the staff adds dishes
    const isPlus = !!existingOrder.customerId && (await hasPlus(existingOrder.customerId));

    let ticketed = false;
    const updatedOrder = await prisma.$transaction(async (tx) => {
      await checkDailyLimits(tx, items, dishes);

      // Claims the order: if a driver took it or the register charged it meanwhile, nothing is changed
      const claimed = await tx.order.updateMany({
        where: { id, status: existingOrder.status, deliveryDriverId: null, sale: null },
        data: { updatedAt: new Date() },
      });
      if (claimed.count === 0) throw new Error("El pedido cambió mientras lo editabas. Revísalo e intenta de nuevo.");

      if (expectedItemIds) {
        // Se revisa ya con el pedido reclamado, asi nadie suma platos entre la revision y el guardado
        const current = await tx.orderItem.findMany({ where: { orderId: id }, select: { id: true } });
        const expected = new Set(expectedItemIds);
        if (current.length !== expected.size || current.some((item) => !expected.has(item.id))) {
          throw new OrderChangedError();
        }
      }

      // 1. Delete existing items
      await tx.orderItem.deleteMany({
        where: { orderId: id, giftFor: null },
      });

      // 2. Calculate new total and validate/create new items
      let calculatedTotal = gifts.reduce((sum, item) => sum + item.price * item.quantity, 0);
      let needsId = gifts.some((item) => parseChoices(item.choices).some((choice) => choice.adults));
      const orderItemsData = [];
      const previousItems = [...dishes];
      // A table that left the group keeps the dishes it had
      const forTables = [...(await getGroupNumbers(tx, existingOrder.tableId)), ...existingOrder.items.map((i) => i.forTable)];

      for (const item of items) {
        const variantId = parseInt(item.variantId, 10);
        const quantity = Number(item.quantity);

        // What is left of a dish shared between separate bills (0.667) can stay, but not be changed
        const isShared = dishes.some((previous) => previous.variantId === variantId && previous.quantity === quantity);
        if (!isShared && (!Number.isInteger(quantity) || quantity < 1 || quantity > 99)) {
          throw new Error("La cantidad de cada plato debe ser de 1 a 99.");
        }

        const savedItems = dishes.filter((previous) => previous.variantId === variantId);
        const alreadyInOrder = savedItems.length > 0;
        const variant = await tx.menuItemVariant.findFirst({
          where: {
            id: variantId,
            menuItem: { category: { restaurantId }, ...(alreadyInOrder ? {} : { isActive: true }) },
          },
          include: { menuItem: { select: dishFields } },
        });

        if (!variant) {
          throw new Error("Uno de los platos ya no está disponible. Actualiza el menú e inténtalo de nuevo.");
        }

        // A dish that didn't change keeps its price, its kitchen progress and who prepared it
        // The waiter keeps a take-away dish the cashier already marked; he just can't mark new ones
        const wantsTakeAway = item.takeAway === true || splitTakeAway(item.comments).takeAway;
        const hadTakeAway = previousItems.some((previous) => previous.variantId === variantId && splitTakeAway(previous.comments).takeAway);
        const comments = readItemComments(item, canTakeAway || (wantsTakeAway && hadTakeAway));
        const chosen = keepChoices(savedItems, item.choices) ?? (await chooseDish(tx, restaurantId, variant, item.choices, alreadyInOrder));
        needsId ||= isForAdults(variant, chosen.choices);
        const choices = stringifyChoices(chosen.choices);
        const forTable = readForTable(item.forTable, forTables);
        const isSame = (previous: (typeof previousItems)[number]) =>
          previous.variantId === variantId && previous.quantity === quantity && previous.comments === comments && previous.choices === choices;
        // Changing only the table it is for does not cook it again
        const exactIndex = previousItems.findIndex((previous) => isSame(previous) && previous.forTable === forTable);
        const sameIndex = exactIndex >= 0 ? exactIndex : previousItems.findIndex(isSame);
        const [sameItem] = sameIndex >= 0 ? previousItems.splice(sameIndex, 1) : [];

        const price = sameItem ? sameItem.price : roundMoney(getEffectivePrice(variant, { isPlus }) + chosen.extra);
        const subtotal = price * quantity;
        calculatedTotal += subtotal;

        orderItemsData.push({
          variantId,
          quantity,
          price,
          comments,
          choices,
          forTable,
          status: sameItem?.status ?? OrderItemStatus.PENDING,
          preparedById: sameItem?.preparedById ?? null,
        });
      }

      const costEnvio = existingOrder.shippingCost || 0;
      const allReady = [...orderItemsData, ...gifts].every(
        (item) => item.status === OrderItemStatus.READY || item.status === OrderItemStatus.SERVED
      );

      // 3. Update order
      const saved = await tx.order.update({
        where: { id },
        data: {
          // New dishes send a finished order back to the kitchen
          status: existingOrder.status === OrderStatus.READY && !allReady ? OrderStatus.PREPARING : existingOrder.status,
          needsId,
          customerName: newName || existingOrder.customerName,
          mozoId: existingOrder.mozoId ?? (req.user?.role === Role.MOZO ? req.user.userId : undefined),
          comments: comments !== undefined ? readOrderNote(comments) : existingOrder.comments,
          total: roundMoney(calculatedTotal + costEnvio),
          items: {
            create: orderItemsData,
          },
        },
        include: {
          items: {
            include: {
              variant: {
                include: { menuItem: true },
              },
            },
          },
          table: tableWithGroup,
          mozo: {
            select: { id: true, name: true, role: true },
          },
        },
      });
      ticketed = await syncKitchenTicket(tx, id);
      return saved;
    });

    // Send real-time Socket notification to kitchen and cashiers
    const io = req.app.get("io");
    if (io) {
      notifyDeliveryBoard(io);
      if (ticketed) announceTickets(io, restaurantId);
      io.to(`restaurant-${restaurantId}`).to(`order-${id}`).emit("order-status-updated", hideDeliveryPin(updatedOrder));
      // Platos nuevos en una cuenta que cocina ya tiene: suena la alerta como con un pedido nuevo (18 dic)
      const pendingBefore = existingOrder.items.filter((i) => i.status === OrderItemStatus.PENDING).reduce((n, i) => n + i.quantity, 0);
      const pendingNow = updatedOrder.items.filter((i) => i.status === OrderItemStatus.PENDING).reduce((n, i) => n + i.quantity, 0);
      if (updatedOrder.status !== OrderStatus.PENDING && pendingNow > pendingBefore) {
        io.to(`restaurant-${restaurantId}`).emit("kitchen-items-added", { orderId: id });
      }
      console.log(`[Socket] Emitted order-status-updated for restaurant-${restaurantId}`);
    }

    return res.status(200).json({ success: true, message: "Order updated successfully", order: hideDeliveryPin(updatedOrder) });
  } catch (error: any) {
    if (error instanceof OrderChangedError) {
      return res.status(409).json({ success: false, code: "ORDER_CHANGED", message: error.message });
    }
    return res.status(400).json({ success: false, message: error.message || "Failed to update order" });
  }
}

class GroupBillError extends Error {
  constructor(public orderId: number) {
    super("Este grupo ya tiene una cuenta abierta. Súmale los platos a esa cuenta.");
  }
}

class OrderChangedError extends Error {
  constructor() {
    super("Mientras editabas, se agregaron o cambiaron platos en esta cuenta. Revísala y vuelve a enviar.");
  }
}
