import React, { useState } from "react";
import { Monitor, Printer } from "lucide-react";
import { IS_APP } from "../../platform/app";
import { appConfirm } from "../AppDialogs";
import { usePrinting } from "../../context/usePrinting";
import { apiRequest } from "../../utils/api";
import { getDeviceName, getStationId } from "../../utils/printStation";
import { errorText } from "../../utils/useLoad";
import { Block, Field, Loading, SwitchRow } from "./parts";
import "../../styles/table-qr.css";
import "../../styles/printing.css";

const MODES = [
  { value: "SCREEN", icon: Monitor, title: "Con pantalla", text: "Cocina ve los pedidos en una pantalla y marca cuándo están listos." },
  { value: "TICKETS", icon: Printer, title: "Solo con comandas", text: "Los pedidos salen impresos. En la cocina no hace falta ningún equipo." },
] as const;
const REMINDERS = [10, 15, 20, 30, 45, 60];
const send = (method: string, path: string, body: object) => apiRequest(`/printing${path}`, { method, body: JSON.stringify(body) });

export const KitchenTab: React.FC<{ onDone: (text: string) => void }> = ({ onDone }) => {
  const { info, usesTickets, isStation, auto, setAuto, reload, printJob, finishJob } = usePrinting();
  const [wantsTickets, setWantsTickets] = useState(false);
  const [busy, setBusy] = useState(false);
  const [testId, setTestId] = useState<number | null>(null); // printed here: did the paper come out?
  const [failed, setFailed] = useState(false);
  if (!info) return <Loading />;

  const { printer, tested } = info;
  const chosen = usesTickets || wantsTickets ? "TICKETS" : "SCREEN";
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
      await reload();
    } catch (err) {
      alert(errorText(err, "No se pudo guardar."));
    } finally {
      setBusy(false);
    }
  };

  const choose = async (mode: "SCREEN" | "TICKETS") => {
    if (mode === chosen) return;
    if (mode === "TICKETS") return setWantsTickets(true);
    if (!usesTickets) return setWantsTickets(false);
    if (!(await appConfirm("La cocina volverá a usar la pantalla. Los pedidos abiertos aparecerán ahí y ya no se imprimirá nada.", "Volver a la pantalla"))) return;
    await run(async () => {
      await send("PUT", "/mode", { mode });
      setWantsTickets(false);
      onDone("Tu cocina trabaja con pantalla");
    });
  };
  const activate = async () => {
    if (!(await appConfirm("Desde ahora los pedidos saldrán impresos. Lo que cocina tenga pendiente se imprimirá una vez.", "Empezar"))) return;
    await run(async () => {
      await send("PUT", "/mode", { mode: "TICKETS" });
      onDone("Tu cocina trabaja solo con comandas");
    });
  };
  const useThisDevice = () => run(async () => {
    await send("PUT", "/station", { stationId: getStationId(), name: getDeviceName() });
    onDone("Este equipo imprime las comandas");
  });
  const test = () => run(async () => {
    setFailed(false);
    const { job } = await send("POST", "/test", {});
    if (await printJob(job.id)) setTestId(job.id);
  });
  const answer = (cameOut: boolean) => run(async () => {
    if (testId) await finishJob(testId, !cameOut);
    setTestId(null);
    setFailed(!cameOut);
  });

  return (
    <>
      <Block title="1. Cómo trabaja tu cocina" text="Puedes cambiarlo cuando quieras.">
        <div className="tq-choice" role="group" aria-label="Cómo trabaja tu cocina">
          {MODES.map((mode) => (
            <button key={mode.value} type="button" aria-pressed={chosen === mode.value} disabled={busy} onClick={() => choose(mode.value)}>
              <mode.icon size={22} aria-hidden="true" />
              <span><strong>{mode.title}</strong>{mode.text}</span>
            </button>
          ))}
        </div>
        {chosen === "TICKETS" && (
          <p className="set-note">Las mesas se cobran en cualquier momento. En los pedidos para llevar y a domicilio, la caja toca "Está listo" cuando la comida sale.</p>
        )}
      </Block>

      {chosen === "TICKETS" && (
        <>
          <Block title="2. Qué equipo imprime" text="Una tablet o computadora del local, con tu impresora ya instalada. Déjala encendida y con GoEats abierto.">
            {printer?.stationId ? (
              <p className={`pb-station${printer.online ? " is-on" : ""}`}>
                <span aria-hidden="true" />
                <strong>{isStation ? `Este equipo (${printer.name})` : printer.name}</strong>
                {printer.online ? "Conectado" : "No responde"}
              </p>
            ) : (
              <p className="set-note">Todavía no eliges un equipo.</p>
            )}
            {!isStation && (
              <div className="set-actions">
                <button type="button" className="adm-btn is-dark" disabled={busy} onClick={useThisDevice}>Usar este equipo</button>
              </div>
            )}
            <Field label="Ancho del papel">
              <select className="input-field" value={printer?.paperWidth ?? 80} disabled={busy} onChange={(e) => run(async () => { await send("PUT", "/settings", { paperWidth: Number(e.target.value) }); })}>
                <option value={80}>80 mm (el más común)</option>
                <option value={58}>58 mm (angosto)</option>
              </select>
            </Field>
            {isStation && IS_APP && <p className="set-note">Con cada comanda suena un aviso y alguien toca Imprimir. Android siempre pide confirmar la impresora.</p>}
            {isStation && !IS_APP && (
              <>
                <SwitchRow
                  title="Imprimir sin tocar"
                  text={auto ? "Cada comanda abre la impresión sola." : "Con cada comanda suena un aviso y alguien toca Imprimir."}
                  checked={auto}
                  onChange={setAuto}
                />
                {auto && (
                  <details className="adm-more">
                    <summary>Que salga directo, sin la ventana de impresión</summary>
                    <p className="set-note">
                      Solo en Chrome para Windows: deja tu impresora como predeterminada, cierra Chrome y ábrelo desde un acceso directo que termine en <code>--kiosk-printing</code>.
                      En Android y iPad, el equipo siempre pide confirmar.
                    </p>
                  </details>
                )}
              </>
            )}
          </Block>

          <Block title="3. Prueba" text="Confirma que la comanda sale bien antes de usarla con clientes.">
            {testId ? (
              <div className="pb-ask" role="group" aria-label="Resultado de la prueba">
                <strong>¿Salió la comanda en la impresora?</strong>
                <div className="set-actions">
                  <button type="button" className="adm-btn is-dark" disabled={busy} onClick={() => answer(true)}>Sí, salió bien</button>
                  <button type="button" className="adm-btn" disabled={busy} onClick={() => answer(false)}>No salió</button>
                </div>
              </div>
            ) : (
              <>
                {failed && <p className="set-note" role="status">Revisa que la impresora esté encendida, con papel y elegida en la ventana de impresión. Luego prueba otra vez.</p>}
                {tested && !failed && <p className="set-note" role="status">La prueba salió bien.</p>}
                {!isStation && <p className="set-note">Haz la prueba desde el equipo que imprime.</p>}
                <div className="set-actions">
                  <button type="button" className="adm-btn" disabled={busy || !isStation} onClick={test}><Printer size={17} aria-hidden="true" /> Imprimir comanda de prueba</button>
                </div>
              </>
            )}
            {!usesTickets && (
              <div className="set-actions">
                <button type="button" className="adm-btn is-main" disabled={busy || !tested || !printer?.stationId || !!testId} onClick={activate}>Empezar a usar solo comandas</button>
              </div>
            )}
          </Block>

          {usesTickets && (
            <Block title="Recordatorio" text="Para llevar y domicilio. El motorizado se entera cuando la caja toca Está listo.">
              <Field label='Recordar a la caja que toque "Está listo"'>
                <select className="input-field" value={info.readyReminderMin} disabled={busy} onChange={(e) => run(async () => { await send("PUT", "/settings", { readyReminderMin: Number(e.target.value) }); })}>
                  {[...new Set([...REMINDERS, info.readyReminderMin])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>A los {n} minutos</option>)}
                </select>
              </Field>
            </Block>
          )}
        </>
      )}
    </>
  );
};
