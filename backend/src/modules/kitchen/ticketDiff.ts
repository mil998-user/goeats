import type { KitchenTicketKind } from "@prisma/client";

export interface TicketLine {
  variantId: number;
  name: string;
  variant: string | null;
  quantity: number;
  comments: string | null;
  choices: string | null;
  forTable: string | null;
}

// A dish shared between separate bills leaves fractions that never add up exactly
const NOTHING = 0.01;
const round3 = (n: number) => Math.round(n * 1000) / 1000;
const sameDish = (a: TicketLine, b: TicketLine) => a.variantId === b.variantId && a.comments === b.comments && a.choices === b.choices;

// What the kitchen has to add and what it must stop preparing.
// The table a dish is for is printed, but changing only that does not cook it again
export function diffKitchen(told: TicketLine[], wanted: TicketLine[]) {
  const sent = told.map((line) => ({ ...line }));
  const missing = wanted.map((line) => ({ ...line }));
  for (const sameTable of [true, false]) {
    for (const line of missing) {
      for (const old of sent) {
        if (line.quantity <= NOTHING) break;
        if (old.quantity <= 0 || !sameDish(line, old) || (sameTable && line.forTable !== old.forTable)) continue;
        const matched = Math.min(line.quantity, old.quantity);
        line.quantity -= matched;
        old.quantity -= matched;
      }
    }
  }
  const left = (lines: TicketLine[]) => lines.filter((l) => l.quantity > NOTHING).map((l) => ({ ...l, quantity: round3(l.quantity) }));
  return { added: left(missing), voided: left(sent) };
}

export function ticketKind(isFirst: boolean, added: number, voided: number): KitchenTicketKind | null {
  if (added && voided) return "CHANGE";
  if (added) return isFirst ? "NEW" : "ADDED";
  return voided ? "VOID" : null;
}
