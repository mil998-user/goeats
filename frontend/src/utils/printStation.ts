import type { ComandaData } from "./comanda";

// A kitchen ticket waiting to be printed, as the API returns it
export interface PrintJob extends ComandaData {
  id: number;
  kind: NonNullable<ComandaData["kind"]>;
  state: "WAITING" | "SENDING" | "UNANSWERED" | "OLD";
  late: boolean;
  minutes: number;
}

export interface PrintingInfo {
  mode: "SCREEN" | "TICKETS";
  readyReminderMin: number;
  tested: boolean;
  printer: { id: number; name: string; paperWidth: 58 | 80; stationId: string | null; online: boolean } | null;
  waiting: PrintJob[];
}

const ID_KEY = "goeats_print_station";
const AUTO_KEY = "goeats_print_auto";
let memoryId = "";

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode: only for this visit */
  }
};

// Identifies this browser, so the restaurant can say "this one prints"
export function getStationId() {
  const saved = read(ID_KEY) ?? memoryId;
  if (saved) return saved;
  memoryId = `${Date.now().toString(36)}-${Array.from(crypto.getRandomValues(new Uint32Array(3)), (n) => n.toString(36)).join("")}`;
  write(ID_KEY, memoryId);
  return memoryId;
}

export const isAutoPrintOn = () => read(AUTO_KEY) === "on";
export const setAutoPrint = (on: boolean) => write(AUTO_KEY, on ? "on" : "off");

// "Tablet Android", "iPad", "Computadora Windows"...: how the staff recognizes the device
export function getDeviceName() {
  const agent = navigator.userAgent;
  // An iPad says it is a Mac; only the iPad has a touch screen
  if (/iPad/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)) return "iPad";
  if (/iPhone/.test(agent)) return "iPhone";
  if (/Android/.test(agent)) return /Mobile/.test(agent) ? "Celular Android" : "Tablet Android";
  if (/CrOS/.test(agent)) return "Chromebook";
  if (/Windows/.test(agent)) return "Computadora Windows";
  if (/Macintosh/.test(agent)) return "Computadora Mac";
  return "Computadora";
}
