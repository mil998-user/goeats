import { Request, Response, NextFunction } from "express";
import { Issuer, Prisma, Role } from "@prisma/client";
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

const placeFields = { id: true, name: true, parentId: true, address: true, issuer: true, invoiceEstab: true, invoicePoint: true, invoiceStart: true, invoiceAddress: true, parent: { select: { name: true, issuer: true } } } satisfies Prisma.RestaurantSelect;
type Place = Prisma.RestaurantGetPayload<{ select: typeof placeFields }>;
const findPlace = (id: number) => prisma.restaurant.findUniqueOrThrow({ where: { id }, select: placeFields });

// What a branch has of its own. The RUC, the signature and the environment are the ones of its central
const showPlace = (place: Place) => {
  const issuer = place.parentId ? place.parent?.issuer : place.issuer;
  return {
    issuer: issuer ? toPublicIssuer(issuer) : null,
    branch: place.parentId
      ? { central: place.parent?.name ?? "", establecimiento: place.invoiceEstab ?? "", puntoEmision: place.invoicePoint ?? "001", startSecuencial: place.invoiceStart ?? "1", direccion: place.invoiceAddress ?? place.address ?? "" }
      : null,
  };
};
const SIGNATURE_IN_CENTRAL = "La firma se maneja en tu local central. Sirve para todas tus sucursales.";
const REPEATED = (name: string) => `Ese número de establecimiento ya lo usa ${name}. Cada local tiene el suyo: míralo en tu RUC.`;

// Two places of the same RUC with the same establishment would give the same number to two invoices. The central must be locked
async function whoUses(tx: Prisma.TransactionClient, centralId: number, establecimiento: string, except: number) {
  const central = await tx.restaurant.findUniqueOrThrow({ where: { id: centralId }, select: { name: true, issuer: { select: { establecimiento: true } } } });
  if (except !== centralId && central.issuer?.establecimiento === establecimiento) return central.name;
  return (await tx.restaurant.findFirst({ where: { parentId: centralId, invoiceEstab: establecimiento, id: { not: except } }, select: { name: true } }))?.name ?? null;
}

export async function getIssuer(req: Request, res: Response, next: NextFunction) {
  try {
    if (!req.restaurantId) return res.status(400).json({ success: false, message: "Restaurant context is required" });
    return res.status(200).json({ success: true, ...showPlace(await findPlace(req.restaurantId)), productionAllowed: productionAllowed() });
  } catch (error) {
    next(error);
  }
}

const text = (value: unknown) => (typeof value === "string" || typeof value === "number" ? String(value).replace(/\s+/g, " ").trim() : "");
function seriesError({ establecimiento, puntoEmision, startSecuencial }: { establecimiento: string; puntoEmision: string; startSecuencial: string }) {
  const isSeries = (value: string) => /^\d{3}$/.test(value) && value !== "000";
  if (!isSeries(establecimiento)) return "El establecimiento son 3 números, por ejemplo 001.";
  if (!isSeries(puntoEmision)) return "El punto de emisión son 3 números, por ejemplo 001.";
  if (!/^\d{1,9}$/.test(startSecuencial) || Number(startSecuencial) < 1) return "El número inicial debe ser 1 o más.";
  return null;
}

function readIssuer(body: Record<string, unknown>) {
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
  let error: string | null = null;
  if (!isValidRuc(data.ruc)) error = "El RUC no es válido. Debe tener 13 números.";
  else if (data.razonSocial.length < 3 || data.razonSocial.length > 190) error = "Escribe la razón social como consta en el RUC.";
  else if (data.nombreEmpresa.length > 190) error = "El nombre comercial es muy largo.";
  else if (data.direccion.length < 5 || data.direccion.length > 190) error = "Escribe la dirección como consta en el RUC.";
  else if (!isValidEmail(data.email)) error = "El correo no es válido.";
  else if (!isValidPhone(data.celular)) error = "El celular no es válido.";
  else if (!REGIMES.includes(data.regimen)) error = "Elige el régimen del RUC.";
  else error = seriesError(data);
  return { error, data: { ...data, startSecuencial: data.startSecuencial.padStart(9, "0") } };
}

async function saveBranchSeries(req: Request, res: Response, place: Place) {
  const body = req.body ?? {};
  const data = { establecimiento: text(body.establecimiento), puntoEmision: text(body.puntoEmision), startSecuencial: text(body.startSecuencial), direccion: text(body.direccion) };
  const error = seriesError(data) ?? (data.direccion.length < 5 || data.direccion.length > 190 ? "Escribe la dirección de la sucursal como consta en el RUC." : null);
  if (error) return res.status(400).json({ success: false, message: error });
  if (!place.parent?.issuer) return res.status(409).json({ success: false, message: "Primero guarda los datos del RUC en tu local central." });
  const centralId = place.parentId as number;
  const usedBy = await prisma.$transaction(async (tx) => {
    await lockRestaurant(tx, centralId);
    const other = await whoUses(tx, centralId, data.establecimiento, place.id);
    if (!other) {
      await tx.restaurant.update({ where: { id: place.id }, data: { invoiceEstab: data.establecimiento, invoicePoint: data.puntoEmision, invoiceStart: data.startSecuencial.padStart(9, "0"), invoiceAddress: data.direccion } });
    }
    return other;
  });
  if (usedBy) return res.status(409).json({ success: false, message: REPEATED(usedBy) });
  return res.status(200).json({ success: true, message: "Numeración guardada.", ...showPlace(await findPlace(place.id)) });
}

export async function saveIssuer(req: Request, res: Response, next: NextFunction) {
  try {
    const restaurantId = req.restaurantId;
    if (!restaurantId) return res.status(400).json({ success: false, message: "Restaurant context is required" });
    if (req.user?.role === Role.ENCARGADO) return res.status(403).json({ success: false, message: "Solo el dueño cambia los datos de facturación." });
    const place = await findPlace(restaurantId);
    if (place.parentId) return await saveBranchSeries(req, res, place);
    const { error, data } = readIssuer(req.body ?? {});
    if (error) return res.status(400).json({ success: false, message: error });
    const ambiente = req.body.ambiente === undefined ? undefined : Number(req.body.ambiente);
    if (ambiente !== undefined && ambiente !== 1 && !(ambiente === 2 && productionAllowed())) {
      return res.status(400).json({ success: false, message: "Las facturas reales todavía no están habilitadas en el servidor." });
    }

    let usedBy: string | null = null;
    const issuer = await prisma.$transaction(async (tx) => {
      await lockRestaurant(tx, restaurantId);
      usedBy = await whoUses(tx, restaurantId, data.establecimiento, restaurantId);
      if (usedBy) return null;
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
    if (usedBy) return res.status(409).json({ success: false, message: REPEATED(usedBy) });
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
    const { parentId, issuer } = await findPlace(req.restaurantId);
    if (parentId) return res.status(409).json({ success: false, message: SIGNATURE_IN_CENTRAL });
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
    const { parentId, issuer } = await findPlace(req.restaurantId);
    if (parentId) return res.status(409).json({ success: false, message: SIGNATURE_IN_CENTRAL });
    if (!issuer) return res.status(404).json({ success: false, message: "Primero guarda los datos de facturación." });
    const saved = await prisma.issuer.update({ where: { id: issuer.id }, data: { firmaElectronica: null, codigoSri: null, firmaVence: null } });
    return res.status(200).json({ success: true, message: "Firma quitada.", issuer: toPublicIssuer(saved) });
  } catch (error) {
    next(error);
  }
}
