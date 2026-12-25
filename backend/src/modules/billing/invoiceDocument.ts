import { prisma } from "../../config/database";
import { sendInvoiceEmail } from "../../services/email";
import { generateRidePdf } from "../../services/sri/ride-generator";
import { getEcuadorDate } from "../../services/sri/sri-utils";
import { hasRealEmail } from "../../utils/validation";

const loadInvoice = (id: number) =>
  prisma.invoice.findUniqueOrThrow({
    where: { id },
    include: { items: { orderBy: { id: "asc" } }, client: true, issuer: { omit: { firmaElectronica: true, codigoSri: true } }, sale: { select: { taxRate: true } } },
  });

// Printed version of an authorized invoice. It is made once and kept
export async function getInvoicePdf(id: number): Promise<Buffer> {
  const invoice = await loadInvoice(id);
  if (invoice.pdfRIDE) return Buffer.from(invoice.pdfRIDE, "base64");

  const { issuer, client } = invoice;
  const { day, month, year } = getEcuadorDate(invoice.fechaEmision);
  const pdf = await generateRidePdf({
    secuencial: invoice.secuencial,
    establecimiento: invoice.establecimiento ?? issuer.establecimiento,
    puntoEmision: invoice.puntoEmision ?? issuer.puntoEmision,
    claveAcceso: invoice.claveAcceso ?? "",
    numeroAutorizacion: invoice.claveAcceso ?? "",
    fechaAutorizacion: invoice.fechaAutorizacion ?? undefined,
    ambiente: invoice.tipoAmbiente,
    tipoEmision: "1",
    fechaEmision: `${day}/${month}/${year}`,
    formaPagoText: invoice.formaPago === "01" ? "EFECTIVO" : "TARJETA / TRANSFERENCIA",
    subtotal0: invoice.subtotal0,
    subtotalIva: invoice.subtotalIva,
    valorIva: invoice.valorIva,
    ivaPercentage: invoice.sale?.taxRate ?? 0,
    total: invoice.total,
    emisor: {
      ruc: issuer.ruc,
      razonSocial: issuer.razonSocial,
      nombreComercial: issuer.nombreEmpresa,
      direccionMatriz: issuer.direccion,
      direccionEstablecimiento: invoice.direccionEstab || issuer.direccion,
      obligadoContabilidad: issuer.obligadoContabilidad,
      regimen: issuer.regimen,
      logo: issuer.logo,
    },
    comprador: {
      nombres: client.name,
      identificacion: client.identification,
      tipoIdentificacion: client.typeId,
      direccion: client.address,
      email: hasRealEmail(client.email) ? client.email : "",
    },
    items: invoice.items.map((item) => ({
      codigoPrincipal: item.codePrincipal,
      nombre: item.name,
      cantidad: item.cantidad,
      precioUnitario: item.precioUnitario,
      descuento: item.descuento,
      total: item.total,
    })),
  });
  await prisma.invoice.update({ where: { id }, data: { pdfRIDE: pdf.toString("base64") } });
  return pdf;
}

export async function emailInvoice(id: number) {
  const { client, issuer, ...invoice } = await loadInvoice(id);
  if (!hasRealEmail(client.email) || !invoice.xmlAutorizado) return;
  await sendInvoiceEmail({
    to: client.email,
    invoiceNumber: `${invoice.establecimiento}-${invoice.puntoEmision}-${invoice.secuencial}`,
    xmlContent: invoice.xmlAutorizado,
    pdfBuffer: await getInvoicePdf(id),
    businessName: issuer.nombreEmpresa || issuer.razonSocial,
    customerName: client.name,
    isTest: invoice.tipoAmbiente !== 2,
  });
}
