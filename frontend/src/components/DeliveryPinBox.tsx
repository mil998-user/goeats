import React from "react";

// The customer gives this code to the driver; it stays visible until the order is closed
export const DeliveryPinBox: React.FC<{ pin: string; large?: boolean }> = ({ pin, large }) => (
  <div
    data-testid="delivery-pin"
    style={{
      border: "2px dashed var(--text-primary)",
      borderRadius: "8px",
      padding: large ? "16px" : "12px",
      textAlign: "center",
      backgroundColor: "var(--bg-primary)",
      marginBottom: large ? "20px" : 0,
    }}
  >
    <div style={{ fontSize: "14px", fontWeight: 600, color: "var(--text-secondary)" }}>
      Código de entrega
    </div>
    <div style={{ fontSize: large ? "40px" : "32px", fontWeight: 700, letterSpacing: "12px", color: "var(--text-primary)" }}>
      {pin}
    </div>
    <div style={{ fontSize: "13px", color: "var(--text-secondary)" }}>
      Muéstraselo al motorizado cuando te entregue el pedido.
    </div>
  </div>
);
