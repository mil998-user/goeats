import { APP } from "../platform/app";
import type { PushAdapter } from "./push";

type State = ReturnType<PushAdapter["status"]>;
let permission: State = "prompt";
const plugin = () => import("@capacitor-firebase/messaging");
const read = (receive: string): State => (receive === "granted" || receive === "denied" ? receive : "prompt");

// The server chooses the channel of each notice (backend/src/modules/push/pushRules.ts)
async function makeChannels() {
  const { FirebaseMessaging, Importance } = await plugin();
  // Android keeps the sound a channel was born with: another sound needs another id
  const forStaff = [
    { id: "nuevos", name: "Pedidos nuevos", description: "Suena hasta 24 segundos, o hasta que alguien responda", importance: Importance.High, vibration: true, sound: "pedido_nuevo.ogg" },
    { id: "silencio", name: "Pedidos ya respondidos", description: "No suena: apaga el aviso anterior", importance: Importance.Low },
  ];
  await Promise.all([
    ...(APP === "socios" ? forStaff.map((channel) => FirebaseMessaging.createChannel(channel)) : []),
    FirebaseMessaging.createChannel({ id: "pedidos", name: "Pedidos", description: "Lo que hay que atender ya", importance: Importance.High, vibration: true }),
    FirebaseMessaging.createChannel({ id: "avisos", name: "Avisos", description: "Cómo va tu pedido, reservas y pagos", importance: Importance.High }),
    FirebaseMessaging.createChannel({ id: "recordatorios", name: "Recordatorios", description: "Calificar y otros recordatorios", importance: Importance.Default }),
  ]);
}

export const pushNative: PushAdapter = {
  status: () => permission,
  async prepare() {
    const { FirebaseMessaging } = await plugin();
    permission = (await FirebaseMessaging.isSupported()).isSupported ? read((await FirebaseMessaging.checkPermissions()).receive) : "unsupported";
  },
  async ask() {
    permission = read((await (await plugin()).FirebaseMessaging.requestPermissions()).receive);
    return permission === "granted";
  },
  async getAddress() {
    const { Capacitor } = await import("@capacitor/core");
    if (Capacitor.getPlatform() === "android") await makeChannels();
    return (await (await plugin()).FirebaseMessaging.getToken()).token;
  },
  onOpen(handler) {
    const listening = plugin().then(({ FirebaseMessaging }) =>
      FirebaseMessaging.addListener("notificationActionPerformed", ({ notification }) => {
        const data = notification.data as { url?: unknown; id?: unknown } | undefined;
        if (typeof data?.url === "string") handler(data.url, data.id ? String(data.id) : undefined);
      })
    );
    return () => void listening.then((handle) => handle.remove());
  },
};
