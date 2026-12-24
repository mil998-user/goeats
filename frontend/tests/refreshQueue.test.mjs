import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { createRefreshQueue } from "../src/utils/refreshQueue.ts";

const settle = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

test("muchos avisos seguidos cargan una sola vez, aunque no paren de llegar", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  let loads = 0;
  const queue = createRefreshQueue(() => { loads++; }, 400);
  for (let i = 0; i < 10; i++) { queue.request(); mock.timers.tick(39); }
  mock.timers.tick(10);
  await settle();
  assert.equal(loads, 1);
  mock.timers.reset();
});

test("un cambio que llega durante una carga pide una más al final", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  let loads = 0;
  let finish = () => {};
  const queue = createRefreshQueue(() => { loads++; return new Promise((resolve) => { finish = resolve; }); }, 100);
  queue.request(); mock.timers.tick(100);
  queue.request(); mock.timers.tick(100);
  queue.request(); mock.timers.tick(100);
  assert.equal(loads, 1);
  finish(); await settle();
  assert.equal(loads, 2);
  finish(); await settle();
  assert.equal(loads, 2);
  mock.timers.reset();
});

test("una carga que falla no detiene las siguientes, y al salir no se carga nada", async () => {
  mock.timers.enable({ apis: ["setTimeout"] });
  let loads = 0;
  const queue = createRefreshQueue(async () => { loads++; throw new Error("sin señal"); }, 100);
  queue.request(); mock.timers.tick(100); await settle();
  queue.request(); mock.timers.tick(100); await settle();
  assert.equal(loads, 2);
  queue.request(); queue.stop(); mock.timers.tick(500); await settle();
  assert.equal(loads, 2);
  mock.timers.reset();
});
