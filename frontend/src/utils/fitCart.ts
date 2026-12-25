// The cart against the menu on screen: after a change in the menu, or in another place of the same brand
import { includedChoices, readGroups, refreshChoices, sumChoices, type DishChoice } from "./dishOptions.ts";

interface Line {
  variantId: number;
  baseId?: number; // The same dish in every place of the brand
  itemName: string;
  price: number;
  choices?: DishChoice[];
}
interface Offered {
  id: number;
  baseId?: number;
  price: number;
  options?: string | null;
}

export function fitCart<L extends Line>(saved: L[], menu: Offered[]) {
  const byId = new Map(menu.map((variant) => [variant.id, variant]));
  const byBase = new Map(menu.map((variant) => [variant.baseId ?? variant.id, variant]));
  const lines: L[] = [];
  const [removed, repriced]: string[][] = [[], []];
  for (const line of saved) {
    const variant = byId.get(line.variantId) ?? (line.baseId === undefined ? undefined : byBase.get(line.baseId));
    if (!variant) {
      removed.push(line.itemName);
      continue;
    }
    const choices = [...refreshChoices(readGroups(variant.options, variant.id), line.choices), ...includedChoices(variant.options)];
    const price = Number(variant.price) + sumChoices(choices);
    if (Math.abs(Number(line.price) - price) > 0.001) repriced.push(line.itemName);
    lines.push({ ...line, variantId: variant.id, baseId: variant.baseId ?? variant.id, choices, price });
  }
  return { lines, removed, repriced };
}
