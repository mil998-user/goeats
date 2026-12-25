import React, { useCallback, useState } from "react";
import { Trash2 } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { apiRequest } from "../../utils/api";
import { readAmount, recipeCost, recipeProblem, type RecipeRow, type Recipes, type RecipeSupply } from "../../utils/recipes";
import { errorText, useLoad } from "../../utils/useLoad";
import { AdminModal } from "../admin/AdminModal";
import { LoadError, Loading, ModalFoot } from "../settings/parts";
import "../../styles/admin.css";
import "../../styles/settings.css";
import "../../styles/recipes.css";

// A portion of a dish, or a choice of a list (a variety, a drink)
export interface RecipeTarget { kind: "dish" | "choice"; id: number; name: string }

const pathOf = ({ kind, id }: RecipeTarget) => (kind === "dish" ? `/menu/variants/${id}/recipe` : `/menu/choices/${id}/recipe`);

// What selling one takes from the inventory of this place
export const RecipeEditor: React.FC<{ target: RecipeTarget; onClose: () => void; onSaved?: () => void }> = ({ target, onClose, onSaved }) => {
  const isOwner = useAuth().user?.role === "RESTAURANT_OWNER";
  const { kind, id, name } = target;
  const load = useCallback(async () => {
    const [saved, inventory, all] = await Promise.all([apiRequest(pathOf({ kind, id, name })), apiRequest("/inventory/supplies"), apiRequest("/menu/recipes") as Promise<Recipes>]);
    return {
      units: saved.units as number | null,
      rows: (saved.recipe as { supplyId: number; quantity: number; supply: RecipeSupply }[]).map((row) => ({ supplyId: row.supplyId, supply: row.supply, quantity: String(row.quantity) })),
      supplies: inventory.supplies as RecipeSupply[],
      list: kind === "choice" ? all.lists.find((list) => list.choices.some((choice) => choice.id === id)) : undefined,
      hasParts: kind === "dish" && !!all.dishes.find((dish) => dish.id === id)?.hasParts,
    };
  }, [kind, id, name]);
  const { data, error, reload } = useLoad(load);
  // Empty until something is written: data that arrives late never erases it
  const [draft, setDraft] = useState<{ rows?: RecipeRow[]; units?: string }>({});
  const rows = draft.rows ?? data?.rows ?? [];
  const units = draft.units ?? String(data?.units ?? data?.list?.step ?? 1);
  const setRows = (next: RecipeRow[]) => setDraft((current) => ({ ...current, rows: next }));
  const [saving, setSaving] = useState(false);

  const add = (supplyId: number) => {
    const supply = data?.supplies.find((item) => item.id === supplyId);
    if (supply) setRows([...rows, { supplyId, supply, quantity: "" }]);
  };
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    const problem = recipeProblem(rows, units);
    if (problem) return alert(problem);
    setSaving(true);
    try {
      const body = { units: Number(units), ingredients: rows.map((row) => ({ supplyId: row.supplyId, quantity: readAmount(row.quantity) })) };
      await apiRequest(pathOf(target), { method: kind === "dish" ? "POST" : "PUT", body: JSON.stringify(body) });
      onSaved?.();
      onClose();
    } catch (err) {
      alert(errorText(err, "No se pudo guardar la receta."));
    } finally {
      setSaving(false);
    }
  };

  const unitName = data?.list?.unitName;
  const left = data?.supplies.filter((supply) => !rows.some((row) => row.supplyId === supply.id)) ?? [];
  const cost = recipeCost(rows);
  return (
    <AdminModal title={`Receta: ${name}`} subtitle="Lo que se descuenta del inventario de este local al venderlo." width={540} onClose={onClose}>
      {!data ? (error ? <LoadError text={error} onRetry={reload} /> : <Loading />) : (
        <form onSubmit={save}>
          <fieldset className="rcp" disabled={!isOwner}>
            {data.hasParts && <p className="rcp-note">Lo que el cliente elige y lo que el combo incluye ya descuentan su propia receta. Pon aquí solo lo demás, como la caja o las salsas.</p>}
            {unitName && (
              <label className="rcp-units">
                <span>Esta receta es para</span>
                <input className="input-field" inputMode="numeric" maxLength={3} aria-label={`Para cuántos ${unitName} es la receta`} value={units} onChange={(e) => setDraft((current) => ({ ...current, units: e.target.value.replace(/\D/g, "") }))} />
                <span>{unitName}</span>
              </label>
            )}
            {rows.length === 0 && <p className="rcp-empty">{data.supplies.length === 0 ? "Primero agrega tus insumos en Ajustes, Inventario." : data.hasParts ? "Sin nada más que descontar." : "Todavía no tiene receta: se vende sin descontar nada."}</p>}
            {rows.length > 0 && (
              <ul className="rcp-list">
                {rows.map((row) => (
                  <li key={row.supplyId}>
                    <span>{row.supply.name}</span>
                    <input className="input-field" inputMode="decimal" maxLength={9} placeholder="0" autoFocus={!row.quantity} aria-label={`Cuánto lleva de ${row.supply.name}`} value={row.quantity} onChange={(e) => setRows(rows.map((other) => (other === row ? { ...row, quantity: e.target.value } : other)))} />
                    <small>{row.supply.unit?.name}</small>
                    {isOwner && <button type="button" className="adm-btn is-icon" aria-label={`Quitar ${row.supply.name}`} onClick={() => setRows(rows.filter((other) => other !== row))}><Trash2 size={17} /></button>}
                  </li>
                ))}
              </ul>
            )}
            {isOwner && left.length > 0 && (
              <select className="input-field" aria-label="Agregar un insumo" value="" onChange={(e) => add(Number(e.target.value))}>
                <option value="">+ Agregar un insumo…</option>
                {left.map((supply) => <option key={supply.id} value={supply.id}>{supply.name}{supply.unit ? ` (${supply.unit.name})` : ""}</option>)}
              </select>
            )}
            {cost > 0 && <p className="rcp-cost"><span>Te cuesta{unitName ? ` por ${units || 0} ${unitName}` : ""}</span><b>${cost.toFixed(2)}</b></p>}
          </fieldset>
          {isOwner ? <ModalFoot saving={saving} label="Guardar receta" onCancel={onClose} /> : <div className="adm-modal-foot"><button type="button" className="adm-btn" onClick={onClose}>Cerrar</button></div>}
        </form>
      )}
    </AdminModal>
  );
};
