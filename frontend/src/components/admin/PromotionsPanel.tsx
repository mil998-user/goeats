// Which restaurants keep their dishes on promotion, and how many each one must have
import React, { useEffect, useState } from "react";
import { useLive } from "../../hooks/useLive";
import { apiRequest } from "../../utils/api";

interface Row {
  id: number;
  name: string;
  active: number;
  hidden: boolean;
  dropsAt: string | null;
}

const shortDay = (iso: string) => new Date(iso).toLocaleDateString("es-EC", { day: "numeric", month: "short" });

export const PromotionsPanel: React.FC = () => {
  const [min, setMin] = useState(1);
  const [draft, setDraft] = useState("1");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      const res = await apiRequest("/promotions");
      setRows(res.restaurants);
      setMin(res.min);
      // What the administrator is typing is not replaced
      setDraft((current) => (current === String(min) ? String(res.min) : current));
    } catch (error) {
      setMessage({ ok: false, text: (error as Error).message });
    }
  };
  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useLive({ topics: ["promotions", "restaurants-list"] }, load);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    try {
      const res = await apiRequest("/promotions/settings", { method: "PUT", body: JSON.stringify({ minPromoDishes: Number(draft) }) });
      setMin(res.min);
      setMessage({ ok: true, text: "Guardado. Cada local ve el aviso si le falta." });
      await load();
    } catch (error) {
      setMessage({ ok: false, text: (error as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const sorted = [...(rows ?? [])].sort((a, b) => Number(a.active >= min) - Number(b.active >= min) || a.name.localeCompare(b.name));
  return (
    <>
      <form className="adm-tools" onSubmit={save} style={{ alignItems: "flex-end" }}>
        <label className="adm-field" style={{ flex: "0 1 auto" }}>
          Platos en promoción por local, como mínimo
          <input type="number" min={1} max={20} step={1} required className="input-field" style={{ width: "100%" }} value={draft} onChange={(e) => setDraft(e.target.value)} />
        </label>
        <button type="submit" className="adm-btn is-dark" disabled={saving || draft === String(min)}>{saving ? "Guardando..." : "Guardar"}</button>
      </form>
      {message && <p className={`adm-note ${message.ok ? "is-good" : "is-bad"}`} role="status">{message.text}</p>}
      {!rows ? (
        <p className="adm-empty">Cargando...</p>
      ) : rows.length === 0 ? (
        <p className="adm-empty">Todavía no hay restaurantes activos.</p>
      ) : (
        <ul className="adm-list">
          {sorted.map((row) => {
            const ok = row.active >= min;
            return (
              <li key={row.id} className="adm-row" data-testid={`promo-${row.id}`}>
                <div className="adm-row-main">
                  <div className="adm-row-name">
                    {row.name}
                    <span className={`adm-tag ${ok ? "is-good" : "is-bad"}`}>{ok ? "Al día" : "Sin promoción"}</span>
                  </div>
                  <div className="adm-meta">
                    <span>{row.active} de {min} en promoción</span>
                    {ok && row.dropsAt && <span>Hasta el {shortDay(row.dropsAt)}</span>}
                    {row.hidden && <span>Aún no sale en la lista de restaurantes</span>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
};
