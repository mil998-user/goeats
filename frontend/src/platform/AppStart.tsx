import React, { useCallback, useEffect, useState } from "react";
import { DownloadCloud, WifiOff } from "lucide-react";
import { BrandLogo } from "../components/BrandLogo";
import { getBaseApiUrl } from "../utils/api";
import { APP, APP_VERSION, STORE_LINK } from "./app";
import { isOlder } from "./rules";
import { startSession } from "./session";
import "../styles/auth.css";

type Stage = "starting" | "ready" | "offline" | "update";

async function mustUpdate() {
  try {
    const res = await fetch(`${getBaseApiUrl()}/app/version`, { signal: AbortSignal.timeout(8000) });
    const { minimum } = await res.json();
    return typeof minimum === "string" && isOlder(APP_VERSION, minimum);
  } catch {
    return false; // Not knowing is no reason to close the door
  }
}

// Before the first screen: is this version still good, and is someone signed in
export const AppStart: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [stage, setStage] = useState<Stage>("starting");
  const [trying, setTrying] = useState(false);

  const start = useCallback(async () => {
    setTrying(true);
    const [old, session] = await Promise.all([mustUpdate(), startSession()]);
    if (session === "out") localStorage.removeItem("goeats_user");
    setStage(old ? "update" : session === "offline" ? "offline" : "ready");
    setTrying(false);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the first check of the app
    void start();
  }, [start]);

  // The white splash stays until there is something to show
  useEffect(() => {
    if (stage !== "starting") void import("@capacitor/splash-screen").then(({ SplashScreen }) => SplashScreen.hide()).catch(() => {});
  }, [stage]);

  useEffect(() => {
    if (stage !== "offline") return;
    let stop = () => {};
    let closed = false;
    void import("@capacitor/network").then(async ({ Network }) => {
      const handle = await Network.addListener("networkStatusChange", ({ connected }) => {
        if (connected) void start();
      });
      if (closed) void handle.remove();
      else stop = () => void handle.remove();
    });
    return () => {
      closed = true;
      stop();
    };
  }, [stage, start]);

  if (stage === "ready") return <>{children}</>;
  if (stage === "starting") return null;
  const update = stage === "update";
  const store = STORE_LINK[APP];
  return (
    <main className="app-gate">
      <BrandLogo size={30} />
      <div className="au-done" role="status">
        <span className="au-done-icon is-off">{update ? <DownloadCloud size={28} aria-hidden="true" /> : <WifiOff size={28} aria-hidden="true" />}</span>
        <h1>{update ? "Hay una versión nueva" : "Sin conexión"}</h1>
        <p>{update ? "Esta versión ya no funciona con GoEats. Actualízala para seguir." : "No pudimos llegar a GoEats. Revisa tu internet: entramos solos cuando vuelva."}</p>
        {update ? (
          store && <a className="au-btn au-btn-primary" href={store} target="_blank" rel="noreferrer">Actualizar</a>
        ) : (
          <button type="button" className="au-btn au-btn-primary" disabled={trying} onClick={() => void start()}>{trying ? "Conectando..." : "Intentar de nuevo"}</button>
        )}
      </div>
    </main>
  );
};
