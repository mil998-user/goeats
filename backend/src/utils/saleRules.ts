// When and where a dish is sold: "de lunes a viernes hasta las 16:00, solo en dos locales".
// Stored in MenuItem.saleRules (JSON). A branch copies it, with the ids of the places as they are
export interface SaleRules {
  days?: number[]; // 0 = domingo ... 6 = sábado; without it, every day
  from?: string; // "HH:MM"
  until?: string;
  endsOn?: string; // last day, "YYYY-MM-DD"
  places?: number[]; // restaurants that sell it; without it, all of them
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const WEEK = [1, 2, 3, 4, 5, 6, 0]; // it starts on Monday

export function readSaleRules(raw: string | null | undefined): SaleRules {
  try {
    const value = JSON.parse(raw || "{}");
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  } catch {
    return {};
  }
}

const isDate = (value: string) => DATE.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);

// What the menu form sends. `allowed` are the places of this restaurant. null: always for sale
export function cleanSaleRules(value: any, allowed: number[]): { rules: string | null } | { error: string } {
  if (value === null) return { rules: null };
  if (typeof value !== "object" || Array.isArray(value)) return { error: "Los días y horas del plato no son válidos." };
  const rules: SaleRules = {};
  if (value.days !== undefined) {
    if (!Array.isArray(value.days) || value.days.some((day: unknown) => !Number.isInteger(day) || (day as number) < 0 || (day as number) > 6)) return { error: "Los días del plato no son válidos." };
    const days = WEEK.filter((day) => value.days.includes(day));
    if (days.length === 0) return { error: "Marca al menos un día para vender el plato." };
    if (days.length < 7) rules.days = days;
  }
  for (const key of ["from", "until"] as const) {
    if (!value[key]) continue;
    if (typeof value[key] !== "string" || !TIME.test(value[key])) return { error: "Las horas del plato no son válidas." };
    rules[key] = value[key];
  }
  if (rules.from && rules.until && rules.from >= rules.until) return { error: "La hora de fin del plato debe ser después de la de inicio." };
  if (value.endsOn) {
    if (typeof value.endsOn !== "string" || !isDate(value.endsOn)) return { error: "La fecha de fin del plato no es válida." };
    rules.endsOn = value.endsOn;
  }
  if (value.places !== undefined) {
    if (!Array.isArray(value.places)) return { error: "Los locales del plato no son válidos." };
    const places = allowed.filter((id) => value.places.includes(id));
    if (places.length === 0) return { error: "Marca al menos un local para vender el plato." };
    if (places.length < allowed.length) rules.places = places;
  }
  return { rules: Object.keys(rules).length > 0 ? JSON.stringify(rules) : null };
}

const listOf = (names: string[]) => (names.length > 1 ? `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}` : names[0]);

function daysText(days: number[]) {
  const at = days.map((day) => WEEK.indexOf(day)).sort((a, b) => a - b);
  const inARow = at.length > 2 && at[at.length - 1] - at[0] === at.length - 1;
  if (inARow) return `de ${DAYS[WEEK[at[0]]]} a ${DAYS[WEEK[at[at.length - 1]]]}`;
  return `los ${listOf(at.map((i) => (WEEK[i] === 0 || WEEK[i] === 6 ? `${DAYS[WEEK[i]]}s` : DAYS[WEEK[i]])))}`;
}

// "Disponible de lunes a viernes hasta las 16:00"
export function saleText({ days, from, until, endsOn }: SaleRules): string | null {
  const hours = from && until ? `de ${from} a ${until}` : until ? `hasta las ${until}` : from ? `desde las ${from}` : "";
  const end = endsOn ? `hasta el ${endsOn.slice(8)}/${endsOn.slice(5, 7)}/${endsOn.slice(0, 4)}` : "";
  const parts = [days?.length ? daysText(days) : "", hours].filter(Boolean).join(" ");
  const text = [parts, end].filter(Boolean).join(", ");
  return text ? `Disponible ${text}` : null;
}

function inEcuador(now: Date) {
  const local = new Date(now.getTime() - 5 * 60 * 60 * 1000).toISOString();
  return { day: new Date(`${local.slice(0, 10)}T12:00:00Z`).getUTCDay(), time: local.slice(11, 16), date: local.slice(0, 10) };
}

// `listed`: it appears in the menu of this place. `open`: it can be ordered right now
export function saleState(raw: string | null | undefined, restaurantId: number, now = new Date()) {
  const rules = readSaleRules(raw);
  const { day, time, date } = inEcuador(now);
  const ended = !!rules.endsOn && date > rules.endsOn;
  const listed = !ended && (!rules.places || rules.places.includes(restaurantId));
  const open = listed && (!rules.days || rules.days.includes(day)) && (!rules.from || time >= rules.from) && (!rules.until || time < rules.until);
  return { listed, open, ended, label: saleText(rules) };
}
