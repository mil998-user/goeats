// Invoices of a branch: the RUC and the signature come from the central, and only its numbers are its own
import React, { useState } from "react";
import { useAuth } from "../../context/AuthContext";
import { apiRequest } from "../../utils/api";
import { errorText } from "../../utils/useLoad";
import { Block, Field } from "./parts";

export interface BranchSeries {
  central: string;
  establecimiento: string;
  puntoEmision: string;
  startSecuencial: string;
  direccion: string;
}
interface Props {
  saved: BranchSeries;
  issuer: { ruc: string; razonSocial: string; hasSignature: boolean } | null;
}

const toForm = (saved: BranchSeries) => ({ ...saved, startSecuencial: String(Number(saved.startSecuencial)) });

export const BranchInvoicing: React.FC<Props> = ({ saved, issuer }) => {
  const isOwner = useAuth().user?.role === "RESTAURANT_OWNER";
  const [form, setForm] = useState(() => toForm(saved));
  const [ready, setReady] = useState(!!saved.establecimiento);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const input = (key: keyof BranchSeries, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <input className="input-field" required disabled={!isOwner} value={form[key]} onChange={(event) => setForm((now) => ({ ...now, [key]: event.target.value }))} {...props} />
  );

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const res = await apiRequest("/billing/issuer", { method: "PUT", body: JSON.stringify(form) });
      setForm(toForm(res.branch));
      setReady(true);
      setMessage({ ok: true, text: res.message });
    } catch (err) {
      setMessage({ ok: false, text: errorText(err) });
    } finally {
      setSaving(false);
    }
  };

  if (!issuer) return <p className="adm-note">Primero guarda los datos del RUC en tu local central, {saved.central}. Después vuelve aquí para poner el número de esta sucursal.</p>;
  return (
    <>
      <Block title="Datos del RUC" text={`Son los de tu local central, ${saved.central}. Allí se cambian.`}>
        <dl className="adm-data">
          <dt>RUC</dt><dd>{issuer.ruc}</dd>
          <dt>Razón social</dt><dd>{issuer.razonSocial}</dd>
          <dt>Firma electrónica</dt><dd>{issuer.hasSignature ? "Cargada en la central" : "Falta subirla en la central"}</dd>
        </dl>
      </Block>
      <form onSubmit={save} data-testid="branch-invoicing">
        <Block title="Numeración de esta sucursal" text="En tu RUC, cada local tiene su número de establecimiento. Si no lo tienes, pídelo a tu contador.">
          {!ready && <p className="adm-note is-bad" style={{ margin: 0 }}>Sin este número la sucursal no puede facturar. Puede vender con nota de venta.</p>}
          <div className="adm-form is-two">
            <Field label="Establecimiento" hint="Por ejemplo 002.">{input("establecimiento", { inputMode: "numeric", maxLength: 3 })}</Field>
            <Field label="Punto de emisión">{input("puntoEmision", { inputMode: "numeric", maxLength: 3 })}</Field>
            <Field label="Número inicial" hint="Si ya facturabas aquí con otro sistema, pon el número que sigue.">{input("startSecuencial", { inputMode: "numeric", maxLength: 9 })}</Field>
            <Field label="Dirección de la sucursal" hint="Como consta en el RUC.">{input("direccion", { maxLength: 190 })}</Field>
          </div>
          {message && <p className={`adm-note ${message.ok ? "is-good" : "is-bad"}`} role="status" style={{ margin: 0 }}>{message.text}</p>}
          {isOwner
            ? <div className="set-actions"><button className="adm-btn is-main" type="submit" disabled={saving}>{saving ? "Guardando..." : "Guardar numeración"}</button></div>
            : <p className="set-note">Solo el dueño cambia estos datos.</p>}
        </Block>
      </form>
    </>
  );
};
