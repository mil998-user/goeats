// Keep equal to MAX_ADDRESSES in the server (addresses.controller.ts)
export const MAX_SAVED_ADDRESSES = 5;
export const PLACE_KINDS = ["Casa", "Trabajo", "Otra"];

export interface SavedAddress {
  id: number;
  label: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  floorApartment: string | null;
  secondaryStreet: string | null;
  references: string | null;
  isDefault: boolean;
}

// Everything that helps the driver find the door, in one line
export const getAddressReference = (a: SavedAddress) =>
  [a.floorApartment, a.secondaryStreet, a.references].filter(Boolean).join(", ");

// What the customer writes about a place
export interface PlaceDraft {
  lat: number | null;
  lng: number | null;
  address: string;
  reference: string;
  kind: string;
  otherName: string;
}
export const EMPTY_PLACE: PlaceDraft = { lat: null, lng: null, address: "", reference: "", kind: "Casa", otherName: "" };

export const placeLabel = (draft: PlaceDraft) => (draft.kind === "Otra" ? draft.otherName.trim() : draft.kind);

export function getPlaceError(draft: PlaceDraft, named = true) {
  if (draft.lat === null || draft.lng === null) return "Toca el mapa o busca tu calle para marcar dónde te entregamos.";
  if (draft.address.trim().length < 3) return "Escribe la dirección.";
  if (named && !placeLabel(draft)) return "Ponle un nombre a esta ubicación, por ejemplo: Casa de mi mamá.";
  return null;
}

// What the server keeps. The floor and the crossing street of older places are read as one single reference
export const placePayload = (draft: PlaceDraft) => ({
  label: placeLabel(draft),
  address: draft.address.trim(),
  latitude: draft.lat,
  longitude: draft.lng,
  floorApartment: null,
  secondaryStreet: null,
  references: draft.reference.trim(),
});

export const draftFrom = (a: SavedAddress): PlaceDraft => ({
  lat: a.latitude,
  lng: a.longitude,
  address: a.address,
  reference: getAddressReference(a),
  kind: PLACE_KINDS.includes(a.label) ? a.label : "Otra",
  otherName: PLACE_KINDS.includes(a.label) ? "" : a.label,
});

export const freeKind = (saved: SavedAddress[]) => PLACE_KINDS.find((kind) => !saved.some((a) => a.label === kind)) || "Otra";
