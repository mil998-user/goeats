import { Request, Response, NextFunction } from "express";
import { prisma } from "../../config/database";
import { OrderStatus, OrderType } from "@prisma/client";
import { emitElectronicInvoice } from "../../services/sri/sri-billing.service";
import { hasRealEmail, isValidEmail, parseAmount, roundMoney } from "../../utils/validation";
import { getChargeError } from "../../utils/orderRules";
import { releaseTable } from "../../utils/tables";
import { findOpenSession } from "../cash/cashSession";
import { closeOrder, getFinalConsumerId, getNextNumber, lockRestaurant } from "./closeOrder";
import { splitPayment } from "./saleMoney";

const PAYMENT_METHODS = ["01", "20"];
const NO_CASH_SESSION = "Debe haber una sesión de caja abierta en el restaurante antes de emitir ventas";

export async function emitSale(req: Request, res: Response, next: NextFunction) {
  try {
    const restaurantId = req.restaurantId;
    const userId = req.user?.userId;

    if (!restaurantId || !userId) {
      return res.status(400).json({ success: false, message: "Restaurant context and user auth required" });
    }

    const {
      orderId,
      clientId,
      clientData, // Optional: { name, typeId, identification, address, email, phone }
      paymentCash,
      paymentCard,
      paymentTransfer,
      discount,
      paymentMethod, // Only sent by older web versions: the parts say how it was paid
      docTypeId, // ID from DocumentType model
      fiscalEmit, // boolean: emit electronic invoice
      discountReason,
    } = req.body;

    if (!orderId || !docTypeId) {
      return res.status(400).json({ success: false, message: "orderId and docTypeId are required" });
    }

    if (paymentMethod !== undefined && !PAYMENT_METHODS.includes(paymentMethod)) {
      return res.status(400).json({ success: false, message: "Forma de pago no válida" });
    }

    const disc = parseAmount(discount ?? 0, { allowZero: true });
    if (disc === null) {
      return res.status(400).json({ success: false, message: "Descuento no válido" });
    }

    // 1. Verify restaurant has an active open cash session
    if (!(await findOpenSession(prisma, restaurantId, userId))) {
      return res.status(400).json({ success: false, message: NO_CASH_SESSION });
    }

    // 2. Load order and items
    const order = await prisma.order.findFirst({
      where: { id: parseInt(orderId, 10), restaurantId },
      include: {
        sale: { select: { id: true } },
        restaurant: { select: { payBeforeEating: true } },
      },
    });

    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    const payBeforeEating = order.restaurant.payBeforeEating;
    const chargeError = getChargeError(order, !!order.sale, payBeforeEating);
    if (chargeError) {
      return res.status(409).json({ success: false, message: chargeError });
    }

    const saleTotal = roundMoney(order.total - disc);
    if (saleTotal < 0) {
      return res.status(400).json({ success: false, message: "El descuento no puede superar el total del pedido" });
    }
    // A discount says why, and the cashier can give up to 20 % (provisional, 25 nov)
    const reasonText = typeof discountReason === "string" ? discountReason.replace(/\s+/g, " ").trim().slice(0, 80) : "";
    if (disc > 0 && reasonText.length < 3) {
      return res.status(400).json({ success: false, message: "Escribe el motivo del descuento." });
    }
    if (disc > 0 && req.user?.role === "CAJERO" && disc > roundMoney(order.total * 0.2)) {
      return res.status(403).json({ success: false, message: `El cajero puede descontar hasta el 20 % ($${(order.total * 0.2).toFixed(2)}). Para más, pídeselo al dueño.` });
    }

    // The register always records the amount owed, never what the browser says
    const part = (value: unknown) => parseAmount(value ?? 0, { allowZero: true }) ?? -1;
    const payment = splitPayment({ cash: part(paymentCash), card: part(paymentCard), transfer: part(paymentTransfer) }, saleTotal);
    if (!payment) {
      return res.status(409).json({
        success: false,
        message: `El total del pedido es ${saleTotal.toFixed(2)}. Revisa el pedido antes de cobrar.`,
      });
    }

    // 3. Load or create Client
    let finalClientId: number | undefined;

    if (clientId) {
      const client = await prisma.client.findFirst({
        where: { id: parseInt(clientId, 10), restaurantId },
      });
      if (!client) {
        return res.status(404).json({ success: false, message: "Specified client not found" });
      }
      finalClientId = client.id;
    } else if (clientData) {
      if (!clientData.name || !clientData.typeId || !clientData.identification) {
        return res.status(400).json({ success: false, message: "Faltan datos del cliente" });
      }
      if (hasRealEmail(clientData.email) && !isValidEmail(clientData.email.trim())) {
        return res.status(400).json({ success: false, message: "El correo del cliente no es válido." });
      }

      // Find if client already exists by identification in this restaurant
      const existingClient = await prisma.client.findFirst({
        where: { identification: clientData.identification, restaurantId },
      });

      if (existingClient) {
        finalClientId = existingClient.id;
      } else {
        const newClient = await prisma.client.create({
          data: {
            name: clientData.name,
            typeId: clientData.typeId,
            identification: clientData.identification,
            address: clientData.address || "S/N",
            email: hasRealEmail(clientData.email) ? clientData.email.trim() : "",
            phone: clientData.phone || "0999999999",
            restaurantId,
          },
        });
        finalClientId = newClient.id;
      }
    }

    // 4. Verify Document Type exists
    const docType = await prisma.documentType.findUnique({
      where: { id: parseInt(docTypeId, 10) },
    });
    if (!docType) {
      return res.status(404).json({ success: false, message: "Document type not found" });
    }

    // 5. Execute Transaction: sale + inventory deduction + order update
    let paidStatus: OrderStatus = order.status;
    const sale = await prisma.$transaction(async (tx) => {
      // Charges of one restaurant go one at a time: same order or same number never repeat
      await lockRestaurant(tx, restaurantId);

      const currentOrder = await tx.order.findUnique({
        where: { id: order.id },
        include: { sale: { select: { id: true } } },
      });
      if (!currentOrder || getChargeError(currentOrder, !!currentOrder.sale, payBeforeEating) || roundMoney(currentOrder.total - disc) !== saleTotal) {
        return null;
      }

      // The register may have been closed in the meantime
      const cashSession = await findOpenSession(tx, restaurantId, userId);
      if (!cashSession) return NO_CASH_SESSION;

      const newSale = await closeOrder(tx, {
        orderId: order.id,
        channel: "REGISTER",
        payment,
        discount: disc,
        clientId: finalClientId ?? (await getFinalConsumerId(tx, restaurantId)),
        docTypeId: docType.id,
        cashSessionId: cashSession.id,
      });
      if (!newSale) return null;

      // Update Order status
      // A served table and a ready takeout are finished once paid.
      // Paid before eating: the table order goes to the kitchen and the table stays occupied
      const paidBeforeCooking = order.type === OrderType.DINE_IN && order.status === OrderStatus.PENDING;
      let targetStatus = order.status;
      if (paidBeforeCooking) {
        targetStatus = OrderStatus.PREPARING;
      } else if (order.type === OrderType.DINE_IN || order.status === OrderStatus.READY) {
        targetStatus = OrderStatus.DELIVERED;
      } else if (order.status === OrderStatus.PENDING) {
        targetStatus = OrderStatus.PREPARING;
      }

      await tx.order.update({
        where: { id: order.id },
        data: {
          status: targetStatus,
          paymentStatus: "APPROVED",
          // The reason of the discount stays with the order
          comments: disc > 0 ? [order.comments, `Descuento $${disc.toFixed(2)}: ${reasonText}`].filter(Boolean).join(" · ").slice(0, 191) : undefined,
        },
      });
      paidStatus = targetStatus;

      // Free table if dine-in, unless the customers are still about to eat
      if (order.type === OrderType.DINE_IN && order.tableId && !paidBeforeCooking) {
        await releaseTable(tx, order.tableId, order.id);
      }

      return newSale;
    });

    if (sale === NO_CASH_SESSION) {
      return res.status(400).json({ success: false, message: NO_CASH_SESSION });
    }
    if (!sale || typeof sale === "string") {
      return res.status(409).json({ success: false, message: "El pedido cambió mientras se cobraba. Revísalo e intenta de nuevo." });
    }

    // Notify real-time clients (POS) that order is finalized and table is free
    const io = req.app.get("io");
    if (io) {
      io.to(`restaurant-${restaurantId}`).emit("sale-emitted", {
        sale,
        orderId: order.id,
        tableId: order.tableId,
      });
      // Charging can send the order to the kitchen or close it: the kitchen and the customer find out
      io.to(`restaurant-${restaurantId}`).to(`order-${order.id}`).emit("order-status-updated", {
        orderId: order.id,
        status: paidStatus,
        paymentStatus: "APPROVED",
      });
    }

    // 6. Electronic Invoice emission
    let fiscalResult = null;
    if (docType.code === "01" && fiscalEmit) {
      console.log(`[Billing] Emitting electronic invoice for sale ${sale.id}...`);
      fiscalResult = await emitElectronicInvoice(sale.id);
    }

    return res.status(201).json({
      success: true,
      message: "Sale processed successfully",
      sale,
      fiscal: fiscalResult,
    });
  } catch (error: any) {
    next(error);
  }
}

export async function getSales(req: Request, res: Response, next: NextFunction) {
  try {
    const restaurantId = req.restaurantId;
    if (!restaurantId) {
      return res.status(400).json({ success: false, message: "Restaurant context is required" });
    }

    const sales = await prisma.sale.findMany({
      where: { restaurantId },
      include: {
        order: true,
        client: true,
        docType: true,
        invoice: {
          select: { id: true, estado: true, claveAcceso: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    return res.status(200).json({ success: true, sales });
  } catch (error) {
    next(error);
  }
}

export async function getSaleById(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;

    if (isNaN(id) || !restaurantId) {
      return res.status(400).json({ success: false, message: "Invalid ID or restaurant context missing" });
    }

    const sale = await prisma.sale.findFirst({
      where: { id, restaurantId },
      include: {
        order: {
          include: {
            items: {
              include: {
                variant: {
                  include: { menuItem: true },
                },
              },
            },
            table: true,
            mozo: { select: { name: true } },
          },
        },
        client: true,
        docType: true,
        invoice: true,
      },
    });

    if (!sale) {
      return res.status(404).json({ success: false, message: "Sale not found" });
    }

    return res.status(200).json({ success: true, sale });
  } catch (error) {
    next(error);
  }
}

export async function getInvoicePdf(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;

    if (isNaN(id) || !restaurantId) {
      return res.status(400).json({ success: false, message: "Invalid ID" });
    }

    const invoice = await prisma.invoice.findFirst({
      where: { id, sale: { restaurantId } },
    });

    if (!invoice || !invoice.pdfRIDE) {
      return res.status(404).json({ success: false, message: "RIDE PDF representation not found for this invoice" });
    }

    const pdfBuffer = Buffer.from(invoice.pdfRIDE, "base64");
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename=Factura_${invoice.secuencial}.pdf`);
    return res.send(pdfBuffer);
  } catch (error) {
    next(error);
  }
}

export async function retryBilling(req: Request, res: Response, next: NextFunction) {
  try {
    const saleId = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;

    if (isNaN(saleId) || !restaurantId) {
      return res.status(400).json({ success: false, message: "Invalid ID" });
    }

    const sale = await prisma.sale.findFirst({
      where: { id: saleId, restaurantId },
      include: { invoice: true, docType: true },
    });

    if (!sale) {
      return res.status(404).json({ success: false, message: "Sale not found" });
    }

    // If an invoice exists and is already authorized, don't retry
    if (sale.invoice && sale.invoice.estado === "AUTORIZADA") {
      return res.status(400).json({ success: false, message: "Invoice is already successfully authorized by SRI" });
    }

    // Delete failed/stale invoice record first to avoid double entries
    if (sale.invoice) {
      await prisma.invoice.delete({ where: { id: sale.invoice.id } });
    }

    // A ticket becomes an invoice: it needs a number of the invoices, not its internal one
    if (sale.docType.code !== "01") {
      const [invoiceType, restaurant] = await Promise.all([
        prisma.documentType.findFirst({ where: { code: "01" }, orderBy: { id: "asc" } }),
        prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { issuer: true } }),
      ]);
      if (!invoiceType) return res.status(404).json({ success: false, message: "Document type not found" });
      const issuer = restaurant?.issuer;
      if (!issuer) return res.status(409).json({ success: false, message: "Falta configurar los datos de facturación del restaurante" });
      await prisma.$transaction(async (tx) => {
        await lockRestaurant(tx, restaurantId);
        const current = await tx.sale.findUniqueOrThrow({ where: { id: saleId }, select: { docTypeId: true } });
        if (current.docTypeId === invoiceType.id) return;
        const numberDoc = await getNextNumber(tx, restaurantId, invoiceType.id, parseInt(issuer.startSecuencial, 10));
        await tx.sale.update({ where: { id: saleId }, data: { docTypeId: invoiceType.id, numberDoc } });
      });
    }

    console.log(`[Billing] Retrying electronic invoice for sale ${sale.id}...`);
    const fiscalResult = await emitElectronicInvoice(sale.id);

    return res.status(200).json({
      success: fiscalResult.success,
      message: fiscalResult.success ? "Invoice processed successfully" : "Invoice failed",
      fiscal: fiscalResult,
    });
  } catch (error) {
    next(error);
  }
}
