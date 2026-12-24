import React from "react";
import { Globe, Shield } from "lucide-react";
import { COUNTRIES, countryName, type IdentityDraft } from "../../utils/identity";
import { Field } from "./AuthField";
import "../../styles/auth.css";

const byName = COUNTRIES.map((code) => ({ code, name: countryName(code) })).sort((a, b) => a.name.localeCompare(b.name, "es"));

// The ID that makes an account belong to one person: cédula, or passport for people from another country
export const IdentityFields: React.FC<{ value: IdentityDraft; onChange: (value: IdentityDraft) => void }> = ({ value, onChange }) => (
  <>
    <div className="au-chips is-two" role="radiogroup" aria-label="Documento">
      {([["cedula", "Cédula"], ["passport", "Pasaporte"]] as const).map(([kind, label]) => (
        <button key={kind} type="button" role="radio" aria-checked={value.kind === kind} className={`au-chip${value.kind === kind ? " is-selected" : ""}`} onClick={() => onChange({ kind, number: "", country: "" })}>
          {label}
        </button>
      ))}
    </div>
    {value.kind === "cedula" ? (
      <Field label="Número de cédula" icon={Shield} hint="10 números, sin guion.">
        <input className="au-input" inputMode="numeric" autoComplete="off" placeholder="Ej. 1104567890" maxLength={10} value={value.number} onChange={(e) => onChange({ ...value, number: e.target.value.replace(/\D/g, "") })} />
      </Field>
    ) : (
      <>
        <Field label="País del pasaporte" icon={Globe}>
          <select className="au-input" value={value.country} onChange={(e) => onChange({ ...value, country: e.target.value })}>
            <option value="">Elige el país</option>
            {byName.map((country) => <option key={country.code} value={country.code}>{country.name}</option>)}
          </select>
        </Field>
        <Field label="Número de pasaporte" icon={Shield} hint="Si tienes cédula ecuatoriana, usa la cédula.">
          <input className="au-input" autoComplete="off" autoCapitalize="characters" placeholder="Ej. AB123456" maxLength={18} value={value.number} onChange={(e) => onChange({ ...value, number: e.target.value.toUpperCase().replace(/[^A-Z0-9 .-]/g, "") })} />
        </Field>
      </>
    )}
  </>
);
