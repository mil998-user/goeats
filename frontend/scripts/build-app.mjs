// Builds the files that travel inside an app, checks them and copies them to its Android project.
//   npm run app -- goeats            (or socios)
//   npm run app -- goeats --prueba   allows a server of this computer; never for a store
// It needs VITE_API_URL (https://.../api) and VITE_WEB_URL (https://...)
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const app = process.argv[2];
const testing = process.argv.includes("--prueba");
const stop = (text) => {
  console.error(`\n${text}`);
  process.exit(1);
};
if (!["goeats", "socios"].includes(app)) stop("Di qué app: npm run app -- goeats, o npm run app -- socios");

const { version } = JSON.parse(readFileSync(join(root, "apps/version.json"), "utf8"));
for (const name of ["VITE_API_URL", "VITE_WEB_URL"]) {
  const value = process.env[name] ?? "";
  if (!(testing ? /^https?:\/\//.test(value) : /^https:\/\/(?!localhost|127\.|10\.|192\.168\.)/.test(value))) stop(`${name} debe ser la dirección publicada, con https.`);
}
const env = { ...process.env, GOEATS_APP: app, VITE_APP: app, VITE_APP_VERSION: version, VITE_DELIVERY_SIMULATOR: "", VITE_CARD_PAYMENTS: "", VITE_GOOGLE_CLIENT_ID: "", VITE_FACEBOOK_APP_ID: "" };
const run = (file, ...args) => {
  const { status } = spawnSync(process.execPath, [join(root, file), ...args], { cwd: root, env, stdio: "inherit" });
  if (status !== 0) stop("Se detuvo por el error de arriba.");
};
run("node_modules/typescript/bin/tsc", "-b");
run("node_modules/vite/bin/vite.js", "build", "--outDir", `dist-app/${app}`, "--emptyOutDir");

// What must not reach a phone
const out = resolve(root, "dist-app", app);
for (const name of ["sw.js", "robots.txt", "manifest.webmanifest", "og"]) rmSync(join(out, name), { recursive: true, force: true });
const FORBIDDEN = [
  [/Simular pago|pago simulado|PAY-\$\{|route-sim-btn"/, "un pago o reparto simulado"],
  [/accounts\.google\.com\/gsi|connect\.facebook\.net|social-login/, "la entrada con Google o Facebook"],
  [/Accesos de prueba/, "las cuentas de prueba"],
  [/BEGIN (RSA )?PRIVATE KEY/, "una llave privada"],
  ...(testing ? [] : [[/https?:\/\/(127\.0\.0\.1|192\.168\.|10\.\d+\.\d+\.\d+)/, "una dirección local"]]),
];
const files = readdirSync(out, { recursive: true }).filter((name) => /\.(js|html|css|json)$/.test(name));
const found = files.flatMap((name) => {
  const text = readFileSync(join(out, name), "utf8");
  return FORBIDDEN.filter(([pattern]) => pattern.test(text)).map(([, what]) => `- ${what}, en ${name}`);
});
if (found.length > 0) stop(`La app no puede salir así. Contiene:\n${found.join("\n")}`);
console.log(`Revisado: ${files.length} archivos, sin simuladores, llaves ni direcciones locales.`);

if (existsSync(join(root, "apps", app, "android"))) {
  run("node_modules/@capacitor/cli/bin/capacitor", "sync", "android");
  if (!existsSync(join(root, "apps", app, "android/app/google-services.json"))) console.warn("\nFalta google-services.json de Firebase: esta app no recibirá avisos.");
}
