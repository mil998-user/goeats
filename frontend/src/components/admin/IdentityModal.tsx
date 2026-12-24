import React, { useState } from "react";
import { apiRequest } from "../../utils/api";
import { EMPTY_IDENTITY, getIdentityError, identityPayload, identityText } from "../../utils/identity";
import { IdentityFields } from "../auth/IdentityFields";
import { appConfirm } from "../AppDialogs";
import { AdminModal } from "./AdminModal";

export interface IdentityPerson {
  id: number;
  name: string;
  username: string;
  cedula: string | null;
  passport: string | null;
  identityIssue: string | null;
  identityHolder: { username: string; name: string; role: string } | null;
}
const fromKey = (key: string) => identityText(key.includes(":") ? { passport: key } : { cedula: key });

// Corrects a wrong ID, or decides about one that is in two accounts
export const IdentityModal: React.FC<{ person: IdentityPerson; onClose: () => void; onDone: (message: string) => void }> = ({ person, onClose, onDone }) => {
  const [draft, setDraft] = useState(EMPTY_IDENTITY);
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const holder = person.identityHolder;

  const run = async (path: string, method: string, body: unknown) => {
    setSaving(true);
    setError("");
    try {
      onDone((await apiRequest(`/saas/customers/${person.id}/${path}`, { method, body: JSON.stringify(body) })).message);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  if (person.identityIssue) {
    const join = async () => {
      if (holder && !(await appConfirm(`Queda la cuenta @${person.username} y se cierra @${holder.username}. Su GoEats Plus pasa a la que queda. La cuenta cerrada no se puede volver a abrir desde aquí.`, "Juntar cuentas"))) return;
      run("identity-issue", "POST", { samePerson: true });
    };
    return (
      <AdminModal title="Identificación repetida" subtitle={`${person.name} escribió una que ya está en otra cuenta.`} onClose={onClose}>
        {error && <p className="adm-note is-bad" role="alert">{error}</p>}
        <dl className="adm-data">
          <dt>Escribió</dt><dd>{fromKey(person.identityIssue)}</dd>
          <dt>Su cuenta</dt><dd>{person.name} (@{person.username})</dd>
          <dt>La otra</dt><dd>{holder ? `${holder.name} (@${holder.username})` : "Ya no existe"}</dd>
        </dl>
        <p className="adm-note">Comunícate con la persona antes de decidir. Si las dos son suyas, júntalas.</p>
        <div className="adm-modal-foot">
          <button type="button" className="adm-btn" disabled={saving} onClick={() => run("identity-issue", "POST", { samePerson: false })}>No es la misma: pedir otra</button>
          <button type="button" className="adm-btn is-main" disabled={saving} onClick={join}>{holder ? "Es la misma: juntar" : "Confirmar"}</button>
        </div>
      </AdminModal>
    );
  }

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    const problem = getIdentityError(draft) ?? (reason.trim().length < 5 ? "Escribe el motivo (al menos 5 letras)." : null);
    if (problem) setError(problem);
    else run("identity", "PUT", { ...identityPayload(draft), reason: reason.trim() });
  };
  return (
    <AdminModal title="Corregir identificación" subtitle={`${person.name}. Ahora: ${identityText(person)}.`} onClose={onClose}>
      <form className="au-scope" onSubmit={save} noValidate>
        {error && <p className="au-error" role="alert">{error}</p>}
        <IdentityFields value={draft} onChange={setDraft} />
        <label className="adm-field">
          Motivo
          <input className="input-field" maxLength={300} placeholder="Escribió mal un número" value={reason} onChange={(e) => setReason(e.target.value)} />
          <small>Queda guardado con tu usuario y la fecha.</small>
        </label>
        <div className="adm-modal-foot">
          <button type="button" className="adm-btn" onClick={onClose}>Cancelar</button>
          <button type="submit" className="adm-btn is-main" disabled={saving}>{saving ? "Guardando..." : "Guardar"}</button>
        </div>
      </form>
    </AdminModal>
  );
};
