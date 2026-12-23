import React from "react";
import { ChevronRight } from "lucide-react";

export interface TodoItem {
  key: string;
  count: number;
  title: string;
  detail: string;
  urgent?: boolean;
  onOpen: () => void;
}

interface AdminHomeProps {
  todo: TodoItem[];
  loading: boolean;
  failed: boolean;
  onRetry: () => void;
  now: { label: string; value: string }[];
  onReset?: () => void;
}

// First screen of the administrator: what is waiting for a decision, the most urgent first
export const AdminHome: React.FC<AdminHomeProps> = ({ todo, loading, failed, onRetry, now, onReset }) => (
  <>
    {failed && (
      <div className="adm-note is-bad" role="alert">
        <span>No se pudo cargar todo lo pendiente. Lo que ves puede estar incompleto.</span>
        <button type="button" className="adm-btn" onClick={onRetry}>Reintentar</button>
      </div>
    )}

    <section className="adm-block" data-testid="admin-todo">
      <div className="adm-block-head"><h2>Por atender</h2></div>
      {todo.length > 0 ? (
        <ul className="adm-list">
          {todo.map((item) => (
            <li key={item.key}>
              <button type="button" className={`adm-todo${item.urgent ? " is-urgent" : ""}`} onClick={item.onOpen}>
                <span className="adm-todo-n">{item.count}</span>
                <span className="adm-todo-text">
                  <strong>{item.title}</strong>
                  <span>{item.detail}</span>
                </span>
                <ChevronRight size={20} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        !failed && <p className="adm-empty">{loading ? "Cargando..." : "Todo al día. No hay nada por atender."}</p>
      )}
    </section>

    {!loading && !failed && (
      <section className="adm-block">
        <div className="adm-block-head"><h2>En este momento</h2></div>
        <dl className="adm-now">
          {now.map((item) => (
            <div key={item.label}>
              <dt>{item.label}</dt>
              <dd>{item.value}</dd>
            </div>
          ))}
        </dl>
      </section>
    )}

    {onReset && (
      <details className="adm-more">
        <summary>Herramientas de prueba</summary>
        <div className="adm-more-body">
          <p className="adm-meta" style={{ flex: "1 1 280px" }}>
            Borra pedidos, ventas, facturas y turnos de caja. Solo funciona en una base de datos local.
          </p>
          <button type="button" className="adm-btn is-danger" onClick={onReset}>Vaciar el sistema</button>
        </div>
      </details>
    )}
  </>
);
