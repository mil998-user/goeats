// What the customer can change in a dish, chosen by the restaurant in the menu.
// Stored in MenuItemVariant.options (JSON) so every portion of the dish shares it.
export interface DishOptions {
  // Ingredients the customer can ask to leave out ("Cebolla", "Tocino")
  removable: string[];
  // false: no free note (drinks, sealed products)
  allowNotes: boolean;
  // What the customer chooses: type of bean, drink of the combo, extra ingredients
  groups: OptionGroup[];
}

export interface DishChoice {
  group: string;
  name: string;
  price: number; // added to the price of the dish
}

export interface OptionGroup {
  name: string;
  required: boolean;
  max: number;
  choices: { name: string; price: number }[];
  portions?: number[]; // variants that offer it; without it, all of them
}

const MAX_INGREDIENTS = 12;
const MAX_NAME = 30;
const MAX_GROUPS = 8;
const MAX_CHOICES = 20;
const MAX_EXTRA_PRICE = 100;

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
  return { removable, allowNotes: value.allowNotes !== false, groups: Array.isArray(value.groups) ? value.groups : [] };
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

const cleanName = (value: unknown) => {
  const name = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  return name.charAt(0).toUpperCase() + name.slice(1);
};

// Option groups from the menu form. Returns the message to show when something is wrong
export function cleanGroups(value: unknown): OptionGroup[] | string {
  if (!Array.isArray(value) || value.length > MAX_GROUPS) return `Un plato puede tener hasta ${MAX_GROUPS} grupos de opciones.`;
  const groups: OptionGroup[] = [];
  for (const entry of value) {
    const name = cleanName(entry?.name);
    if (!name || name.length > MAX_NAME) return `Escribe el nombre de cada grupo de opciones (hasta ${MAX_NAME} letras).`;
    if (groups.some((group) => group.name.toLowerCase() === name.toLowerCase())) return `El grupo "${name}" está repetido.`;
    if (!Array.isArray(entry.choices) || entry.choices.length === 0 || entry.choices.length > MAX_CHOICES) {
      return `"${name}" necesita de 1 a ${MAX_CHOICES} opciones.`;
    }
    const choices: OptionGroup["choices"] = [];
    for (const choice of entry.choices) {
      const choiceName = cleanName(choice?.name);
      if (!choiceName || choiceName.length > MAX_NAME) return `Escribe el nombre de cada opción de "${name}" (hasta ${MAX_NAME} letras).`;
      if (choices.some((saved) => saved.name.toLowerCase() === choiceName.toLowerCase())) return `La opción "${choiceName}" está repetida en "${name}".`;
      const price = Number(choice.price ?? 0);
      if (!Number.isFinite(price) || price < 0 || price > MAX_EXTRA_PRICE) return `El precio extra de "${choiceName}" debe ser de $0 a $${MAX_EXTRA_PRICE}.`;
      choices.push({ name: choiceName, price: Math.round(price * 100) / 100 });
    }
    const max = Math.min(Math.max(Math.trunc(Number(entry.max)) || 1, 1), choices.length);
    const portions = Array.isArray(entry.portions) ? entry.portions.map(Number).filter((id: number) => Number.isInteger(id) && id > 0) : [];
    groups.push({ name, required: entry.required === true, max, choices, ...(portions.length > 0 ? { portions } : {}) });
  }
  return groups;
}

// Groups that apply to one portion of the dish
export function readGroups(raw: string | null | undefined, variantId: number) {
  return readDishOptions(raw).groups.filter((group) => !group.portions || group.portions.includes(variantId));
}

const choiceKey = (choice: { group: string; name: string }) => `${choice.group}\u0000${choice.name}`.toLowerCase();

// What the browser says was chosen. Its prices are never read
function readChosen(value: unknown) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.some((c) => typeof c?.group !== "string" || typeof c?.name !== "string")) {
    throw new Error("Las opciones del plato no son válidas.");
  }
  return value as { group: string; name: string }[];
}

// Same choices, in any order, give the same text
export const choicesSignature = (value: unknown) =>
  Array.isArray(value) ? value.map((c) => choiceKey({ group: String(c?.group), name: String(c?.name) })).sort().join("|") : "";

// Checks the choices against the menu and gives them back with the price the restaurant set
export function resolveChoices(raw: string | null | undefined, variantId: number, dish: string, value: unknown): { choices: DishChoice[]; extra: number } {
  const pending = new Set(readChosen(value).map(choiceKey));
  const choices: DishChoice[] = [];
  let missing = "";
  for (const group of readGroups(raw, variantId)) {
    const picked = group.choices.filter((choice) => pending.delete(choiceKey({ group: group.name, name: choice.name })));
    if (picked.length > group.max) throw new Error(`En "${group.name}" de ${dish} puedes elegir hasta ${group.max}.`);
    if (group.required && picked.length === 0) missing ||= group.name;
    choices.push(...picked.map((choice) => ({ group: group.name, name: choice.name, price: choice.price })));
  }
  if (pending.size > 0) throw new Error(`Una opción de ${dish} ya no está disponible. Vuelve a elegirla.`);
  if (missing) throw new Error(`Elige "${missing}" en ${dish}.`);
  return { choices, extra: sumChoices(choices) };
}

const sumChoices = (choices: DishChoice[]) => Math.round(choices.reduce((sum, choice) => sum + choice.price, 0) * 100) / 100;

export function parseChoices(raw: string | null | undefined): DishChoice[] {
  try {
    const value = JSON.parse(raw || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

export const stringifyChoices = (choices: DishChoice[]) => (choices.length > 0 ? JSON.stringify(choices) : null);

// A dish already in the order keeps what was chosen, even if the menu changed later
export function keepChoices(saved: { choices: string | null }[], value: unknown) {
  const signature = choicesSignature(value);
  const same = saved.find((item) => choicesSignature(parseChoices(item.choices)) === signature);
  if (!same) return null;
  const choices = parseChoices(same.choices);
  return { choices, extra: sumChoices(choices) };
}
