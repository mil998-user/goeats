import React, { useEffect, useState } from "react";
import { Briefcase, Home, MapPin, Pencil, Plus, Trash2 } from "lucide-react";
import { apiRequest } from "../../utils/api";
import { useAuth } from "../../context/AuthContext";
import { appConfirm } from "../AppDialogs";
import { LocationPickerMap } from "../LocationPickerMap";
import { getAddressReference, MAX_SAVED_ADDRESSES, type SavedAddress } from "../../utils/addresses";

export interface DeliveryPlace {
  address: string;
  lat: number | null;
  lng: number | null;
  reference: string;
}

interface Props {
  saved: SavedAddress[];
  onSavedChange: (list: SavedAddress[]) => void;
  selectedId: number | null;
  // The place in use when it is not one of the saved ones
  current: DeliveryPlace | null;
  onPickSaved: (address: SavedAddress) => void;
  onUseOnce: (place: DeliveryPlace) => void;
  canSave: boolean;
  // While the form is open the place is not decided yet
  onEditing: (editing: boolean) => void;
  restaurant: { name: string; lat: number | null; lng: number | null };
}

interface FormState extends DeliveryPlace {
  // null adds a new place
  editing: SavedAddress | null;
  kind: string;
  otherName: string;
  save: boolean;
}

const KINDS = ["Casa", "Trabajo", "Otra"];

const PlaceIcon: React.FC<{ label: string }> = ({ label }) => {
  const Icon = /casa|hogar/i.test(label) ? Home : /trabajo|oficina/i.test(label) ? Briefcase : MapPin;
  return <Icon size={20} aria-hidden="true" />;
};

export const AddressPicker: React.FC<Props> = ({ saved, onSavedChange, selectedId, current, onPickSaved, onUseOnce, canSave, onEditing, restaurant }) => {
  const { updateUser } = useAuth();
  const isFull = saved.length >= MAX_SAVED_ADDRESSES;

  const blankForm = (from?: DeliveryPlace | null): FormState => ({
    editing: null,
    kind: KINDS.find((k) => !saved.some((a) => a.label === k)) || "Otra",
    otherName: "",
    save: canSave && !isFull,
    address: from?.address || "",
    lat: from?.lat ?? null,
    lng: from?.lng ?? null,
    reference: from?.reference || "",
  });

  const [form, setForm] = useState<FormState | null>(() => (saved.length === 0 && !current ? blankForm() : null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isEditing = form !== null;
  useEffect(() => {
    onEditing(isEditing);
    return () => onEditing(false);
  }, [isEditing, onEditing]);

  const openForm = (next: FormState) => {
    setError(null);
    setForm(next);
  };
  const editSaved = (a: SavedAddress) =>
    openForm({
      editing: a,
      kind: KINDS.includes(a.label) ? a.label : "Otra",
      otherName: KINDS.includes(a.label) ? "" : a.label,
      save: true,
      address: a.address,
      lat: a.latitude,
      lng: a.longitude,
      reference: a.references || "",
    });
  const patch = (fields: Partial<FormState>) => setForm((f) => (f ? { ...f, ...fields } : f));

  const remove = async (a: SavedAddress) => {
    if (!(await appConfirm(`¿Borrar la ubicación "${a.label}"?`, "Borrar"))) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest(`/orders/customer/addresses/${a.id}`, { method: "DELETE" });
      const list: SavedAddress[] = res.addresses || [];
      onSavedChange(list);
      if (res.profile) updateUser(res.profile);
      if (a.id === selectedId) {
        if (list[0]) onPickSaved(list[0]);
        else {
          onUseOnce({ address: "", lat: null, lng: null, reference: "" });
          setForm({ ...blankForm(), kind: "Casa", save: canSave });
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo borrar la ubicación.");
    } finally {
      setBusy(false);
    }
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form) return;
    const label = form.kind === "Otra" ? form.otherName.trim() : form.kind;
    if (form.lat == null || form.lng == null) return setError("Toca el mapa o busca tu calle para marcar dónde te entregamos.");
    if (form.address.trim().length < 3) return setError("Escribe la dirección.");
    if (form.save && !label) return setError("Ponle un nombre a esta ubicación, por ejemplo: Casa de mi mamá.");

    if (!form.save) {
      onUseOnce({ address: form.address.trim(), lat: form.lat, lng: form.lng, reference: form.reference.trim() });
      setForm(null);
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const { editing } = form;
      const res = await apiRequest(editing ? `/orders/customer/addresses/${editing.id}` : "/orders/customer/addresses", {
        method: editing ? "PUT" : "POST",
        body: JSON.stringify({
          label,
          address: form.address.trim(),
          latitude: form.lat,
          longitude: form.lng,
          floorApartment: editing?.floorApartment ?? null,
          secondaryStreet: editing?.secondaryStreet ?? null,
          references: form.reference.trim(),
        }),
      });
      const list: SavedAddress[] = res.addresses || [];
      onSavedChange(list);
      if (res.profile) updateUser(res.profile);
      const target = editing ? list.find((a) => a.id === editing.id) : [...list].sort((a, b) => b.id - a.id)[0];
      if (target) onPickSaved(target);
      setForm(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar la ubicación.");
    } finally {
      setBusy(false);
    }
  };

  if (form) {
    const hasOtherPlaces = saved.length > 0 || Boolean(current);
    return (
      <form className="ck-place-form" onSubmit={submit} noValidate>
        <h3 className="ck-sub">{form.editing ? `Cambiar "${form.editing.label}"` : "Nueva ubicación"}</h3>
        <LocationPickerMap
          key={form.editing?.id ?? "nueva"}
          initialLat={form.lat ?? undefined}
          initialLng={form.lng ?? undefined}
          restaurantLat={restaurant.lat ?? undefined}
          restaurantLng={restaurant.lng ?? undefined}
          restaurantName={restaurant.name}
          showRestaurantLocation={restaurant.lat != null && restaurant.lng != null}
          onLocationSelect={(lat, lng, address) => patch(address ? { lat, lng, address } : { lat, lng })}
          height="260px"
        />
        <div className="input-group">
          <label htmlFor="ck-address">Dirección</label>
          <input id="ck-address" className="input-field" maxLength={300} value={form.address} onChange={(e) => patch({ address: e.target.value })} placeholder="Ej: 24 de Mayo y Mercadillo" />
        </div>
        <div className="input-group">
          <label htmlFor="ck-reference">Referencia (opcional)</label>
          <input id="ck-reference" className="input-field" maxLength={200} value={form.reference} onChange={(e) => patch({ reference: e.target.value })} placeholder="Ej: casa blanca, portón negro, timbre 3" />
        </div>

        {canSave && !form.editing && (isFull ? (
          <p className="ck-hint">Ya tienes {MAX_SAVED_ADDRESSES} ubicaciones guardadas, el máximo. Esta se usará solo en este pedido.</p>
        ) : (
          <label className="ck-check">
            <input type="checkbox" checked={form.save} onChange={(e) => patch({ save: e.target.checked })} />
            Guardar para mis próximos pedidos
          </label>
        ))}

        {form.save && (
          <fieldset className="ck-kinds">
            <legend>Nombre de la ubicación</legend>
            <div>
              {KINDS.map((kind) => (
                <button key={kind} type="button" className="pc-pick" aria-pressed={form.kind === kind} onClick={() => patch({ kind })}>
                  {kind}
                </button>
              ))}
            </div>
            {form.kind === "Otra" && (
              <input className="input-field" aria-label="Escribe el nombre" maxLength={40} value={form.otherName} onChange={(e) => patch({ otherName: e.target.value })} placeholder="Ej: Casa de mi mamá" />
            )}
          </fieldset>
        )}

        {error && <p className="ck-error" role="alert">{error}</p>}
        <div className="ck-place-actions">
          {hasOtherPlaces && (
            <button type="button" className="secondary-btn" disabled={busy} onClick={() => { setError(null); setForm(null); }}>Cancelar</button>
          )}
          <button type="submit" className="ck-dark-btn" disabled={busy}>
            {busy ? "Guardando..." : form.save ? "Guardar y usar" : "Usar esta ubicación"}
          </button>
        </div>
      </form>
    );
  }

  return (
    <div>
      <ul className="ck-places" role="radiogroup" aria-label="Ubicación de entrega">
        {saved.map((a) => {
          const reference = getAddressReference(a);
          return (
            <li key={a.id} className={a.id === selectedId ? "ck-place is-on" : "ck-place"}>
              <button type="button" className="ck-place-main" role="radio" aria-checked={a.id === selectedId} onClick={() => onPickSaved(a)}>
                <PlaceIcon label={a.label} />
                <span>
                  <strong>{a.label}</strong>
                  <span>{a.address}</span>
                  {reference && <small>{reference}</small>}
                  {a.latitude == null && <small className="ck-warn">Falta marcarla en el mapa</small>}
                </span>
              </button>
              <button type="button" className="ck-icon-btn" disabled={busy} onClick={() => editSaved(a)} aria-label={`Cambiar ${a.label}`}><Pencil size={17} /></button>
              <button type="button" className="ck-icon-btn" disabled={busy} onClick={() => remove(a)} aria-label={`Borrar ${a.label}`}><Trash2 size={17} /></button>
            </li>
          );
        })}
        {current && (
          <li className="ck-place is-on">
            <button type="button" className="ck-place-main" role="radio" aria-checked="true">
              <MapPin size={20} aria-hidden="true" />
              <span>
                <strong>Solo para este pedido</strong>
                <span>{current.address}</span>
                {current.reference && <small>{current.reference}</small>}
                {current.lat == null && <small className="ck-warn">Falta marcarla en el mapa</small>}
              </span>
            </button>
            <button type="button" className="ck-icon-btn" onClick={() => openForm({ ...blankForm(current), save: false })} aria-label="Cambiar esta ubicación"><Pencil size={17} /></button>
          </li>
        )}
      </ul>
      {error && <p className="ck-error" role="alert">{error}</p>}
      <div className="ck-places-foot">
        <button type="button" className="ck-add" onClick={() => openForm(blankForm())}>
          <Plus size={18} aria-hidden="true" /> {isFull ? "Usar otra ubicación" : "Agregar ubicación"}
        </button>
        {canSave && <span>{Math.min(saved.length, MAX_SAVED_ADDRESSES)} de {MAX_SAVED_ADDRESSES} guardadas</span>}
      </div>
    </div>
  );
};
