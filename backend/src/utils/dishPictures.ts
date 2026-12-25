import { Request, Response, NextFunction } from "express";
import { prisma } from "../config/database";

// The photo of a dish weighs more than the rest of the menu: it is asked for on its own, and the phone keeps it.
// Its address changes with the photo. A link written by the owner is sent as it is
export async function dishPictures(ids: number[]) {
  const where = { id: { in: ids } };
  const [kept, links] = await Promise.all([
    prisma.menuItem.findMany({ where: { ...where, image: { startsWith: "data:" } }, select: { id: true, imageAt: true } }),
    prisma.menuItem.findMany({ where: { ...where, NOT: { image: { startsWith: "data:" } } }, select: { id: true, image: true } }),
  ]);
  return new Map<number, string | null>([
    ...kept.map(({ id, imageAt }) => [id, `/menu/items/${id}/picture?v=${imageAt?.getTime() ?? 0}`] as const),
    ...links.map(({ id, image }) => [id, image || null] as const),
  ]);
}

export function sendPicture(res: Response, image: string | null | undefined) {
  if (!image) return res.status(404).end();
  res.setHeader("Cache-Control", "public, max-age=2592000, immutable");
  const [, type, data] = /^data:(image\/(?:png|jpe?g|webp|gif));base64,(.+)$/.exec(image) ?? [];
  if (!type) return res.redirect(302, image);
  return res.type(type).send(Buffer.from(data, "base64"));
}

export async function getDishPicture(req: Request, res: Response, next: NextFunction) {
  try {
    sendPicture(res, (await prisma.menuItem.findUnique({ where: { id: Number(req.params.id) }, select: { image: true } }))?.image);
  } catch (error) {
    next(error);
  }
}
