/**
 * Control Nodes kept after Jacking Out (2070 Core Rules, Chapter 10, Data Fortresses; the user's
 * ruling): a Virus that lands in an architecture's root node (its bottom-most Control Node) while
 * the runner holds it keeps the Control Nodes they hold there past Jacking Out; in the fortress's
 * root architecture, the ones they hold across the fortress. The Virus's total is what a sysadmin's
 * roll or another runner's Control has to beat (a tie fails). Dice are scripted: a runner's roll is
 * Interface 4 + the die; a Watcher's roll is its total as given (the mock Roll keeps the formula).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeActor, asUser, dice, chat, loadTemplates, render, missingKeys } from "./helpers/foundry.mjs";

const { Settings } = await import("../scripts/settings.js");
const { RulesConfig } = await import("../scripts/apps/rules-config.js");
Settings.register(RulesConfig);
// the module's API is made at init: that hook is run here (the mock's Hooks.once keeps nothing)
const inits = [];
const once = Hooks.once;
Hooks.once = (name, fn) => (name === "init" ? inits.push(fn) : null);
globalThis.CONFIG ??= {};
CONFIG.statusEffects ??= [];
await import("../scripts/main.js");
Hooks.once = once;
for (const fn of inits) {
  try {
    fn();
  } catch {
    // what comes after the API (its templates) isn't needed here
  }
}
const N = await import("../scripts/data/netarch.js");
const H = await import("../scripts/data/held.js");
const { DiveOps } = await import("../scripts/home/dive-ops.js");
const { HeldOps } = await import("../scripts/home/held-ops.js");
const { Dive } = await import("../scripts/apps/dive.js");
loadTemplates();
HeldOps.init();
const MOD = "cpr-neon-at-home";
const api = game.modules.get(MOD).api;

function runner(name) {
  return makeActor({ name, type: "character", system: { stats: { body: { value: 6 }, will: { value: 5 } }, derivedStats: { hp: { value: 40, max: 40 } }, wealth: { value: 500, transactions: [] } } }, [
    { _id: "chair", name: "Netrunning Chair", type: "gear", system: {} },
    { _id: "role", name: "Netrunner", type: "role", system: { rank: 4, abilities: [] } },
    { _id: "deck", name: "Zetatech Parraline 6000", type: "cyberdeck", system: { equipped: "equipped", installedItems: { list: [], slots: 9 } } }
  ]);
}

/** Floors straight down, each kind given ("node:8" a Control Node DV8), the last the bottom floor. */
const arch = (name, kinds, extra = {}) => ({
  name, difficulty: "basic", demon: null, virus: `a${kinds.length}`,
  floors: kinds.map((k, i) => {
    const [kind, dv] = k.split(":");
    return { key: `a${i + 1}`, branch: "a", depth: i + 1, from: i ? `a${i}` : null, kind, dv: dv ? Number(dv) : null, ice: [] };
  }),
  ...extra
});

async function make(layout) {
  asUser(true);
  return DiveOps.create({}, layout);
}

async function chain(...layouts) {
  const items = [];
  for (const l of layouts) items.push(await make(l));
  for (let i = 0; i < items.length - 1; i++) await DiveOps.save(items[i], { ...DiveOps.arch(items[i]), below: [items[i + 1].uuid] });
  return items;
}

/** A player's request reaches the GM's client: here the same one. */
async function withGM(fn) {
  game.users.activeGM.isSelf = true;
  try {
    return await fn();
  } finally {
    delete game.users.activeGM.isSelf;
  }
}

/** Move down to a floor of the architecture the runner is in. */
async function to(a, key) {
  const d = DiveOps.dive(a);
  const ar = await DiveOps._arch(d);
  for (const f of N.pathTo(ar, key)) if (!d.seen.includes(f.key) || DiveOps.dive(a).at !== f.key) await DiveOps.move(a, f.key);
}

/** Take the Control Node here (die 9: 13). */
async function control(a, die = 9) {
  dice.next = [die];
  return DiveOps.act(a, "control");
}

/** Leave a Virus here against DV10 (Interface 4 + the die). */
async function virus(a, die) {
  dice.next = [die];
  return DiveOps.act(a, "virus", { dv: 10, text: "Loop the cameras" });
}

const held = (item) => HeldOps.record(item).map((e) => [e.floor, e.actor, e.dv, e.scope]);
const plain = (html) => String(html ?? "").replace(/&#x27;/g, "'").replace(/&quot;/g, '"');

/* ------------------------------------------ */
/*  Pure                                      */
/* ------------------------------------------ */

test("the root node is the bottom-most Control Node, not the bottom floor; an architecture with none has none", () => {
  const a = N.normalizeArch(arch("A", ["node:6", "empty", "node:8", "empty"]));
  assert.equal(N.rootNode(a).key, "a3");
  assert.equal(N.rootNode(N.normalizeArch(arch("B", ["empty", "password:6", "file:6"]))), null, "no Control Node: nothing can be held");
  const branched = N.normalizeArch({ ...arch("C", ["empty", "empty", "node:6"]), floors: [...arch("C", ["empty", "empty", "node:6"]).floors, { key: "b3", branch: "b", depth: 3, from: "a2", kind: "node", dv: 9, ice: [] }] });
  assert.equal(N.rootNode(branched).key, "a3", "two as deep: the main branch's");
  assert.equal(N.rootNode({ kind: "board", floors: [] }), null);
});

test("what's kept at Jack Out (pure): held nodes where a Virus reaches, the higher total, nothing without one", () => {
  const A = { ...N.normalizeArch(arch("A", ["node:6", "node:8", "empty"])), uuid: "A" };
  const B = { ...N.normalizeArch(arch("B", ["node:6", "file:6"])), uuid: "B" };
  const get = (u) => [A, B].find((x) => x.uuid === u) ?? null;
  const levels = [{ arch: "A", floors: { a1: { controlled: true }, a2: { controlled: true }, a3: { controlled: true } } }, { arch: "B", floors: { a1: { controlled: true } } }];
  assert.deepEqual(H.keptAtJackOut(levels, [], get), [], "no Virus: nothing");
  assert.deepEqual(H.keptAtJackOut(levels, [{ arch: "A", reach: ["A"], total: 14 }], get), [{ arch: "A", keys: ["a1", "a2"], dv: 14, scope: "arch", root: "A" }], "only node floors, only where it reaches");
  const both = H.keptAtJackOut(levels, [{ arch: "A", reach: ["A", "B"], total: 12, scope: "fortress" }, { arch: "B", reach: ["B"], total: 15 }], get);
  assert.deepEqual(both.map((k) => [k.arch, k.dv, k.scope]), [["A", 12, "fortress"], ["B", 15, "arch"]], "the higher total stands");
  // the record: one holder a floor, a take-over replaces, letting go
  let rec = H.applyHold([], ["a1", "a2"], { actor: "x", name: "X", since: 5, dv: 14, scope: "arch", root: "A" });
  rec = H.applyHold(rec, ["a2"], { actor: "y", name: "Y", since: 9, dv: 11 });
  assert.deepEqual(rec.map((e) => [e.floor, e.actor, e.dv, e.since]), [["a1", "x", 14, 5], ["a2", "y", 11, 9]]);
  assert.deepEqual(H.heldBy(rec, "x"), ["a1"]);
  assert.equal(H.holderOf(rec, "a2").actor, "y");
  const { next, gone } = H.releaseHold(rec, ["a1"]);
  assert.deepEqual([next.length, gone[0].floor], [1, "a1"]);
  assert.deepEqual(H.normalizeHeld([null, { floor: "a9", actor: "z" }, { floor: "a1" }], ["a1"]), [], "junk and floors that are gone drop out");
  // a tie isn't enough; a runner beats the higher of the node's DV and the Virus
  assert.equal(H.beatsVirus(14, 14), false);
  assert.equal(H.beatsVirus(15, 14), true);
  assert.equal(H.takeOverDv(8, { dv: 14 }), 14);
  assert.equal(H.takeOverDv(16, { dv: 14 }), 16);
  assert.equal(H.takeOverDv(8, null), 8);
});

/* ------------------------------------------ */
/*  Jacking Out                               */
/* ------------------------------------------ */

test("no Virus, a failed one, or one on a bottom floor that isn't the root node: everything's let go at Jack Out", async () => {
  const item = await make(arch("Plaza", ["node:6", "empty", "node:8", "empty"]));
  const a = runner("Wren");
  await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  await to(a, "a1");
  await control(a);
  await to(a, "a3");
  await control(a);
  await DiveOps.jackOut(a);
  assert.deepEqual(held(item), [], "no Virus: let go, as before");

  // a Virus on the bottom floor, which isn't the root node: as before, and it keeps nothing
  await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  await to(a, "a1");
  await control(a);
  await to(a, "a4");
  const r = await virus(a, 9);
  assert.equal(r.ok, true);
  assert.deepEqual(DiveOps.dive(a).virusHolds, []);
  await DiveOps.jackOut(a);
  assert.deepEqual(held(item), []);

  // on the root node they don't hold: refused; held but the Virus fails: nothing
  await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  await to(a, "a3");
  await assert.rejects(virus(a, 9), /Take Control of this node first/);
  await control(a);
  assert.equal((await virus(a, 2)).ok, false, "4 + 2 doesn't beat DV10");
  await DiveOps.jackOut(a);
  assert.deepEqual(held(item), []);
});

test("a Virus in the root node they hold keeps the Control Nodes they hold there; its total is the DV; diving back in, they start taken", async () => {
  const item = await make(arch("Tower", ["node:6", "node:7", "node:8", "empty"]));
  const a = runner("Ivo");
  asUser(false);
  await withGM(async () => {
    await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
    await to(a, "a1");
    await control(a);
    await DiveOps.newTurn(a);
    await to(a, "a3");
    await control(a);
    chat.length = 0;
    const r = await virus(a, 10);
    assert.deepEqual([r.ok, r.total], [true, 14]);
    assert.match(plain(chat.at(-1).content), /keeps the Control Nodes they hold in this architecture after they Jack Out, until someone beats 14/);
    assert.deepEqual(DiveOps.dive(a).virusHolds, [{ arch: item.uuid, reach: [item.uuid], total: 14, scope: "arch" }]);
    await DiveOps.newTurn(a);
    await DiveOps.jackOut(a);
  });
  asUser(true);
  assert.deepEqual(held(item), [["a1", a.id, 14, "arch"], ["a3", a.id, 14, "arch"]], "the two they held; a2, never taken, isn't theirs");
  assert.match(plain(chat.at(-1).content), /Virus keeps the Control Nodes they held in <b>Tower<\/b> \(floors 1A, 3A\)/);
  // the API: synchronous, for Neon Combat Manager
  assert.deepEqual(api.nodeHolder(item.uuid, "a3"), { actorId: a.id, via: "virus", dv: 14 });
  assert.deepEqual(api.nodeHolder(item.uuid, "3A"), { actorId: a.id, via: "virus", dv: 14 }, "a floor as NCM writes it");
  assert.equal(api.nodeHolder(item.uuid, "a2"), null);
  assert.deepEqual(api.heldNodes(a).map((x) => [x.floor, x.dv]), [["a1", 14], ["a3", 14]]);
  // what the runner sees before jacking in
  const app = { uiState: { dive: { mode: "run" } }, actor: a, render() {} };
  const ctx = await Dive.prepare(app, a);
  assert.deepEqual(ctx.dive.held.map((h) => [h.name, h.nodes.map((x) => x.place)]), [["Tower", ["1A", "3A"]]]);
  const html = plain(render("dive.hbs", ctx));
  assert.match(html, /Control Nodes you still hold/);
  assert.match(html, /floor 3A · Virus in its root node · Virus 14/);
  // back in: they start taken
  const d = await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  assert.deepEqual([d.floors.a1?.controlled, d.floors.a3?.controlled, d.floors.a2?.controlled], [true, true, undefined]);
  assert.match(plain(chat.at(-1).content), /floors 1A, 3A start taken/);
  assert.deepEqual(api.nodeHolder(item.uuid, "a1"), { actorId: a.id, via: "virus", dv: 14 }, "the record decides, live or not");
  await DiveOps.jackOut(a);
  assert.equal(held(item).length, 2, "Jacking Out again without a Virus: still theirs, till taken back");
});

test("a live dive's hold is read as one too; an architecture with no Control Node can't be held", async () => {
  const bare = await make(arch("Bare", ["empty", "file:6", "empty"]));
  const a = runner("Pell");
  await DiveOps.jackIn(a, bare.uuid, { rig: "chair" });
  await to(a, "a3");
  assert.equal((await virus(a, 9)).ok, true, "a Virus on its bottom floor, as ever");
  assert.deepEqual(DiveOps.dive(a).virusHolds, []);
  await DiveOps.jackOut(a);
  assert.deepEqual(held(bare), []);
  const live = await make(arch("Live", ["node:6", "empty"]));
  await DiveOps.jackIn(a, live.uuid, { rig: "chair" });
  await to(a, "a1");
  await control(a);
  assert.deepEqual(api.nodeHolder(live.uuid, "a1"), { actorId: a.id, via: "dive", dv: null });
  await DiveOps.jackOut(a);
  assert.equal(api.nodeHolder(live.uuid, "a1"), null);
});

test("in a fortress: a Virus in a middle architecture's root node keeps that architecture's held nodes; in the root architecture's, the held nodes of every member, and nothing they didn't hold", async () => {
  const [top, mid, low] = await chain(arch("Keep: Gate", ["node:6", "empty"]), arch("Keep: Hall", ["node:6", "node:6", "empty"]), arch("Keep: Vault", ["empty", "node:6", "node:6", "empty"]));
  const a = runner("Mora");
  // the middle one's root node
  await DiveOps.jackIn(a, top.uuid, { rig: "chair" });
  await to(a, "a1");
  await control(a);
  await to(a, "a2");
  await DiveOps.descend(a, mid.uuid);
  await to(a, "a2");
  await control(a);
  assert.equal((await virus(a, 8)).ok, true);
  assert.deepEqual(DiveOps.dive(a).virusHolds.map((v) => [v.scope, v.reach.length]), [["arch", 1]]);
  await DiveOps.jackOut(a);
  assert.deepEqual([held(top), held(mid), held(low)], [[], [["a2", a.id, 12, "arch"]], []], "only the Hall's, only the node they held there");
  await HeldOps.takeBack({ arch: mid.uuid }, { force: true });

  // the fortress root architecture's root node (the Vault's a3)
  await DiveOps.jackIn(a, top.uuid, { rig: "chair" });
  await to(a, "a1");
  await control(a);
  await to(a, "a2");
  await DiveOps.descend(a, mid.uuid);
  await to(a, "a3");
  await DiveOps.descend(a, low.uuid);
  await to(a, "a3");
  await control(a);
  chat.length = 0;
  assert.equal((await virus(a, 11)).ok, true);
  assert.match(plain(chat.at(-1).content), /anywhere in the fortress/);
  assert.deepEqual(DiveOps.dive(a).virusHolds[0].reach.sort(), [top.uuid, mid.uuid, low.uuid].sort());
  await DiveOps.jackOut(a);
  assert.deepEqual([held(top), held(mid), held(low)], [[["a1", a.id, 15, "fortress"]], [], [["a3", a.id, 15, "fortress"]]], "the Gate's and the Vault's nodes they held; none of the Hall's, never taken; not the Vault's a2");
  assert.match(plain(chat.at(-1).content), /Virus in the root node of Keep: Gate keeps/);
  // the GM's fortress view: every node held across it, and no overseer to roll
  const viewer = runner("GM view");
  const app = { uiState: { dive: { mode: "architect", arch: mid.uuid, view: "fortress" } }, actor: viewer, render() {} };
  const ctx = await Dive.prepare(app, viewer);
  assert.deepEqual(ctx.dive.fortresses[0].held.map((r) => [r.archName, r.place]), [["Keep: Gate", "1A"], ["Keep: Vault", "3A"]]);
  const html = plain(render("dive.hbs", ctx));
  assert.match(html, /Control Nodes kept in this fortress/);
  assert.match(html, /No overseer on duty to roll for the fortress/);
  await assert.rejects(HeldOps.takeBack({ fortress: top.uuid }), /No overseer on duty/);
  await HeldOps.takeBack({ fortress: top.uuid }, { force: true });
});

/* ------------------------------------------ */
/*  Taking them back                          */
/* ------------------------------------------ */

async function heldTower(name, extra = {}) {
  const item = await make(arch(name, ["node:6", "empty", "node:8", "empty"], extra));
  const a = runner(`${name} runner`);
  await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  await to(a, "a1");
  await control(a);
  await to(a, "a3");
  await control(a);
  await virus(a, 10);
  await DiveOps.jackOut(a);
  return { item, a };
}

test("the sysadmins take them back: a Watcher's Interface + 1d10 has to beat the Virus (a tie fails); one node, all; the GM's override; GM only", async () => {
  const { item, a } = await heldTower("Spire", { watchers: [{ id: "rook", name: "Rook", iface: 5, sysadmin: true }, { id: "gull", name: "Gull", iface: 3 }] });
  assert.deepEqual(held(item).map((e) => e[2]), [14, 14]);
  asUser(false);
  await assert.rejects(HeldOps.takeBack({ arch: item.uuid }), /GM/);
  await assert.rejects(api.takeBackNodes({ arch: item.uuid }, { force: true }), /GM/, "the override too");
  void a;
  asUser(true);
  assert.deepEqual(HeldOps.rollers(DiveOps.arch(item)).map((w) => w.key), ["w:rook", "w:gull"], "the sysadmin first");
  chat.length = 0;
  // a tie: 14 against 14, kept
  dice.next = [14];
  let r = await HeldOps.takeBack({ arch: item.uuid, floor: "a3" });
  assert.deepEqual(r, { taken: 0, kept: 1 });
  assert.equal(chat.at(-1).rolls[0].formula, "1d10 + 5", "the sysadmin rolls");
  assert.match(plain(chat.at(-1).content), /Not beaten \(a tie isn't enough\)/);
  assert.ok(chat.at(-1).whisper.includes("gm"));
  // beaten: 15, that node goes
  dice.next = [15];
  r = await HeldOps.takeBack({ arch: item.uuid, floor: "a3" });
  assert.deepEqual(r, { taken: 1, kept: 0 });
  assert.deepEqual(held(item).map((e) => e[0]), ["a1"]);
  assert.match(plain(chat.at(-1).content), /sysadmins took back 1 Control Node\(s\) from <b>Spire runner<\/b>: Spire \(3A\)/);
  // the one picked rolls: Gull, 13 doesn't beat it
  dice.next = [13];
  r = await HeldOps.takeBack({ arch: item.uuid }, { by: "w:gull" });
  assert.equal(chat.at(-1).rolls[0].formula, "1d10 + 3");
  assert.deepEqual(r, { taken: 0, kept: 1 });
  // the GM's override: no roll
  chat.length = 0;
  r = await HeldOps.takeBack({ arch: item.uuid }, { force: true });
  assert.deepEqual([r.taken, held(item)], [1, []]);
  assert.equal(chat[0].rolls.length, 0);
  assert.match(plain(chat[0].content), /the GM's call, no roll/);
});

test("no Watcher to roll: refused with why, and the override still works; a fortress's overseer rolls once an architecture", async () => {
  const { item } = await heldTower("Lonely");
  await assert.rejects(HeldOps.takeBack({ arch: item.uuid }), /No Watcher on duty in Lonely/);
  assert.equal((await HeldOps.takeBack({ arch: item.uuid }, { force: true })).taken, 2);

  const [top, low] = await chain(arch("Bastion: Up", ["node:6", "empty"], { overseer: { name: "Mother", iface: 6 } }), arch("Bastion: Down", ["empty", "node:6", "empty"]));
  const a = runner("Quill");
  await DiveOps.jackIn(a, top.uuid, { rig: "chair" });
  await to(a, "a1");
  await control(a);
  await to(a, "a2");
  await DiveOps.descend(a, low.uuid);
  await to(a, "a2");
  await control(a);
  await virus(a, 7);
  await DiveOps.jackOut(a);
  assert.deepEqual([held(top).length, held(low).length, held(low)[0][2]], [1, 1, 11]);
  chat.length = 0;
  // Mother rolls for each: 12 beats 11 in the Up; 11 ties in the Down
  dice.next = [12, 11];
  const r = await HeldOps.takeBack({ fortress: top.uuid });
  assert.deepEqual(r, { taken: 1, kept: 1 });
  assert.deepEqual(chat.filter((m) => m.rolls?.length).map((m) => m.rolls[0].formula), ["1d10 + 6", "1d10 + 6"]);
  assert.deepEqual([held(top).length, held(low).length], [0, 1]);
  await HeldOps.takeBack({ fortress: top.uuid }, { force: true });
});

test("a second runner has to beat the Virus's total to take a held node; then it's theirs live, and no longer the first's", async () => {
  const { item, a } = await heldTower("Relay");
  const b = runner("Second");
  await DiveOps.jackIn(b, item.uuid, { rig: "chair" });
  await to(b, "a1");
  chat.length = 0;
  // 4 + 9 = 13 beats the node's DV6 but not the Virus's 14
  let r = await control(b, 9);
  assert.equal(r.ok, false);
  assert.match(plain(chat.at(-1).content), /DV14/);
  assert.match(plain(chat.at(-1).content), /holds it through a Virus/);
  assert.equal(api.nodeHolder(item.uuid, "a1").actorId, a.id);
  assert.equal((await control(b, 10)).ok, false, "14 ties the Virus: not enough");
  r = await control(b, 11);
  assert.equal(r.ok, true);
  assert.match(plain(chat.at(-1).content), /The node was Relay runner's/);
  assert.deepEqual(held(item).map((e) => e[0]), ["a3"], "a1 is out of the first runner's hold");
  assert.match(plain(chat.find((m) => /no longer holds it/.test(m.content ?? ""))?.content), /<b>Second<\/b> took the Control Node on floor 1A/);
  assert.deepEqual(api.nodeHolder(item.uuid, "a1"), { actorId: b.id, via: "dive", dv: null });
  // without a Virus of their own it's let go at their Jack Out
  await DiveOps.jackOut(b);
  assert.equal(api.nodeHolder(item.uuid, "a1"), null);
  await HeldOps.takeBack({ arch: item.uuid }, { force: true });
});

test("the GM's Architect lists what's held, who'd roll, and the buttons; every string is in the language file", async () => {
  const { item } = await heldTower("Arcade", { watchers: [{ id: "rook", name: "Rook", iface: 5, sysadmin: true }] });
  asUser(true);
  const gmActor = runner("Viewer");
  const app = { uiState: { dive: { mode: "architect", arch: item.uuid } }, actor: gmActor, render() {} };
  let ctx = await Dive.prepare(app, gmActor);
  assert.deepEqual(ctx.dive.held.rows.map((r) => [r.place, r.dv]), [["1A", 14], ["3A", 14]]);
  assert.equal(ctx.dive.held.sysadmin, "Rook");
  assert.equal(ctx.dive.held.root, "3A");
  let html = plain(render("dive.hbs", ctx));
  assert.match(html, /Control Nodes kept after Jack Out \(2\)/);
  assert.match(html, /Sysadmin on duty: Rook/);
  assert.match(html, /data-action="diveHeldBack"/);
  assert.match(html, /Without a roll/);
  // the fortress view of a lone architecture: nothing of a fortress
  app.uiState.dive.view = "fortress";
  ctx = await Dive.prepare(app, gmActor);
  html = plain(render("dive.hbs", ctx));
  assert.ok(!/Control Nodes kept in this fortress/.test(html));
  await HeldOps.takeBack({ arch: item.uuid }, { force: true });
  assert.deepEqual([...missingKeys].filter((k) => k.startsWith("NEONHOME.Dive")), []);
});
