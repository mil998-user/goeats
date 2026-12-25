// The owner opens branches and follows their approval
import React, { useCallback, useState } from "react";
import { ExternalLink, Plus } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { canOpenBranch, useBranches, type Branch } from "../../hooks/useBranches";
import { apiRequest } from "../../utils/api";
import { newBranchText, type PlanOffer, type PlanState } from "../../utils/restaurantPlan";
import { errorText, useLoad } from "../../utils/useLoad";
import { openPlace } from "../../utils/workplace";
import { appConfirm } from "../AppDialogs";
import { AdminModal } from "../admin/AdminModal";
import { MapPicker } from "../MapPicker";
import { Field, LoadError, Loading, ModalFoot } from "./parts";

interface Draft {
  id?: number;
  name: string;
  address: string;
  phone: string;
  reference: string;
  mapLatitude: number | null;
  mapLongitude: number | null;
}
const EMPTY: Draft = { name: "", address: "", phone: "", reference: "", mapLatitude: null, mapLongitude: null };
const toDraft = (branch: Branch): Draft => ({
  id: branch.id, name: branch.name, address: branch.address ?? "", phone: branch.phone ?? "", reference: branch.reference ?? "", mapLatitude: branch.mapLatitude, mapLongitude: branch.mapLongitude,
});

// How customers find a branch
const LISTINGS = [
  { own: false, name: "Junto a la marca", text: "Tu marca sale una sola vez. GoEats abre el local abierto más cercano al cliente, y el cliente puede cambiarlo." },
  { own: true, name: "Como local independiente", text: "Sale aparte, con su propio nombre y enlace. El cliente la elige y pide directamente ahí." },
];

const tagOf = ({ isCentral, status, isActive, closedByOwner }: Branch): [string, string] =>
  isCentral ? ["Central", ""]
    : status === "REJECTED" ? ["Rechazada", "is-bad"]
    : closedByOwner && status !== "SUSPENDED" ? ["Cerrada por ti", ""]
    : status === "SUSPENDED" || !isActive ? ["Cerrada por GoEats", "is-bad"]
    : status === "PENDING" || status === "UNDER_REVIEW" ? ["En revisión", "is-wait"]
    : ["Activa", "is-good"];

export const BranchesTab: React.FC<{ onDone: (text: string) => void }> = ({ onDone }) => {
  const { user } = useAuth();
  const { branches, error, reload } = useBranches(user?.id);
  const loadPlan = useCallback((): Promise<PlanState & { withOneMore: string | null; offer: PlanOffer }> => apiRequest("/restaurant-plan/mine"), []);
  const { data: plan } = useLoad(loadPlan, ["restaurant", "plans"]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [problem, setProblem] = useState("");
  const [saving, setSaving] = useState(false);
  const [listing, setListing] = useState<Branch | null>(null);

  const open = (next: Draft | null) => {
    setProblem("");
    setDraft(next);
  };
  const set = (patch: Partial<Draft>) => setDraft((now) => now && { ...now, ...patch });
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!draft) return;
    if (draft.mapLatitude === null) return setProblem("Marca en el mapa dónde está la sucursal.");
    setSaving(true);
    try {
      const { id, ...body } = draft;
      await apiRequest(id ? `/branches/${id}/resubmit` : "/branches", { method: "POST", body: JSON.stringify(body) });
      open(null);
      onDone(id ? "Sucursal enviada otra vez" : "Sucursal creada");
      await reload();
    } catch (err) {
      setProblem(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  // A closed branch is not charged
  const setOpen = async (branch: Branch, open: boolean) => {
    const question = open
      ? `¿Abrir ${branch.name}? Los clientes la vuelven a ver ahora mismo.${plan ? ` ${newBranchText(plan, false)}` : ""}`
      : `¿Cerrar ${branch.name}? Los clientes dejan de verla, su personal no puede entrar y ya no se cobra. Su menú y sus ventas se guardan, y la abres cuando quieras.`;
    if (!(await appConfirm(question, open ? "Abrir" : "Cerrar sucursal"))) return;
    setSaving(true);
    try {
      await apiRequest(`/branches/${branch.id}/${open ? "open" : "close"}`, { method: "POST" });
      const central = branches?.find((place) => place.isCentral);
      if (!open && central && branch.id === user?.restaurantId) return openPlace(central, "/settings?tab=sucursales");
      onDone(open ? "Sucursal abierta" : "Sucursal cerrada");
      await reload();
    } catch (err) {
      alert(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const saveListing = async (ownListing: boolean) => {
    if (!listing) return;
    setSaving(true);
    setProblem("");
    try {
      if (ownListing !== listing.ownListing) {
        await apiRequest(`/branches/${listing.id}/listing`, { method: "PATCH", body: JSON.stringify({ ownListing }) });
        onDone(ownListing ? "Ahora sale como local independiente" : "Ahora sale junto a la marca");
        await reload();
      }
      setListing(null);
    } catch (err) {
      setProblem(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  if (error && !branches) return <LoadError text={error} onRetry={reload} />;
  if (!branches) return <Loading />;
  const hasBranches = branches.length > 1;

  return (
    <>
      <div className="adm-tools">
        <button type="button" className="adm-btn is-main" onClick={() => open(EMPTY)}><Plus size={18} aria-hidden="true" /> Crear sucursal</button>
      </div>
      <p className="set-note" style={{ marginBottom: 18, maxWidth: "68ch" }}>
        Cada sucursal empieza con el menú, los precios y las promociones de tu central, y sigue sus cambios. Tiene sus propios pedidos, mesas, caja y personal. En su menú puedes cambiar precios, ocultar platos o crear platos solo para ella.
      </p>
      {!hasBranches ? (
        <p className="adm-empty">Todavía no tienes sucursales.</p>
      ) : (
        <ul className="adm-list">
          {branches.map((branch) => {
            const [tag, tone] = tagOf(branch);
            const isPublic = branch.isActive && (branch.status === "APPROVED" || branch.status === "ACTIVE");
            return (
              <li key={branch.id} className="adm-row" data-testid={`branch-${branch.id}`}>
                <div className="adm-row-main">
                  <span className="adm-row-name">{branch.name} <span className={`adm-tag ${tone}`}>{tag}</span></span>
                  <p className="adm-meta">
                    {branch.address && <span>{branch.address}</span>}
                    {!branch.isCentral && <span>{branch.managers.length > 0 ? `Encargado: ${branch.managers.join(", ")}` : "Sin encargado: la manejas tú"}</span>}
                  </p>
                  {!branch.isCentral && <p className="adm-meta"><span>Los clientes la ven: {branch.ownListing ? "como local independiente" : "junto a la marca"}</span></p>}
                  {branch.reviewNote && <p className="adm-meta"><span>GoEats respondió: {branch.reviewNote}</span></p>}
                  {!branch.isCentral && tag === "En revisión" && <p className="adm-meta"><span>Puedes ir preparándola. Los clientes la ven cuando GoEats la apruebe.</span></p>}
                  {!branch.isCentral && isPublic && branch.withoutPromo && <p className="adm-meta"><span>Aún no sale en la lista: le falta un plato en promoción.</span></p>}
                </div>
                <div className="adm-row-end">
                  {branch.status === "REJECTED" && !branch.isCentral && <button type="button" className="adm-btn is-dark" onClick={() => open(toDraft(branch))}>Corregir y enviar</button>}
                  {!branch.isCentral && branch.status !== "REJECTED" && !branch.closedByOwner && <button type="button" className="adm-btn" onClick={() => { setProblem(""); setListing(branch); }}>Cómo se muestra</button>}
                  {isPublic && <a className="adm-btn" href={`/r/${branch.slug}?local=${branch.slug}`} target="_blank" rel="noreferrer">Ver carta <ExternalLink size={15} aria-hidden="true" /></a>}
                  {branch.id === user?.restaurantId
                    ? <span className="adm-tag">Estás aquí</span>
                    : canOpenBranch(branch) && <button type="button" className="adm-btn" onClick={() => openPlace(branch, "/settings")}>Trabajar aquí</button>}
                  {!branch.isCentral && isPublic && <button type="button" className="adm-btn is-danger" disabled={saving} onClick={() => setOpen(branch, false)}>Cerrar</button>}
                  {tag === "Cerrada por ti" && <button type="button" className="adm-btn is-dark" disabled={saving} onClick={() => setOpen(branch, true)}>Abrir de nuevo</button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {listing && (
        <AdminModal title="Cómo la ven los clientes" subtitle={listing.name} width={560} onClose={() => setListing(null)}>
          <div className="adm-form">
            {LISTINGS.map(({ own, name, text }) => (
              <button key={name} type="button" className="brs-look" aria-pressed={listing.ownListing === own} disabled={saving} onClick={() => saveListing(own)}>
                <strong>{name}</strong>
                <span>{text}</span>
              </button>
            ))}
            {problem && <p className="adm-note is-bad" role="alert" style={{ margin: 0 }}>{problem}</p>}
          </div>
        </AdminModal>
      )}

      {draft && (
        <AdminModal title={draft.id ? "Corregir sucursal" : "Crear sucursal"} subtitle="GoEats la revisa antes de mostrarla a los clientes." width={640} onClose={() => open(null)}>
          <form onSubmit={submit}>
            <div className="adm-form">
              <div className="adm-form is-two">
                <Field label="Nombre" hint="Que se reconozca: el de tu marca y el sector.">
                  <input className="input-field" required minLength={3} maxLength={100} value={draft.name} onChange={(e) => set({ name: e.target.value })} />
                </Field>
                <Field label="Teléfono">
                  <input className="input-field" type="tel" required value={draft.phone} onChange={(e) => set({ phone: e.target.value })} />
                </Field>
                <Field label="Dirección">
                  <input className="input-field" required maxLength={191} value={draft.address} onChange={(e) => set({ address: e.target.value })} />
                </Field>
                <Field label="Referencia (opcional)">
                  <input className="input-field" maxLength={300} value={draft.reference} onChange={(e) => set({ reference: e.target.value })} />
                </Field>
              </div>
              <div className="adm-field">
                <span>Punto en el mapa</span>
                <MapPicker lat={draft.mapLatitude} lng={draft.mapLongitude} label={draft.name || "Sucursal"} kind="place" height="260px" onSelect={(mapLatitude, mapLongitude) => set({ mapLatitude, mapLongitude })} />
              </div>
              {plan && !draft.id && <p className="adm-note" style={{ margin: 0 }} data-testid="branch-price">{newBranchText(plan)}</p>}
              {problem && <p className="adm-note is-bad" role="alert" style={{ margin: 0 }}>{problem}</p>}
            </div>
            <ModalFoot saving={saving} label={draft.id ? "Enviar otra vez" : "Crear sucursal"} onCancel={() => open(null)} />
          </form>
        </AdminModal>
      )}
    </>
  );
};
