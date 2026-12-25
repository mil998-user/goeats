import { Role } from "@prisma/client";
import { canShop } from "../utils/shoppers";
import { Server, Socket } from "socket.io";
import { prisma } from "./database";
import { workingRestaurant } from "../utils/branches";
import { getSessionUser, TokenPayload } from "../middlewares/auth";
import { ADMIN_ROOM } from "../modules/delivery/dispatch";
import { deviceRoom, DRIVERS_ROOM, userRoom } from "./realtime";
import { env } from "./env";
import { PUBLIC_LIST_ROOM, publicRoom, tableGuestsRoom } from "./live";
import { AttemptLimiter } from "../utils/rateLimit";
import { isTableOrderToken } from "../utils/tableOrderToken";

const guestLimiter = new AttemptLimiter(env.GUEST_SOCKETS_PER_MINUTE, 60 * 1000);

// Same rule as req.ip: the proxy header counts only when the server is behind the proxies of TRUST_PROXY
function addressOf(socket: Socket) {
  const hops = Number(process.env.TRUST_PROXY) || 0;
  const forwarded = String(socket.handshake.headers["x-forwarded-for"] || "").split(",").map((part) => part.trim()).filter(Boolean);
  return (hops > 0 && forwarded[Math.max(0, forwarded.length - hops)]) || socket.handshake.address;
}

// What anyone may follow, with or without an account: the public page of a restaurant, the list,
// and the orders of the table where that phone ordered. Each answer says if it was accepted.
function allowPublicWatching(socket: Socket) {
  const listen = (event: string, join: (data: Record<string, unknown>) => Promise<boolean>) =>
    socket.on(event, async (data: unknown, reply?: unknown) => {
      let ok = false;
      try {
        ok = await join(data && typeof data === "object" ? (data as Record<string, unknown>) : {});
      } catch (error) {
        console.error(`[Socket] ${event} failed:`, error);
      }
      if (typeof reply === "function") reply(ok);
    });
  const findRestaurant = (slug: unknown) =>
    typeof slug === "string" && slug.length <= 191 ? prisma.restaurant.findFirst({ where: { slug, isActive: true }, select: { id: true } }) : null;
  // One at a time: opening another restaurant leaves the one before
  const joinOnly = (prefix: string, room: string) => {
    for (const joined of socket.rooms) if (joined !== room && joined.startsWith(prefix)) socket.leave(joined);
    socket.join(room);
  };

  listen("watch-list", async () => {
    socket.join(PUBLIC_LIST_ROOM);
    return true;
  });
  listen("watch-restaurant", async ({ slug }) => {
    const restaurant = await findRestaurant(slug);
    if (!restaurant) return false;
    joinOnly("public-", publicRoom(restaurant.id));
    return true;
  });
  listen("watch-table-order", async ({ slug, orderId, token }) => {
    const id = Number(orderId);
    if (!Number.isInteger(id) || id <= 0 || !isTableOrderToken(id, token)) return false;
    const order = await prisma.order.findFirst({ where: { id, restaurant: { slug: String(slug) } }, select: { restaurantId: true } });
    if (!order) return false;
    joinOnly("table-guests-", tableGuestsRoom(order.restaurantId));
    return true;
  });
}

async function canJoinOrder(user: TokenPayload, orderId: number) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { restaurantId: true, customerId: true, deliveryDriverId: true },
  });
  if (!order) return false;

  if (user.role === Role.SUPER_ADMIN) return true;
  if (canShop(user.role) && order.customerId === user.userId) return true; // Their own order, whatever their work is
  if (user.role === Role.CUSTOMER) return false;
  if (user.role === Role.MOTORIZADO) return order.deliveryDriverId === user.userId;
  return order.restaurantId === user.restaurantId;
}

export function setupSocket(io: Server) {
  // With a session it must be valid; without one, the connection can only follow what is public
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (token === undefined || token === null || token === "") {
      const address = addressOf(socket);
      if (guestLimiter.retryAfter(address) > 0) return next(new Error("Too many connections"));
      guestLimiter.hit(address);
      socket.data.user = null;
      return next();
    }
    if (typeof token !== "string") {
      return next(new Error("Unauthorized"));
    }

    try {
      const user = await getSessionUser(token);
      if (!user) {
        return next(new Error("Unauthorized"));
      }
      // An owner follows the branch they are working in; anything else stays in its own restaurant
      const wanted = Number(socket.handshake.auth?.restaurantId);
      const restaurantId = wanted ? ((await workingRestaurant(user, wanted)) ?? user.restaurantId) : user.restaurantId;
      socket.data.user = { ...user, restaurantId };
      next();
    } catch (error) {
      next(new Error("Unauthorized"));
    }
  });

  io.on("connection", (socket: Socket) => {
    const user = socket.data.user as TokenPayload | null;
    allowPublicWatching(socket);
    if (!user) return;
    const isRestaurantStaff = user.role !== Role.CUSTOMER && user.role !== Role.MOTORIZADO;

    // The restaurant room comes from the token, clients can't pick one
    if (isRestaurantStaff && user.restaurantId) {
      socket.join(`restaurant-${user.restaurantId}`);
    }
    // Avisos personales (saldo, recargas) y lista de pedidos para repartir
    socket.join(userRoom(user.userId));
    if (user.deviceId) socket.join(deviceRoom(user.deviceId));
    if (user.role === Role.MOTORIZADO) {
      socket.join(DRIVERS_ROOM);
    }
    // Alerts for the administrator, such as a ready delivery that nobody took
    if (user.role === Role.SUPER_ADMIN) {
      socket.join(ADMIN_ROOM);
    }

    socket.on("join-order", async (rawOrderId: string | number) => {
      const orderId = Number(rawOrderId);
      if (!Number.isInteger(orderId) || orderId <= 0) return;

      try {
        if (await canJoinOrder(user, orderId)) {
          socket.join(`order-${orderId}`);
        }
      } catch (error) {
        console.error("[Socket] Could not join order room:", error);
      }
    });
  });
}
