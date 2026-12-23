import React, { useState } from "react";
import { Plus } from "lucide-react";
import { errorText } from "../../utils/useLoad";
import type { BankAccount, LocalForm, SetLocal } from "../../utils/useLocalSettings";
import { AdminModal } from "../admin/AdminModal";
import { appConfirm } from "../AppDialogs";
import { Block, Field, ModalFoot, PhotoField } from "./parts";

// Hidden until the card payment really exists
const CARD_PAYMENTS_ENABLED = import.meta.env.VITE_CARD_PAYMENTS === "true";
const NEW_ACCOUNT: BankAccount = { id: "", bankName: "", accountType: "Ahorros", accountNumber: "", ownerName: "", ownerId: "", ownerEmail: "", qrCodeImage: "" };
const digits = (text: string) => text.replace(/\D/g, "");

interface Props {
  form: LocalForm;
  set: SetLocal;
  accounts: BankAccount[];
  hasPayphoneToken: boolean;
  saveAccounts: (next: BankAccount[]) => Promise<void>;
  onDone: (text: string) => void;
}

export const PaymentsTab: React.FC<Props> = ({ form, set, accounts, hasPayphoneToken, saveAccounts, onDone }) => {
  const [editing, setEditing] = useState<BankAccount | null>(null);
  const [saving, setSaving] = useState(false);
  const edit = (patch: Partial<BankAccount>) => setEditing((current) => current && { ...current, ...patch });

  const store = async (next: BankAccount[], text: string) => {
    setSaving(true);
    try {
      await saveAccounts(next);
      setEditing(null);
      onDone(text);
    } catch (err) {
      alert(errorText(err, "No se pudo guardar la cuenta."));
    } finally {
      setSaving(false);
    }
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!editing) return;
    const next = editing.id ? accounts.map((account) => (account.id === editing.id ? editing : account)) : [...accounts, { ...editing, id: Date.now().toString() }];
    void store(next, "Cuenta guardada");
  };

  const remove = async () => {
    if (!editing || !(await appConfirm(`¿Eliminar la cuenta de ${editing.bankName}? Los clientes ya no podrán transferir a ella.`, "Eliminar"))) return;
    void store(accounts.filter((account) => account.id !== editing.id), "Cuenta eliminada");
  };

  return (
    <>
      <Block title="Cuentas para transferencias" text="El cliente las ve al pagar y sube su comprobante.">
        {accounts.length === 0 ? (
          <p className="adm-empty">Todavía no hay cuentas. Sin una, el cliente no puede pagar por transferencia.</p>
        ) : (
          <ul className="adm-list">
            {accounts.map((account) => (
              <li key={account.id} className="adm-row">
                <div className="adm-row-main">
                  <span className="adm-row-name">{account.bankName || "Cuenta sin banco"}</span>
                  <p className="adm-meta">
                    <span>{account.accountType} {account.accountNumber}</span>
                    <span>{account.ownerName}</span>
                    {account.qrCodeImage && <span>Con código QR</span>}
                  </p>
                </div>
                <div className="adm-row-end">
                  <button type="button" className="adm-btn" aria-label={`Editar ${account.bankName}`} onClick={() => setEditing({ ...NEW_ACCOUNT, ...account })}>Editar</button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="set-actions">
          <button type="button" className="adm-btn is-dark" onClick={() => setEditing(NEW_ACCOUNT)}><Plus size={17} aria-hidden="true" /> Agregar cuenta</button>
        </div>
      </Block>

      <Block title="IVA" text="Los precios de tu carta ya lo incluyen.">
        <Field label="IVA que cobra el local">
          <select className="input-field" value={form.taxRate} onChange={(e) => set({ taxRate: Number(e.target.value) })}>
            <option value={15}>15 % (tasa general)</option>
            <option value={12}>12 %</option>
            <option value={5}>5 %</option>
            <option value={0}>0 % (no cobra IVA)</option>
          </select>
        </Field>
      </Block>

      {CARD_PAYMENTS_ENABLED && (
        <Block title="Tarjeta con PayPhone" text="El token lo entrega PayPhone en su página para desarrolladores.">
          <Field label="Token de PayPhone" hint={hasPayphoneToken ? "Ya hay uno guardado. Escribe otro solo para reemplazarlo." : undefined}>
            <input className="input-field" type="password" autoComplete="off" value={form.payphoneToken} onChange={(e) => set({ payphoneToken: e.target.value })} />
          </Field>
        </Block>
      )}

      {editing && (
        <AdminModal title={editing.id ? "Editar cuenta" : "Nueva cuenta"} onClose={() => setEditing(null)}>
          <form onSubmit={submit}>
            <div className="adm-form is-two">
              <Field label="Banco" wide>
                <input className="input-field" required placeholder="Banco Pichincha" value={editing.bankName} onChange={(e) => edit({ bankName: e.target.value })} />
              </Field>
              <Field label="Tipo de cuenta">
                <select className="input-field" value={editing.accountType} onChange={(e) => edit({ accountType: e.target.value })}>
                  {[...new Set(["Ahorros", "Corriente", editing.accountType])].map((type) => <option key={type}>{type}</option>)}
                </select>
              </Field>
              <Field label="Número de cuenta">
                <input className="input-field" required inputMode="numeric" value={editing.accountNumber} onChange={(e) => edit({ accountNumber: digits(e.target.value) })} />
              </Field>
              <Field label="Titular" wide>
                <input className="input-field" required value={editing.ownerName} onChange={(e) => edit({ ownerName: e.target.value })} />
              </Field>
              <Field label="Cédula o RUC del titular">
                <input className="input-field" required inputMode="numeric" value={editing.ownerId} onChange={(e) => edit({ ownerId: digits(e.target.value) })} />
              </Field>
              <Field label="Correo (opcional)">
                <input className="input-field" type="email" value={editing.ownerEmail} onChange={(e) => edit({ ownerEmail: e.target.value })} />
              </Field>
              <div className="is-wide">
                <PhotoField label="Código QR del banco (opcional)" value={editing.qrCodeImage || ""} maxSide={900} onChange={(qrCodeImage) => edit({ qrCodeImage })} />
              </div>
            </div>
            <ModalFoot saving={saving} onCancel={() => setEditing(null)} onDelete={editing.id ? remove : undefined} />
          </form>
        </AdminModal>
      )}
    </>
  );
};
