import { Prisma } from "@prisma/client";
import { prisma } from "../config/database";
import { getLeftToday } from "./dailyLimit";
import { readDishOptions, readIncludes, type DishInclude, type IncludedPart } from "./dishOptions";
import { usableLists } from "./choiceLists";

// What a combo always brings: other products of the menu ("Papas") or a fixed variety ("5 bocados de Dorime").
// A branch copies the ids of its central, so each one is also looked for by the product it copies

type Db = Prisma.TransactionClient | typeof prisma;

export const partName = (dish: string, portion: string) => (["unidad", "normal"].includes(portion.trim().toLowerCase()) ? dish : `${dish} (${portion})`);
const portionFields = { id: true, sourceId: true, name: true, stockLimit: true, options: true, menuItem: { select: { id: true, name: true, isActive: true, adultsOnly: true, category: { select: { restaurantId: true } } } } } as const;

const findPortions = (db: Db, restaurantId: number, ids: number[]) =>
  ids.length === 0
    ? []
    : db.menuItemVariant.findMany({ where: { OR: [{ id: { in: ids } }, { sourceId: { in: ids } }], menuItem: { category: { restaurantId } } }, select: portionFields });

const findChoices = (db: Db, restaurantId: number, ids: number[]) =>
  ids.length === 0
    ? []
    : db.listChoice.findMany({ where: { id: { in: ids }, list: usableLists(restaurantId) }, select: { id: true, name: true, adultsOnly: true, soldOut: { where: { restaurantId }, select: { choiceId: true } } } });

// Reads the parts of several combos at once, as this restaurant has them right now
export async function includeReader(db: Db, restaurantId: number, raws: (string | null)[]) {
  const wanted = raws.flatMap(readIncludes);
  const [portions, choices] = await Promise.all([
    findPortions(db, restaurantId, wanted.flatMap((part) => part.portion ?? [])),
    findChoices(db, restaurantId, wanted.flatMap((part) => part.choice ?? [])),
  ]);
  const left = await getLeftToday(db, portions);

  return (raw: string | null): IncludedPart[] =>
    readIncludes(raw).map(({ portion, choice, quantity }) => {
      if (choice) {
        const found = choices.find(({ id }) => id === choice);
        return { name: found?.name ?? "Una opción", quantity, soldOut: !found || found.soldOut.length > 0, adultsOnly: !!found?.adultsOnly, choice: found?.id };
      }
      const found = portions.find(({ id, sourceId }) => id === portion || sourceId === portion);
      return {
        name: found ? partName(found.menuItem.name, found.name) : "Un producto",
        quantity,
        soldOut: !found?.menuItem.isActive || (left.get(found.id) ?? Infinity) < quantity,
        adultsOnly: !!found?.menuItem.adultsOnly,
        portion: found?.id,
      };
    });
}

// Checks what the owner put in a combo
export async function getIncludesError(restaurantId: number, itemId: number, includes: DishInclude[]): Promise<string | null> {
  if (includes.length === 0) return null;
  const [portions, choices, holder] = await Promise.all([
    findPortions(prisma, restaurantId, includes.flatMap((part) => part.portion ?? [])),
    findChoices(prisma, restaurantId, includes.flatMap((part) => part.choice ?? [])),
    findComboWith(restaurantId, { menuItemId: itemId }),
  ]);
  if (holder) return `Este plato ya es parte de "${holder}", así que no puede incluir otros.`;
  for (const { portion, choice } of includes) {
    if (choice) {
      if (!choices.some(({ id }) => id === choice)) return "Una de las opciones que incluye ya no existe.";
      continue;
    }
    const found = portions.find(({ id }) => id === portion);
    if (!found) return "Uno de los productos que incluye ya no existe.";
    const { name, id } = found.menuItem;
    if (id === itemId) return "Un combo no puede incluirse a sí mismo.";
    if (readIncludes(found.options).length > 0) return `"${name}" ya es un combo. Incluye sus productos uno por uno.`;
    if (readDishOptions(found.options).groups.some((group) => group.required)) return `En "${name}" el cliente tiene que elegir algo. Ponlo en "Lo que el cliente elige".`;
  }
  return null;
}

// The combo that brings something about to be deleted
export async function findComboWith(restaurantId: number, gone: { menuItemId?: number; categoryId?: number; variantId?: number; listId?: number; choiceId?: number }) {
  const places = { OR: [{ id: restaurantId }, { parentId: restaurantId }] };
  const combos = await prisma.menuItemVariant.findMany({
    where: { options: { contains: INCLUDES }, menuItem: { category: { restaurant: places } } },
    select: { options: true, menuItem: { select: { id: true, name: true, categoryId: true } } },
  });
  if (combos.length === 0) return null;
  const { menuItemId, categoryId, variantId, listId, choiceId } = gone;
  const isChoice = !!(listId || choiceId);
  const rows = isChoice
    ? await prisma.listChoice.findMany({ where: { id: choiceId, listId }, select: { id: true } })
    : await prisma.menuItemVariant.findMany({ where: { id: variantId, menuItemId, menuItem: { categoryId } }, select: { id: true } });
  const ids = new Set(rows.map(({ id }) => id));
  const holds = (raw: string | null) => readIncludes(raw).some((part) => ids.has((isChoice ? part.choice : part.portion) ?? 0));
  // A combo deleted together with its category does not count
  return combos.find(({ options, menuItem }) => (!categoryId || menuItem.categoryId !== categoryId) && holds(options))?.menuItem.name ?? null;
}

export const INCLUDES = '"includes":[{';
