export interface Point {
  lat: number;
  lng: number;
}

const NUMBER = "(-?\\d{1,3}\\.\\d+)";
// OpenStreetMap: its mark and its view. Google Maps: the place itself, the center of the view, and ?q= or ?ll=
const PATTERNS = [`mlat=${NUMBER}&mlon=${NUMBER}`, `#map=\\d+/${NUMBER}/${NUMBER}`, `!3d${NUMBER}!4d${NUMBER}`, `@${NUMBER},${NUMBER}`, `[?&](?:q|ll)=${NUMBER},\\s*${NUMBER}`].map((p) => new RegExp(p));

// Coordinates written in a full map link. A short link has none: the server opens it
export function readMapsLink(text: string): Point | null {
  for (const pattern of PATTERNS) {
    const match = text.match(pattern);
    if (match) return { lat: Number(match[1]), lng: Number(match[2]) };
  }
  return null;
}

/** Opens the point in the map app that the phone has. A computer opens OpenStreetMap */
export function mapAppLink(lat?: number | null, lng?: number | null, address?: string | null, device = navigator.userAgent): string | null {
  const hasPoint = lat != null && lng != null;
  if (!hasPoint && !address) return null;
  const place = hasPoint ? `${lat},${lng}` : encodeURIComponent(address!);
  if (/Android/i.test(device)) return hasPoint ? `geo:${place}?q=${place}` : `geo:0,0?q=${place}`;
  if (/iPhone|iPad|iPod/i.test(device)) return `maps://?daddr=${place}`;
  return hasPoint ? `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}` : `https://www.openstreetmap.org/search?query=${place}`;
}
