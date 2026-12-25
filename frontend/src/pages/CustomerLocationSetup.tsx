import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { PlaceKind } from "../components/checkout/PlaceKind";
import { MapPicker } from "../components/MapPicker";
import { useAuth } from "../context/AuthContext";
import { getDevicePlace } from "../hooks/usePlace";
import { getAddressReference, MAX_SAVED_ADDRESSES, PLACE_KINDS, type SavedAddress } from "../utils/addresses";
import { apiRequest } from "../utils/api";
import { errorText, useLoad } from "../utils/useLoad";
import "../styles/checkout.css";

const PROFILE = "/customer/profile";
const loadAddresses = async (): Promise<SavedAddress[]> => (await apiRequest("/orders/customer/addresses")).addresses || [];

// Two steps: the point on the map and how to find the door.
// Without parameters it is the first place of a new customer, ?new=1 adds one and ?edit=ID changes one
export const CustomerLocationSetup: React.FC = () => {
  const [params] = useSearchParams();
  const { data, error, reload } = useLoad(loadAddresses);
  const editId = Number(params.get("edit")) || null;
  const fromProfile = editId !== null || params.get("new") === "1";
  // Only the pages to order are accepted as the place to go back to
  const returnTo = params.get("returnTo") ?? "";
  const back = /^\/(r\/[a-z0-9-]+|restaurants)?$/.test(returnTo) ? returnTo : fromProfile ? PROFILE : "/restaurants";

  const editing = editId ? data?.find((item) => item.id === editId) : undefined;
  const problem = !data
    ? error
    : editId && !editing
      ? "Esa ubicación ya no existe."
      : !editId && data.length >= MAX_SAVED_ADDRESSES
        ? `Ya tienes ${MAX_SAVED_ADDRESSES} ubicaciones guardadas, el máximo. Borra una para agregar otra.`
        : "";

  if (problem || !data) {
    return (
      <main className="ck-page">
        <div className="ck-body is-single">
          {problem ? (
            <div>
              <p className="ck-error" role="alert">{problem}</p>
              <div className="ck-place-actions">
                {!data && <button type="button" className="ck-dark-btn" onClick={reload}>Reintentar</button>}
                <BackButton to={back} label={back === PROFILE ? "Volver a mi perfil" : "Ver restaurantes"} />
              </div>
            </div>
          ) : (
            <p className="ck-hint" role="status">Cargando...</p>
          )}
        </div>
      </main>
    );
  }
  return <LocationForm saved={data} editing={editing} back={back} after={fromProfile ? back : back === "/restaurants" ? "/restaurants?setup_preferences=true" : back} canSkip={!fromProfile} />;
};

const BackButton: React.FC<{ to: string; label: string }> = ({ to, label }) => {
  const navigate = useNavigate();
  return <button type="button" className="secondary-btn" onClick={() => navigate(to, { replace: true })}>{label}</button>;
};

interface FormProps {
  saved: SavedAddress[];
  editing?: SavedAddress;
  back: string;
  after: string;
  canSkip: boolean;
}

const LocationForm: React.FC<FormProps> = ({ saved, editing, back, after, canSkip }) => {
  const navigate = useNavigate();
  const { updateUser } = useAuth();
  const [step, setStep] = useState<1 | 2>(1);
  const [form, setForm] = useState(() => {
    const free = PLACE_KINDS.find((kind) => !saved.some((item) => item.label === kind)) || "Otra";
    const isKnown = !editing || PLACE_KINDS.includes(editing.label);
    // The point chosen before having an account
    const before = editing || saved.length ? null : getDevicePlace();
    return {
      lat: editing?.latitude ?? before?.lat ?? null,
      lng: editing?.longitude ?? before?.lng ?? null,
      address: editing?.address ?? before?.address ?? "",
      floor: editing?.floorApartment ?? "",
      // Older places keep the crossing street apart: here it is one single reference
      reference: editing ? getAddressReference({ ...editing, floorApartment: null }) : "",
      kind: !editing ? free : isKnown ? editing.label : "Otra",
      otherName: isKnown ? "" : editing!.label,
    };
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const titleRef = useRef<HTMLHeadingElement>(null);
  const patch = (fields: Partial<typeof form>) => setForm((current) => ({ ...current, ...fields }));
  const hasPoint = form.lat !== null && form.lng !== null;

  // Each step starts at the top, also for screen readers
  useEffect(() => {
    window.scrollTo(0, 0);
    titleRef.current?.focus({ preventScroll: true });
  }, [step]);

  const goTo = (next: 1 | 2) => {
    setError("");
    setStep(next);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (step === 1) {
      if (hasPoint) goTo(2);
      return;
    }
    const label = form.kind === "Otra" ? form.otherName.trim() : form.kind;
    if (form.address.trim().length < 3) return setError("Escribe la dirección.");
    if (!label) return setError("Ponle un nombre a esta ubicación, por ejemplo: Casa de mi mamá.");

    setSaving(true);
    setError("");
    try {
      const res = await apiRequest(`/orders/customer/addresses${editing ? `/${editing.id}` : ""}`, {
        method: editing ? "PUT" : "POST",
        body: JSON.stringify({
          label,
          address: form.address.trim(),
          latitude: form.lat,
          longitude: form.lng,
          floorApartment: form.floor.trim(),
          secondaryStreet: null,
          references: form.reference.trim(),
        }),
      });
      if (res.profile) updateUser(res.profile);
      navigate(after, { replace: true });
    } catch (err) {
      setError(errorText(err, "No se pudo guardar la ubicación."));
      setSaving(false);
    }
  };

  return (
    <main className="ck-page">
      <header className="ck-top">
        <div className="ck-top-inner is-single">
          <div className="ck-top-row">
            <button type="button" className="ck-icon-btn" aria-label="Volver" onClick={() => (step === 2 ? goTo(1) : navigate(back, { replace: true }))}>
              <ArrowLeft size={22} aria-hidden="true" />
            </button>
            <p>{editing ? `Cambiar "${editing.label}"` : saved.length ? "Nueva ubicación" : "Tu primera ubicación"}</p>
            {canSkip && <button type="button" className="ck-add ck-skip" onClick={() => navigate(back, { replace: true })}>Ahora no</button>}
          </div>
          <ol className="ck-steps">
            {(["Mapa", "Detalles"] as const).map((name, index) => (
              <li key={name} className={step === index + 1 ? "is-now" : step > index + 1 ? "is-done" : ""} aria-current={step === index + 1 ? "step" : undefined}>
                <button type="button" disabled={step <= index + 1} onClick={() => goTo(1)}>{index + 1}. {name}</button>
              </li>
            ))}
          </ol>
        </div>
      </header>

      <form className="ck-body is-single" onSubmit={submit} noValidate>
        <div>
          {step === 1 ? (
            <>
              <h1 className="ck-title" ref={titleRef} tabIndex={-1}>¿Dónde te entregamos?</h1>
              <p className="ck-hint">El motorizado llega al punto que marques aquí.</p>
              <MapPicker
                lat={form.lat}
                lng={form.lng}
                label={hasPoint ? "Aquí te entregamos" : "Mueve este punto"}
                onSelect={(lat, lng, address) => patch(address === undefined ? { lat, lng } : { lat, lng, address })}
                height="clamp(240px, 40dvh, 480px)"
              />
            </>
          ) : (
            <>
              <h1 className="ck-title" ref={titleRef} tabIndex={-1}>¿Cómo encontramos tu puerta?</h1>
              <div className="ck-place-form">
                <div className="input-group">
                  <label htmlFor="loc-address">Dirección</label>
                  <input id="loc-address" className="input-field" maxLength={300} value={form.address} onChange={(e) => patch({ address: e.target.value })} placeholder="Ej: 24 de Mayo y Mercadillo" />
                </div>
                <div className="input-group">
                  <label htmlFor="loc-floor">Piso o departamento (opcional)</label>
                  <input id="loc-floor" className="input-field" maxLength={120} value={form.floor} onChange={(e) => patch({ floor: e.target.value })} placeholder="Ej: piso 2, departamento 3B" />
                </div>
                <div className="input-group">
                  <label htmlFor="loc-reference">Referencia (opcional)</label>
                  <input id="loc-reference" className="input-field" maxLength={500} value={form.reference} onChange={(e) => patch({ reference: e.target.value })} placeholder="Ej: casa blanca, portón negro, frente al parque" />
                </div>
                <PlaceKind kind={form.kind} otherName={form.otherName} onChange={patch} />
              </div>
            </>
          )}
          {error && <p className="ck-error" role="alert">{error}</p>}
          <div className="ck-foot">
            {step === 1 ? (
              <button key="next" type="submit" className="glow-btn" disabled={!hasPoint}>{hasPoint ? "Continuar" : "Marca un punto para continuar"}</button>
            ) : (
              <button key="save" type="submit" className="glow-btn" disabled={saving}>{saving ? "Guardando..." : "Guardar ubicación"}</button>
            )}
          </div>
        </div>
      </form>
    </main>
  );
};
