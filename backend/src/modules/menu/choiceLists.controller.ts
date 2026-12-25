import type { NextFunction, Request, Response } from "express";
import type { Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { publishRestaurant } from "../../config/live";
import { choiceFields, findDishWithList, picturePath, usableLists, withPicture } from "../../utils/choiceLists";
import { sendPicture } from "../../utils/dishPictures";
import { findComboWith } from "../../utils/combos";
import { getPictureError, roundMoney } from "../../utils/validation";

const MAX_LISTS = 20;
const MAX_LIST_CHOICES = 60;
const MAX_NAME = 40;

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
const text = (value: unknown) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "");
const sameName = (a: string, b: string) => a.localeCompare(b, "es", { sensitivity: "base" }) === 0;

// The branches sell from these lists too: their screens ask for the menu again
async function tellBranches(req: Request, restaurantId: number) {
  const branches = await prisma.restaurant.findMany({ where: { parentId: restaurantId }, select: { id: true } });
  for (const { id } of branches) publishRestaurant(req.app.get("io"), id, "menu");
}

export const getLists = handle(async (_req, res, restaurantId) => {
  const lists = await prisma.choiceList.findMany({
    where: usableLists(restaurantId),
    orderBy: { id: "asc" },
    select: { id: true, name: true, restaurantId: true, choices: { orderBy: { id: "asc" }, select: choiceFields(restaurantId) } },
  });
  const pictures = await withPicture(prisma, lists.map(({ id }) => id));
  const place = await prisma.restaurant.findUnique({ where: { id: restaurantId }, select: { menuExtras: true, parent: { select: { menuExtras: true } } } });
  res.json({
    success: true,
    // The branches sell the menu of the central: its choice is theirs
    extras: (place?.parent ?? place)?.menuExtras === true,
    lists: lists.map(({ restaurantId: owner, choices, ...list }) => ({
      ...list,
      fromCentral: owner !== restaurantId,
      choices: choices.map(({ updatedAt, soldOut, ...choice }) => ({ ...choice, soldOut: soldOut.length > 0, picture: pictures.has(choice.id) ? picturePath({ id: choice.id, updatedAt }) : null })),
    })),
  });
});

async function readListName(req: Request, restaurantId: number, id?: number) {
  const name = text(req.body?.name);
  if (!name || name.length > MAX_NAME) return { error: `Escribe el nombre de la lista (hasta ${MAX_NAME} letras).` };
  const others = await prisma.choiceList.findMany({ where: { restaurantId, id: { not: id } }, select: { name: true } });
  if (others.some((other) => sameName(other.name, name))) return { error: `Ya tienes una lista "${name}".` };
  if (!id && others.length >= MAX_LISTS) return { error: `Puedes tener hasta ${MAX_LISTS} listas.` };
  return { name };
}

export const createList = handle(async (req, res, restaurantId) => {
  const { name, error } = await readListName(req, restaurantId);
  if (!name) return fail(res, 400, error as string);
  res.status(201).json({ success: true, list: await prisma.choiceList.create({ data: { name, restaurantId }, select: { id: true, name: true } }) });
});

const IN_COMBO = (combo: string) => `Es parte de "${combo}". Quítalo primero de ese combo.`;
const NOT_YOURS = "Esta lista no existe o se cambia en la central.";
const findOwn = (id: string, restaurantId: number) => prisma.choiceList.findFirst({ where: { id: Number(id), restaurantId }, select: { id: true } });

export const updateList = handle(async (req, res, restaurantId) => {
  const list = await findOwn(req.params.id, restaurantId);
  if (!list) return fail(res, 404, NOT_YOURS);
  const { name, error } = await readListName(req, restaurantId, list.id);
  if (!name) return fail(res, 400, error as string);
  await prisma.choiceList.update({ where: { id: list.id }, data: { name } });
  res.json({ success: true });
});

export const deleteList = handle(async (req, res, restaurantId) => {
  const list = await findOwn(req.params.id, restaurantId);
  if (!list) return fail(res, 404, NOT_YOURS);
  const dish = await findDishWithList(restaurantId, list.id);
  if (dish) return fail(res, 409, `"${dish}" usa esta lista. Quítala primero de ese plato.`);
  const combo = await findComboWith(restaurantId, { listId: list.id });
  if (combo) return fail(res, 409, IN_COMBO(combo));
  await prisma.choiceList.delete({ where: { id: list.id } });
  res.json({ success: true });
});

// What was written of a choice. A field that does not come stays as it is
function readChoice(body: any, isNew: boolean): { data: Prisma.ListChoiceUncheckedUpdateInput } | { error: string } {
  const data: Prisma.ListChoiceUncheckedUpdateInput = {};
  if (isNew || body?.name !== undefined) {
    data.name = text(body?.name);
    if (!data.name || data.name.length > MAX_NAME) return { error: `Escribe el nombre (hasta ${MAX_NAME} letras).` };
  }
  for (const [field, label, max] of [["description", "La descripción", 200], ["kind", "El tipo", 30]] as const) {
    if (body?.[field] === undefined) continue;
    const value = text(body[field]);
    if (value.length > max) return { error: `${label} puede tener hasta ${max} letras.` };
    data[field] = value || null;
  }
  if (body?.price !== undefined) {
    const price = Number(body.price);
    if (!Number.isFinite(price) || price < 0 || price > 100) return { error: "El precio extra debe ser de $0 a $100." };
    data.price = roundMoney(price);
  }
  if (body?.isSpicy !== undefined) data.isSpicy = body.isSpicy === true;
  if (body?.adultsOnly !== undefined) data.adultsOnly = body.adultsOnly === true;
  if (body?.image !== undefined) {
    const error = getPictureError(body.image, "La foto");
    if (error) return { error };
    data.image = body.image || null;
  }
  return { data };
}

const REPEATED = (name: string) => `"${name}" ya está en la lista.`;
const namesOf = (listId: number, except?: number) => prisma.listChoice.findMany({ where: { listId, id: { not: except } }, select: { name: true } });

export const addChoice = handle(async (req, res, restaurantId) => {
  const list = await findOwn(req.params.id, restaurantId);
  if (!list) return fail(res, 404, NOT_YOURS);
  const read = readChoice(req.body, true);
  if ("error" in read) return fail(res, 400, read.error);
  const name = read.data.name as string;
  const others = await namesOf(list.id);
  if (others.some((other) => sameName(other.name, name))) return fail(res, 400, REPEATED(name));
  if (others.length >= MAX_LIST_CHOICES) return fail(res, 400, `Una lista puede tener hasta ${MAX_LIST_CHOICES} opciones.`);
  const { id } = await prisma.listChoice.create({ data: { ...read.data, name, listId: list.id } as Prisma.ListChoiceUncheckedCreateInput, select: { id: true } });
  await tellBranches(req, restaurantId);
  res.status(201).json({ success: true, id });
});

const findChoice = (id: string, list: Prisma.ChoiceListWhereInput) => prisma.listChoice.findFirst({ where: { id: Number(id), list }, select: { id: true, listId: true } });

export const updateChoice = handle(async (req, res, restaurantId) => {
  const choice = await findChoice(req.params.id, { restaurantId });
  if (!choice) return fail(res, 404, NOT_YOURS);
  const read = readChoice(req.body, false);
  if ("error" in read) return fail(res, 400, read.error);
  const { name } = read.data;
  if (typeof name === "string" && (await namesOf(choice.listId, choice.id)).some((other) => sameName(other.name, name))) return fail(res, 400, REPEATED(name));
  await prisma.listChoice.update({ where: { id: choice.id }, data: read.data });
  await tellBranches(req, restaurantId);
  res.json({ success: true });
});

// Past orders keep the name and the price they had
export const deleteChoice = handle(async (req, res, restaurantId) => {
  const choice = await findChoice(req.params.id, { restaurantId });
  if (!choice) return fail(res, 404, NOT_YOURS);
  const combo = await findComboWith(restaurantId, { choiceId: choice.id });
  if (combo) return fail(res, 409, IN_COMBO(combo));
  await prisma.listChoice.delete({ where: { id: choice.id } });
  await tellBranches(req, restaurantId);
  res.json({ success: true });
});

// Only in this place, also with a list of the central
export const setSoldOut = handle(async (req, res, restaurantId) => {
  if (typeof req.body?.soldOut !== "boolean") return fail(res, 400, "Falta decir si está agotado.");
  const choice = await findChoice(req.params.id, usableLists(restaurantId));
  if (!choice) return fail(res, 404, "Esta opción ya no existe.");
  const key = { choiceId: choice.id, restaurantId };
  if (req.body.soldOut) await prisma.choiceSoldOut.upsert({ where: { choiceId_restaurantId: key }, create: key, update: {} });
  else await prisma.choiceSoldOut.deleteMany({ where: key });
  res.json({ success: true });
});

// Public, like the menu. Its address changes with the picture, so it can be kept for long
export async function getChoicePicture(req: Request, res: Response, next: NextFunction) {
  try {
    sendPicture(res, (await prisma.listChoice.findUnique({ where: { id: Number(req.params.id) }, select: { image: true } }))?.image);
  } catch (error) {
    next(error);
  }
}
