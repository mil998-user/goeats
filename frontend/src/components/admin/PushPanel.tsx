// Whether the notices to the phones are arriving
import React from "react";
import { apiRequest } from "../../utils/api";
import { useLoad } from "../../utils/useLoad";

interface Stats {
  ready: boolean;
  days: number;
  sent: number;
  failed: number;
  expired: number;
  waiting: number;
  opened: number;
  devices: { web: number; android: number; ios: number };
  errors: { text: string; count: number }[];
}
// The number stays on the right, also on a phone
const ROW: React.CSSProperties = { flexWrap: "nowrap" };
const load = (): Promise<Stats> => apiRequest("/push/stats");

export const PushPanel: React.FC = () => {
  const { data, error, reload } = useLoad(load);
  if (error) return <p className="adm-note is-bad" role="alert">{error}</p>;
  if (!data) return <p className="adm-empty">Cargando...</p>;
  const rows: [string, string, number][] = [
    ["Enviados", "Firebase los aceptó. El teléfono puede tenerlos en silencio.", data.sent],
    ["Abiertos", "La persona tocó el aviso.", data.opened],
    ["En espera", "Salen a su hora o se están reintentando.", data.waiting],
    ["Vencidos", "Ya no servían cuando les tocó salir.", data.expired],
    ["No enviados", "Se intentó hasta 5 veces o el aparato ya no existe.", data.failed],
  ];
  const { web, android, ios } = data.devices;
  return (
    <>
      {!data.ready && (
        <p className="adm-note is-bad">El envío está apagado: falta conectar el proyecto de Firebase en el servidor. Todo lo demás funciona igual.</p>
      )}
      <section className="adm-block">
        <div className="adm-block-head">
          <h2>Últimos {data.days} días</h2>
          <button type="button" className="adm-btn" onClick={reload}>Actualizar</button>
        </div>
        <ul className="adm-list">
          {rows.map(([name, text, value]) => (
            <li key={name} className="adm-row" style={ROW}>
              <div className="adm-row-main"><div className="adm-row-name">{name}</div><p className="adm-meta">{text}</p></div>
              <div className="adm-money">{value}</div>
            </li>
          ))}
        </ul>
      </section>
      <section className="adm-block">
        <div className="adm-block-head"><h2>Aparatos con avisos activados</h2></div>
        {web + android + ios === 0 ? (
          <p className="adm-empty">Nadie ha activado los avisos todavía.</p>
        ) : (
          <ul className="adm-list">
            {([["Navegadores", web], ["Android", android], ["iPhone y iPad", ios]] as const).map(([name, value]) => (
              <li key={name} className="adm-row" style={ROW}><div className="adm-row-main"><div className="adm-row-name">{name}</div></div><div className="adm-money">{value}</div></li>
            ))}
          </ul>
        )}
      </section>
      {data.errors.length > 0 && (
        <section className="adm-block">
          <div className="adm-block-head"><h2>Por qué no salieron</h2></div>
          <ul className="adm-list">
            {data.errors.map((problem) => (
              <li key={problem.text} className="adm-row" style={ROW}><div className="adm-row-main"><div className="adm-meta">{problem.text}</div></div><div className="adm-money">{problem.count}</div></li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
};
