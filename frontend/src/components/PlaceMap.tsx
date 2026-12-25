import React, { useEffect, useRef } from "react";
import L from "leaflet";
import { createMap, createPin } from "../map/goeatsMap";

// Where a restaurant is. It only looks: a finger over it keeps moving the page
export const PlaceMap: React.FC<{ lat: number; lng: number; name: string }> = ({ lat, lng, name }) => {
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    let map: L.Map | null = null;
    // The data of the map is only asked for when somebody gets near
    const seen = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting || map) return;
      map = createMap(box, [lat, lng], 16, { scrollWheelZoom: false, dragging: !L.Browser.mobile });
      L.marker([lat, lng], { icon: createPin("place", name), interactive: false, keyboard: false }).addTo(map);
    }, { rootMargin: "300px" });
    seen.observe(box);
    const size = new ResizeObserver(() => map?.invalidateSize());
    size.observe(box);
    return () => {
      seen.disconnect();
      size.disconnect();
      map?.stop();
      map?.remove();
    };
  }, [lat, lng, name]);
  return <div ref={boxRef} className="pc-map-view" role="img" aria-label={`Mapa con la ubicación de ${name}`} />;
};
export default PlaceMap;
