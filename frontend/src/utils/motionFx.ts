// Efectos de movimiento hechos con la Web Animations API del navegador (sin librerias nuevas).
// Respetan "reducir movimiento" del celular o la computadora.

export const prefersReducedMotion = () =>
  typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const SPRING = "cubic-bezier(0.34, 1.56, 0.64, 1)";

// El destino visible del carrito: el boton flotante en celular o la cabecera del carrito en computadora
const visibleCartTarget = () =>
  [...document.querySelectorAll<HTMLElement>("[data-cart-target]")].find((el) => el.offsetParent !== null) || null;

/** Un pequeno "+1" amarillo sale del boton tocado y cae en el carrito, que salta al recibirlo */
export function flyToCart(from: Element | null) {
  if (!from || prefersReducedMotion() || typeof document === "undefined") return;
  const start = from.getBoundingClientRect();
  const target = visibleCartTarget();
  const end = target
    ? target.getBoundingClientRect()
    : { left: window.innerWidth / 2 - 20, top: window.innerHeight - 60, width: 40, height: 40 };

  const x0 = start.left + start.width / 2;
  const y0 = start.top + start.height / 2;
  const dx = end.left + end.width / 2 - x0;
  const dy = end.top + end.height / 2 - y0;
  // Arco: sube un poco antes de caer, como algo que se lanza
  const lift = Math.min(140, Math.max(60, Math.abs(dy) * 0.35));

  const dot = document.createElement("span");
  dot.className = "fly-dot";
  dot.textContent = "+1";
  dot.setAttribute("aria-hidden", "true");
  dot.style.left = `${x0}px`;
  dot.style.top = `${y0}px`;
  document.body.appendChild(dot);

  const flight = dot.animate(
    [
      { transform: "translate3d(0, 0, 0) scale(0.6)", opacity: 0 },
      { transform: "translate3d(0, -12px, 0) scale(1.15)", opacity: 1, offset: 0.15 },
      { transform: `translate3d(${dx * 0.5}px, ${dy * 0.5 - lift}px, 0) scale(1)`, opacity: 1, offset: 0.55 },
      { transform: `translate3d(${dx}px, ${dy}px, 0) scale(0.45)`, opacity: 0.4 },
    ],
    { duration: 620, easing: "cubic-bezier(0.45, 0, 0.25, 1)" }
  );
  const done = () => {
    dot.remove();
    if (target) bump(target);
  };
  flight.onfinish = done;
  flight.oncancel = done;
}

/** El elemento crece un poco y vuelve, con rebote */
export function bump(el: Element | null) {
  if (!el || prefersReducedMotion()) return;
  el.animate(
    [{ transform: "scale(1)" }, { transform: "scale(1.08)", offset: 0.4 }, { transform: "scale(1)" }],
    { duration: 380, easing: SPRING }
  );
}
