import React from "react";
import { usePrinting } from "../context/usePrinting";

interface StaffOrder {
  id: number;
  status: string;
  mozo?: { id: number; name: string } | null;
  items?: { preparedBy?: { id: number; name: string } | null }[];
}

// Who attended the order and who prepared its dishes, for the restaurant's history
export const OrderStaffLine: React.FC<{ order: StaffOrder; canAttend?: boolean; onAttend?: (orderId: number) => void }> = ({ order, canAttend, onAttend }) => {
  const { usesTickets } = usePrinting();
  const free = !order.mozo && order.status !== "CANCELLED" && order.status !== "DELIVERED";
  const cooks = Array.from(
    new Map((order.items || []).filter((item) => item.preparedBy).map((item) => [item.preparedBy!.id, item.preparedBy!.name])).values()
  );

  return (
    <div data-testid="order-staff" style={{ fontSize: "13px", color: "var(--text-secondary)", overflowWrap: "anywhere" }}>
      Atendió: <strong style={{ color: "var(--text-primary)" }}>{order.mozo?.name || "Sin mesero"}</strong>
      {/* With printed tickets nobody says who cooks */}
      {(!usesTickets || cooks.length > 0) && <>{" · "}Preparó: <strong style={{ color: "var(--text-primary)" }}>{cooks.length > 0 ? cooks.join(", ") : "Aún nadie"}</strong></>}
      {canAttend && free && onAttend && (
        <button
          type="button"
          onClick={() => onAttend(order.id)}
          style={{ display: "block", marginTop: "8px", padding: "10px 14px", fontSize: "14px", fontWeight: 600, borderRadius: "8px", border: "none", background: "var(--ink-block)", color: "var(--surface)", cursor: "pointer" }}
        >
          Yo atiendo este pedido
        </button>
      )}
    </div>
  );
};
