// What the customer can change in a dish (the restaurant sets it in Menú).
// Saved in the options of each portion; the server keeps them in step.
export interface DishOptions {
  removable: string[];
  allowNotes: boolean;
}

export function readDishOptions(raw: string | null | undefined): DishOptions {
  try {
    const value = raw ? JSON.parse(raw) : {};
    const removable = Array.isArray(value?.removable) ? value.removable.filter((x: unknown): x is string => typeof x === "string") : [];
    return { removable, allowNotes: value?.allowNotes !== false };
  } catch {
    return { removable: [], allowNotes: true };
  }
}

// "Cebolla, tocino y queso" -> ["Cebolla", "Tocino", "Queso"]
export function splitIngredients(text: string): string[] {
  const seen = new Set<string>();
  return text
    .split(/,|;|\s+y\s+|\s+e\s+/i)
    .map((part) =>
      part
        .replace(/\b\d+([.,]\d+)?\s?(g|gr|kg|ml|l|oz|cm)\b/gi, "")
        .replace(/\s+/g, " ")
        .trim()
    )
    .filter((part) => part.length > 0 && part.length <= 30)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .filter((part) => {
      const key = part.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 12);
}

// What reaches the kitchen: "Sin cebolla, Sin tocino, bien cocido"
export function composeKitchenNote(removed: string[] | undefined, note: string | undefined) {
  const parts = (removed || []).map((name) => `Sin ${name.toLowerCase()}`);
  if (note && note.trim()) parts.push(note.trim());
  return parts.join(", ").slice(0, 191);
}
