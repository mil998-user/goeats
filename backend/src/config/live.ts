import { NextFunction, Request, Response } from "express";
import { Server } from "socket.io";
import { prisma } from "./database";
import { dropPublicList } from "./publicList";
import { ADMIN_ROOM } from "../modules/delivery/dispatch";

// Live updates: the server says WHAT changed and each screen asks again only for that.
// The message carries topics, never data: whoever hears it still needs permission to read.
export type LiveTopic =
  | "menu" | "restaurant" | "orders" | "tables" | "staff" | "registers" | "inventory" | "customers" | "billing" // of a restaurant
  | "restaurants-list" // public list of restaurants
  | "categories" | "plans" | "rates" | "promotions" // the same for everyone
  | "accounts"; // administrator

const EVERYONE: LiveTopic[] = ["categories", "plans", "rates", "promotions"];
const PUBLIC: LiveTopic[] = ["menu", "restaurant"];

export const staffRoom = (restaurantId: number) => `restaurant-${restaurantId}`;
// Whoever has the page of the restaurant open, with or without an account
export const publicRoom = (restaurantId: number) => `public-${restaurantId}`;
// Phones that ordered at a table without an account. They only learn that some order changed, and ask for theirs
export const tableGuestsRoom = (restaurantId: number) => `table-guests-${restaurantId}`;
export const PUBLIC_LIST_ROOM = "restaurants-list";

const send = (io: Server, rooms: string[], topics: LiveTopic[]) => {
  if (topics.length > 0) io.to(rooms).emit("live", { topics });
};

export function publishRestaurant(io: Server | null | undefined, restaurantId: number, ...topics: LiveTopic[]) {
  const inList = topics.some((topic) => PUBLIC.includes(topic));
  if (inList) dropPublicList();
  if (!io) return;
  send(io, [staffRoom(restaurantId)], topics);
  send(io, [publicRoom(restaurantId)], topics.filter((topic) => PUBLIC.includes(topic)));
  if (topics.includes("orders")) send(io, [tableGuestsRoom(restaurantId)], ["orders"]);
  // The list shows the name, the picture, the hours and whether there are dishes on promotion
  if (inList) send(io, [PUBLIC_LIST_ROOM, ADMIN_ROOM], ["restaurants-list"]);
}

export function publishAdmin(io: Server | null | undefined, ...topics: LiveTopic[]) {
  if (io) send(io, [ADMIN_ROOM], topics);
}

export function publishEveryone(io: Server | null | undefined, ...topics: LiveTopic[]) {
  if (topics.includes("categories") || topics.includes("promotions")) dropPublicList();
  if (io && topics.length > 0) io.emit("live", { topics });
}

// A sold or returned dish with a daily limit changes what is left on every menu
export async function publishDishesLeft(io: Server | null | undefined, restaurantId: number) {
  if (!io) return;
  try {
    const limited = await prisma.menuItemVariant.count({
      where: { stockLimit: { not: null }, menuItem: { category: { restaurantId } } },
    });
    if (limited > 0) publishRestaurant(io, restaurantId, "menu");
  } catch (error) {
    console.error("[Live] Could not announce the dishes left:", error);
  }
}

const isChange = (req: Request) => req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS";

// Runs when the change was saved and answered: a rejected or failed request announces nothing
const afterChange = (tell: (io: Server, req: Request) => void) => (req: Request, res: Response, next: NextFunction) => {
  if (isChange(req)) {
    res.on("finish", () => {
      const io = req.app.get("io") as Server | undefined;
      if (io && res.statusCode >= 200 && res.statusCode < 300) tell(io, req);
    });
  }
  next();
};

// For the routes of a restaurant. Its id is known after tenantMiddleware
export const announce = (...topics: LiveTopic[]) =>
  afterChange((io, req) => {
    if (req.restaurantId) publishRestaurant(io, req.restaurantId, ...topics);
  });

export const announceDishesLeft = afterChange((io, req) => {
  if (req.restaurantId) void publishDishesLeft(io, req.restaurantId);
});

// For the routes of GoEats itself
export const announceAdmin = (...topics: LiveTopic[]) =>
  afterChange((io) => {
    const [all, admin] = [topics.filter((t) => EVERYONE.includes(t)), topics.filter((t) => !EVERYONE.includes(t))];
    publishEveryone(io, ...all);
    publishAdmin(io, ...admin);
  });
