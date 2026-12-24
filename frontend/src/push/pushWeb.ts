import type { PushAdapter, WebPushConfig } from "./push";

const supported = () => "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;

// Firebase is downloaded only when someone turns the notices on
async function messagingOf(config: WebPushConfig["config"]) {
  const [{ getApps, initializeApp }, sdk] = await Promise.all([import("firebase/app"), import("firebase/messaging")]);
  return { sdk, messaging: sdk.getMessaging(getApps()[0] ?? initializeApp(config)) };
}

export const pushWeb: PushAdapter = {
  status() {
    if (!supported()) return "unsupported";
    return Notification.permission === "default" ? "prompt" : Notification.permission;
  },
  ask: async () => (await Notification.requestPermission()) === "granted",
  async getAddress({ config, vapidKey }) {
    await navigator.serviceWorker.register("/sw.js");
    const serviceWorkerRegistration = await navigator.serviceWorker.ready;
    const { sdk, messaging } = await messagingOf(config);
    return sdk.getToken(messaging, { vapidKey, serviceWorkerRegistration });
  },
  onOpen(handler) {
    if (!("serviceWorker" in navigator)) return () => {};
    const listen = (event: MessageEvent) => {
      if (event.data?.type === "goeats-open" && typeof event.data.url === "string") handler(event.data.url, event.data.id);
    };
    navigator.serviceWorker.addEventListener("message", listen);
    return () => navigator.serviceWorker.removeEventListener("message", listen);
  },
};
