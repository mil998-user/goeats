import { useState, useSyncExternalStore } from "react";
import { useAuth } from "../context/AuthContext";
import { errorText } from "../utils/useLoad";
import { getPushState, testPush, turnOffPush, turnOnPush, watchPush } from "./push";

export function usePush() {
  const { user } = useAuth();
  const state = useSyncExternalStore(watchPush, getPushState);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const run = async (action: () => Promise<unknown>, done: string, failed: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      if (done) setMessage({ ok: true, text: done });
    } catch (err) {
      setMessage({ ok: false, text: errorText(err, failed) });
    } finally {
      setBusy(false);
    }
  };
  return {
    state,
    busy,
    message,
    turnOn: () =>
      run(async () => {
        // What Firebase answers is in English and means nothing to the person
        await turnOnPush(Number(user?.id)).catch(() => {
          throw new Error("No se pudieron activar los avisos. Revisa tu internet y vuelve a intentar.");
        });
      }, "", ""),
    turnOff: () => run(turnOffPush, "Este aparato ya no recibe avisos.", "No se pudo desactivar."),
    test: () => run(testPush, "Enviado. Debe aparecer en unos segundos.", "No se pudo enviar la prueba."),
  };
}
