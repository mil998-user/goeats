import React, { useState } from "react";
import { apiRequest } from "../utils/api";

type ReasonAction = "pass" | "cancel" | "no-code" | "no-show";

interface Props {
  orderId: number;
  pickedUpAt?: string | null;
  requiresPin?: boolean;
  busy: boolean;
  onComplete: () => void;
  onChanged: (message: string) => void;
  children?: React.ReactNode;
}

const REASON_MIN = 10;

const actionText: Record<ReasonAction, { title: string; help: string; confirm: string; placeholder: string }> = {
  pass: {
    title: "Pasar a otro motorizado",
    help: "El pedido vuelve a la lista para que lo tome otro motorizado. Te devolvemos la comisión.",
    confirm: "Pasar pedido",
    placeholder: "Ej. Se me pinchó la llanta camino al local",
  },
  cancel: {
    title: "Cancelar pedido",
    help: "Úsalo solo si el local está cerrado o el pedido no se puede hacer. El pedido se cancela y el administrador revisa el motivo.",
    confirm: "Cancelar pedido",
    placeholder: "Ej. El local está cerrado y nadie contesta",
  },
  "no-code": {
    title: "El cliente no tiene el código",
    help: "Entregas el pedido sin código. El administrador revisa el motivo, así que explica qué pasó.",
    confirm: "Entregar sin código",
    placeholder: "Ej. Se le apagó el celular, mostró su cédula a nombre del pedido",
  },
  "no-show": {
    title: "El cliente no salió",
    help: "El pedido queda como no entregado. El administrador revisa el caso y decide qué pasa con el dinero.",
    confirm: "Reportar que no salió",
    placeholder: "Ej. Esperé 10 minutos, llamé 3 veces y no contestó",
  },
};

// Before pickup: start, pass, cancel. After pickup: deliver with code, customer without code, customer didn't come out.
// One main button first, then the details (children) and the rare actions at the end
export const DriverOrderActions: React.FC<Props> = ({ orderId, pickedUpAt, requiresPin, busy, onComplete, onChanged, children }) => {
  const [openAction, setOpenAction] = useState<ReasonAction | null>(null);
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const disabled = busy || sending;

  const send = async (path: string, body?: Record<string, unknown>) => {
    setSending(true);
    setError(null);
    try {
      const res = await apiRequest(path, { method: "POST", body: body ? JSON.stringify(body) : undefined });
      setOpenAction(null);
      setReason("");
      onChanged(res.message || "Listo.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar. Intenta de nuevo.");
    } finally {
      setSending(false);
    }
  };

  const confirmReason = () => {
    if (!openAction) return;
    const text = reason.trim();
    if (text.length < REASON_MIN) {
      setError(`Escribe el motivo con al menos ${REASON_MIN} letras.`);
      return;
    }
    if (openAction === "no-code") {
      send(`/delivery/complete/${orderId}`, { withoutPin: true, reason: text });
    } else {
      send(`/delivery/${openAction}/${orderId}`, { reason: text });
    }
  };

  const open = (action: ReasonAction) => {
    setError(null);
    setReason("");
    setOpenAction(action);
  };

  const copy = openAction ? actionText[openAction] : null;
  const fieldId = `reason-${openAction}-${orderId}`;

  // The children (map and details) keep their place in every state, so the map and the GPS never restart
  return (
    <>
      {copy ? (
        <div className="drv-reason" data-testid="driver-reason-form">
          <h3>{copy.title}</h3>
          <p>{copy.help}</p>
          <label htmlFor={fieldId}>Motivo</label>
          <textarea
            id={fieldId}
            value={reason}
            maxLength={500}
            rows={3}
            placeholder={copy.placeholder}
            onChange={(e) => setReason(e.target.value)}
          />
          {error && <p role="alert" className="drv-error">{error}</p>}
          <div className="drv-go">
            <button type="button" className="drv-btn" disabled={disabled} onClick={() => { setOpenAction(null); setError(null); }}>
              Volver
            </button>
            <button type="button" className="drv-btn is-dark" disabled={disabled} onClick={confirmReason}>
              {sending ? "Enviando..." : copy.confirm}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="drv-main"
          data-testid={pickedUpAt ? "driver-deliver" : "driver-start"}
          disabled={disabled}
          onClick={() => (pickedUpAt ? onComplete() : send(`/delivery/start/${orderId}`))}
        >
          {sending ? "Guardando..." : !pickedUpAt ? "Ya retiré la comida" : requiresPin ? "Entregar con código" : "Confirmar entrega"}
        </button>
      )}
      {!copy && error && <p role="alert" className="drv-error">{error}</p>}

      {children}

      {!copy && (
        <div className="drv-go" data-testid={pickedUpAt ? "driver-actions-after" : "driver-actions-before"}>
          {!pickedUpAt && (
            <button type="button" className="drv-btn" disabled={disabled} onClick={() => open("pass")}>
              Pasar a otro motorizado
            </button>
          )}
          {!pickedUpAt && (
            <button type="button" className="drv-btn is-danger" disabled={disabled} onClick={() => open("cancel")}>
              Cancelar pedido
            </button>
          )}
          {pickedUpAt && requiresPin && (
            <button type="button" className="drv-btn" disabled={disabled} onClick={() => open("no-code")}>
              No tiene el código
            </button>
          )}
          {pickedUpAt && (
            <button type="button" className="drv-btn is-danger" disabled={disabled} onClick={() => open("no-show")}>
              El cliente no salió
            </button>
          )}
        </div>
      )}
    </>
  );
};
