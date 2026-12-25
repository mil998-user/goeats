// Where each name of a piece of the map goes. They never touch each other nor cross the edge of the piece,
// so the drawings side by side always agree
import type { Shape, TileLayer } from "./vectorTile";

export interface TextStyle {
  font: string;
  size: number;
  color: string;
  upper?: boolean;
}
export interface Letter {
  char: string;
  x: number;
  y: number;
  angle: number;
}
export interface Label {
  style: TextStyle;
  letters: Letter[]; // One per line of a place, one per character of a street
  box: [number, number, number, number];
}
type Measure = (text: string, style: TextStyle) => number;

const FAMILY = "Manrope, sans-serif";
const style = (weight: number, size: number, color: string, upper = false): TextStyle => ({ font: `${weight} ${size}px ${FAMILY}`, size, color, upper });
const INK = "#141210";
const SOFT = "#6d6253";
const GREEN = "#5b6b35";

const nameOf = ({ props }: Shape) => String(props["name:es"] || props["name:latin"] || props.name || "");

// zoom is the one of the map: 17 is a street seen from close
function placeStyle(kind: string, rank: number, zoom: number): TextStyle | null {
  if (kind === "country") return zoom < 8 ? style(800, 15, INK, true) : null;
  if (kind === "state") return zoom >= 6 && zoom < 9 ? style(700, 12, SOFT, true) : null;
  if (kind === "city") return zoom < 15 ? style(800, zoom < 8 ? 13 : 17, INK) : null;
  if (kind === "town") return zoom >= 8 && zoom < 16 ? style(700, 14, INK) : null;
  if (kind === "village") return zoom >= 11 && zoom < 17 ? style(700, 13, INK) : null;
  if (kind === "suburb" || kind === "quarter") return zoom >= 12 ? style(700, 12, SOFT, true) : null;
  if (kind === "neighbourhood" || kind === "hamlet") return zoom >= 14 && rank < 100 ? style(700, 11, SOFT, true) : null;
  return null;
}

function streetStyle(kind: string, zoom: number): TextStyle | null {
  if (["motorway", "trunk", "primary"].includes(kind)) return zoom >= 12 ? style(700, 13, INK) : null;
  if (["secondary", "tertiary"].includes(kind)) return zoom >= 14 ? style(700, 12.5, INK) : null;
  return zoom >= 16 && ["minor", "service", "track", "path", "pedestrian"].includes(kind) ? style(600, 12, INK) : null;
}

// What helps to find an address. Places to eat are left out: here only the ones of GoEats are shown
const LANDMARKS: Record<string, number> = { hospital: 15, college: 15, school: 16, park: 15, stadium: 15, bus: 17, police: 16, fire_station: 17, place_of_worship: 17, town_hall: 16, library: 17, museum: 16, grocery: 17, bank: 17, fuel: 17, pharmacy: 17, cemetery: 16 };

function wrap(text: string, max: number, measure: (line: string) => number) {
  const lines: string[] = [];
  for (const word of text.split(" ")) {
    const last = lines[lines.length - 1];
    if (last !== undefined && measure(`${last} ${word}`) <= max) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

/** Letters of a name along a street, centered on `middle`. null: it does not fit, or the street turns too much */
export function alongLine(points: number[], text: string, middle: number, width: (char: string) => number): Letter[] | null {
  const steps: number[] = [0];
  for (let i = 2; i < points.length; i += 2) steps.push(steps[steps.length - 1] + Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]));
  const at = (distance: number) => {
    let i = 1;
    while (i < steps.length - 1 && steps[i] < distance) i++;
    const part = (distance - steps[i - 1]) / (steps[i] - steps[i - 1] || 1);
    const [x1, y1, x2, y2] = points.slice(i * 2 - 2, i * 2 + 2);
    return { x: x1 + (x2 - x1) * part, y: y1 + (y2 - y1) * part, angle: Math.atan2(y2 - y1, x2 - x1) };
  };
  const chars = [...text];
  const total = chars.reduce((sum, char) => sum + width(char), 0);
  const start = middle - total / 2;
  if (start < 0 || start + total > steps[steps.length - 1]) return null;
  const from = at(start);
  const to = at(start + total);
  const backwards = to.x < from.x; // Never upside down
  let walked = start;
  const letters: Letter[] = [];
  for (const char of backwards ? chars.reverse() : chars) {
    const spot = at(walked + width(char) / 2);
    const angle = backwards ? spot.angle + Math.PI : spot.angle;
    const before = letters[letters.length - 1];
    if (before && Math.abs(Math.atan2(Math.sin(angle - before.angle), Math.cos(angle - before.angle))) > 0.45) return null;
    letters.push({ char, x: spot.x, y: spot.y, angle });
    walked += width(char);
  }
  return letters;
}

const REPEAT = 420; // Pixels between two names of the same street

export function placeLabels(layers: Record<string, TileLayer>, side: number, zoom: number, measure: Measure): Label[] {
  const done: Label[] = [];
  const free = ([x1, y1, x2, y2]: Label["box"]) =>
    x1 > 2 && y1 > 2 && x2 < side - 2 && y2 < side - 2 && !done.some(({ box: b }) => x1 < b[2] && x2 > b[0] && y1 < b[3] && y2 > b[1]);

  const addPlace = (shape: Shape, extent: number, look: TextStyle) => {
    const name = look.upper ? nameOf(shape).toLocaleUpperCase("es") : nameOf(shape);
    if (!name || !shape.parts[0]) return;
    const lines = wrap(name, 120, (line) => measure(line, look));
    if (lines.length > 3) return;
    const wide = Math.max(...lines.map((line) => measure(line, look))) / 2 + 8;
    const tall = (lines.length * look.size * 1.2) / 2 + 6;
    const inside = (value: number, half: number) => Math.min(Math.max(value, half + 3), side - half - 3);
    const [px, py] = shape.parts[0].map((value) => (value / extent) * side);
    if (px < 0 || py < 0 || px > side || py > side) return; // It belongs to the next piece
    const x = inside(px, wide);
    const y = inside(py, tall);
    const box: Label["box"] = [x - wide, y - tall, x + wide, y + tall];
    if (free(box)) done.push({ style: look, box, letters: lines.map((char, i) => ({ char, x, y: y + (i - (lines.length - 1) / 2) * look.size * 1.2, angle: 0 })) });
  };

  const rankOf = (shape: Shape) => Number(shape.props.rank ?? 99);
  const order = ["country", "city", "state", "town", "village", "suburb", "quarter", "neighbourhood", "hamlet"];
  const places = layers.place;
  for (const shape of [...(places?.shapes ?? [])].sort((a, b) => order.indexOf(String(a.props.class)) - order.indexOf(String(b.props.class)) || rankOf(a) - rankOf(b))) {
    const look = placeStyle(String(shape.props.class), rankOf(shape), zoom);
    if (look) addPlace(shape, places.extent, look);
  }

  const streets = layers.transportation_name;
  const importance = ["motorway", "trunk", "primary", "secondary", "tertiary", "minor", "service"];
  const weight = (shape: Shape) => (importance.indexOf(String(shape.props.class)) + 99) % 99;
  for (const shape of [...(streets?.shapes ?? [])].sort((a, b) => weight(a) - weight(b))) {
    const look = streetStyle(String(shape.props.class), zoom);
    const name = nameOf(shape);
    if (!look || !name || shape.type !== 2) continue;
    const width = (char: string) => measure(char, look) + 0.2;
    for (const part of shape.parts) {
      const points = part.map((value) => (value / streets.extent) * side);
      let length = 0;
      for (let i = 2; i < points.length; i += 2) length += Math.hypot(points[i] - points[i - 2], points[i + 1] - points[i - 1]);
      const times = Math.max(1, Math.floor(length / REPEAT));
      for (let i = 0; i < times; i++) {
        const letters = alongLine(points, name, (length * (i + 0.5)) / times, width);
        if (!letters) continue;
        const xs = letters.map((l) => l.x);
        const ys = letters.map((l) => l.y);
        const gap = look.size * 0.75;
        const box: Label["box"] = [Math.min(...xs) - gap, Math.min(...ys) - gap, Math.max(...xs) + gap, Math.max(...ys) + gap];
        if (free(box)) done.push({ style: look, box, letters });
      }
    }
  }

  const landmarks = layers.poi;
  for (const shape of [...(landmarks?.shapes ?? [])].sort((a, b) => rankOf(a) - rankOf(b))) {
    const kind = String(shape.props.class);
    // A small clinic is only useful from close
    const from = kind === "hospital" && shape.props.subclass !== "hospital" ? 17 : LANDMARKS[kind] ?? 99;
    if (zoom >= from) addPlace(shape, landmarks.extent, style(600, 11.5, kind === "park" ? GREEN : SOFT));
  }
  return done;
}
