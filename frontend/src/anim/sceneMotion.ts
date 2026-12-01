// Coreografias de las escenas ilustradas con anime.js (v4).
// Cada funcion se llama dentro de useAnimeScene: los selectores solo buscan dentro de esa escena.
// Ideas tomadas de animejs.com: lineas de tiempo, resortes, formas que se transforman (morph),
// trazos que se dibujan, stagger y animaciones atadas al scroll.
import { animate, createAnimatable, createDrawable, createTimeline, morphTo, onScroll, stagger, utils } from "animejs";

const SOFT = "inOutSine";

const exists = (root: Element, selector: string) => !!root.querySelector(selector);

/** Vapor: cada hilo se dibuja de abajo hacia arriba, sube y se borra */
export function steamMotion(root: Element, selector = ".sc-steam path") {
  if (!exists(root, selector)) return;
  animate(createDrawable(selector), {
    draw: ["0 0", "0 1", "1 1"],
    opacity: [0, 1, 0],
    duration: 2200,
    delay: stagger(420),
    ease: SOFT,
    loop: true,
  });
}

/** Destellos que crecen, giran y titilan, cada uno a su tiempo */
export function twinkleMotion(root: Element, selector = ".sc-twinkle") {
  if (!exists(root, selector)) return;
  animate(selector, {
    scale: [0.55, 1.15],
    rotate: [0, 45],
    opacity: [0.45, 1],
    duration: 1100,
    delay: stagger(450),
    ease: SOFT,
    loop: true,
    alternate: true,
  });
}

/** Parpadeo doble, como un personaje de Rive */
export function blinkMotion(root: Element, selector = ".gl-ill-blink") {
  if (!exists(root, selector)) return;
  createTimeline({ loop: true, loopDelay: 3400 })
    .add(selector, { scaleY: 0.1, duration: 80, ease: "inQuad" })
    .add(selector, { scaleY: 1, duration: 110, ease: "outQuad" })
    .add(selector, { scaleY: 0.1, duration: 70, ease: "inQuad" }, "+=90")
    .add(selector, { scaleY: 1, duration: 130, ease: "outQuad" });
}

/** Fuego vivo: cada llama con su propia altura y velocidad, y un brillo que respira */
export function flameMotion(root: Element) {
  if (exists(root, ".gl-ill-flame path")) {
    animate(".gl-ill-flame path", {
      scaleY: () => [0.84, utils.random(1.05, 1.22, 2)],
      scaleX: [1.06, 0.92],
      skewX: () => [utils.random(-6, -1), utils.random(1, 6)],
      duration: () => utils.random(200, 360),
      delay: stagger(60),
      ease: SOFT,
      loop: true,
      alternate: true,
    });
  }
  if (exists(root, ".sc-glow")) {
    animate(".sc-glow", { scale: [0.92, 1.08], opacity: [0.22, 0.45], duration: 420, ease: SOFT, loop: true, alternate: true });
  }
}

/** Gorro de chef que sigue a la cabeza con retraso */
export function hatMotion(root: Element) {
  if (!exists(root, ".gl-ill-hat")) return;
  animate(".gl-ill-hat", { rotate: [-3, 3], y: [0, -2], duration: 1500, ease: SOFT, loop: true, alternate: true });
}

interface TossOptions {
  food: string;
  pan: string;
  /** 1 si el mango esta a la derecha, -1 si esta a la izquierda */
  side?: 1 | -1;
  /** Escala de la altura del salto */
  height?: number;
}

const FLIGHT = [
  { h: -112, x: 8, r: 360 },
  { h: -146, x: -6, r: -360 },
  { h: -96, x: 14, r: 720 },
  { h: -128, x: 2, r: 360 },
];

/**
 * Salteo con anticipacion y aplaste: la sarten baja, lanza, cada ingrediente vuela con su curva y su giro,
 * los ojos lo siguen, cae, se aplasta un poco y la sarten lo recibe con un rebote de resorte.
 */
export function tossMotion(root: Element, { food, pan, side = 1, height = 1 }: TossOptions) {
  if (!exists(root, food) || !exists(root, pan)) return;
  const f = (i: number) => FLIGHT[i % FLIGHT.length];
  createTimeline({ loop: true, loopDelay: 380 })
    .add(pan, { rotate: -6 * side, duration: 240, ease: "outQuad" })
    .add(pan, { rotate: 14 * side, duration: 150, ease: "outQuad" })
    .add(
      food,
      {
        y: (_?: unknown, i = 0) => f(i).h * height,
        x: (_?: unknown, i = 0) => f(i).x,
        rotate: (_?: unknown, i = 0) => f(i).r / 2,
        duration: 520,
        delay: stagger(35),
        ease: "outQuad",
      },
      "<<"
    )
    .add(".sc-look", { y: -3, duration: 380, ease: "outSine" }, "<<")
    .add(pan, { rotate: 0, duration: 600, ease: "outElastic(1, .6)" }, "<<+=150")
    .add(food, { y: 0, x: 0, rotate: (_?: unknown, i = 0) => f(i).r, duration: 460, delay: stagger(35), ease: "inQuad" }, "<<+=370")
    .add(".sc-look", { y: 0, duration: 360, ease: SOFT }, "<<")
    .add(food, { scaleX: [1.22, 1], scaleY: [0.74, 1], duration: 460, ease: "outElastic(1, .5)" })
    .add(pan, { rotate: [-5 * side, 0], duration: 460, ease: "outElastic(1, .5)" }, "<<");
}

/** Chef grande de la carta y la landing */
export function chefMotion(root: Element) {
  tossMotion(root, { food: ".sc-food", pan: ".sc-pan" });
  flameMotion(root);
  hatMotion(root);
  blinkMotion(root);
  steamMotion(root);
  twinkleMotion(root);
}

/** Cliente comiendo: va a la boca, muerde, saltan migas, mastica, se inflan los cachetes y suben corazones */
export function customerMotion(root: Element) {
  createTimeline({ loop: true, loopDelay: 700 })
    .add(".sc-bite", { x: -24, y: -4, rotate: -8, duration: 520, ease: SOFT })
    .add(".sc-mouth", { scaleY: 1.3, duration: 240, ease: "outQuad" }, "<<+=220")
    .add(".sc-mouth", { scaleY: 0.12, duration: 110, ease: "inQuad" })
    .add(".sc-bite", { x: -18, y: -1, rotate: -5, duration: 120, ease: "outQuad" }, "<<")
    .add(
      ".sc-crumbs circle",
      {
        opacity: [0, 1, 0],
        x: () => utils.random(16, 48),
        y: () => utils.random(-16, 48),
        scale: [1, 0.5],
        duration: 720,
        delay: stagger(40),
        ease: "outQuad",
      },
      "<<"
    )
    .add(".sc-bite", { x: 0, y: 0, rotate: 0, duration: 760, ease: "outElastic(1, .7)" }, "<<+=120")
    .add(".sc-mouth", { scaleY: [0.6, 0.2, 0.6, 0.2, 1], duration: 1100, ease: SOFT }, "<<")
    .add(".sc-cheek", { scale: [1, 1.35, 1.22, 1.35, 1], duration: 1100, ease: SOFT }, "<<")
    .add(".sc-heart", { opacity: [0, 1, 0], y: [10, -46], scale: [0.4, 1.1, 0.9], duration: 1300, delay: stagger(220), ease: "outQuad" }, "<<+=300");
  animate(".sc-wobble", { rotate: [-2, 2], duration: 1300, ease: SOFT, loop: true, alternate: true });
  steamMotion(root);
  twinkleMotion(root);
}

/** Moto de reparto: ruedas, baches, cosas sueltas que siguen con retraso, bufanda que cambia de forma */
export function riderMotion(root: Element, { enter = false } = {}) {
  if (!exists(root, ".sc-scooter")) return;
  if (enter) {
    // Entra desde la izquierda y frena con un rebote de resorte
    animate(".sc-scooter", { x: [-420, 0], duration: 1600, ease: "outElastic(1, .75)" });
  }
  animate(".sc-spin", { rotate: 360, duration: 520, ease: "linear", loop: true });
  animate(".sc-blur", { opacity: [0.15, 0.6], duration: 260, ease: SOFT, loop: true, alternate: true });

  // Baches con ritmo irregular: la carroceria primero, el repartidor y la caja un poco despues
  const road = { duration: 1100, ease: SOFT, loop: true } as const;
  animate(".sc-body", { y: [0, -3.5, -0.5, -2.5, 0], rotate: [0, -0.9, -0.1, -0.6, 0], ...road });
  animate(".sc-rider", { y: [0, -2.5, 0, -1.8, 0], ...road, delay: 90 });
  animate(".sc-box", { y: [0, -4.5, -0.5, -3, 0], rotate: [0, -2, 0, -1.2, 0], ...road, delay: 170 });
  animate(".sc-ground-shadow", { scaleX: [1, 0.9, 0.99, 0.93, 1], opacity: [0.16, 0.1, 0.15, 0.12, 0.16], ...road });
  animate(".sc-head", { rotate: [0, -4, 0, 2.5, 0], duration: 2800, ease: SOFT, loop: true });

  // La bufanda cambia de forma de verdad (morph) entre dos dibujos
  if (exists(root, ".sc-scarf-alt-1")) {
    animate(".sc-scarf-1", { d: morphTo(".sc-scarf-alt-1"), duration: 230, ease: SOFT, loop: true, alternate: true });
    animate(".sc-scarf-2", { d: morphTo(".sc-scarf-alt-2"), duration: 290, delay: 80, ease: SOFT, loop: true, alternate: true });
  }

  // Humo del escape: nace chico, crece, sube y se apaga
  animate(".sc-puffs circle", {
    x: [0, -92],
    y: [0, -34],
    scale: [0.3, 2.3],
    opacity: [0, 0.95, 0],
    duration: 1300,
    delay: stagger(430),
    ease: "outQuad",
    loop: true,
  });
  animate(".sc-beam", { opacity: [0.5, 1], duration: 1500, ease: SOFT, loop: true, alternate: true });
  animate(".sc-glint", { x: [-10, 14], opacity: [0, 1, 0], duration: 800, ease: SOFT, loop: true, loopDelay: 2800 });
  steamMotion(root);
}

/** Ciudad de Loja por capas detras de la moto */
export function cityMotion(root: Element) {
  const layers: [string, number][] = [
    [".sc-loop--far", 60000],
    [".sc-loop--mid", 16000],
    [".sc-loop--near", 4500],
  ];
  layers.forEach(([selector, duration]) => {
    if (exists(root, selector)) animate(selector, { x: -520, duration, ease: "linear", loop: true });
  });
  if (exists(root, ".sc-road")) animate(".sc-road", { strokeDashoffset: [0, 60], duration: 520, ease: "linear", loop: true });
  if (exists(root, ".sc-speed line")) {
    animate(".sc-speed line", { x: [34, -34], opacity: [0, 1, 0], duration: 800, delay: stagger(270), ease: "linear", loop: true });
  }
  if (exists(root, ".sc-rays")) animate(".sc-rays", { rotate: 360, duration: 24000, ease: "linear", loop: true });
  if (exists(root, ".sc-sun-glow")) {
    animate(".sc-sun-glow", { scale: [0.9, 1.1], opacity: [0.18, 0.34], duration: 2600, ease: SOFT, loop: true, alternate: true });
  }
  if (exists(root, ".sc-clouds path")) {
    animate(".sc-clouds path", { x: [0, 26], duration: stagger([9000, 12000]), ease: SOFT, loop: true, alternate: true });
  }
  windowsMotion(root);
}

/** Ventanas que se apagan y se prenden al azar */
export function windowsMotion(root: Element) {
  if (!exists(root, ".sc-window")) return;
  animate(".sc-window", {
    opacity: [1, 0.2, 1],
    duration: 900,
    delay: stagger(1100, { from: "random" }),
    loopDelay: 5200,
    ease: "steps(2)",
    loop: true,
  });
}

/** Escena del ingreso: moto que entra frenando y Loja que pasa por capas */
export function rideSceneMotion(root: Element) {
  cityMotion(root);
  riderMotion(root, { enter: true });
}

/**
 * Caja del inicio: entra armandose (bolsa, tapa que se abre con resorte, comida que salta, tickets que vuelan)
 * y despues queda viva. En computadora, las capas siguen al mouse con profundidad.
 */
export function heroMotion(root: Element): () => void {
  const layers = [...root.querySelectorAll<SVGSVGElement>(".gl-hero-layer")];
  let onMove: ((e: PointerEvent) => void) | null = null;
  const intro = createTimeline({ defaults: { ease: "outElastic(1, .7)" } });
  if (exists(root, ".hs-bag")) intro.add(".hs-bag", { y: [320, 0], rotate: [-8, 0], duration: 1100 });
  if (exists(root, "svg.hs-lid")) intro.add("svg.hs-lid", { scaleY: [0.15, 1], opacity: [0, 1], duration: 1100 }, "<<+=250");
  if (exists(root, "svg.hs-food")) intro.add("svg.hs-food", { y: [180, 0], duration: 1000, ease: "outBack(1.8)" }, "<<+=300");
  // Los tickets traen su inclinacion en el dibujo: se mueve el grupo de afuera para no perderla
  if (exists(root, ".hs-tickets")) {
    intro.add(".hs-tickets", { x: [-320, 0], rotate: [-25, 0], opacity: [0, 1], duration: 1200 }, "<<+=200");
  }
  intro.then(() => {
    // Vida despues de armarse
    if (exists(root, "g.hs-lid")) animate("g.hs-lid", { rotate: [0, -1.6], duration: 1700, ease: SOFT, loop: true, alternate: true });
    if (exists(root, "g.hs-food")) animate("g.hs-food", { y: [0, -7], duration: 1300, ease: SOFT, loop: true, alternate: true });
    if (exists(root, ".hs-fries")) animate(".hs-fries", { rotate: [-1.5, 1.5], duration: 900, ease: SOFT, loop: true, alternate: true });
    if (exists(root, ".hs-tickets")) animate(".hs-tickets", { y: [0, -6], duration: 1600, ease: SOFT, loop: true, alternate: true });

    // Profundidad con el mouse, solo donde hay mouse
    if (layers.length && window.matchMedia?.("(pointer: fine)").matches) {
      const movers = layers.map((layer, i) => ({ depth: (i + 1) * 4, a: createAnimatable(layer, { x: 900, y: 900, ease: "out(3)" }) }));
      onMove = (e: PointerEvent) => {
        const nx = e.clientX / window.innerWidth - 0.5;
        const ny = e.clientY / window.innerHeight - 0.5;
        movers.forEach(({ depth, a }) => {
          (a.x as (v: number) => void)(nx * depth * 2);
          (a.y as (v: number) => void)(ny * depth);
        });
      };
      window.addEventListener("pointermove", onMove, { passive: true });
    }
  });
  steamMotion(root);
  // Al desmontar, anime revierte sus animaciones y aqui se quita el escucha del mouse
  return () => {
    if (onMove) window.removeEventListener("pointermove", onMove);
  };
}

/** Escena de Loja sobre la pizza: la pizza gira, los arboles se mecen y la moto anda */
export function lojaMotion(root: Element) {
  if (exists(root, ".gs-loja-ground")) animate(".gs-loja-ground", { rotate: -360, duration: 60000, ease: "linear", loop: true });
  if (exists(root, ".sc-sway")) animate(".sc-sway", { rotate: [-5, 5], duration: () => utils.random(2200, 3200), ease: SOFT, loop: true, alternate: true });
  windowsMotion(root);
  floatMotion(root);
  riderMotion(root);
}

/** Bocas del logo flotando */
export function floatMotion(root: Element) {
  if (!exists(root, ".gs-float image")) return;
  animate(".gs-float image", { y: [6, -10], rotate: [-6, 6], duration: 1500, delay: stagger(300), ease: SOFT, loop: true, alternate: true });
}

/** Aparece con resorte cuando llega a la pantalla al bajar */
export function enterOnScroll(root: Element) {
  animate(root, {
    y: [50, 0],
    scale: [0.86, 1],
    opacity: [0, 1],
    duration: 1000,
    ease: "outElastic(1, .7)",
    autoplay: onScroll({ target: root }),
  });
}

/** "Como funciona" 1: respira, el celular se enciende y la idea de hamburguesa aparece por burbujas */
export function chooseMotion(root: Element) {
  enterOnScroll(root);
  if (exists(root, ".sc-idle")) animate(".sc-idle", { scaleY: [1, 1.018], scaleX: [1, 1.01], duration: 1600, ease: SOFT, loop: true, alternate: true });
  if (exists(root, ".sc-screen")) animate(".sc-screen", { opacity: [0.3, 1], duration: 1200, ease: SOFT, loop: true, alternate: true });
  if (exists(root, ".gs-thought")) {
    createTimeline({ loop: true, loopDelay: 1400 })
      .add(".gs-thought circle", { scale: [0, 1], duration: 500, delay: stagger(180), ease: "outElastic(1, .6)" })
      .add(".gs-thought > g:last-child", { scale: [0, 1], rotate: [-20, 0], duration: 700, ease: "outElastic(1, .6)" }, "<<+=200")
      .add(".gs-thought", { y: [0, -6, 0], duration: 1400, ease: SOFT });
  }
  steamMotion(root);
}

/** "Como funciona" 2: el chef de pie saltea */
export function cookMotion(root: Element) {
  enterOnScroll(root);
  tossMotion(root, { food: ".gl-ill-flip > *", pan: ".sc-pan--left", side: -1, height: 0.55 });
  flameMotion(root);
  hatMotion(root);
  steamMotion(root);
}

/** "Como funciona" 3: solo la moto */
export function rideArtMotion(root: Element) {
  enterOnScroll(root);
  riderMotion(root);
  if (exists(root, ".gl-ill-speed line")) {
    animate(".gl-ill-speed line", { x: [30, -30], opacity: [0, 1, 0], duration: 800, delay: stagger(300), ease: "linear", loop: true });
  }
}

/** Sofa: respira, muerde la pizza con anticipacion, saltan migas y sube un corazon */
export function sofaMotion(root: Element) {
  floatMotion(root);
  if (exists(root, ".sc-idle")) animate(".sc-idle", { scaleY: [1, 1.02], duration: 1700, ease: SOFT, loop: true, alternate: true });
  if (!exists(root, ".gs-bite")) return;
  createTimeline({ loop: true, loopDelay: 900 })
    .add(".gs-bite", { rotate: 4, duration: 260, ease: "outQuad" })
    .add(".gs-bite", { rotate: -15, duration: 420, ease: "inOutBack(1.6)" })
    .add(".sc-crumbs--sofa circle", { opacity: [0, 1, 0], x: () => utils.random(8, 28), y: () => utils.random(10, 34), duration: 650, delay: stagger(40), ease: "outQuad" }, "<+=0")
    .add(".gs-bite", { rotate: 0, duration: 800, ease: "outElastic(1, .6)" }, "<<+=320")
    .add(".sc-heart--sofa", { opacity: [0, 1, 0], y: [10, -34], scale: [0.4, 1.1, 0.9], duration: 1100, ease: "outQuad" }, "<<");
}

type IconKind = "plus" | "cash" | "pickup" | "track" | "home" | "repeat";

/** Iconos de beneficios: entran con resorte al bajar y cada pocos segundos hacen su gesto */
export function iconMotion(root: Element, kind: IconKind, order = 0) {
  animate(root, {
    scale: [0, 1],
    rotate: [-25, 0],
    duration: 900,
    delay: order * 90,
    ease: "outElastic(1, .55)",
    autoplay: onScroll({ target: root }),
  });
  const idle = { loop: true, loopDelay: 2600, delay: 800 + order * 380 } as const;
  if (kind === "plus") {
    animate(".sc-icon-wheel", { rotate: 360, duration: 700, ease: "linear", loop: true });
    animate(".sc-icon-drive", { x: [0, -4, 7, 0], rotate: [0, 0, -3, 0], duration: 900, ease: SOFT, ...idle });
  } else if (kind === "cash") {
    animate(".sc-icon-flap", { rotate: [0, -12, 5, 0], duration: 900, ease: SOFT, ...idle });
  } else if (kind === "pickup") {
    animate(".sc-icon-hop", { y: [0, 0, -12, 0], scaleX: [1, 1.1, 0.95, 1], scaleY: [1, 0.88, 1.07, 1], duration: 800, ease: SOFT, ...idle });
  } else if (kind === "track") {
    animate(".sc-icon-pin", { y: [0, -14, 0, -5, 0], duration: 900, ease: "outQuad", ...idle });
    animate(".sc-icon-pin-shadow", { scaleX: [1, 0.65, 1, 0.85, 1], opacity: [1, 0.5, 1, 0.8, 1], duration: 900, ease: "outQuad", ...idle });
  } else if (kind === "home") {
    animate(".sc-icon-beat", { scale: [1, 1.35, 0.95, 1.2, 1], duration: 800, ease: SOFT, ...idle });
  } else {
    animate(".sc-icon-nudge", { x: [0, 7, -2, 0], duration: 700, ease: SOFT, ...idle });
  }
}
