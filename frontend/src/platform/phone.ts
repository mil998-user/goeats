// The only door to what the phone does. Each one has its web version, so the screens don't ask where they run
import { IS_APP, WEB_URL } from "./app";

export type PhotoSource = "camera" | "gallery";

// null: the person closed the camera or the gallery without choosing
export async function takePicture(source: PhotoSource): Promise<string | null> {
  const { Camera } = await import("@capacitor/camera");
  const size = { quality: 75, targetWidth: 1600, targetHeight: 1600, correctOrientation: true };
  let path: string | undefined;
  try {
    path = source === "camera" ? (await Camera.takePhoto(size)).webPath : (await Camera.chooseFromGallery({ ...size, limit: 1 })).results[0]?.webPath;
  } catch (error) {
    if (/cancel/i.test(error instanceof Error ? error.message : "")) return null;
    throw new Error(source === "camera" ? "No se pudo usar la cámara. Revisa el permiso en los ajustes del teléfono." : "No se pudo abrir la foto. Prueba con otra.", { cause: error });
  }
  return path ? readImage(await (await fetch(path)).blob()) : null;
}

export const readImage = (file: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("No se pudo leer la foto. Prueba con otra."));
    reader.readAsDataURL(file);
  });

export async function readPosition(enableHighAccuracy: boolean): Promise<{ coords: { latitude: number; longitude: number; accuracy: number } }> {
  if (IS_APP) return (await import("@capacitor/geolocation")).Geolocation.getCurrentPosition({ enableHighAccuracy, timeout: 8000 });
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("No geolocation"));
    navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy, timeout: 8000 });
  });
}

// A page of someone else (PayPhone) in the system's own window, above the app
export const openPage = async (url: string) => (await import("@capacitor/browser")).Browser.open({ url });
export const closePage = async () => {
  if (IS_APP) await (await import("@capacitor/browser")).Browser.close().catch(() => {});
};

// true: the link was copied because this device can't share
export async function shareLink(title: string, path: string): Promise<boolean> {
  const url = (IS_APP ? WEB_URL : window.location.origin) + path;
  try {
    if (IS_APP) await (await import("@capacitor/share")).Share.share({ title, url });
    else if (navigator.share) await navigator.share({ title, url });
    else {
      await navigator.clipboard.writeText(url);
      return true;
    }
  } catch {
    // Closed without sharing
  }
  return false;
}

// window.print() does nothing inside an app. false: the person closed the window without printing
export const printPage = async (name: string) => (await (await import("./socios")).Phone.printPage({ name })).printed;

export async function saveFile(name: string, file: Blob) {
  const data = (await readImage(file)).split(",")[1];
  await (await import("./socios")).Phone.saveFile({ name, type: file.type || "application/octet-stream", data });
}

export async function buzz() {
  if (!IS_APP) return;
  const { Haptics, NotificationType } = await import("@capacitor/haptics");
  await Haptics.notification({ type: NotificationType.Success }).catch(() => {});
}
