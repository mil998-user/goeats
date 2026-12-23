import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { LocateFixed, Search } from "lucide-react";
import { escapeHtml } from "../utils/html";


interface RestaurantLocationPickerProps {
  initialLat?: number;
  initialLng?: number;
  restaurantName?: string;
  onLocationSelect: (lat: number, lng: number) => void;
  height?: string;
}

// Default center: Loja, Ecuador (Centro Histórico)
const DEFAULT_LAT = -3.99313;
const DEFAULT_LNG = -79.20422;

// Clean and expand abbreviations common in Ecuador / Loja
const cleanStreetText = (raw: string): string => {
  return raw
    .replace(/\bC\.\s*|\bClle\.\s*/gi, "Calle ")
    .replace(/\bAv\.\s*|\bAvda\.\s*/gi, "Avenida ")
    .replace(/\bSta\.\s*/gi, "Santa ")
    .replace(/\bSto\.\s*/gi, "Santo ")
    .replace(/\bPje\.\s*/gi, "Pasaje ")
    .replace(/\bCdla\.\s*/gi, "Ciudadela ")
    .replace(/\bUrb\.\s*/gi, "Urbanización ")
    .replace(/\bB\.\s*|\bBo\.\s*/gi, "Barrio ")
    .replace(/[#°º]/g, " ")
    .trim();
};

export const RestaurantLocationPicker: React.FC<RestaurantLocationPickerProps> = ({
  initialLat,
  initialLng,
  restaurantName = "Mi Restaurante",
  onLocationSelect,
  height = "300px",
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  const [currentCoords, setCurrentCoords] = useState<{ lat: number; lng: number }>({
    lat: initialLat || DEFAULT_LAT,
    lng: initialLng || DEFAULT_LNG,
  });
  const [locating, setLocating] = useState(false);
  const [addressLoading, setAddressLoading] = useState(false);
  const [detectedAddress, setDetectedAddress] = useState<string>("");
  const [gpsError, setGpsError] = useState(false);
  // The map listeners are created once: they call the latest version of the function
  const onSelectRef = useRef(onLocationSelect);
  useEffect(() => {
    onSelectRef.current = onLocationSelect;
  });

  // Address Geocoding Search States
  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [showResults, setShowResults] = useState(false);
  const searchTimeoutRef = useRef<any>(null);

  // Reverse Geocoding with OpenStreetMap Nominatim
  const reverseGeocode = async (lat: number, lng: number) => {
    setAddressLoading(true);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`,
        {
          headers: { "Accept-Language": "es" },
        }
      );
      if (res.ok) {
        const data = await res.json();
        const fullAddress =
          data.display_name?.split(",").slice(0, 3).join(",") ||
          `Loja (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
        setDetectedAddress(fullAddress);
        return fullAddress;
      }
    } catch (e) {
      console.warn("Geocoding failed, using coordinates fallback:", e);
    } finally {
      setAddressLoading(false);
    }
    const fallback = `Coordenadas: (${lat.toFixed(6)}, ${lng.toFixed(6)})`;
    setDetectedAddress(fallback);
    return fallback;
  };

  // Search Address by text query with Loja / Ecuador Proximity Bias
  const executeAddressSearch = async (text: string) => {
    if (!text || text.trim().length < 2) {
      setSearchResults([]);
      setShowResults(false);
      return;
    }

    setSearching(true);
    const cleaned = cleanStreetText(text);
    const curLat = currentCoords.lat || DEFAULT_LAT;
    const curLng = currentCoords.lng || DEFAULT_LNG;

    const resultsList: any[] = [];
    const seenCoordinates = new Set<string>();

    const addResults = (items: any[]) => {
      for (const item of items) {
        const latVal = parseFloat(item.lat);
        const lonVal = parseFloat(item.lon);
        if (isNaN(latVal) || isNaN(lonVal)) continue;

        const key = `${latVal.toFixed(3)},${lonVal.toFixed(3)}`;
        if (!seenCoordinates.has(key)) {
          seenCoordinates.add(key);
          resultsList.push({
            place_id: item.place_id || Math.random(),
            lat: latVal,
            lon: lonVal,
            display_name: item.display_name,
          });
        }
      }
    };

    try {
      // 1. Primary: Photon Geocoder (Fast, proximity biased to Loja, handles abbreviations & typos)
      try {
        const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(
          cleaned
        )}&lat=${curLat}&lon=${curLng}&lang=es&limit=6`;
        const resPhoton = await fetch(photonUrl);
        if (resPhoton.ok) {
          const data = await resPhoton.json();
          if (data.features && data.features.length > 0) {
            const photonItems = data.features.map((f: any) => {
              const p = f.properties;
              const parts = [
                p.name,
                p.street,
                p.district,
                p.city || p.county,
                p.state || "Loja",
              ].filter(Boolean);
              const label = Array.from(new Set(parts)).join(", ");
              return {
                place_id: f.properties.osm_id || Math.random(),
                lat: f.geometry.coordinates[1],
                lon: f.geometry.coordinates[0],
                display_name: label,
              };
            });
            addResults(photonItems);
          }
        }
      } catch (e) {
        console.warn("Photon search error:", e);
      }

      // 2. Nominatim with Loja Priority Viewbox
      try {
        const viewbox = `-79.28,-4.06,-79.14,-3.92`;
        const q =
          cleaned.toLowerCase().includes("loja") || cleaned.toLowerCase().includes("ecuador")
            ? cleaned
            : `${cleaned}, Loja, Ecuador`;

        const nomUrl = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
          q
        )}&viewbox=${viewbox}&countrycodes=ec&limit=6`;
        const resNom = await fetch(nomUrl, { headers: { "Accept-Language": "es" } });
        if (resNom.ok) {
          const nomData = await resNom.json();
          addResults(nomData || []);
        }
      } catch (e) {
        console.warn("Nominatim search error:", e);
      }

      // 3. Fallback for intersections with " y " / " con " (e.g. "Marianita de Jesus y Rocafuerte")
      if (
        resultsList.length < 2 &&
        (cleaned.includes(" y ") || cleaned.includes(" con ") || cleaned.includes(" - "))
      ) {
        const parts = cleaned.split(/\s+(?:y|con|-)\s+/i);
        if (parts[0] && parts[0].trim().length >= 3) {
          const street1 = parts[0].trim();
          try {
            const nomUrl1 = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
              `${street1}, Loja, Ecuador`
            )}&countrycodes=ec&limit=4`;
            const res1 = await fetch(nomUrl1, { headers: { "Accept-Language": "es" } });
            if (res1.ok) {
              const nomData1 = await res1.json();
              addResults(nomData1 || []);
            }
          } catch (e) {}

          try {
            const pUrl1 = `https://photon.komoot.io/api/?q=${encodeURIComponent(
              street1
            )}&lat=${curLat}&lon=${curLng}&lang=es&limit=4`;
            const resP1 = await fetch(pUrl1);
            if (resP1.ok) {
              const dataP1 = await resP1.json();
              if (dataP1.features) {
                const pItems1 = dataP1.features.map((f: any) => {
                  const p = f.properties;
                  const streetParts = [p.name, p.street, p.district, p.city, p.state || "Loja"].filter(Boolean);
                  return {
                    place_id: f.properties.osm_id || Math.random(),
                    lat: f.geometry.coordinates[1],
                    lon: f.geometry.coordinates[0],
                    display_name: Array.from(new Set(streetParts)).join(", "),
                  };
                });
                addResults(pItems1);
              }
            }
          } catch (e) {}
        }
      }

      setSearchResults(resultsList.slice(0, 8));
      setShowResults(true);
    } catch (err) {
      console.warn("General address search error:", err);
    } finally {
      setSearching(false);
    }
  };

  const handleSearchInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setSearchQuery(val);

    if (searchTimeoutRef.current) {
      clearTimeout(searchTimeoutRef.current);
    }

    if (val.trim().length >= 2) {
      searchTimeoutRef.current = setTimeout(() => {
        executeAddressSearch(val);
      }, 300);
    } else {
      setSearchResults([]);
      setShowResults(false);
    }
  };

  // Select Address result from dropdown
  const handleSelectSearchResult = (result: any) => {
    const lat = parseFloat(result.lat);
    const lng = parseFloat(result.lon);
    const label = result.display_name?.split(",").slice(0, 3).join(",") || result.display_name;

    setShowResults(false);
    setSearchQuery(label);
    setDetectedAddress(label);

    if (mapInstanceRef.current) {
      mapInstanceRef.current.flyTo([lat, lng], 17, { animate: true });
    }

    updateLocation(lat, lng);
  };

  // The point is saved at once; the name of the street arrives later
  const updateLocation = (lat: number, lng: number) => {
    setCurrentCoords({ lat, lng });
    setGpsError(false);
    markerRef.current?.setLatLng([lat, lng]);
    onSelectRef.current(lat, lng);
    void reverseGeocode(lat, lng);
  };

  // Only the real GPS of the device: a point guessed from the internet connection can be km away
  const handleGetCurrentLocation = () => {
    setGpsError(false);
    if (!navigator.geolocation) {
      setGpsError(true);
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocating(false);
        mapInstanceRef.current?.setView([coords.latitude, coords.longitude], 17);
        updateLocation(coords.latitude, coords.longitude);
      },
      () => {
        setLocating(false);
        setGpsError(true);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  // A point chosen outside the map (a city, a Google Maps link, "Descartar")
  useEffect(() => {
    const marker = markerRef.current;
    if (!marker || initialLat === undefined || initialLng === undefined) return;
    const now = marker.getLatLng();
    if (Math.abs(now.lat - initialLat) < 0.000001 && Math.abs(now.lng - initialLng) < 0.000001) return;
    marker.setLatLng([initialLat, initialLng]);
    mapInstanceRef.current?.setView([initialLat, initialLng], 16);
    setCurrentCoords({ lat: initialLat, lng: initialLng });
    void reverseGeocode(initialLat, initialLng);
  }, [initialLat, initialLng]);

  // Initialize Map
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      const lat = initialLat || DEFAULT_LAT;
      const lng = initialLng || DEFAULT_LNG;

      const map = L.map(mapContainerRef.current, {
        center: [lat, lng],
        zoom: 16,
        zoomControl: false,
      });

      L.tileLayer(
        "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
        {
          attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
          maxZoom: 19,
        }
      ).addTo(map);

      const restPinHtml = `<div class="set-pin"><b>${escapeHtml(restaurantName)}</b><i></i></div>`;

      const restIcon = L.divIcon({
        className: "clean-restaurant-marker",
        html: restPinHtml,
        iconSize: [0, 0],
      });

      const marker = L.marker([lat, lng], {
        icon: restIcon,
        draggable: true,
      }).addTo(map);

      marker.on("dragend", (e: any) => {
        const { lat, lng } = e.target.getLatLng();
        updateLocation(lat, lng);
      });

      markerRef.current = marker;

      // Click anywhere on map to move restaurant marker
      map.on("click", (e: L.LeafletMouseEvent) => {
        const { lat, lng } = e.latlng;
        marker.setLatLng([lat, lng]);
        updateLocation(lat, lng);
      });

      mapInstanceRef.current = map;
      reverseGeocode(lat, lng);
    }

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  return (
    <div className="set-map">
      <div className="set-map-search">
        <div className="adm-search">
          <Search size={18} aria-hidden="true" />
          <input
            className="input-field"
            placeholder="Busca la calle o el barrio"
            aria-label="Buscar la calle de tu local"
            value={searchQuery}
            onChange={handleSearchInputChange}
            onFocus={() => searchResults.length > 0 && setShowResults(true)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setShowResults(false);
              if (e.key !== "Enter") return;
              e.preventDefault();
              executeAddressSearch(searchQuery);
            }}
          />
        </div>
        <button type="button" className="adm-btn" onClick={handleGetCurrentLocation} disabled={locating}>
          <LocateFixed size={18} aria-hidden="true" /> {locating ? "Buscando..." : "Estoy aquí"}
        </button>
        {showResults && !searching && (
          <ul className="set-map-results">
            {searchResults.length === 0 && <li><p>No encontramos esa calle. Prueba con otra o toca el mapa.</p></li>}
            {searchResults.map((res) => (
              <li key={res.place_id}><button type="button" onClick={() => handleSelectSearchResult(res)}>{res.display_name}</button></li>
            ))}
          </ul>
        )}
      </div>
      <div ref={mapContainerRef} className="set-map-view" style={{ height }} />
      <p className="set-map-foot" role="status">
        {gpsError
          ? "No pudimos leer tu ubicación. Revisa el permiso del navegador, busca la calle o mueve el punto."
          : addressLoading
            ? "Buscando el nombre de la calle..."
            : `Arrastra el punto o toca el mapa.${detectedAddress ? ` Cerca de: ${detectedAddress}` : ""}`}
      </p>
    </div>
  );
};
