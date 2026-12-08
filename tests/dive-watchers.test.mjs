/**
 * Sysadmins, Watchers and the overseer (Core Rules, Chapter 10, Data Fortresses: "Sysadmins";
 * Stealth Netrunning: "Going Quiet in the NET"): the Watchers the GM puts on an architecture, the
 * fortress's overseer on its top, a Quiet Jack In against every one of them, passing a Watcher on
 * its floor (the Demon's too), who has seen a runner and how far that reaches, and the GM's Search
 * and Zap for each. Dice are scripted: a runner's roll is Interface 4 + the die; a Watcher's roll
 * is the die as given (the mock Roll keeps the formula, which is checked).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeActor, asUser, dice, chat, loadTemplates, render, missingKeys } from "./helpers/foundry.mjs";

const { Settings } = await import("../scripts/settings.js");
const { RulesConfig } = await import("../scripts/apps/rules-config.js");
Settings.register(RulesConfig);
await import("../scripts/main.js");
const N = await import("../scripts/data/netarch.js");
const { DiveOps, normalizeDive } = await import("../scripts/home/dive-ops.js");
const { PortalOps } = await import("../scripts/home/portal-ops.js");
const { Dive } = await import("../scripts/apps/dive.js");
loadTemplates();
PortalOps.init();

function runner(name) {
  return makeActor({ name, type: "character", system: { stats: { body: { value: 6 }, will: { value: 5 } }, derivedStats: { hp: { value: 40, max: 40 } }, wealth: { value: 500, transactions: [] } } }, [
    { _id: "chair", name: "Netrunning Chair", type: "gear", system: {} },
    { _id: "role", name: "Netrunner", type: "role", system: { rank: 4, abilities: [] } },
    { _id: "deck", name: "Zetatech Parraline 6000", type: "cyberdeck", system: { equipped: "equipped", installedItems: { list: [], slots: 9 } } }
  ]);
}

/** n empty floors straight down, and whatever else is given. */
const tall = (name, n, extra = {}) => ({
  name, difficulty: "basic", demon: null, virus: `a${n}`,
  floors: Array.from({ length: n }, (_, i) => ({ key: `a${i + 1}`, branch: "a", depth: i + 1, from: i ? `a${i}` : null, kind: "empty", dv: null, ice: [] })),
  ...extra
});

async function make(layout) {
  asUser(true);
  return DiveOps.create({}, layout);
}

/** A chain of architectures, top first. */
async function chain(...layouts) {
  const items = [];
  for (const l of layouts) items.push(await make(l));
  for (let i = 0; i < items.length - 1; i++) await DiveOps.save(items[i], { ...DiveOps.arch(items[i]), below: [items[i + 1].uuid] });
  return items;
}

/** Walk a runner down every floor of the architecture they're in, to its bottom floor. */
async function toBottom(a) {
  const arch = await DiveOps._arch(DiveOps.dive(a));
  for (const f of arch.floors.filter((x) => x.branch === "a")) await DiveOps.move(a, f.key);
}

/** A card's or a page's text with Handlebars' escaped quotes back. */
const plain = (html) => String(html ?? "").replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
const formulas = (msg) => (msg?.rolls ?? []).map((r) => r.formula);
const checks = (html) => (html.match(/class="nah-check is-(ok|fail)"/g) ?? []).length;

/* ------------------------------------------ */
/*  Pure                                      */
/* ------------------------------------------ */

test("Watchers as stored: a floor each (the bottom floor when none, or gone), one sysadmin, no nameless; the overseer; old ones have none", () => {
  const old = N.normalizeArch(tall("Old", 4));
  assert.deepEqual([old.watchers, old.overseer], [[], null], "an architecture from before: no Watchers, no overseer");
  const a = N.normalizeArch(tall("Spire", 4, {
    watchers: [
      { id: "w1", name: "Rook", iface: 5, cloak: 1, pathfinder: 2, sysadmin: true },
      { id: "w2", name: "Gull", at: "a2", sysadmin: true, duty: false },
      { id: "w3", name: "", at: "a1" },
      { id: "w4", name: "Moth", at: "z9", iface: 40 }
    ],
    overseer: { name: "Mother", iface: 8, pathfinder: 3 }
  }));
  assert.deepEqual(a.watchers.map((w) => [w.id, w.name, w.at, w.sysadmin, w.duty, w.iface]), [["w1", "Rook", "a4", true, true, 5], ["w2", "Gull", "a2", false, false, 4], ["w4", "Moth", "a4", false, true, 10]]);
  assert.deepEqual([a.overseer.name, a.overseer.iface, a.overseer.pathfinder, a.overseer.cloak, a.overseer.duty], ["Mother", 8, 3, 0, true]);
  assert.equal(N.normalizeOverseer({ name: "  " }), null, "a blank name: none");
  assert.deepEqual(N.normalizeArch({ kind: "board", watchers: [{ name: "X" }], overseer: { name: "Y" } }).watchers, [], "a Bulletin Board has none");
  // normalized twice, the same
  assert.deepEqual(N.normalizeArch(a).watchers, a.watchers);
});

test("who watches an architecture: its Demon while it's up, its Watchers on duty, and the overseer of its fortress, below the top too", () => {
  const top = { ...N.normalizeArch(tall("Top", 3, { overseer: { id: "o", name: "Mother", iface: 7 } })), uuid: "T", below: ["L"] };
  const low = { ...N.normalizeArch(tall("Low", 3, { demon: { type: "efreet", at: "a1" }, watchers: [{ id: "r", name: "Rook", iface: 5 }, { id: "s", name: "Sleepy", duty: false }] })), uuid: "L" };
  const all = [top, low];
  let w = N.watchersOf(low, all);
  assert.deepEqual(w.map((x) => [x.key, x.kind, x.iface, x.at, x.scope]), [["demon", "demon", 4, "a1", "arch"], ["w:r", "watcher", 5, "a3", "arch"], ["o:T", "overseer", 7, null, "fortress"]]);
  assert.equal(w[2].topName, "Top");
  assert.deepEqual(N.watchersOf(low, all, { offDuty: true }).map((x) => x.key), ["demon", "w:r", "w:s", "o:T"], "the GM's list has the one off duty");
  assert.deepEqual(N.watchersOf(low, all, { demon: { rez: 0, derezzed: true } }).map((x) => x.key), ["w:r", "o:T"], "a Derezzed Demon watches nothing");
  assert.deepEqual(N.watchersOf(top, all).map((x) => x.key), ["o:T"], "the overseer on its own top");
  assert.deepEqual(N.watchersOf({ ...low, uuid: "X" }, [{ ...low, uuid: "X" }]).map((x) => x.key), ["demon", "w:r"], "no fortress: no overseer");
  assert.equal(N.slipsPast(9, 9), false, "the Watcher wins a tie");
});

test("a dive from before: no one has seen them by name, met no one, known nowhere, no searches", () => {
  const d = normalizeDive({ arch: "Item.x", stealth: "seen", turn: { used: 1 } });
  assert.deepEqual([d.seenBy, d.met, d.known, d.turn.searched], [[], [], [], []]);
});

/* ------------------------------------------ */
/*  A Quiet Jack In against every Watcher     */
/* ------------------------------------------ */

test("a Quiet Jack In against the Demon and two Watchers: one roll of theirs, a contest a Watcher, losing to one is enough; one off duty doesn't roll", async () => {
  const item = await make(tall("Spire", 4, {
    demon: { type: "imp", at: "a2" },
    watchers: [{ id: "rook", name: "Rook", iface: 5, sysadmin: true }, { id: "gull", name: "Gull", iface: 6, at: "a1" }, { id: "nap", name: "Napper", iface: 9, duty: false }]
  }));
  const a = runner("Wren");
  asUser(false);
  chat.length = 0;
  // Cloak 4 + 8 = 12 against the Imp's 5, Rook's 12 (a tie: Rook sees them), Gull's 3
  dice.next = [8, 5, 12, 3];
  const d = await DiveOps.jackIn(a, item.uuid, { rig: "chair", quiet: true });
  assert.equal(d.stealth, "seen");
  assert.deepEqual(d.seenBy, [{ key: "w:rook", name: "Rook", kind: "watcher" }]);
  assert.equal(d.turn.used, 2, "still one more NET Action, however many are watching");
  const card = chat.at(-1);
  assert.deepEqual(formulas(card), ["1d10 + 3", "1d10 + 5", "1d10 + 6"], "the Imp, Rook and Gull: Napper's off duty");
  assert.equal(checks(card.content), 3, "a contest each on the card");
  assert.match(plain(card.content), /Imp's 5/);
  assert.match(plain(card.content), /Rook \(sysadmin\)'s 12/);
  assert.match(plain(card.content), /Gull's 3/);
  assert.match(plain(card.content), /and Rook \(sysadmin\) sees them/);
  assert.ok(!/Napper/.test(card.content));
  assert.equal(d.known.length, 0, "a sysadmin's word goes no further than its architecture");
  await DiveOps.jackOut(a, { unsafe: true });
  // beating them all: unseen
  dice.next = [9, 5, 12, 3];
  const e = await DiveOps.jackIn(a, item.uuid, { rig: "chair", quiet: true });
  assert.deepEqual([e.stealth, e.seenBy], ["unseen", []]);
  assert.match(plain(chat.at(-1).content), /unseen, past all 3 of its Watchers/);
  await DiveOps.jackOut(a, { unsafe: true });
});

/* ------------------------------------------ */
/*  Passing a Watcher                         */
/* ------------------------------------------ */

test("passing a Watcher on its floor: the Demon's (won) and a Watcher's (lost); no NET Action; once met, not again; a seen runner doesn't roll", async () => {
  const item = await make(tall("Vault", 4, {
    demon: { type: "imp", at: "a2" },
    // Rook camps on the bottom floor (no floor given)
    watchers: [{ id: "rook", name: "Rook", iface: 5, pathfinder: 2 }]
  }));
  const a = runner("Moth");
  asUser(false);
  dice.next = [9, 2, 3];
  await DiveOps.jackIn(a, item.uuid, { rig: "chair", quiet: true });
  assert.equal(DiveOps.dive(a).stealth, "unseen");
  const used = DiveOps.dive(a).turn.used;
  chat.length = 0;
  await DiveOps.move(a, "a1");
  assert.equal(chat.length, 0, "no Watcher on floor 1");
  // the Imp's floor: Interface + Cloak 4 + 8 against its Interface + Pathfinder (3 + 0) + 1d10 (5)
  dice.next = [8, 5];
  await DiveOps.move(a, "a2");
  let d = DiveOps.dive(a);
  assert.deepEqual([d.stealth, d.met, d.turn.used], ["unseen", ["demon"], used], "still hidden, and it cost nothing");
  assert.deepEqual(formulas(chat.at(-1)), ["1d10 + 3"]);
  assert.match(plain(chat.at(-1).content), /slips past Imp on floor 2/);
  // back up and down again: the Imp's already been passed
  await DiveOps.move(a, "a1");
  const n = chat.length;
  await DiveOps.move(a, "a2");
  assert.equal(chat.length, n, "no second contest with the same Watcher");
  await DiveOps.move(a, "a3");
  // Rook on the bottom floor: 4 + 3 = 7 against Interface 5 + Pathfinder 2 + 1d10 (9)
  dice.next = [3, 9];
  await DiveOps.move(a, "a4");
  d = DiveOps.dive(a);
  assert.deepEqual([d.stealth, d.seenBy.map((w) => w.key), d.turn.used], ["seen", ["w:rook"], used]);
  assert.deepEqual(formulas(chat.at(-1)), ["1d10 + 7"]);
  assert.match(plain(chat.at(-1).content), /Rook sees <b>Moth<\/b> on floor 4/);
  assert.equal(checks(chat.at(-1).content), 1);
  await DiveOps.jackOut(a, { unsafe: true });
  // in loud: nobody to slip past
  await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  chat.length = 0;
  await DiveOps.move(a, "a1");
  await DiveOps.move(a, "a2");
  assert.equal(chat.length, 0, "a runner who's seen doesn't roll to pass");
  await DiveOps.jackOut(a, { unsafe: true });
});

test("in through a portal onto a Watcher's floor: passing it there", async () => {
  const item = await make(tall("Annex", 3, { watchers: [{ id: "k", name: "Keeper", iface: 3, at: "a2" }] }));
  const gp = await PortalOps.cut(item.uuid, { floor: "a2", label: "Side door" });
  const a = runner("Latch");
  asUser(false);
  // quiet past Keeper at the door (4 + 9 vs 2), then Keeper on the portal's floor (4 + 1 vs 10)
  dice.next = [9, 2, 1, 10];
  const d = await DiveOps.jackIn(a, item.uuid, { rig: "chair", quiet: true, passkey: gp.passkey });
  assert.equal(d.at, "a2");
  const now = DiveOps.dive(a);
  assert.deepEqual([now.stealth, now.seenBy.map((w) => w.name)], ["seen", ["Keeper"]]);
  assert.match(plain(chat.at(-1).content), /Keeper sees/);
  await DiveOps.jackOut(a, { unsafe: true });
});

/* ------------------------------------------ */
/*  Sysadmins and the overseer in a fortress  */
/* ------------------------------------------ */

test("a fortress: the overseer rolls at the top and again below; seen by a sysadmin stays in its architecture", async () => {
  const [top, mid, low] = await chain(
    tall("Kang Tao: Lobby", 3, { overseer: { id: "mom", name: "Mother", iface: 6, pathfinder: 1 } }),
    tall("Kang Tao: Ledger", 3, { watchers: [{ id: "rook", name: "Rook", iface: 4, sysadmin: true }] }),
    tall("Kang Tao: Core", 3)
  );
  const a = runner("Vesper");
  asUser(false);
  chat.length = 0;
  // at the top: Cloak 4 + 8 against Mother's Interface 6 + 1d10 (3)
  dice.next = [8, 3];
  await DiveOps.jackIn(a, top.uuid, { rig: "chair", quiet: true });
  assert.equal(DiveOps.dive(a).stealth, "unseen");
  assert.deepEqual(formulas(chat.at(-1)), ["1d10 + 6"]);
  assert.match(plain(chat.at(-1).content), /Mother \(overseer\)'s 3/);
  await toBottom(a);
  // into the Ledger quietly: Rook (12, a tie: seen) and Mother again (3, beaten)
  dice.next = [8, 12, 3];
  let d = await DiveOps.descend(a, mid.uuid, { quiet: true });
  assert.deepEqual(formulas(chat.at(-1)), ["1d10 + 4", "1d10 + 6"], "the sysadmin, and the overseer again");
  assert.deepEqual([d.stealth, d.seenBy.map((w) => w.key), d.known], ["seen", ["w:rook"], []]);
  // the runner's screen: who saw them, and that it goes no further than here
  const app = { uiState: { dive: { mode: "run" } }, actor: a, render() {} };
  let ctx = await Dive.prepare(app, a);
  assert.equal(ctx.dive.watch.seenBy, "Rook (sysadmin)");
  assert.equal(ctx.dive.watch.reach, "Known in this architecture");
  assert.equal(ctx.dive.watch.fortress, false);
  assert.deepEqual(ctx.dive.gmWatchers, [], "a player sees no list of Watchers");
  let html = plain(render("dive.hbs", ctx));
  assert.ok(html.includes("Known in this architecture") && html.includes("Seen by: Rook (sysadmin)"));
  assert.ok(!html.includes("Mother"), "nothing of a Watcher they haven't met");
  // down into the Core: a fresh Quiet Jack In is still theirs to make, and only the overseer watches there
  await toBottom(a);
  ctx = await Dive.prepare(app, a);
  assert.equal(ctx.dive.deeperQuiet, true);
  assert.equal(ctx.dive.downKnown, "");
  dice.next = [8, 2];
  d = await DiveOps.descend(a, low.uuid, { quiet: true });
  assert.deepEqual(formulas(chat.at(-1)), ["1d10 + 6"]);
  assert.deepEqual([d.stealth, d.seenBy], ["unseen", []], "Rook's word stayed in the Ledger");
  assert.equal(d.above[1].stealth, "seen", "and the Ledger still knows");
  await DiveOps.jackOut(a, { unsafe: true });
});

test("seen by the overseer: known in the whole fortress for the rest of the dive; the next architecture starts seen, with no Quiet Jack In offered", async () => {
  const [top, mid, low] = await chain(
    tall("Biotech: Gate", 2, { overseer: { id: "mom", name: "Mother", iface: 6 } }),
    tall("Biotech: Labs", 2, { demon: { type: "imp", at: "a1" } }),
    tall("Biotech: Vault", 2)
  );
  const a = runner("Ash");
  asUser(false);
  // Mother wins at the door: 4 + 3 against 9
  dice.next = [3, 9];
  let d = await DiveOps.jackIn(a, top.uuid, { rig: "chair", quiet: true });
  d = DiveOps.dive(a);
  assert.deepEqual([d.stealth, d.seenBy.map((w) => w.key), d.known], ["seen", [`o:${top.uuid}`], [{ top: top.uuid, name: "Biotech: Gate", by: "Mother" }]]);
  assert.match(plain(chat.at(-1).content), /known in every architecture of Biotech: Gate/);
  await toBottom(a);
  // the screen: no going quiet below, and why
  const app = { uiState: { dive: { mode: "run" } }, actor: a, render() {} };
  let ctx = await Dive.prepare(app, a);
  assert.equal(ctx.dive.deeperQuiet, false);
  assert.match(ctx.dive.downKnown, /Mother, the overseer of Biotech: Gate, already knows you're in/);
  assert.equal(ctx.dive.watch.reach, "Known in the whole fortress");
  let html = plain(render("dive.hbs", ctx));
  assert.ok(!html.includes('name="diveDownQuiet"') && html.includes("already knows you're in"));
  await assert.rejects(DiveOps.descend(a, mid.uuid, { quiet: true }), /no Quiet Jack In hides you/);
  assert.equal(DiveOps.dive(a).arch, top.uuid, "refused: still at the Gate");
  chat.length = 0;
  d = await DiveOps.descend(a, mid.uuid);
  assert.deepEqual([d.stealth, d.seenBy.map((w) => w.key)], ["seen", [`o:${top.uuid}`]]);
  assert.match(plain(chat.at(-1).content), /already knows <b>Ash<\/b>: they arrive seen/);
  // so there's no slipping past the Labs' Imp on its floor either
  await DiveOps.move(a, "a1");
  assert.equal(chat.length, 1);
  ctx = await Dive.prepare(app, a);
  assert.deepEqual([ctx.dive.watch.reach, ctx.dive.watch.fortress, ctx.dive.watch.seenBy], ["Known in the whole fortress", true, "Mother (overseer)"]);
  html = plain(render("dive.hbs", ctx));
  assert.ok(html.includes("is-fortress") && html.includes("for the rest of this dive"));
  // a crewmate in through a portal into the Labs has a run of their own: the overseer doesn't know them
  asUser(true);
  const gp = await PortalOps.cut(mid.uuid, { floor: "a2" });
  const b = runner("Bram");
  asUser(false);
  // Mother and the Imp both beaten... then Mother catches Bram in the Vault, under the portal's architecture
  dice.next = [9, 2, 3];
  const e = await DiveOps.jackIn(b, mid.uuid, { rig: "chair", quiet: true, passkey: gp.passkey });
  assert.deepEqual([e.stealth, e.known], ["unseen", []], "every runner has their own run");
  assert.deepEqual(formulas(chat.at(-1)), ["1d10 + 3", "1d10 + 6"], "the Labs' Imp, and the overseer: the fortress's top is over a portal's architecture too");
  // a GM search by the overseer finds Bram here (Interface 6 + Pathfinder 0 + 1d10: 12 against 4 + 5)
  asUser(true);
  dice.next = [12, 5];
  await DiveOps.watcherActs(b, `o:${top.uuid}`, "search");
  assert.deepEqual(DiveOps.dive(b).known.map((k) => k.top), [top.uuid]);
  asUser(false);
  dice.next = [];
  const f = await DiveOps.descend(b, low.uuid);
  assert.equal(f.stealth, "seen");
  assert.deepEqual(f.seenBy.map((w) => w.key), [`o:${top.uuid}`], "found in the Labs, known in the Vault");
  // back up from the Labs to the Gate: Ash is known there too
  await DiveOps.move(a, null);
  d = await DiveOps.ascend(a);
  assert.deepEqual([d.arch, d.stealth], [top.uuid, "seen"]);
  await DiveOps.jackOut(a, { unsafe: true });
  await DiveOps.jackOut(b, { unsafe: true });
  // a new dive: nothing known
  dice.next = [9, 2];
  const g = await DiveOps.jackIn(a, top.uuid, { rig: "chair", quiet: true });
  assert.deepEqual([g.stealth, g.known], ["unseen", []]);
  await DiveOps.jackOut(a, { unsafe: true });
  void low;
});

/* ------------------------------------------ */
/*  The GM's Watcher actions                  */
/* ------------------------------------------ */

test("the GM's Watchers: Search once a Turn, Zap as the Demon does, the overseer from any architecture of its fortress; off duty, gone or a player: refused", async () => {
  const [top, low] = await chain(
    tall("Arasaka: Front", 2, { overseer: { id: "mom", name: "Mother", iface: 6, pathfinder: 2 } }),
    tall("Arasaka: Back", 3, { demon: { type: "imp", at: "a3" }, watchers: [{ id: "rook", name: "Rook", iface: 5, pathfinder: 1, sysadmin: true }, { id: "nap", name: "Napper", duty: false }] })
  );
  const a = runner("Kite");
  asUser(true);
  // the GM sends them to the Back, quiet past all three (Imp, Rook, Mother)
  dice.next = [9, 1, 1, 1];
  await DiveOps.jackIn(a, low.uuid, { rig: "chair", quiet: true });
  assert.equal(DiveOps.dive(a).stealth, "unseen");
  // Rook searches: Interface 5 + Pathfinder 1 + 1d10 (6) against the runner's Interface + Cloak 4 + 3: missed
  chat.length = 0;
  dice.next = [6, 3];
  let r = await DiveOps.watcherActs(a, "w:rook", "search");
  assert.equal(r.won, false);
  assert.deepEqual(formulas(chat.at(-1)), ["1d10 + 6"]);
  assert.match(plain(chat.at(-1).content), /Rook \(sysadmin\)<\/b> searches for <b>Kite<\/b> and misses/);
  await assert.rejects(DiveOps.watcherActs(a, "w:rook", "search"), /already searched this Turn/);
  // the overseer from here: Interface 6 + Pathfinder 2, and found
  dice.next = [11, 2];
  r = await DiveOps.watcherActs(a, `o:${top.uuid}`, "search");
  assert.equal(r.won, true);
  assert.deepEqual(formulas(chat.at(-1)), ["1d10 + 8"]);
  let d = DiveOps.dive(a);
  assert.deepEqual([d.stealth, d.known.map((k) => k.by)], ["seen", ["Mother"]]);
  assert.deepEqual(d.turn.searched, ["w:rook", `o:${top.uuid}`]);
  // the GM's side of the screen: each Watcher, where, and what it's done
  const app = { uiState: { dive: { mode: "run" } }, actor: a, render() {}, act: async (fn) => fn() };
  let ctx = await Dive.prepare(app, a);
  assert.deepEqual(ctx.dive.gmWatchers.map((w) => [w.key, w.duty, w.searched, w.seen]), [["w:rook", true, true, false], ["w:nap", false, false, false], [`o:${top.uuid}`, true, true, true]]);
  assert.match(ctx.dive.gmWatchers[2].where, /every architecture/);
  let html = plain(render("dive.hbs", ctx));
  assert.ok(html.includes('data-action="diveWatcher"') && html.includes(`data-watcher="o:${top.uuid}"`));
  // a new Turn: Rook may search again
  await DiveOps.newTurn(a);
  dice.next = [12, 1];
  assert.equal((await DiveOps.watcherActs(a, "w:rook", "search")).won, true);
  d = DiveOps.dive(a);
  assert.deepEqual(d.seenBy.map((w) => w.key), [`o:${top.uuid}`, "w:rook"]);
  // Rook Zaps: Interface 5 + 1d10 (12) against Interface 4 + 2, 1d6 (4) brain damage
  dice.next = [12, 2, 4];
  r = await DiveOps.watcherActs(a, "w:rook", "zap");
  assert.equal(r.won, true);
  assert.equal(a.system.derivedStats.hp.value, 36);
  assert.deepEqual(formulas(chat.at(-1)), ["1d10 + 5", "1d6"]);
  assert.match(plain(chat.at(-1).content), /Rook \(sysadmin\)<\/b> Zaps <b>Kite<\/b>/);
  // the overseer Zaps from the app's button, and misses
  dice.next = [2, 9];
  await Dive.actions.diveWatcher.call(app, null, { dataset: { what: "zap" }, closest: () => ({ dataset: { watcher: `o:${top.uuid}` } }) });
  assert.equal(a.system.derivedStats.hp.value, 36);
  assert.match(plain(chat.at(-1).content), /Mother \(overseer\)<\/b>'s Zap misses/);
  // the Demon, as before: no once-a-Turn on it
  dice.next = [1, 9];
  await DiveOps.demonActs(a, "search");
  dice.next = [1, 9];
  await DiveOps.demonActs(a, "search");
  assert.match(plain(chat.at(-1).content), /Imp<\/b> looks for <b>Kite<\/b> and misses/);
  // refused: off duty, a Watcher not here, and a player
  await assert.rejects(DiveOps.watcherActs(a, "w:nap", "zap"), /off duty/);
  await assert.rejects(DiveOps.watcherActs(a, "w:nobody", "zap"), /isn't in the architecture/);
  asUser(false);
  await assert.rejects(DiveOps.watcherActs(a, "w:rook", "zap"), /GM/);
  await assert.rejects(DiveOps.setWatchers(low, { watchers: [] }), /GM/);
  ctx = await Dive.prepare(app, a);
  assert.deepEqual(ctx.dive.gmWatchers, []);
  html = plain(render("dive.hbs", ctx));
  assert.ok(!html.includes('data-action="diveWatcher"'), "no Watcher buttons on a player's screen");
  assert.ok(html.includes("Seen by: Mother (overseer), Rook (sysadmin)"));
  asUser(true);
  await DiveOps.jackOut(a, { unsafe: true });
  assert.deepEqual([...missingKeys].filter((k) => k.startsWith("NEONHOME.Dive")), []);
});

/* ------------------------------------------ */
/*  The Architect and the fortress view       */
/* ------------------------------------------ */

/** Enough of a form for the Architect's Watchers section: rows of named inputs. */
function fakeBox(rows, overseer, admin) {
  const field = (vals) => (sel) => {
    const n = /\[name=(\w+)\]/.exec(sel)?.[1];
    if (!(n in vals)) return null;
    const v = vals[n];
    return typeof v === "boolean" ? { checked: v, value: v ? "on" : "" } : { value: String(v), checked: false };
  };
  const rowEls = rows.map((r) => ({ dataset: { watchRow: r.id ?? "" }, querySelector: field(r) }));
  const box = {
    querySelectorAll: (sel) => (sel === "[data-watch-row]" ? rowEls : []),
    querySelector: (sel) => {
      if (sel === "[name=watchSysadmin]:checked") return admin === null ? null : { value: admin };
      if (sel === "[data-overseer]") return overseer ? { dataset: { overseer: overseer.id ?? "" }, querySelector: field(overseer) } : null;
      return null;
    }
  };
  return { closest: () => box };
}

test("the Architect: Watchers and a sysadmin saved, the overseer on a fortress's top (said on the members), kept on regenerate; the map and the fortress view show them", async () => {
  const [top, low] = await chain(tall("Militech: Shell", 3), tall("Militech: Heart", 4, { demon: { type: "efreet", at: "a2" } }));
  const actor = makeActor({ name: "GM view", type: "character", system: {} });
  const app = { uiState: { dive: { mode: "architect", arch: low.uuid } }, actor, render() {}, act: async (fn) => fn() };
  asUser(true);
  let ctx = await Dive.prepare(app, actor);
  assert.equal(ctx.dive.watch.isTop, false, "no overseer to set below the top");
  assert.equal(ctx.dive.watch.rows.length, 1, "a blank row to add one");
  assert.equal(ctx.dive.watch.rows[0].floors.find((f) => f.selected).key, "a4", "the bottom floor by default");
  // two Watchers, the new one the sysadmin; a row with no name is dropped
  await Dive.actions.diveWatchersSave.call(app, null, fakeBox([
    { id: "", name: "Rook", iface: 5, cloak: 1, pathfinder: 2, at: "a3", duty: true },
    { id: "x", name: "", iface: 4, cloak: 0, pathfinder: 0, at: "a1", duty: true }
  ], null, "new"));
  let arch = DiveOps.arch(low);
  assert.deepEqual(arch.watchers.map((w) => [w.name, w.iface, w.cloak, w.pathfinder, w.at, w.duty, w.sysadmin]), [["Rook", 5, 1, 2, "a3", true, true]]);
  const rookId = arch.watchers[0].id;
  await Dive.actions.diveWatchersSave.call(app, null, fakeBox([
    { id: rookId, name: "Rook", iface: 5, cloak: 1, pathfinder: 2, at: "a3", duty: true },
    { id: "", name: "Gull", iface: 3, cloak: 0, pathfinder: 0, at: "a4", duty: false }
  ], null, rookId));
  arch = DiveOps.arch(low);
  assert.deepEqual(arch.watchers.map((w) => [w.name, w.sysadmin, w.duty]), [["Rook", true, true], ["Gull", false, false]]);
  // the overseer, on the top
  app.uiState.dive.arch = top.uuid;
  ctx = await Dive.prepare(app, actor);
  assert.equal(ctx.dive.watch.isTop, true);
  let html = plain(render("dive.hbs", ctx));
  assert.ok(html.includes("data-overseer") && html.includes('data-action="diveWatchersSave"'));
  await Dive.actions.diveWatchersSave.call(app, null, fakeBox([], { id: "", name: "Mother", iface: 7, cloak: 2, pathfinder: 3, duty: true }, ""));
  assert.deepEqual([DiveOps.arch(top).overseer.name, DiveOps.arch(top).overseer.iface], ["Mother", 7]);
  // on the member below: whose overseer it is
  app.uiState.dive.arch = low.uuid;
  ctx = await Dive.prepare(app, actor);
  assert.deepEqual(ctx.dive.watch.from, ["Overseer of Militech: Shell: Mother, a Watcher here too."]);
  assert.equal(ctx.dive.map.rows[2].cells[0].watchers, "Rook (Sysadmin)", "the map tags the floor a Watcher sits on");
  html = plain(render("dive.hbs", ctx));
  assert.ok(html.includes("is-watcher") && html.includes('data-watch-row="') && html.includes("Overseer of Militech: Shell"));
  // regenerated: its floors are new, its Watchers and overseer stay
  await Dive.actions.diveRegen.call(app);
  arch = DiveOps.arch(low);
  assert.deepEqual(arch.watchers.map((w) => w.name), ["Rook", "Gull"]);
  assert.ok(arch.watchers.every((w) => arch.floors.some((f) => f.key === w.at)), "each on a floor the new layout has");
  app.uiState.dive.arch = top.uuid;
  await Dive.actions.diveRegen.call(app);
  assert.equal(DiveOps.arch(top).overseer.name, "Mother");
  // a floor that's gone: the Watcher moves to the bottom floor
  const cut = DiveOps.arch(low);
  const kept = N.normalizeArch({ ...cut, floors: cut.floors.filter((f) => f.key !== cut.watchers[0].at || f.key === cut.virus) });
  assert.ok(kept.watchers.every((w) => kept.floors.some((f) => f.key === w.at)));
  // the fortress view: the overseer, and each architecture's Watchers and sysadmin
  app.uiState.dive = { mode: "architect", arch: top.uuid, view: "fortress" };
  ctx = await Dive.prepare(app, actor);
  const [f] = ctx.dive.fortresses;
  assert.deepEqual(f.overseer, { name: "Mother", iface: 7, duty: true });
  const heart = f.rows[1].nodes[0];
  assert.deepEqual([heart.watchers, heart.sysadmin], ["1 Watcher(s)", "Rook"]);
  html = plain(render("dive.hbs", ctx));
  assert.ok(html.includes("Mother") && html.includes("sysadmin Rook") && html.includes("a Watcher in every architecture"));
  assert.deepEqual([...missingKeys].filter((k) => k.startsWith("NEONHOME.Dive")), []);
});

test("GM only: setting Watchers and an overseer; a player's client still reads the overseer for a Quiet Jack In", async () => {
  const [top, low] = await chain(tall("Zeta: Up", 2, { overseer: { name: "Mother", iface: 5 } }), tall("Zeta: Down", 2));
  asUser(false);
  await assert.rejects(DiveOps.setWatchers(top, { overseer: { name: "Nobody" } }), /GM/);
  assert.equal(DiveOps.arch(top).overseer.name, "Mother");
  const gp = await (async () => {
    asUser(true);
    return PortalOps.cut(low.uuid, { floor: "a1" });
  })();
  const a = runner("Dace");
  asUser(false);
  dice.next = [2, 9];
  const d = await DiveOps.jackIn(a, low.uuid, { rig: "chair", quiet: true, passkey: gp.passkey });
  assert.deepEqual([d.stealth, d.known.map((k) => k.by)], ["seen", ["Mother"]]);
  asUser(true);
  await DiveOps.jackOut(a, { unsafe: true });
});
