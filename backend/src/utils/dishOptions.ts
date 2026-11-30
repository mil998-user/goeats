// What the customer can change in a dish, chosen by the restaurant in the menu.
// Stored in MenuItemVariant.options (JSON) so every portion of the dish shares it.
export interface DishOptions {
  // Ingredients the customer can ask to leave out ("Cebolla", "Tocino")
  removable: string[];
  // false: no free note (drinks, sealed products)
  allowNotes: boolean;
}

const MAX_INGREDIENTS = 12;
const MAX_NAME = 30;

function parse(raw: string | null | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const value = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

export function readDishOptions(raw: string | null | undefined): DishOptions {
  const value = parse(raw);
  const removable = Array.isArray(value.removable) ? value.removable.filter((x): x is string => typeof x === "string") : [];
  return { removable, allowNotes: value.allowNotes !== false };
}

// Clean list from the menu form. Returns null when it is not a list of names
export function cleanRemovable(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const seen = new Set<string>();
  const names: string[] = [];
  for (const entry of value) {
    if (typeof entry !== "string") return null;
    const name = entry.replace(/\s+/g, " ").trim();
    if (!name) continue;
    if (name.length > MAX_NAME) return null;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(name.charAt(0).toUpperCase() + name.slice(1));
  }
  return names.length > MAX_INGREDIENTS ? null : names;
}

// Keeps any other key already saved in the variant options
export function mergeDishOptions(raw: string | null | undefined, patch: Partial<DishOptions>) {
  return JSON.stringify({ ...parse(raw), ...patch });
}

export const DISH_OPTIONS_MESSAGE = `Escribe hasta ${MAX_INGREDIENTS} ingredientes, cada uno de hasta ${MAX_NAME} letras.`;
