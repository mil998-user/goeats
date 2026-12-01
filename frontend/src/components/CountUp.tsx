import React from "react";
import { prefersReducedMotion } from "../utils/motionFx";

interface CountUpProps {
  value: number;
  decimals?: number;
  prefix?: string;
  /** Milisegundos que tarda en llegar al numero */
  duration?: number;
}

// Un numero que sube contando hasta su valor (y desde el anterior cuando cambia).
// Con "reducir movimiento" se muestra quieto.
export const CountUp: React.FC<CountUpProps> = ({ value, decimals = 0, prefix = "", duration = 700 }) => {
  const safe = Number.isFinite(value) ? value : 0;
  const [shown, setShown] = React.useState(() => (prefersReducedMotion() ? safe : 0));
  const fromRef = React.useRef(shown);

  React.useEffect(() => {
    if (prefersReducedMotion()) {
      // Quieto: se muestra el valor directo (ver abajo), sin contar
      fromRef.current = safe;
      return;
    }
    const from = fromRef.current;
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const current = from + (safe - from) * eased;
      fromRef.current = current;
      setShown(current);
      if (t < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [safe, duration]);

  return (
    <span style={{ fontVariantNumeric: "tabular-nums" }} aria-label={`${prefix}${safe.toFixed(decimals)}`}>
      <span aria-hidden="true">{prefix}{(prefersReducedMotion() ? safe : shown).toFixed(decimals)}</span>
    </span>
  );
};
