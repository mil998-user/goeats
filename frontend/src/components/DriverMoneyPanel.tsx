import React from "react";
import { getDriverMoneyText, type DriverMoney } from "../utils/orderMoney";

const row: React.CSSProperties = { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px" };

// What the driver pays, collects and earns on one delivery. The amounts come from the server
export const DriverMoneyPanel: React.FC<{ money: DriverMoney }> = ({ money }) => (
  <div
    data-testid="driver-money"
    style={{
      marginTop: "14px",
      padding: "14px",
      backgroundColor: "var(--surface-warm)",
      border: "1px solid var(--border-light)",
      borderRadius: "var(--radius-md)",
      display: "flex",
      flexDirection: "column",
      gap: "8px",
      color: "var(--text-primary)",
    }}
  >
    <div style={row}>
      <span style={{ fontSize: "15px", fontWeight: 600 }}>Pagas en el local:</span>
      <span style={{ fontSize: "20px", fontWeight: 600 }}>${money.providerPay.toFixed(2)}</span>
    </div>
    <p style={{ fontSize: "14px", color: "var(--text-secondary)", margin: 0, lineHeight: 1.45 }}>{getDriverMoneyText(money)}</p>
    <div style={{ ...row, borderTop: "1px dashed var(--border-light)", paddingTop: "6px", fontWeight: 600 }}>
      <span style={{ fontSize: "13px" }}>Ganas por esta entrega:</span>
      <span style={{ fontSize: "15px" }}>${money.driverEarnings.toFixed(2)}</span>
    </div>
    <div style={{ ...row, backgroundColor: "var(--ink-block)", color: "#ffffff", padding: "12px 14px", borderRadius: "6px", fontWeight: 600 }}>
      <span style={{ fontSize: "15px" }}>Cobras al cliente:</span>
      <span style={{ fontSize: "20px" }}>${money.collectFromCustomer.toFixed(2)}</span>
    </div>
  </div>
);
