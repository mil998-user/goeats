import { parseChoices } from "./dishOptions";

// What a sold dish takes from the inventory: its own recipe, the one of each variety or drink that was chosen,
// and the ones of what a combo brings

export interface Ingredient {
  supplyId: number;
  quantity: number;
}
export type PortionRecipe = Ingredient & { variantId: number };
// `units`: how many bites the recipe is written for
export type ChoiceRecipe = Ingredient & { choiceId: number; units: number };

interface SoldItem {
  quantity: number;
  choices: string | null;
  variant: { recipeIngredients: Ingredient[] };
}

// The portions and the choices whose recipes are needed
export function partsOf(items: Pick<SoldItem, "choices">[]) {
  const parts = items.flatMap((item) => parseChoices(item.choices));
  return { portions: [...new Set(parts.flatMap((part) => part.portion ?? []))], choices: [...new Set(parts.flatMap((part) => part.choice ?? []))] };
}

export function suppliesUsed(items: SoldItem[], portions: PortionRecipe[], choices: ChoiceRecipe[]) {
  const used = new Map<number, number>();
  const take = (supplyId: number, quantity: number) => used.set(supplyId, (used.get(supplyId) ?? 0) + quantity);
  for (const item of items) {
    for (const { supplyId, quantity } of item.variant.recipeIngredients) take(supplyId, quantity * item.quantity);
    for (const part of parseChoices(item.choices)) {
      if (part.portion) for (const { variantId, supplyId, quantity } of portions) if (variantId === part.portion) take(supplyId, quantity * (part.units ?? 1) * item.quantity);
      // One that is not shared out by bites takes its whole recipe
      if (part.choice) for (const { choiceId, supplyId, quantity, units } of choices) if (choiceId === part.choice) take(supplyId, quantity * (part.units ? part.units / units : 1) * item.quantity);
    }
  }
  return used;
}

const MAX_INGREDIENTS = 40;

// The recipe from the form. Returns the message to show when something is wrong
export function cleanIngredients(value: unknown, supplies: Set<number>): Ingredient[] | string {
  if (!Array.isArray(value) || value.length > MAX_INGREDIENTS) return `Una receta puede tener hasta ${MAX_INGREDIENTS} insumos.`;
  const ingredients: Ingredient[] = [];
  for (const entry of value) {
    const [supplyId, quantity] = [Number(entry?.supplyId), Number(entry?.quantity)];
    if (!supplies.has(supplyId)) return "Uno de los insumos ya no existe en este local.";
    if (ingredients.some((saved) => saved.supplyId === supplyId)) return "Un insumo está repetido en la receta.";
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 100000) return "Escribe cuánto lleva de cada insumo, mayor a 0.";
    ingredients.push({ supplyId, quantity });
  }
  return ingredients;
}

export const MAX_RECIPE_UNITS = 500;
export function readRecipeUnits(value: unknown) {
  const units = Number(value ?? 1);
  return Number.isInteger(units) && units >= 1 && units <= MAX_RECIPE_UNITS ? units : null;
}
