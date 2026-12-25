import React from "react";
import { Trash2 } from "lucide-react";
import type { ChoiceList, GroupDraft } from "../utils/dishOptions";
import "../styles/dish-options.css";

interface DishGroupsEditorProps {
  groups: GroupDraft[];
  portions: { id: number; name: string }[];
  // Lists of the restaurant to choose from: varieties, drinks
  lists: ChoiceList[];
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
export const DishGroupsEditor: React.FC<DishGroupsEditorProps> = ({ groups, portions, lists, copyFrom, onChange }) => {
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

  const listGroup = (list: ChoiceList): GroupDraft => ({ name: list.name.slice(0, 30), required: true, max: 1, choices: [], listId: list.id });
  // "20 bocados" already says how many it brings
  const guessUnits = (name: string) => /\d+/.exec(name)?.[0] ?? "";
  const shareOut = (index: number, on: boolean) =>
    patch(index, on ? { step: 5, unitName: "bocados", different: true, portions: undefined, sizes: portions.map(({ id, name }) => ({ portion: id, units: guessUnits(name), max: "1" })) } : { step: undefined, unitName: undefined, different: undefined, sizes: undefined });
  const patchSize = (index: number, portion: number, change: { units?: string; max?: string }) => {
    const sizes = groups[index].sizes ?? [];
    const size = { portion, units: "", max: "1", ...sizes.find((entry) => entry.portion === portion), ...change };
    patch(index, { sizes: [...sizes.filter((entry) => entry.portion !== portion), size] });
  };
  const countOf = (group: GroupDraft) => (group.listId ? listOf(group)?.choices.length ?? 0 : group.choices.length);
  const listOf = (group: GroupDraft) => lists.find((list) => list.id === group.listId);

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
          {group.listId && (
            <div className="dge-set">
              <span>Se elige de tu lista <strong>{listOf(group)?.name ?? "(borrada)"}</strong>{listOf(group) && `, con ${listOf(group)!.choices.length} opciones`}.</span>
              <label>
                <input type="checkbox" checked={!!group.sizes} onChange={(e) => shareOut(index, e.target.checked)} />
                Trae varios bocados y el cliente los reparte
              </label>
            </div>
          )}
          {group.sizes && (
            <>
              <div className="dge-set">
                <label>
                  Se reparten
                  <input type="text" className="input-field dge-unit" aria-label="Qué se reparte" maxLength={15} value={group.unitName ?? ""} onChange={(e) => patch(index, { unitName: e.target.value })} />
                </label>
                <label>
                  de
                  <input type="text" inputMode="numeric" className="input-field dge-num" aria-label="De cuántos en cuántos" maxLength={2} value={group.step || ""} onChange={(e) => patch(index, { step: Number(e.target.value.replace(/\D/g, "")) })} />
                  en {group.step || "…"}
                </label>
                <label>
                  <input type="checkbox" checked={!!group.different} onChange={(e) => patch(index, { different: e.target.checked || undefined })} />
                  Debe elegir todas las que caben. Solo lo que sobra se repite
                </label>
              </div>
              {portions.map((portion) => {
                const size = group.sizes?.find((entry) => entry.portion === portion.id);
                return (
                  <div key={portion.id} className="dge-size" role="group" aria-label={portion.name}>
                    <strong>{portion.name}</strong>
                    <label>trae <input type="text" inputMode="numeric" className="input-field dge-num" aria-label={`Cuántos trae ${portion.name}`} maxLength={3} value={size?.units ?? ""} onChange={(e) => patchSize(index, portion.id, { units: e.target.value.replace(/\D/g, "") })} /></label>
                    <label>{group.different ? "se eligen" : "hasta"} <input type="text" inputMode="numeric" className="input-field dge-num" aria-label={`Cuántas opciones como máximo en ${portion.name}`} maxLength={2} value={size?.max ?? ""} onChange={(e) => patchSize(index, portion.id, { max: e.target.value.replace(/\D/g, "") })} /> distintas</label>
                  </div>
                );
              })}
            </>
          )}
          {!group.sizes && <div className="dge-set">
            <label>
              <input type="checkbox" checked={group.required} onChange={(e) => patch(index, { required: e.target.checked })} />
              Es obligatorio elegir
            </label>
            <label>
              Puede elegir
              <select value={Math.min(group.max, Math.max(countOf(group), 1))} onChange={(e) => patch(index, { max: Number(e.target.value) })}>
                {Array.from({ length: Math.min(countOf(group), 20) }, (_, i) => <option key={i} value={i + 1}>{i === 0 ? "solo 1" : `hasta ${i + 1}`}</option>)}
                {countOf(group) === 0 && <option value={1}>solo 1</option>}
              </select>
            </label>
          </div>}
          {!group.sizes && portions.length > 1 && (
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
          {!group.listId && group.choices.length < 20 && (
            <button type="button" className="dge-more" onClick={() => patch(index, { choices: [...group.choices, emptyChoice] })}>Agregar opción</button>
          )}
        </div>
      ))}

      {groups.length < 8 && (
        <div className="dge-adds">
          {lists.map((list) => (
            <button key={list.id} type="button" onClick={() => onChange([...groups, listGroup(list)])}>+ De tu lista {list.name}</button>
          ))}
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
