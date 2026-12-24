import { prisma } from "../../config/database";

/**
 * Elimina de manera segura un usuario limpiando y desvinculando todas las relaciones
 * para no violar restricciones de clave foránea ni corromper auditorías ni ventas históricas.
 */
export async function safeDeleteUser(userId: number): Promise<{ success: boolean; error?: string; blocked?: boolean }> {
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, username: true, role: true },
    });

    if (!user) {
      return { success: false, error: "Usuario no encontrado" };
    }

    // Nothing can be left halfway: an order on its way or money still owed to the person
    const [openOrders, carrying, wallet, waitingPurchases, waitingPayments] = await Promise.all([
      prisma.order.count({ where: { customerId: userId, status: { notIn: ["DELIVERED", "CANCELLED"] } } }),
      prisma.order.count({ where: { deliveryDriverId: userId, status: "DELIVERING" } }),
      prisma.user.findUnique({ where: { id: userId }, select: { walletBalance: true } }),
      prisma.saaSOrder.count({ where: { userId, status: "PENDING" } }),
      prisma.paymentIntent.count({ where: { userId, status: { in: ["CONFIRMING", "REVIEW"] } } }),
    ]);
    if (openOrders > 0) return { success: false, blocked: true, error: "Hay un pedido en curso. Espera a que termine o cancélalo antes de borrar la cuenta." };
    if (carrying > 0) return { success: false, blocked: true, error: "Hay pedidos en camino con este motorizado." };
    if ((wallet?.walletBalance ?? 0) > 0.009) return { success: false, blocked: true, error: "Hay saldo a favor sin liquidar. Primero hay que pagarlo." };

    if (waitingPurchases + waitingPayments > 0) return { success: false, blocked: true, error: "Hay un pago en revisión. Espera la respuesta antes de borrar la cuenta." };

    await prisma.$transaction(async (tx) => {
      // 1. Desvincular de pedidos como cliente manteniendo el histórico de ventas.
      //    Se quitan sus datos personales (nombre, dirección, teléfono y ubicación); quedan los montos para la contabilidad
      await tx.order.updateMany({
        where: { customerId: userId },
        data: {
          customerId: null,
          customerName: "Cliente eliminado",
          deliveryAddress: null,
          deliveryPhone: null,
          deliveryLat: null,
          deliveryLng: null,
          deliveryObservation: null,
        },
      });

      // 2. Desvincular de pedidos como repartidor
      await tx.order.updateMany({
        where: { deliveryDriverId: userId },
        data: { deliveryDriverId: null },
      });

      // 3. Desvincular de pedidos como mozo
      await tx.order.updateMany({
        where: { mozoId: userId },
        data: { mozoId: null },
      });

      // 4. Desvincular cajas asignadas
      await tx.cashRegister.updateMany({
        where: { assignedUserId: userId },
        data: { assignedUserId: null },
      });

      // 5. Los cobros de GoEats se conservan para la contabilidad, sin decir de quién eran.
      //    La cuenta pierde sus órdenes SaaS y transacciones de billetera
      const [purchases, movements] = await Promise.all([
        tx.saaSOrder.findMany({ where: { userId }, select: { type: true, planName: true, amount: true, status: true, payphoneTransactionId: true, createdAt: true } }),
        tx.walletTransaction.findMany({ where: { userId }, select: { type: true, amount: true, orderId: true, createdAt: true } }),
      ]);
      await tx.closedAccountEntry.createMany({
        data: [
          ...purchases.map((p) => ({ kind: "PURCHASE", type: p.type, detail: p.planName, amount: p.amount, status: p.status, payphoneId: p.payphoneTransactionId, movedAt: p.createdAt })),
          // The description is left out: it can carry names
          ...movements.map((m) => ({ kind: "WALLET", type: m.type, detail: "Movimiento de billetera", amount: m.amount, orderId: m.orderId, movedAt: m.createdAt })),
        ],
      });
      await tx.saaSOrder.deleteMany({ where: { userId } });
      await tx.walletTransaction.deleteMany({ where: { userId } });

      // 6. Desvincular historial de notificaciones por correo
      await tx.emailNotification.updateMany({
        where: { userId },
        data: { userId: null },
      });

      // 7. Su solicitud para abrir un local queda rechazada y se borra el registro de su identificación
      await tx.restaurant.updateMany({ where: { applicantId: userId }, data: { applicantId: null, status: "REJECTED", isActive: false } });
      await tx.identityChange.deleteMany({ where: { userId } });

      // 8. Eliminar el registro del usuario
      await tx.user.delete({
        where: { id: userId },
      });
    });

    return { success: true };
  } catch (error: any) {
    console.error(`[safeDeleteUser] Error al eliminar usuario ID ${userId}:`, error);
    return { success: false, error: error.message || String(error) };
  }
}
