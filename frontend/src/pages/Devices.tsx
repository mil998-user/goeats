import React, { lazy, Suspense, useState } from "react";
import { Link } from "react-router-dom";
import { Monitor, Smartphone } from "lucide-react";
import { appConfirm } from "../components/AppDialogs";
import { APP, IS_APP } from "../platform/app";
import { PushSettings } from "../components/PushSettings";
import { useNow } from "../hooks/useNow";
import { apiRequest } from "../utils/api";
import { errorText, useLoad } from "../utils/useLoad";
import "../styles/admin.css";

const PhoneCare = IS_APP && APP === "socios" ? lazy(() => import("../platform/PhoneCare").then((m) => ({ default: m.PhoneCare }))) : null;

interface Device {
  id: number;
  app: string;
  label: string;
  lastSeenAt: string;
  pushOn: boolean;
  current: boolean;
}
const loadDevices = async (): Promise<Device[]> => (await apiRequest("/devices")).devices;
const APP_NAME: Record<string, string> = { goeats: "App GoEats", socios: "App GoEats Socios" };

function lastUse(iso: string, now: number) {
  const minutes = Math.floor((now - new Date(iso).getTime()) / 60000);
  if (minutes < 10) return "En uso hace un momento";
  if (minutes < 60) return `Último uso hace ${minutes} min`;
  if (minutes < 24 * 60) return `Último uso hace ${Math.floor(minutes / 60)} h`;
  return `Último uso el ${new Date(iso).toLocaleDateString("es-EC", { day: "numeric", month: "short" })}`;
}

export const Devices: React.FC = () => {
  const { data, error, reload } = useLoad(loadDevices);
  const now = useNow(60000);
  const [busy, setBusy] = useState(0);
  const [problem, setProblem] = useState("");

  const close = async (device: Device) => {
    if (!(await appConfirm(`¿Cerrar tu sesión en ${device.label}? Para volver a entrar ahí hará falta tu contraseña.`, "Cerrar sesión", "Volver"))) return;
    setBusy(device.id);
    setProblem("");
    try {
      await apiRequest(`/devices/${device.id}`, { method: "DELETE" });
    } catch (err) {
      setProblem(errorText(err));
    }
    await reload();
    setBusy(0);
  };

  return (
    <div className="adm" style={{ maxWidth: 820 }}>
      <div className="adm-head">
        <div>
          <h1>Avisos y aparatos</h1>
          <p>Elige dónde recibes avisos y revisa dónde está abierta tu cuenta.</p>
        </div>
      </div>
      <PushSettings />
      {PhoneCare && <Suspense><PhoneCare /></Suspense>}
      <section className="adm-block">
        <div className="adm-block-head">
          <div>
            <h2>Tu cuenta está abierta en</h2>
            <p>Si no reconoces alguno, ciérralo y cambia tu contraseña.</p>
          </div>
        </div>
        {(problem || error) && <p className="adm-note is-bad" role="alert">{problem || error}</p>}
        {!data ? (
          !error && <p className="adm-empty">Cargando...</p>
        ) : data.length === 0 ? (
          <p className="adm-empty">Todavía no hay aparatos registrados. Aparecerán la próxima vez que entres.</p>
        ) : (
          <ul className="adm-list">
            {data.map((device) => (
              <li key={device.id} className="adm-row">
                {device.app === "web" ? <Monitor size={22} aria-hidden="true" /> : <Smartphone size={22} aria-hidden="true" />}
                <div className="adm-row-main">
                  <div className="adm-row-name">{device.label}{device.current && <span className="adm-tag is-good">Este aparato</span>}</div>
                  <div className="adm-meta">
                    {APP_NAME[device.app] && <span>{APP_NAME[device.app]}</span>}
                    <span>{lastUse(device.lastSeenAt, now)}</span>
                    {device.pushOn && <span>Recibe avisos</span>}
                  </div>
                </div>
                {!device.current && (
                  <div className="adm-row-end"><button type="button" className="adm-btn" disabled={busy === device.id} onClick={() => close(device)}>Cerrar sesión ahí</button></div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="adm-meta"><Link to="/eliminar-cuenta">Eliminar mi cuenta</Link></p>
    </div>
  );
};
