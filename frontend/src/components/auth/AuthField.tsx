import React, { useState } from "react";
import { Eye, EyeOff, Lock } from "lucide-react";

interface FieldProps {
  label: string;
  icon: React.ElementType;
  hint?: string;
  children: React.ReactNode;
}

// Field with an icon on the left; the input itself is passed as the child
export const Field: React.FC<FieldProps> = ({ label, icon: Icon, hint, children }) => (
  <label className="au-field">
    <span className="au-label">{label}</span>
    <span className="au-input-wrap">
      <Icon size={18} className="au-input-icon" aria-hidden="true" />
      {children}
    </span>
    {hint && <small className="au-hint">{hint}</small>}
  </label>
);

interface PasswordFieldProps {
  label?: string;
  placeholder?: string;
  hint?: string;
  autoComplete: string;
  value: string;
  onChange: (value: string) => void;
}

export const PasswordField: React.FC<PasswordFieldProps> = ({
  label = "Contraseña",
  placeholder = "Tu contraseña",
  hint,
  autoComplete,
  value,
  onChange,
}) => {
  const [visible, setVisible] = useState(false);
  return (
    <Field label={label} icon={Lock} hint={hint}>
      <input
        type={visible ? "text" : "password"}
        className="au-input au-input-pass"
        placeholder={placeholder}
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      <button
        type="button"
        className="au-eye"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Ocultar contraseña" : "Ver contraseña"}
      >
        {visible ? <EyeOff size={18} /> : <Eye size={18} />}
      </button>
    </Field>
  );
};
