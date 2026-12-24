import type { AppId } from "./rules";

// Said when building an app (scripts/build-app.mjs). In the web it is empty, and what is behind IS_APP is left out
declare const __IS_APP__: boolean; // vite.config.ts
export const IS_APP = __IS_APP__;
export const APP: AppId = import.meta.env.VITE_APP === "socios" ? "socios" : "goeats";
export const APP_VERSION: string = import.meta.env.VITE_APP_VERSION ?? "1.0.0";
export const APP_NAME: Record<AppId, string> = { goeats: "GoEats", socios: "GoEats Socios" };
// Address of the published web: the app itself has none that others can open
export const WEB_URL: string = (import.meta.env.VITE_WEB_URL ?? "").replace(/\/$/, "");
export const STORE_LINK: Record<AppId, string> = {
  goeats: import.meta.env.VITE_STORE_GOEATS ?? "",
  socios: import.meta.env.VITE_STORE_SOCIOS ?? "",
};
