export interface Point {
  lat: number;
  lng: number;
}

const NUMBER = "(-?\\d{1,3}\\.\\d+)";
// The place itself, the center of the view, and ?q= or ?ll=
const PATTERNS = [`!3d${NUMBER}!4d${NUMBER}`, `@${NUMBER},${NUMBER}`, `[?&](?:q|ll)=${NUMBER},\\s*${NUMBER}`].map((p) => new RegExp(p));

// Coordinates written in a full Google Maps link. A short link has none: the server opens it
export function readMapsLink(text: string): Point | null {
  for (const pattern of PATTERNS) {
    const match = text.match(pattern);
    if (match) return { lat: Number(match[1]), lng: Number(match[2]) };
  }
  return null;
}
