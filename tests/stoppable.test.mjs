import test from "node:test";
import assert from "node:assert/strict";
import { looseListeners } from "../tools/stoppable.mjs";

const hooks = (src) => looseListeners(src).map((l) => l.hook);

test("an arrow that returns its expression on a hook that can be stopped is found", () => {
  assert.deepEqual(looseListeners('\nHooks.on("preUpdateActor", (actor, changes) => actor.isOwner && f(changes));'), [{ line: 2, hook: "preUpdateActor" }]);
  assert.deepEqual(hooks("Hooks.once('canvasReady', () => draw());"), ["canvasReady"]);
  assert.deepEqual(hooks("Hooks.on(`preCreate${type}`, (d, { name } = {}) => check(d));"), ["preCreate${type}"]);
  assert.deepEqual(hooks('Hooks.on("item-piles-preDropItem", d => d.ok);'), ["item-piles-preDropItem"]);
});

test("a body, an async listener, void, a hook that can't be stopped and a marked one are fine", () => {
  assert.deepEqual(hooks('Hooks.on("preUpdateActor", (a) => { if (a.x) return false; });'), []);
  assert.deepEqual(hooks('Hooks.on("preUpdateActor", async (a) => a.isOwner && f(a));'), []);
  assert.deepEqual(hooks('Hooks.on("preUpdateActor", (a) => void f(a));'), []);
  assert.deepEqual(hooks('Hooks.on("updateActor", (a) => a.isOwner && f(a));'), []);
  assert.deepEqual(hooks('// stoppable-ok: only the GM drops here\nHooks.on("dropCanvasData", () => game.user.isGM);'), []);
});
