// The owner finds out in time: missing, ending or ended promotions. Nothing is discounted by itself.
import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Tag } from "lucide-react";
import { useLive } from "../hooks/useLive";
import { apiRequest } from "../utils/api";
import { useNow } from "../utils/useNow";
import "../styles/admin.css";

interface PromoStatus {
  min: number;
  active: number;
  dropsAt: string | null;
  hidden: boolean;
  noPoint: boolean;
}

const NOTICE_DAYS = 3;
const dishes = (count: number) => `${count} ${count === 1 ? "plato" : "platos"} en promoción`;

export const PromoNotice: React.FC<{ inMenu?: boolean }> = ({ inMenu }) => {
  const [status, setStatus] = useState<PromoStatus | null>(null);
  const now = useNow();
  const load = async () => {
    try {
      setStatus(await apiRequest("/promotions/mine"));
    } catch {
      // The notice waits for the next change
    }
  };
  useEffect(() => {
    load();
  }, []);
  useLive({ topics: ["menu", "promotions"] }, load);
  if (!status) return null;

  // Worse than a promotion: customers only see the restaurants that reach them
  if (status.noPoint) {
    return (
      <div className="adm-note is-bad" role="status">
        <span>Tu local no está en el mapa. Los clientes que ya eligieron su ubicación no lo ven en la lista.</span>
        <Link className="adm-btn" to="/settings?tab=ubicacion">Marcar mi local</Link>
      </div>
    );
  }

  const missing = status.active < status.min;
  const ending = !missing && status.dropsAt && new Date(status.dropsAt).getTime() - now < NOTICE_DAYS * 86400000;
  if (!missing && !ending) return null;
  const how = inMenu ? "Toca el lápiz junto al precio de un plato." : null;
  return (
    <div className={`adm-note${missing ? " is-bad" : ""}`} role="status" data-testid="promo-notice">
      <span>
        <Tag size={18} aria-hidden="true" style={{ verticalAlign: "-3px", marginRight: 8 }} />
        {missing
          ? `${status.hidden ? "Tu local aún no sale en la lista de restaurantes." : "Te falta tu promoción."} Ten al menos ${dishes(status.min)}, con un precio aún mejor para clientes Plus.`
          : `Tu promoción termina el ${new Date(status.dropsAt!).toLocaleDateString("es-EC", { day: "numeric", month: "long" })}. Alárgala o elige otro plato.`}
        {how && ` ${how}`}
      </span>
      {!inMenu && <Link className="adm-btn" to="/menu">Elegir el plato</Link>}
    </div>
  );
};
