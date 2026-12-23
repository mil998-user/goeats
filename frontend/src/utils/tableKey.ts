// The QR of the table carries a secret key (?k=). This phone keeps it for a visit and the address loses it,
// so a page left open or a shared link can't order days later from home
const KEEP_MS = 8 * 60 * 60 * 1000;
const storageName = (tableId: string) => `goeats_table_key_${tableId}`;

export function readTableKey(tableId: string): string {
  try {
    const saved = JSON.parse(localStorage.getItem(storageName(tableId)) || "null");
    return saved && Date.now() - saved.at < KEEP_MS ? String(saved.key) : "";
  } catch {
    return "";
  }
}

// False when the phone does not let us keep it: then the address must keep the key
export function saveTableKey(tableId: string, key: string): boolean {
  try {
    localStorage.setItem(storageName(tableId), JSON.stringify({ key, at: Date.now() }));
    return true;
  } catch {
    return false;
  }
}
