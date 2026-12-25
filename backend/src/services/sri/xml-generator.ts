import { getEcuadorDate } from "./sri-utils";
import type { InvoiceAmounts } from "./invoiceLines";

interface XmlInvoiceData {
  claveAcceso: string;
  secuencial: string;
  ambiente: number; // 1 = Pruebas, 2 = Producción
  establecimiento: string;
  puntoEmision: string;
  fechaEmision: Date;
  taxRate: number;
  amounts: InvoiceAmounts;
  items: { name: string; code: string; quantity: number }[]; // Same order as amounts.lines
  payments: { code: string; total: number }[];
  emisor: {
    ruc: string;
    razonSocial: string;
    nombreComercial: string;
    direccion: string;
    direccionEstab?: string | null; // A branch: where it is. Without it, the address of the RUC
    obligadoContabilidad: boolean;
    regimen: string;
  };
  comprador: {
    nombres: string;
    tipoIdentificacion: string;
    identificacion: string;
    email: string;
  };
}

// SRI codes of each IVA rate (technical sheet, table 17)
const IVA_CODES: Record<number, string> = { 0: "0", 5: "5", 8: "8", 12: "2", 13: "10", 14: "3", 15: "4" };

const RIMPE_TEXTS: Record<string, string> = {
  "RIMPE EMPRENDEDOR": "CONTRIBUYENTE RÉGIMEN RIMPE",
  "RIMPE NEGOCIO POPULAR": "CONTRIBUYENTE NEGOCIO POPULAR - RÉGIMEN RIMPE",
};

// The SRI does not accept line breaks, control characters or very long texts
function xmlText(value: string, max = 300) {
  return value
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\s]+/g, " ")
    .trim()
    .slice(0, max)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

// Invoice of the SRI, version 1.1.0 (unit prices, and quantities of shared dishes, with 6 decimals). The amounts come already calculated
export function generateInvoiceXml(data: XmlInvoiceData): string {
  const { amounts, emisor, comprador } = data;
  const ivaCode = IVA_CODES[data.taxRate];
  if (ivaCode === undefined) throw new Error(`IVA rate without SRI code: ${data.taxRate}`);
  const { day, month, year } = getEcuadorDate(data.fechaEmision);
  const rimpe = RIMPE_TEXTS[emisor.regimen];

  const details = data.items
    .map((item, i) => {
      const line = amounts.lines[i];
      return `
    <detalle>
      <codigoPrincipal>${xmlText(item.code, 25)}</codigoPrincipal>
      <descripcion>${xmlText(item.name)}</descripcion>
      <cantidad>${item.quantity.toFixed(Number.isInteger(item.quantity) ? 2 : 6)}</cantidad>
      <precioUnitario>${line.unitPrice.toFixed(6)}</precioUnitario>
      <descuento>${line.discount.toFixed(2)}</descuento>
      <precioTotalSinImpuesto>${line.base.toFixed(2)}</precioTotalSinImpuesto>
      <impuestos>
        <impuesto>
          <codigo>2</codigo>
          <codigoPorcentaje>${ivaCode}</codigoPorcentaje>
          <tarifa>${data.taxRate.toFixed(2)}</tarifa>
          <baseImponible>${line.base.toFixed(2)}</baseImponible>
          <valor>${line.tax.toFixed(2)}</valor>
        </impuesto>
      </impuestos>
    </detalle>`;
    })
    .join("");

  const payments = data.payments
    .map(
      (payment) => `
      <pago>
        <formaPago>${payment.code}</formaPago>
        <total>${payment.total.toFixed(2)}</total>
      </pago>`
    )
    .join("");

  return `<?xml version="1.0" encoding="UTF-8"?>
<factura id="comprobante" version="1.1.0">
  <infoTributaria>
    <ambiente>${data.ambiente}</ambiente>
    <tipoEmision>1</tipoEmision>
    <razonSocial>${xmlText(emisor.razonSocial)}</razonSocial>
    <nombreComercial>${xmlText(emisor.nombreComercial || emisor.razonSocial)}</nombreComercial>
    <ruc>${emisor.ruc}</ruc>
    <claveAcceso>${data.claveAcceso}</claveAcceso>
    <codDoc>01</codDoc>
    <estab>${data.establecimiento}</estab>
    <ptoEmi>${data.puntoEmision}</ptoEmi>
    <secuencial>${data.secuencial}</secuencial>
    <dirMatriz>${xmlText(emisor.direccion)}</dirMatriz>${rimpe ? `
    <contribuyenteRimpe>${rimpe}</contribuyenteRimpe>` : ""}
  </infoTributaria>
  <infoFactura>
    <fechaEmision>${day}/${month}/${year}</fechaEmision>
    <dirEstablecimiento>${xmlText(emisor.direccionEstab || emisor.direccion)}</dirEstablecimiento>
    <obligadoContabilidad>${emisor.obligadoContabilidad ? "SI" : "NO"}</obligadoContabilidad>
    <tipoIdentificacionComprador>${comprador.tipoIdentificacion}</tipoIdentificacionComprador>
    <razonSocialComprador>${xmlText(comprador.nombres)}</razonSocialComprador>
    <identificacionComprador>${xmlText(comprador.identificacion, 20)}</identificacionComprador>
    <totalSinImpuestos>${amounts.base.toFixed(2)}</totalSinImpuestos>
    <totalDescuento>${amounts.discount.toFixed(2)}</totalDescuento>
    <totalConImpuestos>
      <totalImpuesto>
        <codigo>2</codigo>
        <codigoPorcentaje>${ivaCode}</codigoPorcentaje>
        <baseImponible>${amounts.base.toFixed(2)}</baseImponible>
        <valor>${amounts.tax.toFixed(2)}</valor>
      </totalImpuesto>
    </totalConImpuestos>
    <propina>0.00</propina>
    <importeTotal>${amounts.total.toFixed(2)}</importeTotal>
    <moneda>DOLAR</moneda>
    <pagos>${payments}
    </pagos>
  </infoFactura>
  <detalles>${details}
  </detalles>${comprador.email ? `
  <infoAdicional>
    <campoAdicional nombre="Email">${xmlText(comprador.email)}</campoAdicional>
  </infoAdicional>` : ""}
</factura>`;
}
