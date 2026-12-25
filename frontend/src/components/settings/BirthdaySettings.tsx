import React from "react";
import { apiRequest } from "../../utils/api";
import { ORDER_KINDS, type GiftRules } from "../../utils/birthdayGift";
import { useLoad } from "../../utils/useLoad";
import { Block, Field, LoadError, SwitchRow } from "./parts";
import "../../styles/dish-options.css";

interface Category {
  id: number;
  name: string;
  items: { name: string; adultsOnly?: boolean; isActive?: boolean; variants: { id: number; name: string }[] }[];
}
const loadMenu = async (): Promise<Category[]> => (await apiRequest("/menu/categories")).categories || [];
const DAYS = Array.from({ length: 16 }, (_, days) => days);
const daysText = (days: number) => (days === 0 ? "Ninguno" : days === 1 ? "1 día" : `${days} días`);

// The owner decides what is given and when. It is the same in all the places of the brand
export const BirthdaySettings: React.FC<{ rules: GiftRules; onChange: (rules: GiftRules) => void }> = ({ rules, onChange }) => {
  const { data, error, reload } = useLoad(loadMenu, ["menu"]);
  const set = (change: Partial<GiftRules>) => onChange({ ...rules, ...change });
  const dishes = (data ?? []).map((category) => ({ ...category, items: category.items.filter((item) => !item.adultsOnly && item.isActive !== false && item.variants.length > 0) })).filter((category) => category.items.length > 0);
  const isGone = !!data && rules.portion > 0 && !dishes.some((category) => category.items.some((item) => item.variants.some((variant) => variant.id === rules.portion)));

  return (
    <Block title="Regalo de cumpleaños" text="Una vez al año, el cliente recibe algo gratis con su pedido. Vale en todos tus locales.">
      <SwitchRow title="Regalar algo por el cumpleaños" text="Lo ven los clientes con cuenta que guardaron su fecha de nacimiento." checked={rules.on} onChange={(on) => set({ on })} />
      {rules.on && (error ? <LoadError text={error} onRetry={reload} /> : (
        <>
          <Field label="Qué regalas" hint={isGone ? <b className="menu-warn">Ese plato ya no está en tu carta. Elige otro.</b> : "Un plato de tu carta. Si no quieres regalar uno completo, crea una presentación pequeña en Menú."}>
            <select className="input-field" value={isGone ? 0 : rules.portion} onChange={(e) => set({ portion: Number(e.target.value) })}>
              <option value={0}>{data ? "Elige un plato" : "Cargando..."}</option>
              {dishes.map((category) => (
                <optgroup key={category.id} label={category.name}>
                  {category.items.flatMap((item) => item.variants.map((variant) => <option key={variant.id} value={variant.id}>{item.name}{variant.name !== "Unidad" && ` (${variant.name})`}</option>))}
                </optgroup>
              ))}
            </select>
          </Field>
          <div className="dge-when">
            <Field label="Días antes">
              <select className="input-field" value={rules.daysBefore} onChange={(e) => set({ daysBefore: Number(e.target.value) })}>{DAYS.map((days) => <option key={days} value={days}>{daysText(days)}</option>)}</select>
            </Field>
            <Field label="Días después">
              <select className="input-field" value={rules.daysAfter} onChange={(e) => set({ daysAfter: Number(e.target.value) })}>{DAYS.map((days) => <option key={days} value={days}>{daysText(days)}</option>)}</select>
            </Field>
            <Field label="Compra mínima ($)">
              <input type="number" inputMode="decimal" min={0} max={500} step="0.01" className="input-field" value={rules.minOrder || ""} placeholder="Sin mínimo" onChange={(e) => set({ minOrder: Number(e.target.value) || 0 })} />
            </Field>
          </div>
          <div className="adm-field" role="group" aria-label="En qué pedidos vale">
            <span>En qué pedidos vale</span>
            <div className="set-picks">
              {ORDER_KINDS.map(([kind, name]) => (
                <button key={kind} type="button" className="set-pick" aria-pressed={rules.types.includes(kind)} onClick={() => set({ types: rules.types.includes(kind) ? rules.types.filter((type) => type !== kind) : [...rules.types, kind] })}>{name}</button>
              ))}
            </div>
          </div>
          <SwitchRow title="Todo es gratis en el regalo" text="Apagado, las opciones con precio extra se cobran aunque sean del regalo." checked={rules.freeExtras} onChange={(freeExtras) => set({ freeExtras })} />
        </>
      ))}
    </Block>
  );
};
