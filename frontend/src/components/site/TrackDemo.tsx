import React, { useEffect, useRef, useState } from "react";
import { Bike, Check, ChefHat, Receipt } from "lucide-react";
import { prefersReducedMotion } from "../../utils/useReveal";

// The same four states the customer sees in a real order
const STEPS = [
  { label: "Recibido", title: "El local recibió tu pedido", detail: "Te avisamos cuando empiecen a cocinar.", Icon: Receipt },
  { label: "Preparando", title: "Tu pedido está en la cocina", detail: "El restaurante lo está preparando.", Icon: ChefHat },
  { label: "En camino", title: "El motorizado va hacia ti", detail: "Míralo en el mapa hasta tu puerta.", Icon: Bike },
  { label: "Entregado", title: "¡Buen provecho!", detail: "Califica al local y al motorizado.", Icon: Check },
];

// Goes through the steps once when it is seen; touching a step stops it
export const TrackDemo: React.FC = () => {
  const boxRef = useRef<HTMLDivElement>(null);
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const el = boxRef.current;
    if (!el || prefersReducedMotion() || !("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setPlaying(true);
      observer.disconnect();
    }, { threshold: 0.5 });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!playing || idx >= STEPS.length - 1) return;
    const timer = window.setTimeout(() => setIdx(idx + 1), 1800);
    return () => window.clearTimeout(timer);
  }, [playing, idx]);

  const { title, detail, Icon } = STEPS[idx];
  return (
    <div className="st-track" ref={boxRef}>
      <ol className="st-track-steps">
        {STEPS.map((s, i) => (
          <li key={s.label}>
            <button type="button" className={i < idx ? "is-done" : ""} aria-current={i === idx ? "step" : undefined} onClick={() => { setPlaying(false); setIdx(i); }}>
              <span className="st-track-mark" aria-hidden="true">{i < idx ? <Check size={18} strokeWidth={3} /> : <s.Icon size={18} />}</span>
              {s.label}
            </button>
          </li>
        ))}
      </ol>
      <div className="st-phone">
        <div className="st-phone-top">Tu pedido</div>
        <div className="st-phone-bar" aria-hidden="true">{STEPS.map((s, i) => <i key={s.label} className={i <= idx ? "is-on" : ""} />)}</div>
        <div className="st-phone-now" key={idx}>
          <span className="st-phone-ico" aria-hidden="true"><Icon size={44} strokeWidth={1.8} /></span>
          <strong>{title}</strong>
          <span>{detail}</span>
        </div>
      </div>
    </div>
  );
};
