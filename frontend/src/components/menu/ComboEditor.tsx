import React from "react";
import { Trash2 } from "lucide-react";
import type { ChoiceList, DishInclude } from "../../utils/dishOptions";

export interface Includable {
  id: number; // the portion
  name: string;
  category: string;
}
export type IncludeDraft = Omit<DishInclude, "quantity"> & { quantity: string };

interface ComboEditorProps {
  includes: IncludeDraft[];
  products: Includable[];
  lists: ChoiceList[];
  onChange: (includes: IncludeDraft[]) => void;
}

const MAX = 10;

// What a combo always brings: other products of the menu, or a fixed variety
export const ComboEditor: React.FC<ComboEditorProps> = ({ includes, products, lists, onChange }) => {
  const categories = [...new Set(products.map((product) => product.category))];
  const nameOf = ({ portion, choice }: IncludeDraft) =>
    (choice ? lists.flatMap((list) => list.choices).find(({ id }) => id === choice) : products.find(({ id }) => id === portion))?.name ?? "Ya no existe";
  const isIn = (key: "portion" | "choice", id: number) => includes.some((part) => part[key] === id);
  const add = (value: string) => {
    const [kind, id] = value.split(":");
    if (id) onChange([...includes, kind === "choice" ? { choice: Number(id), quantity: "5" } : { portion: Number(id), quantity: "1" }]);
  };

  return (
    <fieldset className="dge">
      <legend>Lo que siempre incluye (combos)</legend>
      <p>Para un combo: las papas, el popcorn o los bocados que trae siempre. Si uno se agota, el combo también. Lo que el cliente elige va más abajo.</p>
      {includes.map((part, index) => (
        <div key={`${part.choice ? "c" : "p"}${part.choice ?? part.portion}`} className="dge-row dge-include">
          <input
            type="text"
            inputMode="numeric"
            className="input-field dge-num"
            aria-label={`Cuántos de ${nameOf(part)}`}
            maxLength={2}
            value={part.quantity}
            onChange={(e) => onChange(includes.map((entry, i) => (i === index ? { ...entry, quantity: e.target.value.replace(/\D/g, "") } : entry)))}
          />
          <span>{nameOf(part)}</span>
          <button type="button" className="dge-del" aria-label={`Quitar ${nameOf(part)} del combo`} onClick={() => onChange(includes.filter((_, i) => i !== index))}><Trash2 size={18} /></button>
        </div>
      ))}
      {includes.length < MAX && (
        <div className="dge-adds">
          <select value="" aria-label="Agregar algo que siempre incluye" onChange={(e) => add(e.target.value)}>
            <option value="">+ Agregar lo que incluye…</option>
            {categories.map((category) => (
              <optgroup key={category} label={category}>
                {products.filter((product) => product.category === category && !isIn("portion", product.id)).map((product) => <option key={product.id} value={`portion:${product.id}`}>{product.name}</option>)}
              </optgroup>
            ))}
            {lists.map((list) => (
              <optgroup key={`list-${list.id}`} label={`Fijo de la lista ${list.name}`}>
                {list.choices.filter((choice) => !isIn("choice", choice.id)).map((choice) => <option key={choice.id} value={`choice:${choice.id}`}>{choice.name}</option>)}
              </optgroup>
            ))}
          </select>
        </div>
      )}
    </fieldset>
  );
};
