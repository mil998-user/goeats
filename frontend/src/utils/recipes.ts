// Recipes: what each dish and each variety takes from the inventory of this place

export interface RecipeSupply { id: number; name: string; cost: number; unit?: { name: string } }
export interface RecipeRow { supplyId: number; quantity: string; supply: RecipeSupply }

export interface RecipeDish { id: number; name: string; category: string; ingredients: number; hasParts: boolean }
export interface RecipeChoice { id: number; name: string; kind: string | null; ingredients: number }
export interface RecipeList { id: number; name: string; step: number; unitName: string | null; choices: RecipeChoice[] }
export interface Recipes { central: string | null; dishes: RecipeDish[]; lists: RecipeList[] }

// What was written, with a comma or a dot. NaN when it is not a number
export const readAmount = (text: string) => (text.trim() ? Number(text.trim().replace(",", ".")) : NaN);

export const recipeCost = (rows: RecipeRow[]) => rows.reduce((sum, { quantity, supply }) => sum + (readAmount(quantity) || 0) * supply.cost, 0);

// The first thing that is missing in a recipe, or nothing
export function recipeProblem(rows: RecipeRow[], units: string) {
  const wrong = rows.find((row) => !(readAmount(row.quantity) > 0));
  if (wrong) return `Escribe cuánto lleva de ${wrong.supply.name}.`;
  if (!/^\d+$/.test(units) || Number(units) < 1 || Number(units) > 500) return "Escribe para cuántos es la receta, de 1 a 500.";
  return "";
}

// A dish made of varieties or of other dishes does not need a recipe of its own
export const isMissing = ({ ingredients, hasParts }: { ingredients: number; hasParts?: boolean }) => ingredients === 0 && !hasParts;
export const countMissing = ({ dishes, lists }: Recipes) => [...dishes, ...lists.flatMap((list) => list.choices)].filter(isMissing).length;
