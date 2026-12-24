// Two things about the account itself: an older one completes its ID, and a request to work was approved
import React, { useState } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useAccountStatus } from "../hooks/useAccountStatus";
import { APP, IS_APP } from "../platform/app";
import { apiRequest } from "../utils/api";
import { EMPTY_IDENTITY, getIdentityError, identityPayload } from "../utils/identity";
import { forThisApp, SHOPPERS } from "../utils/shopper";
import { AdminModal } from "./admin/AdminModal";
import { IdentityFields } from "./auth/IdentityFields";
import "../styles/admin.css";

const LATER_KEY = "goeats_identity_later";
const QUIET = /^\/(login|recuperar|nueva-contrasena|r\/|qr\/|pago\/|privacidad|eliminar-cuenta|support)/;
const longDate = (value: string) => new Date(value).toLocaleDateString("es-EC", { day: "numeric", month: "long" });

export const AccountGate: React.FC = () => {
  const { user, updateUser, logout } = useAuth();
  const { pathname } = useLocation();
  const { status, reload } = useAccountStatus(user && SHOPPERS.includes(user.role) ? user.id : undefined);
  const [later, setLater] = useState(() => sessionStorage.getItem(LATER_KEY));
  const [draft, setDraft] = useState(EMPTY_IDENTITY);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [review, setReview] = useState<{ message: string; wasBlocked: boolean } | null>(null);

  if (!user || !status) return null;

  // Approved: the same account now has its panel. Opening it loads everything with the new role
  if (user.role === "CUSTOMER" && status.role !== "CUSTOMER" && !(IS_APP && APP === "goeats")) {
    const driver = status.role === "MOTORIZADO";
    const open = () => {
      updateUser(forThisApp({ role: status.role, restaurantId: status.restaurantId, restaurantName: status.restaurantName, restaurantSlug: status.restaurantSlug }));
      window.location.assign(driver ? "/delivery" : "/reports");
    };
    return (
      <AdminModal title={driver ? "Ya puedes repartir" : `${status.restaurantName} fue aprobado`} subtitle="Usas tu misma cuenta para trabajar y para pedir comida.">
        <div className="adm-modal-foot">
          <button type="button" className="adm-btn is-main" onClick={open}>{driver ? "Ir a mis entregas" : "Ir a mi local"}</button>
        </div>
      </AdminModal>
    );
  }

  if (review) {
    // The page behind was refused while it was blocked: it loads again
    const close = () => (review.wasBlocked ? window.location.reload() : setReview(null));
    return (
      <AdminModal title="Lo estamos revisando" subtitle={review.message} onClose={close}>
        <div className="adm-modal-foot"><button type="button" className="adm-btn is-main" onClick={close}>Entendido</button></div>
      </AdminModal>
    );
  }

  const { needed, blocked, dueAt, inReview } = status.identity;
  if (!needed || inReview || QUIET.test(pathname) || (!blocked && later === String(user.id))) return null;

  const postpone = () => {
    sessionStorage.setItem(LATER_KEY, String(user.id));
    setLater(String(user.id));
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = getIdentityError(draft);
    setError(problem ?? "");
    if (problem) return;
    setSaving(true);
    try {
      const res = await apiRequest("/auth/identity", { method: "POST", body: JSON.stringify(identityPayload(draft)) });
      if (res.inReview) setReview({ message: res.message, wasBlocked: blocked });
      else updateUser({ cedula: res.cedula, passport: res.passport, billingRuc: res.billingRuc });
      await reload();
      // What was refused while it was missing is asked for again
      if (blocked && !res.inReview) window.location.reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminModal
      title="Completa tu cuenta"
      subtitle={blocked ? "Para seguir usando GoEats escribe tu cédula o pasaporte." : `Cada persona tiene una sola cuenta. Escribe tu cédula o pasaporte${dueAt ? ` hasta el ${longDate(dueAt)}` : ""}.`}
      onClose={blocked ? undefined : postpone}
    >
      <form className="au-scope" onSubmit={save} noValidate data-testid="identity-form">
        {error && <p className="au-error" role="alert">{error}</p>}
        <IdentityFields value={draft} onChange={(value) => { setDraft(value); setError(""); }} />
        <p className="au-hint">Revísala bien: después solo GoEats la puede corregir.</p>
        <div className="adm-modal-foot">
          <button type="button" className="adm-btn" disabled={saving} onClick={blocked ? logout : postpone}>{blocked ? "Cerrar sesión" : "Más tarde"}</button>
          <button type="submit" className="adm-btn is-main" disabled={saving}>{saving ? "Guardando..." : "Guardar"}</button>
        </div>
      </form>
    </AdminModal>
  );
};
