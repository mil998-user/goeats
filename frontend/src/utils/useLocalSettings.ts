import { useEffect, useState } from "react";
import { apiRequest } from "./api";
import { useLive } from "../hooks/useLive";
import { readGiftRules, type GiftRules } from "./birthdayGift";
import { errorText } from "./useLoad";

export interface Faq {
  question: string;
  answer: string;
}

// What the owner edits in Mi local, Ubicación, Atención and Cobros. It is saved with one button
export interface LocalForm {
  name: string;
  logo: string;
  coverImage: string;
  phone: string;
  description: string;
  promoText: string;
  menuNotice: string;
  menuExtras: boolean;
  birthdayGift: GiftRules;
  samePriceAsLocal: boolean;
  categoryIds: number[];
  subcategoryIds: number[];
  faqs: Faq[];
  address: string;
  reference: string;
  mapLatitude: number | null;
  mapLongitude: number | null;
  openingHours: string;
  wifiSsid: string;
  wifiPassword: string;
  qrOrderingEnabled: boolean;
  payBeforeEating: boolean;
  autoAcceptCash: boolean;
  waiterCallEnabled: boolean;
  waiterCallWaitMin: number;
  reservationsEnabled: boolean;
  taxRate: number;
  payphoneToken: string;
}

export interface BankAccount {
  id: string;
  bankName: string;
  accountType: string;
  accountNumber: string;
  ownerName: string;
  ownerId: string;
  ownerEmail?: string;
  qrCodeImage?: string;
}

export type SetLocal = (patch: Partial<LocalForm>) => void;

const readList = <T,>(json: unknown): T[] => {
  try {
    const list = JSON.parse(String(json || "[]"));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
};

const ids = (list: { id: number }[] | undefined) => (list ?? []).map((item) => item.id).sort((a, b) => a - b);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const toForm = (r: any): LocalForm => ({
  name: r.name || "",
  logo: r.logo || "",
  coverImage: r.coverImage || "",
  phone: r.phone || "",
  description: r.description || "",
  promoText: r.promoText || "",
  menuNotice: r.menuNotice || "",
  menuExtras: r.menuExtras === true,
  birthdayGift: readGiftRules(r.birthdayGift),
  samePriceAsLocal: r.samePriceAsLocal === true,
  categoryIds: ids(r.categories),
  subcategoryIds: ids(r.subcategories),
  faqs: readList<Faq>(r.faqsJson),
  address: r.address || "",
  reference: r.reference || "",
  mapLatitude: r.mapLatitude ?? null,
  mapLongitude: r.mapLongitude ?? null,
  openingHours: r.openingHours || "",
  wifiSsid: r.wifiSsid || "",
  wifiPassword: r.wifiPassword || "",
  qrOrderingEnabled: r.qrOrderingEnabled !== false,
  payBeforeEating: r.payBeforeEating === true,
  autoAcceptCash: r.autoAcceptCash === true,
  waiterCallEnabled: r.waiterCallEnabled !== false,
  waiterCallWaitMin: r.waiterCallWaitMin ?? 10,
  reservationsEnabled: r.reservationsEnabled !== false,
  taxRate: r.taxRate ?? 15,
  payphoneToken: "",
});

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// What a branch shows while it does not have its own
export interface CentralLook {
  logo: string | null;
  coverImage: string | null;
  description: string | null;
  menuNotice: string | null;
}

export function useLocalSettings(restaurantId: number | null | undefined) {
  const [saved, setSaved] = useState<LocalForm | null>(null);
  const [form, setForm] = useState<LocalForm | null>(null);
  const [slug, setSlug] = useState("");
  const [central, setCentral] = useState<CentralLook | null>(null);
  const [hasPayphoneToken, setHasPayphoneToken] = useState(false);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [attempt, setAttempt] = useState(0);
  // Someone else saved, meanwhile, the same thing that is being edited here
  const [conflict, setConflict] = useState(false);

  useEffect(() => {
    if (!restaurantId) return;
    let cancelled = false;
    apiRequest(`/restaurants/${restaurantId}`)
      .then(({ restaurant }) => {
        if (cancelled) return;
        const loaded = toForm(restaurant);
        setSaved(loaded);
        setForm(loaded);
        setSlug(restaurant.slug || "");
        setCentral(restaurant.parent ?? null);
        setHasPayphoneToken(Boolean(restaurant.hasPayphoneToken));
        setBankAccounts(readList<BankAccount>(restaurant.bankAccountsJson));
        setError("");
      })
      .catch((err) => !cancelled && setError(errorText(err, "No se pudieron cargar los datos de tu local.")));
    return () => {
      cancelled = true;
    };
  }, [restaurantId, attempt]);

  const changed = form && saved ? (Object.keys(form) as (keyof LocalForm)[]).filter((key) => !same(form[key], saved[key])) : [];
  const dirty = changed.length > 0;

  // Another device saved: its changes come in, and what is being written here stays
  useLive({ topics: ["restaurant"], enabled: Boolean(restaurantId) }, async () => {
    const { restaurant } = await apiRequest(`/restaurants/${restaurantId}`);
    const loaded = toForm(restaurant);
    if (!form || !saved || saving) return;
    const mine = Object.fromEntries(changed.map((key) => [key, form[key]]));
    if (changed.some((key) => !same(loaded[key], saved[key]) && !same(loaded[key], form[key]))) setConflict(true);
    setSaved(loaded);
    setForm({ ...loaded, ...mine });
    setHasPayphoneToken(Boolean(restaurant.hasPayphoneToken));
    setBankAccounts(readList<BankAccount>(restaurant.bankAccountsJson));
  });

  // Closing or reloading the page asks first when something is not saved
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const put = (body: object) => apiRequest(`/restaurants/${restaurantId}`, { method: "PUT", body: JSON.stringify(body) });

  // Only what changed is sent: another screen or device may have changed the rest
  const save = async () => {
    if (!form || !saved) return;
    const faqs = form.faqs.filter((faq) => faq.question.trim() || faq.answer.trim());
    const body: Record<string, unknown> = {};
    for (const key of changed) {
      if (key === "faqs") body.faqsJson = JSON.stringify(faqs);
      // Switched off before choosing what to give: there is nothing to keep
      else if (key === "birthdayGift") body.birthdayGift = form.birthdayGift.on || form.birthdayGift.portion ? form.birthdayGift : null;
      else body[key] = form[key];
    }
    if ("mapLatitude" in body || "mapLongitude" in body) {
      body.mapLatitude = form.mapLatitude;
      body.mapLongitude = form.mapLongitude;
    }
    setSaving(true);
    try {
      await put(body);
      const next = { ...form, faqs, payphoneToken: "" };
      setSaved(next);
      setForm(next);
      setConflict(false);
      if (form.payphoneToken.trim()) setHasPayphoneToken(true);
    } finally {
      setSaving(false);
    }
  };

  // The bank accounts are saved at once: they don't wait for the button
  const saveBankAccounts = async (next: BankAccount[]) => {
    await put({ bankAccountsJson: JSON.stringify(next) });
    setBankAccounts(next);
  };

  return {
    form, slug, central, hasPayphoneToken, bankAccounts, error, saving, dirty, conflict: conflict && dirty, save, saveBankAccounts,
    set: (patch: Partial<LocalForm>) => setForm((current) => current && { ...current, ...patch }),
    discard: () => {
      setForm(saved);
      setConflict(false);
    },
    reload: () => setAttempt((n) => n + 1),
    // The QR window saves this option by itself
    orderingSaved: (qrOrderingEnabled: boolean) => {
      setSaved((current) => current && { ...current, qrOrderingEnabled });
      setForm((current) => current && { ...current, qrOrderingEnabled });
    },
  };
}
