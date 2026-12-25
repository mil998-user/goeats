import React, { useState } from "react";
import { ChevronDown } from "lucide-react";
import { apiRequest } from "../../utils/api";
import { readMapsLink } from "../../utils/mapsLink";
import { errorText } from "../../utils/useLoad";
import type { LocalForm, SetLocal } from "../../utils/useLocalSettings";
import { OpeningHoursEditor } from "../OpeningHoursEditor";
import { MapPicker } from "../MapPicker";
import { Block, Field } from "./parts";

const CITIES = [
  { name: "Quito", lat: -0.1807, lng: -78.4842 },
  { name: "Guayaquil", lat: -2.1894, lng: -79.8891 },
  { name: "Cuenca", lat: -2.9001, lng: -79.0059 },
  { name: "Santo Domingo", lat: -0.253, lng: -79.1754 },
  { name: "Ambato", lat: -1.2491, lng: -78.6168 },
  { name: "Machala", lat: -3.2581, lng: -79.9554 },
  { name: "Manta", lat: -0.9677, lng: -80.7089 },
  { name: "Loja", lat: -3.99313, lng: -79.20422 },
];

const round = (value: number) => Number(value.toFixed(6));

export const LocationTab: React.FC<{ form: LocalForm; set: SetLocal }> = ({ form, set }) => {
  const [link, setLink] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const hasPoint = form.mapLatitude !== null && form.mapLongitude !== null;

  const place = (lat: number, lng: number) => set({ mapLatitude: round(lat), mapLongitude: round(lng) });

  const applyLink = async (raw: string) => {
    const text = raw.trim();
    if (!text) return;
    setResult(null);
    const found = readMapsLink(text);
    if (found) {
      place(found.lat, found.lng);
      setResult({ ok: true, text: "Listo. Revisa en el mapa que el punto esté en la puerta de tu local." });
      return;
    }
    setBusy(true);
    try {
      const res = await apiRequest("/restaurants/resolve-maps-url", { method: "POST", body: JSON.stringify({ url: text }) });
      if (!res.lat || !res.lng) throw new Error(res.message);
      place(Number(res.lat), Number(res.lng));
      setResult({ ok: true, text: "Listo. Revisa en el mapa que el punto esté en la puerta de tu local." });
    } catch (err) {
      setResult({ ok: false, text: errorText(err, "No encontramos el lugar en ese enlace. Mueve el punto en el mapa.") });
    } finally {
      setBusy(false);
    }
  };

  const readNumber = (value: string) => (value.trim() && Number.isFinite(Number(value)) ? Number(value) : null);

  return (
    <>
      <Block title="Dirección" text="La leen el cliente y el motorizado.">
        <Field label="Dirección">
          <input className="input-field" value={form.address} onChange={(e) => set({ address: e.target.value })} />
        </Field>
        <Field label="Referencia (opcional)">
          <input className="input-field" placeholder="Junto al hospital, puerta negra" value={form.reference} onChange={(e) => set({ reference: e.target.value })} />
        </Field>
      </Block>

      <Block title="Punto en el mapa" text="Ponlo en la puerta de tu local. De aquí sale el motorizado y con esta distancia se calcula el envío.">
        {!hasPoint && (
          <>
            <p className="adm-note is-bad" style={{ margin: 0 }}>Todavía no marcas tu local en el mapa. Busca tu calle en el mapa o empieza en una ciudad:</p>
            <div className="set-picks" role="group" aria-label="Empezar en una ciudad">
              {CITIES.map((city) => (
                <button key={city.name} type="button" className="set-pick" onClick={() => place(city.lat, city.lng)}>{city.name}</button>
              ))}
            </div>
          </>
        )}
        <MapPicker lat={form.mapLatitude} lng={form.mapLongitude} label={form.name || "Mi local"} kind="place" onSelect={place} />
        <details className="adm-more">
          <summary>Pegar un enlace o coordenadas <ChevronDown size={16} aria-hidden="true" /></summary>
          <div className="adm-form" style={{ paddingTop: 6 }}>
            <Field label="Enlace del lugar" hint="Sirve el que te compartan de OpenStreetMap o de Google Maps.">
              <input className="input-field" placeholder="https://www.openstreetmap.org/..." value={link} onChange={(e) => setLink(e.target.value)} />
            </Field>
            <div className="set-actions">
              <button type="button" className="adm-btn is-dark" disabled={busy || !link.trim()} onClick={() => applyLink(link)}>{busy ? "Buscando..." : "Usar este enlace"}</button>
            </div>
            {result && <p className={`adm-note ${result.ok ? "is-good" : "is-bad"}`} role="status" style={{ margin: 0 }}>{result.text}</p>}
            <div className="adm-form is-two">
              <Field label="Latitud">
                <input className="input-field" type="number" step="any" value={form.mapLatitude ?? ""} onChange={(e) => set({ mapLatitude: readNumber(e.target.value) })} />
              </Field>
              <Field label="Longitud">
                <input className="input-field" type="number" step="any" value={form.mapLongitude ?? ""} onChange={(e) => set({ mapLongitude: readNumber(e.target.value) })} />
              </Field>
            </div>
          </div>
        </details>
      </Block>

      <Block title="Horario" text="Fuera de este horario no se reciben pedidos en línea.">
        <OpeningHoursEditor value={form.openingHours} onChange={(openingHours) => set({ openingHours })} />
      </Block>
    </>
  );
};
