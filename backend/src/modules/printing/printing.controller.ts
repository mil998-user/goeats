import { NextFunction, Request, Response } from "express";
import { KitchenMode, KitchenTicketKind, OrderType } from "@prisma/client";
import { prisma } from "../../config/database";
import { announceTickets, copyTicket, createTicket, getPrinter, startTickets, stopTickets, type TicketData } from "../kitchen/kitchenTickets";
import { claimJob, claimNextJob, finishJob, listPending, showJob } from "./printQueue";

const readStation = (value: unknown) => (typeof value === "string" && /^[\w-]{8,64}$/.test(value) ? value : null);
const fail = (res: Response, status: number, message: string) => res.status(status).json({ success: false, message });

// Every route needs a restaurant; the administrator may arrive without one
const handler = (run: (req: Request, res: Response, restaurantId: number) => Promise<unknown>) => async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.restaurantId) return fail(res, 400, "Falta elegir el restaurante.");
    await run(req, res, req.restaurantId);
  } catch (error) {
    next(error);
  }
};

const wasTested = async (restaurantId: number) =>
  (await prisma.printJob.count({ where: { printer: { restaurantId }, status: "PRINTED", ticket: { kind: KitchenTicketKind.TEST } } })) > 0;

const ONLINE_MS = 60 * 1000;

export const getPrinting = handler(async (req, res, restaurantId) => {
  // The device that prints asks every few seconds: that is how the owner knows it is on
  const stationId = readStation(req.query.station);
  if (stationId) await prisma.printer.updateMany({ where: { restaurantId, stationId }, data: { lastSeenAt: new Date() } });
  const [restaurant, printer, waiting, tested] = await Promise.all([
    prisma.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { kitchenMode: true, readyReminderMin: true } }),
    prisma.printer.findFirst({
      where: { restaurantId },
      orderBy: { id: "asc" },
      select: { id: true, name: true, paperWidth: true, stationId: true, lastSeenAt: true },
    }),
    listPending(restaurantId),
    wasTested(restaurantId),
  ]);
  res.json({
    success: true,
    mode: restaurant.kitchenMode,
    readyReminderMin: restaurant.readyReminderMin,
    printer: printer && {
      id: printer.id,
      name: printer.name,
      paperWidth: printer.paperWidth,
      stationId: printer.stationId,
      online: !!printer.lastSeenAt && Date.now() - printer.lastSeenAt.getTime() < ONLINE_MS,
    },
    waiting,
    tested,
  });
});

export const updateMode = handler(async (req, res, restaurantId) => {
  const mode = req.body?.mode;
  if (mode !== KitchenMode.SCREEN && mode !== KitchenMode.TICKETS) return fail(res, 400, "Elige cómo trabaja tu cocina.");
  if (mode === KitchenMode.TICKETS && !(await wasTested(restaurantId))) {
    return fail(res, 409, "Primero imprime la comanda de prueba, para saber que tu cocina recibirá los pedidos.");
  }
  const sent = await prisma.$transaction(
    async (tx) => {
      const changed = await tx.restaurant.updateMany({ where: { id: restaurantId, kitchenMode: { not: mode } }, data: { kitchenMode: mode } });
      if (changed.count === 0) return 0;
      return mode === KitchenMode.TICKETS ? startTickets(tx, restaurantId) : stopTickets(tx, restaurantId);
    },
    { timeout: 30_000 }
  );
  const io = req.app.get("io");
  announceTickets(io, restaurantId);
  io?.to(`restaurant-${restaurantId}`).emit("kitchen-mode-changed", { mode });
  res.json({ success: true, mode, sent });
});

export const updateSettings = handler(async (req, res, restaurantId) => {
  const { paperWidth, readyReminderMin } = req.body ?? {};
  if (paperWidth !== undefined && paperWidth !== 58 && paperWidth !== 80) return fail(res, 400, "El papel debe ser de 58 u 80 mm.");
  if (readyReminderMin !== undefined && !(Number.isInteger(readyReminderMin) && readyReminderMin >= 5 && readyReminderMin <= 120)) {
    return fail(res, 400, "El recordatorio debe ser de 5 a 120 minutos.");
  }
  await prisma.$transaction(async (tx) => {
    if (paperWidth !== undefined) await tx.printer.update({ where: { id: (await getPrinter(tx, restaurantId)).id }, data: { paperWidth } });
    if (readyReminderMin !== undefined) await tx.restaurant.update({ where: { id: restaurantId }, data: { readyReminderMin } });
  });
  announceTickets(req.app.get("io"), restaurantId);
  res.json({ success: true, message: "Guardado." });
});

// The device that prints. Choosing another one replaces it
export const updateStation = handler(async (req, res, restaurantId) => {
  const stationId = readStation(req.body?.stationId);
  const name = typeof req.body?.name === "string" ? req.body.name.replace(/\s+/g, " ").trim().slice(0, 60) : "";
  if (!stationId || !name) return fail(res, 400, "No pudimos reconocer este equipo. Recarga la página.");
  await prisma.$transaction(async (tx) => {
    await tx.printer.update({ where: { id: (await getPrinter(tx, restaurantId)).id }, data: { stationId, name, lastSeenAt: new Date() } });
  });
  announceTickets(req.app.get("io"), restaurantId);
  res.json({ success: true, message: "Este equipo imprime las comandas." });
});

export const createTest = handler(async (req, res, restaurantId) => {
  const dish = { variantId: 0, comments: null, choices: null, forTable: null };
  const data: TicketData = {
    type: OrderType.DINE_IN,
    tableName: "PRUEBA",
    customerName: "",
    note: "Si lees esto en la cocina, la impresora está lista.",
    items: [{ ...dish, name: "Comanda de prueba", variant: null, quantity: 1, comments: "Ñandú, café, piña" }],
    voided: [],
  };
  const job = await prisma.$transaction(async (tx) => {
    // Only the last test matters
    await tx.printJob.updateMany({
      where: { printer: { restaurantId }, status: { in: ["WAITING", "SENT"] }, ticket: { kind: KitchenTicketKind.TEST } },
      data: { status: "DISCARDED", doneAt: new Date() },
    });
    return createTicket(tx, restaurantId, { kind: KitchenTicketKind.TEST, orderId: null, data });
  });
  announceTickets(req.app.get("io"), restaurantId);
  res.status(201).json({ success: true, job: showJob(job) });
});

export const takeNext = handler(async (req, res, restaurantId) => {
  const stationId = readStation(req.body?.stationId);
  const mine = stationId ? await prisma.printer.updateMany({ where: { restaurantId, stationId }, data: { lastSeenAt: new Date() } }) : { count: 0 };
  if (mine.count === 0) return fail(res, 409, "Ahora otro equipo imprime las comandas.");
  const job = await claimNextJob(restaurantId);
  if (job) announceTickets(req.app.get("io"), restaurantId);
  res.json({ success: true, job });
});

// Any device of the restaurant can print one that did not come out
export const takeJob = handler(async (req, res, restaurantId) => {
  const id = Number(req.params.id);
  const job = await claimJob(restaurantId, id);
  if (!job) return fail(res, 409, "Esa comanda ya se está imprimiendo o ya salió.");
  announceTickets(req.app.get("io"), restaurantId);
  res.json({ success: true, job });
});

export const markDone = handler(async (req, res, restaurantId) => {
  if (!(await finishJob(restaurantId, Number(req.params.id), req.body?.told === true))) return fail(res, 404, "Comanda no encontrada.");
  announceTickets(req.app.get("io"), restaurantId);
  res.json({ success: true });
});

export const copyOrder = handler(async (req, res, restaurantId) => {
  const id = Number(req.params.id);
  const order = await prisma.order.findFirst({ where: { id, restaurantId }, select: { restaurant: { select: { kitchenMode: true } } } });
  if (!order) return fail(res, 404, "Pedido no encontrado.");
  const job = order.restaurant.kitchenMode === KitchenMode.TICKETS ? await prisma.$transaction((tx) => copyTicket(tx, id)) : null;
  if (!job) return fail(res, 409, "Cocina todavía no recibe este pedido.");
  announceTickets(req.app.get("io"), restaurantId);
  res.status(201).json({ success: true, job: showJob(job) });
});
