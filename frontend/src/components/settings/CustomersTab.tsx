import React, { useState } from "react";
import { Search } from "lucide-react";
import { apiRequest } from "../../utils/api";
import { showDate, showDateTime } from "../../utils/dates";
import { describeChoices } from "../../utils/dishOptions";
import { showQuantity } from "../../utils/quantity";
import { useLoad } from "../../utils/useLoad";
import { AdminModal } from "../admin/AdminModal";
import { LoadError, Loading } from "./parts";

interface CustomerOrder {
  id: number;
  total: number;
  status: string;
  createdAt: string;
  items?: { id: number; quantity: number; price: number; choices?: Parameters<typeof describeChoices>[0]; variant?: { name: string; menuItem?: { name: string } } }[];
}
interface Customer {
  id: number | string;
  name: string;
  email: string | null;
  cedula: string | null;
  isPlus?: boolean;
  customerOrders?: CustomerOrder[];
}

const PAGE = 50;
const STATUS: Record<string, string> = { PENDING: "Recibido", PREPARING: "En cocina", READY: "Listo", DELIVERING: "En camino", DELIVERED: "Entregado", CANCELLED: "Cancelado" };
const loadCustomers = async (): Promise<Customer[]> => (await apiRequest("/clients/platform-customers")).customers || [];
const plain = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const orderCount = (n: number) => (n === 1 ? "1 pedido" : `${n} pedidos`);

export const CustomersTab: React.FC = () => {
  const { data, error, reload } = useLoad(loadCustomers, ["customers", "orders"]);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [selected, setSelected] = useState<Customer | null>(null);

  if (error && !data) return <LoadError text={error} onRetry={reload} />;
  if (!data) return <Loading />;
  if (data.length === 0) return <p className="adm-empty">Aquí verás a quienes ya te compraron, con sus pedidos.</p>;

  const wanted = plain(query.trim());
  const found = data.filter((customer) => plain(`${customer.name} ${customer.cedula ?? ""} ${customer.email ?? ""}`).includes(wanted));

  return (
    <>
      <div className="adm-tools">
        <div className="adm-search">
          <Search size={18} aria-hidden="true" />
          <input className="input-field" type="search" placeholder="Nombre, cédula o correo" aria-label="Buscar cliente" value={query} onChange={(e) => { setQuery(e.target.value); setShown(PAGE); }} />
        </div>
        <span className="set-note">{found.length === 1 ? "1 cliente" : `${found.length} clientes`}</span>
      </div>
      {found.length === 0 ? (
        <p className="adm-empty">Ningún cliente coincide con esa búsqueda.</p>
      ) : (
        <ul className="adm-list">
          {found.slice(0, shown).map((customer) => {
            const orders = customer.customerOrders ?? [];
            return (
              <li key={customer.id} className="adm-row">
                <div className="adm-row-main">
                  <span className="adm-row-name">{customer.name} {customer.isPlus && <span className="adm-tag is-wait">Plus</span>}</span>
                  <p className="adm-meta"><span>{orderCount(orders.length)}</span>{orders[0] && <span>Último: {showDate(orders[0].createdAt)}</span>}</p>
                </div>
                <div className="adm-row-end">
                  <button type="button" className="adm-btn" aria-label={`Ver pedidos de ${customer.name}`} onClick={() => setSelected(customer)}>Ver pedidos</button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {found.length > shown && (
        <div className="set-actions" style={{ justifyContent: "center", marginTop: 16 }}>
          <button type="button" className="adm-btn" onClick={() => setShown(shown + PAGE)}>Ver más clientes</button>
        </div>
      )}

      {selected && (
        <AdminModal title={selected.name} subtitle={[selected.cedula && `Cédula ${selected.cedula}`, selected.email].filter(Boolean).join(", ") || undefined} width={560} onClose={() => setSelected(null)}>
          <div className="set-orders">
            {(selected.customerOrders ?? []).map((order) => (
              <article key={order.id} className="set-order">
                <header>
                  <div>
                    <strong>Pedido #{order.id}</strong>
                    <p className="set-note">{showDateTime(order.createdAt)}</p>
                  </div>
                  <span><span className={`adm-tag${order.status === "DELIVERED" ? " is-good" : order.status === "CANCELLED" ? " is-bad" : ""}`}>{STATUS[order.status] ?? order.status}</span></span>
                </header>
                <ul>
                  {order.items?.map((item) => (
                    <li key={item.id}>
                      <span>{showQuantity(item.quantity)} {item.variant?.menuItem?.name} ({item.variant?.name}){item.choices ? `. ${describeChoices(item.choices)}` : ""}</span>
                      <span>${(item.quantity * item.price).toFixed(2)}</span>
                    </li>
                  ))}
                </ul>
                <footer><span>Total</span><span>${order.total.toFixed(2)}</span></footer>
              </article>
            ))}
          </div>
        </AdminModal>
      )}
    </>
  );
};
