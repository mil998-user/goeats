import React from "react";
import { useBranches } from "../../hooks/useBranches";
import { useAuth } from "../../context/AuthContext";
import { Field } from "../settings/parts";

// When and where a dish is sold. Nothing written: always, in every place
export interface SaleRules {
  days?: number[];
  from?: string;
  until?: string;
  endsOn?: string;
  places?: number[];
}

const WEEK = [[1, "Lunes"], [2, "Martes"], [3, "Miércoles"], [4, "Jueves"], [5, "Viernes"], [6, "Sábado"], [0, "Domingo"]] as const;

export function readSaleRules(raw: string | null | undefined): SaleRules {
  try {
    return JSON.parse(raw || "{}") || {};
  } catch {
    return {};
  }
}
const toggle = (list: number[], id: number) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

export const SaleRulesEditor: React.FC<{ rules: SaleRules; onChange: (rules: SaleRules) => void }> = ({ rules, onChange }) => {
  const { user } = useAuth();
  const { branches } = useBranches(user?.role === "RESTAURANT_OWNER" ? user.id : undefined);
  const set = (change: Partial<SaleRules>) => onChange({ ...rules, ...change });
  const days = rules.days ?? WEEK.map(([day]) => day);
  const places = rules.places ?? (branches ?? []).map((branch) => branch.id);

  return (
    <fieldset className="dge">
      <legend>Cuándo y dónde se vende</legend>
      <p>Fuera de estos días y horas el plato se ve en la carta con un aviso, y nadie lo puede pedir. Déjalo así si se vende siempre.</p>
      <div className="set-picks" role="group" aria-label="Días en que se vende">
        {WEEK.map(([day, name]) => (
          <button key={day} type="button" className="set-pick" aria-pressed={days.includes(day)} onClick={() => set({ days: toggle(days, day) })}>{name}</button>
        ))}
      </div>
      <div className="dge-when">
        <Field label="Desde (opcional)"><input type="time" className="input-field" value={rules.from ?? ""} onChange={(e) => set({ from: e.target.value })} /></Field>
        <Field label="Hasta (opcional)"><input type="time" className="input-field" value={rules.until ?? ""} onChange={(e) => set({ until: e.target.value })} /></Field>
        <Field label="Último día (opcional)"><input type="date" className="input-field" value={rules.endsOn ?? ""} onChange={(e) => set({ endsOn: e.target.value })} /></Field>
      </div>
      {branches && branches.length > 1 && (
        <div className="adm-field" role="group" aria-label="Locales que lo venden">
          <span>Locales que lo venden</span>
          <div className="set-picks">
            {branches.map((branch) => (
              <button key={branch.id} type="button" className="set-pick" aria-pressed={places.includes(branch.id)} onClick={() => set({ places: toggle(places, branch.id) })}>{branch.name}</button>
            ))}
          </div>
        </div>
      )}
    </fieldset>
  );
};
