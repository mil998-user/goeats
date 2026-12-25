import { Prisma } from "@prisma/client";
import { prisma } from "../config/database";
import { expandOptions, readDishOptions, type GroupChoice } from "./dishOptions";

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
  ({ ...pictureFields, name: true, description: true, kind: true, isSpicy: true, price: true, soldOut: { where: { restaurantId }, select: { choiceId: true } } }) satisfies Prisma.ListChoiceSelect;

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
      list.choices.map(({ id, updatedAt, soldOut, ...choice }) => ({ ...choice, soldOut: soldOut.length > 0, picture: pictures.has(id) ? picturePath({ id, updatedAt }) : null })),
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
  return expandOptions(variant.options, variant.sourceId ?? variant.id, await readLists(db, restaurantId, [variant.options]));
}

// The same for a whole menu, reading the lists once
export async function expandMenu<V extends Portion, I extends { variants: V[] }, C extends { items: I[] }>(restaurantId: number, categories: C[]): Promise<C[]> {
  const variants = categories.flatMap((category) => category.items).flatMap((item) => item.variants);
  const lists = await readLists(prisma, restaurantId, variants.map(({ options }) => options));
  return categories.map((category) => ({
    ...category,
    items: category.items.map((item) => ({
      ...item,
      variants: item.variants.map((variant) => ({ ...variant, options: expandOptions(variant.options, variant.sourceId ?? variant.id, lists) })),
    })),
  }));
}

// The dish that uses a list, to not leave it without its choices
export async function findDishWithList(restaurantId: number, listId: number) {
  const variants = await prisma.menuItemVariant.findMany({
    where: { options: { contains: "listId" }, menuItem: { category: { restaurant: { OR: [{ id: restaurantId }, { parentId: restaurantId }] } } } },
    select: { options: true, menuItem: { select: { name: true } } },
  });
  return variants.find(({ options }) => listIdsIn([options]).includes(listId))?.menuItem.name ?? null;
}
