import QRCode from "qrcode";
import { getWifiQrText } from "./wifi";

export interface TableCardData {
  restaurantName: string;
  tableNumber: string;
  areaName: string;
  menuUrl: string;
  wifiSsid?: string | null;
  wifiPassword?: string | null;
}

const WIDTH = 900;
const INK = "#141210";
const FONT = "Manrope, 'Segoe UI', sans-serif";

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
const drawQr = async (ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number) =>
  ctx.drawImage(await loadImage(await QRCode.toDataURL(text, { width: size * 2, margin: 0, errorCorrectionLevel: "M" })), x, y, size, size);

// Writes on one line; long names get a smaller letter
function writeLine(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, maxWidth: number, weight = 800) {
  let current = size;
  do ctx.font = `${weight} ${current}px ${FONT}`;
  while (ctx.measureText(text).width > maxWidth && --current > 16);
  ctx.fillText(text, x, y, maxWidth);
}

// The card for the table: what is seen on screen, downloaded and printed is the same picture.
// Its text is true with or without orders from the phone, so changing that option needs no new print.
export async function drawTableCard(card: TableCardData): Promise<string> {
  await document.fonts.load(`800 40px ${FONT}`).catch(() => undefined);
  const ssid = card.wifiSsid?.trim();
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = ssid ? 1280 : 1040;
  const ctx = canvas.getContext("2d")!;
  const center = WIDTH / 2;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.fillStyle = INK;
  writeLine(ctx, card.restaurantName, center, 80, 50, WIDTH - 120);
  ctx.beginPath();
  ctx.roundRect(center - 210, 130, 420, 104, 20);
  ctx.fill();
  ctx.fillStyle = "#ffc400";
  writeLine(ctx, `Mesa ${card.tableNumber}`, center, 184, 62, 370);
  ctx.fillStyle = "#5c5650";
  writeLine(ctx, card.areaName, center, 268, 28, WIDTH - 160, 600);

  await drawQr(ctx, card.menuUrl, center - 280, 310, 560);

  ctx.fillStyle = INK;
  writeLine(ctx, "Escanea para ver el menú", center, 930, 48, WIDTH - 120);

  if (ssid) {
    ctx.fillStyle = "#e4e0da";
    ctx.fillRect(80, 990, WIDTH - 160, 2);
    await drawQr(ctx, getWifiQrText(ssid, card.wifiPassword), 80, 1025, 190);
    ctx.textAlign = "left";
    ctx.fillStyle = INK;
    writeLine(ctx, "¿Sin internet? Usa nuestro Wi-Fi", 310, 1050, 32, 510);
    writeLine(ctx, `Red: ${ssid}`, 310, 1110, 30, 510, 600);
    writeLine(ctx, card.wifiPassword ? `Clave: ${card.wifiPassword}` : "Sin clave", 310, 1156, 30, 510, 600);
    ctx.fillStyle = "#5c5650";
    writeLine(ctx, "O escanea este código para conectarte", 310, 1202, 24, 510, 600);
    ctx.textAlign = "center";
  }
  ctx.fillStyle = "#5c5650";
  writeLine(ctx, "GoEats", center, canvas.height - 34, 22, 200, 700);
  return canvas.toDataURL("image/png");
}
