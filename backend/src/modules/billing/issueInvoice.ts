import crypto from "crypto";
import { Invoice, Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { getInvoiceAmounts } from "../../services/sri/invoiceLines";
import { productionAllowed } from "../../services/sri/sri-client";
import { generateClaveAcceso } from "../../services/sri/sri-utils";
import { generateInvoiceXml } from "../../services/sri/xml-generator";
import { hasRealEmail } from "../../utils/validation";
import { getNextNumber, lockRestaurant } from "../sales/closeOrder";
import { Invoicer, invoicerFields, readInvoicer } from "./invoicer";

type Tx = Prisma.TransactionClient;

export const FINAL_CONSUMER = "9999999999999";
// Above this amount the SRI asks who the buyer is. To confirm with the accountant
export const FINAL_CONSUMER_LIMIT = 50;

export class InvoiceError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export function getBuyerError(identification: string | undefined, total: number) {
  if ((identification && identification !== FINAL_CONSUMER) || total <= FINAL_CONSUMER_LIMIT) return null;
  return `Una factura de más de $${FINAL_CONSUMER_LIMIT} no puede ir a consumidor final. Elige el cliente con su cédula o RUC.`;
}

// Test environment unless the server and the owner both choose the real one
export const getEnvironment = (issuer: { ambiente: number }) => (issuer.ambiente === 2 && productionAllowed() ? 2 : 1);

// Invoices older than the numbering of 23 Dec have no establishment: they count too, so no number repeats
async function getNextSequential(tx: Tx, { issuer, startSecuencial }: Invoicer, series: { tipoAmbiente: number; establecimiento: string; puntoEmision: string }) {
  const { tipoAmbiente, establecimiento, puntoEmision } = series;
  const isCentral = establecimiento === issuer.establecimiento;
  const last = await tx.invoice.findFirst({
    where: { issuerId: issuer.id, tipoAmbiente, OR: [{ establecimiento, puntoEmision }, ...(isCentral ? [{ establecimiento: null }] : [])] },
    orderBy: { secuencial: "desc" },
    select: { secuencial: true },
  });
  return Math.max(Number(last?.secuencial ?? 0) + 1, Number(startSecuencial) || 1).toString().padStart(9, "0");
}

// Creates the invoice of a sale, or gets it ready to be tried again. It keeps its record, number and key.
// The number is given here, with the restaurant locked, so it never repeats. The queue does the sending
export async function issueInvoice(restaurantId: number, saleId: number, clientId?: number) {
  return prisma.$transaction(async (tx) => {
    await lockRestaurant(tx, restaurantId);
    const sale = await tx.sale.findFirst({
      where: { id: saleId, restaurantId },
      include: {
        docType: { select: { code: true } },
        invoice: true,
        restaurant: { select: invoicerFields },
        order: { select: { items: { orderBy: { id: "asc" }, include: { variant: { include: { menuItem: { select: { name: true } } } } } } } },
      },
    });
    if (!sale) throw new InvoiceError(404, "No se encontró la venta.");
    const { invoicer, error } = readInvoicer(sale.restaurant);
    if (!invoicer) throw new InvoiceError(409, error);
    const { issuer } = invoicer;

    // The queue may be taking this same invoice right now. From here on it waits, and what it did last is what counts:
    // without this, asking twice at once could erase its reservation and send the invoice two times
    const [latest] = sale.invoice
      ? await tx.$queryRaw<Pick<Invoice, "estado" | "xmlFirmado" | "reservadaHasta">[]>`SELECT estado, xmlFirmado, reservadaHasta FROM Invoice WHERE id = ${sale.invoice.id} FOR UPDATE`
      : [];
    const now = new Date();
    const old = sale.invoice && { ...sale.invoice, ...latest };
    if (old) {
      if (old.estado === "AUTORIZADA") throw new InvoiceError(409, "Esta venta ya tiene su factura autorizada.");
      if (old.reservadaHasta && old.reservadaHasta > now) return old;
      // The SRI has it, or may have it: the same file is asked for or sent again, never a new one
      if (old.estado === "EN_PROCESO" || (old.estado === "PENDIENTE" && old.xmlFirmado)) {
        return tx.invoice.update({ where: { id: old.id }, data: { proximoIntento: now, intentos: 0 } });
      }
    }

    const client = await tx.client.findUniqueOrThrow({ where: { id: clientId ?? sale.clientId } });
    const buyerError = getBuyerError(client.identification, sale.total);
    if (buyerError) throw new InvoiceError(400, buyerError);

    if (sale.total <= 0) throw new InvoiceError(409, "Una venta de $0.00 no se factura.");
    // A gift without price is not in the invoice
    const items = sale.order.items.filter((item) => !item.giftFor || item.price > 0).map((item) => ({
      name: `${item.variant.menuItem.name} (${item.variant.name})`,
      code: item.variant.code || `PROD-${item.variant.id}`,
      quantity: item.quantity,
      price: item.price,
    }));
    const amounts = getInvoiceAmounts({ items, discount: sale.discount, total: sale.total, taxRate: sale.taxRate });
    if (!amounts) throw new InvoiceError(409, "Los platos de esta venta no suman lo que se cobró, así que no se puede facturar.");

    const environment = getEnvironment(issuer);
    const series = { tipoAmbiente: environment, establecimiento: invoicer.establecimiento, puntoEmision: invoicer.puntoEmision };
    // A rejected invoice keeps its number and date. One that never entered the SRI follows the current settings
    const rejected = old?.estado === "RECHAZADA";
    const sameSeries = old?.establecimiento === series.establecimiento && old.puntoEmision === series.puntoEmision;
    const keepsNumber =
      !!old?.establecimiento &&
      !!old.puntoEmision &&
      old.tipoAmbiente === environment &&
      (rejected || (sameSeries && Number(old.secuencial) >= Number(invoicer.startSecuencial)));
    if (keepsNumber) Object.assign(series, { establecimiento: old.establecimiento, puntoEmision: old.puntoEmision });
    const secuencial = keepsNumber ? old.secuencial : await getNextSequential(tx, invoicer, series);
    const codigoNumerico = (keepsNumber && old.codigoNumerico) || crypto.randomInt(100_000_000).toString().padStart(8, "0");
    const fechaEmision = keepsNumber && rejected ? old.fechaEmision : now;
    const claveAcceso = generateClaveAcceso({
      fecha: fechaEmision,
      tipoComprobante: "01",
      ruc: issuer.ruc,
      ambiente: environment,
      establecimiento: series.establecimiento,
      puntoEmision: series.puntoEmision,
      secuencial,
      codigoNumerico,
    });

    // The register keeps both parts of a split payment. Older sales may only have the main one
    const parts = [
      { code: "01", total: sale.paymentCash },
      { code: "20", total: sale.paymentCard + Number(sale.paymentTransfer) },
    ].filter((part) => part.total > 0);
    const paid = Math.round(parts.reduce((sum, part) => sum + part.total, 0) * 100);
    const payments = paid === Math.round(amounts.total * 100) ? parts : [{ code: sale.paymentMethod, total: amounts.total }];

    const xml = generateInvoiceXml({
      claveAcceso,
      secuencial,
      ambiente: environment,
      establecimiento: series.establecimiento,
      puntoEmision: series.puntoEmision,
      fechaEmision,
      taxRate: sale.taxRate,
      amounts,
      items,
      payments,
      emisor: {
        ruc: issuer.ruc,
        razonSocial: issuer.razonSocial,
        nombreComercial: issuer.nombreEmpresa,
        direccion: issuer.direccion,
        direccionEstab: invoicer.direccionEstab,
        obligadoContabilidad: issuer.obligadoContabilidad,
        regimen: issuer.regimen,
      },
      comprador: {
        nombres: client.name,
        tipoIdentificacion: client.typeId,
        identificacion: client.identification,
        email: hasRealEmail(client.email) ? client.email : "",
      },
    });

    // A ticket becomes an invoice. Its internal number moves to the sequence of the invoices
    if (sale.docType.code !== "01") {
      const invoiceType = await tx.documentType.findFirstOrThrow({ where: { code: "01" }, orderBy: { id: "asc" } });
      const numberDoc = await getNextNumber(tx, restaurantId, invoiceType.id, parseInt(invoicer.startSecuencial, 10));
      await tx.sale.update({ where: { id: sale.id }, data: { docTypeId: invoiceType.id, numberDoc } });
    }
    if (client.id !== sale.clientId) await tx.sale.update({ where: { id: sale.id }, data: { clientId: client.id } });

    const data = {
      ...series,
      direccionEstab: invoicer.direccionEstab,
      secuencial,
      codigoNumerico,
      claveAcceso,
      fechaEmision,
      xmlNoFirmado: xml,
      xmlFirmado: null,
      xmlAutorizado: null,
      pdfRIDE: null,
      estado: "PENDIENTE",
      observaciones: null,
      intentos: 0,
      proximoIntento: now,
      reservadaHasta: null,
      subtotal0: sale.taxRate > 0 ? 0 : amounts.base,
      subtotalIva: sale.taxRate > 0 ? amounts.base : 0,
      valorIva: amounts.tax,
      total: amounts.total,
      formaPago: sale.paymentMethod,
      clientId: client.id,
      issuerId: issuer.id,
    };
    const invoice = await tx.invoice.upsert({ where: { saleId: sale.id }, update: data, create: { ...data, saleId: sale.id } });
    await tx.invoiceItem.deleteMany({ where: { invoiceId: invoice.id } });
    await tx.invoiceItem.createMany({
      data: items.map((item, i) => ({
        invoiceId: invoice.id,
        name: item.name.slice(0, 191),
        codePrincipal: item.code,
        cantidad: item.quantity,
        precioUnitario: amounts.lines[i].unitPrice,
        descuento: amounts.lines[i].discount,
        total: amounts.lines[i].base,
      })),
    });
    return invoice;
  });
}
