import React, { useState } from "react";
import { Eye, EyeOff, Plus } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { usePrinting } from "../../context/usePrinting";
import { apiRequest } from "../../utils/api";
import { inBranch } from "../../utils/workplace";
import { errorText, useLoad } from "../../utils/useLoad";
import { AdminModal } from "../admin/AdminModal";
import { appConfirm } from "../AppDialogs";
import { Field, LoadError, Loading, ModalFoot, SwitchRow } from "./parts";

interface Member {
  id: number;
  name: string;
  username: string;
  email: string | null;
  role: string;
  isActive: boolean;
}
interface Register {
  id: number;
  name: string;
  isActive: boolean;
  assignedUserId: number | null;
  assignedUser?: { name: string } | null;
}

const ROLES = [
  { value: "MOZO", label: "Mesero", text: "Toma pedidos en las mesas." },
  { value: "CAJERO", label: "Cajero", text: "Cobra y maneja la caja." },
  { value: "ENCARGADO", label: "Encargado", text: "Maneja toda esta sucursal, pero no las otras." },
  { value: "PRODUCCION", label: "Cocina", text: "Ve los pedidos que hay que preparar." },
];
const roleOf = (value: string) => ROLES.find((role) => role.value === value);
const loadStaff = async (): Promise<Member[]> => (await apiRequest("/auth/staff")).staff || [];
const loadRegisters = async () => {
  const [registers, staff] = await Promise.all([apiRequest("/cash/registers"), loadStaff()]);
  return { registers: (registers.registers || []) as Register[], cashiers: staff.filter((member) => member.role === "CAJERO") };
};

export const StaffTab: React.FC<{ onDone: (text: string) => void }> = ({ onDone }) => {
  const { usesTickets } = usePrinting();
  const { user } = useAuth();
  const { data, error, reload } = useLoad(loadStaff, ["staff"]);
  const [member, setMember] = useState<{ id?: number; name: string; username: string; email: string; role: string; isActive: boolean; password: string } | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);

  const open = (next: typeof member) => {
    setShowPassword(false);
    setMember(next);
  };
  const send = async (path: string, method: string, body: object | null, text: string) => {
    setSaving(true);
    try {
      const res = await apiRequest(path, { method, ...(body && { body: JSON.stringify(body) }) });
      setMember(null);
      onDone(method === "DELETE" ? res.message || text : text);
      await reload();
    } catch (err) {
      alert(errorText(err));
    } finally {
      setSaving(false);
    }
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!member) return;
    const { id, username, password, isActive, ...rest } = member;
    const values = { ...rest, email: rest.email || null };
    if (id) void send(`/auth/staff/${id}`, "PUT", { ...values, isActive, password: password || undefined }, "Cambios guardados");
    else void send("/auth/register-staff", "POST", { ...values, username: username.trim(), password }, "Cuenta creada");
  };
  const remove = async () => {
    if (member?.id && (await appConfirm(`¿Quitar a ${member.name}? Si ya atendió pedidos o usó la caja, su cuenta se desactiva y su historial se conserva.`, "Quitar"))) void send(`/auth/staff/${member.id}`, "DELETE", null, "Cuenta eliminada");
  };

  if (error && !data) return <LoadError text={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const sorted = [...data].sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.name.localeCompare(b.name, "es"));

  return (
    <>
      <div className="adm-tools">
        <button type="button" className="adm-btn is-main" onClick={() => open({ name: "", username: "", email: "", role: "MOZO", isActive: true, password: "" })}><Plus size={18} aria-hidden="true" /> Agregar persona</button>
      </div>
      {sorted.length === 0 ? (
        <p className="adm-empty">Crea una cuenta para cada mesero, cajero y cocinero. Cada uno entra con su usuario.</p>
      ) : (
        <ul className="adm-list">
          {sorted.map((item) => (
            <li key={item.id} className="adm-row" data-testid={`staff-${item.id}`}>
              <div className="adm-row-main">
                <span className="adm-row-name">
                  {item.name} <span className="adm-tag">{roleOf(item.role)?.label ?? item.role}</span>
                  {!item.isActive && <span className="adm-tag is-bad">Sin acceso</span>}
                </span>
                <p className="adm-meta"><span>Usuario: {item.username}</span>{item.email && <span>{item.email}</span>}</p>
              </div>
              <div className="adm-row-end">
                <button type="button" className="adm-btn" aria-label={`Editar a ${item.name}`} onClick={() => open({ ...item, email: item.email || "", password: "" })}>Editar</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {member && (
        <AdminModal title={member.id ? "Editar persona" : "Agregar persona"} subtitle={member.id ? `Usuario: ${member.username}` : undefined} width={460} onClose={() => setMember(null)}>
          <form onSubmit={submit} autoComplete="off">
            <div className="adm-form">
              <Field label="Nombre">
                <input className="input-field" required value={member.name} onChange={(e) => setMember({ ...member, name: e.target.value })} />
              </Field>
              <Field label="Qué hace en el local" hint={roleOf(member.role)?.text}>
                <select className="input-field" value={member.role} onChange={(e) => setMember({ ...member, role: e.target.value })}>
                  {ROLES.filter((role) => role.value !== "ENCARGADO" || (inBranch(user) && user?.role === "RESTAURANT_OWNER")).filter((role) => role.value !== "PRODUCCION" || !usesTickets || member.role === "PRODUCCION").map((role) => <option key={role.value} value={role.value}>{role.label}</option>)}
                </select>
              </Field>
              {!member.id && (
                <Field label="Usuario para entrar">
                  <input className="input-field" required autoComplete="off" autoCapitalize="none" placeholder="maria.delgado" value={member.username} onChange={(e) => setMember({ ...member, username: e.target.value })} />
                </Field>
              )}
              <div className="adm-field">
                <label htmlFor="staff-password">{member.id ? "Contraseña nueva" : "Contraseña"}</label>
                <div className="adm-pass">
                  <input id="staff-password" className="input-field" type={showPassword ? "text" : "password"} autoComplete="new-password" required={!member.id} value={member.password} onChange={(e) => setMember({ ...member, password: e.target.value })} />
                  <button type="button" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "Ocultar contraseña" : "Ver contraseña"}>
                    {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                  </button>
                </div>
                {member.id && <small>Déjala vacía para no cambiarla.</small>}
              </div>
              <Field label="Correo (opcional)">
                <input className="input-field" type="email" value={member.email} onChange={(e) => setMember({ ...member, email: e.target.value })} />
              </Field>
              {member.id && <SwitchRow title="Puede entrar al sistema" checked={member.isActive} onChange={(isActive) => setMember({ ...member, isActive })} />}
            </div>
            <ModalFoot saving={saving} label={member.id ? "Guardar" : "Crear cuenta"} onCancel={() => setMember(null)} onDelete={member.id ? remove : undefined} />
          </form>
        </AdminModal>
      )}
    </>
  );
};

export const RegistersTab: React.FC<{ onDone: (text: string) => void }> = ({ onDone }) => {
  const { data, error, reload } = useLoad(loadRegisters, ["registers", "staff"]);
  const [register, setRegister] = useState<{ id?: number; name: string; userId: string; isActive: boolean } | null>(null);
  const [saving, setSaving] = useState(false);

  const send = async (path: string, method: string, body: object | null, text: string) => {
    setSaving(true);
    try {
      await apiRequest(path, { method, ...(body && { body: JSON.stringify(body) }) });
      setRegister(null);
      onDone(text);
      await reload();
    } catch (err) {
      alert(errorText(err));
    } finally {
      setSaving(false);
    }
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!register?.name.trim()) return;
    void send(register.id ? `/cash/registers/${register.id}` : "/cash/registers", register.id ? "PUT" : "POST", { name: register.name.trim(), assignedUserId: register.userId ? Number(register.userId) : null, isActive: register.isActive }, "Caja guardada");
  };
  const remove = async () => {
    if (register?.id && (await appConfirm(`¿Eliminar ${register.name}?`, "Eliminar"))) void send(`/cash/registers/${register.id}`, "DELETE", null, "Caja eliminada");
  };

  if (error && !data) return <LoadError text={error} onRetry={reload} />;
  if (!data) return <Loading />;

  return (
    <>
      <div className="adm-tools">
        <button type="button" className="adm-btn is-main" onClick={() => setRegister({ name: "", userId: "", isActive: true })}><Plus size={18} aria-hidden="true" /> Agregar caja</button>
      </div>
      {data.registers.length === 0 ? (
        <p className="adm-empty">Agrega tu primera caja para empezar a cobrar.</p>
      ) : (
        <ul className="adm-list">
          {data.registers.map((item) => (
            <li key={item.id} className="adm-row" data-testid={`register-${item.id}`}>
              <div className="adm-row-main">
                <span className="adm-row-name">{item.name} {item.isActive ? <span className="adm-tag is-good">Activa</span> : <span className="adm-tag is-bad">Desactivada</span>}</span>
                <p className="adm-meta"><span>{item.assignedUser ? `Cajero: ${item.assignedUser.name}` : "Sin cajero fijo"}</span></p>
              </div>
              <div className="adm-row-end">
                <button type="button" className="adm-btn" aria-label={`Editar ${item.name}`} onClick={() => setRegister({ id: item.id, name: item.name, userId: String(item.assignedUserId ?? ""), isActive: item.isActive })}>Editar</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {register && (
        <AdminModal title={register.id ? "Editar caja" : "Agregar caja"} width={420} onClose={() => setRegister(null)}>
          <form onSubmit={submit}>
            <div className="adm-form">
              <Field label="Nombre">
                <input className="input-field" required autoFocus placeholder="Caja principal" value={register.name} onChange={(e) => setRegister({ ...register, name: e.target.value })} />
              </Field>
              <Field label="Cajero">
                <select className="input-field" value={register.userId} onChange={(e) => setRegister({ ...register, userId: e.target.value })}>
                  <option value="">Sin cajero fijo</option>
                  {data.cashiers.filter((cashier) => cashier.isActive || String(cashier.id) === register.userId).map((cashier) => (
                    <option key={cashier.id} value={cashier.id}>{cashier.name} ({cashier.username})</option>
                  ))}
                </select>
              </Field>
              {register.id && <SwitchRow title="Caja activa" checked={register.isActive} onChange={(isActive) => setRegister({ ...register, isActive })} />}
            </div>
            <ModalFoot saving={saving} onCancel={() => setRegister(null)} onDelete={register.id ? remove : undefined} />
          </form>
        </AdminModal>
      )}
    </>
  );
};
