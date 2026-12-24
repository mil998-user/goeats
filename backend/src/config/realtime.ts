import { Server } from "socket.io";
import { ADMIN_ROOM } from "../modules/delivery/dispatch";

// Sala de todos los motorizados conectados
export const DRIVERS_ROOM = "drivers";

// Sala personal de cada usuario, para avisos que solo le tocan a el
export const userRoom = (userId: number) => `user-${userId}`;
// The connections of one device, to cut them when it is closed
export const deviceRoom = (deviceId: number) => `device-${deviceId}`;

// Cambio la lista de pedidos para repartir (nuevo, listo, tomado, cancelado...)
export function notifyDeliveryBoard(io?: Server | null) {
  io?.to(DRIVERS_ROOM).to(ADMIN_ROOM).emit("delivery-board-changed");
}

// Cambio el saldo de un motorizado
export function notifyWallet(io: Server | null | undefined, userId: number) {
  io?.to(userRoom(userId)).to(ADMIN_ROOM).emit("wallet-changed", { userId });
}

// Cambio una solicitud de recarga o de plan (nueva, aprobada o rechazada)
export function notifySaasOrder(io: Server | null | undefined, userId: number) {
  io?.to(userRoom(userId)).to(ADMIN_ROOM).emit("saas-order-changed", { userId });
}

// The administrator changed something of the account: its role, its ID or its request to work
export function notifyAccount(io: Server | null | undefined, userId: number) {
  io?.to(userRoom(userId)).emit("account-changed");
}

// Corta el tiempo real de una cuenta desactivada, borrada o con clave nueva:
// sin esto seguiria recibiendo avisos hasta recargar la pagina
export function disconnectUser(io: Server | null | undefined, userId: number) {
  io?.in(userRoom(userId)).disconnectSockets(true);
}

// Lo mismo para todo el personal de un local rechazado, suspendido o apagado
export function disconnectRestaurant(io: Server | null | undefined, restaurantId: number) {
  io?.in(`restaurant-${restaurantId}`).disconnectSockets(true);
}
