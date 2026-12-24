// Shared helpers for the automated API tests (node:test, no extra dependencies).
//
// Run them only against a TEST database with the demo seed loaded, never against real data:
//   API_URL=http://127.0.0.1:5001 TEST_OWNER_USER=... TEST_OWNER_PASSWORD=... npm run test:api
//
// TEST_ADMIN_USER / TEST_ADMIN_PASSWORD (administrator) are needed for the delivery money tests.
// Optional: TEST_RESTAURANT_SLUG (default el-artesanal, must belong to the test owner),
// TEST_OTHER_OWNER_USER / TEST_OTHER_OWNER_PASSWORD / TEST_OTHER_SLUG (another restaurant) for the isolation
// and sales tests; those open and close its cash register.
// TEST_SRI_PORT: port of the fake SRI of the invoice tests. Start the API with SRI_TEST_URL=http://127.0.0.1:PORT.

export const API_URL = (process.env.API_URL || "").replace(/\/$/, "");
export const SLUG = process.env.TEST_RESTAURANT_SLUG || "el-artesanal";

// Refuse to run against anything that is not this machine, unless explicitly allowed
const isLocal = (url) => {
  try {
    const { hostname } = new URL(url);
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]";
  } catch {
    return false;
  }
};

export const configError = !API_URL
  ? "Falta API_URL (por ejemplo http://127.0.0.1:5001)."
  : !isLocal(API_URL) && process.env.TEST_ALLOW_REMOTE !== "1"
    ? "API_URL no es local. Estas pruebas crean datos: úsalas solo con una base de prueba."
    : false; // node:test treats skip: null as skipped, so it must be false

export async function api(method, path, { token, body, restaurantId, from } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (restaurantId) headers["x-restaurant-id"] = String(restaurantId); // only the administrator can choose one
  // 20 sign-ups per hour from one address: with TRUST_PROXY=1 in the test API, each one comes from another
  if (path.includes("/auth/register-")) headers["X-Forwarded-For"] = `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
  if (from) headers["X-Forwarded-For"] = from; // orders are limited by address too
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(API_URL + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, json, text };
}

export async function login(username, password) {
  const res = await api("POST", "/api/auth/login", { body: { username, password } });
  if (!res.json?.token) throw new Error(`No se pudo iniciar sesión como ${username}: ${res.status}`);
  return { token: res.json.token, user: res.json.user };
}

// A valid Ecuadorian ID number, different on each call (test data only)
// Random start: the test files run at the same time and must not share IDs
let counter = Math.floor(Math.random() * 1000000);
// A random province (01 to 24) too: the test database keeps the people of earlier runs
const province = String(1 + Math.floor(Math.random() * 24)).padStart(2, "0") + Math.floor(Math.random() * 6);
export function testCedula() {
  counter = (counter + 1) % 1000000;
  const nine = province + String(counter).padStart(6, "0");
  let sum = 0;
  [...nine].forEach((digit, i) => {
    let value = Number(digit) * (i % 2 ? 1 : 2);
    if (value > 9) value -= 9;
    sum += value;
  });
  return nine + ((10 - (sum % 10)) % 10);
}

export const TEST_PASSWORD = "Prueba.1234";

export async function newCustomer(tag) {
  const username = `t${tag}${Date.now()}`;
  const res = await api("POST", "/api/auth/register-customer", {
    body: {
      username,
      name: `Cliente ${tag} Prueba`,
      email: `${username}@example.test`,
      password: TEST_PASSWORD,
      cedula: testCedula(),
      phone: "0991234567",
    },
  });
  if (!res.json?.token) throw new Error(`No se pudo registrar el cliente: ${res.status} ${res.text.slice(0, 160)}`);
  return { token: res.json.token, user: res.json.user };
}

export async function ownerSession() {
  const user = process.env.TEST_OWNER_USER;
  const password = process.env.TEST_OWNER_PASSWORD;
  if (!user || !password) return null;
  return login(user, password);
}

export async function catalogVariant() {
  const res = await api("GET", `/api/restaurants/public/catalog/${SLUG}`);
  const variant = (res.json?.menuCategories || []).flatMap((c) => c.items).flatMap((i) => i.variants)[0];
  if (!variant) throw new Error(`El catálogo ${SLUG} no tiene platos.`);
  return { restaurant: res.json.restaurant, variant };
}

export async function adminSession() {
  const user = process.env.TEST_ADMIN_USER;
  const password = process.env.TEST_ADMIN_PASSWORD;
  if (!user || !password) return null;
  return login(user, password);
}

// A new driver already approved by the administrator, with an empty wallet
export async function newDriver(admin, tag) {
  const username = `m${tag}${Date.now()}`;
  const res = await api("POST", "/api/auth/register-driver", {
    body: { username, name: `Motorizado ${tag} Prueba`, email: `${username}@example.test`, password: TEST_PASSWORD, cedula: testCedula(), phone: "0991234567" },
  });
  const id = res.json?.driver?.id ?? res.json?.user?.id;
  if (!id) throw new Error(`No se pudo registrar el motorizado: ${res.status} ${res.text.slice(0, 160)}`);
  const approved = await api("POST", `/api/delivery/drivers/${id}/toggle-active`, { token: admin.token, body: { isActive: true } });
  if (approved.status !== 200) throw new Error(`No se pudo aprobar el motorizado: ${approved.status}`);
  return login(username, TEST_PASSWORD);
}
