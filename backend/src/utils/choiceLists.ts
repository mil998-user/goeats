import { Prisma } from "@prisma/client";
import { prisma } from "../config/database";
import { includeReader } from "./combos";
import { expandOptions, mergeDishOptions, readDishOptions, resolveChoices, type GroupChoice } from "./dishOptions";
import { saleState } from "./saleRules";

// Lists of choices a restaurant writes once and uses in many dishes: varieties of sushi, drinks.
// A branch uses the ones of its central, and says on its own what it ran out of

type Db = Prisma.TransactionClient | typeof prisma;

// The lists a restaurant can use: its own and the ones of its central
export const usableLists = (restaurantId: number) =>
  ({ OR: [{ restaurantId }, { restaurant: { branches: { some: { id: restaurantId } } } }] }) satisfies Prisma.ChoiceListWhereInput;

export const findList = (restaurantId: number, id: number) => prisma.choiceList.findFirst({ where: { id, ...usableLists(restaurantId) }, select: { id: true } });

// The picture travels apart, by its address: the same one is in every size of a roll
const pictureFields = { id: true, updatedAt: true } as const;
export const choiceFields = (restaurantId: number) =>
  ({ ...pictureFields, name: true, description: true, kind: true, isSpicy: true, adultsOnly: true, price: true, soldOut: { where: { restaurantId }, select: { choiceId: true } } }) satisfies Prisma.ListChoiceSelect;

export const picturePath = ({ id, updatedAt }: { id: number; updatedAt: Date }) => `/menu/choices/${id}/picture?v=${updatedAt.getTime()}`;

// Which of these choices have a picture, without reading it
export async function withPicture(db: Db, listIds: number[]) {
  const rows = await db.listChoice.findMany({ where: { listId: { in: listIds }, image: { not: null } }, select: { id: true } });
  return new Set(rows.map(({ id }) => id));
}

const listIdsIn = (raws: (string | null)[]) => [...new Set(raws.flatMap((raw) => (raw?.includes("listId") ? readDishOptions(raw).groups.flatMap((group) => group.listId ?? []) : [])))];

async function readLists(db: Db, restaurantId: number, raws: (string | null)[]) {
  const ids = listIdsIn(raws);
  if (ids.length === 0) return new Map<number, GroupChoice[]>();
  const [lists, pictures] = await Promise.all([
    db.choiceList.findMany({
      where: { id: { in: ids }, ...usableLists(restaurantId) },
      select: { id: true, choices: { orderBy: { id: "asc" }, select: choiceFields(restaurantId) } },
    }),
    withPicture(db, ids),
  ]);
  return new Map(
    lists.map((list) => [
      list.id,
      list.choices.map(({ id, updatedAt, soldOut, ...choice }) => ({ id, ...choice, soldOut: soldOut.length > 0, picture: pictures.has(id) ? picturePath({ id, updatedAt }) : null })),
    ])
  );
}

interface Portion {
  id: number;
  sourceId: number | null;
  options: string | null;
}

// The options of a dish being ordered, with what the restaurant offers right now
export async function fillOptions(db: Db, restaurantId: number, variant: Portion) {
  const [lists, partsOf] = await Promise.all([readLists(db, restaurantId, [variant.options]), includeReader(db, restaurantId, [variant.options])]);
  return withParts(expandOptions(variant.options, variant.sourceId ?? variant.id, lists), partsOf(variant.options));
}
const withParts = (options: string | null, includes: ReturnType<Awaited<ReturnType<typeof includeReader>>>) => (includes.length > 0 ? mergeDishOptions(options, { includes }) : options);

// What an order has to know of each dish
export const dishFields = { name: true, saleRules: true, adultsOnly: true } as const;
interface SoldPortion extends Portion {
  menuItem: { name: string; saleRules: string | null };
}

// Checks a dish being ordered against the menu of this moment. One already in the order can be changed out of its hours
export async function chooseDish(db: Db, restaurantId: number, variant: SoldPortion, choices: unknown, isOrdered = false) {
  const { name, saleRules } = variant.menuItem;
  const { listed, open, label } = saleState(saleRules, restaurantId);
  if (!open && !isOrdered) throw new Error(listed ? `${name} no se puede pedir ahora. ${label}.` : `${name} ya no se vende en este local.`);
  return resolveChoices(await fillOptions(db, restaurantId, variant), variant.id, name, choices);
}

// Something with alcohol: the customer has to be an adult
export const isForAdults = (variant: { menuItem: { adultsOnly: boolean } }, choices: { adults?: boolean }[]) => variant.menuItem.adultsOnly || choices.some((choice) => choice.adults);

// The same for a whole menu, reading the lists once
// Dishes that are not sold in this place, or no longer, stay out; the others say if they can be ordered now
interface Dish {
  saleRules: string | null;
  variants: Portion[];
}
type OnSale<C extends { items: Dish[] }> = Omit<C, "items"> & { items: (Omit<C["items"][number], "saleRules"> & { sale: { open: boolean; label: string | null } })[] };
export async function expandMenu<C extends { items: Dish[] }>(restaurantId: number, categories: C[]): Promise<OnSale<C>[]> {
  const variants = categories.flatMap((category) => category.items).flatMap((item) => item.variants);
  const raws = variants.map(({ options }) => options);
  const [lists, partsOf] = await Promise.all([readLists(prisma, restaurantId, raws), includeReader(prisma, restaurantId, raws)]);
  return categories.map((category) => ({
    ...category,
    items: category.items.flatMap(({ saleRules, ...item }) => {
      const { listed, open, label } = saleState(saleRules, restaurantId);
      if (!listed) return [];
      const portions = item.variants.map((variant) => ({ ...variant, options: withParts(expandOptions(variant.options, variant.sourceId ?? variant.id, lists), partsOf(variant.options)) }));
      return [{ ...item, sale: { open, label }, variants: portions }];
    }),
  })) as unknown as OnSale<C>[];
}

// The dish that uses a list, to not leave it without its choices
export async function findDishWithList(restaurantId: number, listId: number) {
  const variants = await prisma.menuItemVariant.findMany({
    where: { options: { contains: "listId" }, menuItem: { category: { restaurant: { OR: [{ id: restaurantId }, { parentId: restaurantId }] } } } },
    select: { options: true, menuItem: { select: { name: true } } },
  });
  return variants.find(({ options }) => listIdsIn([options]).includes(listId))?.menuItem.name ?? null;
}
