// One comanda for Pedidos, Caja and Mesas (bosses, 17 nov): only date and time, type of service,
// order number and the dishes in big letters. No logo, RUC, prices or "no válido como factura".
import { IS_APP } from "../platform/app";
import { escapeHtml } from "./html";
import { showQuantity } from "./quantity";
import { describeChoices, type DishChoice } from "./dishOptions";
import { tableName } from "./tableName";
import { splitTakeAway } from "./takeAway";

export interface ComandaItem {
  quantity: number;
  name: string;
  variant?: string | null;
  comments?: string | null;
  choices?: DishChoice[] | string | null;
  takeAway?: boolean;
  forTable?: string | null; // joined tables: which one asked for it
}

export interface ComandaData {
  orderId?: number | null;
  createdAt?: string | Date | null;
  type: "DINE_IN" | "TAKEOUT" | "DELIVERY";
  tableName?: string | null; // "Mesa 4" or "Mesas 4 + 5"
  customerName?: string | null;
  note?: string | null;
  items: ComandaItem[];
  // Only for kitchens that work with printed tickets
  kind?: "NEW" | "ADDED" | "VOID" | "CHANGE" | "MOVE" | "TEST";
  voided?: ComandaItem[]; // dishes the kitchen must stop preparing
  movedFrom?: string;
  isCopy?: boolean;
  maybeCopy?: boolean; // it was sent before and nobody confirmed that it came out
  paperWidth?: 58 | 80;
}

function serviceLine(data: ComandaData) {
  const name = data.customerName && data.customerName !== "Varios" ? ` · ${escapeHtml(data.customerName)}` : "";
  if (data.kind === "MOVE") return `${escapeHtml((data.movedFrom ?? "").toUpperCase())} → ${escapeHtml((data.tableName ?? "").toUpperCase())}`;
  if (data.type === "DINE_IN") return data.tableName ? escapeHtml(data.tableName.toUpperCase()) : "EN MESA";
  if (data.type === "TAKEOUT") return `PARA LLEVAR${name}`;
  return `DOMICILIO${name}`;
}

function formatDate(value: ComandaData["createdAt"]) {
  const date = value ? new Date(value) : new Date();
  const safe = Number.isNaN(date.getTime()) ? new Date() : date;
  return safe.toLocaleString("es-EC", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
}

const KIND_LABEL: Record<NonNullable<ComandaData["kind"]>, string> = {
  NEW: "",
  ADDED: "AGREGADO",
  VOID: "ANULADO",
  CHANGE: "CAMBIO",
  MOVE: "CAMBIO DE MESA",
  TEST: "", // its own title already says it
};

const dishList = (items: ComandaItem[], data: ComandaData, tag = "") => {
  const rows = items.map((item) => {
    // A note saved with the take-away tag is shown as its own line
    const { takeAway, note } = splitTakeAway(item.comments);
    const isTakeAway = (item.takeAway ?? takeAway) && data.type === "DINE_IN";
    const variant = item.variant && item.variant !== "Unidad" ? ` <small>(${escapeHtml(item.variant)})</small>` : "";
    return `<li>
      <div class="dish"><span class="qty">${showQuantity(item.quantity)}×</span><span class="name">${escapeHtml(item.name)}${variant}</span></div>
      ${tag ? `<div class="tag">${tag}</div>` : ""}
      ${describeChoices(item.choices) ? `<div class="note">${escapeHtml(describeChoices(item.choices))}</div>` : ""}
      ${item.forTable ? `<div class="tag">MESA ${escapeHtml(item.forTable)}</div>` : ""}
      ${isTakeAway ? `<div class="tag">PARA LLEVAR</div>` : ""}
      ${note ? `<div class="note">→ ${escapeHtml(note)}</div>` : ""}
    </li>`;
  });
  return rows.length ? `<ul>${rows.join("")}</ul>` : "";
};

export function buildComandaHtml(data: ComandaData) {
  const voided = data.voided ?? [];
  const banners = [data.isCopy ? "COPIA" : data.maybeCopy ? "POSIBLE COPIA" : "", KIND_LABEL[data.kind ?? "NEW"]].filter(Boolean);
  return `<style>
      :host { all: initial; }
      * { box-sizing: border-box; }
      .paper { margin: 0 auto; padding: 8px; width: 100%; max-width: ${data.paperWidth ?? 80}mm; background: #fff; font-family: Arial, Helvetica, sans-serif; color: #000; }
      .banner { margin-bottom: 6px; padding: 4px; border: 3px solid #000; font-size: 22px; font-weight: 900; line-height: 1.1; text-align: center; }
      .service { font-size: 26px; font-weight: 900; line-height: 1.1; text-align: center; overflow-wrap: anywhere; }
      .order { margin-top: 4px; font-size: 18px; font-weight: 700; text-align: center; }
      .date { margin-top: 2px; font-size: 14px; text-align: center; }
      hr { border: 0; border-top: 2px dashed #000; margin: 10px 0; }
      ul { list-style: none; margin: 0; padding: 0; }
      li { padding: 8px 0; border-bottom: 1px dashed #000; break-inside: avoid; }
      ul:last-of-type li:last-child { border-bottom: 0; }
      .dish { display: flex; gap: 8px; align-items: baseline; }
      .qty { font-size: 24px; font-weight: 900; min-width: 2.2ch; }
      .name { flex: 1; min-width: 0; font-size: 20px; font-weight: 700; line-height: 1.2; overflow-wrap: anywhere; }
      .name small { font-size: 15px; font-weight: 400; }
      .tag { display: inline-block; margin: 4px 0 0 2.6ch; padding: 1px 6px; border: 2px solid #000; font-size: 15px; font-weight: 900; }
      .note { margin: 4px 0 0 2.6ch; font-size: 17px; font-style: italic; overflow-wrap: anywhere; }
      .obs { font-size: 17px; font-weight: 700; overflow-wrap: anywhere; }
    </style>
    <div class="paper">
      ${banners.map((text) => `<div class="banner">${text}</div>`).join("")}
      <div class="service">${serviceLine(data)}</div>
      ${data.kind === "TEST" ? "" : `<div class="order">${data.orderId ? `Pedido #${data.orderId}` : "Pedido sin enviar"}</div>`}
      <div class="date">${formatDate(data.createdAt)}</div>
      <hr />
      ${dishList(voided, data, "ANULADO: NO PREPARAR")}
      ${dishList(data.items, data, data.kind === "CHANGE" && voided.length ? "NUEVO" : "")}
      ${data.note ? `<hr /><div class="obs">Obs: ${escapeHtml(data.note)}</div>` : ""}
    </div>`;
}

// Saved order as the API returns it (Pedidos, Mesas)
export function comandaFromOrder(order: any): ComandaData {
  return {
    orderId: order.id,
    createdAt: order.createdAt,
    type: order.type,
    tableName: order.table ? tableName(order.table) : null,
    customerName: order.customerName,
    note: order.comments,
    items: (order.items || []).map((item: any) => ({
      quantity: item.quantity,
      name: item.variant?.menuItem?.name || "Plato",
      variant: item.variant?.name || null,
      comments: item.comments,
      choices: item.choices,
      forTable: item.forTable,
    })),
  };
}

const HOST_ID = "comanda-print";
const NO_ANSWER_MS = 20 * 1000;

// Prints from this same page: a pop-up window is blocked on many tablets, and an iPad would print the whole screen.
// The ticket lives apart (shadow DOM), so the styles of the app never change what the kitchen reads
// false: the window was closed without printing. Only an app knows it; a browser never says
export async function printComanda(data: ComandaData): Promise<boolean> {
  document.getElementById(HOST_ID)?.remove();
  const box = document.createElement("div");
  box.id = HOST_ID;
  const page = document.createElement("style");
  page.textContent = `
    #${HOST_ID} { display: none; }
    @page { margin: 4mm; }
    @media print {
      html, body { height: auto !important; min-height: 0 !important; overflow: visible !important; background: #fff !important; }
      body > *:not(#${HOST_ID}) { display: none !important; }
      #${HOST_ID} { display: block !important; }
    }`;
  const ticket = document.createElement("div");
  ticket.attachShadow({ mode: "open" }).innerHTML = buildComandaHtml(data);
  box.append(page, ticket);
  document.body.append(box);
  if (IS_APP) {
    try {
      return await (await import("../platform/phone")).printPage(data.orderId ? `Comanda ${data.orderId}` : "Comanda");
    } catch (error) {
      alert(error instanceof Error ? error.message : "No se pudo imprimir.");
      return false;
    } finally {
      box.remove();
    }
  }
  // It ends when the print window closes, so the next ticket never takes the place of this one.
  // Some tablets answer before the paper is ready: the ticket stays a little longer. Others may not answer at all
  return new Promise((resolve) => {
    const finish = () => {
      window.removeEventListener("afterprint", finish);
      window.clearTimeout(limit);
      window.setTimeout(() => box.remove(), 5000);
      resolve(true);
    };
    const limit = window.setTimeout(finish, NO_ANSWER_MS);
    window.addEventListener("afterprint", finish);
    window.print();
  });
}
