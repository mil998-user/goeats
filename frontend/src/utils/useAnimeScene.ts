import { useEffect, useRef } from "react";
import { createScope, type Scope } from "animejs";
import { prefersReducedMotion } from "./motionFx";

type Pausable = { pause: () => unknown; play: () => unknown; iterationCount?: number; _autoplay?: unknown };

/**
 * Anima una escena con anime.js dentro de su propio elemento (los selectores solo buscan adentro).
 * - Con "reducir movimiento" no hace nada: el dibujo queda quieto.
 * - Pone la clase `anime-on` para apagar las animaciones viejas de CSS de esa escena.
 * - Los bucles se pausan cuando la escena sale de la pantalla y siguen al volver.
 * - Al desmontar, anime.js deja todo como estaba (scope.revert).
 */
export function useAnimeScene<T extends Element = SVGSVGElement>(build: (scope: Scope) => void | (() => void)) {
  const ref = useRef<T | null>(null);
  const buildRef = useRef(build);

  useEffect(() => {
    const root = ref.current;
    if (!root || prefersReducedMotion()) return;
    root.classList.add("anime-on");
    // Lo que devuelve la escena (por ejemplo, quitar un escucha del mouse) se ejecuta al revertir
    const scope = createScope({ root: root as unknown as HTMLElement }).add((s) => buildRef.current(s as Scope) || undefined);

    // Solo los bucles: lo que va atado al scroll se maneja solo
    const loops = () =>
      (scope.revertibles as unknown as Pausable[]).filter(
        (r) => typeof r.pause === "function" && typeof r.play === "function" && (r.iterationCount ?? 1) > 1 && !(r._autoplay && typeof r._autoplay === "object")
      );
    const observer =
      "IntersectionObserver" in window
        ? new IntersectionObserver(([entry]) => loops().forEach((a) => (entry.isIntersecting ? a.play() : a.pause())), { rootMargin: "160px" })
        : null;
    observer?.observe(root);

    return () => {
      observer?.disconnect();
      scope.revert();
      root.classList.remove("anime-on");
    };
  }, []);

  return ref;
}
