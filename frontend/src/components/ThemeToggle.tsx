import React from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { useThemePref, type ThemePref } from "../utils/theme";

const OPTIONS: { id: ThemePref; label: string; Icon: typeof Sun }[] = [
  { id: "system", label: "Sistema", Icon: Monitor },
  { id: "light", label: "Claro", Icon: Sun },
  { id: "dark", label: "Oscuro", Icon: Moon },
];

// Selector de tema (Sistema / Claro / Oscuro) en tres botones; va en el menu lateral
export const ThemeToggle: React.FC = () => {
  const [pref, setPref] = useThemePref();
  return (
    <div className="theme-toggle" role="radiogroup" aria-label="Tema de la pantalla">
      {OPTIONS.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={pref === id}
          title={label}
          className={`theme-toggle-btn${pref === id ? " is-on" : ""}`}
          onClick={() => setPref(id)}
        >
          <Icon size={15} aria-hidden="true" />
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
};
