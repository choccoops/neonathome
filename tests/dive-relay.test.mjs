/**
 * Getting into a Data Fortress, and the relay (Core Rules, Chapter 10, Data Fortresses: "Getting
 * in", "Every runner has their own run", "Portals are how it's done", "The relay"; Inscribe in
 * "Running the Architecture"): the front door at the top only, the GM's own portals, places only a
 * portal reaches, a passkey handed on to a crewmate through the GM's client, a portal closed
 * behind you, and where a runner is in the fortress. Run from a player's side where a player does it.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeActor, asUser, dice, chat, loadTemplates, render, missingKeys, dialogs } from "./helpers/foundry.mjs";

const M = "cpr-neon-at-home";
const { Settings } = await import("../scripts/settings.js");
const { RulesConfig } = await import("../scripts/apps/rules-config.js");
Settings.register(RulesConfig);
await import("../scripts/main.js");
const N = await import("../scripts/data/netarch.js");
const { DiveOps, normalizeDive } = await import("../scripts/home/dive-ops.js");
const { PortalOps } = await import("../scripts/home/portal-ops.js");
const { BoardOps } = await import("../scripts/home/board-ops.js");
const { Dive } = await import("../scripts/apps/dive.js");
loadTemplates();
BoardOps.init();
PortalOps.init();

function runner(name) {
  return makeActor({ name, type: "character", system: { stats: { body: { value: 6 }, will: { value: 5 } }, derivedStats: { hp: { value: 40, max: 40 } }, wealth: { value: 500, transactions: [] } } }, [
    { _id: "chair", name: "Netrunning Chair", type: "gear", system: {} },
    { _id: "role", name: "Netrunner", type: "role", system: { rank: 4, abilities: [] } },
    { _id: "deck", name: "Zetatech Parraline 6000", type: "cyberdeck", system: { equipped: "equipped", installedItems: { list: [], slots: 9 } } }
  ]);
}

/** n floors straight down, nothing on them but what's asked for ({ a3: "password" }). */
const tall = (name, n, kinds = {}, extra = {}) => ({
  name, difficulty: "basic", demon: null, virus: `a${n}`,
  floors: Array.from({ length: n }, (_, i) => {
    const key = `a${i + 1}`;
    const kind = kinds[key] ?? "empty";
    return { key, branch: "a", depth: i + 1, from: i ? `a${i}` : null, kind, dv: kind === "password" ? 8 : null, ice: kind === "ice" ? ["wisp"] : [] };
  }),
  ...extra
});
const pure = (uuid, n, below = []) => ({ ...N.normalizeArch({ ...tall(uuid, n), below }), uuid, name: uuid });
const getter = (list) => (u) => list.find((a) => a.uuid === u) ?? null;

async function make(layout) {
  asUser(true);
  return DiveOps.create({}, layout);
}

/** A chain of architectures, top first: [items]. */
async function chain(...layouts) {
  const items = [];
  for (const l of layouts) items.push(await make(l));
  for (let i = 0; i < items.length - 1; i++) await DiveOps.save(items[i], { ...DiveOps.arch(items[i]), below: [items[i + 1].uuid] });
  return items;
}

/** The GM's client answering a player's request over the socket (the test's GM is this process). */
async function withGM(fn) {
  game.users.activeGM.isSelf = true;
  try {
    return await fn();
  } finally {
    delete game.users.activeGM.isSelf;
  }
}

/* ------------------------------------------ */
/*  Pure                                      */
/* ------------------------------------------ */

test("an architecture from before: no portals of the GM's, none closed, not portal-only; a lone one has no door rule", () => {
  const a = N.normalizeArch(tall("Old", 3));
  assert.deepEqual([a.portals, a.closed, a.portalOnly], [[], [], false]);
  assert.equal(N.archDoor({ ...a, uuid: "X" }, [{ ...a, uuid: "X" }]), null);
  // a portal of the GM's on a floor that's gone, or a key given twice, doesn't survive
  const b = N.normalizeArch({ ...tall("B", 3), portals: [{ id: "p1", floor: "a2", passkey: "ab12" }, { id: "p2", floor: "a9", passkey: "zz" }, { id: "p3", floor: "a1", passkey: "AB12" }], closed: [{ passkey: "old1" }] });
  assert.deepEqual(b.portals.map((p) => [p.id, p.floor, p.passkey, p.close]), [["p1", "a2", "AB12", false]]);
  assert.deepEqual(b.closed.map((c) => c.passkey), ["OLD1"]);
  // a board never has them
  assert.deepEqual(N.normalizeArch({ kind: "board", portalOnly: true, portals: [{ floor: "a1", passkey: "X" }] }).portalOnly, false);
  const keys = Array.from({ length: 50 }, () => N.newPasskey());
  assert.ok(keys.every((k) => /^[A-HJ-NP-Z2-9]{6}$/.test(k)));
  let n = 0;
  assert.notEqual(N.newPasskey(["AAAAAA"], () => (n++ < 6 ? 0 : 0.5)), "AAAAAA", "never one already taken");
});

test("the door: under another in a fortress, from above or by portal (its tops named); portal-only when the GM says so", () => {
  const list = [pure("A", 5, ["B", "C"]), pure("B", 3, ["D"]), pure("C", 11, ["D"]), pure("D", 7)];
  assert.equal(N.archDoor(list[0], list), null, "the top: its address");
  assert.deepEqual([N.archDoor(list[3], list).why, N.archDoor(list[3], list).tops.map((t) => t.uuid)], ["fortress", ["A"]]);
  const cache = { ...N.normalizeArch({ ...tall("Cache", 1), portalOnly: true }), uuid: "K" };
  assert.equal(N.archDoor(cache, [...list, cache]).why, "portal");
});

test("where a runner is: a chain counted on down; a branch that joins again counts the way they came", () => {
  const ch = [pure("A", 10, ["B"]), pure("B", 12, ["C"]), pure("C", 5)];
  assert.deepEqual(N.fortressPlace(ch[0], getter(ch), ["A", "B", "C"], 3), { arch: 3, archs: 3, floor: 25, floors: 27 });
  assert.deepEqual(N.fortressPlace(ch[0], getter(ch), ["A"], null), { arch: 1, archs: 3, floor: null, floors: 27 });
  const rj = [pure("A", 5, ["B", "C"]), pure("B", 3, ["D"]), pure("C", 11, ["D"]), pure("D", 7)];
  assert.deepEqual(N.fortressPlace(rj[0], getter(rj), ["A", "B", "D"], 2), { arch: 3, archs: 3, floor: 10, floors: 23 }, "down the short side: 5 + 3 + 2");
  assert.deepEqual(N.fortressPlace(rj[0], getter(rj), ["A", "C", "D"], 2), { arch: 3, archs: 3, floor: 18, floors: 23 }, "down the long side: 5 + 11 + 2");
  assert.deepEqual(N.fortressPlace(rj[0], getter(rj), ["D"], 2), { arch: 3, archs: 3, floor: 18, floors: 23 }, "in by portal: after the longest way down to it");
  assert.equal(N.fortressPlace(pure("Z", 4), getter([pure("Z", 4)]), ["Z"], 1), null, "in no fortress: nothing");
});

/* ------------------------------------------ */
/*  Getting in                                */
/* ------------------------------------------ */

test("a lower architecture of a fortress: no direct dive for a player, address and private flag or not; the GM sends them anyway", async () => {
  const [top, mid] = await chain(tall("Bank: Lobby", 3), { ...tall("Bank: Ledger", 4), private: true });
  const a = runner("Moth");
  // even holding an "address" for it: there's no such thing
  await DiveOps.addAddress(a, mid.uuid, { from: "a fixer" });
  asUser(false);
  for (const band of [null, 1]) {
    await assert.rejects(DiveOps.jackIn(a, mid.uuid, { rig: "chair", band }), (err) => {
      assert.match(err.message, /Bank: Ledger sits under Bank: Lobby in a Data Fortress/);
      assert.doesNotMatch(err.message, /private address/, "one refusal, not the private address's too");
      return true;
    });
  }
  // the top is the front door
  let d = await DiveOps.jackIn(a, top.uuid, { rig: "chair" });
  assert.equal(d.arch, top.uuid);
  // and going down from its bottom floor is as it was
  for (const k of ["a1", "a2", "a3"]) await DiveOps.move(a, k);
  d = await DiveOps.descend(a, mid.uuid);
  assert.equal(d.arch, mid.uuid);
  await DiveOps.jackOut(a);
  // the GM can put them straight in
  asUser(true);
  d = await DiveOps.jackIn(a, mid.uuid, { rig: "chair", band: 1 });
  assert.equal(d.arch, mid.uuid);
  await DiveOps.jackOut(a);
});

test("a passkey gets in under the top: straight onto its floor, and what's on that floor is still there", async () => {
  const [, vault] = await chain(tall("Corp: Gate", 2), tall("Corp: Vault", 5, { a3: "password" }));
  const p = await PortalOps.cut(vault.uuid, { floor: "a3", passkey: "gate33", label: "Maintenance hatch" });
  assert.equal(p.passkey, "GATE33");
  const a = runner("Lark");
  asUser(false);
  const d = await DiveOps.jackIn(a, vault.uuid, { rig: "chair", band: 1, passkey: "gate33" });
  assert.deepEqual([d.arch, d.at, d.came.passkey, d.came.source], [vault.uuid, "a3", "GATE33", "gm"]);
  const floor = N.floorOf(DiveOps.arch(vault), "a3");
  assert.equal(DiveOps.blocks(d, floor), true, "the Password on its floor still stands");
  assert.equal(d.floors.a3?.breached, undefined);
  await assert.rejects(DiveOps.move(a, "a4"), /Password/);
  await DiveOps.jackOut(a);
});

test("the GM's portal: cut (a key made when none's given), listed, used, closed, then refused as closed", async () => {
  const item = await make(tall("Lone node", 4));
  asUser(true);
  const p = await PortalOps.cut(item.uuid, { floor: "a2" });
  assert.match(p.passkey, /^[A-Z0-9]{6}$/);
  await assert.rejects(PortalOps.cut(item.uuid, { floor: "a3", passkey: p.passkey.toLowerCase() }), /already opens/);
  assert.deepEqual(PortalOps.list(item.uuid).map((x) => [x.floor, x.passkey]), [["a2", p.passkey]]);
  assert.deepEqual(DiveOps.portals(item.uuid).map((x) => [x.floor, x.gm, x.by]), [["a2", true, "the system"]], "one of the lookups Inscribe's portals go through");
  const a = runner("Finch");
  asUser(false);
  let d = await DiveOps.jackIn(a, item.uuid, { rig: "chair", passkey: p.passkey });
  assert.equal(d.at, "a2");
  // a Wayfinder at the door, or reading portals, finds it as it finds a runner's
  dice.next = [9];
  const read = await DiveOps.readPortal(a);
  assert.deepEqual(read.portals.map((x) => x.floor), ["a2"]);
  await DiveOps.jackOut(a);
  // the GM closes it: it opens for nobody, and says so
  await DiveOps.addAddress(a, item.uuid, { passkey: p.passkey, from: "the GM" });
  asUser(true);
  await PortalOps.close(item.uuid, p.id);
  assert.deepEqual(PortalOps.list(item.uuid), []);
  assert.deepEqual(DiveOps.arch(item).closed.map((c) => c.passkey), [p.passkey]);
  asUser(false);
  await assert.rejects(DiveOps.jackIn(a, item.uuid, { rig: "chair", passkey: p.passkey }), /has been closed/);
  // the key kept with its address: in at the door, told the portal's gone
  d = await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  assert.equal(d.at, null);
  assert.match(chat.at(-1).content, /opens nothing: its portal has been closed/);
  await DiveOps.jackOut(a);
  // cut again with the same key, it's open again
  asUser(true);
  await PortalOps.cut(item.uuid, { floor: "a4", passkey: p.passkey });
  assert.deepEqual(DiveOps.arch(item).closed, []);
});

test("a Bulletin Board offer sells one of the GM's portals: the buyer lands on its floor; closed, the offer leads nowhere", async () => {
  const [, deep] = await chain(tall("Bank: Front", 2), tall("Bank: Deep", 6));
  const gp = await PortalOps.cut(deep.uuid, { floor: "a5", label: "Teller's back door" });
  const board = await DiveOps.create({ name: "Fence Row" }, BoardOps.blank("Fence Row"));
  await DiveOps.save(board, { ...DiveOps.arch(board), board: { ...DiveOps.arch(board).board, offers: [{ id: "o1", kind: "passkey", label: "Into the bank", arch: deep.uuid, portal: gp.id, price: 100 }] } });
  // listed once: it's the GM's portal, not a second key of the offer's own
  assert.deepEqual(DiveOps.portals(deep.uuid).map((x) => x.passkey), [gp.passkey]);
  const a = runner("Wren");
  asUser(true);
  await DiveOps.jackIn(a, board.uuid, { rig: "chair" });
  asUser(false);
  await withGM(() => BoardOps.take(a, "o1"));
  assert.deepEqual(DiveOps.addresses(a).map((x) => [x.arch, x.passkey]), [[deep.uuid, gp.passkey]]);
  assert.ok(chat.at(-1).content.includes(gp.passkey), "the key, whispered");
  await DiveOps.jackOut(a);
  const d = await DiveOps.jackIn(a, deep.uuid, { rig: "chair", band: 1 });
  assert.deepEqual([d.at, d.came.source], ["a5", "gm"]);
  await DiveOps.jackOut(a);
  // the GM closes the portal: the next buyer gets nothing for their money
  asUser(true);
  await DiveOps.closePortal(gp.passkey);
  const b = runner("Jay");
  await DiveOps.jackIn(b, board.uuid, { rig: "chair" });
  asUser(false);
  await assert.rejects(withGM(() => BoardOps.take(b, "o1")), /doesn't lead anywhere/);
  assert.equal(b.system.wealth.value, 500);
  asUser(true);
  await DiveOps.jackOut(b);
});

test("a cache only a portal reaches: no dive by address or on site, a passkey gets in, the GM can send anyone", async () => {
  const cache = await make({ name: "Drifting cache", difficulty: "basic", demon: null, virus: "a1", portalOnly: true, floors: [{ key: "a1", branch: "a", depth: 1, from: null, kind: "cache", dv: null, ice: [] }] });
  const a = runner("Rook");
  await DiveOps.addAddress(a, cache.uuid, { from: "a rumor" });
  asUser(false);
  for (const band of [null, 2]) await assert.rejects(DiveOps.jackIn(a, cache.uuid, { rig: "chair", band }), /Nothing reaches Drifting cache but a portal/);
  asUser(true);
  const p = await PortalOps.cut(cache.uuid, { floor: "a1" });
  asUser(false);
  const d = await DiveOps.jackIn(a, cache.uuid, { rig: "chair", band: 2, passkey: p.passkey });
  assert.equal(d.at, "a1");
  await DiveOps.jackOut(a);
  asUser(true);
  assert.equal((await DiveOps.jackIn(a, cache.uuid, { rig: "chair" })).arch, cache.uuid);
  await DiveOps.jackOut(a);
});

/* ------------------------------------------ */
/*  The relay                                 */
/* ------------------------------------------ */

test("the relay: Inscribe under the top, give the passkey to a crewmate through the GM's client, their Jack In lands on it, they close it behind them", async () => {
  const [top, lower] = await chain(tall("Tower: Roof", 2), tall("Tower: Core", 4, { a4: "password" }));
  const a = runner("Vex");
  const b = runner("Nix");
  asUser(false);
  await DiveOps.jackIn(a, top.uuid, { rig: "chair" });
  for (const k of ["a1", "a2"]) await DiveOps.move(a, k);
  await DiveOps.descend(a, lower.uuid);
  for (const k of ["a1", "a2", "a3", "a4"]) await DiveOps.move(a, k);
  // on the bottom floor, its Password breached: Inscribe there (4 + 5 = 9 beats DV6)
  dice.next = [6];
  await DiveOps.act(a, "breach");
  await DiveOps.newTurn(a);
  dice.next = [5];
  const res = await DiveOps.inscribe(a);
  assert.equal(res.ok, true);
  // the screen offers the hand-off: their portal, and the crew to give it to
  const app = { uiState: { dive: { mode: "run" } }, actor: a, render() {} };
  let ctx = await Dive.prepare(app, a);
  assert.deepEqual(ctx.dive.portals.map((x) => x.passkey), [res.passkey]);
  assert.ok(ctx.dive.crew.some((c) => c.id === b.id) && !ctx.dive.crew.some((c) => c.id === a.id));
  assert.ok(render("dive.hbs", ctx).includes('data-action="diveGive"'));
  // a player's client doesn't write another character: it asks the GM's
  const sent = [];
  game.socket = { emit: (name, msg) => sent.push(msg), on() {} };
  // (the request's own timeout mustn't hold the test open: nobody answers this one)
  const timer = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms) => timer(fn, ms).unref();
  try {
    PortalOps.give(a, res.passkey, b.id).catch(() => null);
  } finally {
    globalThis.setTimeout = timer;
  }
  await new Promise((r) => setTimeout(r, 0));
  assert.deepEqual([sent[0]?.kind, sent[0]?.op, sent[0]?.payload.target], ["request", "divePortal", b.uuid]);
  assert.deepEqual(DiveOps.addresses(b), [], "nothing written on the player's side");
  delete game.socket;
  await assert.rejects(PortalOps.give(a, "NOTMINE", b.id), /isn't a passkey of a portal you Inscribed/);
  await assert.rejects(PortalOps.give(a, res.passkey, a.id), /Pick a crewmate/);
  // the GM's client does it, as asked by the player
  const out = await withGM(() => PortalOps.give(a, res.passkey, b.id));
  assert.deepEqual([out.ok, out.target], [true, "Nix"]);
  assert.deepEqual(DiveOps.addresses(b).map((x) => [x.arch, x.passkey, x.from]), [[lower.uuid, res.passkey, "from Vex"]]);
  const card = chat.at(-1);
  assert.ok(card.content.includes(res.passkey) && card.content.includes("Tower: Core"));
  assert.ok(card.whisper.includes("gm"), "whispered: the GM and Nix's players");
  // Nix's Jack In screen offers it, and takes them straight there with nothing typed
  ctx = await Dive.prepare({ uiState: { dive: { mode: "run" } }, actor: b, render() {} }, b);
  assert.match(ctx.dive.archs.find((x) => x.uuid === lower.uuid).tag, /passkey/);
  const d = await DiveOps.jackIn(b, lower.uuid, { rig: "chair", band: 1 });
  assert.deepEqual([d.at, d.came.source], ["a4", "runner"]);
  assert.equal(DiveOps.blocks(d, N.floorOf(DiveOps.arch(lower), "a4")), true, "their own run: Vex's breach isn't theirs");
  // and closes it behind them: a portal they didn't Inscribe, through the GM's client
  ctx = await Dive.prepare({ uiState: { dive: { mode: "run" } }, actor: b, render() {} }, b);
  assert.deepEqual([ctx.dive.behind.can, ctx.dive.behind.floor], [true, 4]);
  assert.ok(render("dive.hbs", ctx).includes('data-action="diveCloseBehind"'));
  await withGM(() => PortalOps.closeBehind(b));
  assert.deepEqual(PortalOps.mine(a), [], "gone from Vex's portals");
  assert.equal(DiveOps.dive(b).came.closed, true);
  assert.match(chat.at(-1).content, /closes the portal behind them/);
  assert.doesNotMatch(chat.at(-1).content, new RegExp(res.passkey), "the key isn't said aloud");
  await assert.rejects(PortalOps.closeBehind(b), /already closed/);
  await DiveOps.jackOut(b);
  await DiveOps.jackOut(a);
  // it opens for nobody now, and says so
  const c = runner("Sable");
  await assert.rejects(DiveOps.jackIn(c, lower.uuid, { rig: "chair", passkey: res.passkey }), /has been closed/);
  await assert.rejects(DiveOps.jackIn(b, lower.uuid, { rig: "chair" }), /has been closed/, "Nix's kept key, under a fortress's top: closed, and told so");
});

test("closing the GM's portal behind you: only where the GM lets runners", async () => {
  const item = await make(tall("Annex", 3));
  const p = await PortalOps.cut(item.uuid, { floor: "a2" });
  const a = runner("Owl");
  asUser(false);
  await DiveOps.jackIn(a, item.uuid, { rig: "chair", passkey: p.passkey });
  let ctx = await Dive.prepare({ uiState: { dive: { mode: "run" } }, actor: a, render() {} }, a);
  assert.equal(ctx.dive.behind.can, false);
  assert.match(ctx.dive.behind.why, /only the GM closes it/);
  await assert.rejects(withGM(() => PortalOps.closeBehind(a)), /only the GM closes it/);
  asUser(true);
  await PortalOps.setClosable(item.uuid, p.id, true);
  asUser(false);
  ctx = await Dive.prepare({ uiState: { dive: { mode: "run" } }, actor: a, render() {} }, a);
  assert.equal(ctx.dive.behind.can, true);
  await withGM(() => PortalOps.closeBehind(a));
  assert.deepEqual(PortalOps.list(item.uuid), []);
  await DiveOps.jackOut(a);
  await assert.rejects(DiveOps.jackIn(a, item.uuid, { rig: "chair", passkey: p.passkey }), /has been closed/);
  // a key the GM sold on a board: the GM's to close
  const vault = await make(tall("Strongroom", 2));
  const board = await DiveOps.create({ name: "Stall" }, BoardOps.blank("Stall"));
  await DiveOps.save(board, { ...DiveOps.arch(board), board: { ...DiveOps.arch(board).board, offers: [{ id: "k", kind: "passkey", arch: vault.uuid, passkey: "SOLD11" }] } });
  asUser(false);
  await DiveOps.jackIn(a, vault.uuid, { rig: "chair", passkey: "SOLD11" });
  await assert.rejects(withGM(() => PortalOps.closeBehind(a)), /key the GM sold/);
  await DiveOps.jackOut(a);
  // never came in through one
  await DiveOps.jackIn(a, vault.uuid, { rig: "chair" });
  await assert.rejects(PortalOps.closeBehind(a), /didn't come in through a portal/);
  await DiveOps.jackOut(a);
});

/* ------------------------------------------ */
/*  The HUD                                   */
/* ------------------------------------------ */

test("the HUD says where they are in the fortress: a chain, and a branch that joins again", async () => {
  const [top, mid, low] = await chain(tall("Spire: 1", 10), tall("Spire: 2", 12), tall("Spire: 3", 5));
  const a = runner("Kite");
  const app = { uiState: { dive: { mode: "run" } }, actor: a, render() {} };
  asUser(true);
  await DiveOps.jackIn(a, top.uuid, { rig: "chair" });
  let ctx = await Dive.prepare(app, a);
  assert.equal(ctx.dive.fortress, "Architecture 1 of 3 · at its access point");
  for (let i = 1; i <= 10; i++) await DiveOps.move(a, `a${i}`);
  await DiveOps.descend(a, mid.uuid);
  for (let i = 1; i <= 12; i++) await DiveOps.move(a, `a${i}`);
  await DiveOps.descend(a, low.uuid);
  for (let i = 1; i <= 3; i++) await DiveOps.move(a, `a${i}`);
  ctx = await Dive.prepare(app, a);
  assert.equal(ctx.dive.fortress, "Architecture 3 of 3 · floor 25 of 27");
  assert.ok(render("dive.hbs", ctx).includes("Architecture 3 of 3 · floor 25 of 27"));
  await DiveOps.jackOut(a);
  // one in no fortress: nothing said
  const lone = await make(tall("Kiosk", 2));
  await DiveOps.jackIn(a, lone.uuid, { rig: "chair" });
  ctx = await Dive.prepare(app, a);
  assert.equal(ctx.dive.fortress, "");
  await DiveOps.jackOut(a);
  // a branch that joins again: the short way down, then the same floor by portal (after the long way)
  const A = await make(tall("Fork: top", 5));
  const B = await make(tall("Fork: short", 3));
  const C = await make(tall("Fork: long", 11));
  const D = await make(tall("Fork: join", 7));
  await DiveOps.save(B, { ...DiveOps.arch(B), below: [D.uuid] });
  await DiveOps.save(C, { ...DiveOps.arch(C), below: [D.uuid] });
  await DiveOps.save(A, { ...DiveOps.arch(A), below: [B.uuid, C.uuid] });
  await DiveOps.jackIn(a, A.uuid, { rig: "chair" });
  for (let i = 1; i <= 5; i++) await DiveOps.move(a, `a${i}`);
  await DiveOps.descend(a, B.uuid);
  for (let i = 1; i <= 3; i++) await DiveOps.move(a, `a${i}`);
  await DiveOps.descend(a, D.uuid);
  for (let i = 1; i <= 2; i++) await DiveOps.move(a, `a${i}`);
  ctx = await Dive.prepare(app, a);
  assert.equal(ctx.dive.fortress, "Architecture 3 of 3 · floor 10 of 23");
  await DiveOps.jackOut(a);
  const p = await PortalOps.cut(D.uuid, { floor: "a2" });
  asUser(false);
  await DiveOps.jackIn(a, D.uuid, { rig: "chair", passkey: p.passkey });
  ctx = await Dive.prepare(app, a);
  assert.equal(ctx.dive.fortress, "Architecture 3 of 3 · floor 18 of 23");
  await DiveOps.jackOut(a);
});

/* ------------------------------------------ */
/*  The Architect, and who may                */
/* ------------------------------------------ */

test("the Architect: the portals open into an architecture, the GM's knife, the switch, portal-only; every string there", async () => {
  const [top, lower] = await chain(tall("Hold: Top", 2), tall("Hold: Under", 3));
  const gp = await PortalOps.cut(lower.uuid, { floor: "a2", label: "Loading dock", close: true });
  const a = runner("Gull");
  // a runner's portal there too
  await a.setFlag(M, "portals", [{ arch: lower.uuid, archName: "Hold: Under", floor: "a3", passkey: "RUN999", at: 0 }]);
  const app = { uiState: { dive: { mode: "architect", arch: lower.uuid } }, actor: a, render() {}, act: async (fn) => fn() };
  asUser(true);
  let ctx = await Dive.prepare(app, a);
  assert.deepEqual(ctx.dive.portals.map((p) => [p.floor, p.gm, p.close, p.passkey]), [["3A", false, false, "RUN999"], ["2A", true, true, gp.passkey]]);
  assert.match(ctx.dive.door, /Under Hold: Top in a Data Fortress/);
  let html = render("dive.hbs", ctx);
  for (const s of ['data-action="diveGmPortalCut"', 'data-action="diveGmPortalSwitch"', 'data-action="diveGmPortalClose"', 'name="archPortalOnly"', "Loading dock", "Inscribed by Gull"]) assert.ok(html.includes(s), s);
  // the switch, and closing a runner's portal from here
  await Dive.actions.diveGmPortalSwitch.call(app, null, { dataset: { id: gp.id, on: "0" } });
  assert.equal(PortalOps.list(lower.uuid)[0].close, false);
  dialogs.next = true;
  await Dive.actions.diveGmPortalClose.call(app, null, { dataset: { passkey: "RUN999" } });
  assert.deepEqual(PortalOps.mine(a), []);
  // a board offer can name the GM's portal
  const board = await DiveOps.create({ name: "Bazaar" }, BoardOps.blank("Bazaar"));
  app.uiState.dive.arch = board.uuid;
  ctx = await Dive.prepare(app, a);
  assert.ok(ctx.dive.boardEdit.hasPortals);
  assert.ok(ctx.dive.boardEdit.offers[0].portals.some((p) => p.id === gp.id && /Hold: Under, floor 2: Loading dock/.test(p.label)));
  html = render("dive.hbs", ctx);
  assert.ok(html.includes('name="portal"'));
  // the runner's side of it all, rendered
  app.uiState.dive = { mode: "run" };
  asUser(false);
  await DiveOps.jackIn(a, lower.uuid, { rig: "chair", passkey: gp.passkey });
  ctx = await Dive.prepare(app, a);
  html = render("dive.hbs", ctx);
  assert.ok(html.includes("In through a portal on floor 2") && html.includes("Architecture 2 of 2 · floor 4 of 5"));
  await DiveOps.jackOut(a);
  ctx = await Dive.prepare(app, a);
  assert.match(ctx.dive.archs.find((x) => x.uuid === lower.uuid).tag, /inside a fortress: by portal/);
  void top;
  assert.deepEqual([...missingKeys].filter((k) => k.startsWith("NEONHOME.Dive")), []);
});

test("GM only: cutting, switching and closing portals; old dives carry no portal", async () => {
  const item = await make(tall("Guarded", 2));
  const gp = await PortalOps.cut(item.uuid, { floor: "a1" });
  asUser(false);
  await assert.rejects(PortalOps.cut(item.uuid, { floor: "a1" }), /GM/);
  await assert.rejects(PortalOps.setClosable(item.uuid, gp.id, true), /GM/);
  await assert.rejects(PortalOps.close(item.uuid, gp.id), /GM/);
  await assert.rejects(DiveOps.closePortal(gp.passkey), /GM/);
  assert.equal(PortalOps.list(item.uuid).length, 1);
  // a dive saved before this has no "came"
  assert.equal(normalizeDive({ arch: "Item.x" }).came, null);
  assert.deepEqual(normalizeDive({ arch: "Item.x", came: { passkey: "ab", floor: "a1", source: "odd" } }).came, { arch: "Item.x", floor: "a1", passkey: "AB", source: "runner", closed: false });
  // a player asking the GM's client for someone else's character is refused there
  const a = runner("Mine");
  await assert.rejects(PortalOps._gm({ op: "close", actor: "Actor.nobody" }, { isGM: false }), /gone/);
  void a;
});
