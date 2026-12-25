import React, { useCallback, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { apiRequest } from "../../utils/api";
import { isPastDay, showDate, showDateTime, showDay } from "../../utils/dates";
import { showAmount } from "../../utils/quantity";
import { errorText, useLoad } from "../../utils/useLoad";
import { AdminModal } from "../admin/AdminModal";
import { appConfirm } from "../AppDialogs";
import { RecipesPart } from "./RecipesPart";
import { Block, Field, LoadError, Loading, ModalFoot } from "./parts";

interface Named { id: number; name: string }
interface Supply { id: number; name: string; code: string | null; categoryId: number; unitId: number; stock: number; minStock: number; cost: number; recipes: number; category?: Named; unit?: Named }
interface Supplier { id: number; ruc: string; businessName: string; address: string | null; phone: string | null; email: string | null; contactName: string | null }
interface Movement { id: number; supplyId: number; type: string; quantity: number; costUnit: number; reason: string; orderId: number | null; createdAt: string; supply?: Supply }
interface Credit { id: number; totalAmount: number; paidAmount: number; interest: number; dueDate: string | null; status: string; createdAt: string; purchase?: { docNumber: string | null; supplier?: Supplier } }

const loadInventory = async () => {
  const [supplies, categories, units, suppliers, credits] = await Promise.all(
    ["/inventory/supplies", "/inventory/categories", "/inventory/units", "/purchases/suppliers", "/purchases/credits"].map((path) => apiRequest(path))
  );
  return {
    supplies: (supplies.supplies || []) as Supply[],
    categories: (categories.categories || []) as Named[],
    units: (units.units || []) as Named[],
    suppliers: (suppliers.suppliers || []) as Supplier[],
    credits: (credits.credits || []) as Credit[],
  };
};
type Inventory = Awaited<ReturnType<typeof loadInventory>>;
type Send = (path: string, method: string, body: object | null, text: string) => Promise<boolean>;
interface PartProps { data: Inventory; send: Send; saving: boolean }

const PAGE = 50;
const REASONS: Record<string, string> = { COMPRA: "Compra", VENTA: "Venta", DESPERDICIO: "Desperdicio", AJUSTE_MANUAL: "Corrección de conteo" };
const money = (value: number) => `$${value.toFixed(2)}`;
// A gram costs less than a cent
const unitCost = (value: number) => (value > 0 && value < 0.1 ? `$${showAmount(value)}` : money(value));
const withUnit = (value: number, supply?: Supply) => `${showAmount(value)}${supply?.unit ? ` ${supply.unit.name}` : ""}`;

/* ---------- Insumos ---------- */
const Supplies: React.FC<PartProps> = ({ data, send, saving }) => {
  const [supply, setSupply] = useState<{ id?: number; name: string; code: string; categoryId: string; unitId: string; stock: string; minStock: string; cost: string } | null>(null);
  const [change, setChange] = useState<{ supplyId: string; reason: string; type: string; quantity: string } | null>(null);
  const isLow = (item: Supply) => item.stock <= item.minStock;
  const sorted = [...data.supplies].sort((a, b) => Number(isLow(b)) - Number(isLow(a)) || a.name.localeCompare(b.name, "es"));
  const ready = data.categories.length > 0 && data.units.length > 0;

  const saveSupply = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!supply) return;
    const { id, ...values } = supply;
    const body = { name: values.name.trim(), code: values.code.trim() || null, categoryId: Number(values.categoryId), unitId: Number(values.unitId), stock: Number(values.stock) || 0, minStock: Number(values.minStock) || 0, cost: Number(values.cost) || 0 };
    if (await send(id ? `/inventory/supplies/${id}` : "/inventory/supplies", id ? "PUT" : "POST", body, "Insumo guardado")) setSupply(null);
  };
  const remove = async () => {
    const usedIn = data.supplies.find((item) => item.id === supply?.id)?.recipes;
    if (!supply?.id || !(await appConfirm(`¿Eliminar ${supply.name}?${usedIn ? ` Está en ${usedIn === 1 ? "1 receta" : `${usedIn} recetas`} y saldrá de ahí.` : ""}`, "Eliminar"))) return;
    if (await send(`/inventory/supplies/${supply.id}`, "DELETE", null, "Insumo eliminado")) setSupply(null);
  };
  const saveChange = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!change) return;
    const body = { supplyId: Number(change.supplyId), type: change.type, quantity: Number(change.quantity), reason: change.reason };
    if (await send("/inventory/movements", "POST", body, "Cambio anotado")) setChange(null);
  };
  // What happened, in the words of the owner, and what the system records
  const cases = [
    { value: "DESPERDICIO/OUT", label: "Se dañó o se botó" },
    { value: "AJUSTE_MANUAL/OUT", label: "Al contar, había menos" },
    { value: "AJUSTE_MANUAL/IN", label: "Al contar, había más" },
  ];

  return (
    <>
      <div className="adm-tools">
        <button type="button" className="adm-btn is-main" disabled={!ready} onClick={() => setSupply({ name: "", code: "", categoryId: String(data.categories[0].id), unitId: String(data.units[0].id), stock: "0", minStock: "0", cost: "0" })}><Plus size={18} aria-hidden="true" /> Agregar insumo</button>
        {data.supplies.length > 0 && <button type="button" className="adm-btn" onClick={() => setChange({ supplyId: "", reason: "DESPERDICIO", type: "OUT", quantity: "" })}>Anotar desperdicio o conteo</button>}
      </div>
      {!ready && <p className="adm-note">Faltan las categorías y unidades de medida para crear insumos. Pídelas a Soporte.</p>}
      {sorted.length === 0 ? (
        <p className="adm-empty">Agrega lo que usas en la cocina, como harina o pollo. Luego, en Recetas, dices cuánto lleva cada plato.</p>
      ) : (
        <ul className="adm-list">
          {sorted.map((item) => (
            <li key={item.id} className="adm-row" data-testid={`supply-${item.id}`}>
              <div className="adm-row-main">
                <span className="adm-row-name">{item.name} {isLow(item) && <span className="adm-tag is-bad">{item.stock <= 0 ? "Se acabó" : "Queda poco"}</span>}</span>
                <p className="adm-meta">
                  {item.category && <span>{item.category.name}</span>}
                  <span>Mínimo {withUnit(item.minStock, item)}</span>
                  <span>Costo {unitCost(item.cost)}</span>
                  {item.code && <span>Código {item.code}</span>}
                </p>
              </div>
              <span className={`adm-money${item.stock < 0 ? " is-bad" : ""}`}>{withUnit(item.stock, item)}{item.stock > 0 && <small>Vale {money(item.stock * item.cost)}</small>}</span>
              <div className="adm-row-end">
                <button type="button" className="adm-btn" aria-label={`Editar ${item.name}`} onClick={() => setSupply({ id: item.id, name: item.name, code: item.code || "", categoryId: String(item.categoryId), unitId: String(item.unitId), stock: String(item.stock), minStock: String(item.minStock), cost: String(item.cost) })}>Editar</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {supply && (
        <AdminModal title={supply.id ? "Editar insumo" : "Agregar insumo"} subtitle={supply.id ? "Para cambiar la cantidad, anota una compra o un conteo." : undefined} onClose={() => setSupply(null)}>
          <form onSubmit={saveSupply}>
            <div className="adm-form is-two">
              <Field label="Nombre" wide><input className="input-field" required placeholder="Carne de res" value={supply.name} onChange={(e) => setSupply({ ...supply, name: e.target.value })} /></Field>
              <Field label="Categoría">
                <select className="input-field" value={supply.categoryId} onChange={(e) => setSupply({ ...supply, categoryId: e.target.value })}>{data.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
              </Field>
              <Field label="Se mide en">
                <select className="input-field" value={supply.unitId} onChange={(e) => setSupply({ ...supply, unitId: e.target.value })}>{data.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
              </Field>
              {!supply.id && <Field label="Cuánto tienes ahora"><input className="input-field" type="number" step="any" min="0" value={supply.stock} onChange={(e) => setSupply({ ...supply, stock: e.target.value })} /></Field>}
              <Field label="Avisar cuando queden"><input className="input-field" type="number" step="any" min="0" value={supply.minStock} onChange={(e) => setSupply({ ...supply, minStock: e.target.value })} /></Field>
              <Field label="Costo por cada uno ($)" hint="Por cada gramo, kilo o unidad."><input className="input-field" type="number" step="any" min="0" value={supply.cost} onChange={(e) => setSupply({ ...supply, cost: e.target.value })} /></Field>
              <Field label="Código (opcional)"><input className="input-field" value={supply.code} onChange={(e) => setSupply({ ...supply, code: e.target.value })} /></Field>
            </div>
            <ModalFoot saving={saving} onCancel={() => setSupply(null)} onDelete={supply.id ? remove : undefined} />
          </form>
        </AdminModal>
      )}
      {change && (
        <AdminModal title="Desperdicio o conteo" width={440} onClose={() => setChange(null)}>
          <form onSubmit={saveChange}>
            <div className="adm-form">
              <Field label="Insumo">
                <select className="input-field" required value={change.supplyId} onChange={(e) => setChange({ ...change, supplyId: e.target.value })}>
                  <option value="">Elige uno</option>
                  {data.supplies.map((item) => <option key={item.id} value={item.id}>{item.name} (hay {withUnit(item.stock, item)})</option>)}
                </select>
              </Field>
              <Field label="Qué pasó">
                <select className="input-field" value={`${change.reason}/${change.type}`} onChange={(e) => { const [reason, type] = e.target.value.split("/"); setChange({ ...change, reason, type }); }}>
                  {cases.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
                </select>
              </Field>
              <Field label={change.type === "IN" ? "Cuánto se suma" : "Cuánto se resta"}><input className="input-field" required type="number" step="any" min="0.0001" value={change.quantity} onChange={(e) => setChange({ ...change, quantity: e.target.value })} /></Field>
            </div>
            <ModalFoot saving={saving} onCancel={() => setChange(null)} />
          </form>
        </AdminModal>
      )}
    </>
  );
};

/* ---------- Compra ---------- */
const Purchase: React.FC<PartProps & { onSaved: () => void; goTo: (tab: "supplies" | "suppliers") => void }> = ({ data, send, saving, onSaved, goTo }) => {
  const [supplierId, setSupplierId] = useState("");
  const [docNumber, setDocNumber] = useState("");
  const [onCredit, setOnCredit] = useState(false);
  const [discount, setDiscount] = useState("");
  const [interest, setInterest] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [items, setItems] = useState<{ supply: Supply; quantity: number; price: number }[]>([]);
  const [line, setLine] = useState({ supplyId: "", quantity: "", price: "" });
  const total = items.reduce((sum, item) => sum + item.quantity * item.price, 0) - (Number(discount) || 0);

  if (data.suppliers.length === 0 || data.supplies.length === 0) {
    const missing = data.suppliers.length === 0 ? "suppliers" : "supplies";
    return (
      <div className="adm-note">
        <span>{missing === "suppliers" ? "Para anotar una compra, agrega primero a tu proveedor." : "Para anotar una compra, agrega primero tus insumos."}</span>
        <button type="button" className="adm-btn is-dark" onClick={() => goTo(missing)}>{missing === "suppliers" ? "Ir a Proveedores" : "Ir a Insumos"}</button>
      </div>
    );
  }

  const addLine = (event: React.FormEvent) => {
    event.preventDefault();
    const supply = data.supplies.find((item) => item.id === Number(line.supplyId));
    if (!supply) return;
    setItems([...items, { supply, quantity: Number(line.quantity), price: Number(line.price) }]);
    setLine({ supplyId: "", quantity: "", price: "" });
  };
  const save = async () => {
    const body = {
      supplierId: Number(supplierId), docNumber: docNumber.trim() || null, type: onCredit ? "CREDITO" : "CONTADO", discount: Number(discount) || 0,
      items: items.map((item) => ({ supplyId: item.supply.id, quantity: item.quantity, price: item.price })),
      ...(onCredit && { interest: Number(interest) || 0, dueDate: dueDate || undefined }),
    };
    if (await send("/purchases", "POST", body, "Compra anotada")) onSaved();
  };
  const missing = !supplierId ? "Elige el proveedor." : items.length === 0 ? "Agrega al menos un insumo." : total < 0 ? "El descuento es mayor que la compra." : "";

  return (
    <>
      <Block title="1. Proveedor">
        <div className="adm-form is-two">
          <Field label="A quién le compraste">
            <select className="input-field" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              <option value="">Elige uno</option>
              {data.suppliers.map((item) => <option key={item.id} value={item.id}>{item.businessName}</option>)}
            </select>
          </Field>
          <Field label="Número de factura (opcional)"><input className="input-field" placeholder="001-001-000028456" value={docNumber} onChange={(e) => setDocNumber(e.target.value)} /></Field>
        </div>
      </Block>
      <Block title="2. Qué compraste" text="Se suma a tu inventario.">
        {items.length > 0 && (
          <ul className="adm-list">
            {items.map((item) => (
              <li key={item.supply.id} className="adm-row">
                <div className="adm-row-main">
                  <span className="adm-row-name">{item.supply.name}</span>
                  <p className="adm-meta">{withUnit(item.quantity, item.supply)} a {money(item.price)}</p>
                </div>
                <span className="adm-money">{money(item.quantity * item.price)}</span>
                <button type="button" className="adm-btn is-icon is-danger" aria-label={`Quitar ${item.supply.name}`} onClick={() => setItems(items.filter((other) => other !== item))}><Trash2 size={17} aria-hidden="true" /></button>
              </li>
            ))}
          </ul>
        )}
        <form className="set-add" onSubmit={addLine}>
          <Field label="Insumo">
            <select className="input-field" required value={line.supplyId} onChange={(e) => setLine({ ...line, supplyId: e.target.value })}>
              <option value="">Elige uno</option>
              {data.supplies.filter((supply) => !items.some((item) => item.supply.id === supply.id)).map((supply) => <option key={supply.id} value={supply.id}>{supply.name}{supply.unit ? ` (${supply.unit.name})` : ""}</option>)}
            </select>
          </Field>
          <Field label="Cantidad"><input className="input-field" required type="number" step="0.01" min="0.01" value={line.quantity} onChange={(e) => setLine({ ...line, quantity: e.target.value })} /></Field>
          <Field label="Costo c/u ($)"><input className="input-field" required type="number" step="0.01" min="0" value={line.price} onChange={(e) => setLine({ ...line, price: e.target.value })} /></Field>
          <button type="submit" className="adm-btn is-dark">Agregar</button>
        </form>
      </Block>
      <Block title="3. Pago">
        <div className="adm-chips" role="group" aria-label="Forma de pago">
          <button type="button" aria-pressed={!onCredit} onClick={() => setOnCredit(false)}>Ya la pagué</button>
          <button type="button" aria-pressed={onCredit} onClick={() => setOnCredit(true)}>La pago después</button>
        </div>
        <p className="set-note">{onCredit ? "Queda en Por pagar hasta que la canceles." : "Si hay una caja abierta, se anota como gasto de esa caja."}</p>
        <div className="adm-form is-two">
          <Field label="Descuento ($)"><input className="input-field" type="number" step="0.01" min="0" placeholder="0.00" value={discount} onChange={(e) => setDiscount(e.target.value)} /></Field>
          {onCredit && <Field label="Pagar hasta"><input className="input-field" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} /></Field>}
          {onCredit && <Field label="Interés ($)" hint="Solo queda anotado: no se suma a lo que debes."><input className="input-field" type="number" step="0.01" min="0" placeholder="0.00" value={interest} onChange={(e) => setInterest(e.target.value)} /></Field>}
        </div>
        <div className="set-total"><span>Total de la compra</span><b>{money(total)}</b></div>
        <div className="set-actions">
          <button type="button" className="adm-btn is-main" disabled={saving || !!missing} onClick={save}>{saving ? "Guardando..." : "Guardar compra"}</button>
          {missing && <span className="set-note">{missing}</span>}
        </div>
      </Block>
    </>
  );
};

/* ---------- Movimientos ---------- */
const Movements: React.FC<{ data: Inventory }> = ({ data }) => {
  const [shown, setShown] = useState(PAGE);
  const [supplyId, setSupplyId] = useState("");
  // A sale leaves one line for each supply: only what is shown is asked for
  const load = useCallback(async () => {
    let rows: Movement[] = [];
    let more = true;
    while (more && rows.length < shown) {
      const last = rows[rows.length - 1];
      const res = await apiRequest(`/inventory/movements?take=${Math.min(200, shown - rows.length)}${supplyId && `&supplyId=${supplyId}`}${last ? `&before=${last.id}` : ""}`);
      rows = [...rows, ...res.movements];
      more = res.more;
    }
    return { rows, more };
  }, [shown, supplyId]);
  const { data: moves, error, reload } = useLoad(load, ["inventory", "orders"]);
  if (!moves) return error ? <LoadError text={error} onRetry={reload} /> : <Loading />;
  if (moves.rows.length === 0 && !supplyId) return <p className="adm-empty">Aquí verás cada entrada y salida: compras, ventas, desperdicio y conteos.</p>;
  return (
    <>
      <div className="adm-tools">
        <select className="input-field rcp-filter" aria-label="Ver los movimientos de" value={supplyId} onChange={(e) => { setSupplyId(e.target.value); setShown(PAGE); }}>
          <option value="">Todos los insumos</option>
          {data.supplies.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </div>
      {moves.rows.length === 0 && <p className="adm-empty">Este insumo no tiene movimientos.</p>}
      <ul className="adm-list" hidden={moves.rows.length === 0}>
        {moves.rows.map((item) => (
          <li key={item.id} className="adm-row">
            <div className="adm-row-main">
              <span className="adm-row-name">{item.supply?.name ?? "Insumo eliminado"}</span>
              <p className="adm-meta">
                <span>{REASONS[item.reason] ?? item.reason}{item.orderId ? `, pedido #${item.orderId}` : ""}</span>
                <span>{showDateTime(item.createdAt)}</span>
              </p>
            </div>
            <span className="adm-money">{item.type === "IN" ? "+" : "-"}{withUnit(item.quantity, item.supply)}<small>{money(item.quantity * item.costUnit)}</small></span>
          </li>
        ))}
      </ul>
      {moves.more && <div className="set-actions" style={{ justifyContent: "center", marginTop: 16 }}><button type="button" className="adm-btn" onClick={() => setShown(shown + PAGE)}>Ver más movimientos</button></div>}
    </>
  );
};

/* ---------- Proveedores ---------- */
const Suppliers: React.FC<PartProps> = ({ data, send, saving }) => {
  const [supplier, setSupplier] = useState<{ id?: number; ruc: string; businessName: string; address: string; phone: string; email: string; contactName: string } | null>(null);
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!supplier) return;
    const { id, ...values } = supplier;
    const body = { ruc: values.ruc.trim(), businessName: values.businessName.trim(), address: values.address || null, phone: values.phone || null, email: values.email || null, contactName: values.contactName || null };
    if (await send(id ? `/purchases/suppliers/${id}` : "/purchases/suppliers", id ? "PUT" : "POST", body, "Proveedor guardado")) setSupplier(null);
  };
  const remove = async () => {
    if (!supplier?.id || !(await appConfirm(`¿Eliminar a ${supplier.businessName}?`, "Eliminar"))) return;
    if (await send(`/purchases/suppliers/${supplier.id}`, "DELETE", null, "Proveedor eliminado")) setSupplier(null);
  };

  return (
    <>
      <div className="adm-tools">
        <button type="button" className="adm-btn is-main" onClick={() => setSupplier({ ruc: "", businessName: "", address: "", phone: "", email: "", contactName: "" })}><Plus size={18} aria-hidden="true" /> Agregar proveedor</button>
      </div>
      {data.suppliers.length === 0 ? (
        <p className="adm-empty">Agrega a quienes te venden los insumos.</p>
      ) : (
        <ul className="adm-list">
          {data.suppliers.map((item) => (
            <li key={item.id} className="adm-row">
              <div className="adm-row-main">
                <span className="adm-row-name">{item.businessName}</span>
                <p className="adm-meta">
                  <span>RUC {item.ruc}</span>
                  {item.contactName && <span>{item.contactName}</span>}
                  {item.phone && <a href={`tel:${item.phone}`}>{item.phone}</a>}
                  {item.email && <a href={`mailto:${item.email}`}>{item.email}</a>}
                  {item.address && <span>{item.address}</span>}
                </p>
              </div>
              <div className="adm-row-end">
                <button type="button" className="adm-btn" aria-label={`Editar ${item.businessName}`} onClick={() => setSupplier({ id: item.id, ruc: item.ruc, businessName: item.businessName, address: item.address || "", phone: item.phone || "", email: item.email || "", contactName: item.contactName || "" })}>Editar</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {supplier && (
        <AdminModal title={supplier.id ? "Editar proveedor" : "Agregar proveedor"} onClose={() => setSupplier(null)}>
          <form onSubmit={save}>
            <div className="adm-form is-two">
              <Field label="Nombre o razón social" wide><input className="input-field" required value={supplier.businessName} onChange={(e) => setSupplier({ ...supplier, businessName: e.target.value })} /></Field>
              <Field label="RUC o cédula"><input className="input-field" required inputMode="numeric" value={supplier.ruc} onChange={(e) => setSupplier({ ...supplier, ruc: e.target.value })} /></Field>
              <Field label="Persona de contacto"><input className="input-field" value={supplier.contactName} onChange={(e) => setSupplier({ ...supplier, contactName: e.target.value })} /></Field>
              <Field label="Teléfono"><input className="input-field" type="tel" value={supplier.phone} onChange={(e) => setSupplier({ ...supplier, phone: e.target.value })} /></Field>
              <Field label="Correo"><input className="input-field" type="email" value={supplier.email} onChange={(e) => setSupplier({ ...supplier, email: e.target.value })} /></Field>
              <Field label="Dirección" wide><input className="input-field" value={supplier.address} onChange={(e) => setSupplier({ ...supplier, address: e.target.value })} /></Field>
            </div>
            <ModalFoot saving={saving} onCancel={() => setSupplier(null)} onDelete={supplier.id ? remove : undefined} />
          </form>
        </AdminModal>
      )}
    </>
  );
};

/* ---------- Por pagar ---------- */
const Credits: React.FC<PartProps> = ({ data, send, saving }) => {
  const [paying, setPaying] = useState<{ credit: Credit; amount: string } | null>(null);
  if (data.credits.length === 0) return <p className="adm-empty">No le debes a ningún proveedor.</p>;
  const debt = (credit: Credit) => Math.max(0, credit.totalAmount - credit.paidAmount);
  const sorted = [...data.credits].sort((a, b) => Number(a.status === "PAID") - Number(b.status === "PAID") || (a.dueDate ?? "9").localeCompare(b.dueDate ?? "9"));
  const pay = async (event: React.FormEvent) => {
    event.preventDefault();
    if (paying && (await send(`/purchases/credits/${paying.credit.id}/pay`, "POST", { amount: Number(paying.amount) }, "Pago anotado"))) setPaying(null);
  };

  return (
    <>
      <ul className="adm-list">
        {sorted.map((credit) => {
          const paid = credit.status === "PAID";
          const late = !paid && credit.dueDate && isPastDay(credit.dueDate);
          return (
            <li key={credit.id} className="adm-row" data-testid={`credit-${credit.id}`}>
              <div className="adm-row-main">
                <span className="adm-row-name">{credit.purchase?.supplier?.businessName ?? "Proveedor"} {paid ? <span className="adm-tag is-good">Pagado</span> : late ? <span className="adm-tag is-bad">Vencido</span> : <span className="adm-tag is-wait">Por pagar</span>}</span>
                <p className="adm-meta">
                  {credit.dueDate && <span>Pagar hasta el {showDay(credit.dueDate)}</span>}
                  <span>Compra del {showDate(credit.createdAt)}</span>
                  {credit.purchase?.docNumber && <span>Factura {credit.purchase.docNumber}</span>}
                </p>
              </div>
              <span className="adm-money">{money(paid ? credit.totalAmount : debt(credit))}{!paid && credit.paidAmount > 0 && <small>de {money(credit.totalAmount)}</small>}</span>
              {!paid && <div className="adm-row-end"><button type="button" className="adm-btn is-dark" onClick={() => setPaying({ credit, amount: debt(credit).toFixed(2) })}>Pagar</button></div>}
            </li>
          );
        })}
      </ul>
      {paying && (
        <AdminModal title={`Pagar a ${paying.credit.purchase?.supplier?.businessName ?? "proveedor"}`} subtitle={`Debes ${money(debt(paying.credit))}. El pago sale de la caja abierta.`} width={420} onClose={() => setPaying(null)}>
          <form onSubmit={pay}>
            <Field label="Cuánto pagas ($)" hint="Puedes pagar una parte.">
              <input className="input-field" required autoFocus type="number" step="0.01" min="0.01" max={debt(paying.credit).toFixed(2)} value={paying.amount} onChange={(e) => setPaying({ ...paying, amount: e.target.value })} />
            </Field>
            <ModalFoot saving={saving} label="Anotar pago" onCancel={() => setPaying(null)} />
          </form>
        </AdminModal>
      )}
    </>
  );
};

export const InventoryTab: React.FC<{ onDone: (text: string) => void }> = ({ onDone }) => {
  const { data, error, reload } = useLoad(loadInventory, ["inventory", "orders", "menu"]);
  const [tab, setTab] = useState<"supplies" | "recipes" | "purchase" | "movements" | "suppliers" | "credits">("supplies");
  const [saving, setSaving] = useState(false);

  const send: Send = async (path, method, body, text) => {
    setSaving(true);
    try {
      await apiRequest(path, { method, ...(body && { body: JSON.stringify(body) }) });
      onDone(text);
      await reload();
      return true;
    } catch (err) {
      alert(errorText(err));
      return false;
    } finally {
      setSaving(false);
    }
  };

  if (error && !data) return <LoadError text={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const owed = data.credits.filter((credit) => credit.status !== "PAID").length;
  const tabs = [["supplies", "Insumos"], ["recipes", "Recetas"], ["purchase", "Anotar compra"], ["movements", "Movimientos"], ["suppliers", "Proveedores"], ["credits", "Por pagar"]] as const;

  return (
    <>
      {error && <LoadError text={error} onRetry={reload} />}
      <div className="adm-chips" role="group" aria-label="Secciones del inventario" style={{ marginBottom: 20 }}>
        {tabs.map(([key, label]) => (
          <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}>{label}{key === "credits" && owed > 0 && <b> {owed}</b>}</button>
        ))}
      </div>
      {tab === "supplies" && <Supplies data={data} send={send} saving={saving} />}
      {tab === "recipes" && <RecipesPart onDone={onDone} />}
      {tab === "purchase" && <Purchase data={data} send={send} saving={saving} onSaved={() => { setTab("movements"); document.querySelector(".adm-head")?.scrollIntoView({ block: "end" }); }} goTo={setTab} />}
      {tab === "movements" && <Movements data={data} />}
      {tab === "suppliers" && <Suppliers data={data} send={send} saving={saving} />}
      {tab === "credits" && <Credits data={data} send={send} saving={saving} />}
    </>
  );
};
