// A customer asks to deliver or to open a restaurant with the same account
import React, { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Bike, Car, Link as LinkIcon, MapPin, Phone, Store } from "lucide-react";
import { BrandLoader } from "../components/BrandLoader";
import { Field } from "../components/auth/AuthField";
import { useAuth } from "../context/AuthContext";
import { useAccountStatus } from "../hooks/useAccountStatus";
import { apiRequest } from "../utils/api";
import { getPhoneError } from "../utils/accountValidation";
import { slugFrom } from "../utils/slug";
import "../styles/admin.css";
import "../styles/auth.css";

type Kind = "driver" | "restaurant";
const VEHICLES = [["MOTO", "Moto", Bike], ["BICI", "Bicicleta", Bike], ["AUTO", "Auto", Car]] as const;

export const WorkWithUs: React.FC = () => {
  const { user } = useAuth();
  const { status, failed, reload } = useAccountStatus(user?.id);
  const [params, setParams] = useSearchParams();
  const kind: Kind = params.get("como") === "restaurant" ? "restaurant" : "driver";
  const [vehicleType, setVehicleType] = useState<string>("MOTO");
  const [vehiclePlate, setVehiclePlate] = useState("");
  const [restaurantName, setRestaurantName] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [slug, setSlug] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);

  if (!status) {
    return failed
      ? <div className="adm"><p className="adm-empty">No se pudo cargar. <button type="button" className="adm-btn" onClick={reload}>Reintentar</button></p></div>
      : <BrandLoader label="Cargando..." />;
  }
  const { request, identity } = status;
  // In the GoEats app, whoever already works is seen as a customer
  if (status.role !== "CUSTOMER") {
    return <div className="adm work"><p className="adm-empty">Tu cuenta ya trabaja con GoEats. Entra a tu panel en la web o en la app GoEats Socios.</p></div>;
  }
  const completeNow = () => {
    sessionStorage.removeItem("goeats_identity_later");
    window.location.reload();
  };
  const waiting = request && request.status !== "REJECTED";

  const problem = () => {
    if (kind === "driver") return vehicleType === "BICI" || /^[A-Z0-9-]{5,9}$/.test(vehiclePlate.trim()) ? null : "Escribe la placa del vehículo (ej. ABC-1234).";
    if (restaurantName.trim().length < 2) return "Escribe el nombre de tu restaurante.";
    if (address.trim().length < 5) return "Escribe la dirección del local.";
    return getPhoneError(phone) ?? (/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) ? null : "El enlace solo puede tener letras, números y guiones.");
  };
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const wrong = problem();
    setError(wrong ?? "");
    if (wrong) return;
    setSending(true);
    try {
      const body = kind === "driver" ? { vehicleType, vehiclePlate: vehiclePlate.trim() } : { restaurantName, address, phone, slug };
      await apiRequest(`/auth/become-${kind === "driver" ? "driver" : "owner"}`, { method: "POST", body: JSON.stringify(body) });
      await reload();
      window.scrollTo(0, 0);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="adm work">
      <header className="adm-head"><div><h1>Trabaja con GoEats</h1><p>Con tu misma cuenta. Sigues pidiendo comida como siempre.</p></div></header>
      {waiting ? (
        <div className="adm-note" role="status" data-testid="work-waiting">
          <span><strong>{request.kind === "driver" ? "Tu solicitud para repartir está en revisión." : `La solicitud de ${request.name} está en revisión.`}</strong> Te avisamos por correo y aquí mismo cuando la aprueben.</span>
          <Link className="adm-btn" to="/restaurants">Pedir comida</Link>
        </div>
      ) : (
        <>
          {request && <div className="adm-note is-bad" role="status"><span>{request.kind === "driver" ? "Tu solicitud para repartir no fue aprobada." : `La solicitud de ${request.name} no fue aprobada.`}{request.note && ` Motivo: ${request.note}`} Puedes corregirla y enviarla otra vez.</span></div>}
          <div className="adm-chips adm-tools" role="group" aria-label="Qué quieres hacer">
            {([["driver", "Quiero repartir"], ["restaurant", "Tengo un restaurante"]] as const).map(([key, label]) => (
              <button key={key} type="button" aria-pressed={kind === key} onClick={() => { setParams({ como: key }, { replace: true }); setError(""); }}>{label}</button>
            ))}
          </div>
          {identity.needed ? (
            identity.inReview ? (
              <p className="adm-empty">Estamos revisando tu identificación. Cuando esté lista podrás enviar tu solicitud.</p>
            ) : (
              <div className="adm-note"><span>Primero completa tu cédula o pasaporte.</span><button type="button" className="adm-btn" onClick={completeNow}>Completar</button></div>
            )
          ) : (
            <form className="au-scope work-form" onSubmit={send} noValidate>
              {error && <p className="au-error" role="alert">{error}</p>}
              {kind === "driver" ? (
                <>
                  <div className="au-chips" role="radiogroup" aria-label="Vehículo">
                    {VEHICLES.map(([id, label, Icon]) => (
                      <button key={id} type="button" role="radio" aria-checked={vehicleType === id} className={`au-chip${vehicleType === id ? " is-selected" : ""}`} onClick={() => setVehicleType(id)}><Icon size={18} aria-hidden="true" /> {label}</button>
                    ))}
                  </div>
                  {vehicleType !== "BICI" && (
                    <Field label="Placa" icon={Car}><input className="au-input" placeholder="Ej. ABC-1234" maxLength={9} value={vehiclePlate} onChange={(e) => setVehiclePlate(e.target.value.toUpperCase())} /></Field>
                  )}
                  {!user?.phone && <p className="au-hint">También necesitas un celular en <Link to="/customer/profile">tu perfil</Link>.</p>}
                </>
              ) : (
                <>
                  <Field label="Nombre del restaurante" icon={Store}><input className="au-input" placeholder="Ej. Picantería El Sabor" maxLength={150} value={restaurantName} onChange={(e) => { setRestaurantName(e.target.value); setSlug(slugFrom(e.target.value)); }} /></Field>
                  <Field label="Dirección del local" icon={MapPin}><input className="au-input" placeholder="Ej. Av. Universitaria y 10 de Agosto" maxLength={190} value={address} onChange={(e) => setAddress(e.target.value)} /></Field>
                  <Field label="Teléfono del local" icon={Phone}><input type="tel" className="au-input" placeholder="Ej. 0991234567" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
                  <Field label="Enlace de tu menú" icon={LinkIcon} hint={`/r/${slug || "tu-restaurante"}`}><input className="au-input" placeholder="tu-restaurante" maxLength={100} value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} /></Field>
                </>
              )}
              <button type="submit" className="au-btn au-btn-primary" disabled={sending}>{sending ? "Enviando..." : "Enviar solicitud"}</button>
            </form>
          )}
        </>
      )}
    </div>
  );
};
