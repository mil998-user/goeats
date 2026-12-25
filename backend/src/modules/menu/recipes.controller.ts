import type { NextFunction, Request, Response } from "express";
import { prisma } from "../../config/database";
import { publishRestaurant } from "../../config/live";
import { usableLists } from "../../utils/choiceLists";
import { partName } from "../../utils/combos";
import { readDishOptions, readIncludes } from "../../utils/dishOptions";
import { cleanIngredients, readRecipeUnits } from "../../utils/recipes";
import { lockRestaurant } from "../sales/closeOrder";

// What each dish and each variety takes from the inventory. Every place has its own supplies, so its own recipes:
// the one of a variety of the central is the one written with the supplies of this place

type Handler = (req: Request, res: Response, restaurantId: number) => Promise<unknown>;
const handle = (work: Handler) => async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.restaurantId) return fail(res, 400, "Falta el restaurante.");
    await work(req, res, req.restaurantId);
  } catch (error) {
    next(error);
  }
};
const fail = (res: Response, status: number, message: string) => res.status(status).json({ success: false, message });

const withSupply = { orderBy: { id: "asc" }, include: { supply: { include: { unit: true } } } } as const;
const findVariant = (id: string, restaurantId: number) => prisma.menuItemVariant.findFirst({ where: { id: Number(id), menuItem: { category: { restaurantId } } }, select: { id: true } });
const findChoice = (id: string, restaurantId: number) => prisma.listChoice.findFirst({ where: { id: Number(id), list: usableLists(restaurantId) }, select: { id: true } });
const readIngredients = async (req: Request, restaurantId: number) => {
  const supplies = await prisma.supply.findMany({ where: { restaurantId }, select: { id: true } });
  return cleanIngredients(req.body?.ingredients, new Set(supplies.map(({ id }) => id)));
};
const NO_DISH = "Este plato ya no existe.";
const NO_CHOICE = "Esta opción ya no existe.";

export const getRecipe = handle(async (req, res, restaurantId) => {
  const variant = await findVariant(req.params.variantId, restaurantId);
  if (!variant) return fail(res, 404, NO_DISH);
  res.json({ success: true, units: 1, recipe: await prisma.recipeIngredient.findMany({ where: { variantId: variant.id }, ...withSupply }) });
});

export const setRecipe = handle(async (req, res, restaurantId) => {
  const variant = await findVariant(req.params.variantId, restaurantId);
  if (!variant) return fail(res, 404, NO_DISH);
  const ingredients = await readIngredients(req, restaurantId);
  if (typeof ingredients === "string") return fail(res, 400, ingredients);
  await prisma.$transaction(async (tx) => {
    await lockRestaurant(tx, restaurantId);
    await tx.recipeIngredient.deleteMany({ where: { variantId: variant.id } });
    await tx.recipeIngredient.createMany({ data: ingredients.map((ingredient) => ({ ...ingredient, variantId: variant.id })) });
  });
  res.json({ success: true });
});

export const getChoiceRecipe = handle(async (req, res, restaurantId) => {
  const choice = await findChoice(req.params.id, restaurantId);
  if (!choice) return fail(res, 404, NO_CHOICE);
  const recipe = await prisma.choiceIngredient.findMany({ where: { choiceId: choice.id, supply: { restaurantId } }, ...withSupply });
  res.json({ success: true, units: recipe[0]?.units ?? null, recipe });
});

export const setChoiceRecipe = handle(async (req, res, restaurantId) => {
  const choice = await findChoice(req.params.id, restaurantId);
  if (!choice) return fail(res, 404, NO_CHOICE);
  const units = readRecipeUnits(req.body?.units);
  if (!units) return fail(res, 400, "Escribe para cuántos es la receta, sin decimales.");
  const ingredients = await readIngredients(req, restaurantId);
  if (typeof ingredients === "string") return fail(res, 400, ingredients);
  await prisma.$transaction(async (tx) => {
    await lockRestaurant(tx, restaurantId);
    await tx.choiceIngredient.deleteMany({ where: { choiceId: choice.id, supply: { restaurantId } } });
    await tx.choiceIngredient.createMany({ data: ingredients.map((ingredient) => ({ ...ingredient, choiceId: choice.id, units })) });
  });
  res.json({ success: true });
});

// Everything that is sold, and how many supplies its recipe has
export const getRecipes = handle(async (_req, res, restaurantId) => {
  const [place, categories, lists] = await Promise.all([
    prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { parent: { select: { name: true } } } }),
    prisma.menuCategory.findMany({
      where: { restaurantId },
      orderBy: { id: "asc" },
      select: { name: true, items: { orderBy: { id: "asc" }, select: { name: true, variants: { orderBy: { id: "asc" }, select: { id: true, name: true, options: true, _count: { select: { recipeIngredients: true } } } } } } },
    }),
    prisma.choiceList.findMany({
      where: usableLists(restaurantId),
      orderBy: { id: "asc" },
      select: { id: true, name: true, choices: { orderBy: { id: "asc" }, select: { id: true, name: true, kind: true, _count: { select: { ingredients: { where: { supply: { restaurantId } } } } } } } },
    }),
  ]);
  const options = categories.flatMap((category) => category.items).flatMap((item) => item.variants).map((variant) => readDishOptions(variant.options));
  const shared = options.flatMap((option) => option.groups).filter((group) => group.listId && group.step);
  res.json({
    success: true,
    central: place?.parent?.name ?? null,
    dishes: categories.flatMap((category) => category.items.flatMap((item) => item.variants.map((variant) => ({
      id: variant.id,
      name: partName(item.name, variant.name),
      category: category.name,
      ingredients: variant._count.recipeIngredients,
      // What it is made of already takes its own supplies
      hasParts: readIncludes(variant.options).length > 0 || readDishOptions(variant.options).groups.some((group) => group.listId),
    })))),
    lists: lists.map(({ choices, ...list }) => {
      const group = shared.find(({ listId }) => listId === list.id);
      return { ...list, step: group?.step ?? 1, unitName: group?.unitName ?? null, choices: choices.map(({ _count, ...choice }) => ({ ...choice, ingredients: _count.ingredients })) };
    }),
  });
});

// A branch starts from the recipes of its central. The supplies it does not have are created empty: what is in the kitchen is counted there
export const copyRecipes = handle(async (req, res, restaurantId) => {
  const replace = req.body?.replace === true;
  const place = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { parentId: true } });
  const centralId = place?.parentId;
  if (!centralId) return fail(res, 409, "Solo una sucursal copia las recetas de su local principal.");

  const copied = await prisma.$transaction(
    async (tx) => {
      await lockRestaurant(tx, restaurantId);
      const supplyFields = { id: true, name: true, code: true, categoryId: true, unitId: true, minStock: true, cost: true } as const;
      const [theirs, mine] = [await tx.supply.findMany({ where: { restaurantId: centralId }, orderBy: { id: "asc" }, select: supplyFields }), await tx.supply.findMany({ where: { restaurantId }, orderBy: { id: "asc" }, select: supplyFields })];
      // Same name and same measure: 100 grams are not 100 kilos
      const same = (a: (typeof mine)[number], b: (typeof mine)[number]) => a.unitId === b.unitId && a.name.trim().localeCompare(b.name.trim(), "es", { sensitivity: "base" }) === 0;
      const supplyHere = new Map<number, number>();
      let supplies = 0;
      for (const supply of theirs) {
        const known = mine.find((own) => same(own, supply));
        if (known) {
          supplyHere.set(supply.id, known.id);
          continue;
        }
        const { id: _id, ...data } = supply;
        const created = await tx.supply.create({ data: { ...data, stock: 0, restaurantId }, select: supplyFields });
        mine.push(created);
        supplyHere.set(supply.id, created.id);
        supplies++;
      }

      const variants = await tx.menuItemVariant.findMany({
        where: { menuItem: { category: { restaurantId } }, source: { recipeIngredients: { some: {} } }, ...(replace ? {} : { recipeIngredients: { none: {} } }) },
        select: { id: true, source: { select: { recipeIngredients: { select: { supplyId: true, quantity: true } } } } },
      });
      const choices = await tx.listChoice.findMany({
        where: { list: { restaurantId: centralId }, ingredients: { some: { supply: { restaurantId: centralId } } }, ...(replace ? {} : { NOT: { ingredients: { some: { supply: { restaurantId } } } } }) },
        select: { id: true, ingredients: { where: { supply: { restaurantId: centralId } }, select: { supplyId: true, quantity: true, units: true } } },
      });
      await tx.recipeIngredient.deleteMany({ where: { variantId: { in: variants.map(({ id }) => id) } } });
      await tx.choiceIngredient.deleteMany({ where: { choiceId: { in: choices.map(({ id }) => id) }, supply: { restaurantId } } });
      const here = <T extends { supplyId: number }>(rows: T[]) => {
        // Two supplies of the central can be the same one here: only the first counts
        const seen = new Set<number>();
        return rows.flatMap((row) => {
          const supplyId = supplyHere.get(row.supplyId);
          if (!supplyId || seen.has(supplyId)) return [];
          seen.add(supplyId);
          return [{ ...row, supplyId }];
        });
      };
      await tx.recipeIngredient.createMany({ data: variants.flatMap(({ id, source }) => here(source?.recipeIngredients ?? []).map((row) => ({ ...row, variantId: id }))) });
      await tx.choiceIngredient.createMany({ data: choices.flatMap(({ id, ingredients }) => here(ingredients).map((row) => ({ ...row, choiceId: id }))) });
      return { supplies, recipes: variants.length + choices.length };
    },
    { timeout: 60000, maxWait: 15000 }
  );
  publishRestaurant(req.app.get("io"), restaurantId, "inventory");
  res.json({ success: true, ...copied });
});
