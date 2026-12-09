import { type CSSProperties, type ReactNode } from "react";
import {
  AlertTriangle, ArrowRight, Armchair, Banknote, Bell, BellRing, Bike, CakeSlice, Car, CheckCircle2, ChefHat, Circle,
  Clock, CreditCard, CupSoda, Drumstick, FlaskConical, Flame, Gift, Hand, Hourglass, KeyRound, Landmark, Leaf,
  Lightbulb, Lock, Map, MapPin, Monitor, Package, PartyPopper, Phone, Printer, Receipt, Repeat, Rocket, Salad,
  Sandwich, Save, Search, Shield, ShoppingBag, ShoppingCart, Siren, Soup, Sparkles, Star, Store, Ticket, Timer,
  Trash2, Truck, UtensilsCrossed, Wallet, Wrench, XCircle, Zap, type LucideIcon,
} from "lucide-react";

// Antes estos emojis se mostraban tal cual. Ahora cada uno se cambia por un icono de linea
// (lucide, el mismo de toda la app) que toma el color y el tamaño del texto donde esta.
type IconSpec = { icon: LucideIcon; color?: string; fill?: string };

const iconMap: Record<string, IconSpec> = {
  "✨": { icon: Sparkles },
  "⚠️": { icon: AlertTriangle },
  "⚠": { icon: AlertTriangle },
  "📍": { icon: MapPin },
  "🏪": { icon: Store },
  "🔍": { icon: Search },
  "🛎️": { icon: BellRing },
  "🛎": { icon: BellRing },
  "🔔": { icon: Bell },
  "🍽️": { icon: UtensilsCrossed },
  "🍽": { icon: UtensilsCrossed },
  "🛵": { icon: Bike },
  "🏍️": { icon: Bike },
  "🚲": { icon: Bike },
  "🚗": { icon: Car },
  "🚚": { icon: Truck },
  "🛍️": { icon: ShoppingBag },
  "🛍": { icon: ShoppingBag },
  "🛒": { icon: ShoppingCart },
  "🪑": { icon: Armchair },
  "🔑": { icon: KeyRound },
  "🔥": { icon: Flame },
  "🎉": { icon: PartyPopper },
  "⏳": { icon: Hourglass },
  "🟡": { icon: Circle, color: "#e0a800", fill: "#e0a800" },
  "🟢": { icon: Circle, color: "#1e8f4e", fill: "#1e8f4e" },
  "🔴": { icon: Circle, color: "#d42518", fill: "#d42518" },
  "💳": { icon: CreditCard },
  "🏦": { icon: Landmark },
  "🔁": { icon: Repeat },
  "🗺️": { icon: Map },
  "💵": { icon: Banknote },
  "💰": { icon: Wallet },
  "⚡": { icon: Zap },
  "🎁": { icon: Gift },
  "🧾": { icon: Receipt },
  "🖨️": { icon: Printer },
  "🧪": { icon: FlaskConical },
  "🕐": { icon: Clock },
  "⏱️": { icon: Timer },
  "🔒": { icon: Lock },
  "🚨": { icon: Siren },
  "🖥️": { icon: Monitor },
  "🛡️": { icon: Shield },
  "🍔": { icon: Sandwich },
  "🍳": { icon: ChefHat },
  "🍜": { icon: Soup },
  "🍝": { icon: Soup },
  "🌮": { icon: Sandwich },
  "🍹": { icon: CupSoda },
  "🍰": { icon: CakeSlice },
  "🥗": { icon: Salad },
  "🥬": { icon: Leaf },
  "🍗": { icon: Drumstick },
  "📦": { icon: Package },
  "🗑️": { icon: Trash2 },
  "🔧": { icon: Wrench },
  "💾": { icon: Save },
  "💡": { icon: Lightbulb },
  "📞": { icon: Phone },
  "🚀": { icon: Rocket },
  "✅": { icon: CheckCircle2 },
  "❌": { icon: XCircle },
  "👋": { icon: Hand },
  "👉": { icon: ArrowRight },
  "🎫": { icon: Ticket },
  "★": { icon: Star },
};

const iconStyle: CSSProperties = {
  display: "inline-block",
  width: "1em",
  height: "1em",
  verticalAlign: "-0.125em",
  marginRight: "0.3em",
  flexShrink: 0,
};

const emojiPattern = /(?:\p{Extended_Pictographic}️?|\p{Regional_Indicator}{2}|\d️?⃣)/gu;

function renderIcon(emoji: string, key?: string): ReactNode {
  const spec = iconMap[emoji] ?? iconMap[emoji.replace(/️/g, "")];
  // Un emoji que no esta en la lista no se muestra: la app usa solo iconos
  if (!spec) return null;
  const Icon = spec.icon;
  return (
    <Icon
      key={key}
      aria-hidden="true"
      focusable="false"
      strokeWidth={2.2}
      color={spec.color ?? "currentColor"}
      fill={spec.fill ?? "none"}
      style={iconStyle}
    />
  );
}

export function systemIconForEmoji(emoji: string): ReactNode {
  return renderIcon(emoji);
}

export function systemTextWithIcons(text: string): ReactNode {
  const parts: ReactNode[] = [];
  let cursor = 0;
  let index = 0;

  for (const match of text.matchAll(emojiPattern)) {
    const emoji = match[0];
    const start = match.index ?? cursor;
    if (start > cursor) parts.push(text.slice(cursor, start));
    parts.push(renderIcon(emoji, `icon-${index++}`));
    cursor = start + emoji.length;
  }

  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}
