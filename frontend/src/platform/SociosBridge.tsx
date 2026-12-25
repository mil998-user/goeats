import { useCallback, useEffect, useRef, useState } from "react";
import { runsLocal } from "../utils/roles";
import { useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useSocket } from "../context/SocketContext";
import { apiRequest } from "../utils/api";
import { isKitchenSoundOn } from "../utils/kitchenSound";
import { ringsNow } from "./rules";
import { isAwakeOn, Phone } from "./socios";

const AWAKE_ON = ["/pos", "/kitchen", "/orders", "/tables"];

function playBell(audio: AudioContext) {
  [[1046.5, 0, 0.5], [784, 0.2, 0.5], [1318.5, 0.4, 0.9]].forEach(([tone, start, length]) => {
    const at = audio.currentTime + start;
    const note = audio.createOscillator();
    const volume = audio.createGain();
    note.type = "triangle";
    note.frequency.setValueAtTime(tone, at);
    volume.gain.setValueAtTime(0.6, at);
    volume.gain.exponentialRampToValueAtTime(0.001, at + length);
    note.connect(volume).connect(audio.destination);
    note.start(at);
    note.stop(at + length);
  });
}

// With GoEats Socios in view: the bell insists while an order waits for an answer, and the screen of the register and
// the kitchen does not turn off. With the app closed the notices of the phone do the ringing
export const SociosBridge = () => {
  const { user } = useAuth();
  const { socket } = useSocket();
  const { pathname } = useLocation();
  const answers = runsLocal(user?.role) || user?.role === "CAJERO";
  const [waiting, setWaiting] = useState<number[]>([]);
  const since = useRef(new Map<number, number>());

  const load = useCallback(async () => {
    try {
      const { orders } = await apiRequest("/orders?active=1");
      setWaiting(orders.filter((o: { status: string; type: string; mozoId: number | null }) => o.status === "PENDING" && o.type !== "DINE_IN" && !o.mozoId).map((o: { id: number }) => o.id));
    } catch {
      /* without connection it goes on with what it knew */
    }
  }, []);

  useEffect(() => {
    if (!answers || !socket) return;
    const events = ["connect", "new-order", "order-status-updated", "order-cancelled"];
    const again = () => void load();
    const first = window.setTimeout(again);
    events.forEach((event) => socket.on(event, again));
    return () => {
      window.clearTimeout(first);
      events.forEach((event) => socket.off(event, again));
      setWaiting([]);
    };
  }, [answers, socket, load]);

  useEffect(() => {
    const known = since.current;
    for (const id of known.keys()) if (!waiting.includes(id)) known.delete(id);
    for (const id of waiting) if (!known.has(id)) known.set(id, Date.now());
    if (waiting.length === 0) return;
    const audio = new AudioContext();
    const ring = () => {
      if (!document.hidden && isKitchenSoundOn() && [...known.values()].some((at) => ringsNow(Date.now() - at))) playBell(audio);
    };
    ring();
    const timer = window.setInterval(ring, 2000);
    return () => {
      window.clearInterval(timer);
      void audio.close();
    };
  }, [waiting]);

  const awake = !!user && AWAKE_ON.includes(pathname);
  useEffect(() => {
    const apply = () => void Phone.keepAwake({ on: awake && isAwakeOn() }).catch(() => {});
    apply();
    window.addEventListener("goeats-awake", apply);
    return () => window.removeEventListener("goeats-awake", apply);
  }, [awake]);
  return null;
};
