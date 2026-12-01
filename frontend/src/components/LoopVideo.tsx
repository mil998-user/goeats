import React, { useEffect, useRef } from "react";
import { prefersReducedMotion } from "../utils/motionFx";

interface LoopVideoProps {
  /** Archivo en public/fotos, por ejemplo "chef-flameando.mp4" */
  src: string;
  /** Foto que se ve mientras carga y con "reducir movimiento" */
  poster: string;
  className?: string;
}

// Video corto en bucle, sin sonido y decorativo. Solo se descarga y reproduce cuando esta en pantalla;
// con "reducir movimiento" queda la foto quieta.
export const LoopVideo: React.FC<LoopVideoProps> = ({ src, poster, className }) => {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video || prefersReducedMotion() || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          if (!video.src) video.src = src;
          video.play().catch(() => {
            // Si el navegador no deja reproducir, queda la foto
          });
        } else {
          video.pause();
        }
      },
      { rootMargin: "200px" }
    );
    observer.observe(video);
    return () => observer.disconnect();
  }, [src]);

  return (
    <video
      ref={ref}
      className={["ge-photo", className].filter(Boolean).join(" ")}
      poster={poster}
      muted
      loop
      playsInline
      preload="none"
      aria-hidden="true"
      tabIndex={-1}
    />
  );
};
