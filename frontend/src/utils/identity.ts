import { isValidCedula } from "./accountValidation";

// One person, one account: an Ecuadorian ID, or a passport for whoever comes from another country.
// Same rules as the server (backend/src/utils/identity.ts), which always checks again
export const COUNTRIES = (
  "AD AE AF AG AI AL AM AO AR AT AU AW AZ BA BB BD BE BF BG BH BI BJ BM BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CW CY CZ " +
  "DE DJ DK DM DO DZ EE EG ER ES ET FI FJ FM FR GA GB GD GE GH GM GN GQ GR GT GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KI KM KN KP KR KW KY KZ " +
  "LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MO MR MS MT MU MV MW MX MY MZ NA NE NG NI NL NO NP NR NZ OM PA PE PG PH PK PL PS PT PW PY QA RO RS RU RW " +
  "SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VN VU WS XK YE ZA ZM ZW"
).split(" ");

let names: Intl.DisplayNames | null = null;
export const countryName = (code: string) => {
  if (!code) return ""; // Not chosen yet: Intl throws with an empty code
  names ??= new Intl.DisplayNames(["es"], { type: "region" });
  return names.of(code) ?? code;
};

export interface IdentityDraft {
  kind: "cedula" | "passport";
  number: string;
  country: string;
}
export const EMPTY_IDENTITY: IdentityDraft = { kind: "cedula", number: "", country: "" };

const cleanPassport = (value: string) => value.toUpperCase().replace(/[\s.-]/g, "");

export function getIdentityError({ kind, number, country }: IdentityDraft) {
  if (kind === "cedula") return isValidCedula(number) ? null : number ? "Revisa tu cédula, el número no es válido." : "Escribe tu cédula.";
  if (!COUNTRIES.includes(country)) return "Elige el país de tu pasaporte.";
  const value = cleanPassport(number);
  return /^[A-Z0-9]{5,15}$/.test(value) && (value.match(/\d/g) ?? []).length >= 3 ? null : "Revisa tu pasaporte, el número no es válido.";
}

export const identityPayload = ({ kind, number, country }: IdentityDraft): Record<string, string> =>
  kind === "cedula" ? { cedula: number } : { passport: cleanPassport(number), passportCountry: country };

interface Identified {
  cedula?: string | null;
  passport?: string | null;
}
// [what it is, its number]
export function identityParts({ cedula, passport }: Identified): [string, string] | null {
  if (passport) {
    const [country, number] = passport.split(":");
    return ["Pasaporte", `${number} (${countryName(country)})`];
  }
  return cedula ? [cedula.length === 13 ? "RUC" : "Cédula", cedula] : null;
}
export const identityText = (who: Identified) => identityParts(who)?.join(" ") ?? "Sin identificación";
