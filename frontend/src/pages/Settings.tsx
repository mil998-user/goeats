import React, { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { InvoicingSettings } from "../components/InvoicingSettings";
import { BranchesTab } from "../components/settings/BranchesTab";
import { CustomersTab } from "../components/settings/CustomersTab";
import { InventoryTab } from "../components/settings/InventoryTab";
import { KitchenTab } from "../components/settings/KitchenTab";
import { LocalTab } from "../components/settings/LocalTab";
import { LocationTab } from "../components/settings/LocationTab";
import { PaymentsTab } from "../components/settings/PaymentsTab";
import { PlanTab } from "../components/settings/PlanTab";
import { ServiceTab } from "../components/settings/ServiceTab";
import { TablesTab } from "../components/settings/TablesTab";
import { RegistersTab, StaffTab } from "../components/settings/TeamTabs";
import { LoadError, Loading } from "../components/settings/parts";
import { useAuth } from "../context/AuthContext";
import { errorText } from "../utils/useLoad";
import { useLocalSettings } from "../utils/useLocalSettings";
import "../styles/admin.css";
import "../styles/settings.css";

const SECTIONS = {
  general: ["Mi local", "Cómo te ve el cliente en GoEats."],
  ubicacion: ["Ubicación y horario", "Dónde estás y cuándo atiendes."],
  atencion: ["Atención", "Cómo se piden y se cobran los pedidos en tu local."],
  cocina: ["Cocina", "Con pantalla, o solo con comandas impresas."],
  payments: ["Cobros", "Tus cuentas para transferencias y el IVA."],
  tables: ["Mesas y QR", "Tus salones, sus mesas y el código de cada una."],
  personal: ["Personal", "Las cuentas de meseros, cajeros y cocina."],
  cajas: ["Cajas", "Dónde se cobra y quién está a cargo."],
  facturacion: ["Facturación", "Tus datos del RUC y tu firma electrónica."],
  clientes: ["Clientes", "Quiénes te compraron y qué pidieron."],
  inventario: ["Inventario", "Tus insumos, recetas, compras y proveedores."],
  sucursales: ["Sucursales", "Tus otros locales, unidos a esta cuenta."],
  suscripcion: ["Suscripción", "Hasta cuándo está al día tu local y cómo pagar."],
} as const;
type Section = keyof typeof SECTIONS;
const ONLY_OWNER = ["sucursales", "suscripcion"];

export const Settings: React.FC = () => {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const wanted = params.get("tab") ?? "";
  const tab: Section = wanted in SECTIONS && (user?.role === "RESTAURANT_OWNER" || !ONLY_OWNER.includes(wanted)) ? (wanted as Section) : "general";
  const local = useLocalSettings(user?.restaurantId);
  const { form, set } = local;
  const [done, setDone] = useState<{ text: string } | null>(null);

  useEffect(() => {
    if (!done) return;
    const timer = window.setTimeout(() => setDone(null), 3500);
    return () => window.clearTimeout(timer);
  }, [done]);

  const onDone = (text: string) => setDone({ text });

  const save = async () => {
    if (!form) return;
    // The section where the problem is, and what to say
    const problem: [Section, string] | null = !form.name.trim()
      ? ["general", "Escribe el nombre de tu local."]
      : !form.phone.trim()
        ? ["general", "Escribe el teléfono de tu local."]
        : form.faqs.some((faq) => !faq.question.trim() !== !faq.answer.trim())
          ? ["general", "Completa la pregunta y su respuesta, o quítala."]
          : !form.address.trim()
            ? ["ubicacion", "Escribe la dirección de tu local."]
            : (form.mapLatitude === null) !== (form.mapLongitude === null)
              ? ["ubicacion", "Faltan la latitud o la longitud. Mueve el punto en el mapa."]
              : null;
    if (problem) {
      if (problem[0] !== tab) setParams({ tab: problem[0] });
      alert(problem[1]);
      return;
    }
    try {
      await local.save();
      onDone("Cambios guardados");
    } catch (err) {
      alert(errorText(err, "No se pudieron guardar los cambios."));
    }
  };

  const renderSection = () => {
    if (tab === "personal") return <StaffTab onDone={onDone} />;
    if (tab === "cajas") return <RegistersTab onDone={onDone} />;
    if (tab === "facturacion") return <InvoicingSettings />;
    if (tab === "clientes") return <CustomersTab />;
    if (tab === "inventario") return <InventoryTab onDone={onDone} />;
    if (tab === "cocina") return <KitchenTab onDone={onDone} />;
    if (tab === "sucursales") return <BranchesTab onDone={onDone} />;
    if (tab === "suscripcion") return <PlanTab />;
    // The rest needs the data of the local. Without it nothing can be edited, so nothing is overwritten
    if (!user?.restaurantId) return <p className="adm-empty">Tu cuenta no tiene un restaurante asignado.</p>;
    if (local.error) return <LoadError text={local.error} onRetry={local.reload} />;
    if (!form) return <Loading />;
    if (tab === "ubicacion") return <LocationTab form={form} set={set} />;
    if (tab === "atencion") return <ServiceTab form={form} set={set} />;
    if (tab === "payments") return <PaymentsTab form={form} set={set} accounts={local.bankAccounts} hasPayphoneToken={local.hasPayphoneToken} saveAccounts={local.saveBankAccounts} onDone={onDone} />;
    if (tab === "tables") {
      return <TablesTab slug={local.slug} restaurantName={form.name} wifiSsid={form.wifiSsid} wifiPassword={form.wifiPassword} qrOrderingEnabled={form.qrOrderingEnabled} onOrderingChange={local.orderingSaved} onDone={onDone} />;
    }
    return <LocalTab form={form} set={set} central={local.central} />;
  };

  const [title, text] = SECTIONS[tab];
  return (
    <div className="adm set">
      <header className="adm-head">
        <div>
          <h1>{title}</h1>
          <p>{text}</p>
        </div>
      </header>

      <div key={tab}>{renderSection()}</div>

      {local.dirty && (
        <div className="set-save" role="region" aria-label="Cambios sin guardar">
          <span>{local.conflict ? "Otra persona cambió lo mismo. Si guardas, queda lo tuyo." : "Tienes cambios sin guardar"}</span>
          <div className="set-actions">
            <button type="button" className="adm-btn" disabled={local.saving} onClick={local.discard}>{local.conflict ? "Ver lo nuevo" : "Descartar"}</button>
            <button type="button" className="adm-btn is-main" disabled={local.saving} onClick={save}>{local.saving ? "Guardando..." : "Guardar cambios"}</button>
          </div>
        </div>
      )}
      {done && <p className="set-done" role="status"><Check size={18} aria-hidden="true" /> {done.text}</p>}
    </div>
  );
};
