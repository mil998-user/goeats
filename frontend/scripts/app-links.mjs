// Writes dist/.well-known/assetlinks.json so Android opens GoEats links in the app.
// ANDROID_CERT_SHA256: fingerprints given by Google Play (App integrity), separated by commas. Without them it writes nothing.
import { mkdirSync, writeFileSync } from "node:fs";

const prints = (process.env.ANDROID_CERT_SHA256 ?? "").split(",").map((p) => p.trim().toUpperCase()).filter(Boolean);
if (prints.some((p) => !/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(p))) throw new Error("ANDROID_CERT_SHA256 no tiene la forma AA:BB:... de 32 pares.");
if (prints.length > 0) {
  const dir = new URL("../dist/.well-known/", import.meta.url);
  mkdirSync(dir, { recursive: true });
  const target = { namespace: "android_app", package_name: "ec.goeats.app", sha256_cert_fingerprints: prints };
  writeFileSync(new URL("assetlinks.json", dir), JSON.stringify([{ relation: ["delegate_permission/common.handle_all_urls"], target }], null, 2));
  console.log("assetlinks: listo");
}
