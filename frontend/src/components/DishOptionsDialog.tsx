import React, { useEffect, useMemo, useRef, useState } from "react";
import { Flame, Minus, Plus, X } from "lucide-react";
import { pictureUrl } from "../utils/api";
import { describeChoices, getMissingGroup, getSoldOut, includedChoices, readGroups, sumChoices, sumUnits, type DishChoice, type GroupChoice, type OptionGroup } from "../utils/dishOptions";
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
  onlyOne?: boolean; // a gift: there is no more than one
  viewOnly?: boolean; // the menu without ordering: only what can be chosen
  onConfirm: (portion: DishPortion, choices: DishChoice[], quantity: number) => void;
  onClose: () => void;
}

const money = (value: number) => `$${value.toFixed(2)}`;
const lastSoldOut = (choices: GroupChoice[]) => [...choices].sort((a, b) => Number(!!a.soldOut) - Number(!!b.soldOut));
const SPICY = "Picantes";

const ChoiceInfo: React.FC<{ choice: GroupChoice }> = ({ choice }) => (
  <>
    {choice.picture && <img src={pictureUrl(choice.picture)} alt="" loading="lazy" />}
    <span>
      {choice.name}
      {choice.isSpicy && <Flame size={16} aria-label="Picante" />}
      {choice.adultsOnly && <b className="tag-adults">+18</b>}
      {choice.description && <small>{choice.description}</small>}
    </span>
  </>
);

// Bites to share out among the varieties: "20 bocados, hasta 3 variedades"
const BiteGroup: React.FC<{ group: OptionGroup; picked: DishChoice[]; viewOnly?: boolean; onSet: (choice: GroupChoice, units: number) => void }> = ({ group, picked, viewOnly, onSet }) => {
  const [filter, setFilter] = useState("");
  const { units: total = 0, step = 1, max } = group;
  const mine = picked.filter((choice) => choice.group === group.name);
  const left = total - sumUnits(group, picked);
  const kinds = [...new Set(group.choices.flatMap((choice) => choice.kind || []))];
  const filters = [...(kinds.length > 1 ? kinds : []), ...(group.choices.some((choice) => choice.isSpicy) ? [SPICY] : [])];
  const shown = lastSoldOut(group.choices).filter((choice) => !filter || (filter === SPICY ? choice.isSpicy : choice.kind === filter));
  // A single choice that takes everything: touching another one changes it
  const single = total === step;
  return (
    <>
      {filters.length > 0 && group.choices.length > 6 && (
        <div className="dop-kinds" role="group" aria-label="Filtrar">
          {["", ...filters].map((name) => <button key={name} type="button" aria-pressed={filter === name} onClick={() => setFilter(name)}>{name || "Todas"}</button>)}
        </div>
      )}
      <ul className="dop-bites">
        {shown.map((choice) => {
          const units = mine.find((entry) => entry.name === choice.name)?.units ?? 0;
          const canAdd = !choice.soldOut && (single ? units === 0 : left >= step && (units > 0 || mine.length < max));
          return (
            <li key={choice.name} className={choice.soldOut ? "is-out" : units > 0 ? "is-on" : undefined}>
              {choice.picture && <img src={pictureUrl(choice.picture)} alt="" loading="lazy" />}
              <strong>
                {choice.name}
                {choice.isSpicy && <Flame size={16} aria-label="Picante" />}
                {choice.adultsOnly && <span className="tag-adults">+18</span>}
                {choice.price > 0 && <em>+{money(choice.price)}</em>}
              </strong>
              {choice.description && <p>{choice.description}</p>}
              {choice.soldOut ? <b>Agotado</b> : !viewOnly && (
                <div className="dop-qty" role="group" aria-label={choice.name}>
                  {units > 0 && (
                    <>
                      <button type="button" onClick={() => onSet(choice, units - step)} aria-label={`Quitar ${step} de ${choice.name}`}><Minus size={18} /></button>
                      <span aria-live="polite">{units}</span>
                    </>
                  )}
                  <button type="button" disabled={!canAdd} onClick={() => onSet(choice, units + step)} aria-label={`Agregar ${step} de ${choice.name}`}><Plus size={18} /></button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
};

// Choose the options of a dish: type of bean, drink, extra ingredients, the varieties of a roll
export const DishOptionsDialog: React.FC<DishOptionsDialogProps> = ({ dishName, portions, choices = [], quantity = 1, confirmLabel = "Agregar", onlyOne, viewOnly, onConfirm, onClose }) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [portion, setPortion] = useState(portions.find((p) => !getSoldOut(p)) ?? portions[0]);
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
    group.choices.flatMap(({ name, price, soldOut }) => {
      const saved = soldOut ? undefined : picked.find((p) => p.group === group.name && p.name === name);
      if (!saved || !!saved.units !== !!group.units) return [];
      return [{ group: group.name, name, price, ...(saved.units ? { units: saved.units } : {}) }];
    })
  );
  const unitPrice = portion.price + sumChoices(valid);
  const included = includedChoices(portion.options);
  // The bar follows the first group with something left to share out
  const leftIn = (group: OptionGroup) => (group.units ?? 0) - sumUnits(group, valid);
  const shared = groups.filter((group) => group.units);
  const sharing = shared.find((group) => leftIn(group) > 0) ?? shared[0];
  const left = sharing ? leftIn(sharing) : 0;

  const toggle = (group: string, max: number, choice: GroupChoice) => {
    setMissing(null);
    setPicked((current) => {
      const isOn = current.some((p) => p.group === group && p.name === choice.name);
      if (isOn) return current.filter((p) => p.group !== group || p.name !== choice.name);
      const kept = max === 1 ? current.filter((p) => p.group !== group) : current;
      return [...kept, { group, name: choice.name, price: choice.price }];
    });
  };

  const setUnits = (group: OptionGroup, { name, price }: GroupChoice, units: number) => {
    setMissing(null);
    setPicked((current) => {
      const others = current.filter((p) => p.group !== group.name || (p.name !== name && group.units !== group.step));
      return units > 0 ? [...others, { group: group.name, name, price, units }] : others;
    });
  };

  // Another size has other bites: they are shared out again
  const changePortion = (option: DishPortion) => {
    setPortion(option);
    setPicked((current) => current.filter((choice) => !choice.units));
    setMissing(null);
  };

  const confirm = () => {
    const lacking = getMissingGroup(groups, valid);
    if (!lacking) return onConfirm(portion, valid, count);
    setMissing(lacking);
    dialogRef.current?.querySelector<HTMLElement>(`[data-group="${groups.findIndex((g) => g.name === lacking)}"]`)?.scrollIntoView({ block: "start" });
  };

  const rule = (group: OptionGroup) => {
    if (group.units) return `${group.units} ${group.unitName}, ${group.max === 1 ? "de 1 sola" : `hasta ${group.max} distintas`}`;
    return `${group.max === 1 ? "Elige 1" : `Elige hasta ${group.max}`}${group.required ? "" : " (opcional)"}`;
  };

  return (
    <dialog
      ref={dialogRef}
      className={shared.length > 0 ? "dop is-wide" : "dop"}
      aria-labelledby="dop-title"
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="dop-box">
        <header className="dop-head">
          <div>
            <h2 id="dop-title">{dishName}</h2>
            {!viewOnly && <p>{portions.length === 1 && portion.name !== "Unidad" ? `${portion.name} · ` : ""}{onlyOne ? "Tu regalo" : money(portion.price)}</p>}
          </div>
          <button type="button" className="dop-close" onClick={onClose} aria-label="Cerrar"><X size={20} /></button>
        </header>

        <div className="dop-body">
          {included.length > 0 && <p className="dop-includes">{describeChoices(included)}</p>}
          {portions.length > 1 && (
            <fieldset>
              <legend>Porción</legend>
              {portions.map((option) => (
                <label key={option.id}>
                  <input type="radio" name="dop-portion" checked={option.id === portion.id} disabled={!!getSoldOut(option)} onChange={() => changePortion(option)} />
                  <span>{option.name}</span>
                  <span>{getSoldOut(option) ? "Agotado" : money(option.price)}</span>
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
                {!viewOnly && (
                  <p className="dop-rule" role={isMissing ? "alert" : undefined}>
                    {!isMissing ? rule(group) : group.units ? leftIn(group) === 1 ? "Te falta 1 por elegir" : `Te faltan ${leftIn(group)} ${group.unitName} por elegir` : "Falta elegir aquí"}
                  </p>
                )}
                {group.units || viewOnly ? (
                  <BiteGroup group={group} picked={valid} viewOnly={viewOnly} onSet={(choice, units) => setUnits(group, choice, units)} />
                ) : lastSoldOut(group.choices).map((choice) => {
                  const isOn = valid.some((p) => p.group === group.name && p.name === choice.name);
                  return (
                    <label key={choice.name}>
                      <input
                        type={single ? "radio" : "checkbox"}
                        name={`dop-${index}`}
                        checked={isOn}
                        disabled={choice.soldOut || (!isOn && group.max > 1 && used >= group.max)}
                        onChange={() => toggle(group.name, group.max, choice)}
                      />
                      <ChoiceInfo choice={choice} />
                      {choice.soldOut ? <em>Agotado</em> : choice.price > 0 && <em>+{money(choice.price)}</em>}
                    </label>
                  );
                })}
              </fieldset>
            );
          })}
        </div>

        {!viewOnly && (
          <footer className="dop-foot">
            {sharing && (
              <div className="dop-progress" role="status">
                <span>Llevas {(sharing.units ?? 0) - left} de {sharing.units} {sharing.unitName}</span>
                <progress max={sharing.units} value={(sharing.units ?? 0) - left} aria-hidden="true" />
              </div>
            )}
            {!onlyOne && <div className="dop-qty" role="group" aria-label="Cantidad">
              <button type="button" onClick={() => setCount((n) => Math.max(1, n - 1))} disabled={count === 1} aria-label="Uno menos"><Minus size={18} /></button>
              <span aria-live="polite">{count}</span>
              <button type="button" onClick={() => setCount((n) => Math.min(99, n + 1))} aria-label="Uno más"><Plus size={18} /></button>
            </div>}
            <button type="button" className="dop-add" onClick={confirm}>
              <span>{confirmLabel}</span>
              <span>{onlyOne && unitPrice === 0 ? "Gratis" : money(unitPrice * count)}</span>
            </button>
          </footer>
        )}
      </div>
    </dialog>
  );
};
