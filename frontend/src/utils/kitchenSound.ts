// Sound of the kitchen notices on this device. The bell of the top bar turns it on and off
const KEY = "goeats_kitchen_sound";

export function isKitchenSoundOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function setKitchenSound(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    /* private mode: only for this visit */
  }
}
