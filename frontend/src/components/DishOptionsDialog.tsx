import React, { useEffect, useMemo, useRef, useState } from "react";
import { Minus, Plus, X } from "lucide-react";
import { getMissingGroup, readGroups, sumChoices, type DishChoice } from "../utils/dishOptions";
import "../styles/dish-options.css";

export interface DishPortion {
  id: number;
  name: string;
  price: number;
  options: string | null;
  leftToday?: number | null; // what is left of the daily limit
}

interface DishOptionsDialogProps {
  dishName: string;
  // One portion, or several when the person still has to choose it (register)
  portions: DishPortion[];
  choices?: DishChoice[];
  quantity?: number;
  confirmLabel?: string;
  onConfirm: (portion: DishPortion, choices: DishChoice[], quantity: number) => void;
  onClose: () => void;
}

const money = (value: number) => `$${value.toFixed(2)}`;

// Choose the options of a dish: type of bean, drink, extra ingredients
export const DishOptionsDialog: React.FC<DishOptionsDialogProps> = ({ dishName, portions, choices = [], quantity = 1, confirmLabel = "Agregar", onConfirm, onClose }) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [portion, setPortion] = useState(portions.find((p) => p.leftToday !== 0) ?? portions[0]);
  const [picked, setPicked] = useState<DishChoice[]>(choices);
  const [count, setCount] = useState(quantity);
  const [missing, setMissing] = useState<string | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  const groups = useMemo(() => readGroups(portion.options, portion.id), [portion]);
  // Only what this portion offers, always with the price of the menu
  const valid = groups.flatMap((group) =>
    group.choices
      .filter((choice) => picked.some((p) => p.group === group.name && p.name === choice.name))
      .map((choice) => ({ group: group.name, ...choice }))
  );
  const unitPrice = portion.price + sumChoices(valid);

  const toggle = (group: string, max: number, choice: { name: string; price: number }) => {
    setMissing(null);
    setPicked((current) => {
      const isOn = current.some((p) => p.group === group && p.name === choice.name);
      if (isOn) return current.filter((p) => p.group !== group || p.name !== choice.name);
      const kept = max === 1 ? current.filter((p) => p.group !== group) : current;
      return [...kept, { group, ...choice }];
    });
  };

  const confirm = () => {
    const lacking = getMissingGroup(groups, valid);
    if (!lacking) return onConfirm(portion, valid, count);
    setMissing(lacking);
    dialogRef.current?.querySelector<HTMLElement>(`[data-group="${groups.findIndex((g) => g.name === lacking)}"]`)?.scrollIntoView({ block: "center" });
  };

  return (
    <dialog
      ref={dialogRef}
      className="dop"
      aria-labelledby="dop-title"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="dop-box">
        <header className="dop-head">
          <div>
            <h2 id="dop-title">{dishName}</h2>
            <p>{portions.length === 1 && portion.name !== "Unidad" ? `${portion.name} · ` : ""}{money(portion.price)}</p>
          </div>
          <button type="button" className="dop-close" onClick={onClose} aria-label="Cerrar"><X size={20} /></button>
        </header>

        <div className="dop-body">
          {portions.length > 1 && (
            <fieldset>
              <legend>Porción</legend>
              {portions.map((option) => (
                <label key={option.id}>
                  <input type="radio" name="dop-portion" checked={option.id === portion.id} disabled={option.leftToday === 0} onChange={() => { setPortion(option); setMissing(null); }} />
                  <span>{option.name}</span>
                  <span>{option.leftToday === 0 ? "Agotado" : money(option.price)}</span>
                </label>
              ))}
            </fieldset>
          )}
          {groups.map((group, index) => {
            const used = valid.filter((choice) => choice.group === group.name).length;
            const single = group.max === 1 && group.required;
            const isMissing = missing === group.name;
            return (
              <fieldset key={group.name} data-group={index} className={isMissing ? "is-missing" : undefined}>
                <legend>{group.name}</legend>
                <p className="dop-rule" role={isMissing ? "alert" : undefined}>
                  {isMissing ? "Falta elegir aquí" : group.max === 1 ? "Elige 1" : `Elige hasta ${group.max}`}
                  {!isMissing && !group.required && " (opcional)"}
                </p>
                {group.choices.map((choice) => {
                  const isOn = valid.some((p) => p.group === group.name && p.name === choice.name);
                  return (
                    <label key={choice.name}>
                      <input
                        type={single ? "radio" : "checkbox"}
                        name={`dop-${index}`}
                        checked={isOn}
                        disabled={!isOn && group.max > 1 && used >= group.max}
                        onChange={() => toggle(group.name, group.max, choice)}
                      />
                      <span>{choice.name}</span>
                      {choice.price > 0 && <span>+{money(choice.price)}</span>}
                    </label>
                  );
                })}
              </fieldset>
            );
          })}
        </div>

        <footer className="dop-foot">
          <div className="dop-qty" role="group" aria-label="Cantidad">
            <button type="button" onClick={() => setCount((n) => Math.max(1, n - 1))} disabled={count === 1} aria-label="Uno menos"><Minus size={18} /></button>
            <span aria-live="polite">{count}</span>
            <button type="button" onClick={() => setCount((n) => Math.min(99, n + 1))} aria-label="Uno más"><Plus size={18} /></button>
          </div>
          <button type="button" className="dop-add" onClick={confirm}>
            <span>{confirmLabel}</span>
            <span>{money(unitPrice * count)}</span>
          </button>
        </footer>
      </div>
    </dialog>
  );
};
