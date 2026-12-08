const MAX_AMOUNT = 100000;

// Returns the amount as a number, or null when it can't be accepted as money
export function parseAmount(value: unknown, options: { allowZero?: boolean } = {}): number | null {
  const isNumeric = typeof value === "number" || (typeof value === "string" && value.trim() !== "");
  const amount = isNumeric ? Number(value) : NaN;

  if (!Number.isFinite(amount) || amount < 0 || amount > MAX_AMOUNT) return null;
  if (amount === 0 && !options.allowZero) return null;
  return amount;
}

// Cards go through a simulator until the real Payphone integration exists
export function simulatedPaymentsAllowed() {
  return process.env.ALLOW_SIMULATED_PAYMENTS === "true";
}

const MAX_PASSWORD_BYTES = 72; // bcrypt ignores anything after this

export function getPasswordError(password: unknown) {
  if (typeof password !== "string" || password.length < 8) {
    return "La contraseña debe tener al menos 8 caracteres.";
  }
  if (Buffer.byteLength(password) > MAX_PASSWORD_BYTES) {
    return "La contraseña no puede superar 72 caracteres.";
  }
  if (!/[a-zA-ZÀ-ÿ]/.test(password) || !/\d/.test(password)) {
    return "La contraseña debe combinar letras y números.";
  }
  return null;
}

export function isValidEmail(email: unknown) {
  return typeof email === "string" && email.length <= 191 && /^[^\s@"<>]+@[^\s@"<>]+\.[^\s@"<>]{2,}$/.test(email);
}

// Ecuadorian ID: province, third digit and module 10 check digit
export function isValidCedula(cedula: unknown) {
  if (typeof cedula !== "string" || !/^\d{10}$/.test(cedula)) return false;

  const province = Number(cedula.slice(0, 2));
  if (!((province >= 1 && province <= 24) || province === 30) || Number(cedula[2]) >= 6) return false;

  const sum = [...cedula.slice(0, 9)].reduce((total, digit, index) => {
    const doubled = Number(digit) * (index % 2 === 0 ? 2 : 1);
    return total + (doubled > 9 ? doubled - 9 : doubled);
  }, 0);

  return (10 - (sum % 10)) % 10 === Number(cedula[9]);
}

// Ecuadorian RUC: 13 digits. A person's RUC is their ID plus the branch number.
// Companies (third digit 9) and public entities (6) are checked by structure only,
// because many RUCs issued by the SRI no longer pass the old module 11 check.
export function isValidRuc(ruc: unknown) {
  if (typeof ruc !== "string" || !/^\d{13}$/.test(ruc)) return false;
  const third = Number(ruc[2]);
  if (third < 6) return isValidCedula(ruc.slice(0, 10)) && ruc.slice(10) !== "000";

  const province = Number(ruc.slice(0, 2));
  if (!((province >= 1 && province <= 24) || province === 30)) return false;
  if (third === 9) return ruc.slice(10) !== "000";
  if (third === 6) return ruc.slice(9) !== "0000";
  return false;
}

// Keeps digits only, so "171234567-8" and 1712345678 are read the same way
export function normalizeIdentification(value: unknown) {
  if (typeof value !== "string" && typeof value !== "number") return "";
  return String(value).replace(/\D/g, "");
}

export function isValidIdentification(value: string, allowRuc = true) {
  return isValidCedula(value) || (allowRuc && isValidRuc(value));
}

// Every stored value that belongs to the same person: an ID and that person's RUC
export function getSameIdentityValues(value: string) {
  if (isValidCedula(value)) return [value, `${value}001`];
  if (value.length === 13 && Number(value[2]) < 6) {
    return [...new Set([value, value.slice(0, 10), `${value.slice(0, 10)}001`])];
  }
  return [value];
}

// Shared by every register form. Returns the error to show, or null
export function getAccountError({ username, password, name, email, phone }: Record<string, unknown>) {
  if (typeof username !== "string" || !/^[\w.@+-]{3,30}$/.test(username)) {
    return "El usuario debe tener de 3 a 30 caracteres, sin espacios.";
  }
  if (typeof name !== "string" || !name.trim() || name.length > 150) {
    return "El nombre es requerido y no puede superar 150 caracteres.";
  }
  if (email && !isValidEmail(email)) {
    return "El correo no es válido.";
  }
  if (phone && (typeof phone !== "string" || !/^\+?\d[\d ()-]{6,19}$/.test(phone))) {
    return "El teléfono no es válido.";
  }
  return getPasswordError(password);
}

// Correos de relleno que se usaban para "Consumidor final": son cuentas reales de otras personas,
// asi que nunca se les manda nada. Sin correo, la factura no se envia por correo.
const PLACEHOLDER_EMAILS = ["cf@gmail.com", "consumidorfinal@gmail.com"];
export function hasRealEmail(email: unknown): email is string {
  return typeof email === "string" && email.trim() !== "" && !PLACEHOLDER_EMAILS.includes(email.trim().toLowerCase());
}

// Dinero siempre en centavos exactos (evita totales como 10.350000001)
export const roundMoney = (value: number) => Math.round(value * 100) / 100;

// Datos de un pedido que van a columnas de hasta 191 caracteres en la base
const ORDER_TEXT_MAX = 191;
const PHONE_RE = /^\+?\d[\d ()-]{6,19}$/;

export function isValidPhone(value: unknown) {
  return typeof value === "string" && PHONE_RE.test(value.trim());
}

// Nombre de quien pide: texto de 1 a 100 caracteres
export function readCustomerName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.replace(/\s+/g, " ").trim();
  return name.length >= 1 && name.length <= 100 ? name : null;
}

// Direccion y referencia de un domicilio. La referencia se pega a la direccion solo si cabe;
// siempre queda tambien en la observacion. Devuelve null si la direccion es demasiado larga.
export function buildDeliveryText(address: unknown, reference: unknown, observation: unknown) {
  const addr = typeof address === "string" ? address.replace(/\s+/g, " ").trim() : "";
  if (!addr || addr.length > ORDER_TEXT_MAX) return null;
  const ref = typeof reference === "string" ? reference.replace(/\s+/g, " ").trim().slice(0, ORDER_TEXT_MAX) : "";
  const obs = typeof observation === "string" ? observation.replace(/\s+/g, " ").trim().slice(0, ORDER_TEXT_MAX) : "";
  const joined = ref && !addr.includes("Ref:") ? `${addr} (Ref: ${ref})` : addr;
  return {
    address: joined.length <= ORDER_TEXT_MAX ? joined : addr,
    observation: ref || obs || null,
  };
}
export const ADDRESS_TOO_LONG_MESSAGE = "La dirección es muy larga. Acórtala a menos de 190 letras y pon el resto en la referencia.";

// Logo, portada y foto de plato: un enlace https, una ruta propia o una imagen de hasta 1 MB.
// Devuelve el mensaje de error, o null si sirve (vacio = quitar la imagen).
const PICTURE_MAX_BYTES = 1024 * 1024;
export function getPictureError(value: unknown, label: string) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string") return `${label} no es válida.`;
  if (value.startsWith("data:")) {
    if (!/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(value)) return `${label} debe ser una imagen PNG, JPG o WebP.`;
    if (Math.floor((value.length - value.indexOf(",") - 1) * 0.75) > PICTURE_MAX_BYTES) {
      return `${label} pesa más de 1 MB. Usa una imagen más liviana.`;
    }
    return null;
  }
  if (value.length > 1000) return `${label} tiene un enlace demasiado largo.`;
  // Enlace https, o una ruta de la propia pagina como /logos/el-artesanal.svg
  const isHttps = /^https:\/\/\S+$/i.test(value);
  const isSitePath = /^\/(?!\/)[\w./-]+$/.test(value);
  if (!isHttps && !isSitePath) return `${label} debe ser un enlace https o una imagen.`;
  return null;
}

// Payment receipts: a picture only, up to 5 MB once decoded
const RECEIPT_MAX_BYTES = 5 * 1024 * 1024;
export function getReceiptError(value: unknown) {
  if (typeof value !== "string" || !/^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=\s]+$/.test(value)) {
    return "El comprobante debe ser una foto (PNG, JPG o WEBP).";
  }
  if (Math.floor((value.length - value.indexOf(",") - 1) * 0.75) > RECEIPT_MAX_BYTES) {
    return "La foto del comprobante no puede pasar de 5 MB.";
  }
  return null;
}

export function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
