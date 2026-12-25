import React, { useState } from "react";
import { Gift, Trash2 } from "lucide-react";
import { apiRequest } from "../../utils/api";
import { dayText, type GiftOffer } from "../../utils/birthdayGift";
import { describeChoices, type DishChoice } from "../../utils/dishOptions";
import { errorText } from "../../utils/useLoad";

interface BirthdayBoxProps {
  offer: GiftOffer;
  name: string; // what they get: "Rollos (5 bocados)"
  chosen: DishChoice[] | null;
  price: number;
  problem: string | null;
  onChoose: () => void;
  onRemove: () => void;
  onDateSaved: () => void;
}

// In the first step of the order: the gift, or the question of when the birthday is
export const BirthdayBox: React.FC<BirthdayBoxProps> = ({ offer, name, chosen, price, problem, onChoose, onRemove, onDateSaved }) => {
  const [date, setDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const saveDate = async () => {
    if (!date) return setError("Escribe tu fecha de nacimiento.");
    setSaving(true);
    setError("");
    try {
      await apiRequest("/auth/profile", { method: "PUT", body: JSON.stringify({ birthDate: date }) });
      onDateSaved();
    } catch (err) {
      setError(errorText(err, "No se pudo guardar la fecha. Intenta de nuevo."));
      setSaving(false);
    }
  };

  return (
    <section className="bday" aria-label="Regalo de cumpleaños">
      <Gift size={22} aria-hidden="true" />
      <div>
        {!offer.until ? (
          <>
            <h2>¿Cuándo es tu cumpleaños?</h2>
            <p>Este local te regala {name} una vez al año, en los días de tu cumpleaños. Decirlo es opcional.</p>
            <div className="bday-date">
              <input type="date" className="input-field" aria-label="Tu fecha de nacimiento" value={date} onChange={(e) => setDate(e.target.value)} />
              <button type="button" className="secondary-btn" onClick={saveDate} disabled={saving}>{saving ? "Guardando..." : "Guardar"}</button>
            </div>
            {error && <p className="bday-warn" role="alert">{error}</p>}
          </>
        ) : chosen ? (
          <>
            <h2>Tu regalo: {name}</h2>
            {chosen.length > 0 && <p>{describeChoices(chosen)}</p>}
            {problem && <p className="bday-warn" role="alert">{problem}</p>}
            {chosen.some((choice) => !choice.fixed) && <button type="button" className="pc-choose" onClick={onChoose}>Cambiar</button>}
          </>
        ) : (
          <>
            <h2>¡Feliz cumpleaños! Te regalamos {name}</h2>
            <p>{problem ?? `Va gratis con este pedido. Puedes usarlo hasta el ${dayText(offer.until)}.`}</p>
            {!problem && <button type="button" className="secondary-btn" onClick={onChoose}>Agregar mi regalo</button>}
          </>
        )}
      </div>
      {chosen && (
        <div className="bday-end">
          <strong>{price > 0 ? `$${price.toFixed(2)}` : "Gratis"}</strong>
          <button type="button" className="pc-cart-remove" onClick={onRemove} aria-label="Quitar mi regalo"><Trash2 size={16} /></button>
        </div>
      )}
    </section>
  );
};
