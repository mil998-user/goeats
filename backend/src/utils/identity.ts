import { isValidCedula, isValidRuc, normalizeIdentification } from "./validation";

// One person, one account: an Ecuadorian ID, or a passport for whoever comes from another country.
// Keep the countries equal to the ones of the web (utils/identity.ts)
export const COUNTRIES = (
  "AD AE AF AG AI AL AM AO AR AT AU AW AZ BA BB BD BE BF BG BH BI BJ BM BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CW CY CZ " +
  "DE DJ DK DM DO DZ EE EG ER ES ET FI FJ FM FR GA GB GD GE GH GM GN GQ GR GT GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KI KM KN KP KR KW KY KZ " +
  "LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MO MR MS MT MU MV MW MX MY MZ NA NE NG NI NL NO NP NR NZ OM PA PE PG PH PK PL PS PT PW PY QA RO RS RU RW " +
  "SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VN VU WS XK YE ZA ZM ZW"
).split(" ");

export interface Identity {
  cedula: string | null;
  passport: string | null; // "CO:AB123456"
}

const NUMBER_ERROR = "Revisa tu cédula, el número no es válido.";

export function normalizePassport(value: unknown) {
  return typeof value === "string" ? value.toUpperCase().replace(/[\s.-]/g, "") : "";
}
// Letters and numbers, and at least three numbers: a name is not a passport
export const isPassportNumber = (value: string) => /^[A-Z0-9]{5,15}$/.test(value) && (value.match(/\d/g) ?? []).length >= 3;

// What a form sends: { cedula } or { passport, passportCountry }
export function readIdentity(body: Record<string, unknown>): { identity: Identity } | { error: string } {
  if (body.passport) {
    const country = typeof body.passportCountry === "string" ? body.passportCountry.toUpperCase() : "";
    if (country === "EC") return { error: "Con nacionalidad ecuatoriana la cuenta se crea con la cédula." };
    if (!COUNTRIES.includes(country)) return { error: "Elige el país de tu pasaporte." };
    const number = normalizePassport(body.passport);
    if (!isPassportNumber(number)) return { error: "Revisa tu pasaporte, el número no es válido." };
    return { identity: { cedula: null, passport: `${country}:${number}` } };
  }
  const cedula = normalizeIdentification(body.cedula);
  if (!cedula) return { error: "Escribe tu cédula o tu pasaporte." };
  if (cedula.length === 13) return { error: "Escribe tu cédula, de 10 números. El RUC se agrega después en tu perfil, para las facturas." };
  if (!isValidCedula(cedula)) return { error: NUMBER_ERROR };
  return { identity: { cedula, passport: null } };
}

export const identityKey = (who: Identity) => who.cedula ?? who.passport;
export const identityFromKey = (key: string): Identity => (key.includes(":") ? { cedula: null, passport: key } : { cedula: key, passport: null });
// Older accounts may keep a RUC, or nothing: they still have to complete it
export const hasIdentity = (who: Identity) => isValidCedula(who.cedula) || !!who.passport;

// For the invoice (SRI): 04 RUC, 05 cédula, 06 passport
export function billingIdentity(who: Partial<Identity> & { billingRuc?: string | null }) {
  const cedula = normalizeIdentification(who.cedula);
  const ruc = [who.billingRuc, cedula].find((value) => isValidRuc(value));
  if (ruc) return { typeId: "04", identification: ruc };
  if (isValidCedula(cedula)) return { typeId: "05", identification: cedula };
  if (who.passport) return { typeId: "06", identification: who.passport.split(":")[1] };
  return null;
}
