import { Request, Response, NextFunction } from "express";
import { prisma } from "../../config/database";
import { roundMoney } from "../../utils/validation";

// The owner picks whole days of Ecuador (UTC-5, no daylight saving).
// "2026-11-08" goes from 00:00 to 23:59:59.999 of that day there, whatever the server time zone
const ECUADOR_OFFSET = "-05:00";
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const ECUADOR_MS = 5 * 60 * 60 * 1000;
const DEFAULT_REPORT_DAYS = 31;
const MAX_REPORT_DAYS = 366;
// Midnight of Ecuador of the day of `date`
function ecuadorDayStart(date: Date) {
  const local = new Date(date.getTime() - ECUADOR_MS);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) + ECUADOR_MS);
}

function getReportRange(startDate: unknown, endDate: unknown) {
  const day = (value: unknown, time: string) =>
    typeof value === "string" && DAY_RE.test(value) ? new Date(`${value}T${time}${ECUADOR_OFFSET}`) : null;
  const end = day(endDate, "23:59:59.999") ?? new Date();
  // Sin fecha de inicio: el ultimo mes. Nunca mas de un año de una vez (cada reporte se arma en memoria)
  const earliest = new Date(end.getTime() - MAX_REPORT_DAYS * DAY_MS);
  const asked = day(startDate, "00:00:00.000") ?? new Date(ecuadorDayStart(end).getTime() - (DEFAULT_REPORT_DAYS - 1) * DAY_MS);
  const start = asked < earliest ? earliest : asked;
  return { start, end };
}

const emptyChannels = () => ({ REGISTER: { count: 0, total: 0 }, TAKEOUT: { count: 0, total: 0 }, DELIVERY: { count: 0, total: 0 } });
// Online orders delivered before 22 Dec 2026 have no sale: they count too
const withoutSale = (restaurantId: number | { in: number[] }, start: Date, end: Date) =>
  prisma.order.findMany({
    where: { restaurantId, status: "DELIVERED", sale: null, type: { in: ["DELIVERY", "TAKEOUT"] }, updatedAt: { gte: start, lte: end } },
    select: { restaurantId: true, type: true, total: true, shippingCost: true },
  });
const foodOf = (order: { total: number; shippingCost: number | null }) => Math.max(0, order.total - (order.shippingCost || 0));

// The central and its branches, one by one and together. Only the owner sees it, from any of them
export async function getBranchesReport(req: Request, res: Response, next: NextFunction) {
  try {
    const centralId = req.user!.restaurantId as number;
    const { start, end } = getReportRange(req.query.startDate, req.query.endDate);
    const places = await prisma.restaurant.findMany({ where: { OR: [{ id: centralId }, { parentId: centralId }] }, orderBy: { id: "asc" }, select: { id: true, name: true, parentId: true } });
    const restaurantId = { in: places.map((place) => place.id) };
    const [sales, online, items] = await Promise.all([
      prisma.sale.groupBy({ by: ["restaurantId", "channel"], where: { restaurantId, createdAt: { gte: start, lte: end } }, _sum: { total: true }, _count: { _all: true } }),
      withoutSale(restaurantId, start, end),
      prisma.orderItem.findMany({
        where: { order: { restaurantId, createdAt: { gte: start, lte: end }, status: "DELIVERED" } },
        select: { quantity: true, price: true, variant: { select: { id: true, sourceId: true, name: true, menuItem: { select: { name: true } } } } },
      }),
    ]);

    type Row = { channels: ReturnType<typeof emptyChannels>; count: number; total: number };
    const rows = new Map<number, Row>(places.map((place) => [place.id, { channels: emptyChannels(), count: 0, total: 0 }]));
    const all: Row = { channels: emptyChannels(), count: 0, total: 0 };
    const add = (place: number, channel: keyof Row["channels"], count: number, total: number) => {
      for (const row of [rows.get(place) as Row, all]) {
        for (const part of [row, row.channels[channel]]) {
          part.count += count;
          part.total = roundMoney(part.total + total);
        }
      }
    };
    for (const sale of sales) add(sale.restaurantId, sale.channel, sale._count._all, sale._sum.total ?? 0);
    for (const order of online) add(order.restaurantId, order.type === "DELIVERY" ? "DELIVERY" : "TAKEOUT", 1, foodOf(order));

    // The same dish of the brand is one line, wherever it was sold
    const products = new Map<number, { id: number; name: string; quantity: number; total: number }>();
    for (const { quantity, price, variant } of items) {
      const id = variant.sourceId ?? variant.id;
      const line = products.get(id) ?? { id, name: `${variant.menuItem.name} (${variant.name})`, quantity: 0, total: 0 };
      products.set(id, { ...line, quantity: line.quantity + quantity, total: roundMoney(line.total + price * quantity) });
    }

    return res.status(200).json({
      success: true,
      places: places.map(({ id, name, parentId }) => ({ id, name, isCentral: !parentId, ...(rows.get(id) as Row) })).sort((a, b) => b.total - a.total),
      total: all,
      products: [...products.values()].sort((a, b) => b.total - a.total).slice(0, 10),
    });
  } catch (error) {
    next(error);
  }
}

export async function getDashboardData(req: Request, res: Response, next: NextFunction) {
  try {
    const restaurantId = req.restaurantId;
    if (!restaurantId) {
      return res.status(400).json({ success: false, message: "Restaurant context is required" });
    }

    // Days of Ecuador, whatever the time zone of the server (Render runs in UTC)
    const today = ecuadorDayStart(new Date());
    const sevenDaysAgo = new Date(today.getTime() - 7 * DAY_MS);

    // 1. Sales last 7 days
    const salesLast7Days = await prisma.sale.findMany({
      where: {
        restaurantId,
        createdAt: { gte: sevenDaysAgo },
      },
      select: {
        total: true,
        createdAt: true,
      },
    });

    // Pedidos en linea entregados antes del 22 dic: no tienen venta registrada.
    // Cuenta la comida; el envio es del motorizado
    const deliveredOnline = await prisma.order.findMany({
      where: {
        restaurantId,
        status: "DELIVERED",
        sale: null,
        type: { in: ["DELIVERY", "TAKEOUT"] },
        updatedAt: { gte: sevenDaysAgo },
      },
      select: { total: true, shippingCost: true, updatedAt: true },
    });
    for (const order of deliveredOnline) {
      salesLast7Days.push({
        total: Math.max(0, order.total - (order.shippingCost || 0)),
        createdAt: order.updatedAt,
      });
    }

    // Group sales by day of week
    const salesByDay = Array.from({ length: 7 }).map((_, i) => {
      const start = new Date(today.getTime() - i * DAY_MS);
      const d = new Date(start.getTime() + 12 * 60 * 60 * 1000);
      const dayOfWeek = new Date(start.getTime() - ECUADOR_MS).getUTCDay(); // 0 (Sun) - 6 (Sat)
      const dayName = d.toLocaleDateString("es-EC", { weekday: "short", timeZone: "America/Guayaquil" });

      const total = salesLast7Days
        .filter((s) => s.createdAt >= start && s.createdAt.getTime() < start.getTime() + DAY_MS)
        .reduce((sum, s) => sum + s.total, 0);

      return {
        dayName,
        dayOfWeek,
        dateString: d.toLocaleDateString("es-EC", { timeZone: "America/Guayaquil" }),
        total: Math.round(total * 100) / 100,
      };
    }).reverse();

    // 2. Load daily sales targets (goals)
    const targets = await prisma.salesTarget.findMany({
      where: { restaurantId },
    });

    const salesByDayWithTarget = salesByDay.map((day) => {
      const target = targets.find((t) => t.dayOfWeek === day.dayOfWeek);
      return {
        ...day,
        targetAmount: target ? target.targetAmount : 0.0,
      };
    });

    // 3. Key indicators (today's sales, active tables count, pending orders)
    const todaySales = Math.round(salesLast7Days.filter((s) => s.createdAt >= today).reduce((sum, s) => sum + s.total, 0) * 100) / 100;

    const activeTablesCount = await prisma.table.count({
      where: { diningArea: { restaurantId }, status: "OCCUPIED" },
    });

    const pendingOrdersCount = await prisma.order.count({
      where: { restaurantId, status: "PENDING" },
    });

    // 4. Top selling items today
    const orderItemsToday = await prisma.orderItem.findMany({
      where: {
        order: {
          restaurantId,
          // Solo lo vendido: pedidos cobrados o entregados (no los pendientes ni las mesas sin cobrar)
          createdAt: { gte: today },
          status: "DELIVERED",
        },
      },
      include: {
        variant: {
          include: { menuItem: true },
        },
      },
    });

    const topItemsTodayMap = new Map<string, { name: string; quantity: number; total: number }>();
    for (const item of orderItemsToday) {
      const key = `${item.variantId}`;
      const name = `${item.variant.menuItem.name} (${item.variant.name})`;
      const existing = topItemsTodayMap.get(key) || { name, quantity: 0, total: 0 };
      topItemsTodayMap.set(key, {
        name,
        quantity: existing.quantity + item.quantity,
        total: existing.total + item.price * item.quantity,
      });
    }

    const topItemsToday = Array.from(topItemsTodayMap.values())
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 5);

    return res.status(200).json({
      success: true,
      dashboard: {
        salesHistory: salesByDayWithTarget,
        indicators: {
          todaySales,
          activeTables: activeTablesCount,
          pendingOrders: pendingOrdersCount,
        },
        topSellingToday: topItemsToday,
      },
    });
  } catch (error) {
    next(error);
  }
}

export async function getSalesReport(req: Request, res: Response, next: NextFunction) {
  try {
    const restaurantId = req.restaurantId;
    const { startDate, endDate } = req.query;

    if (!restaurantId) {
      return res.status(400).json({ success: false, message: "Restaurant context is required" });
    }

    const { start, end } = getReportRange(startDate, endDate);

    const sales = await prisma.sale.findMany({
      where: {
        restaurantId,
        createdAt: { gte: start, lte: end },
      },
      include: {
        client: true,
        docType: true,
      },
      orderBy: { createdAt: "desc" },
    });

    const totalDiscounts = sales.reduce((sum, s) => sum + s.discount, 0);
    const totalTaxes = sales.reduce((sum, s) => sum + s.taxValue, 0);

    const online = await withoutSale(restaurantId, start, end);
    const channels = emptyChannels();
    const add = (channel: keyof typeof channels, total: number) => {
      channels[channel].count += 1;
      channels[channel].total = roundMoney(channels[channel].total + total);
    };
    for (const sale of sales) add(sale.channel, sale.total);
    for (const order of online) add(order.type === "DELIVERY" ? "DELIVERY" : "TAKEOUT", foodOf(order));
    const onlineTotal = roundMoney(channels.TAKEOUT.total + channels.DELIVERY.total);

    return res.status(200).json({
      success: true,
      summary: {
        count: sales.length + online.length,
        registerCount: channels.REGISTER.count,
        registerTotal: channels.REGISTER.total,
        onlineCount: channels.TAKEOUT.count + channels.DELIVERY.count,
        onlineTotal,
        channels,
        total: roundMoney(channels.REGISTER.total + onlineTotal),
        discounts: totalDiscounts,
        taxes: totalTaxes,
      },
      sales,
    });
  } catch (error) {
    next(error);
  }
}

export async function getProductSalesReport(req: Request, res: Response, next: NextFunction) {
  try {
    const restaurantId = req.restaurantId;
    const { startDate, endDate } = req.query;

    if (!restaurantId) {
      return res.status(400).json({ success: false, message: "Restaurant context is required" });
    }

    const { start, end } = getReportRange(startDate, endDate);

    const orderItems = await prisma.orderItem.findMany({
      where: {
        order: {
          restaurantId,
          // Solo lo vendido: pedidos cobrados o entregados (no los pendientes ni las mesas sin cobrar)
          createdAt: { gte: start, lte: end },
          status: "DELIVERED",
        },
      },
      include: {
        variant: {
          include: { menuItem: true },
        },
      },
    });

    const productMap = new Map<string, { id: number; name: string; quantity: number; salesTotal: number }>();
    for (const item of orderItems) {
      const key = `${item.variantId}`;
      const name = `${item.variant.menuItem.name} (${item.variant.name})`;
      const existing = productMap.get(key) || { id: item.variantId, name, quantity: 0, salesTotal: 0 };
      productMap.set(key, {
        id: item.variantId,
        name,
        quantity: existing.quantity + item.quantity,
        salesTotal: existing.salesTotal + item.price * item.quantity,
      });
    }

    const products = Array.from(productMap.values()).sort((a, b) => b.salesTotal - a.salesTotal);

    return res.status(200).json({ success: true, products });
  } catch (error) {
    next(error);
  }
}

export async function getWaiterReport(req: Request, res: Response, next: NextFunction) {
  try {
    const restaurantId = req.restaurantId;
    const { startDate, endDate } = req.query;

    if (!restaurantId) {
      return res.status(400).json({ success: false, message: "Restaurant context is required" });
    }

    const { start, end } = getReportRange(startDate, endDate);

    // Get DINE_IN orders grouped by mozo
    const orders = await prisma.order.findMany({
      where: {
        restaurantId,
        type: OrderType.DINE_IN,
        createdAt: { gte: start, lte: end },
        status: { not: "CANCELLED" },
      },
      include: {
        mozo: { select: { id: true, name: true, role: true } },
      },
    });

    const mozoMap = new Map<string, { id: number; name: string; orderCount: number; salesTotal: number }>();
    for (const order of orders) {
      if (!order.mozo) continue;
      const key = `${order.mozoId}`;
      const existing = mozoMap.get(key) || { id: order.mozo.id, name: order.mozo.name, orderCount: 0, salesTotal: 0 };
      mozoMap.set(key, {
        id: order.mozo.id,
        name: order.mozo.name,
        // A part paid separately belongs to the same table order
        orderCount: existing.orderCount + (order.splitFromId ? 0 : 1),
        salesTotal: existing.salesTotal + order.total,
      });
    }

    const waiters = Array.from(mozoMap.values()).sort((a, b) => b.salesTotal - a.salesTotal);

    // Dishes each person prepared in the kitchen, in the same dates
    const prepared = await prisma.orderItem.groupBy({
      by: ["preparedById"],
      where: {
        preparedById: { not: null },
        order: { restaurantId, createdAt: { gte: start, lte: end }, status: { not: "CANCELLED" } },
      },
      _sum: { quantity: true },
    });
    const cookIds = prepared.map((row) => row.preparedById as number);
    const cookUsers = await prisma.user.findMany({
      where: { id: { in: cookIds }, restaurantId },
      select: { id: true, name: true },
    });
    const cooks = cookUsers
      .map((cook) => ({
        id: cook.id,
        name: cook.name,
        dishCount: prepared.find((row) => row.preparedById === cook.id)?._sum.quantity || 0,
      }))
      .sort((a, b) => b.dishCount - a.dishCount);

    return res.status(200).json({ success: true, waiters, cooks });
  } catch (error) {
    next(error);
  }
}
export enum OrderType {
  DINE_IN = "DINE_IN",
  TAKEOUT = "TAKEOUT",
  DELIVERY = "DELIVERY",
}
