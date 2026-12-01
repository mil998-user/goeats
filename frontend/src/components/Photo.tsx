import React from "react";

interface PhotoProps {
  /** Nombre del archivo en public/fotos, sin la extension (ver public/fotos/CREDITOS.md) */
  name: string;
  /** Que se ve en la foto; vacio solo si es decorativa */
  alt: string;
  /** La del inicio carga primero; las demas, al acercarse a la pantalla */
  priority?: boolean;
  className?: string;
}

// Foto real de la marca (Pexels, en WebP). Llena su contenedor y recorta sin deformar.
export const Photo: React.FC<PhotoProps> = ({ name, alt, priority = false, className }) => (
  <img
    className={["ge-photo", className].filter(Boolean).join(" ")}
    src={`/fotos/${name}.webp`}
    alt={alt}
    loading={priority ? "eager" : "lazy"}
    decoding="async"
    fetchPriority={priority ? "high" : "auto"}
  />
);
