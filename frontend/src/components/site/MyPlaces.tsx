import React, { useEffect, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { getDevicePlace } from "../../hooks/usePlace";
import { draftFrom, EMPTY_PLACE, freeKind, getAddressReference, getPlaceError, MAX_SAVED_ADDRESSES, placePayload, type PlaceDraft, type SavedAddress } from "../../utils/addresses";
import { apiRequest } from "../../utils/api";
import { errorText } from "../../utils/useLoad";
import { PlaceFields } from "../checkout/PlaceFields";
import { PlaceIcon } from "../checkout/PlaceIcon";

const PATH = "/orders/customer/addresses";

interface Props {
  onDone: () => void;
  onPicked?: (address: SavedAddress) => void;
  // After a change, for the page that already had the list
  onList?: (list: SavedAddress[]) => void;
}

// The places of the account: choose where to receive, add, change and delete, without leaving the page
export const MyPlaces: React.FC<Props> = ({ onDone, onPicked, onList }) => {
  const { updateUser } = useAuth();
  const [list, setList] = useState<SavedAddress[] | null>(null);
  const [form, setForm] = useState<{ id: number | null; draft: PlaceDraft } | null>(null);
  const [deleting, setDeleting] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const openForm = (address: SavedAddress | null, saved: SavedAddress[]) => {
    setError("");
    setDone("");
    setDeleting(null);
    // The first one starts at the point chosen before having an account
    const before = address || saved.length ? null : getDevicePlace();
    setForm({ id: address?.id ?? null, draft: address ? draftFrom(address) : { ...EMPTY_PLACE, kind: freeKind(saved), ...before } });
  };

  useEffect(() => {
    apiRequest(PATH)
      .then((res) => {
        const saved: SavedAddress[] = res.addresses || [];
        setList(saved);
        if (!saved.length) openForm(null, saved);
      })
      .catch((err) => setError(errorText(err, "No pudimos cargar tus ubicaciones.")));
  }, []);

  const send = async (path: string, method: string, body?: object): Promise<SavedAddress[] | null> => {
    setBusy(true);
    setError("");
    setDone("");
    try {
      const res = await apiRequest(path, { method, ...(body && { body: JSON.stringify(body) }) });
      const saved: SavedAddress[] = res.addresses || [];
      setList(saved);
      if (res.profile) updateUser(res.profile);
      onList?.(saved);
      return saved;
    } catch (err) {
      setError(errorText(err, "No se pudo guardar el cambio."));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const choose = async (address: SavedAddress) => {
    if (address.latitude === null || address.longitude === null) return openForm(address, list ?? []);
    if (!address.isDefault && !(await send(`${PATH}/${address.id}/default`, "POST"))) return;
    onPicked?.(address);
    onDone();
  };

  const remove = async (address: SavedAddress) => {
    const saved = await send(`${PATH}/${address.id}`, "DELETE");
    setDeleting(null);
    if (saved) setDone(`Borramos "${address.label}".`);
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form) return;
    const problem = getPlaceError(form.draft);
    if (problem) return setError(problem);
    // A new place is where they want to receive now
    const saved = await send(form.id ? `${PATH}/${form.id}` : PATH, form.id ? "PUT" : "POST", { ...placePayload(form.draft), ...(!form.id && { isDefault: true }) });
    if (!saved) return;
    setForm(null);
    if (form.id) return setDone("Guardamos los cambios.");
    const added = saved.find((a) => a.isDefault);
    if (added) onPicked?.(added);
    onDone();
  };

  if (form) {
    return (
      <form className="dop-body plc-form" onSubmit={save} noValidate>
        <h3>{form.id ? "Cambiar ubicación" : list?.length ? "Nueva ubicación" : "Agrega tu primera ubicación"}</h3>
        <PlaceFields value={form.draft} onChange={(fields) => setForm((now) => now && { ...now, draft: { ...now.draft, ...fields } })} height="clamp(200px, 34dvh, 300px)" />
        <div className="plc-actions">
          {error && <p className="plc-error" role="alert">{error}</p>}
          {!!list?.length && <button type="button" className="plc-btn" disabled={busy} onClick={() => { setError(""); setForm(null); }}>Cancelar</button>}
          <button type="submit" className="plc-btn is-main" disabled={busy}>{busy ? "Guardando..." : form.id ? "Guardar cambios" : "Guardar y usar"}</button>
        </div>
      </form>
    );
  }

  return (
    <div className="dop-body plc-list">
      {error && <p className="plc-error" role="alert">{error}</p>}
      {!list && !error && <p role="status">Cargando...</p>}
      {done && <p className="plc-done" role="status">{done}</p>}
      {list && list.length > 0 && (
        <ul>
          {list.map((a) => (
            <li key={a.id} className={`plc-row${a.isDefault ? " is-on" : ""}`}>
              {deleting === a.id ? (
                <div className="plc-ask">
                  <p>¿Borrar "{a.label}"?</p>
                  <button type="button" className="plc-btn" autoFocus disabled={busy} onClick={() => setDeleting(null)}>No</button>
                  <button type="button" className="plc-btn is-main" disabled={busy} onClick={() => remove(a)}>Sí, borrar</button>
                </div>
              ) : (
                <>
                  <button type="button" className="plc-pick" disabled={busy} aria-pressed={a.isDefault} onClick={() => choose(a)}>
                    <PlaceIcon label={a.label} />
                    <span>
                      <strong>{a.label}</strong>
                      <span>{a.address}</span>
                      {getAddressReference(a) && <span>{getAddressReference(a)}</span>}
                      {a.latitude === null ? <u>Marcar en el mapa</u> : a.isDefault && <em>Recibes aquí</em>}
                    </span>
                  </button>
                  <button type="button" className="ck-icon-btn" disabled={busy} aria-label={`Cambiar ${a.label}`} onClick={() => openForm(a, list)}><Pencil size={18} aria-hidden="true" /></button>
                  <button type="button" className="ck-icon-btn" disabled={busy} aria-label={`Borrar ${a.label}`} onClick={() => { setDone(""); setDeleting(a.id); }}><Trash2 size={18} aria-hidden="true" /></button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {list?.length === 0 && <p>Todavía no tienes ubicaciones guardadas.</p>}
      {list && (
        <div className="plc-end">
          {list.length < MAX_SAVED_ADDRESSES && <button type="button" className="plc-new" onClick={() => openForm(null, list)}><Plus size={18} aria-hidden="true" /> Agregar ubicación</button>}
          <span>{list.length} de {MAX_SAVED_ADDRESSES}{list.length >= MAX_SAVED_ADDRESSES && ". Borra una para agregar otra."}</span>
        </div>
      )}
    </div>
  );
};
