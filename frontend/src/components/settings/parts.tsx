import React, { useState } from "react";
import { ChevronDown, ImageIcon, Upload } from "lucide-react";
import { shrinkImage } from "../../utils/image";
import { errorText } from "../../utils/useLoad";

// Pieces shared by the sections of Ajustes

export const Block: React.FC<{ title: string; text?: React.ReactNode; children: React.ReactNode }> = ({ title, text, children }) => (
  <section className="set-block">
    <div className="set-block-text">
      <h2>{title}</h2>
      {text && <p>{text}</p>}
    </div>
    <div className="set-block-body">{children}</div>
  </section>
);

export const Field: React.FC<{ label: string; hint?: React.ReactNode; wide?: boolean; children: React.ReactNode }> = ({ label, hint, wide, children }) => (
  <label className={`adm-field${wide ? " is-wide" : ""}`}>
    {label}
    {children}
    {hint && <small>{hint}</small>}
  </label>
);

export const SwitchRow: React.FC<{ title: string; text?: string; checked: boolean; onChange: (value: boolean) => void }> = ({ title, text, checked, onChange }) => (
  <label className="set-switch">
    <span>
      <strong>{title}</strong>
      {text && <small>{text}</small>}
    </span>
    <input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
  </label>
);

export const LoadError: React.FC<{ text: string; onRetry: () => void }> = ({ text, onRetry }) => (
  <div className="adm-note is-bad" role="alert">
    <span>{text}</span>
    <button type="button" className="adm-btn" onClick={onRetry}>Reintentar</button>
  </div>
);

export const Loading = () => <p className="adm-empty" role="status">Cargando...</p>;

// Buttons of a window: delete apart on the left, then cancel and save
export const ModalFoot: React.FC<{ saving?: boolean; label?: string; onCancel: () => void; onDelete?: () => void }> = ({ saving, label = "Guardar", onCancel, onDelete }) => (
  <div className="adm-modal-foot">
    {onDelete && <button type="button" className="adm-btn is-danger set-delete" disabled={saving} onClick={onDelete}>Eliminar</button>}
    <button type="button" className="adm-btn" onClick={onCancel}>Cancelar</button>
    <button type="submit" className="adm-btn is-main" disabled={saving}>{saving ? "Guardando..." : label}</button>
  </div>
);

export const PhotoField: React.FC<{
  label: string;
  value: string;
  maxSide: number;
  cover?: boolean;
  allowLink?: boolean;
  inherited?: string | null; // The one of the central, shown while the branch does not have its own
  onChange: (value: string) => void;
}> = ({ label, value, maxSide, cover, allowLink, inherited, onChange }) => {
  const [busy, setBusy] = useState(false);
  const pick = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setBusy(true);
    try {
      // A phone photo weighs several MB: it is made smaller before saving it
      onChange(await shrinkImage(file, maxSide));
    } catch (err) {
      alert(errorText(err, "No se pudo usar esa imagen."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="adm-field">
      <span>{label}</span>
      <div className="set-photo">
        <div className={`set-photo-view${cover ? " is-cover" : ""}`}>
          {value || inherited ? <img src={value || inherited || ""} alt={label} /> : <ImageIcon size={24} aria-hidden="true" />}
        </div>
        <div className="set-actions">
          <span className="adm-btn set-file">
            <Upload size={17} aria-hidden="true" /> {busy ? "Preparando..." : value ? "Cambiar foto" : "Subir foto"}
            <input type="file" accept="image/*" aria-label={`Subir ${label.toLowerCase()}`} disabled={busy} onChange={pick} />
          </span>
          {value && <button type="button" className="adm-btn is-danger" onClick={() => onChange("")}>Quitar</button>}
        </div>
      </div>
      {inherited && <small>{value ? "Si la quitas, vuelve la de la central." : "Es la de la central. Sube otra si quieres cambiarla aquí."}</small>}
      {allowLink && (
        <details className="adm-more">
          <summary>Usar un enlace de internet <ChevronDown size={16} aria-hidden="true" /></summary>
          <input className="input-field" type="url" placeholder="https://" aria-label={`Enlace de ${label.toLowerCase()}`} value={value.startsWith("http") ? value : ""} onChange={(e) => onChange(e.target.value.trim())} />
        </details>
      )}
    </div>
  );
};
