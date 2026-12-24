import { describeChoices } from "../utils/dishOptions";
import React, { useState } from "react";
import { HelpCircle, MessageSquarePlus, Navigation, Phone } from "lucide-react";
import { DriverOrderActions } from "./DriverOrderActions";
import { RouteMap } from "./RouteMap";
import { hasRoutePoints, navigationLinks, type DriverOrder } from "../utils/driverOrder";

interface Props {
  order: DriverOrder;
  driverName?: string;
  busy: boolean;
  watchGps: boolean; // The location is allowed
  onLocation: (lat: number, lng: number) => void;
  onComplete: () => void;
  onChanged: (message: string) => void;
  onSaveNote: (text: string) => Promise<boolean>;
  onHelp: () => void;
}

// One delivery, one step at a time: first the restaurant, then the customer
export const ActiveDelivery: React.FC<Props> = ({ order, driverName, busy, watchGps, onLocation, onComplete, onChanged, onSaveNote, onHelp }) => {
  const [noteOpen, setNoteOpen] = useState(false);
  const [note, setNote] = useState("");

  const pickedUp = !!order.pickedUpAt;
  const money = order.financialBreakdown;
  const { restaurant } = order;
  const links = pickedUp
    ? navigationLinks(order.deliveryLat, order.deliveryLng, order.deliveryAddress)
    : navigationLinks(restaurant.mapLatitude, restaurant.mapLongitude, restaurant.address);
  const phone = pickedUp ? order.deliveryPhone : restaurant.phone;
  const amount = money ? (pickedUp ? money.collectFromCustomer : money.providerPay) : null;

  const saveNote = async () => {
    if (await onSaveNote(note)) {
      setNote("");
      setNoteOpen(false);
    }
  };

  return (
    <article className="drv-job" data-testid="active-delivery" data-step={pickedUp ? "deliver" : "pickup"}>
      <header className="drv-job-head">
        <p className="drv-muted">Pedido #{order.id} · {pickedUp ? restaurant.name : "por retirar"}</p>
        <h2>{pickedUp ? `Entrega a ${order.customerName}` : `Retira en ${restaurant.name}`}</h2>
        <p className="drv-address">{(pickedUp ? order.deliveryAddress : restaurant.address) || "Sin dirección escrita. Llama para confirmarla."}</p>
        {pickedUp && order.deliveryObservation && <p className="drv-reference">{order.deliveryObservation}</p>}
      </header>

      <div className="drv-go">
        {links && (
          <a className="drv-btn is-dark" href={links.google} target="_blank" rel="noreferrer">
            <Navigation size={20} aria-hidden="true" /> Cómo llegar
          </a>
        )}
        {links && <a className="drv-btn" href={links.waze} target="_blank" rel="noreferrer">Waze</a>}
        {phone && (
          <a className="drv-btn" href={`tel:${phone}`} aria-label={pickedUp ? "Llamar al cliente" : "Llamar al local"}>
            <Phone size={20} aria-hidden="true" /> Llamar
          </a>
        )}
      </div>

      {amount !== null && (
        <div className="drv-money" data-testid="driver-money">
          {amount > 0 ? (
            <>
              <span>{pickedUp ? "Cobra al cliente" : "Paga en el local"}</span>
              <strong>${amount.toFixed(2)}</strong>
            </>
          ) : (
            <strong className="drv-money-none">{pickedUp ? "No cobres nada: ya está pagado" : "No pagues nada en el local"}</strong>
          )}
        </div>
      )}

      <DriverOrderActions
        orderId={order.id}
        pickedUpAt={order.pickedUpAt}
        requiresPin={order.requiresPin}
        busy={busy}
        onComplete={onComplete}
        onChanged={onChanged}
      >
        {hasRoutePoints(order) ? (
          <div className="drv-map">
            <RouteMap
              orderId={order.id}
              restaurantName={restaurant.name}
              restaurantAddress={restaurant.address}
              restaurantLat={restaurant.mapLatitude}
              restaurantLng={restaurant.mapLongitude}
              deliveryAddress={order.deliveryAddress}
              customerName={order.customerName}
              deliveryLat={order.deliveryLat}
              deliveryLng={order.deliveryLng}
              driverLat={order.driverLat}
              driverLng={order.driverLng}
              driverName={driverName}
              status={order.status}
              isDriverView={true}
              watchGps={watchGps}
              onDriverLocationUpdate={onLocation}
              height="300px"
            />
          </div>
        ) : (
          <p className="drv-notice">Falta un punto en el mapa de este pedido. Guíate por la dirección o llama.</p>
        )}

        <section className="drv-facts">
          <h3>Qué llevas</h3>
          <ul>
            {order.items.map((it) => (
              <li key={it.id}>
                <strong>{it.quantity}</strong> {it.variant.menuItem.name} ({it.variant.name}){it.choices && `. ${describeChoices(it.choices)}`}
              </li>
            ))}
          </ul>
          {order.comments && <p className="drv-reference">Nota del cliente: {order.comments}</p>}
          <dl>
            {!pickedUp && (
              <div>
                <dt>Después entregas en</dt>
                <dd>{order.deliveryAddress}</dd>
              </div>
            )}
            {!pickedUp && money && (
              <div>
                <dt>Cobras al cliente</dt>
                <dd>{money.collectFromCustomer > 0 ? `$${money.collectFromCustomer.toFixed(2)}` : "Nada, ya está pagado"}</dd>
              </div>
            )}
            <div>
              <dt>Ganas</dt>
              <dd>${(money?.driverEarnings ?? order.shippingCost).toFixed(2)}</dd>
            </div>
          </dl>
        </section>

        {noteOpen ? (
          <div className="drv-note">
            <label htmlFor={`drv-note-${order.id}`}>Observación de la entrega</label>
            <input
              id={`drv-note-${order.id}`}
              type="text"
              className="input-field"
              placeholder="Ej. El portón es el negro"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <div className="drv-go">
              <button type="button" className="drv-btn" onClick={() => setNoteOpen(false)}>Volver</button>
              <button type="button" className="drv-btn is-dark" disabled={busy} onClick={saveNote}>Guardar</button>
            </div>
          </div>
        ) : (
          <div className="drv-go">
            <button type="button" className="drv-btn" onClick={() => setNoteOpen(true)}>
              <MessageSquarePlus size={18} aria-hidden="true" /> Observación
            </button>
            <button type="button" className="drv-btn" onClick={onHelp}>
              <HelpCircle size={18} aria-hidden="true" /> Tengo un problema
            </button>
          </div>
        )}
      </DriverOrderActions>
    </article>
  );
};
