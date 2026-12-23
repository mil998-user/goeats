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
