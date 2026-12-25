import React, { useEffect, useState } from "react";
import { FileCheck2, FileWarning } from "lucide-react";
import { apiRequest } from "../utils/api";
import { useLive } from "../hooks/useLive";
import { appConfirm } from "./AppDialogs";
import { BranchInvoicing, type BranchSeries } from "./settings/BranchInvoicing";
import { Block, Field, LoadError, Loading, SwitchRow } from "./settings/parts";

interface Issuer {
  ruc: string;
  razonSocial: string;
  nombreEmpresa: string;
  direccion: string;
  email: string;
  celular: string;
  establecimiento: string;
  puntoEmision: string;
  regimen: string;
  obligadoContabilidad: boolean;
  startSecuencial: string;
  ambiente: number;
  hasSignature: boolean;
  firmaVence: string | null;
}

const emptyIssuer: Issuer = {
  ruc: "",
  razonSocial: "",
  nombreEmpresa: "",
  direccion: "",
  email: "",
  celular: "",
  establecimiento: "001",
  puntoEmision: "001",
  regimen: "REGIMEN GENERAL",
  obligadoContabilidad: false,
  startSecuencial: "1",
  ambiente: 1,
  hasSignature: false,
  firmaVence: null,
};

const REGIMES = [
  ["REGIMEN GENERAL", "Régimen general"],
  ["RIMPE EMPRENDEDOR", "RIMPE emprendedor"],
  ["RIMPE NEGOCIO POPULAR", "RIMPE negocio popular"],
];

const EXPIRES_SOON_MS = 30 * 24 * 60 * 60 * 1000;
const errorText = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

const readFile = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(new Error("No se pudo leer el archivo."));
    reader.readAsDataURL(file);
  });

// Ajustes, Facturación: datos del RUC y firma electrónica. La firma guardada nunca vuelve a la pantalla
export const InvoicingSettings: React.FC = () => {
  const [now] = useState(() => Date.now());
  const [issuer, setIssuer] = useState<Issuer>(emptyIssuer);
  const [branch, setBranch] = useState<BranchSeries | null>(null); // Working in a branch: only its numbers are its own
  const [exists, setExists] = useState(false);
  const [productionAllowed, setProductionAllowed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState("");
  const [fileKey, setFileKey] = useState(0); // Vacía el selector de archivo después de guardar
  const [signatureMessage, setSignatureMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const show = (saved: Issuer) => {
    setIssuer({ ...saved, startSecuencial: String(Number(saved.startSecuencial)) });
    setExists(true);
  };
  // Al subir o quitar la firma no se pisa lo que se está escribiendo en el formulario
  const showSignature = ({ hasSignature, firmaVence }: Issuer) => setIssuer((current) => ({ ...current, hasSignature, firmaVence }));

  const load = () => {
    apiRequest("/billing/issuer")
      .then((res) => {
        if (res.issuer) show(res.issuer);
        setBranch(res.branch);
        setProductionAllowed(res.productionAllowed);
        setLoadError("");
      })
      .catch((err) => setLoadError(errorText(err, "No se pudieron cargar los datos de facturación.")))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);
  // Changed on another device: the signature is shown; what is being written here stays
  useLive({ topics: ["billing"] }, async () => {
    const { issuer: saved } = await apiRequest("/billing/issuer");
    if (saved) showSignature(saved);
  });

  const set = (key: keyof Issuer) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setIssuer((current) => ({ ...current, [key]: event.target.value }));

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const res = await apiRequest("/billing/issuer", { method: "PUT", body: JSON.stringify({ ...issuer, ambiente: Number(issuer.ambiente) }) });
      show(res.issuer);
      setMessage({ ok: true, text: res.message });
    } catch (err) {
      setMessage({ ok: false, text: errorText(err, "No se pudieron guardar los datos.") });
    } finally {
      setSaving(false);
    }
  };

  const saveSignature = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!file) return;
    setSaving(true);
    setSignatureMessage(null);
    try {
      const res = await apiRequest("/billing/issuer/signature", { method: "PUT", body: JSON.stringify({ file: await readFile(file), password }) });
      showSignature(res.issuer);
      setFile(null);
      setFileKey((key) => key + 1);
      setSignatureMessage({ ok: true, text: "Firma guardada. Las facturas que la esperaban se están enviando." });
    } catch (err) {
      setSignatureMessage({ ok: false, text: errorText(err, "No se pudo guardar la firma.") });
    } finally {
      setPassword("");
      setSaving(false);
    }
  };

  const removeSignature = async () => {
    if (!(await appConfirm("¿Quitar la firma? Las facturas nuevas quedarán en espera hasta que subas otra.", "Quitar"))) return;
    try {
      const res = await apiRequest("/billing/issuer/signature", { method: "DELETE" });
      showSignature(res.issuer);
      setSignatureMessage({ ok: true, text: res.message });
    } catch (err) {
      setSignatureMessage({ ok: false, text: errorText(err, "No se pudo quitar la firma.") });
    }
  };

  const notice = (value: { ok: boolean; text: string } | null) =>
    value && <p className={`adm-note ${value.ok ? "is-good" : "is-bad"}`} role="status" style={{ margin: 0 }}>{value.text}</p>;

  if (loading) return <Loading />;
  if (loadError) return <LoadError text={loadError} onRetry={load} />;
  if (branch) return <BranchInvoicing saved={branch} issuer={exists ? issuer : null} />;

  const expires = issuer.firmaVence ? new Date(issuer.firmaVence) : null;
  const expired = !!expires && expires.getTime() <= now;
  const expiresSoon = !!expires && !expired && expires.getTime() - now < EXPIRES_SOON_MS;
  const until = expires?.toLocaleDateString("es-EC", { day: "numeric", month: "long", year: "numeric" });

  return (
    <>
      <form onSubmit={save}>
        <Block title="Datos del RUC" text="Escríbelos tal como constan en tu RUC.">
          <div className="adm-form is-two">
            <Field label="RUC">
              <input className="input-field" required inputMode="numeric" maxLength={13} value={issuer.ruc} onChange={set("ruc")} />
            </Field>
            <Field label="Razón social">
              <input className="input-field" required maxLength={190} value={issuer.razonSocial} onChange={set("razonSocial")} />
            </Field>
            <Field label="Nombre comercial (opcional)">
              <input className="input-field" maxLength={190} value={issuer.nombreEmpresa} onChange={set("nombreEmpresa")} />
            </Field>
            <Field label="Régimen">
              <select className="input-field" value={issuer.regimen} onChange={set("regimen")}>
                {REGIMES.map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </Field>
            <Field label="Dirección" wide>
              <input className="input-field" required maxLength={190} value={issuer.direccion} onChange={set("direccion")} />
            </Field>
            <Field label="Correo" hint="Aquí avisamos si una factura tiene un problema.">
              <input className="input-field" required type="email" maxLength={190} value={issuer.email} onChange={set("email")} />
            </Field>
            <Field label="Celular">
              <input className="input-field" required inputMode="tel" maxLength={20} value={issuer.celular} onChange={set("celular")} />
            </Field>
          </div>
          <SwitchRow title="Obligado a llevar contabilidad" checked={issuer.obligadoContabilidad} onChange={(obligadoContabilidad) => setIssuer((current) => ({ ...current, obligadoContabilidad }))} />
        </Block>
        <Block title="Numeración" text="Los tres números que forman cada factura: 001-001-000000001.">
          <div className="adm-form is-two">
            <Field label="Establecimiento">
              <input className="input-field" required inputMode="numeric" maxLength={3} value={issuer.establecimiento} onChange={set("establecimiento")} />
            </Field>
            <Field label="Punto de emisión">
              <input className="input-field" required inputMode="numeric" maxLength={3} value={issuer.puntoEmision} onChange={set("puntoEmision")} />
            </Field>
            <Field label="Número inicial" hint="Si ya facturabas con otro sistema, pon el número que sigue.">
              <input className="input-field" required inputMode="numeric" maxLength={9} value={issuer.startSecuencial} onChange={set("startSecuencial")} />
            </Field>
            <Field label="Ambiente del SRI" hint={Number(issuer.ambiente) !== 2 ? "Las facturas de prueba no tienen validez tributaria." : undefined}>
              <select className="input-field" disabled={!productionAllowed} value={issuer.ambiente} onChange={set("ambiente")}>
                <option value={1}>Pruebas</option>
                {productionAllowed && <option value={2}>Producción</option>}
              </select>
            </Field>
          </div>
          {notice(message)}
          <div className="set-actions">
            <button className="adm-btn is-main" type="submit" disabled={saving}>{saving ? "Guardando..." : "Guardar datos"}</button>
          </div>
        </Block>
      </form>

      <form onSubmit={saveSignature} autoComplete="off" style={{ borderTop: "1px solid var(--po-line)", paddingTop: 22 }}>
        <Block title="Firma electrónica" text="Se guarda cifrada y no se vuelve a mostrar.">
          <p className={`adm-note ${issuer.hasSignature && !expired ? (expiresSoon ? "" : "is-good") : "is-bad"}`} style={{ margin: 0, justifyContent: "flex-start" }}>
            {issuer.hasSignature && !expired ? <FileCheck2 size={18} aria-hidden="true" /> : <FileWarning size={18} aria-hidden="true" />}
            <span>
              {!issuer.hasSignature
                ? "Todavía no hay firma. Sin ella, las facturas quedan en espera."
                : expired
                  ? `La firma venció el ${until}.`
                  : `Firma cargada${until ? `. Vence el ${until}` : ""}.${expiresSoon ? " Renuévala pronto." : ""}`}
            </span>
          </p>
          {exists ? (
            <>
              <div className="adm-form is-two">
                <Field label="Archivo .p12 o .pfx">
                  <input key={fileKey} className="input-field" style={{ padding: "9px 12px" }} type="file" accept=".p12,.pfx" required onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
                </Field>
                <Field label="Clave de la firma">
                  <input className="input-field" type="password" autoComplete="new-password" required maxLength={100} value={password} onChange={(event) => setPassword(event.target.value)} />
                </Field>
              </div>
              {notice(signatureMessage)}
              <div className="set-actions">
                <button className="adm-btn is-dark" type="submit" disabled={saving}>{issuer.hasSignature ? "Cambiar firma" : "Guardar firma"}</button>
                {issuer.hasSignature && <button className="adm-btn is-danger" type="button" disabled={saving} onClick={removeSignature}>Quitar firma</button>}
              </div>
            </>
          ) : (
            <p className="set-note">Primero guarda los datos del RUC.</p>
          )}
        </Block>
      </form>
    </>
  );
};
