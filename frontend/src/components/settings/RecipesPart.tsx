import React, { useState } from "react";
import { Copy } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { apiRequest } from "../../utils/api";
import { countMissing, isMissing, type Recipes } from "../../utils/recipes";
import { errorText, useLoad } from "../../utils/useLoad";
import { AdminModal } from "../admin/AdminModal";
import { RecipeEditor, type RecipeTarget } from "../menu/RecipeEditor";
import { LoadError, Loading, ModalFoot, SwitchRow } from "./parts";

const load = (): Promise<Recipes> => apiRequest("/menu/recipes");
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

interface Row extends RecipeTarget { ingredients: number; hasParts?: boolean }

// Everything that is sold here, and what still has no recipe
export const RecipesPart: React.FC<{ onDone: (text: string) => void }> = ({ onDone }) => {
  const isOwner = useAuth().user?.role === "RESTAURANT_OWNER";
  const { data, error, reload } = useLoad(load, ["menu", "inventory"]);
  const [target, setTarget] = useState<RecipeTarget | null>(null);
  const [onlyMissing, setOnlyMissing] = useState(false);
  const [copying, setCopying] = useState<{ replace: boolean } | null>(null);
  const [saving, setSaving] = useState(false);

  if (error && !data) return <LoadError text={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const copy = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const { supplies, recipes } = await apiRequest("/menu/recipes/copy", { method: "POST", body: JSON.stringify(copying) });
      onDone(supplies + recipes === 0 ? "Ya tenías todo lo del local principal" : `Copiado: ${[recipes && plural(recipes, "receta", "recetas"), supplies && plural(supplies, "insumo nuevo", "insumos nuevos")].filter(Boolean).join(" y ")}`);
      setCopying(null);
      await reload();
    } catch (err) {
      alert(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const missing = countMissing(data);
  const total = data.dishes.length + data.lists.reduce((sum, list) => sum + list.choices.length, 0);
  const groups: { title: string; key: string; rows: Row[] }[] = [
    ...data.lists.map((list) => ({ key: `l${list.id}`, title: list.name, rows: list.choices.map((choice) => ({ ...choice, kind: "choice" as const })) })),
    ...[...new Set(data.dishes.map((dish) => dish.category))].map((category) => ({ key: `c${category}`, title: category, rows: data.dishes.filter((dish) => dish.category === category).map((dish) => ({ ...dish, kind: "dish" as const })) })),
  ];
  const shown = groups.map((group) => ({ ...group, rows: onlyMissing ? group.rows.filter(isMissing) : group.rows })).filter((group) => group.rows.length > 0);

  return (
    <>
      <p className="rcp-intro">Al vender, cada plato, cada variedad y cada parte de un combo descuenta lo que dice su receta.</p>
      {(total > 0 || data.central) && (
        <div className="adm-tools">
          {total > 0 && (
            <div className="adm-chips" role="group" aria-label="Qué recetas ver">
              <button type="button" aria-pressed={!onlyMissing} onClick={() => setOnlyMissing(false)}>Todas <b>{total}</b></button>
              <button type="button" aria-pressed={onlyMissing} onClick={() => setOnlyMissing(true)}>Sin receta <b>{missing}</b></button>
            </div>
          )}
          {isOwner && data.central && <button type="button" className="adm-btn" onClick={() => setCopying({ replace: false })}><Copy size={17} aria-hidden="true" /> Copiar las del local principal</button>}
        </div>
      )}
      {shown.length === 0 && <p className="adm-empty">{total === 0 ? "Primero agrega platos en Menú." : "Todo lo que vendes ya tiene receta."}</p>}
      {shown.map((group) => (
        <section key={group.key} className="rcp-group">
          <h2>{group.title}</h2>
          <ul className="adm-list">
            {group.rows.map((row) => (
              <li key={row.id} className="adm-row rcp-row">
                <div className="adm-row-main">
                  <span className="adm-row-name">{row.name} {isMissing(row) && <span className="adm-tag is-wait">Sin receta</span>}</span>
                  {!isMissing(row) && <p className="adm-meta"><span>{row.ingredients > 0 ? plural(row.ingredients, "insumo", "insumos") : ""}{row.ingredients > 0 && row.hasParts ? ", más sus partes" : row.hasParts ? "Descuenta por sus partes" : ""}</span></p>}
                </div>
                <div className="adm-row-end"><button type="button" className="adm-btn" aria-label={`Receta de ${row.name}`} onClick={() => setTarget({ kind: row.kind, id: row.id, name: row.name })}>{row.ingredients > 0 || !isOwner ? "Ver receta" : "Escribir receta"}</button></div>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {target && <RecipeEditor target={target} onClose={() => setTarget(null)} onSaved={() => { onDone("Receta guardada"); reload(); }} />}
      {copying && (
        <AdminModal title="Copiar las recetas" subtitle={`De ${data.central} a este local.`} width={460} onClose={() => setCopying(null)}>
          <form onSubmit={copy}>
            <p className="rcp-note">Los insumos que no tengas se crean en 0. Después anota cuánto hay en este local. Las cantidades que ya tienes no cambian.</p>
            <SwitchRow title="Cambiar también las que ya escribí aquí" text="Quedarán iguales a las del local principal." checked={copying.replace} onChange={(replace) => setCopying({ replace })} />
            <ModalFoot saving={saving} label="Copiar" onCancel={() => setCopying(null)} />
          </form>
        </AdminModal>
      )}
    </>
  );
};
