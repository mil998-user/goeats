import { Prisma, RestaurantStatus, Role } from "@prisma/client";
import { NextFunction, Request, Response, Router } from "express";
import { prisma } from "../../config/database";
import { announceAdmin, publishRestaurant } from "../../config/live";
import { disconnectRestaurant } from "../../config/realtime";
import { authMiddleware } from "../../middlewares/auth";
import { ownerOnly } from "../../middlewares/rbac";
import { limitRequests } from "../../utils/rateLimit";
import { isValidPhone } from "../../utils/validation";
import { createPendingRestaurant } from "../auth/restaurantSignup";
import { openWithFirstPromo } from "../promotions/promotions.service";
import { hasOrdersNow, syncPlanBranches } from "../restaurant-plan/restaurantPlan.service";
import { syncBranches } from "./menuMirror";

const router = Router();
router.use(authMiddleware, ownerOnly);

const MAX_BRANCHES = 50;
const run = (handler: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => handler(req, res).catch(next);
const limitCreation = limitRequests(20, 60 * 60 * 1000, "Creaste muchas sucursales seguidas. Intenta más tarde.", (req) => `${req.user?.userId ?? req.ip}`);
const fail = (res: Response, status: number, message: string) => res.status(status).json({ success: false, message });

const fields = {
  id: true, name: true, slug: true, address: true, phone: true, status: true, isActive: true, reviewNote: true, needsFirstPromo: true, parentId: true, ownListing: true, closedByOwner: true,
  mapLatitude: true, mapLongitude: true, reference: true, users: { where: { role: Role.ENCARGADO, isActive: true }, orderBy: { name: "asc" }, select: { name: true } },
} satisfies Prisma.RestaurantSelect;
const show = ({ parentId, users, needsFirstPromo, ...place }: Prisma.RestaurantGetPayload<{ select: typeof fields }>) => ({
  ...place, isCentral: !parentId, managers: users.map((user) => user.name), withoutPromo: needsFirstPromo,
});

const clean = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
function readBranch(body: Record<string, unknown>) {
  const name = clean(body.name, 100);
  const address = clean(body.address, 191);
  const phone = clean(body.phone, 20);
  if (name.length < 3) return { error: "Escribe el nombre de la sucursal." };
  if (address.length < 3) return { error: "Escribe la dirección de la sucursal." };
  if (!isValidPhone(phone)) return { error: "Escribe un teléfono válido para la sucursal." };
  const [lat, lng] = [body.mapLatitude, body.mapLongitude];
  if (typeof lat !== "number" || typeof lng !== "number" || !(Math.abs(lat) <= 90) || !(Math.abs(lng) <= 180)) {
    return { error: "Marca en el mapa dónde está la sucursal." };
  }
  return { data: { name, address, phone, reference: clean(body.reference, 300) || null, mapLatitude: lat, mapLongitude: lng } };
}

// "Casa Norte" -> "casa-norte", and "casa-norte-2" when another place has it
async function freeSlug(name: string) {
  const base = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "sucursal";
  const taken = new Set((await prisma.restaurant.findMany({ where: { slug: { startsWith: base } }, select: { slug: true } })).map((place) => place.slug));
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;
  return slug;
}

router.get("/", run(async (req, res) => {
  const centralId = req.user!.restaurantId as number;
  const places = await prisma.restaurant.findMany({ where: { OR: [{ id: centralId }, { parentId: centralId }] }, orderBy: { id: "asc" }, select: fields });
  const branches = places.map(show).sort((a, b) => Number(b.isCentral) - Number(a.isCentral));
  return res.json({ success: true, branches });
}));

router.post("/", limitCreation, announceAdmin("accounts"), run(async (req, res) => {
  const read = readBranch(req.body ?? {});
  if (read.error !== undefined) return fail(res, 400, read.error);
  const centralId = req.user!.restaurantId as number;
  const central = await prisma.restaurant.findUniqueOrThrow({
    where: { id: centralId },
    select: {
      parentId: true, taxRate: true, samePriceAsLocal: true, kitchenMode: true, readyReminderMin: true, payBeforeEating: true, qrOrderingEnabled: true, waiterCallEnabled: true, waiterCallWaitMin: true,
      reservationsEnabled: true, autoAcceptCash: true, bankAccountsJson: true, faqsJson: true, deliveryCommissionPercentage: true,
      categories: { select: { id: true } }, subcategories: { select: { id: true } }, productionAreas: { select: { name: true } }, _count: { select: { branches: true } },
    },
  });
  if (central.parentId) return fail(res, 409, "Una sucursal no puede tener sucursales.");
  if (central._count.branches >= MAX_BRANCHES) return fail(res, 409, `Puedes tener hasta ${MAX_BRANCHES} sucursales. Escríbenos si necesitas más.`);

  // It starts working like its central. From here on, these settings are its own
  const { parentId: _p, _count, categories, subcategories, productionAreas, ...settings } = central;
  const slug = await freeSlug(read.data.name);
  const { id } = await prisma.$transaction((tx) =>
    createPendingRestaurant(tx, {
      ...read.data, slug,
      branch: { parentId: centralId, settings: { ...settings, categories: { connect: categories }, subcategories: { connect: subcategories } }, areas: productionAreas.map((area) => area.name) },
    })
  );
  await syncBranches(centralId, id);
  await openWithFirstPromo(id);
  publishRestaurant(req.app.get("io"), centralId, "restaurant");
  const branch = await prisma.restaurant.findUniqueOrThrow({ where: { id }, select: fields });
  return res.status(201).json({ success: true, branch: show(branch) });
}));

// Rejected: the owner corrects what was wrong and asks again
router.post("/:id(\\d+)/resubmit", limitCreation, announceAdmin("accounts"), run(async (req, res) => {
  const where = { id: Number(req.params.id), parentId: req.user!.restaurantId as number };
  const branch = await prisma.restaurant.findFirst({ where, select: { status: true } });
  if (!branch) return fail(res, 404, "No encontramos esa sucursal.");
  const read = readBranch(req.body ?? {});
  if (read.error !== undefined) return fail(res, 400, read.error);
  const { count } = await prisma.restaurant.updateMany({ where: { ...where, status: RestaurantStatus.REJECTED }, data: { ...read.data, status: RestaurantStatus.PENDING, isActive: true, reviewNote: null } });
  if (count === 0) return fail(res, 409, "Esta sucursal no está rechazada.");
  publishRestaurant(req.app.get("io"), where.parentId, "restaurant");
  return res.json({ success: true, branch: show(await prisma.restaurant.findUniqueOrThrow({ where: { id: where.id }, select: fields })) });
}));

// The menu of any place of the brand names the others
async function publishFamily(req: Request, centralId: number) {
  const family = await prisma.restaurant.findMany({ where: { OR: [{ id: centralId }, { parentId: centralId }] }, select: { id: true } });
  for (const { id } of family) publishRestaurant(req.app.get("io"), id, "restaurant");
}

// A closed branch is not charged. Its menu, sales and people stay, and the owner opens it again when they want
router.post("/:id(\\d+)/:action(close|open)", limitCreation, announceAdmin("accounts"), run(async (req, res) => {
  const where = { id: Number(req.params.id), parentId: req.user!.restaurantId as number };
  const closing = req.params.action === "close";
  const branch = await prisma.restaurant.findFirst({ where, select: { isActive: true, closedByOwner: true } });
  if (!branch) return fail(res, 404, "No encontramos esa sucursal.");
  if (closing) {
    if (await hasOrdersNow(where.id)) return fail(res, 409, "Esta sucursal tiene pedidos sin terminar. Termínalos antes de cerrarla.");
    if (await prisma.cashSession.count({ where: { status: "OPEN", cashRegister: { restaurantId: where.id } } })) return fail(res, 409, "Esta sucursal tiene una caja abierta. Ciérrala antes.");
  }
  const { count } = await prisma.restaurant.updateMany({
    where: { ...where, status: { in: [RestaurantStatus.APPROVED, RestaurantStatus.ACTIVE] }, isActive: closing, ...(closing ? {} : { closedByOwner: true }) },
    data: { isActive: !closing, closedByOwner: closing },
  });
  if (count === 0) return fail(res, 409, closing ? "Esta sucursal no está abierta." : branch.isActive ? "Esta sucursal ya está abierta." : "Esta sucursal la cerró GoEats. Escríbenos por Soporte.");
  await syncPlanBranches(req.app.get("io"), where.parentId);
  await publishFamily(req, where.parentId);
  if (closing) disconnectRestaurant(req.app.get("io"), where.id);
  return res.json({ success: true, branch: show(await prisma.restaurant.findUniqueOrThrow({ where: { id: where.id }, select: fields })) });
}));

// How customers find it: together with the brand, or as a place of its own
router.patch("/:id(\\d+)/listing", run(async (req, res) => {
  const ownListing = req.body?.ownListing;
  if (typeof ownListing !== "boolean") return fail(res, 400, "Elige cómo la ven los clientes.");
  const where = { id: Number(req.params.id), parentId: req.user!.restaurantId as number };
  const { count } = await prisma.restaurant.updateMany({ where, data: { ownListing } });
  if (count === 0) return fail(res, 404, "No encontramos esa sucursal.");
  await publishFamily(req, where.parentId);
  return res.json({ success: true, branch: show(await prisma.restaurant.findUniqueOrThrow({ where: { id: where.id }, select: fields })) });
}));

export default router;
