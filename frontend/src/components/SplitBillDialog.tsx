import React, { useCallback, useEffect, useRef, useState } from "react";
import { Minus, Plus, X } from "lucide-react";
import { usePrinting } from "../context/usePrinting";
import { apiRequest } from "../utils/api";
import { describeChoices } from "../utils/dishOptions";
import "../styles/table-qr.css";
import "../styles/split-bill.css";

interface Dish {
  id: number;
  price: number;
  quantity: number;
  status: string;
  comments?: string | null;
  choices?: string | null;
  forTable?: string | null;
  variant: { name: string; menuItem: { name: string } };
}

interface Bill {
  total: number;
  status: string;
  items: Dish[];
}

// What this person pays, as the server reads it (backend/src/modules/sales/splitBill.ts)
export type SplitChoice = { shares: number } | { items: { id: number; quantity?: number; among?: number }[] };

export interface BillPart {
  split: SplitChoice;
  total: number;
  left: number; // what the table still owes after this payment
}

// Units of a dish, or the number of people who share it
type Pick = { units: number } | { among: number };

interface SplitBillDialogProps {
  orderId: number;
  title: string;
  notice?: string | null; // the payment just made
  people: number; // how many have not paid yet, when it is in equal parts
  equal: boolean;
  onEqualChange: (equal: boolean) => void;
  onPeopleChange: (people: number) => void;
  onClose: () => void;
  onPick: (part: BillPart) => void;
}

const MAX_PEOPLE = 30;
const toCents = (value: number) => Math.round(value * 100);
const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const lineCents = (dish: Dish) => toCents(dish.price * dish.quantity);
const isWhole = (dish: Dish) => Number.isInteger(dish.quantity);

// Separate bills: first what this person pays, then it is charged like any other bill
export const SplitBillDialog: React.FC<SplitBillDialogProps> = ({ orderId, title, notice, people, equal, onEqualChange, onPeopleChange, onClose, onPick }) => {
  const { usesTickets } = usePrinting();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [bill, setBill] = useState<Bill | null>(null);
  const [picks, setPicks] = useState<Record<number, Pick>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => dialogRef.current?.showModal(), []);

  const load = useCallback(() => {
    apiRequest(`/orders/${orderId}`)
      .then((res) => {
        setBill(res.order);
        setError(null);
      })
      .catch((err: Error) => setError(err.message || "No se pudo abrir la cuenta."));
  }, [orderId]);
  useEffect(load, [load]);

  const dishes = bill?.items ?? [];
  const total = dishes.reduce((sum, dish) => sum + lineCents(dish), 0);
  // Restaurants that charge before cooking: only whole dishes, so the kitchen gets whole dishes
  const payFirst = bill?.status === "PENDING";
  const canPay = (dish: Dish) => payFirst || usesTickets || dish.status === "READY" || dish.status === "SERVED";
  const cooking = dishes.filter((dish) => !canPay(dish)).length;
  const isEqual = equal && !payFirst;

  const pickCents = (dish: Dish) => {
    const pick = picks[dish.id];
    if (!pick || !canPay(dish)) return 0;
    if ("among" in pick) return Math.round(lineCents(dish) / pick.among);
    return pick.units >= dish.quantity ? lineCents(dish) : toCents(dish.price * pick.units);
  };
  const part = isEqual ? (cooking > 0 ? 0 : Math.round(total / people)) : dishes.reduce((sum, dish) => sum + pickCents(dish), 0);

  const setPick = (id: number, pick: Pick | null) =>
    setPicks((current) => {
      const next = { ...current };
      if (pick) next[id] = pick;
      else delete next[id];
      return next;
    });

  const tables = [...new Set(dishes.map((dish) => dish.forTable).filter((t): t is string => !!t))].sort((a, b) => a.localeCompare(b, "es", { numeric: true }));
  const ofTable = (table: string) => dishes.filter((dish) => dish.forTable === table && canPay(dish));
  const isTablePicked = (table: string) => {
    const own = ofTable(table);
    return own.length > 0 && own.every((dish) => pickCents(dish) === lineCents(dish));
  };
  const toggleTable = (table: string) => {
    const on = !isTablePicked(table);
    for (const dish of ofTable(table)) setPick(dish.id, on ? { units: dish.quantity } : null);
  };

  const confirm = () => {
    const items = dishes.flatMap((dish): { id: number; quantity?: number; among?: number }[] => {
      const pick = picks[dish.id];
      if (!pick || !canPay(dish)) return [];
      if ("among" in pick) return [{ id: dish.id, among: pick.among }];
      return [pick.units >= dish.quantity ? { id: dish.id } : { id: dish.id, quantity: pick.units }];
    });
    onPick({ split: isEqual ? { shares: people } : { items }, total: part / 100, left: (total - part) / 100 });
  };

  return (
    <dialog ref={dialogRef} className="tq sb" aria-labelledby="sb-title" onClose={onClose} onClick={(e) => e.target === e.currentTarget && dialogRef.current?.close()}>
      <div className="tq-in">
        <header className="tq-head">
          <div>
            <h2 id="sb-title">Cuentas separadas</h2>
            {bill && <p>{title} · Falta pagar <strong>{money(total)}</strong></p>}
          </div>
          <button type="button" className="tq-close" onClick={() => dialogRef.current?.close()} aria-label="Cerrar"><X size={20} aria-hidden="true" /></button>
        </header>

        {notice && <p className="rst-note" role="status"><strong>{notice}</strong></p>}
        {!bill && !error && <p className="sb-text">Abriendo la cuenta...</p>}

        {bill && !payFirst && (
          <div className="sb-modes" role="group" aria-label="¿Cómo la dividen?">
            <button type="button" className="rst-pick" aria-pressed={!isEqual} onClick={() => onEqualChange(false)}>Por platos</button>
            <button type="button" className="rst-pick" aria-pressed={isEqual} onClick={() => onEqualChange(true)}>Partes iguales</button>
          </div>
        )}

        {bill && isEqual && (
          <div className="sb-equal">
            <span id="sb-people">¿Cuántas personas faltan por pagar?</span>
            <div className="sb-step" role="group" aria-labelledby="sb-people">
              <button type="button" onClick={() => onPeopleChange(people - 1)} disabled={people <= 1} aria-label="Una persona menos"><Minus size={20} aria-hidden="true" /></button>
              <output>{people}</output>
              <button type="button" onClick={() => onPeopleChange(people + 1)} disabled={people >= MAX_PEOPLE} aria-label="Una persona más"><Plus size={20} aria-hidden="true" /></button>
            </div>
            {cooking > 0 && <p className="rst-note" role="status">Para dividir en partes iguales, todos los platos deben estar listos. {cooking === 1 ? "Falta 1 en cocina." : `Faltan ${cooking} en cocina.`}</p>}
          </div>
        )}

        {bill && !isEqual && (
          <>
            <p className="sb-text">{payFirst ? "Toca los platos que paga esta persona. Pasan a cocina cuando los cobras." : "Toca los platos que paga esta persona."}</p>
            {tables.length > 0 && (
              <div className="sb-tables" role="group" aria-label="Elegir los platos de una mesa">
                {tables.map((table) => (
                  <button key={table} type="button" className="rst-pick" aria-pressed={isTablePicked(table)} disabled={ofTable(table).length === 0} onClick={() => toggleTable(table)}>
                    Mesa {table}
                  </button>
                ))}
              </div>
            )}
            <ul className="sb-dishes">
              {dishes.map((dish) => {
                const pick = picks[dish.id];
                const isPicked = !!pick && canPay(dish);
                const name = dish.variant.menuItem.name;
                const details = [dish.variant.name !== "Unidad" && dish.variant.name, describeChoices(dish.choices), dish.forTable && `Mesa ${dish.forTable}`].filter(Boolean).join(" · ");
                return (
                  <li key={dish.id} className={isPicked ? "is-picked" : undefined}>
                    <label className="sb-dish">
                      <input type="checkbox" checked={isPicked} disabled={!canPay(dish)} onChange={(e) => setPick(dish.id, e.target.checked ? { units: isWhole(dish) ? 1 : dish.quantity } : null)} />
                      <span>
                        <strong>{isWhole(dish) && dish.quantity > 1 ? `${dish.quantity} × ` : ""}{name}</strong>
                        {details && <small>{details}</small>}
                        {!canPay(dish) && <small>En cocina. Se cobra cuando esté listo.</small>}
                        {!isWhole(dish) && <small>Ya pagaron una parte. Esto es lo que falta.</small>}
                      </span>
                      <strong className="sb-price">{money(isPicked ? pickCents(dish) : lineCents(dish))}</strong>
                    </label>
                    {isPicked && ((isWhole(dish) && dish.quantity > 1) || !payFirst) && (
                      <div className="sb-how">
                        {isWhole(dish) && dish.quantity > 1 && "units" in pick && (
                          <div className="sb-step" role="group" aria-label={`Cuántos ${name} paga`}>
                            <button type="button" onClick={() => setPick(dish.id, { units: pick.units - 1 })} disabled={pick.units <= 1} aria-label="Uno menos"><Minus size={18} aria-hidden="true" /></button>
                            <output>{pick.units} de {dish.quantity}</output>
                            <button type="button" onClick={() => setPick(dish.id, { units: pick.units + 1 })} disabled={pick.units >= dish.quantity} aria-label="Uno más"><Plus size={18} aria-hidden="true" /></button>
                          </div>
                        )}
                        {!payFirst && (
                          <select
                            className="input-field"
                            aria-label={`¿Comparten ${name}?`}
                            value={"among" in pick ? pick.among : ""}
                            onChange={(e) => setPick(dish.id, e.target.value ? { among: Number(e.target.value) } : { units: isWhole(dish) ? 1 : dish.quantity })}
                          >
                            <option value="">No lo comparte</option>
                            {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => <option key={n} value={n}>{isWhole(dish) ? `Entre ${n}` : `Entre los ${n} que faltan`}</option>)}
                          </select>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}

        {error && (
          <div className="rst-note" role="alert">
            {error}
            <button type="button" className="rst-btn" onClick={load}>Intentar de nuevo</button>
          </div>
        )}

        {bill && (
          <footer className="sb-foot">
            <p aria-live="polite"><span>Esta persona paga</span><strong>{money(part)}</strong></p>
            <button type="button" className="rst-main" disabled={part <= 0} onClick={confirm}>Continuar al cobro</button>
          </footer>
        )}
      </div>
    </dialog>
  );
};
