import React, { useEffect, useState } from "react";
import { FileCheck2, FileWarning } from "lucide-react";
import { apiRequest } from "../utils/api";
import { appConfirm } from "./AppDialogs";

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
const field = { width: "100%", boxSizing: "border-box" as const, padding: "10px 12px" };
const labelStyle = { fontSize: "13px", fontWeight: 500 };
const hint = { display: "block", fontSize: "13px", fontWeight: 400, color: "var(--text-secondary)", marginTop: "4px" };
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

  useEffect(() => {
    apiRequest("/billing/issuer")
      .then((res) => {
        if (res.issuer) show(res.issuer);
        setProductionAllowed(res.productionAllowed);
      })
      .catch((err) => setLoadError(errorText(err, "No se pudieron cargar los datos de facturación.")))
      .finally(() => setLoading(false));
  }, []);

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
    value && (
      <p role="status" style={{ gridColumn: "1 / -1", margin: 0, fontSize: "14px", fontWeight: 500, color: value.ok ? "var(--success)" : "var(--brand-red)" }}>
        {value.text}
      </p>
    );

  if (loading) return <p style={{ color: "var(--text-secondary)" }}>Cargando datos de facturación...</p>;
  if (loadError) return <p role="alert" style={{ color: "var(--brand-red)" }}>{loadError}</p>;

  const expires = issuer.firmaVence ? new Date(issuer.firmaVence) : null;
  const expired = !!expires && expires.getTime() <= now;
  const expiresSoon = !!expires && !expired && expires.getTime() - now < EXPIRES_SOON_MS;
  const grid = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", gap: "14px" };
  const card = { padding: "clamp(16px, 3vw, 25px)", borderRadius: "var(--radius-lg)" };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "25px" }} className="animate-fade-in">
      <form onSubmit={save} className="glass-card" style={card}>
        <h3 style={{ fontSize: "16px", margin: 0, fontWeight: 600 }}>Datos de facturación</h3>
        <p style={{ fontSize: "13px", color: "var(--text-secondary)", margin: "4px 0 16px" }}>Escríbelos tal como constan en tu RUC.</p>
        <div style={grid}>
          <label style={labelStyle}>
            RUC
            <input className="input-field" style={field} required inputMode="numeric" maxLength={13} value={issuer.ruc} onChange={set("ruc")} />
          </label>
          <label style={labelStyle}>
            Razón social
            <input className="input-field" style={field} required maxLength={190} value={issuer.razonSocial} onChange={set("razonSocial")} />
          </label>
          <label style={labelStyle}>
            Nombre comercial (opcional)
            <input className="input-field" style={field} maxLength={190} value={issuer.nombreEmpresa} onChange={set("nombreEmpresa")} />
          </label>
          <label style={labelStyle}>
            Dirección
            <input className="input-field" style={field} required maxLength={190} value={issuer.direccion} onChange={set("direccion")} />
          </label>
          <label style={labelStyle}>
            Correo
            <input className="input-field" style={field} required type="email" maxLength={190} value={issuer.email} onChange={set("email")} />
            <span style={hint}>Aquí avisamos si una factura tiene un problema.</span>
          </label>
          <label style={labelStyle}>
            Celular
            <input className="input-field" style={field} required inputMode="tel" maxLength={20} value={issuer.celular} onChange={set("celular")} />
          </label>
          <label style={labelStyle}>
            Régimen
            <select className="input-field" style={field} value={issuer.regimen} onChange={set("regimen")}>
              {REGIMES.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
          <label style={labelStyle}>
            Establecimiento
            <input className="input-field" style={field} required inputMode="numeric" maxLength={3} value={issuer.establecimiento} onChange={set("establecimiento")} />
          </label>
          <label style={labelStyle}>
            Punto de emisión
            <input className="input-field" style={field} required inputMode="numeric" maxLength={3} value={issuer.puntoEmision} onChange={set("puntoEmision")} />
          </label>
          <label style={labelStyle}>
            Número inicial
            <input className="input-field" style={field} required inputMode="numeric" maxLength={9} value={issuer.startSecuencial} onChange={set("startSecuencial")} />
            <span style={hint}>Si ya facturabas con otro sistema, pon el número que sigue.</span>
          </label>
          <label style={labelStyle}>
            Ambiente del SRI
            <select className="input-field" style={field} disabled={!productionAllowed} value={issuer.ambiente} onChange={set("ambiente")}>
              <option value={1}>Pruebas</option>
              {productionAllowed && <option value={2}>Producción</option>}
            </select>
            {Number(issuer.ambiente) !== 2 && <span style={hint}>Las facturas de prueba no tienen validez tributaria.</span>}
          </label>
          <label style={{ ...labelStyle, display: "flex", alignItems: "center", gap: "8px" }}>
            <input
              type="checkbox"
              checked={issuer.obligadoContabilidad}
              onChange={(event) => setIssuer((current) => ({ ...current, obligadoContabilidad: event.target.checked }))}
            />
            Obligado a llevar contabilidad
          </label>
          {notice(message)}
          <div style={{ gridColumn: "1 / -1" }}>
            <button className="glow-btn" type="submit" disabled={saving}>{saving ? "Guardando..." : "Guardar datos"}</button>
          </div>
        </div>
      </form>

      <form onSubmit={saveSignature} className="glass-card" style={card} autoComplete="off">
        <h3 style={{ fontSize: "16px", margin: 0, fontWeight: 600 }}>Firma electrónica</h3>
        <p style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px", margin: "10px 0 16px" }}>
          {issuer.hasSignature && !expired ? <FileCheck2 size={18} aria-hidden="true" /> : <FileWarning size={18} aria-hidden="true" />}
          <span>
            {!issuer.hasSignature
              ? "Todavía no hay firma. Sin ella, las facturas quedan en espera."
              : `${expired ? "La firma venció" : "Firma cargada"}${expires ? `${expired ? " el" : ". Vence el"} ${expires.toLocaleDateString("es-EC", { day: "numeric", month: "long", year: "numeric" })}` : ""}.`}
            {expiresSoon && <strong> Renuévala pronto.</strong>}
          </span>
        </p>
        <div style={grid}>
          <label style={labelStyle}>
            Archivo .p12 o .pfx
            <input key={fileKey} className="input-field" style={field} type="file" accept=".p12,.pfx" required disabled={!exists} onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
          </label>
          <label style={labelStyle}>
            Clave de la firma
            <input className="input-field" style={field} type="password" autoComplete="new-password" required disabled={!exists} maxLength={100} value={password} onChange={(event) => setPassword(event.target.value)} />
            <span style={hint}>Se guardan cifrados y no se vuelven a mostrar.</span>
          </label>
          {notice(signatureMessage)}
          {!exists && <p style={{ gridColumn: "1 / -1", margin: 0, fontSize: "14px", color: "var(--text-secondary)" }}>Primero guarda los datos de facturación.</p>}
          <div style={{ gridColumn: "1 / -1", display: "flex", gap: "10px", flexWrap: "wrap" }}>
            <button className="glow-btn" type="submit" disabled={saving || !exists}>{issuer.hasSignature ? "Cambiar firma" : "Guardar firma"}</button>
            {issuer.hasSignature && <button className="secondary-btn" type="button" disabled={saving} onClick={removeSignature}>Quitar firma</button>}
          </div>
        </div>
      </form>
    </div>
  );
};
