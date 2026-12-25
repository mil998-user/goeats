import { dishPictures } from "../../utils/dishPictures";
import type { Server } from "socket.io";
import { Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { publishRestaurant } from "../../config/live";
import { openWithFirstPromo } from "../promotions/promotions.service";

// The menu of a branch: its own rows, that copy the ones of its central through `sourceId`. Orders, limits and
// recipes work in a branch as in any restaurant. What the branch made its own (price, promotion, hidden) stays

type Tx = Prisma.TransactionClient;
const variantFields = { id: true, name: true, code: true, price: true, options: true, promoPrice: true, plusPromoPrice: true, promoEndsAt: true, sourceId: true, ownPrice: true, ownPromo: true } as const;
// Without the pictures: they are heavy, and a branch reads them from the central
const menuFields = {
  id: true, name: true, description: true, sourceId: true,
  items: {
    orderBy: { id: "asc" },
    select: { id: true, name: true, description: true, saleRules: true, adultsOnly: true, isActive: true, hiddenHere: true, sourceId: true, categoryId: true, productionArea: { select: { name: true } }, variants: { orderBy: { id: "asc" }, select: variantFields } },
  },
} satisfies Prisma.MenuCategorySelect;
const readMenu = (tx: Tx, restaurantId: number) => tx.menuCategory.findMany({ where: { restaurantId }, orderBy: { id: "asc" }, select: menuFields });
type Menu = Awaited<ReturnType<typeof readMenu>>;

// Only what is different, so a change of one dish does not write the whole menu
function changes<T extends object>(now: T, wanted: Partial<T>): Partial<T> | null {
  const plain = (value: unknown) => (value instanceof Date ? value.getTime() : value);
  const different = Object.entries(wanted).filter(([key, value]) => plain(value) !== plain(now[key as keyof T]));
  return different.length > 0 ? (Object.fromEntries(different) as Partial<T>) : null;
}

async function mirrorMenu(tx: Tx, central: Menu, branchId: number) {
  const [branch, areas] = await Promise.all([readMenu(tx, branchId), tx.productionArea.findMany({ where: { restaurantId: branchId }, select: { id: true, name: true } })]);
  const areaId = (name?: string) => areas.find((area) => area.name.trim().toLowerCase() === name?.trim().toLowerCase())?.id ?? null;
  const categories = new Map(branch.flatMap((category) => (category.sourceId ? [[category.sourceId, category]] : [])));
  const dishes = new Map(branch.flatMap((category) => category.items).flatMap((dish) => (dish.sourceId ? [[dish.sourceId, dish]] : [])));

  for (const source of central) {
    const { name, description } = source;
    const copy = categories.get(source.id);
    const categoryId = copy?.id ?? (await tx.menuCategory.create({ data: { name, description, restaurantId: branchId, sourceId: source.id } })).id;
    const renamed = copy && changes(copy, { name, description });
    if (renamed) await tx.menuCategory.update({ where: { id: categoryId }, data: renamed as Prisma.MenuCategoryUncheckedUpdateInput });

    for (const dish of source.items) {
      const known = dishes.get(dish.id);
      const wanted = { name: dish.name, description: dish.description, saleRules: dish.saleRules, adultsOnly: dish.adultsOnly, categoryId, isActive: dish.isActive && !known?.hiddenHere };
      const dishId = known?.id ?? (await tx.menuItem.create({ data: { ...wanted, sourceId: dish.id, productionAreaId: areaId(dish.productionArea?.name) } })).id;
      const changed = known && changes(known, wanted);
      if (changed) await tx.menuItem.update({ where: { id: dishId }, data: changed as Prisma.MenuItemUncheckedUpdateInput });

      for (const variant of dish.variants) {
        const { price, promoPrice, plusPromoPrice, promoEndsAt } = variant;
        const same = { name: variant.name, code: variant.code, options: variant.options };
        const mine = known?.variants.find((v) => v.sourceId === variant.id);
        if (!mine) {
          await tx.menuItemVariant.create({ data: { ...same, price, promoPrice, plusPromoPrice, promoEndsAt, menuItemId: dishId, sourceId: variant.id } });
          continue;
        }
        const moved = changes(mine, { ...same, ...(mine.ownPrice ? {} : { price }), ...(mine.ownPromo ? {} : { promoPrice, plusPromoPrice, promoEndsAt }) });
        if (moved) await tx.menuItemVariant.update({ where: { id: mine.id }, data: moved as Prisma.MenuItemVariantUncheckedUpdateInput });
      }
    }
  }
}

// Leaves every branch equal to its central. It can run at any moment: it only writes what is different
export async function syncBranches(centralId: number, only?: number) {
  const branches = await prisma.restaurant.findMany({ where: { parentId: centralId, ...(only && { id: only }) }, select: { id: true } });
  if (branches.length === 0) return [];
  await prisma.$transaction(
    async (tx) => {
      // Two changes at the same time go one after the other: the second one already sees the first
      await tx.$queryRaw`SELECT id FROM Restaurant WHERE id = ${centralId} FOR UPDATE`;
      const central = await readMenu(tx, centralId);
      for (const { id } of branches) await mirrorMenu(tx, central, id);
    },
    { timeout: 60000, maxWait: 15000 }
  );
  return branches.map(({ id }) => id);
}

// After any change of the menu: the branches follow it, and whoever has their first promotion enters the list
export async function afterMenuChange(io: Server | null | undefined, restaurantId: number) {
  const branches = await syncBranches(restaurantId);
  for (const id of [restaurantId, ...branches]) await openWithFirstPromo(id);
  for (const id of branches) publishRestaurant(io, id, "menu");
}

// Before the central deletes a category: the dishes a branch made there keep it, now as its own
export async function keepOwnDishes(categoryId: number) {
  await prisma.menuCategory.updateMany({ where: { sourceId: categoryId, items: { some: { sourceId: null } } }, data: { sourceId: null } });
}

interface Dish {
  id: number;
  sourceId: number | null;
}
type Pictured<C extends { items: Dish[] }> = Omit<C, "items"> & { items: (C["items"][number] & { image: string | null })[] };
// Where to ask for the photo of each dish. An inherited one uses the photo of the central
export async function withPictures<C extends { items: Dish[] }>(categories: C[]): Promise<Pictured<C>[]> {
  const owner = (dish: Dish) => dish.sourceId ?? dish.id;
  const pictures = await dishPictures(categories.flatMap((category) => category.items).map(owner));
  return categories.map((category) => ({ ...category, items: category.items.map((dish) => ({ ...dish, image: pictures.get(owner(dish)) ?? null })) }));
}
