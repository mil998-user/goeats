import { useEffect, useRef } from "react";
import { useSocket } from "../context/SocketContext";
import { createRefreshQueue } from "../utils/refreshQueue";

// What the server announces (backend/src/config/live.ts)
export type LiveTopic =
  | "menu" | "restaurant" | "orders" | "tables" | "staff" | "registers" | "inventory" | "customers" | "billing"
  | "restaurants-list" | "categories" | "plans" | "rates" | "promotions" | "accounts";

// Public pages say what they are looking at; no account needed
export type LiveWatch = "watch-list" | "watch-restaurant" | "watch-table-order";

interface LiveOptions {
  topics?: LiveTopic[];
  // Older notices of the server, by their name
  events?: string[];
  watch?: { name: LiveWatch; data?: Record<string, unknown> };
  waitMs?: number;
  enabled?: boolean;
}

const OFFLINE_RETRY_MS = 20000;
const JUST_OPENED_MS = 3000;

// Keeps a screen up to date by itself: asks again with every notice, when the signal comes back
// and when the person returns to the page. `reload` must not show a loading state.
export function useLive(options: LiveOptions, reload: () => Promise<void> | void) {
  const { socket } = useSocket();
  const { waitMs = 400, enabled = true } = options;
  const latest = useRef(reload);
  useEffect(() => {
    latest.current = reload;
  });
  const key = JSON.stringify([options.topics ?? [], options.events ?? [], options.watch ?? null]);

  useEffect(() => {
    if (!enabled) return;
    const [topics, events, watch] = JSON.parse(key) as [string[], string[], LiveOptions["watch"] | null];
    const queue = createRefreshQueue(() => latest.current(), waitMs);
    const openedAt = Date.now();

    const onLive = (data: { topics?: string[] }) => {
      if (data?.topics?.some((topic) => topics.includes(topic))) queue.request();
    };
    const follow = () => {
      if (watch) socket?.emit(watch.name, watch.data ?? {});
    };
    const onConnect = () => {
      follow();
      // The page just asked for its data; only a later connection means something was missed
      if (Date.now() - openedAt > JUST_OPENED_MS) queue.request();
    };
    const onVisible = () => {
      if (!document.hidden) queue.request();
    };

    if (socket?.connected) follow();
    socket?.on("live", onLive);
    socket?.on("connect", onConnect);
    events.forEach((name) => socket?.on(name, queue.request));
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", queue.request);
    // Only while there is no live connection
    const retry = window.setInterval(() => {
      if (!socket?.connected && !document.hidden) queue.request();
    }, OFFLINE_RETRY_MS);

    return () => {
      queue.stop();
      socket?.off("live", onLive);
      socket?.off("connect", onConnect);
      events.forEach((name) => socket?.off(name, queue.request));
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", queue.request);
      window.clearInterval(retry);
    };
  }, [socket, key, waitMs, enabled]);
}
