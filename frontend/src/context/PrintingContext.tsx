import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiRequest } from "../utils/api";
import { printComanda } from "../utils/comanda";
import { IS_APP } from "../platform/app";
import { isKitchenSoundOn } from "../utils/kitchenSound";
import { getStationId, isAutoPrintOn, setAutoPrint, type PrintingInfo, type PrintJob } from "../utils/printStation";
import { useAuth } from "./AuthContext";
import { useSocket } from "./SocketContext";
import { PrintingContext } from "./usePrinting";

const STAFF = ["RESTAURANT_OWNER", "ENCARGADO", "CAJERO", "MOZO", "PRODUCCION"];
const REFRESH_MS = 20 * 1000;
const NOT_PRINTED = "La comanda no se imprimió. Vuelve a intentarlo desde \"Comandas sin imprimir\".";
const post = (path: string, body: object = {}) => apiRequest(`/printing${path}`, { method: "POST", body: JSON.stringify(body) });

function ring() {
  if (!isKitchenSoundOn()) return;
  try {
    const audio = new AudioContext();
    [660, 880].forEach((tone, i) => {
      const note = audio.createOscillator();
      const volume = audio.createGain();
      note.frequency.value = tone;
      volume.gain.value = 0.12;
      note.connect(volume).connect(audio.destination);
      note.start(audio.currentTime + i * 0.18);
      note.stop(audio.currentTime + i * 0.18 + 0.15);
    });
    window.setTimeout(() => void audio.close(), 1000);
  } catch {
    /* the browser does not let it sound before the first tap */
  }
}

export const PrintingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user } = useAuth();
  const { socket } = useSocket();
  const [loaded, setLoaded] = useState<{ person: number; info: PrintingInfo } | null>(null);
  const [auto, setAutoState] = useState(() => !IS_APP && isAutoPrintOn());
  const busy = useRef(false);
  const lastRequest = useRef(0);
  const rung = useRef<number | null>(null);
  const active = !!user && !!user.restaurantId && STAFF.includes(user.role);
  const person = active ? user.id : null;
  // What another account of this browser saw is not shown
  const info = loaded && loaded.person === person ? loaded.info : null;

  const reload = useCallback(async () => {
    if (person === null) return;
    const request = ++lastRequest.current;
    try {
      const next: PrintingInfo = await apiRequest(`/printing?station=${getStationId()}`);
      if (request === lastRequest.current) setLoaded({ person, info: next });
    } catch {
      /* without connection the last thing known stays on screen */
    }
  }, [person]);

  useEffect(() => {
    if (person === null) return;
    const first = window.setTimeout(() => void reload());
    const timer = window.setInterval(() => void reload(), REFRESH_MS);
    const again = () => void reload();
    const events = ["print-jobs-changed", "kitchen-mode-changed", "connect"];
    events.forEach((event) => socket?.on(event, again));
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
      events.forEach((event) => socket?.off(event, again));
    };
  }, [person, socket, reload]);

  const usesTickets = info?.mode === "TICKETS";
  const isStation = !!info?.printer?.stationId && info.printer.stationId === getStationId();
  const paperWidth = info?.printer?.paperWidth;
  const ready = isStation ? info.waiting.filter((job) => job.state === "WAITING") : [];
  const newest = ready[ready.length - 1]?.id ?? 0;

  // Only this device rings, once for each ticket that arrives
  useEffect(() => {
    if (!info) return;
    if (isStation && !auto && rung.current !== null && newest > rung.current) ring();
    rung.current = Math.max(rung.current ?? 0, newest);
  }, [info, isStation, auto, newest]);

  const finishJob = useCallback(async (id: number, told = false) => {
    await post(`/jobs/${id}/done`, { told });
    await reload();
  }, [reload]);

  const print = useCallback((job: PrintJob) => printComanda({ ...job, paperWidth }), [paperWidth]);

  const printNext = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    try {
      const { job } = await post("/jobs/next", { stationId: getStationId() });
      if (job) {
        if (!(await print(job))) throw new Error(NOT_PRINTED);
        await post(`/jobs/${job.id}/done`);
      }
    } finally {
      busy.current = false;
    }
    await reload();
  }, [print, reload]);

  // Claimed and printed here. The caller says when it is done
  const printJob = useCallback(async (id: number) => {
    if (busy.current) return false;
    busy.current = true;
    try {
      return await print((await post(`/jobs/${id}/claim`)).job);
    } finally {
      busy.current = false;
    }
  }, [print]);

  const copyOrder = useCallback(async (orderId: number) => {
    await post(`/orders/${orderId}/copy`);
    await reload();
  }, [reload]);

  // Without a tap: one after another. Each refresh looks again, also after a failure or for what arrived meanwhile
  const hasNext = ready.length > 0;
  useEffect(() => {
    if (!auto || !hasNext) return;
    printNext().catch(() => undefined);
  }, [auto, hasNext, info, printNext]);

  const value = useMemo(
    () => ({
      info, usesTickets, isStation, auto, reload, printNext, printJob, finishJob, copyOrder,
      setAuto: (on: boolean) => {
        setAutoPrint(on);
        setAutoState(on);
      },
    }),
    [info, usesTickets, isStation, auto, reload, printNext, printJob, finishJob, copyOrder]
  );
  return <PrintingContext.Provider value={value}>{children}</PrintingContext.Provider>;
};
