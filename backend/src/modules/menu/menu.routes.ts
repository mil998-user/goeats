import { Router } from "express";
import {
  getMenuCategories,
  createMenuCategory,
  updateMenuCategory,
  deleteMenuCategory,
  createMenuItem,
  updateMenuItem,
  deleteMenuItem,
  createVariant,
  updateVariant,
  deleteVariant,
  restoreVariant,
} from "./menu.controller";
import { copyRecipes, getChoiceRecipe, getRecipe, getRecipes, setChoiceRecipe, setRecipe } from "./recipes.controller";
import { addChoice, createList, deleteChoice, deleteList, getChoicePicture, getLists, setSoldOut, updateChoice, updateList } from "./choiceLists.controller";
import { getDishPicture } from "../../utils/dishPictures";
import { authMiddleware } from "../../middlewares/auth";
import { announce } from "../../config/live";
import { tenantMiddleware } from "../../middlewares/tenant";
import { authorize } from "../../middlewares/rbac";
import { Role } from "@prisma/client";

const router = Router();

// The picture of a dish or a variety: <img> cannot send the session
router.get("/choices/:id(\\d+)/picture", getChoicePicture);
router.get("/items/:id(\\d+)/picture", getDishPicture);

// Apply auth and tenant middlewares to all routes
router.use(authMiddleware);
router.use(tenantMiddleware);
router.use(announce("menu"));

// Categories routes
router.get("/categories", authorize([Role.RESTAURANT_OWNER, Role.CAJERO, Role.MOZO]), getMenuCategories);
router.post("/categories", authorize([Role.RESTAURANT_OWNER, Role.CAJERO]), createMenuCategory);
router.put("/categories/:id", authorize([Role.RESTAURANT_OWNER, Role.CAJERO]), updateMenuCategory);
router.delete("/categories/:id", authorize([Role.RESTAURANT_OWNER]), deleteMenuCategory);

// Menu Items routes
router.post("/items", authorize([Role.RESTAURANT_OWNER, Role.CAJERO]), createMenuItem);
router.put("/items/:id", authorize([Role.RESTAURANT_OWNER, Role.CAJERO]), updateMenuItem);
router.delete("/items/:id", authorize([Role.RESTAURANT_OWNER]), deleteMenuItem);

// Variants routes
router.post("/variants", authorize([Role.RESTAURANT_OWNER, Role.CAJERO]), createVariant);
router.put("/variants/:id", authorize([Role.RESTAURANT_OWNER, Role.CAJERO]), updateVariant);
router.post("/variants/:id(\\d+)/restore", authorize([Role.RESTAURANT_OWNER, Role.CAJERO]), restoreVariant);
router.delete("/variants/:id", authorize([Role.RESTAURANT_OWNER]), deleteVariant);

// Lists of choices: varieties, drinks
const MENU_STAFF = authorize([Role.RESTAURANT_OWNER, Role.CAJERO]);
router.get("/lists", MENU_STAFF, getLists);
router.post("/lists", MENU_STAFF, createList);
router.put("/lists/:id(\\d+)", MENU_STAFF, updateList);
router.delete("/lists/:id(\\d+)", authorize([Role.RESTAURANT_OWNER]), deleteList);
router.post("/lists/:id(\\d+)/choices", MENU_STAFF, addChoice);
router.put("/choices/:id(\\d+)", MENU_STAFF, updateChoice);
router.delete("/choices/:id(\\d+)", MENU_STAFF, deleteChoice);
router.put("/choices/:id(\\d+)/sold-out", MENU_STAFF, setSoldOut);

// Recipe routes: what each dish and each variety takes from the inventory of this place
router.get("/recipes", MENU_STAFF, getRecipes);
router.post("/recipes/copy", authorize([Role.RESTAURANT_OWNER]), copyRecipes);
router.get("/choices/:id(\\d+)/recipe", MENU_STAFF, getChoiceRecipe);
router.put("/choices/:id(\\d+)/recipe", authorize([Role.RESTAURANT_OWNER]), setChoiceRecipe);
router.get("/variants/:variantId/recipe", authorize([Role.RESTAURANT_OWNER, Role.CAJERO]), getRecipe);
router.post("/variants/:variantId/recipe", authorize([Role.RESTAURANT_OWNER]), setRecipe);

export default router;
