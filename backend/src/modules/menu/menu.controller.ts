import { getLeftToday, readStockLimit } from "../../utils/dailyLimit";
import { Request, Response, NextFunction } from "express";
import { expandMenu, findList } from "../../utils/choiceLists";
import { findComboWith, getIncludesError } from "../../utils/combos";
import { cleanSaleRules, saleState } from "../../utils/saleRules";
import { DISH_OPTIONS_MESSAGE, cleanGroups, cleanIncludes, cleanRemovable, mergeDishOptions, readDishOptions } from "../../utils/dishOptions";
import { prisma } from "../../config/database";
import { getPictureError, parseAmount, roundMoney } from "../../utils/validation";
import { isPromoActive, readPromo, toSaleVariant } from "../../utils/promotions";
import { afterMenuChange, keepOwnDishes, syncBranches, withPictures } from "../branches/menuMirror";

// What a branch copies from its central is changed there; the branch only decides its price, its promotion and whether to sell it
const FROM_CENTRAL = "Esto viene de la central. Aquí puedes cambiar el precio y la promoción, u ocultar el plato.";
const fromCentral = (res: Response, message = FROM_CENTRAL) => res.status(409).json({ success: false, code: "FROM_CENTRAL", message });
const inCombo = (res: Response, combo: string) => res.status(409).json({ success: false, message: `Es parte de "${combo}". Quítalo primero de ese combo.` });
const menuChanged = (req: Request) => afterMenuChange(req.app.get("io"), req.restaurantId as number);

// CATEGORIES

export async function getMenuCategories(req: Request, res: Response, next: NextFunction) {
  try {
    const restaurantId = req.restaurantId;
    if (!restaurantId) {
      return res.status(400).json({ success: false, message: "Restaurant context is required" });
    }

    // The menu editor asks for hidden dishes too; the POS only gets what can be sold
    const includeHidden = req.query.includeHidden === "true";
    const saved = await prisma.menuCategory.findMany({
      where: { restaurantId },
      include: {
        items: {
          where: includeHidden ? undefined : { isActive: true },
          include: {
            source: includeHidden && { select: { isActive: true } },
            variants: {
              include: {
                source: includeHidden && { select: { price: true, promoPrice: true, plusPromoPrice: true, promoEndsAt: true } },
                recipeIngredients: {
                  include: { supply: true },
                },
              },
            },
            productionArea: true,
          },
        },
      },
    });

    const categories = await withPictures(saved);

    if (includeHidden) {
      // The editor also says when and where each dish is sold
      const withSale = categories.map((category) => ({ ...category, items: category.items.map((item) => ({ ...item, sale: saleState(item.saleRules, restaurantId) })) }));
      return res.status(200).json({ success: true, categories: withSale });
    }

    // The POS sells at the price of today, promotion included
    const now = new Date();
    const leftToday = await getLeftToday(prisma, categories.flatMap((c) => c.items).flatMap((i) => i.variants));
    const forSale = (await expandMenu(restaurantId, categories)).map((category) => ({
      ...category,
      items: category.items.map((item) => ({
        ...item,
        variants: item.variants.map((variant) => ({ ...toSaleVariant(variant, { now }), leftToday: leftToday.get(variant.id) ?? null })),
      })),
    })).filter((category) => category.items.length > 0);
    return res.status(200).json({ success: true, categories: forSale });
  } catch (error) {
    next(error);
  }
}

export async function createMenuCategory(req: Request, res: Response, next: NextFunction) {
  try {
    const restaurantId = req.restaurantId;
    const { name, description } = req.body;

    if (!restaurantId) {
      return res.status(400).json({ success: false, message: "Restaurant context is required" });
    }
    if (!name) {
      return res.status(400).json({ success: false, message: "Category name is required" });
    }

    const category = await prisma.menuCategory.create({
      data: {
        name,
        description,
        restaurantId,
      },
    });

    await menuChanged(req);
    return res.status(201).json({ success: true, message: "Menu category created successfully", category });
  } catch (error) {
    next(error);
  }
}

export async function updateMenuCategory(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;
    const { name, description } = req.body;

    if (isNaN(id) || !restaurantId) {
      return res.status(400).json({ success: false, message: "Invalid ID or restaurant context missing" });
    }

    const category = await prisma.menuCategory.findFirst({ where: { id, restaurantId } });
    if (!category) {
      return res.status(404).json({ success: false, message: "Menu category not found" });
    }

    if (category.sourceId) return fromCentral(res, "Esta categoría viene de la central y se cambia allí.");

    const updatedCategory = await prisma.menuCategory.update({
      where: { id },
      data: { name, description },
    });

    await menuChanged(req);
    return res.status(200).json({ success: true, message: "Menu category updated", category: updatedCategory });
  } catch (error) {
    next(error);
  }
}

// Deleting a dish erases it from every past order (A13), so dishes already ordered stay.
// It would also leave the branches, so their orders count too
async function hasOrderHistory(where: { variantId?: number; menuItemId?: number; categoryId?: number }) {
  const variant = where.variantId
    ? { id: where.variantId }
    : where.menuItemId
    ? { menuItemId: where.menuItemId }
    : { menuItem: { categoryId: where.categoryId } };
  const count = await prisma.orderItem.count({ where: { variant: { OR: [variant, { source: variant }] } } });
  return count > 0;
}

const ORDER_HISTORY_MESSAGE =
  "Ya hay pedidos con este plato, así que no se borra para no dañar el historial. Usa \"Ocultar\" para quitarlo del menú.";

export async function deleteMenuCategory(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;

    if (isNaN(id) || !restaurantId) {
      return res.status(400).json({ success: false, message: "Invalid ID or restaurant context missing" });
    }

    const category = await prisma.menuCategory.findFirst({ where: { id, restaurantId } });
    if (!category) {
      return res.status(404).json({ success: false, message: "Menu category not found" });
    }

    if (category.sourceId) return fromCentral(res, "Esta categoría viene de la central y se cambia allí.");

    if (await hasOrderHistory({ categoryId: id })) {
      return res.status(409).json({ success: false, message: "Esta categoría tiene platos que ya se pidieron y no se puede borrar." });
    }

    const combo = await findComboWith(restaurantId, { categoryId: id });
    if (combo) return inCombo(res, combo);
    await keepOwnDishes(id);
    await prisma.menuCategory.delete({ where: { id } });
    await menuChanged(req);

    return res.status(200).json({ success: true, message: "Menu category and all its items deleted" });
  } catch (error) {
    next(error);
  }
}

// MENU ITEMS

export async function createMenuItem(req: Request, res: Response, next: NextFunction) {
  try {
    const restaurantId = req.restaurantId;
    const { name, description, image, categoryId, productionAreaId } = req.body;

    if (!restaurantId) {
      return res.status(400).json({ success: false, message: "Restaurant context is required" });
    }
    const pictureError = getPictureError(image, "La foto del plato");
    if (pictureError) {
      return res.status(400).json({ success: false, message: pictureError });
    }
    if (!name || !categoryId) {
      return res.status(400).json({ success: false, message: "Name and categoryId are required" });
    }

    // Verify category belongs to restaurant
    const category = await prisma.menuCategory.findFirst({
      where: { id: parseInt(categoryId, 10), restaurantId },
    });
    if (!category) {
      return res.status(404).json({ success: false, message: "Menu category not found" });
    }

    // Verify production area if specified
    if (productionAreaId) {
      const area = await prisma.productionArea.findFirst({
        where: { id: parseInt(productionAreaId, 10), restaurantId },
      });
      if (!area) {
        return res.status(404).json({ success: false, message: "Production area not found" });
      }
    }

    const item = await prisma.menuItem.create({
      data: {
        name,
        description,
        image: image || null,
        imageAt: image ? new Date() : null,
        categoryId: category.id,
        productionAreaId: productionAreaId ? parseInt(productionAreaId, 10) : null,
      },
    });

    await menuChanged(req);
    return res.status(201).json({ success: true, message: "Menu item created successfully", menuItem: item });
  } catch (error) {
    next(error);
  }
}

export async function updateMenuItem(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;
    const { name, description, image, categoryId, productionAreaId, isActive, removable, allowNotes, groups, includes, saleRules, adultsOnly } = req.body;

    if (isNaN(id) || !restaurantId) {
      return res.status(400).json({ success: false, message: "Invalid ID or restaurant context missing" });
    }
    const pictureError = getPictureError(image, "La foto del plato");
    if (pictureError) {
      return res.status(400).json({ success: false, message: pictureError });
    }
    if (isActive !== undefined && typeof isActive !== "boolean") {
      return res.status(400).json({ success: false, message: "isActive debe ser verdadero o falso" });
    }
    const removableList = removable === undefined ? undefined : cleanRemovable(removable);
    if (removableList === null || (allowNotes !== undefined && typeof allowNotes !== "boolean")) {
      return res.status(400).json({ success: false, message: DISH_OPTIONS_MESSAGE });
    }
    const optionGroups = groups === undefined ? undefined : cleanGroups(groups);
    if (typeof optionGroups === "string") {
      return res.status(400).json({ success: false, message: optionGroups });
    }
    for (const { listId, name: group } of optionGroups ?? []) {
      if (listId && !(await findList(restaurantId, listId))) return res.status(400).json({ success: false, message: `La lista de "${group}" ya no existe. Elige otra.` });
    }

    const included = includes === undefined ? undefined : cleanIncludes(includes);
    if (typeof included === "string") {
      return res.status(400).json({ success: false, message: included });
    }
    if (adultsOnly !== undefined && typeof adultsOnly !== "boolean") {
      return res.status(400).json({ success: false, message: "Falta decir si el plato es solo para mayores de 18." });
    }

    // Verify item belongs to restaurant
    const item = await prisma.menuItem.findFirst({
      where: { id, category: { restaurantId } },
    });
    if (!item) {
      return res.status(404).json({ success: false, message: "Menu item not found" });
    }

    if (item.sourceId) {
      const others = [name, description, image, categoryId, removable, allowNotes, groups, includes, saleRules, adultsOnly];
      if (others.some((value) => value !== undefined)) return fromCentral(res);
    }

    const includesError = included && (await getIncludesError(restaurantId, id, included));
    if (includesError) {
      return res.status(400).json({ success: false, message: includesError });
    }
    let rules: string | null | undefined;
    if (saleRules !== undefined) {
      const places = await prisma.restaurant.findMany({ where: { OR: [{ id: restaurantId }, { parentId: restaurantId }] }, select: { id: true } });
      const checked = cleanSaleRules(saleRules, places.map((place) => place.id));
      if ("error" in checked) return res.status(400).json({ success: false, message: checked.error });
      rules = checked.rules;
    }

    if (categoryId) {
      const category = await prisma.menuCategory.findFirst({
        where: { id: parseInt(categoryId, 10), restaurantId },
      });
      if (!category) {
        return res.status(404).json({ success: false, message: "Menu category not found" });
      }
    }

    if (productionAreaId) {
      const area = await prisma.productionArea.findFirst({
        where: { id: parseInt(productionAreaId, 10), restaurantId },
      });
      if (!area) {
        return res.status(404).json({ success: false, message: "Production area not found" });
      }
    }

    // In a branch, hiding is its own decision; showing needs the central to sell it
    if (item.sourceId && isActive) {
      const source = await prisma.menuItem.findUnique({ where: { id: item.sourceId }, select: { isActive: true } });
      if (!source?.isActive) return fromCentral(res, "La central tiene oculto este plato. Se puede mostrar cuando lo vuelva a vender.");
    }

    const updatedItem = await prisma.menuItem.update({
      where: { id },
      data: {
        name,
        description,
        image: image === undefined ? undefined : image || null,
        imageAt: image === undefined ? undefined : new Date(),
        categoryId: categoryId ? parseInt(categoryId, 10) : undefined,
        productionAreaId: productionAreaId !== undefined ? (productionAreaId ? parseInt(productionAreaId, 10) : null) : undefined,
        isActive,
        saleRules: rules,
        adultsOnly,
        hiddenHere: item.sourceId && isActive !== undefined ? !isActive : undefined,
      },
    });

    if (removableList !== undefined || allowNotes !== undefined || optionGroups !== undefined || included !== undefined) {
      const patch = {
        ...(removableList !== undefined ? { removable: removableList } : {}),
        ...(allowNotes !== undefined ? { allowNotes } : {}),
        ...(optionGroups !== undefined ? { groups: optionGroups } : {}),
        ...(included !== undefined ? { includes: included } : {}),
      };
      const variants = await prisma.menuItemVariant.findMany({ where: { menuItemId: id }, select: { id: true, options: true } });
      await prisma.$transaction(
        variants.map((variant) => prisma.menuItemVariant.update({ where: { id: variant.id }, data: { options: mergeDishOptions(variant.options, patch) } }))
      );
    }

    await menuChanged(req);
    return res.status(200).json({ success: true, message: "Menu item updated successfully", menuItem: updatedItem });
  } catch (error) {
    next(error);
  }
}

export async function deleteMenuItem(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;

    if (isNaN(id) || !restaurantId) {
      return res.status(400).json({ success: false, message: "Invalid ID or restaurant context missing" });
    }

    const item = await prisma.menuItem.findFirst({
      where: { id, category: { restaurantId } },
    });
    if (!item) {
      return res.status(404).json({ success: false, message: "Menu item not found" });
    }

    if (item.sourceId) return fromCentral(res, "Este plato viene de la central. Usa \"Ocultar\" para no venderlo aquí.");

    if (await hasOrderHistory({ menuItemId: id })) {
      return res.status(409).json({ success: false, message: ORDER_HISTORY_MESSAGE });
    }

    const combo = await findComboWith(restaurantId, { menuItemId: id });
    if (combo) return inCombo(res, combo);
    await prisma.menuItem.delete({ where: { id } });
    await menuChanged(req);

    return res.status(200).json({ success: true, message: "Menu item deleted successfully" });
  } catch (error) {
    next(error);
  }
}

// ITEM VARIANTS (PRESENTATIONS)

// The options of a portion can come as text or as an object: its groups follow the same rules as the dish form
function getOptionsError(options: unknown) {
  if (!options) return null;
  const groups = readDishOptions(typeof options === "string" ? options : JSON.stringify(options)).groups;
  const checked = cleanGroups(groups);
  return typeof checked === "string" ? checked : null;
}

export async function createVariant(req: Request, res: Response, next: NextFunction) {
  try {
    const restaurantId = req.restaurantId;
    const { name, code, price, stockLimit, options, menuItemId } = req.body;

    if (!restaurantId) {
      return res.status(400).json({ success: false, message: "Restaurant context is required" });
    }
    if (!name || !price || !menuItemId) {
      return res.status(400).json({ success: false, message: "Name, price, and menuItemId are required" });
    }

    const parsedPrice = parseAmount(price);
    if (parsedPrice === null) {
      return res.status(400).json({ success: false, message: "Price must be a valid amount" });
    }

    const promo = readPromo(req.body, parsedPrice);
    if (promo && "error" in promo) {
      return res.status(400).json({ success: false, message: promo.error });
    }

    // Verify menu item belongs to restaurant
    const item = await prisma.menuItem.findFirst({
      where: { id: parseInt(menuItemId, 10), category: { restaurantId } },
    });
    if (!item) {
      return res.status(404).json({ success: false, message: "Menu item not found" });
    }

    if (item.sourceId) return fromCentral(res, "Las presentaciones de este plato las pone la central.");

    if (readStockLimit(stockLimit) === undefined) {
      return res.status(400).json({ success: false, message: "El límite diario debe ser un número entero, de 1 a 9999." });
    }
    const optionsError = getOptionsError(options);
    if (optionsError) {
      return res.status(400).json({ success: false, message: optionsError });
    }

    // A new portion keeps what the other portions of the dish allow to remove
    const sibling = options ? null : await prisma.menuItemVariant.findFirst({ where: { menuItemId: item.id }, select: { options: true } });

    const variant = await prisma.menuItemVariant.create({
      data: {
        name,
        code,
        price: parsedPrice,
        promoPrice: promo ? promo.promoPrice : null,
        plusPromoPrice: promo ? promo.plusPromoPrice : null,
        promoEndsAt: promo ? promo.promoEndsAt : null,
        stockLimit: readStockLimit(stockLimit),
        options: options ? (typeof options === "string" ? options : JSON.stringify(options)) : sibling?.options ?? null,
        menuItemId: item.id,
      },
    });

    await menuChanged(req);
    return res.status(201).json({ success: true, message: "Variant created successfully", variant });
  } catch (error) {
    next(error);
  }
}

export async function updateVariant(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;
    const { name, code, price, stockLimit, options } = req.body;

    if (price !== undefined && price !== null && price !== "" && parseAmount(price) === null) {
      return res.status(400).json({ success: false, message: "Price must be a valid amount" });
    }

    if (isNaN(id) || !restaurantId) {
      return res.status(400).json({ success: false, message: "Invalid ID or restaurant context missing" });
    }

    const variant = await prisma.menuItemVariant.findFirst({
      where: { id, menuItem: { category: { restaurantId } } },
    });
    if (!variant) {
      return res.status(404).json({ success: false, message: "Variant not found" });
    }

    if (readStockLimit(stockLimit) === undefined) {
      return res.status(400).json({ success: false, message: "El límite diario debe ser un número entero, de 1 a 9999." });
    }
    const optionsError = getOptionsError(options);
    if (optionsError) {
      return res.status(400).json({ success: false, message: optionsError });
    }

    const newPrice = price ? Number(price) : variant.price;
    const promo = readPromo(req.body, newPrice);
    if (promo && "error" in promo) {
      return res.status(400).json({ success: false, message: promo.error });
    }

    // What is different from the central stops following it
    let own: { ownPrice?: boolean; ownPromo?: boolean } = {};
    if (variant.sourceId) {
      if ((name !== undefined && name !== variant.name) || (code !== undefined && code !== variant.code) || options !== undefined) return fromCentral(res);
      const live = isPromoActive(variant) ? variant : { promoPrice: null, plusPromoPrice: null, promoEndsAt: null };
      const samePromo = !promo || (promo.promoPrice === live.promoPrice && promo.plusPromoPrice === live.plusPromoPrice && promo.promoEndsAt?.getTime() === live.promoEndsAt?.getTime());
      own = { ownPrice: roundMoney(newPrice) !== roundMoney(variant.price) || undefined, ownPromo: !samePromo || undefined };
    }

    const updatedVariant = await prisma.menuItemVariant.update({
      where: { id },
      data: {
        name,
        code,
        price: price ? parseFloat(price) : undefined,
        promoPrice: promo ? promo.promoPrice : undefined,
        plusPromoPrice: promo ? promo.plusPromoPrice : undefined,
        promoEndsAt: promo ? promo.promoEndsAt : undefined,
        ...own,
        stockLimit: stockLimit !== undefined ? readStockLimit(stockLimit) : undefined,
        options: options !== undefined ? (options ? (typeof options === "string" ? options : JSON.stringify(options)) : null) : undefined,
      },
    });

    await menuChanged(req);
    return res.status(200).json({ success: true, message: "Variant updated successfully", variant: updatedVariant });
  } catch (error) {
    next(error);
  }
}

// A branch leaves its own price and promotion and follows the central again
export async function restoreVariant(req: Request, res: Response, next: NextFunction) {
  try {
    const { restaurantId } = req;
    const variant = await prisma.menuItemVariant.findFirst({
      where: { id: Number(req.params.id), sourceId: { not: null }, menuItem: { category: { restaurantId } } },
      select: { id: true, menuItem: { select: { category: { select: { restaurant: { select: { parentId: true } } } } } } },
    });
    const centralId = variant?.menuItem.category.restaurant.parentId;
    if (!restaurantId || !variant || !centralId) {
      return res.status(404).json({ success: false, message: "Este plato no viene de la central." });
    }
    await prisma.menuItemVariant.update({ where: { id: variant.id }, data: { ownPrice: false, ownPromo: false } });
    await syncBranches(centralId, restaurantId);
    return res.status(200).json({ success: true });
  } catch (error) {
    next(error);
  }
}

export async function deleteVariant(req: Request, res: Response, next: NextFunction) {
  try {
    const id = parseInt(req.params.id, 10);
    const restaurantId = req.restaurantId;

    if (isNaN(id) || !restaurantId) {
      return res.status(400).json({ success: false, message: "Invalid ID or restaurant context missing" });
    }

    const variant = await prisma.menuItemVariant.findFirst({
      where: { id, menuItem: { category: { restaurantId } } },
    });
    if (!variant) {
      return res.status(404).json({ success: false, message: "Variant not found" });
    }

    if (variant.sourceId) return fromCentral(res, "Esta presentación viene de la central.");

    if (await hasOrderHistory({ variantId: id })) {
      return res.status(409).json({ success: false, message: ORDER_HISTORY_MESSAGE });
    }

    const combo = await findComboWith(restaurantId, { variantId: id });
    if (combo) return inCombo(res, combo);
    await prisma.menuItemVariant.delete({ where: { id } });
    await menuChanged(req);

    return res.status(200).json({ success: true, message: "Variant deleted successfully" });
  } catch (error) {
    next(error);
  }
}

// RECIPE INGREDIENTS

export async function getRecipe(req: Request, res: Response, next: NextFunction) {
  try {
    const variantId = parseInt(req.params.variantId, 10);
    const restaurantId = req.restaurantId;

    if (isNaN(variantId) || !restaurantId) {
      return res.status(400).json({ success: false, message: "Invalid variantId or restaurant context missing" });
    }

    // Verify variant belongs to restaurant
    const variant = await prisma.menuItemVariant.findFirst({
      where: { id: variantId, menuItem: { category: { restaurantId } } },
    });
    if (!variant) {
      return res.status(404).json({ success: false, message: "Variant not found in this restaurant" });
    }

    const recipe = await prisma.recipeIngredient.findMany({
      where: { variantId },
      include: {
        supply: {
          include: { unit: true },
        },
      },
    });

    return res.status(200).json({ success: true, recipe });
  } catch (error) {
    next(error);
  }
}

export async function setRecipe(req: Request, res: Response, next: NextFunction) {
  try {
    const variantId = parseInt(req.params.variantId, 10);
    const restaurantId = req.restaurantId;
    const { ingredients } = req.body; // Array of { supplyId: number, quantity: number }

    if (isNaN(variantId) || !restaurantId) {
      return res.status(400).json({ success: false, message: "Invalid variantId or restaurant context missing" });
    }
    if (!Array.isArray(ingredients)) {
      return res.status(400).json({ success: false, message: "Ingredients array is required" });
    }

    // Verify variant belongs to restaurant
    const variant = await prisma.menuItemVariant.findFirst({
      where: { id: variantId, menuItem: { category: { restaurantId } } },
    });
    if (!variant) {
      return res.status(404).json({ success: false, message: "Variant not found in this restaurant" });
    }

    // Run in a transaction
    await prisma.$transaction(async (tx) => {
      // 1. Delete existing recipe ingredients
      await tx.recipeIngredient.deleteMany({ where: { variantId } });

      // 2. Validate and insert new recipe ingredients
      for (const ing of ingredients) {
        const supplyId = parseInt(ing.supplyId, 10);
        const quantity = parseFloat(ing.quantity);

        // Verify supply exists and belongs to restaurant
        const supply = await tx.supply.findFirst({
          where: { id: supplyId, restaurantId },
        });

        if (!supply) {
          throw new Error(`Supply ID ${supplyId} not found or does not belong to this restaurant`);
        }

        await tx.recipeIngredient.create({
          data: {
            variantId,
            supplyId,
            quantity,
          },
        });
      }
    });

    return res.status(200).json({ success: true, message: "Recipe updated successfully" });
  } catch (error: any) {
    return res.status(400).json({ success: false, message: error.message || "Failed to set recipe" });
  }
}
