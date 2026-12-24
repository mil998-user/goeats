import { PrintJobStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { jobWithTicket, type TicketData } from "../kitchen/kitchenTickets";

// Nobody confirmed that it was printed: it comes out again, marked as a possible copy
export const NO_ANSWER_MS = 60 * 1000;
// Older than this, someone decides: a printer switched on in the morning must not print last night's orders
export const EXPIRES_MS = 30 * 60 * 1000;
const PENDING: PrintJobStatus[] = [PrintJobStatus.WAITING, PrintJobStatus.SENT];

export function jobState(job: { status: PrintJobStatus; createdAt: Date; sentAt: Date | null }, now = new Date()) {
  if (job.status === PrintJobStatus.SENT) return job.sentAt && now.getTime() - job.sentAt.getTime() < NO_ANSWER_MS ? "SENDING" : "UNANSWERED";
  return now.getTime() - job.createdAt.getTime() > EXPIRES_MS ? "OLD" : "WAITING";
}

type Job = Prisma.PrintJobGetPayload<typeof jobWithTicket>;
export function showJob(job: Job, now = new Date()) {
  const data: TicketData = JSON.parse(job.ticket.dataJson);
  const state = jobState(job, now);
  const age = now.getTime() - job.createdAt.getTime();
  return {
    id: job.id,
    kind: job.ticket.kind,
    orderId: job.ticket.orderId,
    ...data,
    createdAt: job.ticket.createdAt,
    isCopy: job.isCopy,
    maybeCopy: job.maybeCopy,
    state,
    // Everybody at the restaurant is told: the kitchen has not received it
    late: state !== "SENDING" && age > NO_ANSWER_MS,
    minutes: Math.floor(age / 60000),
  };
}

async function reviveUnanswered(restaurantId: number, now: Date) {
  await prisma.printJob.updateMany({
    where: { printer: { restaurantId }, status: PrintJobStatus.SENT, sentAt: { lt: new Date(now.getTime() - NO_ANSWER_MS) } },
    data: { status: PrintJobStatus.WAITING, maybeCopy: true },
  });
}

export async function listPending(restaurantId: number, now = new Date()) {
  await reviveUnanswered(restaurantId, now);
  const jobs = await prisma.printJob.findMany({ where: { printer: { restaurantId }, status: { in: PENDING } }, orderBy: { id: "asc" }, take: 100, ...jobWithTicket });
  return jobs.map((job) => showJob(job, now));
}

// Only one device gets each ticket. Null when another one already has it
export async function claimJob(restaurantId: number, id: number, now = new Date()) {
  await reviveUnanswered(restaurantId, now);
  const claimed = await prisma.printJob.updateMany({
    where: { id, status: PrintJobStatus.WAITING, printer: { restaurantId } },
    data: { status: PrintJobStatus.SENT, sentAt: now },
  });
  return claimed.count === 0 ? null : showJob(await prisma.printJob.findUniqueOrThrow({ where: { id }, ...jobWithTicket }), now);
}

export async function claimNextJob(restaurantId: number, now = new Date()) {
  for (;;) {
    await reviveUnanswered(restaurantId, now);
    const next = await prisma.printJob.findFirst({
      where: { printer: { restaurantId }, status: PrintJobStatus.WAITING, createdAt: { gte: new Date(now.getTime() - EXPIRES_MS) } },
      orderBy: { id: "asc" },
      select: { id: true },
    });
    if (!next) return null;
    const job = await claimJob(restaurantId, next.id, now);
    if (job) return job;
  }
}

// told: nobody printed it, someone told the kitchen in person
export async function finishJob(restaurantId: number, id: number, told: boolean) {
  await prisma.printJob.updateMany({
    where: { id, printer: { restaurantId }, status: { in: PENDING } },
    data: { status: told ? PrintJobStatus.DISCARDED : PrintJobStatus.PRINTED, doneAt: new Date() },
  });
  return (await prisma.printJob.count({ where: { id, printer: { restaurantId } } })) > 0;
}
