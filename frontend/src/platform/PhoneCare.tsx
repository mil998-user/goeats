import { useEffect, useState } from "react";
import { useAuth } from "../context/AuthContext";
import { SwitchRow } from "../components/settings/parts";
import { careSteps } from "./rules";
import { isAwakeOn, Phone, setAwakeOn } from "./socios";

// Only in GoEats Socios: what keeps a phone from missing an order
export const PhoneCare = () => {
  const { user } = useAuth();
  const [power, setPower] = useState<{ brand: string; unrestricted: boolean } | null>(null);
  const [awake, setAwake] = useState(isAwakeOn);
  const [problem, setProblem] = useState("");
  const usesScreen = user?.role !== "MOTORIZADO" && user?.role !== "SUPER_ADMIN";

  useEffect(() => {
    // Coming back from the settings of the phone, it is read again
    const read = () => void Phone.power().then(setPower, () => {});
    read();
    document.addEventListener("visibilitychange", read);
    return () => document.removeEventListener("visibilitychange", read);
  }, []);

  return (
    <section className="adm-block">
      <div className="adm-block-head">
        <div>
          <h2>Para no perder avisos</h2>
          <p>Algunos teléfonos cierran las aplicaciones para ahorrar batería, y dejan de avisar.</p>
        </div>
      </div>
      {power && (
        <p className={`adm-note ${power.unrestricted ? "is-good" : "is-bad"}`}>
          {power.unrestricted ? "La batería de este teléfono no detiene a GoEats Socios." : "El ahorro de batería puede callar a GoEats Socios en este teléfono."}
        </p>
      )}
      <ol className="care-steps">
        {careSteps(power?.brand ?? "").map((step) => <li key={step}>{step}</li>)}
      </ol>
      <button type="button" className="adm-btn is-dark" onClick={() => Phone.openAppSettings().catch(() => setProblem("Ábrelos en Ajustes, Aplicaciones, GoEats Socios."))}>Abrir ajustes del teléfono</button>
      {problem && <p className="adm-note is-bad" role="alert">{problem}</p>}
      {usesScreen && (
        <div className="care-screen"><SwitchRow
          title="Pantalla siempre encendida"
          text="En Caja, Pedidos, Mesas y Cocina, mientras GoEats esté abierto. Conéctalo a la corriente."
          checked={awake}
          onChange={(on: boolean) => {
            setAwakeOn(on);
            setAwake(on);
            window.dispatchEvent(new Event("goeats-awake"));
          }}
        /></div>
      )}
    </section>
  );
};
