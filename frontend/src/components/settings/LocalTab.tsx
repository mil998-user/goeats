import React from "react";
import { Plus, Trash2 } from "lucide-react";
import { apiRequest } from "../../utils/api";
import { useLoad } from "../../utils/useLoad";
import type { CentralLook, Faq, LocalForm, SetLocal } from "../../utils/useLocalSettings";
import { BirthdaySettings } from "./BirthdaySettings";
import { Block, Field, LoadError, PhotoField, SwitchRow } from "./parts";

interface Category {
  id: number;
  name: string;
  subcategories?: { id: number; name: string }[];
}

const loadCategories = async (): Promise<Category[]> => (await apiRequest("/saas-categories")).categories || [];
const add = (list: number[], id: number) => [...new Set([...list, id])].sort((a, b) => a - b);

const FoodTypes: React.FC<{ form: LocalForm; set: SetLocal }> = ({ form, set }) => {
  const { data, error, reload } = useLoad(loadCategories, ["categories"]);
  if (error) return <LoadError text={error} onRetry={reload} />;
  if (!data) return <p className="set-note">Cargando...</p>;
  if (data.length === 0) return <p className="set-note">GoEats todavía no tiene tipos de comida.</p>;

  const toggle = (category: Category) => {
    if (!form.categoryIds.includes(category.id)) return set({ categoryIds: add(form.categoryIds, category.id) });
    const children = (category.subcategories ?? []).map((sub) => sub.id);
    set({ categoryIds: form.categoryIds.filter((id) => id !== category.id), subcategoryIds: form.subcategoryIds.filter((id) => !children.includes(id)) });
  };

  return (
    <>
      <div className="set-picks">
        {data.map((category) => (
          <button key={category.id} type="button" className="set-pick" aria-pressed={form.categoryIds.includes(category.id)} onClick={() => toggle(category)}>{category.name}</button>
        ))}
      </div>
      {data.filter((category) => form.categoryIds.includes(category.id) && category.subcategories?.length).map((category) => (
        <div key={category.id} className="adm-field" role="group" aria-label={`Más detalle de ${category.name}`}>
          <span>{category.name}, más detalle</span>
          <div className="set-picks">
            {category.subcategories!.map((sub) => {
              const on = form.subcategoryIds.includes(sub.id);
              return (
                <button key={sub.id} type="button" className="set-pick" aria-pressed={on} onClick={() => set({ subcategoryIds: on ? form.subcategoryIds.filter((id) => id !== sub.id) : add(form.subcategoryIds, sub.id) })}>{sub.name}</button>
              );
            })}
          </div>
        </div>
      ))}
    </>
  );
};

export const LocalTab: React.FC<{ form: LocalForm; set: SetLocal; central: CentralLook | null }> = ({ form, set, central }) => {
  const setFaq = (index: number, patch: Partial<Faq>) => set({ faqs: form.faqs.map((faq, i) => (i === index ? { ...faq, ...patch } : faq)) });

  return (
    <>
      <Block title="Datos del local" text="Lo primero que ve el cliente.">
        <div className="adm-form is-two">
          <Field label="Nombre">
            <input className="input-field" value={form.name} onChange={(e) => set({ name: e.target.value })} />
          </Field>
          <Field label="Teléfono">
            <input className="input-field" type="tel" value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
          </Field>
          <Field label="Frase corta (opcional)" wide hint={central?.description && !form.description ? "Vacía, sale la de la central." : undefined}>
            <input className="input-field" placeholder={central?.description || "Los mejores bolones de la ciudad"} value={form.description} onChange={(e) => set({ description: e.target.value })} />
          </Field>
        </div>
      </Block>

      <Block title="Fotos" text="La portada sale arriba de tu carta y en la lista de restaurantes.">
        <PhotoField label="Logo" value={form.logo} maxSide={512} allowLink inherited={central?.logo} onChange={(logo) => set({ logo })} />
        <PhotoField label="Portada" value={form.coverImage} maxSide={1600} cover allowLink inherited={central?.coverImage} onChange={(coverImage) => set({ coverImage })} />
      </Block>

      <Block title="Tipo de comida" text="Elige todos los que correspondan. Así te encuentran al buscar.">
        <FoodTypes form={form} set={set} />
      </Block>

      <Block title="Oferta y precios">
        <Field label="Oferta (opcional)" hint="Se muestra junto a tu local. No cambia los precios de la carta.">
          <input className="input-field" maxLength={191} placeholder="15% de descuento en tu pedido" value={form.promoText} onChange={(e) => set({ promoText: e.target.value })} />
        </Field>
        <SwitchRow title="Mismos precios que en el local" text="Tu local sale también en la lista de precios iguales a los del local." checked={form.samePriceAsLocal} onChange={(samePriceAsLocal) => set({ samePriceAsLocal })} />
      </Block>

      <Block title="Aviso de la carta" text="Sale arriba de tu carta, también en la de las mesas. Sirve para las alergias.">
        <Field label="Aviso (opcional)" hint={central?.menuNotice && !form.menuNotice ? "Vacío, sale el de la central." : undefined}>
          <textarea className="input-field" rows={2} maxLength={300} placeholder={central?.menuNotice || "Nuestros platos pueden contener maní u otros alimentos que causan alergias."} value={form.menuNotice} onChange={(e) => set({ menuNotice: e.target.value })} />
        </Field>
      </Block>

      {!central && (
        <Block title="Cajas y combos" text="Actívalo si vendes cajas que el cliente arma, como las de sushi, combos, o platos de ciertos días y horas.">
          <SwitchRow title="Mostrar estas opciones en Menú" text="Si lo apagas, desaparecen de Menú. Los platos que ya las usan se siguen vendiendo igual." checked={form.menuExtras} onChange={(menuExtras) => set({ menuExtras })} />
        </Block>
      )}

      {!central && <BirthdaySettings rules={form.birthdayGift} onChange={(birthdayGift) => set({ birthdayGift })} />}

      <Block title="Preguntas frecuentes" text="Responde lo que siempre te preguntan: parqueo, mascotas, alergias.">
        {form.faqs.map((faq, index) => (
          <div key={index} className="set-faq">
            <div>
              <input className="input-field" placeholder="Pregunta" aria-label={`Pregunta ${index + 1}`} value={faq.question} onChange={(e) => setFaq(index, { question: e.target.value })} />
              <textarea className="input-field" rows={2} placeholder="Respuesta" aria-label={`Respuesta ${index + 1}`} value={faq.answer} onChange={(e) => setFaq(index, { answer: e.target.value })} />
            </div>
            <button type="button" className="adm-btn is-icon is-danger" aria-label={`Quitar la pregunta ${index + 1}`} onClick={() => set({ faqs: form.faqs.filter((_, i) => i !== index) })}>
              <Trash2 size={17} aria-hidden="true" />
            </button>
          </div>
        ))}
        <div className="set-actions">
          <button type="button" className="adm-btn" onClick={() => set({ faqs: [...form.faqs, { question: "", answer: "" }] })}>
            <Plus size={17} aria-hidden="true" /> Agregar pregunta
          </button>
        </div>
      </Block>
    </>
  );
};
