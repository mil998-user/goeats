import React from "react";
import { DAY_NAMES, defaultWeek, describeWeek, parseWeeklyHours, type WeeklyHours } from "../utils/openingHours";

interface Props {
  value: string;
  onChange: (value: string) => void;
}

const ORDER = [1, 2, 3, 4, 5, 6, 0]; // Lunes primero

// Horario por dias: con el se calcula si el local esta abierto o cerrado
export const OpeningHoursEditor: React.FC<Props> = ({ value, onChange }) => {
  const week = parseWeeklyHours(value);
  const legacyText = !week && value.trim() ? value : "";

  const update = (next: WeeklyHours) => onChange(JSON.stringify(next));
  const setDay = (day: number, patch: Partial<WeeklyHours["days"][number]>) => {
    const base = week || defaultWeek();
    update({ ...base, days: base.days.map((d, i) => (i === day ? { ...d, ...patch } : d)) });
  };
  const copyMondayToAll = () => {
    const base = week || defaultWeek();
    update({ ...base, days: base.days.map(() => ({ ...base.days[1] })) });
  };

  if (!week) {
    return (
      <>
        <p className="set-note">
          {legacyText ? `Ahora dice: "${legacyText}". Así no se puede saber si estás abierto.` : "Todavía no tienes horario. Sin él, no se sabe si estás abierto."}
        </p>
        <div className="set-actions">
          <button type="button" className="adm-btn is-dark" onClick={() => update(defaultWeek())}>Poner horario por días</button>
        </div>
      </>
    );
  }

  return (
    <>
      <div>
        {ORDER.map((day) => {
          const info = week.days[day];
          return (
            <div key={day} className="set-day">
              <label className="adm-check">
                <input type="checkbox" checked={!info.closed} onChange={(e) => setDay(day, { closed: !e.target.checked })} />
                {DAY_NAMES[day]}
              </label>
              {info.closed ? (
                <span className="set-note">Cerrado</span>
              ) : (
                <div className="set-day-hours">
                  <input type="time" className="input-field" value={info.open} onChange={(e) => e.target.value && setDay(day, { open: e.target.value })} aria-label={`${DAY_NAMES[day]} abre`} />
                  a
                  <input type="time" className="input-field" value={info.close} onChange={(e) => e.target.value && setDay(day, { close: e.target.value })} aria-label={`${DAY_NAMES[day]} cierra`} />
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="set-actions">
        <button type="button" className="adm-btn" onClick={copyMondayToAll}>Copiar el lunes a todos</button>
        <button type="button" className="adm-btn is-danger" onClick={() => onChange("")}>Quitar horario</button>
      </div>
      <p className="set-note">Si cierras después de medianoche, pon la hora normal, por ejemplo 18:00 a 02:00. El cliente verá: {describeWeek(week).join(", ")}</p>
    </>
  );
};
