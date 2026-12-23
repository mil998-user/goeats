// What the staff reads for each kind of order and each state
export const ORDER_TYPE_LABEL: Record<string, string> = { DINE_IN: "Mesa", TAKEOUT: "Para llevar", DELIVERY: "Domicilio" };

export function orderStatusLabel(status: string, type: string) {
  switch (status) {
    case "PENDING": return "Pendiente";
    case "PREPARING": return "En cocina";
    case "READY": return type === "TAKEOUT" ? "Listo para retirar" : type === "DELIVERY" ? "Listo para enviar" : "Listo para servir";
    case "DELIVERING": return "En reparto";
    case "DELIVERED": return "Entregado";
    case "CANCELLED": return "Cancelado";
    default: return status;
  }
}
