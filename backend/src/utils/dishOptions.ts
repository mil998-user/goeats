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
  price: number; // added once to the price of the dish
  units?: number; // how many bites of it, in the groups that are shared out
  fixed?: boolean; // the combo always brings it: nobody chose it
  adults?: boolean; // has alcohol
  // What takes supplies from the inventory: a choice of a list, or a portion that a combo brings
  choice?: number;
  portion?: number;
}

// As saved in a combo: a portion of the menu or a choice of a list, and how many
export interface DishInclude {
  portion?: number;
  choice?: number;
  quantity: number;
}
// As sent to the screens
export interface IncludedPart {
  name: string;
  quantity: number;
  soldOut: boolean;
  adultsOnly: boolean;
  choice?: number;
  portion?: number; // the one of this restaurant
}
export const INCLUDED = "Incluye";

// A choice. The ones of a list of the restaurant (varieties, drinks) carry more than name and price
export interface GroupChoice {
  id?: number;
  name: string;
  price: number;
  description?: string | null;
  kind?: string | null;
  isSpicy?: boolean;
  soldOut?: boolean;
  adultsOnly?: boolean;
  picture?: string | null; // path of the API
}

export interface OptionGroup {
  name: string;
  required: boolean;
  max: number;
  choices: GroupChoice[];
  portions?: number[]; // variants that offer it; without it, all of them
  // As saved in the menu: the choices come from a list of the restaurant
  listId?: number;
  // Bites to share out, by portion: "20 bocados, hasta 3 variedades"
  sizes?: { portion: number; units: number; max: number }[];
  step?: number; // they are chosen five by five
  different?: boolean; // all the choices that fit have to be made, and only what is left over is repeated
  unitName?: string;
  // As sent to the screens: the bites of this portion
  units?: number;
}

const MAX_INGREDIENTS = 12;
const MAX_NAME = 30;
const MAX_GROUPS = 8;
const MAX_CHOICES = 20;
const MAX_EXTRA_PRICE = 100;
const MAX_UNITS = 500;
const MAX_UNIT_NAME = 15;
const MAX_INCLUDES = 10;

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

export function readIncludes(raw: string | null | undefined): DishInclude[] {
  if (!raw?.includes('"includes"')) return [];
  const { includes } = parse(raw);
  return Array.isArray(includes) ? includes : [];
}

// What a combo brings, from the menu form. Returns the message to show when something is wrong
export function cleanIncludes(value: unknown): DishInclude[] | string {
  if (!Array.isArray(value) || value.length > MAX_INCLUDES) return `Un combo puede incluir hasta ${MAX_INCLUDES} productos.`;
  const includes: DishInclude[] = [];
  for (const entry of value) {
    const [portion, choice, quantity] = [Number(entry?.portion ?? 0), Number(entry?.choice ?? 0), Number(entry?.quantity)];
    const isId = (id: number) => Number.isInteger(id) && id > 0;
    if (isId(portion) === isId(choice)) return "Elige cada producto que incluye el combo.";
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 99) return "La cantidad de cada producto del combo debe ser de 1 a 99.";
    if (includes.some((part) => (part.portion ?? 0) === portion && (part.choice ?? 0) === choice)) return "Un producto del combo está repetido. Cambia su cantidad.";
    includes.push(choice ? { choice, quantity } : { portion, quantity });
  }
  return includes;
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
export function mergeDishOptions(raw: string | null | undefined, patch: Partial<DishOptions> & { includes?: DishInclude[] | IncludedPart[] }) {
  return JSON.stringify({ ...parse(raw), ...patch });
}

export const DISH_OPTIONS_MESSAGE = `Escribe hasta ${MAX_INGREDIENTS} ingredientes, cada uno de hasta ${MAX_NAME} letras.`;

const cleanName = (value: unknown) => {
  const name = typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  return name.charAt(0).toUpperCase() + name.slice(1);
};

// How many bites each portion brings, how many varieties fit and how they are counted
function cleanSizes(entry: any, name: string): Pick<OptionGroup, "sizes" | "step" | "unitName"> | string {
  const step = Number(entry.step);
  const unitName = typeof entry.unitName === "string" ? entry.unitName.trim().toLowerCase() : "";
  if (!Number.isInteger(step) || step < 1 || step > 50) return `En "${name}", escribe de cuántos en cuántos se elige (de 1 a 50).`;
  if (!unitName || unitName.length > MAX_UNIT_NAME) return `En "${name}", escribe qué se reparte: bocados, piezas (hasta ${MAX_UNIT_NAME} letras).`;
  if (!Array.isArray(entry.sizes) || entry.sizes.length === 0) return `En "${name}", escribe cuántos ${unitName} trae cada presentación.`;
  const sizes: NonNullable<OptionGroup["sizes"]> = [];
  for (const size of entry.sizes) {
    const [portion, units, max] = [Number(size?.portion), Number(size?.units), Number(size?.max)];
    if (!Number.isInteger(portion) || portion <= 0) return `Una presentación de "${name}" no es válida.`;
    if (!Number.isInteger(units) || units < step || units > MAX_UNITS || units % step !== 0) return `En "${name}", los ${unitName} de cada presentación van de ${step} en ${step}, hasta ${MAX_UNITS}.`;
    if (!Number.isInteger(max) || max < 1 || max > units / step) return `En "${name}", con ${units} ${unitName} de ${step} en ${step} se pueden elegir de 1 a ${units / step} opciones.`;
    sizes.push({ portion, units, max });
  }
  return { sizes, step, unitName };
}

// Option groups from the menu form. Returns the message to show when something is wrong
export function cleanGroups(value: unknown): OptionGroup[] | string {
  if (!Array.isArray(value) || value.length > MAX_GROUPS) return `Un plato puede tener hasta ${MAX_GROUPS} grupos de opciones.`;
  const groups: OptionGroup[] = [];
  for (const entry of value) {
    const name = cleanName(entry?.name);
    if (name === INCLUDED) return `"${INCLUDED}" es para lo fijo del combo. Pon otro nombre al grupo.`;
    if (!name || name.length > MAX_NAME) return `Escribe el nombre de cada grupo de opciones (hasta ${MAX_NAME} letras).`;
    if (groups.some((group) => group.name.toLowerCase() === name.toLowerCase())) return `El grupo "${name}" está repetido.`;
    const portions = Array.isArray(entry.portions) ? entry.portions.map(Number).filter((id: number) => Number.isInteger(id) && id > 0) : [];
    const only = portions.length > 0 ? { portions } : {};
    if (entry.listId !== undefined && entry.listId !== null) {
      const listId = Number(entry.listId);
      if (!Number.isInteger(listId) || listId <= 0) return `Elige la lista de "${name}".`;
      const max = Math.min(Math.max(Math.trunc(Number(entry.max)) || 1, 1), MAX_CHOICES);
      const group: OptionGroup = { name, required: entry.required === true, max, choices: [], listId, ...only };
      if (entry.sizes !== undefined) {
        const sizes = cleanSizes(entry, name);
        if (typeof sizes === "string") return sizes;
        Object.assign(group, sizes, { required: true }, entry.different === true && { different: true });
      }
      groups.push(group);
      continue;
    }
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
    groups.push({ name, required: entry.required === true, max, choices, ...only });
  }
  return groups;
}

// Groups that apply to one portion of the dish
export function readGroups(raw: string | null | undefined, variantId: number) {
  return readDishOptions(raw).groups.filter((group) => !group.portions || group.portions.includes(variantId));
}

// The options of one portion, ready to choose from: only its groups, with the choices of the lists filled in.
// `portionId` is the one of the central: a branch copies its options as they are
export function expandOptions(raw: string | null | undefined, portionId: number, lists: Map<number, GroupChoice[]>): string | null {
  if (!raw) return null;
  const groups: OptionGroup[] = [];
  for (const { portions: _portions, listId, sizes, ...group } of readGroups(raw, portionId)) {
    const size = sizes?.find((entry) => entry.portion === portionId);
    if (sizes && !size) continue;
    if (!listId) {
      groups.push(group);
      continue;
    }
    const choices = lists.get(listId);
    if (choices?.length) groups.push({ ...group, choices, ...(size && { units: size.units, max: size.max }) });
  }
  return mergeDishOptions(raw, { groups });
}

const choiceKey = (choice: { group: string; name: string }) => `${choice.group}\u0000${choice.name}`.toLowerCase();

// What the browser says was chosen. Its prices are never read
function readChosen(value: unknown) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.some((c) => typeof c?.group !== "string" || typeof c?.name !== "string")) {
    throw new Error("Las opciones del plato no son válidas.");
  }
  // What the combo brings is put by the server
  return (value as { group: string; name: string; units?: unknown }[]).filter(({ group }) => group !== INCLUDED);
}

// Same choices, in any order, give the same text
export const choicesSignature = (value: unknown) =>
  Array.isArray(value) ? value.filter((c) => c?.group !== INCLUDED).map((c) => choiceKey({ group: String(c?.group), name: String(c?.name) }) + (c?.units ? `x${Number(c.units)}` : "")).sort().join("|") : "";

// Checks the choices against the menu and gives them back with the price the restaurant set
export function resolveChoices(raw: string | null | undefined, variantId: number, dish: string, value: unknown): { choices: DishChoice[]; extra: number } {
  const pending = new Map<string, number>();
  for (const choice of readChosen(value)) pending.set(choiceKey(choice), (pending.get(choiceKey(choice)) ?? 0) + Number(choice.units ?? 0));
  const choices: DishChoice[] = [];
  let missing = "";
  for (const group of readGroups(raw, variantId)) {
    const picked: (GroupChoice & { units: number })[] = [];
    for (const choice of group.choices) {
      const key = choiceKey({ group: group.name, name: choice.name });
      const units = pending.get(key);
      if (units === undefined) continue;
      pending.delete(key);
      picked.push({ ...choice, units });
    }
    const gone = picked.find((choice) => choice.soldOut);
    if (gone) throw new Error(`${gone.name} se agotó. Elige otra opción en ${dish}.`);
    if (picked.length > group.max) throw new Error(`En "${group.name}" de ${dish} puedes elegir hasta ${group.max}.`);
    if (group.required && picked.length === 0) missing ||= group.name;
    if (group.units && picked.length > 0) checkUnits(group, picked, dish);
    choices.push(...picked.map(({ id, name, price, units, adultsOnly }) => ({ group: group.name, name, price, ...(group.units ? { units } : {}), ...(adultsOnly && { adults: true }), ...(id && { choice: id }) })));
  }
  if (pending.size > 0) throw new Error(`Una opción de ${dish} ya no está disponible. Vuelve a elegirla.`);
  if (missing) throw new Error(`Elige "${missing}" en ${dish}.`);
  for (const { name, quantity, soldOut, adultsOnly, choice, portion } of readIncludes(raw) as unknown as IncludedPart[]) {
    if (soldOut) throw new Error(`${dish} no se puede pedir ahora: se agotó ${name}.`);
    choices.push({ group: INCLUDED, name, price: 0, units: quantity, fixed: true, ...(adultsOnly && { adults: true }), ...(choice && { choice }), ...(portion && { portion }) });
  }
  return { choices, extra: sumChoices(choices) };
}

// The bites have to add up to the ones of the portion, five by five
function checkUnits(group: OptionGroup, picked: { units: number }[], dish: string) {
  const { units: total = 0, step = 1, unitName = "unidades" } = group;
  if (picked.some(({ units }) => !Number.isInteger(units) || units <= 0 || units % step !== 0)) {
    throw new Error(`En ${dish}, los ${unitName} se eligen de ${step} en ${step}.`);
  }
  const sum = picked.reduce((all, { units }) => all + units, 0);
  if (sum !== total) throw new Error(`${dish} trae ${total} ${unitName} y elegiste ${sum}.`);
  const wanted = differentChoices(group);
  if (group.different && picked.length < wanted) throw new Error(`En ${dish} elige ${wanted} diferentes, con ${step} ${unitName} de cada elección.`);
}

// How many different ones a box takes. With almost everything sold out, the ones that are left
export const differentChoices = ({ units = 0, step = 1, max, choices }: OptionGroup) => Math.min(max, units / step, choices.filter((choice) => !choice.soldOut).length);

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
