// What the customer can change in a dish (the restaurant sets it in Menú).
// Saved in the options of each portion; the server keeps them in step.
export interface DishOptions {
  removable: string[];
  allowNotes: boolean;
}

export interface DishChoice {
  group: string;
  name: string;
  price: number; // added once to the price of the dish
  units?: number; // how many bites of it, in the groups that are shared out
  fixed?: boolean; // the combo always brings it: nobody chose it
}

// What a combo always brings, as saved in the menu: a portion or a choice of a list
export interface DishInclude {
  portion?: number;
  choice?: number;
  quantity: number;
}
// And as it comes to sell
export interface IncludedPart {
  name: string;
  quantity: number;
  soldOut: boolean;
  adultsOnly: boolean;
}

// A choice. The ones of a list of the restaurant (varieties, drinks) carry more than name and price
export interface GroupChoice {
  name: string;
  price: number;
  description?: string | null;
  kind?: string | null;
  isSpicy?: boolean;
  soldOut?: boolean;
  adultsOnly?: boolean;
  picture?: string | null;
}
export interface ListedChoice extends GroupChoice {
  id: number;
}
export interface ChoiceList {
  id: number;
  name: string;
  fromCentral: boolean;
  choices: ListedChoice[];
}

export interface OptionGroup {
  name: string;
  required: boolean;
  max: number;
  choices: GroupChoice[];
  portions?: number[]; // variants that offer it; without it, all of them
  // As saved in the menu: the choices come from a list of the restaurant, and the bites of each portion
  listId?: number;
  sizes?: { portion: number; units: number; max: number }[];
  step?: number; // chosen five by five
  different?: boolean; // every choice that fits has to be made; only what is left over is repeated
  unitName?: string;
  // As it comes to sell: the bites of this portion
  units?: number;
}

// A group while it is being written in Menú: the prices are still text
export interface GroupDraft extends Omit<OptionGroup, "choices" | "sizes"> {
  sizes?: { portion: number; units: string; max: string }[];
  choices: { name: string; price: string }[];
}

function readAllGroups(raw: string | null | undefined): OptionGroup[] {
  try {
    const groups = raw ? JSON.parse(raw)?.groups : [];
    return Array.isArray(groups) ? groups : [];
  } catch {
    return [];
  }
}

function readList<T>(raw: string | null | undefined, key: string): T[] {
  try {
    const list = raw ? JSON.parse(raw)?.[key] : [];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
export const readIncluded = (raw: string | null | undefined) => readList<IncludedPart>(raw, "includes");
export const readIncludes = (raw: string | null | undefined) => readList<DishInclude>(raw, "includes");
// The server puts them in the order; here they are only shown
export const includedChoices = (raw: string | null | undefined): DishChoice[] =>
  readIncluded(raw).map(({ name, quantity }) => ({ group: "Incluye", name, price: 0, units: quantity, fixed: true }));

// Why a portion cannot be ordered now, or null
export const getSoldOut = (portion: { options?: string | null; leftToday?: number | null }) => {
  if (portion.leftToday === 0) return "Agotado por hoy";
  const part = readIncluded(portion.options).find((entry) => entry.soldOut);
  return part ? `Se agotó ${part.name}` : null;
};

// Something with alcohol in it: the dish, what the combo brings or what was chosen
export const hasAlcohol = (raw: string | null | undefined, choices: DishChoice[] | undefined) =>
  readIncluded(raw).some((part) => part.adultsOnly) ||
  readAllGroups(raw).some((group) => group.choices.some((choice) => choice.adultsOnly && (choices || []).some((picked) => picked.group === group.name && picked.name === choice.name)));

// Groups that apply to one portion of the dish
export const readGroups = (raw: string | null | undefined, variantId: number) =>
  readAllGroups(raw).filter((group) => !group.portions || group.portions.includes(variantId));

export const sumChoices = (choices: DishChoice[] | undefined) => (choices || []).reduce((sum, choice) => sum + choice.price, 0);

export const sumUnits = (group: OptionGroup, choices: DishChoice[] | undefined) =>
  (choices || []).reduce((sum, choice) => sum + (choice.group === group.name ? choice.units ?? 0 : 0), 0);

// The box to fill that a portion is, or nothing
export const boxOf = (raw: string | null | undefined, variantId: number) => readGroups(raw, variantId).find((group) => group.different && group.units);

// How many different ones a box takes: "3 rollos". With almost everything sold out, the ones that are left
export const differentChoices = ({ units = 0, step = 1, max, choices }: OptionGroup) => Math.min(max, units / step, choices.filter((choice) => !choice.soldOut).length);

export const countPicked = (group: OptionGroup, choices: DishChoice[] | undefined) => (choices || []).filter((choice) => choice.group === group.name).length;

// The box after touching a roll: it enters with its bites or leaves. With only one to choose, it takes the whole box
export function touchChoice(group: OptionGroup, choices: DishChoice[], { name, price }: GroupChoice): DishChoice[] {
  const { units: total = 0, step = 1 } = group;
  const wanted = differentChoices(group);
  const others = choices.filter((choice) => choice.group !== group.name || choice.name !== name);
  if (others.length < choices.length) return others;
  const entry = { group: group.name, name, price, units: wanted === 1 ? total : step };
  if (wanted === 1) return [...choices.filter((choice) => choice.group !== group.name), entry];
  return countPicked(group, choices) < wanted ? [...choices, entry] : choices;
}

// Name of the first group that is not complete: a required one without a choice, or bites left to share out
export const getMissingGroup = (groups: OptionGroup[], choices: DishChoice[] | undefined) =>
  groups.find((group) => (group.units ? sumUnits(group, choices) !== group.units || (!!group.different && countPicked(group, choices) < differentChoices(group)) : group.required && !(choices || []).some((choice) => choice.group === group.name)))?.name ?? null;

// Two lines of the cart are the same only with the same portion and the same choices
export const lineKey = (variantId: number, choices?: DishChoice[]) =>
  `${variantId}:${(choices || []).filter((choice) => !choice.fixed).map((choice) => `${choice.group}=${choice.name}${choice.units ? `x${choice.units}` : ""}`).sort().join("|")}`;

// Choices saved in an order (JSON text from the server)
export function parseChoices(raw: string | null | undefined): DishChoice[] {
  try {
    const value = raw ? JSON.parse(raw) : [];
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

// "10 Dorime", "Cola"
export const choiceText = ({ name, units }: DishChoice) => (units ? `${units} ${name}` : name);

// What is sent with an order. The server puts the prices
export const sentChoices = (choices: DishChoice[] | undefined) => (choices || []).filter((choice) => !choice.fixed).map(({ group, name, units }) => ({ group, name, units }));

// "Tipo de fréjol: Rojo. Extras: Tocino, Queso"
export function describeChoices(value: DishChoice[] | string | null | undefined) {
  const choices = Array.isArray(value) ? value : parseChoices(value);
  const names = new Map<string, string[]>();
  for (const choice of choices) names.set(choice.group, [...(names.get(choice.group) || []), choiceText(choice)]);
  return [...names].map(([group, list]) => `${group}: ${list.join(", ")}`).join(". ");
}

// For the kitchen: each variety with its bites on its own line, then the rest
export function choiceLines(value: DishChoice[] | string | null | undefined) {
  const choices = Array.isArray(value) ? value : parseChoices(value);
  const rest = describeChoices(choices.filter((choice) => !choice.units));
  return [...choices.filter((choice) => choice.units).map(choiceText), ...(rest ? [rest] : [])];
}

// Choices still offered in the menu, with the price of today
export const refreshChoices = (groups: OptionGroup[], choices: DishChoice[] | undefined): DishChoice[] =>
  groups.flatMap((group) =>
    group.choices
      .flatMap(({ name, price, soldOut }) => {
        const saved = soldOut ? undefined : (choices || []).find((choice) => choice.group === group.name && choice.name === name);
        if (!saved || !!saved.units !== !!group.units) return [];
        return [{ group: group.name, name, price, ...(saved.units ? { units: saved.units } : {}) }];
      })
      .slice(0, group.max)
  );

export const groupsToDraft = (raw: string | null | undefined): GroupDraft[] =>
  readAllGroups(raw).map((group) => ({
    ...group,
    sizes: group.sizes?.map(({ portion, units, max }) => ({ portion, units: String(units), max: String(max) })),
    choices: group.choices.map((choice) => ({ name: choice.name, price: choice.price > 0 ? choice.price.toFixed(2) : "" })),
  }));

// What is saved from the form, or the message with what is wrong. Empty lines are ignored
export function draftToGroups(drafts: GroupDraft[]): OptionGroup[] | string {
  const groups: OptionGroup[] = [];
  for (const draft of drafts) {
    const name = draft.name.trim();
    const written = draft.choices.filter((choice) => choice.name.trim() || choice.price.trim());
    if (!name && written.length === 0) continue;
    if (!name) return "Escribe el nombre de cada grupo de opciones.";
    if (groups.some((group) => group.name.toLowerCase() === name.toLowerCase())) return `El grupo "${name}" está repetido.`;
    if (draft.listId) {
      // A portion left empty does not ask for bites
      const sizes = draft.sizes?.filter((size) => size.units.trim()).map((size) => ({ portion: size.portion, units: Number(size.units), max: Number(size.max) || 1 }));
      groups.push({ ...draft, name, choices: [], sizes });
      continue;
    }
    if (written.length === 0) return `Escribe al menos una opción en "${name}", o quita ese grupo.`;
    const choices: OptionGroup["choices"] = [];
    for (const choice of written) {
      const choiceName = choice.name.trim();
      const price = choice.price.trim() ? Number(choice.price.replace("$", "").replace(",", ".")) : 0;
      if (!choiceName) return `Falta el nombre de una opción en "${name}".`;
      if (choices.some((saved) => saved.name.toLowerCase() === choiceName.toLowerCase())) return `"${choiceName}" está repetido en "${name}".`;
      if (!Number.isFinite(price) || price < 0 || price > 100) return `Revisa el precio extra de "${choiceName}" (de 0 a 100).`;
      choices.push({ name: choiceName, price });
    }
    groups.push({ ...draft, sizes: undefined, name, choices, max: Math.min(draft.max, choices.length) });
  }
  return groups;
}

export function readDishOptions(raw: string | null | undefined): DishOptions {
  try {
    const value = raw ? JSON.parse(raw) : {};
    const removable = Array.isArray(value?.removable) ? value.removable.filter((x: unknown): x is string => typeof x === "string") : [];
    return { removable, allowNotes: value?.allowNotes !== false };
  } catch {
    return { removable: [], allowNotes: true };
  }
}

// "Cebolla, tocino y queso" -> ["Cebolla", "Tocino", "Queso"]
export function splitIngredients(text: string): string[] {
  const seen = new Set<string>();
  return text
    .split(/,|;|\s+y\s+|\s+e\s+/i)
    .map((part) =>
      part
        .replace(/\b\d+([.,]\d+)?\s?(g|gr|kg|ml|l|oz|cm)\b/gi, "")
        .replace(/\s+/g, " ")
        .trim()
    )
    .filter((part) => part.length > 0 && part.length <= 30)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .filter((part) => {
      const key = part.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 12);
}

// What reaches the kitchen: "Sin cebolla, Sin tocino, bien cocido"
export function composeKitchenNote(removed: string[] | undefined, note: string | undefined) {
  const parts = (removed || []).map((name) => `Sin ${name.toLowerCase()}`);
  if (note && note.trim()) parts.push(note.trim());
  return parts.join(", ").slice(0, 191);
}
