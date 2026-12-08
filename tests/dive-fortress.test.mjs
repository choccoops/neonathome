/**
 * The GM's Data Fortress tools (Core Rules, Chapter 10, "Data Fortresses"; Item Compendium,
 * Chapter 06, "Building an Architecture"): the fortress as a tree with its depth and root, the
 * links the Architect makes and refuses, what an architecture and a fortress cost, the "Build a
 * fortress" generator, and the view.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { asUser, dialogs, loadTemplates, render, missingKeys, makeActor } from "./helpers/foundry.mjs";

const { Settings } = await import("../scripts/settings.js");
const { RulesConfig } = await import("../scripts/apps/rules-config.js");
Settings.register(RulesConfig);
await import("../scripts/main.js");
const N = await import("../scripts/data/netarch.js");
const C = await import("../scripts/data/netcost.js");
const { DiveOps } = await import("../scripts/home/dive-ops.js");
const { Dive } = await import("../scripts/apps/dive.js");
const { RuleBlock } = await import("../scripts/home/ops.js");
loadTemplates();

/** An architecture of n empty floors straight down (and whatever's put on them). */
const tall = (name, n, extra = {}) => ({
  name, difficulty: "basic", demon: null, virus: `a${n}`,
  floors: Array.from({ length: n }, (_, i) => ({ key: `a${i + 1}`, branch: "a", depth: i + 1, from: i ? `a${i}` : null, kind: "empty", ice: [] })),
  ...extra
});
/** Pure: a normalized architecture with a uuid and what's under it. */
const pure = (uuid, n, below = []) => ({ ...N.normalizeArch({ ...tall(uuid, n), below }), uuid, name: uuid });
const getter = (list) => (u) => list.find((a) => a.uuid === u) ?? null;

async function make(layout) {
  asUser(true);
  return DiveOps.create({}, layout);
}

/** A seeded die (mulberry32), so a run of fortresses can be repeated. */
function seeded(seed) {
  let t = seed >>> 0;
  return (sides) => {
    t = (t + 0x6d2b79f5) >>> 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return 1 + Math.floor((((r ^ (r >>> 14)) >>> 0) / 4294967296) * sides);
  };
}

/* ------------------------------------------ */
/*  The tree, its depth and its root          */
/* ------------------------------------------ */

test("a chain: one row each, floors counted on down, the bottom architecture's bottom floor the root", () => {
  const list = [pure("A", 10, ["B"]), pure("B", 12, ["C"]), pure("C", 5)];
  const t = N.fortressTree(list[0], getter(list));
  assert.deepEqual(t.rows.map((r) => r.map((n) => n.uuid)), [["A"], ["B"], ["C"]]);
  assert.deepEqual(t.nodes.map((n) => [n.start, n.end]), [[0, 10], [10, 22], [22, 27]]);
  assert.equal(t.archs, 3);
  assert.equal(t.floors, 27);
  assert.deepEqual(t.root, ["C"]);
  assert.equal(t.error, null);
});

test("a branch: two side by side, and the root is the deeper one's bottom floor (both when they're as deep)", () => {
  let list = [pure("A", 6, ["B", "C"]), pure("B", 4), pure("C", 9)];
  let t = N.fortressTree(list[0], getter(list));
  assert.deepEqual(t.rows.map((r) => r.map((n) => n.uuid)), [["A"], ["B", "C"]]);
  assert.equal(t.floors, 15, "the longest way down: A then C");
  assert.deepEqual(t.root, ["C"]);
  list = [pure("A", 6, ["B", "C"]), pure("B", 9), pure("C", 9)];
  t = N.fortressTree(list[0], getter(list));
  assert.deepEqual(t.root, ["B", "C"], "as deep as each other: both");
});

test("a branch that joins again: the one they join in sits under both, starting after the longer side", () => {
  const list = [pure("A", 5, ["B", "C"]), pure("B", 3, ["D"]), pure("C", 11, ["D"]), pure("D", 7, ["E"]), pure("E", 4)];
  const t = N.fortressTree(list[0], getter(list));
  assert.deepEqual(t.rows.map((r) => r.map((n) => n.uuid)), [["A"], ["B", "C"], ["D"], ["E"]]);
  const d = t.nodes.find((n) => n.uuid === "D");
  assert.deepEqual(d.parents, ["B", "C"]);
  assert.equal(d.start, 16, "after A (5) and C (11), the longer way");
  assert.equal(t.floors, 5 + 11 + 7 + 4);
  assert.equal(t.archs, 5, "D is counted once");
  assert.deepEqual(t.root, ["E"]);
});

test("depth is the longest way from the top's first floor to the deepest bottom floor (a branch inside an architecture doesn't add to it)", () => {
  // A's trunk is 6 floors; a branch of its own floors hangs off floor 3 and stops at 5
  const a = { ...N.normalizeArch({ ...tall("A", 6), floors: [...tall("A", 6).floors, { key: "b4", branch: "b", depth: 4, from: "a3", kind: "empty", ice: [] }, { key: "b5", branch: "b", depth: 5, from: "b4", kind: "empty", ice: [] }], below: ["B"] }), uuid: "A" };
  const list = [a, pure("B", 8)];
  assert.equal(N.fortressTree(a, getter(list)).floors, 14);
  assert.equal(N.fortress(a, getter(list)).floors, 14, "the same count the dive and the save use");
});

/* ------------------------------------------ */
/*  Linking, and what's refused               */
/* ------------------------------------------ */

test("the GM links architectures from the view and unlinks them; each refusal says why", async () => {
  const top = await make(tall("Gate", 10));
  const mid = await make(tall("Vault", 20));
  const low = await make(tall("Core", 20));
  await DiveOps.link(top.uuid, mid.uuid);
  await DiveOps.link(mid.uuid, low.uuid);
  assert.deepEqual(DiveOps.arch(top).below, [mid.uuid]);
  assert.deepEqual(DiveOps.arch(mid).below, [low.uuid]);
  const refused = async (p, c, re) => assert.rejects(DiveOps.link(p, c), (e) => e instanceof RuleBlock && re.test(e.message));
  await refused(top.uuid, top.uuid, /its own bottom floor/);
  await refused(top.uuid, mid.uuid, /already under this one/);
  await refused(low.uuid, top.uuid, /round in a circle/);
  const board = await make({ kind: "board", name: "Board", board: {}, floors: [] });
  await refused(low.uuid, board.uuid, /Bulletin Board/);
  await refused(low.uuid, "Item.nothing", /isn't there/);
  // past 60 floors: 10 + 20 + 20 + 11
  const deep = await make(tall("Too deep", 11));
  await refused(low.uuid, deep.uuid, /60 floors at most, top to bottom \(61 here\)/);
  assert.deepEqual(DiveOps.arch(low).below, [], "nothing written");
  // a seventh architecture: three more of 1 floor fit the depth, the fourth is one too many
  const smalls = [];
  for (const n of [1, 2, 3, 4]) smalls.push(await make(tall(`Annex ${n}`, 1)));
  for (const s of smalls.slice(0, 3)) await DiveOps.link(top.uuid, s.uuid);
  await refused(top.uuid, smalls[3].uuid, /six architectures at most \(7 here\)/);
  assert.equal(DiveOps.arch(top).below.length, 4);
  // unlinking deletes nothing and needs no checks
  await DiveOps.unlink(top.uuid, smalls[0].uuid);
  assert.equal(DiveOps.arch(top).below.includes(smalls[0].uuid), false);
  assert.ok(game.items.get(smalls[0].id), "the item stays");
  // the players can't
  asUser(false);
  await assert.rejects(DiveOps.link(top.uuid, smalls[3].uuid), RuleBlock);
  await assert.rejects(DiveOps.unlink(top.uuid, mid.uuid), RuleBlock);
  await assert.rejects(DiveOps.dissolve(top.uuid), RuleBlock);
  await assert.rejects(DiveOps.buildFortress({ count: 3 }), RuleBlock);
  asUser(true);
  // taking it apart: every link gone, every item still there
  const gone = await DiveOps.dissolve(top.uuid);
  assert.equal(gone.length, 5);
  for (const u of gone) assert.deepEqual(DiveOps.arch(fromUuidSync(u)).below, []);
});

test("the save's own checks and the link's agree: the same messages, whichever member changed", () => {
  const list = [pure("A", 30, ["B"]), pure("B", 30)];
  assert.equal(N.linkProblem("B", "C", [...list, pure("C", 1)]).error, "deep");
  assert.equal(N.fortressProblem({ ...list[1], below: ["C"] }, [list[0], { ...list[1], below: ["C"] }, pure("C", 1)]).error, "deep");
  assert.equal(N.linkProblem("A", "A", list).error, "self");
  assert.equal(N.linkProblem("B", "A", list).error, "loop");
  assert.equal(N.linkProblem("A", "B", list).error, "already");
});

/* ------------------------------------------ */
/*  Cost                                      */
/* ------------------------------------------ */

test("an architecture's cost from its parts at the book's prices; a fortress's is ten times each", () => {
  const a = N.normalizeArch({
    name: "Clinic", difficulty: "standard", demon: { type: "efreet", at: "a3" }, virus: "a8",
    floors: [
      { key: "a1", branch: "a", depth: 1, from: null, kind: "password", dv: 6 },
      { key: "a2", branch: "a", depth: 2, from: "a1", kind: "ice", ice: ["hellhound", "killer"] },
      { key: "a3", branch: "a", depth: 3, from: "a2", kind: "node", dv: 8 },
      { key: "a4", branch: "a", depth: 4, from: "a3", kind: "file", dv: 10 },
      { key: "a5", branch: "a", depth: 5, from: "a4", kind: "password", dv: 6 },
      { key: "a6", branch: "a", depth: 6, from: "a5", kind: "ice", ice: ["wisp"] },
      { key: "a7", branch: "a", depth: 7, from: "a6", kind: "empty" },
      { key: "a8", branch: "a", depth: 8, from: "a7", kind: "file", dv: 12 }
    ]
  });
  const c = C.archCost(a);
  // size 7-12: 5,000; Passwords 2x500; Hellhound 500, Killer 500, Wisp 50; node DV8 1,000; files 5,000 + 10,000; Efreet 5,000
  assert.equal(c.total, 5000 + 1000 + 500 + 500 + 50 + 1000 + 5000 + 10000 + 5000);
  assert.equal(c.unpriced, 0);
  assert.deepEqual(c.lines.find((l) => l.part === "password"), { part: "password", key: 6, count: 2, each: 500, eb: 1000 });
  assert.deepEqual(c.lines.find((l) => l.part === "size"), { part: "size", key: 8, count: 1, each: 5000, eb: 5000 });
  const f = C.fortressCost([{ ...a, uuid: "A" }, { ...N.normalizeArch(tall("B", 3)), uuid: "B" }]);
  assert.deepEqual(f.members.map((m) => [m.alone, m.eb]), [[c.total, c.total * 10], [1000, 10000]]);
  assert.equal(f.total, (c.total + 1000) * 10);
});

test("what the tables don't list is priced the way they price the rest; only a part nobody knows is left out", () => {
  const a = N.normalizeArch({
    ...tall("Odd", 2), floors: [
      { key: "a1", branch: "a", depth: 1, from: null, kind: "cache" },
      { key: "a2", branch: "a", depth: 2, from: "a1", kind: "password", dv: 7 }
    ]
  });
  const c = C.archCost(a);
  // under 3 floors: the smallest size (1,000); a Data Cache with no DV: a File at the architecture's (Basic, DV6: 500); DV7: as DV8 (1,000)
  assert.equal(c.total, 2500);
  assert.equal(c.unpriced, 0);
  assert.deepEqual([C.dvCost(4), C.dvCost(6), C.dvCost(9), C.dvCost(12), C.dvCost(15)], [500, 500, 5000, 10000, 10000]);
  // sizes stack past 18 floors: 19 = 18 + 1, 30 = 18 + 12, 36 = 18 + 18
  assert.deepEqual([1, 3, 6, 7, 18, 19, 30, 36].map(C.sizeCost), [1000, 1000, 1000, 5000, 10000, 11000, 15000, 20000]);
  assert.equal(C.archCost(N.normalizeArch(tall("Huge", 19))).lines[0].eb, 11000);
  const base = N.normalizeArch(tall("ICE", 3));
  const odd = C.archCost({ ...base, floors: base.floors.map((f) => (f.key === "a3" ? { ...f, kind: "ice", ice: ["nosuchice"] } : f)) });
  assert.equal(odd.unpriced, 1);
  assert.equal(odd.total, 1000);
  const f = C.fortressCost([{ ...a, uuid: "A" }, { ...N.normalizeArch(tall("B", 6)), uuid: "B" }]);
  assert.equal(f.total, 35000);
  assert.equal(f.unpriced, 0);
});

test("the prices are the Item Compendium's", () => {
  assert.deepEqual(C.SIZE_COST.map((r) => [r.min, r.max, r.eb]), [[3, 6, 1000], [7, 12, 5000], [13, 18, 10000]]);
  assert.deepEqual(C.DV_COST, { 6: 500, 8: 1000, 10: 5000, 12: 10000 });
  assert.deepEqual(C.DEMON_COST, { imp: 1000, efreet: 5000, balron: 10000 });
  assert.deepEqual(Object.keys(C.ICE_COST).sort(), N.ICE_IDS.slice().sort(), "every Black ICE priced");
  assert.equal(C.FORTRESS_TIMES, 10);
});

/* ------------------------------------------ */
/*  The generator                             */
/* ------------------------------------------ */

function checkArch(a) {
  const keys = new Set(a.floors.map((f) => f.key));
  for (const f of a.floors) if (f.from) assert.ok(keys.has(f.from), `${f.key} hangs from a floor that's there`);
  const trunk = a.floors.filter((f) => f.branch === "a");
  assert.ok(trunk.length >= 3, "3 floors at least");
  assert.equal(a.virus, trunk.at(-1).key);
  for (const f of a.floors.filter((x) => x.branch !== "a")) assert.ok(f.depth < trunk.length, "the trunk stays the longest");
  if (a.demon) assert.ok(keys.has(a.demon.at));
}

test("Build a fortress stays within 6 architectures and 60 floors across many seeds, in either shape", () => {
  for (let seed = 1; seed <= 400; seed++) {
    const count = 2 + (seed % 5);
    const shape = seed % 2 ? "rejoin" : "chain";
    const plan = N.buildFortress({ count, shape, difficulty: N.DIFFICULTY_KEYS[seed % 4], demon: "imp" }, seeded(seed));
    assert.equal(plan.length, count);
    plan.forEach((p) => checkArch(p.arch));
    const list = plan.map((p, i) => ({ ...N.normalizeArch(p.arch), uuid: `u${i}`, below: p.below.map((c) => `u${c}`) }));
    const t = N.fortressTree(list[0], getter(list));
    assert.equal(t.error, null, `seed ${seed}`);
    assert.equal(t.archs, count);
    assert.ok(t.floors <= 60, `seed ${seed}: ${t.floors} floors`);
    if (shape === "rejoin" && count >= 4) {
      assert.deepEqual(t.rows[1].map((n) => n.uuid), ["u1", "u2"]);
      assert.deepEqual(t.nodes.find((n) => n.uuid === "u3").parents, ["u1", "u2"]);
    } else assert.equal(t.rows.length, count, "a chain: one a row");
  }
});

test("a fortress too deep is cut down evenly: the tallest architectures to one height, as tall as still fits", () => {
  const trunk = (plan) => plan.map((p) => p.arch.floors.filter((f) => f.branch === "a").length);
  // every die high: 18 floors each, six of them would be 108
  assert.deepEqual(trunk(N.buildFortress({ count: 6, shape: "chain", difficulty: "advanced" }, (s) => s)), [10, 10, 10, 10, 10, 10]);
  // a rejoining branch counts its longer side once: 5 rows of 12
  assert.deepEqual(trunk(N.buildFortress({ count: 6, shape: "rejoin" }, (s) => s)), [12, 12, 12, 12, 12, 12]);
  // short enough already: nothing cut
  assert.deepEqual(trunk(N.buildFortress({ count: 3 }, (s) => s)), [18, 18, 18]);
});

test("trimming keeps the branches shorter than the trunk and moves a Demon whose floor went", () => {
  const a = N.generate({ difficulty: "standard", demon: "imp" }, (s) => (s === 10 ? 7 : s));
  const t = N.trimArch({ ...a, demon: { type: "imp", at: a.virus } }, 5);
  checkArch(t);
  assert.equal(t.virus, "a5");
  assert.notEqual(t.demon.at, a.virus);
  assert.equal(N.trimArch(a, 40), a, "already short enough: as it was");
});

test("the GM builds a fortress: items named by layer, linked, the lower ones private, the shape refused when it can't be made", async () => {
  asUser(true);
  const top = await DiveOps.buildFortress({ count: 4, shape: "rejoin", difficulty: "uncommon", demon: "efreet", name: "Arasaka Vault" }, seeded(7));
  const t = DiveOps.arch(top);
  assert.equal(t.name, "Arasaka Vault: Layer 1");
  assert.equal(t.private, false);
  const [a, b] = t.below.map((u) => DiveOps.arch(fromUuidSync(u)));
  assert.deepEqual([a.name, b.name], ["Arasaka Vault: Layer 2A", "Arasaka Vault: Layer 2B"]);
  assert.ok(a.private && b.private);
  assert.equal(a.difficulty, "uncommon");
  assert.equal(a.demon.type, "efreet");
  assert.deepEqual(a.below, b.below, "the branch joins again");
  assert.equal(DiveOps.arch(fromUuidSync(a.below[0])).name, "Arasaka Vault: Layer 3");
  const chain = await DiveOps.buildFortress({ count: 2 }, seeded(3));
  assert.match(DiveOps.arch(chain).name, /^Standard Data Fortress: Layer 1$/);
  await assert.rejects(DiveOps.buildFortress({ count: 3, shape: "rejoin" }), /four architectures at least/);
  await assert.rejects(DiveOps.buildFortress({ count: 7 }), /two to six/);
  await assert.rejects(DiveOps.buildFortress({ count: 1 }), /two to six/);
});

/* ------------------------------------------ */
/*  The view                                  */
/* ------------------------------------------ */

test("the fortress view: the tree, the totals against the limits, the root, the cost; a node opens its architecture", async () => {
  asUser(true);
  const top = await DiveOps.buildFortress({ count: 5, shape: "rejoin", difficulty: "basic", name: "Petrochem Stack" }, seeded(11));
  const actor = makeActor({ name: "GM view", type: "character", system: {} });
  const app = { uiState: { dive: { mode: "architect", arch: top.uuid, view: "fortress" } }, actor, render() {} };
  let ctx = await Dive.prepare(app, actor);
  assert.equal(ctx.dive.fortView, true);
  const [f] = ctx.dive.fortresses;
  assert.equal(f.archs, 5);
  assert.equal(f.maxArchs, 6);
  assert.equal(f.maxFloors, 60);
  assert.ok(f.floors <= 60);
  assert.deepEqual(f.rows.map((r) => r.cols), [1, 2, 1, 1]);
  assert.equal(f.rootNames, "Petrochem Stack: Layer 4");
  const joined = f.rows[2].nodes[0];
  assert.equal(joined.parents.length, 2, "an unlink for each one it's under");
  assert.equal(joined.from.split(" ").length, 2, "a link drawn from each");
  assert.ok(f.rows[0].nodes[0].isTop && f.rows[0].nodes[0].current);
  let html = render("dive.hbs", ctx);
  assert.ok(html.includes("nah-dive-fort-map") && html.includes("is-root"));
  assert.ok(html.includes("5 <small>/ 6</small>"), "architectures of 6");
  assert.ok(html.includes(`${f.floors} <small>/ 60</small>`), "floors of 60");
  assert.ok(html.includes('data-action="diveFortDissolve"') && html.includes('data-action="diveFortLink"') && html.includes('data-action="diveFortUnlink"'));
  assert.ok(html.includes("× 10 =") || html.includes("&times; 10 ="));
  assert.ok(html.includes(f.total));
  assert.ok(html.includes('data-action="diveFortBuild"') && html.includes('name="fortShape"'));
  // a node opens that architecture's floors
  const second = f.rows[1].nodes[0].uuid;
  Dive.actions.diveFortOpen.call(app, null, { closest: () => ({ dataset: { arch: second } }) });
  assert.deepEqual([app.uiState.dive.arch, app.uiState.dive.view], [second, "floors"]);
  ctx = await Dive.prepare(app, actor);
  assert.equal(ctx.dive.fortView, false);
  html = render("dive.hbs", ctx);
  assert.ok(html.includes("nah-dive-cost") && html.includes(ctx.dive.cost.total), "the cost readout");
  assert.ok(html.includes('data-floor-row="a1"'), "its floors to edit");
  // taking it apart asks first, and deletes nothing
  app.act = async (fn) => fn();
  const count = game.items.size;
  dialogs.next = true;
  await Dive.actions.diveFortDissolve.call(app, null, { dataset: { top: top.uuid } });
  assert.equal(game.items.size, count);
  assert.deepEqual(DiveOps.arch(top).below, []);
  // on its own: a fortress still to start
  app.uiState.dive.arch = top.uuid;
  app.uiState.dive.view = "fortress";
  ctx = await Dive.prepare(app, actor);
  assert.equal(ctx.dive.fortresses[0].lone, true);
  html = render("dive.hbs", ctx);
  assert.ok(html.includes("in no fortress yet") && !html.includes('data-action="diveFortDissolve"'));
  assert.deepEqual([...missingKeys].filter((k) => k.startsWith("NEONHOME.Dive")), []);
});
