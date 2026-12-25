import React, { useState } from "react";
import { Flame, Pencil, Plus } from "lucide-react";
import { RecipeEditor, type RecipeTarget } from "./RecipeEditor";
import { AdminModal } from "../admin/AdminModal";
import { appConfirm } from "../AppDialogs";
import { Field, LoadError, Loading, ModalFoot, PhotoField } from "../settings/parts";
import { apiRequest, pictureUrl } from "../../utils/api";
import { type ChoiceList, type ListedChoice } from "../../utils/dishOptions";
import { errorText, useLoad } from "../../utils/useLoad";
import "../../styles/admin.css";
import "../../styles/settings.css";
import "../../styles/choice-lists.css";

// `image` only travels when it was changed: an empty one takes the photo away
type Draft = { id?: number; name: string; description: string; kind: string; isSpicy: boolean; adultsOnly: boolean; price: string; picture?: string | null; image?: string };
const EMPTY: Draft = { name: "", description: "", kind: "", isSpicy: false, adultsOnly: false, price: "" };
const loadLists = (): Promise<ChoiceList[]> => apiRequest("/menu/lists").then((res) => res.lists);
const SUGGESTED = ["Rollos", "Bebidas"];

// What the dishes let choose, written once: varieties of sushi, drinks. Each place says what it ran out of
export const ChoiceLists: React.FC<{ onChange: () => void }> = ({ onChange }) => {
  const { data: lists, error: problem, reload: load } = useLoad(loadLists, ["menu"]);
  const [openId, setOpenId] = useState<number | null>(null);
  const [naming, setNaming] = useState<{ id?: number; name: string } | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [recipeOf, setRecipeOf] = useState<RecipeTarget | null>(null);
  const [saving, setSaving] = useState(false);

  const list = lists?.find((entry) => entry.id === openId) ?? lists?.[0];

  // true when it was saved
  const send = async (method: string, path: string, body?: unknown) => {
    setSaving(true);
    try {
      const res = await apiRequest(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
      await load();
      onChange();
      return res;
    } catch (error) {
      alert(errorText(error, "No se pudo guardar."));
      return null;
    } finally {
      setSaving(false);
    }
  };

  const saveList = async (name: string, id?: number) => {
    const res = await send(id ? "PUT" : "POST", id ? `/menu/lists/${id}` : "/menu/lists", { name });
    if (!res) return;
    if (res.list) setOpenId(res.list.id);
    setNaming(null);
  };
  const removeList = async () => {
    if (!naming?.id || !(await appConfirm(`¿Borrar la lista "${naming.name}" con todo lo que tiene?`))) return;
    if (await send("DELETE", `/menu/lists/${naming.id}`)) setNaming(null);
  };

  const saveChoice = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft || !list) return;
    const { id, name, description, kind, isSpicy, adultsOnly, price, image } = draft;
    const body = { name, description, kind, isSpicy, adultsOnly, image, price: Number(price.replace("$", "").replace(",", ".") || 0) };
    if (await send(id ? "PUT" : "POST", id ? `/menu/choices/${id}` : `/menu/lists/${list.id}/choices`, body)) setDraft(null);
  };
  const removeChoice = async () => {
    if (!draft?.id || !(await appConfirm(`¿Borrar "${draft.name}"? Los pedidos que ya la tienen no cambian. Si solo se terminó por hoy, márcala como agotada.`))) return;
    if (await send("DELETE", `/menu/choices/${draft.id}`)) setDraft(null);
  };
  const edit = (choice: ListedChoice) =>
    setDraft({ id: choice.id, name: choice.name, description: choice.description ?? "", kind: choice.kind ?? "", isSpicy: !!choice.isSpicy, adultsOnly: !!choice.adultsOnly, price: choice.price > 0 ? choice.price.toFixed(2) : "", picture: choice.picture });
  const set = (change: Partial<Draft>) => setDraft((current) => current && { ...current, ...change });

  if (problem && !lists) return <LoadError text={problem} onRetry={load} />;
  if (!lists) return <Loading />;

  const kinds = [...new Set((list?.choices ?? []).map((choice) => choice.kind || ""))];
  const missing = SUGGESTED.filter((name) => !lists.some((entry) => entry.name.toLowerCase() === name.toLowerCase()));
  return (
    <section className="adm chl">
      <p className="chl-intro">Escribe aquí una sola vez lo que varios platos dejan elegir, como los rollos de sushi o las gaseosas. Después, en cada plato, dices de qué lista se elige.</p>
      <div className="chl-tabs">
        {lists.map((entry) => (
          <button key={entry.id} type="button" className="adm-btn" aria-pressed={entry.id === list?.id} onClick={() => setOpenId(entry.id)}>{entry.name}</button>
        ))}
        {missing.map((name) => (
          <button key={name} type="button" className="adm-btn chl-add" disabled={saving} onClick={() => saveList(name)}><Plus size={17} aria-hidden="true" /> {name}</button>
        ))}
        <button type="button" className="adm-btn chl-add" onClick={() => setNaming({ name: "" })}><Plus size={17} aria-hidden="true" /> Otra lista</button>
      </div>

      {!list ? (
        <p className="adm-empty">Todavía no tienes listas. Empieza con una de las de arriba.</p>
      ) : (
        <>
          <header className="chl-head">
            <div>
              <h2>{list.name}</h2>
              <p>{list.fromCentral ? "Es de la central. Aquí marcas lo que se agotó en este local." : "“Agotado” vale solo para este local."}</p>
            </div>
            {!list.fromCentral && (
              <div className="set-actions">
                <button type="button" className="adm-btn" onClick={() => setNaming({ id: list.id, name: list.name })}>Cambiar nombre</button>
                <button type="button" className="adm-btn is-main" onClick={() => setDraft(EMPTY)}><Plus size={17} aria-hidden="true" /> Agregar</button>
              </div>
            )}
          </header>
          {list.choices.length === 0 && <p className="adm-empty">Esta lista está vacía.</p>}
          {kinds.map((kind) => (
            <div key={kind} className="chl-kind">
              {kinds.length > 1 && <h3>{kind || "Sin categoría"}</h3>}
              <ul>
                {list.choices.filter((choice) => (choice.kind || "") === kind).map((choice) => (
                  <li key={choice.id} className={choice.soldOut ? "is-out" : undefined}>
                    {choice.picture && <img src={pictureUrl(choice.picture)} alt="" loading="lazy" />}
                    <div>
                      <strong>{choice.name}{choice.isSpicy && <Flame size={16} aria-label="Picante" />}{choice.adultsOnly && <span className="tag-adults">+18</span>}{choice.price > 0 && <em>+${choice.price.toFixed(2)}</em>}</strong>
                      {choice.description && <p>{choice.description}</p>}
                    </div>
                    <label className="set-switch">
                      <span>Agotado</span>
                      <input type="checkbox" role="switch" aria-label={`${choice.name} agotado`} checked={!!choice.soldOut} disabled={saving} onChange={(e) => send("PUT", `/menu/choices/${choice.id}/sold-out`, { soldOut: e.target.checked })} />
                    </label>
                    <button type="button" className="adm-btn" aria-label={`Receta de ${choice.name}`} onClick={() => setRecipeOf({ kind: "choice", id: choice.id, name: choice.name })}>Receta</button>
                    {!list.fromCentral && <button type="button" className="adm-btn is-icon" aria-label={`Editar ${choice.name}`} onClick={() => edit(choice)}><Pencil size={17} /></button>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </>
      )}

      {recipeOf && <RecipeEditor target={recipeOf} onClose={() => setRecipeOf(null)} />}
      {naming && (
        <AdminModal title={naming.id ? "Cambiar la lista" : "Nueva lista"} width={440} onClose={() => setNaming(null)}>
          <form onSubmit={(event) => { event.preventDefault(); saveList(naming.name, naming.id); }}>
            <Field label="Nombre" hint="Por ejemplo: Salsas, Toppings.">
              <input className="input-field" required autoFocus maxLength={40} value={naming.name} onChange={(e) => setNaming({ ...naming, name: e.target.value })} />
            </Field>
            <ModalFoot saving={saving} onCancel={() => setNaming(null)} onDelete={naming.id ? removeList : undefined} />
          </form>
        </AdminModal>
      )}

      {draft && list && (
        <AdminModal title={draft.id ? "Editar" : `Agregar a ${list.name}`} width={560} onClose={() => setDraft(null)}>
          <form onSubmit={saveChoice}>
            <div className="adm-form">
              <Field label="Nombre">
                <input className="input-field" required maxLength={40} value={draft.name} onChange={(e) => set({ name: e.target.value })} />
              </Field>
              <Field label="Descripción (opcional)" hint="Lo que lleva, para que el cliente sepa qué elige.">
                <textarea className="input-field" rows={2} maxLength={200} value={draft.description} onChange={(e) => set({ description: e.target.value })} />
              </Field>
              <div className="adm-form is-two">
                <Field label="Categoría (opcional)" hint="Agrupa la lista: Tempura, Fríos, Clásicos.">
                  <input className="input-field" maxLength={30} list="chl-kinds" value={draft.kind} onChange={(e) => set({ kind: e.target.value })} />
                  <datalist id="chl-kinds">{kinds.filter(Boolean).map((kind) => <option key={kind} value={kind} />)}</datalist>
                </Field>
                <Field label="Precio extra (opcional)" hint="Se suma una sola vez al plato.">
                  <input className="input-field" inputMode="decimal" maxLength={7} placeholder="0.00" value={draft.price} onChange={(e) => set({ price: e.target.value })} />
                </Field>
              </div>
              <label className="set-switch">
                <strong>Es picante</strong>
                <input type="checkbox" role="switch" checked={draft.isSpicy} onChange={(e) => set({ isSpicy: e.target.checked })} />
              </label>
              <label className="set-switch">
                <strong>Lleva alcohol, solo mayores de 18</strong>
                <input type="checkbox" role="switch" checked={draft.adultsOnly} onChange={(e) => set({ adultsOnly: e.target.checked })} />
              </label>
              <PhotoField label="Foto" maxSide={600} value={draft.image ?? (draft.picture ? pictureUrl(draft.picture) : "")} onChange={(image) => set({ image })} />
            </div>
            <ModalFoot saving={saving} onCancel={() => setDraft(null)} onDelete={draft.id ? removeChoice : undefined} />
          </form>
        </AdminModal>
      )}
    </section>
  );
};
