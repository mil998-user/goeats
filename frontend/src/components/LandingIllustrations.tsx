import React from "react";
import "../styles/scenes.css";
import { useAnimeScene } from "../utils/useAnimeScene";
import { chefMotion, customerMotion, heroMotion, rideSceneMotion } from "../anim/sceneMotion";

// Ilustraciones propias de la landing (SVG con los colores de la marca y trazo negro como el logo).
// Las animaciones viven en landing.css (clases gl-ill-*) y se apagan con "reducir movimiento".

const INK = "#000000";
const SKIN = "#f5c6a0";

// Chef salteando en la sarten: la comida salta, sale vapor, el fuego titila,
// el gorro se mece y el chef parpadea. Estilo plano con trazo negro como el logo.
const SKIN_SHADE = "#e8a983";
const HAIR = "#3a2212";
const COAT_SHADE = "var(--brand-cream)";

export const ChefIllustration: React.FC = () => {
  const ref = useAnimeScene<SVGSVGElement>((scope) => chefMotion(scope.root as Element));
  return (
  <svg ref={ref} viewBox="0 0 460 520" className="gl-ill-svg" role="img" aria-label="Ilustración de un chef cocinando">
    {/* Fondo */}
    <circle cx="230" cy="240" r="200" fill="var(--brand-yellow)" />
    <circle cx="230" cy="240" r="164" fill="none" stroke="var(--brand-white)" strokeWidth="3" strokeDasharray="2 14" strokeLinecap="round" opacity="0.7" />
    <g fill="var(--brand-white)">
      <path className="sc-twinkle" d="M392 92 l6 16 l16 6 l-16 6 l-6 16 l-6 -16 l-16 -6 l16 -6 z" />
      <path className="sc-twinkle sc-twinkle--2" d="M58 150 l4 10 l10 4 l-10 4 l-4 10 l-4 -10 l-10 -4 l10 -4 z" />
      <path className="sc-twinkle sc-twinkle--3" d="M404 210 l3 8 l8 3 l-8 3 l-3 8 l-3 -8 l-8 -3 l8 -3 z" />
    </g>

    {/* Vapor: se dibuja hacia arriba y se desvanece */}
    <g className="sc-steam" fill="none" stroke="var(--brand-white)" strokeWidth="6" strokeLinecap="round">
      <path d="M44 286 q-10 -18 0 -34 q10 -16 0 -32" />
      <path d="M72 280 q-10 -18 0 -34 q10 -16 0 -32" />
      <path d="M100 286 q-10 -18 0 -34 q10 -16 0 -32" />
    </g>

    {/* Comida saltando: camaron, tomate, hoja y pimiento. Cada pieza vuela con su curva y su giro */}
    <g stroke={INK} strokeWidth="3.5" strokeLinejoin="round">
      <g className="sc-food sc-food--1">
        <path d="M40 318 q4 -20 24 -18 q14 2 14 14 q-8 -6 -16 -2 q-6 4 -4 12 q-12 4 -18 -6 z" fill="var(--brand-orange)" />
      </g>
      <g className="sc-food sc-food--2">
        <circle cx="94" cy="300" r="11" fill="var(--brand-red)" />
        <circle cx="94" cy="300" r="5" fill="#ff8a7a" stroke="none" />
      </g>
      <g className="sc-food sc-food--3">
        <path d="M104 326 q14 -18 26 -4 q-14 14 -26 4 z" fill="#1e8f4e" />
      </g>
      <g className="sc-food sc-food--4">
        <rect x="62" y="330" width="16" height="10" rx="4" fill="var(--brand-yellow)" transform="rotate(-18 70 335)" />
      </g>
    </g>

    {/* Hornilla con fuego: brillo que respira, llama de afuera y nucleo amarillo */}
    <ellipse className="sc-glow" cx="70" cy="398" rx="54" ry="22" fill="var(--brand-orange)" opacity="0.35" />
    <g className="gl-ill-flame" stroke={INK} strokeWidth="3" strokeLinejoin="round">
      <path d="M46 404 q-8 -14 2 -26 q2 12 10 8 q8 10 0 18 z" fill="var(--brand-orange)" />
      <path d="M66 404 q-10 -18 4 -34 q2 16 12 10 q8 14 -2 24 z" fill="var(--brand-red)" />
      <path d="M90 404 q-8 -14 2 -26 q2 12 10 8 q8 10 0 18 z" fill="var(--brand-orange)" />
    </g>
    <g className="gl-ill-flame sc-flame-core" fill="var(--brand-yellow)">
      <path d="M50 403 q-4 -8 1 -14 q1 6 5 4 q4 5 0 10 z" />
      <path d="M71 403 q-5 -10 2 -18 q1 8 6 5 q4 7 -1 13 z" />
      <path d="M94 403 q-4 -8 1 -14 q1 6 5 4 q4 5 0 10 z" />
    </g>
    <rect x="30" y="402" width="84" height="10" rx="5" fill="#2b2b2b" stroke={INK} strokeWidth="4" />

    {/* Sarten: se inclina para lanzar la comida y la recibe */}
    <g className="sc-pan">
      <path d="M18 350 Q70 398 122 350 Z" fill="#1f1f1f" stroke={INK} strokeWidth="4" />
      <ellipse cx="70" cy="350" rx="52" ry="12" fill="#3a3a3a" stroke={INK} strokeWidth="5" />
      <path d="M40 348 q30 8 60 0" fill="none" stroke="#5a5a5a" strokeWidth="4" strokeLinecap="round" />
      <path d="M30 362 q18 14 40 14" fill="none" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" opacity="0.35" />
      <line x1="118" y1="352" x2="150" y2="358" stroke={INK} strokeWidth="11" strokeLinecap="round" />
    </g>

    {/* Brazo izquierdo con la sarten */}
    <path d="M170 296 Q132 316 152 354" fill="none" stroke={INK} strokeWidth="46" strokeLinecap="round" />
    <path d="M170 296 Q132 316 152 354" fill="none" stroke="var(--brand-white)" strokeWidth="36" strokeLinecap="round" />
    <path d="M140 340 l26 8" stroke={INK} strokeWidth="4" strokeLinecap="round" />
    <circle cx="152" cy="358" r="16" fill={SKIN} stroke={INK} strokeWidth="5" />

    {/* Brazo derecho con el pulgar arriba */}
    <path d="M292 296 Q342 300 348 268" fill="none" stroke={INK} strokeWidth="46" strokeLinecap="round" />
    <path d="M292 296 Q342 300 348 268" fill="none" stroke="var(--brand-white)" strokeWidth="36" strokeLinecap="round" />
    <path d="M330 280 l30 0" stroke={INK} strokeWidth="4" strokeLinecap="round" />
    <rect x="333" y="242" width="32" height="28" rx="12" fill={SKIN} stroke={INK} strokeWidth="5" />
    <rect x="339" y="216" width="13" height="32" rx="6.5" fill={SKIN} stroke={INK} strokeWidth="5" />
    <path d="M352 252 h10 M352 260 h10" stroke={INK} strokeWidth="3" strokeLinecap="round" />

    {/* Cuello */}
    <rect x="214" y="236" width="32" height="26" rx="8" fill={SKIN_SHADE} stroke={INK} strokeWidth="5" />

    {/* Filipina cruzada con sombra */}
    <path d="M150 300 Q150 262 192 256 L268 256 Q310 262 310 300 L318 440 L142 440 Z" fill="var(--brand-white)" />
    <path d="M268 256 Q310 262 310 300 L318 440 L286 440 L278 300 Z" fill={COAT_SHADE} />
    <path d="M150 300 Q150 262 192 256 L268 256 Q310 262 310 300 L318 440 L142 440 Z" fill="none" stroke={INK} strokeWidth="5" strokeLinejoin="round" />
    <path d="M222 292 Q262 340 254 440" fill="none" stroke={INK} strokeWidth="4" />
    <g fill={INK}>
      <circle cx="208" cy="318" r="5" />
      <circle cx="208" cy="350" r="5" />
      <circle cx="208" cy="382" r="5" />
      <circle cx="276" cy="330" r="5" />
      <circle cx="276" cy="362" r="5" />
    </g>
    <image href="/brand/boca-roja.png" x="160" y="330" width="36" height="32" />

    {/* Panuelo rojo */}
    <path d="M196 256 L264 256 L240 288 L230 280 L220 288 Z" fill="var(--brand-red)" stroke={INK} strokeWidth="5" strokeLinejoin="round" />
    <circle cx="230" cy="262" r="9" fill="var(--brand-red)" stroke={INK} strokeWidth="4" />

    {/* Cabeza */}
    <circle cx="172" cy="198" r="13" fill={SKIN} stroke={INK} strokeWidth="5" />
    <circle cx="288" cy="198" r="13" fill={SKIN} stroke={INK} strokeWidth="5" />
    <circle cx="230" cy="194" r="58" fill={SKIN} stroke={INK} strokeWidth="5" />
    <path d="M180 160 q-6 22 4 40 l10 -24 z" fill={HAIR} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
    <path d="M280 160 q6 22 -4 40 l-10 -24 z" fill={HAIR} stroke={INK} strokeWidth="3" strokeLinejoin="round" />
    {/* Cejas */}
    <path d="M198 174 q11 -9 22 -2" fill="none" stroke={HAIR} strokeWidth="6" strokeLinecap="round" />
    <path d="M240 172 q11 -7 22 2" fill="none" stroke={HAIR} strokeWidth="6" strokeLinecap="round" />
    {/* Ojos que parpadean y miran la comida cuando sube */}
    <g className="sc-look">
    <g className="gl-ill-blink">
      <ellipse cx="210" cy="190" rx="6.5" ry="8" fill={INK} />
      <ellipse cx="250" cy="190" rx="6.5" ry="8" fill={INK} />
      <circle cx="212.5" cy="186.5" r="2.2" fill="var(--brand-white)" />
      <circle cx="252.5" cy="186.5" r="2.2" fill="var(--brand-white)" />
    </g>
    </g>
    {/* Mejillas, nariz, bigote y sonrisa */}
    <circle cx="194" cy="214" r="10" fill="var(--brand-orange)" opacity="0.32" />
    <circle cx="266" cy="214" r="10" fill="var(--brand-orange)" opacity="0.32" />
    <path d="M230 194 q12 14 -2 20" fill={SKIN_SHADE} stroke={INK} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M214 238 Q230 258 246 238 Z" fill="#7a1a12" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
    <path d="M222 247 q8 5 16 0" fill="none" stroke="#ff8a7a" strokeWidth="4" strokeLinecap="round" />
    <path
      d="M230 222 C218 212 198 216 192 230 C204 226 214 232 230 228 C246 232 256 226 268 230 C262 216 242 212 230 222 Z"
      fill={HAIR}
      stroke={INK}
      strokeWidth="3.5"
      strokeLinejoin="round"
    />

    {/* Gorro de chef con pliegues */}
    <g className="gl-ill-hat">
      <path
        d="M182 132 C150 130 148 86 182 84 C186 50 228 42 246 66 C266 46 306 62 294 94 C320 100 312 136 282 132 Z"
        fill="var(--brand-white)"
        stroke={INK}
        strokeWidth="5"
        strokeLinejoin="round"
      />
      <path d="M200 92 q10 -12 24 -4 M246 84 q14 -6 22 6" fill="none" stroke={COAT_SHADE} strokeWidth="5" strokeLinecap="round" />
      <rect x="176" y="126" width="108" height="38" rx="9" fill="var(--brand-white)" stroke={INK} strokeWidth="5" />
      <g stroke={INK} strokeWidth="3" strokeLinecap="round">
        <line x1="196" y1="132" x2="196" y2="158" />
        <line x1="214" y1="132" x2="214" y2="158" />
        <line x1="232" y1="132" x2="232" y2="158" />
        <line x1="250" y1="132" x2="250" y2="158" />
        <line x1="268" y1="132" x2="268" y2="158" />
      </g>
    </g>

    {/* Meson con tabla, tomate y cuchillo */}
    <rect x="10" y="420" width="440" height="100" rx="26" fill="var(--brand-orange)" stroke={INK} strokeWidth="5" />
    <rect x="10" y="420" width="440" height="22" rx="11" fill="var(--brand-cream)" stroke={INK} strokeWidth="5" />
    <path d="M60 470 h60 M170 470 h40 M300 470 h80" stroke={INK} strokeWidth="4" strokeLinecap="round" opacity="0.25" />
    <rect x="322" y="404" width="112" height="20" rx="8" fill="#c98a4b" stroke={INK} strokeWidth="4" />
    <circle cx="350" cy="396" r="13" fill="var(--brand-red)" stroke={INK} strokeWidth="4" />
    <path d="M350 383 q4 -6 10 -4" fill="none" stroke="#1e8f4e" strokeWidth="4" strokeLinecap="round" />
    <path d="M374 400 L420 392 L422 400 L376 404 Z" fill="#d9d9d9" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
    <rect x="416" y="390" width="26" height="11" rx="4" fill={INK} transform="rotate(-8 429 395)" />
  </svg>
  );
};

// Cliente comiendo en la mesa (landing 9.3): da un mordisco a una hamburguesa, la bolsa de GoEats
// al lado y papas con vapor. Mismo estilo plano con trazo negro.
const SHIRT_SHADE = "color-mix(in srgb, var(--brand-yellow) 70%, var(--brand-orange))";
const BUN = "#e0a050";

export const CustomerIllustration: React.FC = () => {
  const ref = useAnimeScene<SVGSVGElement>((scope) => customerMotion(scope.root as Element));
  return (
  <svg ref={ref} viewBox="0 0 460 520" className="gl-ill-svg" role="img" aria-label="Ilustración de una persona comiendo su pedido">
    {/* Fondo */}
    <circle cx="230" cy="240" r="200" fill="var(--brand-orange)" />
    <circle cx="230" cy="240" r="164" fill="none" stroke="var(--brand-white)" strokeWidth="3" strokeDasharray="2 14" strokeLinecap="round" opacity="0.6" />
    <g fill="var(--brand-white)">
      <path className="sc-twinkle" d="M70 96 l6 16 l16 6 l-16 6 l-6 16 l-6 -16 l-16 -6 l16 -6 z" />
      <path className="sc-twinkle sc-twinkle--2" d="M396 150 l4 10 l10 4 l-10 4 l-4 10 l-4 -10 l-10 -4 l10 -4 z" />
    </g>

    {/* Corazones de gusto que suben despues de cada mordisco */}
    <g fill="var(--brand-red)" stroke={INK} strokeWidth="3" strokeLinejoin="round">
      <path className="sc-heart" d="M300 120 c-6 -10 -22 -6 -18 6 c2 8 18 18 18 18 s16 -10 18 -18 c4 -12 -12 -16 -18 -6 z" />
      <path className="sc-heart sc-heart--2" d="M340 150 c-4 -7 -15 -4 -12 4 c1 6 12 12 12 12 s11 -6 12 -12 c3 -8 -8 -11 -12 -4 z" />
    </g>

    {/* Vapor de las papas */}
    <g className="sc-steam" fill="none" stroke="var(--brand-white)" strokeWidth="6" strokeLinecap="round">
      <path d="M86 364 q-10 -18 0 -34 q10 -16 0 -32" />
      <path d="M114 358 q-10 -18 0 -34 q10 -16 0 -32" />
      <path d="M142 364 q-10 -18 0 -34 q10 -16 0 -32" />
    </g>

    {/* Cuello y cuerpo con camiseta */}
    <rect x="214" y="236" width="32" height="26" rx="8" fill={SKIN_SHADE} stroke={INK} strokeWidth="5" />
    <path d="M148 430 L156 304 Q160 262 202 258 L258 258 Q300 262 304 304 L312 430 Z" fill="var(--brand-yellow)" />
    <path d="M258 258 Q300 262 304 304 L312 430 L282 430 L276 300 Z" fill={SHIRT_SHADE} />
    <path d="M148 430 L156 304 Q160 262 202 258 L258 258 Q300 262 304 304 L312 430 Z" fill="none" stroke={INK} strokeWidth="5" strokeLinejoin="round" />
    <path d="M206 258 Q230 284 254 258" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" />
    <image href="/brand/boca-negra.png" x="204" y="320" width="52" height="46" />

    {/* Brazo izquierdo apoyado en la mesa */}
    <path d="M166 300 Q128 340 160 404" fill="none" stroke={INK} strokeWidth="46" strokeLinecap="round" />
    <path d="M166 300 Q128 340 160 404" fill="none" stroke="var(--brand-yellow)" strokeWidth="36" strokeLinecap="round" />
    <circle cx="164" cy="408" r="16" fill={SKIN} stroke={INK} strokeWidth="5" />

    {/* Cabeza */}
    <circle cx="172" cy="198" r="13" fill={SKIN} stroke={INK} strokeWidth="5" />
    <circle cx="288" cy="198" r="13" fill={SKIN} stroke={INK} strokeWidth="5" />
    <circle cx="230" cy="194" r="58" fill={SKIN} stroke={INK} strokeWidth="5" />
    <path
      d="M172 190 C164 128 214 116 238 124 C276 116 300 146 288 190 C280 162 262 154 246 160 C226 148 194 156 172 190 Z"
      fill={HAIR}
      stroke={INK}
      strokeWidth="4"
      strokeLinejoin="round"
    />
    {/* Ojos cerrados de gusto */}
    <path d="M198 194 q11 -11 22 0" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" />
    <path d="M238 194 q11 -11 22 0" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" />
    <circle className="sc-cheek" cx="194" cy="214" r="10" fill="var(--brand-red)" opacity="0.3" />
    <circle className="sc-cheek" cx="266" cy="214" r="10" fill="var(--brand-red)" opacity="0.3" />
    {/* Boca: se abre, muerde y mastica */}
    <ellipse className="sc-mouth" cx="236" cy="230" rx="15" ry="11" fill="#7a1a12" stroke={INK} strokeWidth="4" />
    {/* Migas que saltan con el mordisco */}
    <g className="sc-crumbs" fill="#e0a050" stroke={INK} strokeWidth="2">
      <circle cx="254" cy="232" r="4" />
      <circle cx="258" cy="222" r="3" />
      <circle cx="250" cy="242" r="3.5" />
    </g>

    {/* Brazo derecho llevando la hamburguesa a la boca */}
    <path d="M296 300 Q338 292 326 246" fill="none" stroke={INK} strokeWidth="46" strokeLinecap="round" />
    <path d="M296 300 Q338 292 326 246" fill="none" stroke="var(--brand-yellow)" strokeWidth="36" strokeLinecap="round" />

    {/* Hamburguesa: va a la boca, se da el mordisco y vuelve */}
    <g className="sc-bite">
      <path d="M262 214 Q300 168 338 214 Z" fill={BUN} stroke={INK} strokeWidth="4.5" strokeLinejoin="round" />
      <g fill="var(--brand-cream)">
        <ellipse cx="290" cy="196" rx="3" ry="2" />
        <ellipse cx="306" cy="190" rx="3" ry="2" />
        <ellipse cx="318" cy="200" rx="3" ry="2" />
      </g>
      <path d="M260 216 q10 8 20 0 q10 8 20 0 q10 8 20 0 q10 8 20 0" fill="none" stroke="#1e8f4e" strokeWidth="7" strokeLinecap="round" />
      <rect x="264" y="222" width="74" height="14" rx="7" fill="#6b3a1e" stroke={INK} strokeWidth="4" />
      <path d="M268 238 h66 l-6 8 h-54 z" fill="var(--brand-yellow)" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
      <rect x="266" y="244" width="70" height="14" rx="7" fill={BUN} stroke={INK} strokeWidth="4.5" />
      <circle cx="326" cy="252" r="16" fill={SKIN} stroke={INK} strokeWidth="5" />
    </g>

    {/* Mesa */}
    <rect x="10" y="420" width="440" height="100" rx="26" fill="var(--brand-red)" stroke={INK} strokeWidth="5" />
    <rect x="10" y="420" width="440" height="22" rx="11" fill="var(--brand-cream)" stroke={INK} strokeWidth="5" />

    {/* Papas en su caja */}
    <g stroke={INK} strokeWidth="3.5" strokeLinejoin="round">
      <rect x="92" y="352" width="10" height="40" rx="3" fill="var(--brand-yellow)" transform="rotate(-10 97 372)" />
      <rect x="108" y="346" width="10" height="44" rx="3" fill="var(--brand-yellow)" />
      <rect x="124" y="350" width="10" height="40" rx="3" fill="var(--brand-yellow)" transform="rotate(8 129 370)" />
      <path d="M84 372 L148 372 L140 424 L92 424 Z" fill="var(--brand-white)" strokeWidth="5" />
    </g>
    <image href="/brand/boca-roja.png" x="100" y="384" width="32" height="28" />

    {/* Bolsa de GoEats: se mece un poco */}
    <g className="sc-wobble">
    <path d="M356 344 q0 -30 28 -30 q28 0 28 30" fill="none" stroke={INK} strokeWidth="6" strokeLinecap="round" />
    <path d="M340 340 L428 340 L436 428 L332 428 Z" fill="#c98a4b" stroke={INK} strokeWidth="5" strokeLinejoin="round" />
    <path d="M340 340 L352 356 L416 356 L428 340" fill="none" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
    <image href="/brand/boca-negra.png" x="358" y="368" width="52" height="46" />
    </g>
  </svg>
  );
};

// La moto con el repartidor, sola: la usan la escena de abajo, la escena de Loja y "Como funciona".
// Capas como en Lottie: las ruedas giran en el piso, la carroceria sube y baja con la suspension,
// el repartidor y la caja siguen el movimiento un poco despues, y la bufanda flamea.
const RED_DARK = "#a51b10";
const YELLOW_DARK = "#e0a400";
const JACKET = "#1f1f1f";
const PANTS = "#2f3542";

export const RiderScooter: React.FC = () => {
  const id = React.useId().replace(/:/g, "");
  return (
    <g className="sc-scooter">
      <defs>
        <linearGradient id={`${id}-beam`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#ffe27a" stopOpacity="0.85" />
          <stop offset="1" stopColor="#ffe27a" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* Sombra en el piso: se achica cuando la moto sube */}
      <ellipse className="sc-ground-shadow" cx="296" cy="349" rx="156" ry="8" fill="#000000" opacity="0.16" />

      {/* Humo del escape: crece, sube y se apaga */}
      <g className="sc-puffs" fill="#efe9dc" stroke={INK} strokeWidth="2.5">
        <circle cx="134" cy="300" r="9" />
        <circle cx="134" cy="300" r="9" />
        <circle cx="134" cy="300" r="9" />
      </g>

      {/* Ruedas: no suben con la suspension */}
      {[200, 390].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy="312" r="35" fill={INK} />
          <circle cx={cx} cy="312" r="23" fill="#ece6d8" />
          <g className="sc-spin">
            <circle cx={cx} cy="312" r="23" fill="none" />
            {[0, 72, 144, 216, 288].map((a) => (
              <line key={a} x1={cx} y1="312" x2={cx} y2="291" stroke="#7a7a7a" strokeWidth="4" strokeLinecap="round" transform={`rotate(${a} ${cx} 312)`} />
            ))}
          </g>
          <circle cx={cx} cy="312" r="7" fill="#2b2b2b" />
          <path className="sc-blur" d={`M${cx - 27} ${298} A30 30 0 0 1 ${cx - 4} ${283}`} fill="none" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" />
        </g>
      ))}

      {/* Todo lo que va sobre la suspension */}
      <g className="sc-body">
        {/* Luz del faro */}
        <polygon className="sc-beam" points="420,216 486,192 486,254 420,232" fill={`url(#${id}-beam)`} />

        {/* Escape */}
        <rect x="138" y="292" width="42" height="11" rx="5.5" fill="#9a9a9a" stroke={INK} strokeWidth="4" />

        {/* Caja de reparto con la boca de GoEats y la comida caliente adentro */}
        <g className="sc-box">
          <g className="sc-steam" fill="none" stroke="#cfc4ad" strokeWidth="4.5" strokeLinecap="round">
            <path d="M146 142 q-9 -12 0 -24 q9 -12 0 -24" />
            <path d="M170 138 q-9 -12 0 -24 q9 -12 0 -24" />
            <path d="M194 142 q-9 -12 0 -24 q9 -12 0 -24" />
          </g>
          <rect x="114" y="148" width="104" height="90" rx="14" fill="var(--brand-yellow)" />
          <path d="M196 148 h8 q14 0 14 14 v62 q0 14 -14 14 h-8 z" fill={YELLOW_DARK} />
          <rect x="114" y="148" width="104" height="90" rx="14" fill="none" stroke={INK} strokeWidth="5" />
          <path d="M116 170 H216" stroke={INK} strokeWidth="4" />
          <path d="M128 159 h34" stroke="#ffffff" strokeWidth="5" strokeLinecap="round" opacity="0.75" />
          <image href="/brand/boca-negra.png" x="138" y="180" width="54" height="48" />
        </g>

        {/* Carroceria: sombra abajo y brillo arriba */}
        <path d="M150 300 Q145 236 215 232 L272 232 Q262 300 302 300 Z" fill="var(--brand-red)" />
        <path d="M153 300 Q152 274 168 264 Q204 288 300 290 L302 300 Z" fill={RED_DARK} />
        <path d="M150 300 Q145 236 215 232 L272 232 Q262 300 302 300 Z" fill="none" stroke={INK} strokeWidth="5" strokeLinejoin="round" />
        <path d="M168 252 Q186 240 214 240" fill="none" stroke="#ffffff" strokeWidth="5" strokeLinecap="round" opacity="0.6" />
        <path d="M204 232 Q208 216 228 216 L270 216 Q282 216 280 232 Z" fill="#2b2b2b" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
        <rect x="268" y="284" width="98" height="18" rx="9" fill={RED_DARK} stroke={INK} strokeWidth="5" />
        <path d="M350 302 L386 206 L406 212 L374 302 Z" fill="var(--brand-red)" stroke={INK} strokeWidth="5" strokeLinejoin="round" />
        <path d="M364 284 L390 216" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" opacity="0.55" />
        <path d="M352 288 Q390 260 428 288" fill="none" stroke={INK} strokeWidth="7" strokeLinecap="round" />
        <path d="M356 287 Q390 264 424 287" fill="none" stroke="var(--brand-red)" strokeWidth="3" strokeLinecap="round" />
        <circle cx="414" cy="224" r="10" fill="var(--brand-yellow)" stroke={INK} strokeWidth="4" />
        <circle cx="417" cy="221" r="3" fill="#ffffff" />
        <line x1="376" y1="203" x2="412" y2="196" stroke={INK} strokeWidth="8" strokeLinecap="round" />
        <line x1="398" y1="198" x2="404" y2="182" stroke={INK} strokeWidth="4" strokeLinecap="round" />
        <ellipse cx="406" cy="178" rx="8" ry="5" fill="#cfe8ff" stroke={INK} strokeWidth="3.5" />

        {/* Repartidor: sigue a la moto con un poco de retraso */}
        <g className="sc-rider">
          {/* Pierna y zapato */}
          <path d="M262 230 L316 240 L330 284" fill="none" stroke={INK} strokeWidth="28" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M262 230 L316 240 L330 284" fill="none" stroke={PANTS} strokeWidth="19" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M316 280 h26 q10 0 10 10 v4 h-38 z" fill={INK} />

          {/* Chaqueta con franja reflectiva */}
          <path d="M232 234 L258 162 L304 166 L294 236 Z" fill={JACKET} />
          <path d="M284 165 L304 166 L294 236 L276 236 Z" fill="#000000" opacity="0.4" />
          <path d="M240 212 L298 217" stroke="var(--brand-yellow)" strokeWidth="6" />
          <path d="M232 234 L258 162 L304 166 L294 236 Z" fill="none" stroke={INK} strokeWidth="5" strokeLinejoin="round" />

          {/* Brazo al manubrio */}
          <path d="M290 178 Q336 184 384 200" fill="none" stroke={INK} strokeWidth="23" strokeLinecap="round" />
          <path d="M290 178 Q336 184 384 200" fill="none" stroke={JACKET} strokeWidth="15" strokeLinecap="round" />
          <path d="M352 190 L360 192" stroke="var(--brand-yellow)" strokeWidth="13" />
          <circle cx="386" cy="200" r="11" fill="#2b2b2b" stroke={INK} strokeWidth="4" />

          {/* Bufanda roja: dos puntas que flamean */}
          <path className="sc-scarf-1" d="M262 168 Q236 156 212 168 Q228 172 238 178 Q250 180 262 174 Z" fill="var(--brand-red)" stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
          <path className="sc-scarf-2" d="M262 172 Q240 172 222 188 Q238 188 248 190 Q258 188 264 178 Z" fill={RED_DARK} stroke={INK} strokeWidth="3.5" strokeLinejoin="round" />
          {/* Formas alternas de la bufanda: anime.js transforma una en otra (no se ven) */}
          <path className="sc-scarf-alt-1" d="M262 168 Q238 148 208 156 Q226 168 236 174 Q250 178 262 174 Z" fill="none" visibility="hidden" />
          <path className="sc-scarf-alt-2" d="M262 172 Q236 164 214 176 Q232 184 246 186 Q258 186 264 178 Z" fill="none" visibility="hidden" />
          <path d="M256 160 Q276 172 298 162 L296 174 Q276 182 256 172 Z" fill="var(--brand-red)" stroke={INK} strokeWidth="4" strokeLinejoin="round" />

          {/* Casco con visera; un brillo cruza la visera de vez en cuando */}
          <g className="sc-head">
            <circle cx="284" cy="128" r="33" fill="var(--brand-yellow)" />
            <path d="M284 95 A33 33 0 0 0 284 161 A24 33 0 0 1 284 95 Z" fill={YELLOW_DARK} />
            <circle cx="284" cy="128" r="33" fill="none" stroke={INK} strokeWidth="5" />
            <path d="M257 122 Q262 100 288 95" fill="none" stroke="var(--brand-red)" strokeWidth="7" strokeLinecap="round" />
            <path d="M290 114 Q320 116 318 140 L294 142 Q284 128 290 114 Z" fill={INK} />
            <path className="sc-glint" d="M298 120 L312 122" stroke="#ffffff" strokeWidth="3.5" strokeLinecap="round" />
          </g>
        </g>
      </g>
    </g>
  );
};

// Un pedazo de ciudad que se repite: se dibuja dos veces seguidas y se desliza para dar la vuelta sin cortes
const Twice: React.FC<{ className: string; width: number; children: React.ReactNode }> = ({ className, width, children }) => (
  <g className={`sc-loop ${className}`}>
    <g>{children}</g>
    <g transform={`translate(${width} 0)`}>{children}</g>
  </g>
);

const HILL_FAR = "color-mix(in srgb, var(--brand-orange) 18%, var(--brand-cream))";
const HILL_NEAR = "color-mix(in srgb, var(--brand-orange) 32%, var(--brand-cream))";
const LEAF = "#1e8f4e";
const LEAF_LIGHT = "#35b06c";

// Repartidor en moto cruzando Loja: cerros al fondo, la catedral y casas de teja en el medio,
// postes y arboles adelante. Cada capa pasa a su velocidad, como en una camara que sigue a la moto.
export const RiderIllustration: React.FC = () => {
  const id = React.useId().replace(/:/g, "");
  const ref = useAnimeScene<SVGSVGElement>((scope) => rideSceneMotion(scope.root as Element));
  return (
    <svg ref={ref} viewBox="0 0 520 520" className="gl-ill-svg sc-ride-scene" role="img" aria-label="Ilustración de un repartidor de GoEats en moto recorriendo Loja">
      <defs>
        <clipPath id={`${id}-clip`}>
          <rect x="6" y="-34" width="508" height="448" rx="40" />
        </clipPath>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff0c2" />
          <stop offset="1" stopColor="#fffaf0" />
        </linearGradient>
      </defs>
      <g transform="translate(0 70)">
        <g clipPath={`url(#${id}-clip)`}>
          <rect x="6" y="-34" width="508" height="448" fill={`url(#${id}-sky)`} />

          {/* Sol: el brillo respira y los rayos giran despacio */}
          <circle className="sc-sun-glow" cx="410" cy="56" r="66" fill="var(--brand-yellow)" opacity="0.25" />
          <g className="sc-rays" stroke="var(--brand-yellow)" strokeWidth="6" strokeLinecap="round">
            {Array.from({ length: 10 }, (_, i) => (
              <line key={i} x1="410" y1="-6" x2="410" y2="6" transform={`rotate(${i * 36} 410 56)`} />
            ))}
          </g>
          <circle cx="410" cy="56" r="40" fill="var(--brand-yellow)" stroke={INK} strokeWidth="4" />
          <path d="M392 40 q10 -8 22 -6" fill="none" stroke="#ffffff" strokeWidth="5" strokeLinecap="round" opacity="0.7" />

          {/* Nubes que van y vienen */}
          <g className="sc-clouds" fill="#ffffff" stroke={INK} strokeWidth="3.5" strokeLinejoin="round">
            <path d="M58 70 q0 -22 24 -22 q8 -18 30 -12 q20 -6 26 14 q20 2 18 20 z" />
            <path d="M236 30 q0 -16 18 -16 q6 -14 22 -9 q15 -4 19 10 q15 2 13 15 z" />
          </g>

          {/* Cerros que rodean Loja, lo mas lejano: pasan muy despacio */}
          <Twice className="sc-loop--far" width={520}>
            <path d="M0 330 L0 186 Q60 128 120 168 Q170 110 240 158 Q300 98 370 162 Q430 120 520 186 L520 330 Z" fill={HILL_FAR} />
            <path d="M0 330 L0 220 Q80 176 160 208 Q240 166 330 204 Q420 174 520 220 L520 330 Z" fill={HILL_NEAR} />
          </Twice>

          {/* La ciudad: edificios, casas de teja y la catedral con sus dos torres */}
          <Twice className="sc-loop--mid" width={520}>
            <g stroke={INK} strokeWidth="3.5" strokeLinejoin="round">
              <rect x="14" y="196" width="62" height="136" rx="6" fill="var(--brand-cream)" />
              <rect x="92" y="252" width="72" height="80" fill="#ffffff" />
              <path d="M84 254 L128 222 L172 254 Z" fill="var(--brand-red)" />
              <rect x="190" y="166" width="28" height="166" fill="var(--brand-cream)" />
              <rect x="258" y="166" width="28" height="166" fill="var(--brand-cream)" />
              <rect x="216" y="214" width="44" height="118" fill="#ffffff" />
              <path d="M186 166 L204 134 L222 166 Z M254 166 L272 134 L290 166 Z" fill="var(--brand-red)" />
              <circle cx="238" cy="240" r="9" fill="var(--brand-yellow)" />
              <path d="M228 332 V300 Q238 288 248 300 V332 Z" fill={INK} />
              <rect x="304" y="210" width="64" height="122" rx="6" fill={HILL_NEAR} />
              <rect x="382" y="262" width="66" height="70" fill="#ffffff" />
              <path d="M374 264 L415 236 L456 264 Z" fill="var(--brand-orange)" />
              <rect x="462" y="188" width="50" height="144" rx="6" fill="var(--brand-cream)" />
            </g>
            <g fill="var(--brand-yellow)" stroke={INK} strokeWidth="2.5">
              <rect x="28" y="214" width="12" height="15" rx="2" />
              <rect x="50" y="214" width="12" height="15" rx="2" className="sc-window" />
              <rect x="28" y="244" width="12" height="15" rx="2" className="sc-window sc-window--2" />
              <rect x="104" y="270" width="14" height="16" rx="2" />
              <rect x="138" y="270" width="14" height="16" rx="2" className="sc-window" />
              <rect x="318" y="228" width="12" height="15" rx="2" />
              <rect x="342" y="228" width="12" height="15" rx="2" className="sc-window sc-window--2" />
              <rect x="318" y="258" width="12" height="15" rx="2" className="sc-window" />
              <rect x="396" y="280" width="14" height="16" rx="2" />
              <rect x="476" y="206" width="12" height="15" rx="2" className="sc-window" />
            </g>
          </Twice>

          {/* Adelante, postes de luz y arboles: pasan rapido */}
          <Twice className="sc-loop--near" width={520}>
            <g>
              <rect x="56" y="232" width="7" height="100" fill={INK} />
              <path d="M59 236 q0 -16 20 -16 h8" fill="none" stroke={INK} strokeWidth="6" strokeLinecap="round" />
              <circle cx="88" cy="226" r="7" fill="var(--brand-yellow)" stroke={INK} strokeWidth="3" />
              <rect x="244" y="270" width="12" height="62" fill="#6b3a1e" stroke={INK} strokeWidth="3" />
              <circle cx="250" cy="250" r="34" fill={LEAF} stroke={INK} strokeWidth="3.5" />
              <circle cx="238" cy="240" r="13" fill={LEAF_LIGHT} />
              <rect x="416" y="232" width="7" height="100" fill={INK} />
              <path d="M419 236 q0 -16 20 -16 h8" fill="none" stroke={INK} strokeWidth="6" strokeLinecap="round" />
              <circle cx="448" cy="226" r="7" fill="var(--brand-yellow)" stroke={INK} strokeWidth="3" />
            </g>
          </Twice>

          {/* Calle con bordillo y lineas que corren */}
          <rect x="0" y="330" width="520" height="90" fill="#262626" />
          <rect x="0" y="324" width="520" height="9" fill="var(--brand-cream)" stroke={INK} strokeWidth="3" />
          <line className="sc-road" x1="-60" y1="378" x2="580" y2="378" stroke="#ffffff" strokeWidth="6" strokeDasharray="34 26" />

          {/* Lineas de velocidad */}
          <g className="sc-speed" stroke={INK} strokeWidth="5" strokeLinecap="round" opacity="0.3">
            <line x1="40" y1="200" x2="100" y2="200" />
            <line x1="58" y1="236" x2="108" y2="236" />
            <line x1="30" y1="272" x2="94" y2="272" />
          </g>

          <RiderScooter />
        </g>
      </g>
    </svg>
  );
};

// Escena del inicio, como la caja abierta de la plantilla de los jefes: la caja de GoEats con la comida,
// la bolsa de papel con la boca y los tickets del pedido, con sombras planas hacia arriba a la izquierda.
// Se dibuja pegada a la esquina de abajo a la izquierda y sale del borde.
const KRAFT = "#c98a4b";
const KRAFT_DARK = "#a86d34";
const KRAFT_TOP = "#e0a050";
// Cada parte que se mueve va en su propia capa: asi la mueve la tarjeta grafica y el scroll no se traba
const HeroLayer: React.FC<{ className?: string; children: React.ReactNode }> = ({ className = "", children }) => (
  <svg viewBox="0 0 1000 820" className={`gl-hero-layer ${className}`.trim()}>
    {children}
  </svg>
);

export const HeroScene: React.FC = () => {
  const ref = useAnimeScene<HTMLDivElement>((scope) => heroMotion(scope.root as Element));
  return (
  <div ref={ref} className="gl-hero-scene" aria-hidden="true">
    <HeroLayer>
      {/* Sombras planas, como la luz de la foto de la plantilla */}
      <g className="hs-shadow">
        <path d="M-40 300 L250 300 L330 330 L330 820 L-40 820 Z" />
        <path d="M300 480 L380 120 L820 80 L860 400 L840 820 L300 820 Z" />
      </g>

      {/* Bolsa de papel con la boca y GOEATS */}
      <g className="hs-bag">
        <polygon points="40,380 330,380 400,410 110,410" fill={KRAFT_TOP} stroke={INK} strokeWidth="5" strokeLinejoin="round" />
        <polygon points="330,380 400,410 400,840 330,820" fill={KRAFT_DARK} stroke={INK} strokeWidth="5" strokeLinejoin="round" />
        <rect x="40" y="410" width="290" height="420" fill={KRAFT} stroke={INK} strokeWidth="5" />
        <ellipse cx="220" cy="396" rx="42" ry="8" fill={INK} />
        <image href="/brand/boca-negra.png" x="100" y="450" width="170" height="150" />
        <text x="185" y="680" textAnchor="middle" fontSize="64" fontWeight="900" fill={INK} letterSpacing="2" className="hs-word">
          GOEATS
        </text>
      </g>
    </HeroLayer>
    <HeroLayer className="hs-lid">
      {/* Tapa abierta por dentro, con la frase impresa */}
      <g className="hs-lid">
        <polygon points="430,470 860,440 885,150 455,190" fill="var(--brand-orange)" stroke={INK} strokeWidth="5" strokeLinejoin="round" />
        <g transform="rotate(-5 670 310)">
          <text x="670" y="292" textAnchor="middle" fontSize="66" fontWeight="900" fill="var(--brand-cream)" letterSpacing="1" className="hs-word">
            LA COMIDA
          </text>
          <text x="640" y="362" textAnchor="middle" fontSize="66" fontWeight="900" fill="var(--brand-cream)" letterSpacing="1" className="hs-word">
            DE LOJA
          </text>
        </g>
      </g>
    </HeroLayer>
    <HeroLayer>
      {/* Fondo de la caja por dentro */}
      <polygon points="370,565 900,525 860,440 430,470" fill="var(--brand-cream)" stroke={INK} strokeWidth="5" strokeLinejoin="round" />
    </HeroLayer>
    <HeroLayer className="hs-food">
      {/* Comida asomando: hamburguesa, papas y bebida */}
      <g className="hs-food">
        {/* Vapor de la comida recien hecha */}
        <g className="sc-steam" fill="none" stroke="var(--brand-white)" strokeWidth="7" strokeLinecap="round">
          <path d="M480 440 q-12 -20 0 -40 q12 -20 0 -40" />
          <path d="M520 430 q-12 -20 0 -40 q12 -20 0 -40" />
          <path d="M660 390 q-12 -20 0 -40 q12 -20 0 -40" />
        </g>
        {/* Hamburguesa */}
        <path d="M445 520 Q505 420 565 512 Z" fill={KRAFT_TOP} stroke={INK} strokeWidth="5" strokeLinejoin="round" />
        <g fill="var(--brand-cream)">
          <ellipse cx="490" cy="478" rx="5" ry="3" />
          <ellipse cx="515" cy="466" rx="5" ry="3" />
          <ellipse cx="530" cy="486" rx="5" ry="3" />
        </g>
        <path d="M440 520 q12 -10 24 0 q12 -10 24 0 q12 -10 24 0 q12 -10 24 0 q12 -10 24 0 l0 10 l-120 0 Z" fill="#1e8f4e" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
        <rect x="442" y="530" width="126" height="22" rx="10" fill="#6b3a1e" stroke={INK} strokeWidth="5" />

        {/* Papas en su caja */}
        <g className="hs-fries">
          <g fill="var(--brand-yellow)" stroke={INK} strokeWidth="4">
            <rect x="608" y="420" width="16" height="90" rx="4" transform="rotate(-8 616 465)" />
            <rect x="632" y="404" width="16" height="100" rx="4" />
            <rect x="656" y="414" width="16" height="96" rx="4" transform="rotate(6 664 462)" />
            <rect x="680" y="428" width="16" height="84" rx="4" transform="rotate(12 688 470)" />
          </g>
          <path d="M596 480 L712 474 L700 560 L606 564 Z" fill="var(--brand-red)" stroke={INK} strokeWidth="5" strokeLinejoin="round" />
          <image href="/brand/boca-crema.png" x="630" y="494" width="46" height="40" />
        </g>

        {/* Bebida con pajilla */}
        <path d="M800 360 L812 300" stroke="var(--brand-red)" strokeWidth="9" strokeLinecap="round" />
        <rect x="752" y="356" width="92" height="20" rx="8" fill="var(--brand-white)" stroke={INK} strokeWidth="5" />
        <path d="M758 376 L838 376 L826 540 L770 540 Z" fill="var(--brand-white)" stroke={INK} strokeWidth="5" strokeLinejoin="round" />
        <path d="M764 430 L832 430 L828 470 L768 470 Z" fill="var(--brand-yellow)" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      </g>
    </HeroLayer>
    <HeroLayer>
      {/* Frente de la caja */}
      <polygon points="370,565 900,525 935,790 400,840" fill="var(--brand-red)" stroke={INK} strokeWidth="5" strokeLinejoin="round" />
      <g transform="rotate(-4 660 690)">
        <image href="/brand/boca-crema.png" x="520" y="640" width="84" height="74" />
        <text x="720" y="700" textAnchor="middle" fontSize="54" fontWeight="900" fill="var(--brand-cream)" letterSpacing="2" className="hs-word">
          GOEATS
        </text>
        <text x="700" y="740" textAnchor="middle" fontSize="18" fontWeight="800" fill="var(--brand-cream)" letterSpacing="3">
          A TU PUERTA
        </text>
      </g>
      {/* Tickets del pedido, como las guias de la plantilla */}
      <g className="hs-tickets">
        <g transform="rotate(-12 300 790)">
          <rect x="210" y="730" width="170" height="130" rx="8" fill="var(--brand-white)" stroke={INK} strokeWidth="4" />
          <rect x="210" y="730" width="170" height="30" rx="8" fill="var(--brand-red)" stroke={INK} strokeWidth="4" />
          <text x="295" y="752" textAnchor="middle" fontSize="16" fontWeight="900" fill="var(--brand-white)" letterSpacing="2">TU PEDIDO</text>
          <g stroke={INK} strokeWidth="4" strokeLinecap="round">
            <line x1="228" y1="782" x2="330" y2="782" />
            <line x1="228" y1="802" x2="360" y2="802" />
            <line x1="228" y1="822" x2="310" y2="822" />
          </g>
        </g>
        <g transform="rotate(8 470 800)">
          <rect x="400" y="752" width="150" height="120" rx="8" fill="var(--brand-cream)" stroke={INK} strokeWidth="4" />
          <rect x="400" y="752" width="150" height="28" rx="8" fill="var(--brand-yellow)" stroke={INK} strokeWidth="4" />
          <text x="475" y="772" textAnchor="middle" fontSize="15" fontWeight="900" fill={INK} letterSpacing="2">EN CAMINO</text>
          <g stroke={INK} strokeWidth="4" strokeLinecap="round">
            <line x1="416" y1="802" x2="520" y2="802" />
            <line x1="416" y1="822" x2="490" y2="822" />
          </g>
        </g>
      </g>
    </HeroLayer>
  </div>
  );
};
