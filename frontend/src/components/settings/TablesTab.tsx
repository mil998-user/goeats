import React, { useState } from "react";
import { Plus, QrCode } from "lucide-react";
import { apiRequest } from "../../utils/api";
import { tableName, type GroupedTable } from "../../utils/tableName";
import { errorText, useLoad } from "../../utils/useLoad";
import { AdminModal } from "../admin/AdminModal";
import { appConfirm } from "../AppDialogs";
import { TableQRModal } from "../TableQRModal";
import { Field, LoadError, Loading, ModalFoot } from "./parts";

interface Table extends GroupedTable {
  id: number;
  capacity: number;
  status: string;
}
interface Area {
  id: number;
  name: string;
  tables?: Table[];
}
interface Props {
  slug: string;
  restaurantName: string;
  wifiSsid: string;
  wifiPassword: string;
  qrOrderingEnabled: boolean;
  onOrderingChange: (value: boolean) => void;
  onDone: (text: string) => void;
}

const loadAreas = async () => {
  const res = await apiRequest("/tables/dining-areas");
  return { areas: (res.diningAreas || []) as Area[], slug: res.restaurant?.slug as string | undefined, ip: (res.serverNetwork?.localIp ?? null) as string | null };
};
const people = (n: number) => (n === 1 ? "1 persona" : `${n} personas`);

export const TablesTab: React.FC<Props> = ({ slug, restaurantName, wifiSsid, wifiPassword, qrOrderingEnabled, onOrderingChange, onDone }) => {
  const { data, error, reload } = useLoad(loadAreas, ["tables"]);
  const [area, setArea] = useState<{ id?: number; name: string } | null>(null);
  const [table, setTable] = useState<{ id?: number; areaId: number; number: string; capacity: string } | null>(null);
  const [qr, setQr] = useState<{ table: Table | null } | null>(null);
  const [saving, setSaving] = useState(false);

  const send = async (path: string, method: string, body: object | null, text: string) => {
    setSaving(true);
    try {
      await apiRequest(path, { method, ...(body && { body: JSON.stringify(body) }) });
      setArea(null);
      setTable(null);
      onDone(text);
      await reload();
    } catch (err) {
      alert(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  if (error && !data) return <LoadError text={error} onRetry={reload} />;
  if (!data) return <Loading />;

  const saveArea = (event: React.FormEvent) => {
    event.preventDefault();
    if (!area?.name.trim()) return;
    void send(area.id ? `/tables/dining-areas/${area.id}` : "/tables/dining-areas", area.id ? "PUT" : "POST", { name: area.name.trim() }, "Salón guardado");
  };
  const saveTable = (event: React.FormEvent) => {
    event.preventDefault();
    if (!table?.number.trim()) return;
    const values = { number: table.number.trim(), capacity: Number(table.capacity) };
    void send(table.id ? `/tables/${table.id}` : "/tables", table.id ? "PUT" : "POST", table.id ? values : { ...values, diningAreaId: table.areaId }, "Mesa guardada");
  };
  const removeArea = async () => {
    if (area?.id && (await appConfirm(`¿Eliminar ${area.name}? También se eliminan sus mesas y sus códigos QR dejan de servir.`, "Eliminar"))) void send(`/tables/dining-areas/${area.id}`, "DELETE", null, "Salón eliminado");
  };
  const removeTable = async () => {
    if (table?.id && (await appConfirm(`¿Eliminar la Mesa ${table.number}? Su código QR deja de servir.`, "Eliminar"))) void send(`/tables/${table.id}`, "DELETE", null, "Mesa eliminada");
  };
  const hasTables = data.areas.some((item) => item.tables?.length);

  return (
    <>
      <div className="adm-tools">
        {hasTables && <button type="button" className="adm-btn is-main" onClick={() => setQr({ table: null })}><QrCode size={18} aria-hidden="true" /> Imprimir códigos QR</button>}
        <button type="button" className={`adm-btn${hasTables ? "" : " is-main"}`} onClick={() => setArea({ name: "" })}><Plus size={18} aria-hidden="true" /> Nuevo salón</button>
      </div>

      {data.areas.length === 0 && <p className="adm-empty">Crea tu primer salón, por ejemplo Terraza. Después agregas sus mesas.</p>}
      {data.areas.map((item) => (
        <section key={item.id} className="set-area" data-testid={`area-${item.id}`}>
          <div className="adm-block-head">
            <div>
              <h2>{item.name}</h2>
              <p>{item.tables?.length === 1 ? "1 mesa" : `${item.tables?.length ?? 0} mesas`}</p>
            </div>
            <div className="set-actions">
              <button type="button" className="adm-btn" onClick={() => setTable({ areaId: item.id, number: "", capacity: "4" })}><Plus size={17} aria-hidden="true" /> Nueva mesa</button>
              <button type="button" className="adm-btn" aria-label={`Editar ${item.name}`} onClick={() => setArea({ id: item.id, name: item.name })}>Editar salón</button>
            </div>
          </div>
          {item.tables?.length ? (
            <ul className="set-tables">
              {item.tables.map((t) => (
                <li key={t.id} className="set-table" data-testid={`table-${t.id}`}>
                  <strong>{tableName({ number: t.number })}</strong>
                  <p>{people(t.capacity)}, {t.status === "OCCUPIED" ? "ocupada" : "libre"}</p>
                  <div className="set-actions">
                    <button type="button" className="adm-btn" aria-label={`Código QR de la Mesa ${t.number}`} onClick={() => setQr({ table: t })}><QrCode size={17} aria-hidden="true" /> QR</button>
                    <button type="button" className="adm-btn" aria-label={`Editar Mesa ${t.number}`} onClick={() => setTable({ id: t.id, areaId: item.id, number: t.number, capacity: String(t.capacity) })}>Editar</button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="adm-empty">Este salón no tiene mesas.</p>
          )}
        </section>
      ))}

      {area && (
        <AdminModal title={area.id ? "Editar salón" : "Nuevo salón"} width={420} onClose={() => setArea(null)}>
          <form onSubmit={saveArea}>
            <Field label="Nombre">
              <input className="input-field" required autoFocus placeholder="Terraza" value={area.name} onChange={(e) => setArea({ ...area, name: e.target.value })} />
            </Field>
            <ModalFoot saving={saving} onCancel={() => setArea(null)} onDelete={area.id ? removeArea : undefined} />
          </form>
        </AdminModal>
      )}
      {table && (
        <AdminModal title={table.id ? `Editar Mesa ${table.number}` : "Nueva mesa"} width={420} onClose={() => setTable(null)}>
          <form onSubmit={saveTable}>
            <div className="adm-form is-two">
              <Field label="Número o nombre">
                <input className="input-field" required autoFocus placeholder="5" value={table.number} onChange={(e) => setTable({ ...table, number: e.target.value })} />
              </Field>
              <Field label="Personas">
                <input className="input-field" required type="number" min={1} max={99} value={table.capacity} onChange={(e) => setTable({ ...table, capacity: e.target.value })} />
              </Field>
            </div>
            <ModalFoot saving={saving} onCancel={() => setTable(null)} onDelete={table.id ? removeTable : undefined} />
          </form>
        </AdminModal>
      )}
      <TableQRModal
        isOpen={qr !== null}
        onClose={() => setQr(null)}
        selectedTable={qr?.table}
        diningAreas={data.areas}
        restaurantSlug={slug || data.slug || ""}
        restaurantName={restaurantName}
        wifiSsid={wifiSsid}
        wifiPassword={wifiPassword}
        suggestedNetworkIp={data.ip}
        qrOrderingEnabled={qrOrderingEnabled}
        onOrderingChange={onOrderingChange}
      />
    </>
  );
};
