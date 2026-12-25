// The map with the look of GoEats: free data of OpenStreetMap drawn here with our colors
import L from "leaflet";
import { placeLabels, type Label, type TextStyle } from "./labels";
import { readTile, type Shape, type TileLayer } from "./vectorTile";

// OpenFreeMap: no key, no limit, also for companies. With an own server, only this address changes
const SOURCE: string = import.meta.env.VITE_MAP_TILES || "https://tiles.openfreemap.org/planet";
const DATA_MAX_ZOOM = 14; // Closer than this the same data is drawn bigger
const SIDE = 512;
const KEPT = 48;

const LAND = "#fdfaf3";
const WATER = "#c9e2e6";
const LAYERS = new Set(["water", "landcover", "landuse", "park", "waterway", "building", "transportation", "transportation_name", "place", "poi", "boundary", "aeroway"]);

interface Area {
  key: string;
  color: string;
  from: number;
  has: (layer: string, props: Shape["props"]) => boolean;
}
const isClass = (props: Shape["props"], ...names: string[]) => names.includes(String(props.class));
const AREAS: Area[] = [
  { key: "town", color: "#faf4e6", from: 0, has: (l, p) => l === "landuse" && isClass(p, "residential", "suburb", "neighbourhood") },
  { key: "green", color: "#e6ecd0", from: 0, has: (l, p) => l === "park" || (l === "landcover" && isClass(p, "wood", "grass")) || (l === "landuse" && isClass(p, "cemetery", "pitch", "playground")) },
  { key: "service", color: "#f8ebd0", from: 12, has: (l, p) => l === "landuse" && isClass(p, "hospital", "school", "university", "college", "stadium") },
  { key: "sand", color: "#f7ecc9", from: 0, has: (l, p) => l === "landcover" && isClass(p, "sand") },
  { key: "runway", color: "#efe6d2", from: 10, has: (l) => l === "aeroway" },
  { key: "water", color: WATER, from: 0, has: (l) => l === "water" },
  { key: "building", color: "#f2e8d3", from: 15, has: (l) => l === "building" },
];

// Width in pixels at zoom 10, 14 and 18
interface Road {
  kinds: string[];
  from: number;
  color: string;
  edge: string;
  width: [number, number, number];
}
const YELLOW_EDGE = "#e2ad12";
const EDGE = "#e3d6ba";
const ROADS: Road[] = [
  { kinds: ["path", "track", "pedestrian"], from: 16, color: "#ffffff", edge: EDGE, width: [0, 0.6, 5] },
  { kinds: ["service"], from: 15, color: "#ffffff", edge: EDGE, width: [0, 1, 9] },
  { kinds: ["minor", "busway", "raceway"], from: 13, color: "#ffffff", edge: EDGE, width: [0, 2.4, 17] },
  { kinds: ["tertiary"], from: 11, color: "#ffffff", edge: "#d9c9a6", width: [0.8, 4, 21] },
  { kinds: ["secondary"], from: 9, color: "#fff0b8", edge: "#e6cd7c", width: [1.2, 5, 24] },
  { kinds: ["primary"], from: 7, color: "#ffdf6e", edge: YELLOW_EDGE, width: [1.8, 6, 27] },
  { kinds: ["motorway", "trunk"], from: 5, color: "#ffca26", edge: YELLOW_EDGE, width: [2.4, 7, 30] },
];

function widthAt([far, middle, near]: Road["width"], zoom: number) {
  if (zoom <= 10) return Math.max(0.5, far * 1.25 ** (zoom - 10));
  if (zoom <= 14) return far + (middle - far) * ((zoom - 10) / 4);
  return middle * ((near / middle) ** ((zoom - 14) / 4));
}

interface Piece {
  layers: Record<string, TileLayer>;
  paths: Map<string, Path2D>;
  labels: Map<number, Label[]>;
}

function addTo(path: Path2D, { type, parts }: Shape) {
  for (const part of parts) {
    path.moveTo(part[0], part[1]);
    for (let i = 2; i < part.length; i += 2) path.lineTo(part[i], part[i + 1]);
    if (type === 3) path.closePath();
  }
}

// Everything that is painted alike goes in one path: a street map has thousands of shapes
function build(layers: Record<string, TileLayer>): Piece {
  const paths = new Map<string, Path2D>();
  const pathOf = (key: string) => {
    let path = paths.get(key);
    if (!path) paths.set(key, (path = new Path2D()));
    return path;
  };
  for (const [name, layer] of Object.entries(layers)) {
    for (const shape of layer.shapes) {
      if (name === "transportation") {
        if (shape.type !== 2) continue;
        const road = ROADS.findIndex((r) => r.kinds.includes(String(shape.props.class)));
        if (road >= 0) addTo(pathOf(shape.props.brunnel === "tunnel" ? `tunnel${road}` : `road${road}`), shape);
        else if (shape.props.class === "rail") addTo(pathOf("rail"), shape);
      } else if (name === "waterway") {
        if (shape.type === 2 && shape.props.brunnel !== "tunnel") addTo(pathOf(shape.props.class === "river" ? "river" : "stream"), shape);
      } else if (name === "boundary") {
        const level = Number(shape.props.admin_level);
        if (shape.type === 2 && !shape.props.maritime && level <= 4) addTo(pathOf(level <= 2 ? "border" : "province"), shape);
      } else if (shape.type === 3) {
        const area = AREAS.find((a) => a.has(name, shape.props));
        if (area) addTo(pathOf(area.key), shape);
      }
    }
  }
  return { paths, labels: new Map(), layers: { place: layers.place, poi: layers.poi, transportation_name: layers.transportation_name } };
}

const pieces = new Map<string, Promise<Piece | null>>();
let address: Promise<string> | null = null;

const getAddress = () =>
  (address ??= fetch(SOURCE)
    .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
    .then((info: { tiles: string[] }) => info.tiles[0])
    .catch((error) => {
      address = null; // Without signal now: the next piece asks again
      throw error;
    }));

function getPiece(z: number, x: number, y: number) {
  const key = `${z}/${x}/${y}`;
  const known = pieces.get(key);
  if (known) {
    pieces.delete(key); // The last used stays the longest
    pieces.set(key, known);
    return known;
  }
  const load = getAddress()
    .then((url) => fetch(url.replace("{z}", String(z)).replace("{x}", String(x)).replace("{y}", String(y))))
    .then(async (res) => {
      if (res.status === 404 || res.status === 204) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return build(readTile(new Uint8Array(await res.arrayBuffer()), LAYERS));
    });
  load.catch(() => pieces.delete(key));
  pieces.set(key, load);
  if (pieces.size > KEPT) pieces.delete(pieces.keys().next().value!);
  return load;
}

const ruler = document.createElement("canvas").getContext("2d")!;
const widths = new Map<string, number>();
const measure = (text: string, { font }: TextStyle) => {
  const key = `${font}|${text}`;
  let width = widths.get(key);
  if (width === undefined) {
    if (widths.size > 5000) widths.clear();
    ruler.font = font;
    widths.set(key, (width = ruler.measureText(text).width));
  }
  return width;
};
// The names are measured with the letter of the brand, so it has to be there first
const fontReady = document.fonts?.load("700 13px Manrope").catch(() => undefined) ?? Promise.resolve();

function draw(ctx: CanvasRenderingContext2D, piece: Piece, zoom: number, side: number, left: number, top: number) {
  const unit = side / 4096;
  ctx.save();
  ctx.translate(-left, -top);
  ctx.scale(unit, unit);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  const line = (key: string, color: string, width: number, dash: number[] = []) => {
    const path = piece.paths.get(key);
    if (!path) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = width / unit;
    ctx.setLineDash(dash.map((d) => d / unit));
    ctx.stroke(path);
  };
  const area = ({ key, color, from }: Area) => {
    const path = piece.paths.get(key);
    if (!path || zoom < from) return;
    ctx.fillStyle = color;
    ctx.fill(path);
  };
  AREAS.forEach(area);
  if (zoom >= 16) line("building", "#e6d8ba", 0.8);
  line("river", WATER, zoom < 12 ? 1.2 : 2 * 1.3 ** (zoom - 12));
  if (zoom >= 13) line("stream", WATER, 1.3 * 1.25 ** (zoom - 13));
  if (zoom >= 7) line("province", "#d5c6a4", 1, [4, 4]);
  line("border", "#a99a7c", 1.4, [7, 4]);

  const shown = ROADS.map((road, i) => ({ ...road, i, wide: widthAt(road.width, zoom) })).filter((road) => zoom >= road.from);
  shown.forEach(({ i, wide }) => line(`tunnel${i}`, "#efe6d2", wide));
  // All the edges first: that way the crossings stay open
  if (zoom >= 11) shown.forEach(({ i, edge, wide }) => line(`road${i}`, edge, wide + (zoom >= 15 ? 2 : 1.4)));
  shown.forEach(({ i, color, wide }) => line(`road${i}`, zoom < 11 && color === "#ffffff" ? EDGE : color, wide));
  if (zoom >= 13) line("rail", "#b9ab8d", 1.2, [6, 4]);
  ctx.restore();

  let labels = piece.labels.get(zoom);
  if (!labels) piece.labels.set(zoom, (labels = placeLabels(piece.layers, side, zoom, measure)));
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.setLineDash([]);
  for (const { style, letters, box } of labels) {
    if (box[2] < left || box[0] > left + SIDE || box[3] < top || box[1] > top + SIDE) continue;
    ctx.font = style.font;
    // The white edge of all the letters goes first, or it would cover the letter before
    for (const paint of ["edge", "ink"] as const) {
      for (const { char, x, y, angle } of letters) {
        ctx.save();
        ctx.translate(x - left, y - top);
        ctx.rotate(angle);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.92)";
        ctx.lineWidth = 3.5;
        ctx.fillStyle = style.color;
        if (paint === "edge") ctx.strokeText(char, 0, 0);
        else ctx.fillText(char, 0, 0);
        ctx.restore();
      }
    }
  }
}

const BrandGrid = L.GridLayer.extend({
  createTile(coords: L.Coords, done: L.DoneCallback) {
    const canvas = document.createElement("canvas");
    const sharp = Math.min(2, Math.ceil(window.devicePixelRatio || 1));
    canvas.width = canvas.height = SIDE * sharp;
    const zoom = coords.z;
    const closer = Math.max(0, zoom - 1 - DATA_MAX_ZOOM);
    const part = 2 ** closer;
    const x = Math.floor(coords.x / part);
    const y = Math.floor(coords.y / part);
    Promise.all([getPiece(zoom - 1 - closer, x, y), fontReady]).then(
      ([piece]) => {
        const ctx = canvas.getContext("2d");
        if (ctx && piece) {
          ctx.scale(sharp, sharp);
          draw(ctx, piece, zoom, SIDE * part, (coords.x - x * part) * SIDE, (coords.y - y * part) * SIDE);
        }
        done(undefined, canvas);
      },
      (error: Error) => done(error, canvas)
    );
    return canvas;
  },
}) as unknown as new (options: L.GridLayerOptions) => L.GridLayer;

const CREDIT = '<a href="https://openfreemap.org">OpenFreeMap</a> <a href="https://www.openmaptiles.org/">© OpenMapTiles</a> <a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>';

/** The map of GoEats. If its server does not answer, the common drawing of OpenStreetMap takes its place */
export function addBrandLayer(map: L.Map) {
  map.getContainer().style.background = LAND;
  const brand = new BrandGrid({ tileSize: SIDE, minZoom: 1, maxZoom: 19, attribution: CREDIT, keepBuffer: 1 });
  let failed = 0;
  let worked = false;
  brand.on("tileload", () => {
    worked = true;
  });
  brand.on("tileerror", () => {
    if (worked || !map.hasLayer(brand) || ++failed !== 2) return; // Or the screen was closed
    brand.remove();
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, className: "gm-plain", attribution: '<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>' }).addTo(map);
  });
  brand.addTo(map);
}
