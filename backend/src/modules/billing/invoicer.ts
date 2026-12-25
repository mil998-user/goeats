import { Issuer, Prisma } from "@prisma/client";

// Who signs the invoices of a place and with which numbers. A branch uses the RUC and the signature of its central,
// with an establishment of its own: for the SRI each place of the same RUC has its number
export const NO_ISSUER = "Falta configurar los datos de facturación del restaurante. El dueño los completa en Ajustes, Facturación.";
export const NO_ESTABLISHMENT = "Falta el número de establecimiento de esta sucursal. El dueño lo pone en Ajustes, Facturación.";

export const invoicerFields = {
  parentId: true, address: true, invoiceEstab: true, invoicePoint: true, invoiceStart: true, invoiceAddress: true, issuer: true, parent: { select: { issuer: true } },
} satisfies Prisma.RestaurantSelect;
type Place = Prisma.RestaurantGetPayload<{ select: typeof invoicerFields }>;

export interface Invoicer {
  issuer: Issuer;
  establecimiento: string;
  puntoEmision: string;
  startSecuencial: string;
  direccionEstab: string | null; // null: the address of the RUC
}

export function readInvoicer(place: Place): { invoicer: Invoicer; error: null } | { invoicer: null; error: string } {
  const issuer = place.parentId ? place.parent?.issuer : place.issuer;
  if (!issuer) return { invoicer: null, error: NO_ISSUER };
  if (!place.parentId) {
    const { establecimiento, puntoEmision, startSecuencial } = issuer;
    return { invoicer: { issuer, establecimiento, puntoEmision, startSecuencial, direccionEstab: null }, error: null };
  }
  if (!place.invoiceEstab || !place.invoicePoint) return { invoicer: null, error: NO_ESTABLISHMENT };
  return {
    invoicer: { issuer, establecimiento: place.invoiceEstab, puntoEmision: place.invoicePoint, startSecuencial: place.invoiceStart ?? "1", direccionEstab: place.invoiceAddress || place.address || null },
    error: null,
  };
}
