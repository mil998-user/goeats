import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { App } from "@capacitor/app";
import { WEB_URL } from "./app";
import { pathFromLink } from "./rules";

// First screen of each role: going back from here leaves the app
const HOMES = ["/", "/restaurants", "/login", "/pos", "/kitchen", "/delivery", "/reports"];

const openDialog = () =>
  [...document.querySelectorAll<HTMLElement>('dialog[open], [role="dialog"], [role="alertdialog"], .global-modal-overlay')].filter((el) => el.getClientRects().length > 0 && !el.closest('[aria-hidden="true"]')).pop();

// Closes it the way Escape would, or with its own close button. A window without either waits for an answer
async function closeDialog(dialog: HTMLElement) {
  if (dialog instanceof HTMLDialogElement) {
    if (dialog.dispatchEvent(new Event("cancel", { cancelable: true })) && dialog.open) dialog.close();
  } else {
    dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
  }
  await new Promise((resolve) => setTimeout(resolve, 350));
  if (openDialog() !== dialog) return;
  const close = [...dialog.querySelectorAll("button")].find((button) => /^cerrar/i.test(button.getAttribute("aria-label") ?? "") || button.textContent?.trim() === "×");
  close?.click();
}

// The Back button of the phone and the links that open the app
export const AppBridge = () => {
  const navigate = useNavigate();
  // It changes with every page: kept apart so the phone is listened to only once
  const go = useRef(navigate);
  const { pathname } = useLocation();
  const now = useRef(pathname);
  useEffect(() => {
    now.current = pathname;
    go.current = navigate;
  }, [pathname, navigate]);

  useEffect(() => {
    const goBack = async () => {
      const dialog = openDialog();
      if (dialog) return closeDialog(dialog);
      const steps = Number(window.history.state?.idx) || 0;
      if (HOMES.includes(now.current) && !window.location.search) await App.minimizeApp();
      else if (steps > 0) go.current(-1);
      else go.current("/", { replace: true });
    };
    const open = (url?: string) => {
      const path = url && pathFromLink(url, WEB_URL);
      if (path) go.current(path);
    };
    const handles = [App.addListener("backButton", () => void goBack()), App.addListener("appUrlOpen", ({ url }) => open(url))];
    return () => handles.forEach((handle) => void handle.then((h) => h.remove()));
  }, []);

  // Opened by a link with the app closed. Once: a later start of the page must not go there again
  useEffect(() => {
    if (sessionStorage.getItem("goeats_launch_link")) return;
    sessionStorage.setItem("goeats_launch_link", "1");
    void App.getLaunchUrl().then((launch) => {
      const path = launch && pathFromLink(launch.url, WEB_URL);
      if (path) go.current(path);
    });
  }, []);
  return null;
};
