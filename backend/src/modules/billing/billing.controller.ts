import { Request, Response, NextFunction } from "express";
import { Issuer, Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { productionAllowed } from "../../services/sri/sri-client";
import { readSignature, SignatureError } from "../../services/sri/sri-signer";
import { canEncryptSecrets, encryptSecret } from "../../utils/secrets";
import { isValidEmail, isValidPhone, isValidRuc } from "../../utils/validation";
import { lockRestaurant } from "../sales/closeOrder";
import { processWaitingInvoices } from "./invoiceQueue";
import { getEnvironment } from "./issueInvoice";

export const REGIMES = ["REGIMEN GENERAL", "RIMPE EMPRENDEDOR", "RIMPE NEGOCIO POPULAR"];
const MAX_SIGNATURE_CHARS = 200 * 1024;

// The signature and its password never leave the server: only whether they are there and until when
function toPublicIssuer(issuer: Issuer) {
  return {
    ruc: issuer.ruc,
    razonSocial: issuer.razonSocial,
    nombreEmpresa: issuer.nombreEmpresa,
    direccion: issuer.direccion,
    email: issuer.email,
    celular: issuer.celular,
    establecimiento: issuer.establecimiento,
    puntoEmision: issuer.puntoEmision,
    regimen: issuer.regimen,
    obligadoContabilidad: issuer.obligadoContabilidad,
    startSecuencial: issuer.startSecuencial,
    ambiente: getEnvironment(issuer),
    hasSignature: Boolean(issuer.firmaElectronica && issuer.codigoSri),
    firmaVence: issuer.firmaVence,
  };
}

async function findIssuer(restaurantId: number) {
  const restaurant = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { issuer: true } });
  return restaurant?.issuer ?? null;
}

export async function getIssuer(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.restaurantId) return res.status(400).json({ success: false, message: "Restaurant context is required" });
    const issuer = await findIssuer(req.restaurantId);
    return res.status(200).json({ success: true, issuer: issuer && toPublicIssuer(issuer), productionAllowed: productionAllowed() });
  } catch (error) {
    next(error);
  }
}

function readIssuer(body: Record<string, unknown>) {
  const text = (value: unknown) => (typeof value === "string" || typeof value === "number" ? String(value).replace(/\s+/g, " ").trim() : "");
  const data = {
    ruc: text(body.ruc),
    razonSocial: text(body.razonSocial),
    nombreEmpresa: text(body.nombreEmpresa),
    direccion: text(body.direccion),
    email: text(body.email),
    celular: text(body.celular),
    establecimiento: text(body.establecimiento),
    puntoEmision: text(body.puntoEmision),
    regimen: text(body.regimen),
    obligadoContabilidad: body.obligadoContabilidad === true,
    startSecuencial: text(body.startSecuencial),
  };
  const isSeries = (value: string) => /^\d{3}$/.test(value) && value !== "000";
  let error: string | null = null;
  if (!isValidRuc(data.ruc)) error = "El RUC no es válido. Debe tener 13 números.";
  else if (data.razonSocial.length < 3 || data.razonSocial.length > 190) error = "Escribe la razón social como consta en el RUC.";
  else if (data.nombreEmpresa.length > 190) error = "El nombre comercial es muy largo.";
  else if (data.direccion.length < 5 || data.direccion.length > 190) error = "Escribe la dirección como consta en el RUC.";
  else if (!isValidEmail(data.email)) error = "El correo no es válido.";
  else if (!isValidPhone(data.celular)) error = "El celular no es válido.";
  else if (!isSeries(data.establecimiento)) error = "El establecimiento son 3 números, por ejemplo 001.";
  else if (!isSeries(data.puntoEmision)) error = "El punto de emisión son 3 números, por ejemplo 001.";
  else if (!REGIMES.includes(data.regimen)) error = "Elige el régimen del RUC.";
  else if (!/^\d{1,9}$/.test(data.startSecuencial) || Number(data.startSecuencial) < 1) error = "El número inicial debe ser 1 o más.";
  return { error, data: { ...data, startSecuencial: data.startSecuencial.padStart(9, "0") } };
}

export async function saveIssuer(req: Request, res: Response, next: NextFunction) {
  try {
    const restaurantId = req.restaurantId;
    if (!restaurantId) return res.status(400).json({ success: false, message: "Restaurant context is required" });
    const { error, data } = readIssuer(req.body ?? {});
    if (error) return res.status(400).json({ success: false, message: error });
    const ambiente = req.body.ambiente === undefined ? undefined : Number(req.body.ambiente);
    if (ambiente !== undefined && ambiente !== 1 && !(ambiente === 2 && productionAllowed())) {
      return res.status(400).json({ success: false, message: "Las facturas reales todavía no están habilitadas en el servidor." });
    }

    const issuer = await prisma.$transaction(async (tx) => {
      await lockRestaurant(tx, restaurantId);
      const { issuerId } = await tx.restaurant.findUniqueOrThrow({ where: { id: restaurantId }, select: { issuerId: true } });
      if (!issuerId) {
        return tx.issuer.create({ data: { ...data, ambiente, nombres: "", apellidos: "", restaurant: { connect: { id: restaurantId } } } });
      }
      const current = await tx.issuer.findUniqueOrThrow({ where: { id: issuerId } });
      if (current.ruc !== data.ruc) {
        const used = await tx.invoice.count({ where: { issuerId, OR: [{ estado: { in: ["AUTORIZADA", "EN_PROCESO"] } }, { estado: "PENDIENTE", xmlFirmado: { not: null } }] } });
        if (used > 0) return null;
      }
      return tx.issuer.update({ where: { id: issuerId }, data: { ...data, ambiente } });
    });
    if (!issuer) {
      return res.status(409).json({ success: false, message: "No se puede cambiar el RUC: ya hay facturas emitidas con el actual. Escribe a soporte de GoEats." });
    }
    return res.status(200).json({ success: true, message: "Datos de facturación guardados.", issuer: toPublicIssuer(issuer) });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return res.status(409).json({ success: false, message: "Ese RUC ya está registrado en otro restaurante de GoEats." });
    }
    next(error);
  }
}

export async function saveSignature(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.restaurantId) return res.status(400).json({ success: false, message: "Restaurant context is required" });
    const { file, password } = req.body ?? {};
    if (typeof file !== "string" || !file || file.length > MAX_SIGNATURE_CHARS) {
      return res.status(400).json({ success: false, message: "Elige el archivo .p12 de tu firma electrónica." });
    }
    if (typeof password !== "string" || !password || Buffer.byteLength(password) > 100) {
      return res.status(400).json({ success: false, message: "Escribe la clave de la firma." });
    }
    if (!canEncryptSecrets()) {
      return res.status(400).json({ success: false, message: "No se puede guardar la firma: falta configurar DATA_ENCRYPTION_KEY en el servidor." });
    }
    const issuer = await findIssuer(req.restaurantId);
    if (!issuer) return res.status(409).json({ success: false, message: "Primero guarda los datos de facturación." });

    const signature = readSignature(file, password);
    const saved = await prisma.issuer.update({
      where: { id: issuer.id },
      data: { firmaElectronica: encryptSecret(signature.p12Base64), codigoSri: encryptSecret(password), firmaVence: signature.expiresAt },
    });
    // The invoices that were waiting for it leave now
    processWaitingInvoices().catch((error) => console.error("[Billing] Could not process the waiting invoices:", error));
    return res.status(200).json({ success: true, message: "Firma guardada.", issuer: toPublicIssuer(saved) });
  } catch (error) {
    if (error instanceof SignatureError) return res.status(400).json({ success: false, message: error.message });
    next(error);
  }
}

export async function deleteSignature(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.restaurantId) return res.status(400).json({ success: false, message: "Restaurant context is required" });
    const issuer = await findIssuer(req.restaurantId);
    if (!issuer) return res.status(404).json({ success: false, message: "Primero guarda los datos de facturación." });
    const saved = await prisma.issuer.update({ where: { id: issuer.id }, data: { firmaElectronica: null, codigoSri: null, firmaVence: null } });
    return res.status(200).json({ success: true, message: "Firma quitada.", issuer: toPublicIssuer(saved) });
  } catch (error) {
    next(error);
  }
}
