import assert from "node:assert/strict";
import { test } from "node:test";

test("con el servidor publicado entran las apps, y no una página cualquiera", async () => {
  process.env.NODE_ENV = "production";
  const { corsOptions } = await import("../../src/config/cors");
  const allowed = (origin: string) =>
    new Promise((resolve) => (corsOptions.origin as any)(origin, (error: Error | null, ok?: boolean) => resolve(!error && !!ok)));
  assert.equal(await allowed("https://localhost"), true);
  assert.equal(await allowed("capacitor://localhost"), true);
  assert.equal(await allowed("https://localhost.example.com"), false);
  assert.equal(await allowed("https://otra-pagina.example"), false);
});
