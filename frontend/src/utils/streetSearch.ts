// Streets of Ecuador from OpenStreetMap: Photon while typing, Nominatim when it finds little

export interface Street {
  id: string;
  lat: number;
  lng: number;
  label: string;
  isStreet?: boolean;
}
interface Point {
  lat: number;
  lng: number;
}
interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: Record<string, string | undefined>;
}

const MAX_RESULTS = 6;

const expand = (text: string) =>
  text
    .replace(/\bC(?:lle)?\.\s*/gi, "Calle ")
    .replace(/\bAvd?a?\.\s*/gi, "Avenida ")
    .replace(/\bSta\.\s*/gi, "Santa ")
    .replace(/\bSto\.\s*/gi, "Santo ")
    .replace(/\bPje\.\s*/gi, "Pasaje ")
    .replace(/\bCdla\.\s*/gi, "Ciudadela ")
    .replace(/\bUrb\.\s*/gi, "Urbanización ")
    .replace(/\bBo?\.\s*/gi, "Barrio ")
    .replace(/[#°º]/g, " ")
    .trim();

const join = (parts: (string | undefined)[]) => [...new Set(parts.filter(Boolean))].join(", ");

const getJson = async (url: string) => {
  const res = await fetch(url, { headers: { "Accept-Language": "es" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
};

const photon = async (text: string, near: Point): Promise<Street[]> => {
  const data: { features?: PhotonFeature[] } = await getJson(`https://photon.komoot.io/api/?q=${encodeURIComponent(text)}&lat=${near.lat}&lon=${near.lng}&limit=20&zoom=14&location_bias_scale=0.1`);
  return (data.features ?? [])
    .filter((item) => item.properties.countrycode === "EC")
    .map(({ geometry, properties: p }) => ({
      id: `p${p.osm_type}${p.osm_id}`,
      lat: geometry.coordinates[1],
      lng: geometry.coordinates[0],
      isStreet: p.osm_key === "highway",
      label: join([p.name, p.street, p.district, p.city ?? p.county]),
    }));
};

const nominatim = async (text: string, near: Point): Promise<Street[]> => {
  const box = [near.lng - 0.1, near.lat + 0.1, near.lng + 0.1, near.lat - 0.1].join(",");
  const data: { place_id: number; lat: string; lon: string; display_name: string }[] = await getJson(
    `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(text)}&viewbox=${box}&countrycodes=ec&limit=${MAX_RESULTS}`
  );
  return data.map((item) => ({ id: `n${item.place_id}`, lat: Number(item.lat), lng: Number(item.lon), label: item.display_name.split(", ").slice(0, 3).join(", ") }));
};

/** Nearest first. Fails only when no service answers. */
export async function searchStreets(query: string, near: Point): Promise<Street[]> {
  const text = expand(query);
  const found: Street[] = [];
  let answered = false;
  const ask = async (search: Promise<Street[]>) => {
    try {
      found.push(...(await search));
      answered = true;
    } catch (err) {
      console.warn("Street search failed:", err);
    }
  };

  await ask(photon(text, near));
  if (found.length < 3) await ask(nominatim(text, near));
  // Corners are not on the map: with "24 de Mayo y Mercadillo" look for the first street too
  const [firstStreet, crossing] = text.split(/\s+(?:y|con|-)\s+/i);
  if (crossing && firstStreet.length > 2) await ask(photon(firstStreet, near));
  if (!answered) throw new Error("No street service answered");

  const distance = (item: Street) => Math.hypot(item.lat - near.lat, item.lng - near.lng);
  const seen = new Set<string>();
  return found
    .sort((a, b) => (crossing ? Number(!!b.isStreet) - Number(!!a.isStreet) : 0) || distance(a) - distance(b))
    .filter((item) => {
      // A long street comes in several pieces with the same name
      if (!item.label || seen.has(item.label)) return false;
      seen.add(item.label);
      return true;
    })
    .slice(0, MAX_RESULTS);
}

/** Street of a point, or "" when it is not known: the person writes it */
export async function streetName(lat: number, lng: number): Promise<string> {
  try {
    const { address = {}, display_name = "" } = await getJson(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`);
    const road = address.road ?? address.pedestrian;
    if (!road) return display_name.split(", ").slice(0, 3).join(", ");
    return join([[road, address.house_number].filter(Boolean).join(" "), address.neighbourhood ?? address.suburb, address.city ?? address.town ?? address.village]);
  } catch (err) {
    console.warn("Street name not available:", err);
    return "";
  }
}
