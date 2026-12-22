import { Prisma } from "@prisma/client";
import type { Server } from "socket.io";
import { prisma } from "../../config/database";
import { SriClient, type SriMensaje } from "../../services/sri/sri-client";
import { signXml } from "../../services/sri/sri-signer";
import { decryptSecret } from "../../utils/secrets";
import { escapeHtml } from "../../utils/validation";
import { NotificationService } from "../notifications/notification.service";
import { emailInvoice } from "./invoiceDocument";
import { issueInvoice } from "./issueInvoice";
import { getRetryDelayMinutes } from "./retryDelay";

// Sends the invoices to the SRI, asks for their answer and tries again when it is down.
// PENDIENTE: not received yet, the same signed file is sent again. EN_PROCESO: received, only asked for.
const WATCH_EVERY_MS = 30 * 1000;
// Longer than the slowest send. If the server stops halfway, another one takes the invoice afterwards
const RESERVED_MS = 2 * 60 * 1000;
const ANSWER_WAIT_MS = 2000;
const AT_THE_SAME_TIME = 5;

// The SRI already has this key: 43 registered, 70 being processed
const ALREADY_RECEIVED = ["43", "70"];
// 50: internal error of the SRI, nothing to correct
const SRI_FAILURE = ["50"];

const sri = new SriClient();
let io: Server | undefined;

const readMessages = (messages: SriMensaje[]) =>
  messages.map((m) => [m.mensaje, m.informacionAdicional].filter(Boolean).join(": ")).join(" | ").slice(0, 1000);
const hasCode = (messages: SriMensaje[], codes: string[]) => messages.some((m) => codes.includes(String(m.identificador)));

// The owner finds out by email. The Ventas screen shows it too
async function warnOwner(invoiceId: number, reason: string) {
  const invoice = await prisma.invoice.findUnique({
    where: { id: invoiceId },
    select: { secuencial: true, establecimiento: true, puntoEmision: true, issuer: { select: { email: true } } },
  });
  if (!invoice?.issuer.email) return;
  const number = `${invoice.establecimiento}-${invoice.puntoEmision}-${invoice.secuencial}`;
  await NotificationService.sendDirectMail({
    to: invoice.issuer.email,
    subject: `La factura ${number} necesita tu atención`,
    html: `<p>La factura <strong>${escapeHtml(number)}</strong> no está autorizada por el SRI.</p><p>Motivo: ${escapeHtml(reason)}</p><p>Ábrela en GoEats, en Ventas, para corregirla y volver a enviarla.</p>`,
    fromName: "GoEats",
  });
}

async function send(id: number) {
  const now = new Date();
  const reservedUntil = new Date(now.getTime() + RESERVED_MS);
  // Only one server gets it: the others find it reserved
  const { count } = await prisma.invoice.updateMany({
    where: {
      id,
      estado: { in: ["PENDIENTE", "EN_PROCESO"] },
      proximoIntento: { lte: now },
      OR: [{ reservadaHasta: null }, { reservadaHasta: { lte: now } }],
    },
    data: { reservadaHasta: reservedUntil },
  });
  if (count === 0) return;

  const invoice = await prisma.invoice.findUniqueOrThrow({ where: { id }, include: { issuer: true, sale: { select: { restaurantId: true } } } });
  const key = invoice.claveAcceso as string;
  let state = invoice.estado;
  let attempts = invoice.intentos;
  let signed = invoice.xmlFirmado;

  const update = (data: Prisma.InvoiceUpdateManyMutationInput) => prisma.invoice.updateMany({ where: { id, reservadaHasta: reservedUntil }, data });
  const finish = async (data: Prisma.InvoiceUpdateManyMutationInput, warning?: string) => {
    const saved = await update({ ...data, reservadaHasta: null });
    if (saved.count === 0) return;
    if (invoice.sale) io?.to(`restaurant-${invoice.sale.restaurantId}`).emit("invoice-updated", { invoiceId: id, saleId: invoice.saleId, estado: data.estado });
    if (warning) warnOwner(id, warning).catch((error) => console.warn("[Billing] Could not warn the owner:", error?.message));
  };
  const tryLater = (reason: string) => {
    const minutes = getRetryDelayMinutes(++attempts);
    const stopped = minutes === null ? `Se intentó durante 24 horas sin respuesta del SRI. ${reason}` : undefined;
    return finish(
      { estado: state, intentos: attempts, observaciones: stopped ?? reason, proximoIntento: minutes === null ? null : new Date(Date.now() + minutes * 60 * 1000) },
      stopped
    );
  };
  const stop = (estado: string, reason: string) => finish({ estado, observaciones: reason, proximoIntento: null }, reason);

  try {
    if (state === "PENDIENTE") {
      if (!signed) {
        const { firmaElectronica, codigoSri, firmaVence } = invoice.issuer;
        if (!firmaElectronica || !codigoSri || (firmaVence && firmaVence <= now)) {
          return await finish({
            estado: "SIN_FIRMA",
            proximoIntento: null,
            observaciones: firmaElectronica ? "La firma electrónica está vencida." : "Falta subir la firma electrónica.",
          });
        }
        try {
          signed = await signXml(invoice.xmlNoFirmado as string, decryptSecret(firmaElectronica), decryptSecret(codigoSri));
        } catch {
          return await stop("DEVUELTA", "No se pudo firmar la factura. Vuelve a subir la firma electrónica.");
        }
        // Saved before sending: if the answer is lost, the same file is sent again
        if ((await update({ xmlFirmado: signed })).count === 0) return;
      }

      const reception = await sri.validarComprobante(Buffer.from(signed, "utf8").toString("base64"), invoice.tipoAmbiente);
      if (reception.estado !== "RECIBIDA" && !hasCode(reception.mensajes, ALREADY_RECEIVED)) {
        const reason = readMessages(reception.mensajes) || "El SRI no dio un motivo.";
        if (reception.estado !== "DEVUELTA" || hasCode(reception.mensajes, SRI_FAILURE)) return await tryLater(reason);
        return await stop("DEVUELTA", reason);
      }
      state = "EN_PROCESO";
      attempts = 0;
      if ((await update({ estado: state, intentos: 0, observaciones: null })).count === 0) return;
      await new Promise((resolve) => setTimeout(resolve, ANSWER_WAIT_MS));
    }

    const answer = await sri.autorizacionComprobante(key, invoice.tipoAmbiente);
    if (answer.estado === "AUTORIZADO") {
      await finish({
        estado: "AUTORIZADA",
        xmlAutorizado: answer.comprobanteXml || signed,
        fechaAutorizacion: answer.fechaAutorizacion ?? null,
        observaciones: null,
        proximoIntento: null,
      });
      emailInvoice(id).catch((error) => console.error(`[Billing] Could not email invoice ${id}:`, error?.message));
      return;
    }
    const reason = readMessages(answer.mensajes);
    if (["NO AUTORIZADO", "RECHAZADA"].includes(answer.estado)) return await stop("RECHAZADA", reason || "El SRI no dio un motivo.");
    await tryLater(reason || "El SRI la recibió y todavía no responde.");
  } catch (error) {
    console.error(`[Billing] Could not process invoice ${id}:`, error);
    await tryLater("Hubo un error al procesarla.");
  }
}

// Sends one invoice right away, without making anybody wait
export function processInvoice(id: number) {
  send(id).catch((error) => console.error(`[Billing] Could not process invoice ${id}:`, error));
}

async function sendAll(ids: number[]) {
  for (let i = 0; i < ids.length; i += AT_THE_SAME_TIME) {
    await Promise.allSettled(ids.slice(i, i + AT_THE_SAME_TIME).map(send));
  }
}

export async function processWaitingInvoices() {
  const now = new Date();
  // The signature arrived: these are written again with the current date and data
  const unsigned = await prisma.invoice.findMany({
    where: { estado: "SIN_FIRMA", saleId: { not: null }, issuer: { firmaElectronica: { not: null }, firmaVence: { gt: now } } },
    select: { saleId: true, sale: { select: { restaurantId: true } } },
    orderBy: { id: "asc" },
    take: 50,
  });
  for (const { saleId, sale } of unsigned) {
    if (saleId && sale) await issueInvoice(sale.restaurantId, saleId).catch((error) => console.error(`[Billing] Could not prepare the invoice of sale ${saleId}:`, error?.message));
  }

  const waiting = await prisma.invoice.findMany({
    where: { estado: { in: ["PENDIENTE", "EN_PROCESO"] }, proximoIntento: { lte: new Date() }, OR: [{ reservadaHasta: null }, { reservadaHasta: { lte: now } }] },
    select: { id: true },
    orderBy: { proximoIntento: "asc" },
    take: 50,
  });
  await sendAll(waiting.map((invoice) => invoice.id));
}

export function startInvoiceQueue(server: Server) {
  io = server;
  let running = false;
  const run = async () => {
    if (running) return;
    running = true;
    try {
      await processWaitingInvoices();
    } catch (error) {
      console.error("[Billing] Could not process the waiting invoices:", error);
    } finally {
      running = false;
    }
  };
  setTimeout(run, 5 * 1000).unref();
  const timer = setInterval(run, WATCH_EVERY_MS);
  timer.unref();
  return timer;
}
