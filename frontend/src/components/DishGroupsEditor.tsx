import React from "react";
import { Trash2 } from "lucide-react";
import type { GroupDraft } from "../utils/dishOptions";
import "../styles/dish-options.css";

interface DishGroupsEditorProps {
  groups: GroupDraft[];
  portions: { id: number; name: string }[];
  // Other dishes that already have options, to copy them
  copyFrom: { id: number; name: string; groups: GroupDraft[] }[];
  onChange: (groups: GroupDraft[]) => void;
}

const emptyChoice = { name: "", price: "" };
const STARTERS: { label: string; group: GroupDraft }[] = [
  { label: "Ingredientes", group: { name: "Ingredientes", required: false, max: 3, choices: [emptyChoice, emptyChoice, emptyChoice] } },
  { label: "Tipo de fréjol", group: { name: "Tipo de fréjol", required: true, max: 1, choices: [emptyChoice, emptyChoice] } },
  { label: "Bebida", group: { name: "Bebida", required: true, max: 1, choices: [emptyChoice, emptyChoice, emptyChoice] } },
  { label: "Otro grupo", group: { name: "", required: true, max: 1, choices: [emptyChoice, emptyChoice] } },
];

// What the customer must or can choose in a dish
export const DishGroupsEditor: React.FC<DishGroupsEditorProps> = ({ groups, portions, copyFrom, onChange }) => {
  const patch = (index: number, change: Partial<GroupDraft>) => onChange(groups.map((group, i) => (i === index ? { ...group, ...change } : group)));
  const patchChoice = (index: number, choiceIndex: number, change: Partial<GroupDraft["choices"][number]>) =>
    patch(index, { choices: groups[index].choices.map((choice, i) => (i === choiceIndex ? { ...choice, ...change } : choice)) });

  const togglePortion = (index: number, id: number) => {
    const all = portions.map((portion) => portion.id);
    const current = groups[index].portions ?? all;
    const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
    if (next.length === 0) return;
    patch(index, { portions: next.length === all.length ? undefined : next });
  };

  return (
    <fieldset className="dge">
      <legend>Lo que el cliente elige</legend>
      <p>Por ejemplo los ingredientes de la pizza, el tipo de fréjol o la bebida. Si una opción cuesta más, escribe cuánto se suma.</p>

      {groups.map((group, index) => (
        <div key={index} className="dge-group">
          <div className="dge-row">
            <input
              type="text"
              className="input-field dge-name"
              aria-label="Nombre del grupo"
              placeholder="Nombre: Bebida, Salsa…"
              maxLength={30}
              value={group.name}
              onChange={(e) => patch(index, { name: e.target.value })}
            />
            <button type="button" className="dge-del" onClick={() => onChange(groups.filter((_, i) => i !== index))} aria-label={`Quitar el grupo ${group.name || index + 1}`}><Trash2 size={18} /></button>
          </div>
          <div className="dge-set">
            <label>
              <input type="checkbox" checked={group.required} onChange={(e) => patch(index, { required: e.target.checked })} />
              Es obligatorio elegir
            </label>
            <label>
              Puede elegir
              <select value={Math.min(group.max, Math.max(group.choices.length, 1))} onChange={(e) => patch(index, { max: Number(e.target.value) })}>
                {group.choices.map((_, i) => <option key={i} value={i + 1}>{i === 0 ? "solo 1" : `hasta ${i + 1}`}</option>)}
                {group.choices.length === 0 && <option value={1}>solo 1</option>}
              </select>
            </label>
          </div>
          {portions.length > 1 && (
            <div className="dge-set" role="group" aria-label={`Porciones con ${group.name || "este grupo"}`}>
              <span>En:</span>
              {portions.map((portion) => (
                <label key={portion.id}>
                  <input type="checkbox" checked={!group.portions || group.portions.includes(portion.id)} onChange={() => togglePortion(index, portion.id)} />
                  {portion.name}
                </label>
              ))}
            </div>
          )}
          {group.choices.map((choice, i) => (
            <div key={i} className="dge-row">
              <input type="text" className="input-field dge-name" aria-label={`Opción ${i + 1} de ${group.name}`} placeholder={`Opción ${i + 1}`} maxLength={30} value={choice.name} onChange={(e) => patchChoice(index, i, { name: e.target.value })} />
              <input type="text" inputMode="decimal" className="input-field dge-price" aria-label={`Precio extra de ${choice.name || `la opción ${i + 1}`}`} placeholder="+ $0.00" maxLength={6} value={choice.price} onChange={(e) => patchChoice(index, i, { price: e.target.value })} />
              <button type="button" className="dge-del" onClick={() => patch(index, { choices: group.choices.filter((_, k) => k !== i) })} aria-label={`Quitar ${choice.name || `la opción ${i + 1}`}`}><Trash2 size={18} /></button>
            </div>
          ))}
          {group.choices.length < 20 && (
            <button type="button" className="dge-more" onClick={() => patch(index, { choices: [...group.choices, emptyChoice] })}>Agregar opción</button>
          )}
        </div>
      ))}

      {groups.length < 8 && (
        <div className="dge-adds">
          {STARTERS.filter(({ group }) => !group.name || !groups.some((g) => g.name === group.name)).map(({ label, group }) => (
            <button key={label} type="button" onClick={() => onChange([...groups, group])}>+ {label}</button>
          ))}
          {groups.length === 0 && copyFrom.length > 0 && (
            <select value="" aria-label="Copiar las opciones de otro plato" onChange={(e) => onChange(copyFrom.find((dish) => dish.id === Number(e.target.value))?.groups ?? [])}>
              <option value="">Copiar de otro plato…</option>
              {copyFrom.map((dish) => <option key={dish.id} value={dish.id}>{dish.name}</option>)}
            </select>
          )}
        </div>
      )}
    </fieldset>
  );
};
