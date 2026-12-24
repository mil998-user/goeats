import { NextFunction, Request, Response } from "express";
import { Server } from "socket.io";
import { prisma } from "../../config/database";
import { getWebBase } from "../auth/passwordReset";
import { getPayGateway } from "./payphone";
import { confirmPayment, PLUS, Purchase, startCardPayment } from "./payments.service";

const publicIntent = (intent: { clientTransactionId: string; type: string; status: string; planName: string; amountCents: number }) => ({
  id: intent.clientTransactionId,
  type: intent.type,
  status: intent.status,
  planName: intent.planName,
  amount: intent.amountCents / 100,
});

export function getPaymentOptions(_req: Request, res: Response) {
  const gateway = getPayGateway();
  return res.status(200).json({ success: true, card: !!gateway, demo: !!gateway?.demo });
}

// Opens the page of PayPhone for something already checked, with the price of the server
export async function openCardPayment(req: Request, res: Response, purchase: Purchase) {
  const gateway = getPayGateway();
  if (!gateway) return res.status(409).json({ success: false, message: "El pago con tarjeta aún no está disponible. Puedes pagar por transferencia." });
  const webBase = getWebBase(process.env, req.headers.origin);
  if (!webBase) return res.status(500).json({ success: false, message: "Falta la dirección de la web en el servidor. Avísanos en Soporte." });
  try {
    const intent = await startCardPayment(gateway, req.user?.userId as number, purchase, webBase);
    return res.status(201).json({ success: true, payUrl: intent.payUrl, payment: publicIntent(intent) });
  } catch (error) {
    console.error("[Payments] Could not open PayPhone:", error instanceof Error ? error.message : error);
    return res.status(502).json({ success: false, message: "PayPhone no responde en este momento. No se te cobró nada. Intenta de nuevo en unos minutos." });
  }
}

export async function startPayment(req: Request, res: Response, next: NextFunction) {
  try {
    // The price always comes from the plan, never from the phone
    const planName = typeof req.body?.planName === "string" ? req.body.planName : "";
    const plan = planName ? await prisma.saaSPlan.findFirst({ where: { name: planName, type: PLUS } }) : null;
    if (!plan) return res.status(400).json({ success: false, message: "Ese plan ya no existe. Elige otro." });
    if (Math.abs(Number(req.body.amount) - plan.amount) > 0.001) {
      return res.status(409).json({ success: false, message: `El precio de este plan cambió a $${plan.amount.toFixed(2)}. Vuelve a abrir la página y revísalo.` });
    }

    return await openCardPayment(req, res, { type: PLUS, planName: plan.name, amount: plan.amount, reference: `GoEats Plus: ${plan.name}` });
  } catch (error) {
    next(error);
  }
}

export async function getPayment(req: Request, res: Response, next: NextFunction) {
  try {
    const intent = await prisma.paymentIntent.findFirst({ where: { clientTransactionId: String(req.params.id), userId: req.user?.userId } });
    if (!intent) return res.status(404).json({ success: false, message: "No encontramos ese pago." });
    return res.status(200).json({ success: true, payment: publicIntent(intent) });
  } catch (error) {
    next(error);
  }
}

// Called by the page where PayPhone leaves the customer. That window may have no session, so the long random number is the key
export async function returnFromPayphone(req: Request, res: Response, next: NextFunction) {
  try {
    const { id, clientTransactionId } = req.body ?? {};
    if (typeof clientTransactionId !== "string" || !/^GE-[0-9a-f]{32}$/.test(clientTransactionId)) {
      return res.status(400).json({ success: false, message: "No encontramos ese pago." });
    }
    const payphoneId = String(id ?? "");
    const intent = /^[1-9]\d{0,14}$/.test(payphoneId)
      ? await confirmPayment(req.app.get("io") as Server | undefined, clientTransactionId, payphoneId)
      : await prisma.paymentIntent.findUnique({ where: { clientTransactionId } }); // Closed with the X of the form
    if (!intent) return res.status(404).json({ success: false, message: "No encontramos ese pago." });
    return res.status(200).json({ success: true, payment: publicIntent(intent) });
  } catch (error) {
    next(error);
  }
}
