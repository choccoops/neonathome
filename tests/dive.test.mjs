/** The Deep Dive (Unification Era, Chapter 10, Part 2): the architecture generator, and a runner under against mock documents. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeActor, asUser, dice, chat, loadTemplates, render, missingKeys } from "./helpers/foundry.mjs";

const M = "cpr-neon-at-home";
const { Settings } = await import("../scripts/settings.js");
const { RulesConfig } = await import("../scripts/apps/rules-config.js");
Settings.register(RulesConfig);
await import("../scripts/main.js");
const arch = await import("../scripts/data/netarch.js");
const DiveOpsModule = await import("../scripts/home/dive-ops.js");
const { DiveOps } = DiveOpsModule;
const { Dive } = await import("../scripts/apps/dive.js");
const { DiveApp } = await import("../scripts/apps/dive-app.js");
loadTemplates();

/* ------------------------------------------ */
/*  The generator                             */
/* ------------------------------------------ */

/** A die that runs through a list (then repeats it). */
const cycle = (list) => {
  let i = 0;
  return (sides) => Math.min(sides, Math.max(1, list[i++ % list.length]));
};

function checkShape(a) {
  const keys = new Set(a.floors.map((f) => f.key));
  assert.equal(keys.size, a.floors.length, "every floor has its own key");
  for (const f of a.floors) {
    if (f.depth === 1) assert.equal(f.from, null);
    else assert.ok(keys.has(f.from), `${f.key} hangs from a floor that exists`);
    if (f.branch !== "a") assert.ok(f.depth >= 4, "no branch before floor 3");
    if (f.kind === "ice") assert.ok(f.ice.length >= 1 && f.ice.every((i) => arch.BLACK_ICE[i]));
  }
  const trunk = a.floors.filter((f) => f.branch === "a");
  assert.ok(trunk.length >= 3 && trunk.length <= 18, "3d6 floors on the trunk");
  assert.equal(a.virus, trunk.at(-1).key, "a Virus goes in at the bottom");
  for (const b of new Set(a.floors.map((f) => f.branch))) {
    assert.ok(arch.deepest({ floors: a.floors.filter((f) => f.branch === b) }) < trunk.length || b === "a", "branches stay shorter than the trunk");
  }
}

test("the generator: 3d6 floors, the Lobby, the difficulty's Body table, and branches", () => {
  // 3d6 = 4+4+4 floors; a branch on the first d10 (8), none on the next (1)
  const a = arch.generate({ difficulty: "uncommon", demon: "efreet" }, cycle([4, 4, 4, 8, 3, 2, 1]));
  checkShape(a);
  assert.equal(a.difficulty, "uncommon");
  assert.ok(a.floors.some((f) => f.branch === "b"), "the d10 of 7+ made a branch");
  // floors 1 and 2 come off the Lobby's d6
  const lobbyKinds = arch.LOBBY.map((r) => r.kind);
  for (const f of a.floors.filter((x) => x.depth <= 2)) assert.ok(lobbyKinds.includes(f.kind));
  assert.equal(a.demon.type, "efreet");
  assert.ok(a.floors.some((f) => f.key === a.demon.at));
  // and at random, always a sound shape
  for (let n = 0; n < 300; n++) checkShape(arch.generate({ difficulty: arch.DIFFICULTY_KEYS[n % 4] }));
});

test("NET Actions under: by Interface, +1 for immersion", () => {
  assert.deepEqual([1, 4, 7, 10].map((r) => arch.netActions(r, { immersed: false })), [2, 3, 4, 5]);
  assert.equal(arch.netActions(4), 4);
  assert.equal(arch.netActions(4, { slowed: 1 }), 3, "a Wisp's hit");
});

test("as a Cyberpunk RED NET Architecture item's floors, and back", () => {
  const a = arch.generate({ difficulty: "standard" });
  const rows = arch.cprFloors(a);
  assert.ok(rows.every((r) => Number(r.floor) >= 1 && Number(r.floor) <= 18 && /^[a-h]$/.test(r.branch)));
  assert.deepEqual(rows.map((r) => r.index), rows.map((_, i) => i), "every row carries its index: Cyberpunk RED's data model refuses a floor without one");
  const DVS = ["N/A", ...Array.from({ length: 17 }, (_, i) => String(i + 4))];
  assert.ok(rows.every((r) => DVS.includes(r.dv) && typeof r.description === "string"), "and only values its sheet offers");
  const back = arch.fromCprFloors(rows, { name: "x" });
  const kinds = (fl) => fl.filter((f) => f.kind !== "empty").map((f) => `${f.key}:${f.kind}`).sort();
  assert.deepEqual(kinds(back.floors), kinds(a.floors));
});

/* ------------------------------------------ */
/*  A run                                     */
/* ------------------------------------------ */

// a1 Password DV6 → a2 Hellhound → a3 File DV8 → a4 Control Node DV8 (the bottom); b4 hangs off a3
const LAYOUT = {
  name: "Sub-net 7",
  difficulty: "standard",
  demon: null,
  floors: [
    { key: "a1", branch: "a", depth: 1, from: null, kind: "password", dv: 6, ice: [] },
    { key: "a2", branch: "a", depth: 2, from: "a1", kind: "ice", dv: null, ice: ["hellhound"] },
    { key: "a3", branch: "a", depth: 3, from: "a2", kind: "file", dv: 8, ice: [], label: "Payroll" },
    { key: "a4", branch: "a", depth: 4, from: "a3", kind: "node", dv: 8, ice: [] },
    { key: "b4", branch: "b", depth: 4, from: "a3", kind: "file", dv: 6, ice: [] }
  ],
  virus: "a4"
};

function runner(name = "Lattice", extra = []) {
  return makeActor({ name, type: "character", system: { stats: { body: { value: 6 }, will: { value: 5 } }, derivedStats: { hp: { value: 40, max: 40 } }, wealth: { value: 500, transactions: [] } } }, [
    // an old world's one chair: it dives as a Chrome Surfer One Seater
    { _id: "chair", name: "Netrunning Chair", type: "gear", system: {} },
    { _id: "role", name: "Netrunner", type: "role", system: { rank: 4, abilities: [] } },
    { _id: "deck", name: "Zetatech Parraline 6000", type: "cyberdeck", system: { equipped: "equipped", installedItems: { list: ["sword"], slots: 9 } } },
    { _id: "sword", name: "Sword", type: "program", system: { class: "antiprogramattacker", atk: 3, def: 0, rez: { value: 0, max: 0 }, isRezzed: false, damage: { standard: "3d6", blackIce: "3d6" } } },
    ...extra
  ]);
}

async function newArch(layout = LAYOUT) {
  asUser(true);
  const item = await DiveOps.create({}, layout);
  return item;
}

test("jacking in: a NET Action, the rig's safe time in Dive Rounds, and the architecture kept with the dive", async () => {
  const item = await newArch();
  const a = runner();
  asUser(false);
  const dive = await DiveOps.jackIn(a, item.uuid, { rig: "iceBath" });
  assert.equal(dive.turn.used, 1);
  assert.equal(dive.turn.total, 4, "Interface 4: 3, +1 immersion");
  assert.deepEqual([dive.rig.kind, dive.rig.rounds, dive.round], ["iceBath", 6, 1], "an Ice Bath's hour is six Rounds");
  assert.equal(a.system.wealth.value, 450, "50eb of ice");
  assert.equal(dive.band, null, "on site");
  assert.equal(DiveOps.dive(a).layout.floors.length, 5, "the layout rides with the dive");
  // a player who can't read the GM's item still runs it
  game.items.delete(item.id);
  const arc = await DiveOps._arch(DiveOps.dive(a));
  assert.equal(arc.name, "Sub-net 7");
  game.items.set(item.id, item);
  await assert.rejects(DiveOps.jackIn(a, item.uuid), /already under/);
  await DiveOps.jackOut(a);
  assert.equal(DiveOps.dive(a), null);
  // no rig, no dive; the GM can throw them in anyway
  const bare = makeActor({ name: "Bare", type: "character", system: { derivedStats: { hp: { value: 40, max: 40 } } } }, [
    { _id: "role", name: "Netrunner", type: "role", system: { rank: 4, abilities: [] } },
    { _id: "deck", name: "Deck", type: "cyberdeck", system: { equipped: "equipped", installedItems: { list: [], slots: 7 } } }
  ]);
  await assert.rejects(DiveOps.jackIn(bare, item.uuid, { rig: "worldStrider" }), /No rig, no dive/);
  await assert.rejects(DiveOps.jackIn(bare, item.uuid, { rig: "iceBath" }), /50eb for the ice/);
});

test("down the elevator: a Password bars the way until Backdoored; Black ICE is met at its door", async () => {
  const item = await newArch();
  const a = runner("Spider");
  asUser(false);
  await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  await assert.rejects(DiveOps.move(a, "a2"), /one floor at a time/);
  await DiveOps.move(a, "a1");
  await assert.rejects(DiveOps.move(a, "a2"), /bars the way/);
  // Backdoor: Interface 4 + 5 = 9 beats DV6
  dice.next = [5];
  const res = await DiveOps.act(a, "breach");
  assert.equal(res.ok, true);
  assert.equal(DiveOps.dive(a).floors.a1.breached, true);
  assert.match(chat.at(-1).content, /nah-check is-ok[^>]*>Backdoor: rolled <b>9<\/b> against DV6\. <b[^>]*>Success/, "the roll and how it went, in the card");
  // the Hellhound's door: Speed 4 + 8 = 12 vs its 3: the runner's faster, it's in Initiative
  dice.next = [8, 3];
  await DiveOps.move(a, "a2");
  let d = DiveOps.dive(a);
  assert.equal(d.at, "a2");
  assert.equal(d.floors.a2.ice[0].active, true);
  assert.equal(a.system.derivedStats.hp.value, 40, "no Effect: the runner won");
  await assert.rejects(DiveOps.move(a, "a3"), /bars the way/);
  // Zap it: 4 + 9 = 13 vs 2, 1d6 = 5 off its REZ
  dice.next = [9, 2, 5];
  await DiveOps.act(a, "zap", { target: 0 });
  d = DiveOps.dive(a);
  assert.equal(d.floors.a2.ice[0].rez, 15);
  assert.match(chat.at(-1).content, /Zap: rolled <b>13<\/b> against Hellhound\S+ \d+\. <b[^>]*>Success/);
  assert.equal(d.turn.used, 3);
  // Slide down past it: 4 + 9 vs 1
  dice.next = [9, 1];
  await DiveOps.act(a, "slide", { dir: "down" });
  d = DiveOps.dive(a);
  assert.equal(d.at, "a3", "slid down to the next floor");
  assert.equal(d.floors.a2.passed, true);
  // out of NET Actions this Turn
  await assert.rejects(DiveOps.act(a, "eyedee"), /No NET Actions/);
  await DiveOps.newTurn(a);
  dice.next = [6];
  assert.equal((await DiveOps.act(a, "eyedee")).ok, true, "4 + 6 beats DV8");
  // two doors below a3: the trunk and the branch
  assert.deepEqual(arch.below(await DiveOps._arch(DiveOps.dive(a)), "a3").map((f) => f.key).sort(), ["a4", "b4"]);
  await DiveOps.move(a, "a4");
  await assert.rejects(DiveOps.act(a, "operate"), /Take Control/);
  dice.next = [7];
  await DiveOps.act(a, "control");
  d = DiveOps.dive(a);
  assert.equal(d.floors.a4.controlled, true);
  assert.equal(d.stealth, "seen", "taking a Node breaks stealth");
  await DiveOps.jackOut(a);
});

test("Black ICE that wins the Speed Check hits at once; an unsafe Jack Out runs through the ICE still up", async () => {
  const item = await newArch();
  const a = runner("Ash");
  asUser(true);
  await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  await DiveOps.move(a, "a1");
  // the GM can walk them past the Password; the Hellhound wins (2 vs 9) and hits: 2d6 = 7 brain
  dice.next = [2, 9, 7];
  await DiveOps.move(a, "a2");
  assert.equal(a.system.derivedStats.hp.value, 33);
  assert.equal(DiveOps.dive(a).floors.a2.ice[0].active, true);
  assert.ok(chat.some((m) => /On Fire/.test(m.content)), "a Hellhound sets the runner on fire");
  // ejected: the Hellhound gets one more hit on the way out (2d6 = 4)
  dice.next = [4];
  await DiveOps.jackOut(a, { unsafe: true });
  assert.equal(a.system.derivedStats.hp.value, 29);
  assert.equal(DiveOps.dive(a), null);
});

test("a Kirama Entry or Advanced Deck: an unsafe Jack Out counts as safe, so the ICE still up doesn't hit", async () => {
  const item = await newArch();
  const a = runner("Kira");
  a.items.get("deck").name = "Kirama Advanced Deck";
  asUser(true);
  await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  await DiveOps.move(a, "a1");
  dice.next = [2, 9, 7];
  await DiveOps.move(a, "a2");
  assert.equal(a.system.derivedStats.hp.value, 33);
  assert.equal(DiveOps.dive(a).floors.a2.ice[0].active, true);
  dice.next = [4];
  await DiveOps.jackOut(a, { unsafe: true });
  assert.equal(a.system.derivedStats.hp.value, 33, "no hit on the way out");
  assert.equal(DiveOps.dive(a), null);
  assert.ok(chat.some((m) => /Kirama Advanced Deck's safety cutouts make it a safe Jack Out/.test(m.content)));
});

test("hidden runners: a quiet Jack In past the Demon, and Black ICE that never notices", async () => {
  const item = await newArch({ ...LAYOUT, demon: { type: "imp", at: "a4" } });
  const a = runner("Ghost", [{ _id: "cradle", name: "Immersion Cradle", type: "gear", system: {} }]);
  asUser(false);
  // Cloak 4 + 9 = 13 vs the Imp's 3 + 1d10 (2)
  dice.next = [9, 2];
  let d = await DiveOps.jackIn(a, item.uuid, { rig: "cradle", quiet: true });
  assert.equal(d.stealth, "unseen");
  assert.equal(d.turn.used, 2, "a quiet Jack In takes one more NET Action");
  assert.equal(d.rig.rounds, null, "an Immersion Cradle: no safe-time limit");
  assert.equal(d.demon.rez, arch.DEMONS.imp.rez);
  await DiveOps.move(a, "a1");
  dice.next = [6];
  await DiveOps.act(a, "breach");
  // past the Hellhound unseen: Cloak 4 + 1 (cradle) + 8 vs its PER + 1d10 (3)
  dice.next = [8, 3];
  await DiveOps.move(a, "a2");
  d = DiveOps.dive(a);
  assert.equal(d.floors.a2.passed, true);
  assert.equal(d.floors.a2.ice[0].active, false, "it never noticed them");
  await DiveOps.move(a, "a3");
  assert.equal(DiveOps.dive(a).at, "a3", "nothing in the way of going on");
  // so an unsafe Jack Out doesn't hit
  await DiveOps.jackOut(a, { unsafe: true });
  assert.equal(a.system.derivedStats.hp.value, 40);
});

test("Programs: Rez once a Round, attack ICE, Attackers switch off after", async () => {
  const item = await newArch();
  const a = runner("Byte");
  asUser(false);
  await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  await DiveOps.rez(a, "sword", true);
  assert.equal(a.items.get("sword").system.isRezzed, true);
  await assert.rejects(DiveOps.rez(a, "sword", true), /once a Turn/);
  // to the Hellhound's floor (GM moves them past the Password), runner wins the Speed Check
  asUser(true);
  await DiveOps.move(a, "a1");
  dice.next = [9, 1];
  await DiveOps.move(a, "a2");
  asUser(false);
  // Sword: 4 + 3 + 8 = 15 vs DEF 2 + 1; 3d6 = 12
  dice.next = [8, 1, 12];
  await DiveOps.attack(a, "sword", 0);
  assert.equal(DiveOps.dive(a).floors.a2.ice[0].rez, 8);
  assert.equal(a.items.get("sword").system.isRezzed, false, "an Attacker switches itself off");
  await DiveOps.jackOut(a);
});

test("Burnout: past the rig's safe Rounds, 1d6 brain damage at the start of each Turn", async () => {
  const item = await newArch();
  const a = runner("Cinder");
  asUser(false);
  await DiveOps.jackIn(a, item.uuid, { rig: "iceBath" });
  chat.length = 0;
  for (let n = 2; n <= 6; n++) await DiveOps.newTurn(a);
  assert.equal(DiveOps.dive(a).round, 6);
  assert.equal(a.system.derivedStats.hp.value, 40, "inside the six Rounds");
  assert.ok(chat.some((m) => /last safe Round/.test(m.content)), "warned at the last one");
  assert.equal(DiveOps.clock(a, DiveOps.dive(a)).lastSafe, true);
  dice.next = [5];
  await DiveOps.newTurn(a);
  assert.equal(a.system.derivedStats.hp.value, 35, "Round 7");
  // world time isn't what counts any more
  game.time.worldTime = 999999;
  assert.equal(DiveOps.clock(a, DiveOps.dive(a)).burning, true);
  game.time.worldTime = 0;
  await DiveOps.jackOut(a);
});

test("Pathfinder maps down to the roll, stopping at an obstruction whose DV beats it", async () => {
  const item = await newArch();
  const a = runner("Map");
  asUser(false);
  await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  // 4 + 1 = 5: the Password's DV6 stops it at floor 1
  dice.next = [1];
  await DiveOps.act(a, "pathfinder");
  assert.deepEqual(DiveOps.dive(a).mapped, ["a1"]);
  // 4 + 6 = 10: past the Password, the ICE and the DV8 File, down to floor 4 (both doors)
  dice.next = [6];
  await DiveOps.act(a, "pathfinder");
  assert.deepEqual(DiveOps.dive(a).mapped.sort(), ["a1", "a2", "a3", "a4", "b4"]);
  await DiveOps.jackOut(a);
});

/* ------------------------------------------ */
/*  Dive Time                                 */
/* ------------------------------------------ */

const HUB = "cpr-neon-hub";
/** Neon Hub's downtime (a call the runner takes part in) and Headquarters, as its API gives them. */
function hub(actor, total, hq = {}) {
  const call = { id: "c", label: "Downtime", total, participants: [actor.uuid], status: "open", entries: [] };
  const spent = (a) => call.entries.filter((e) => e.actor === a?.uuid).reduce((n, e) => n + e.minutes, 0);
  game.modules.set(HUB, { active: true, api: {
    ...(total === null ? {} : { downtime: {
      current: () => call,
      balance: (a) => (call.participants.includes(a?.uuid) ? { total: call.total, spent: spent(a), left: call.total - spent(a), taking: true } : { total: 0, spent: 0, left: 0, taking: false }),
      log: (a) => call.entries.filter((e) => e.actor === a?.uuid),
      spend: async (a, minutes, details) => call.entries.push({ id: `e${call.entries.length}`, actor: a.uuid, minutes, ...details }),
      refund: async () => null
    } }),
    hq
  } });
  return call;
}
const gearItem = (id, name, extra = {}) => ({ _id: id, name, type: "gear", system: {}, ...extra });
const hardware = (id, name) => ({ _id: id, name, type: "itemUpgrade", system: { type: "cyberdeck", isInstalled: true } });
/** A runner with these extra items; the ones named in `inDeck` go into the deck. */
function rigged(name, extra = [], inDeck = [], rank = 4) {
  const a = runner(name, extra);
  a.items.get("role").system.rank = rank;
  a.items.get("deck").system.installedItems.list.push(...inDeck);
  return a;
}

test("Dive Time: ten minutes of downtime a Round, plus the rig's setup; out of downtime, pulled out unsafely", async () => {
  const item = await newArch();
  const a = runner("Clock");
  asUser(true);
  // 41 minutes: the chair's minute and Round 1 (11), then three more Rounds
  const call = hub(a, 41);
  try {
    await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
    assert.deepEqual(call.entries.map((e) => e.minutes), [11], "1 minute to set up, and the first Round");
    assert.equal(call.entries[0].source, M);
    // meet the Hellhound, so there's something to be pulled out through (it wins: 2d6 = 4)
    await DiveOps.move(a, "a1");
    dice.next = [2, 9, 4];
    await DiveOps.move(a, "a2");
    assert.equal(a.system.derivedStats.hp.value, 36);
    chat.length = 0;
    await DiveOps.newTurn(a);
    await DiveOps.newTurn(a);
    assert.equal(DiveOps.clock(a, DiveOps.dive(a)).downtime, 1);
    await DiveOps.newTurn(a);
    assert.deepEqual(call.entries.map((e) => e.minutes), [11, 10, 10, 10]);
    assert.equal(DiveOps.clock(a, DiveOps.dive(a)).lastDowntime, true);
    assert.ok(chat.some((m) => /last Round their downtime pays for/.test(m.content)), "warned at the last Round");
    // the window says so
    const ctx = await Dive.prepare({ uiState: {}, actor: a }, a);
    assert.deepEqual([ctx.dive.round, ctx.dive.lastDowntime, ctx.dive.downtime], [4, true, "0 Rounds"]);
    assert.ok(render("dive.hbs", ctx).includes("save a NET Action for the door"));
    // nothing left to pay for Round 5: out, through the Hellhound (2d6 = 6)
    dice.next = [6];
    assert.equal(await DiveOps.newTurn(a), null);
    assert.equal(DiveOps.dive(a), null);
    assert.equal(a.system.derivedStats.hp.value, 30, "an unsafe Jack Out");
    assert.equal(call.entries.length, 4, "nothing more spent");
    // not enough for the setup and a Round: no dive
    await assert.rejects(DiveOps.jackIn(a, item.uuid, { rig: "chair" }), /needs 11m/);
  } finally {
    game.modules.delete(HUB);
    dice.next = [];
  }
});

test("running live: Rounds cost no downtime, only the rig's safe time; untimed downtime counts only the rig", async () => {
  const item = await newArch();
  const a = runner("Live");
  asUser(true);
  const call = hub(a, 600);
  try {
    await DiveOps.jackIn(a, item.uuid, { rig: "iceBath", live: true });
    await DiveOps.newTurn(a);
    assert.equal(call.entries.length, 0, "no downtime");
    assert.deepEqual([DiveOps.dive(a).round, DiveOps.clock(a, DiveOps.dive(a)).safe], [2, 4], "a Dive Round of safe time each");
    // back on Dive Time: the next Round is paid for
    await DiveOps.setLive(a, false);
    await DiveOps.newTurn(a);
    assert.deepEqual(call.entries.map((e) => e.minutes), [10]);
    asUser(false);
    await assert.rejects(DiveOps.setLive(a, true), /GM/);
    asUser(true);
    await DiveOps.jackOut(a);
  } finally {
    game.modules.delete(HUB);
  }
  // no Neon Hub: nothing to spend, and no pulling out
  await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  for (let n = 0; n < 5; n++) await DiveOps.newTurn(a);
  assert.deepEqual([DiveOps.dive(a).round, DiveOps.clock(a, DiveOps.dive(a)).timed, DiveOps.clock(a, DiveOps.dive(a)).safe], [6, false, 30], "a Chrome Surfer: 36 Rounds");
  await DiveOps.jackOut(a);
});

test("a safe Jack Out is a NET Action", async () => {
  const item = await newArch();
  const a = runner("Door");
  asUser(false);
  await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  for (let n = 0; n < 3; n++) await DiveOps.act(a, "cloak");
  await assert.rejects(DiveOps.jackOut(a), /takes a NET Action/);
  await DiveOps.newTurn(a);
  await DiveOps.jackOut(a);
  assert.equal(DiveOps.dive(a), null);
});

/* ------------------------------------------ */
/*  Rigs                                      */
/* ------------------------------------------ */

test("the rig catalogue: Range, safe time, slots and decks; old kinds and names still mean something", () => {
  assert.equal(arch.RIG_KEYS.length, 15);
  const row = (k) => [arch.RIGS[k].range, arch.RIGS[k].minutes, arch.RIGS[k].slots, arch.RIGS[k].decks];
  assert.deepEqual(row("iceBath"), [0, 60, 0, 1]);
  assert.deepEqual(row("chromeSurfer"), [2, 360, 1, 2]);
  assert.deepEqual(row("sysAdmin"), [0, 720, 3, 2]);
  assert.deepEqual(row("messiahBlack"), [4, 1440, 2, 3]);
  assert.deepEqual(row("cradle"), [5, null, 3, 3]);
  assert.equal(arch.rigOf("worldStrider").rounds, 72, "six Rounds an hour");
  assert.equal(arch.rigOf("iceBath").setup, 10);
  assert.equal(arch.rigOf("paladin").setup, 1);
  assert.equal(arch.rigKey("chair"), "chromeSurfer", "the old Netrunning Chair");
  assert.equal(arch.rigKey("Netrunning Chair"), "chromeSurfer");
  assert.equal(arch.rigKey("Safety Seat RED"), "safetySeat");
  assert.equal(arch.rigKey("cradle"), "cradle");
  assert.equal(arch.rigKey("Office Chair"), null);
  // a dive stored before Dive Rounds and range bands
  const old = (kind) => ({ arch: "Item.x", rig: { kind, until: 28800 }, turn: { used: 1, total: 4 } });
  const { normalizeDive } = DiveOpsModule;
  assert.deepEqual([normalizeDive(old("chair")).rig.kind, normalizeDive(old("chair")).rig.rounds, normalizeDive(old("chair")).round, normalizeDive(old("chair")).band], ["chromeSurfer", 36, 1, null]);
  assert.equal(normalizeDive(old("cradle")).rig.rounds, null);
  assert.equal(normalizeDive(old("iceBath")).rig.rounds, 6);
  assert.deepEqual(normalizeDive(old("chair")).above, []);
});

test("the rig comes from what the runner owns: Neon Hub's rig items, a tub of ice, the Headquarters' suite", async () => {
  const a = makeActor({ name: "Owner", type: "character", system: { derivedStats: { hp: { value: 40, max: 40 } }, wealth: { value: 100 } } }, [
    { _id: "role", name: "Netrunner", type: "role", system: { rank: 6, abilities: [] } },
    { _id: "deck", name: "Deck", type: "cyberdeck", system: { equipped: "equipped", installedItems: { list: [], slots: 7 } } },
    // as Neon Hub's pack carries them; a renamed one is still what its flag says
    gearItem("bh", "Bounty Hunter Lounger", { flags: { [HUB]: { diveRig: { range: 3, safeMinutes: 360, slots: 0, decks: 1, special: "bountyHunter" } } } }),
    gearItem("mine", "Old Faithful", { flags: { [HUB]: { diveRig: { range: 2, safeMinutes: 480, slots: 1, decks: 1, special: "safetySeat" } } } })
  ]);
  asUser(false);
  let list = DiveOps.rigs(a);
  assert.deepEqual(list.map((r) => [r.id, r.key, r.range, r.rounds]), [["item:bh", "bountyHunter", 3, 36], ["item:mine", "safetySeat", 2, 48], ["tub", "iceBath", 0, 6]]);
  assert.equal(list[1].name, "Old Faithful");
  asUser(true);
  assert.equal(DiveOps.rigs(a).filter((r) => r.source === "gm").length, 15, "the GM can sit them in any");
  asUser(false);
  // the suite, as Neon Hub's api.hq.deepDive gives it (tier 2, then tier 3)
  const bath = { range: 1, safeMinutes: 120, slots: 0, decks: 1, special: "iceBath", setupMinutes: 1, freeIce: true };
  const chairs = { bays: 2, rangeBonus: 1, safeMultiplier: 1.5, stacksWithLink: false };
  hub(a, null, { deepDive: (who) => (who === a ? { hq: { id: "h", name: "The Clinic" }, tier: 2, bath, chairs, cradle: null } : null) });
  try {
    list = DiveOps.rigs(a);
    const by = Object.fromEntries(list.map((r) => [r.id, r]));
    assert.deepEqual([by["hq:bath"].range, by["hq:bath"].rounds, by["hq:bath"].setup, by["hq:bath"].ice], [1, 12, 1, 0], "Range 1, two hours, a minute, no ice to buy");
    assert.deepEqual([by["hq:bh"].range, by["hq:bh"].rounds], [4, 54], "+1 Range and half again the safe time");
    assert.equal(by["hq:cradle"], undefined);
    const item = await newArch();
    const d = await DiveOps.jackIn(a, item.uuid, { rig: "hq:bath", band: 1 });
    assert.deepEqual([d.rig.kind, d.rig.rounds, d.pull, d.band], ["iceBath", 12, 0, 1], "all of Night City from the Cooling Bay");
    assert.equal(a.system.wealth.value, 100, "no ice bought");
    await DiveOps.jackOut(a);
    game.modules.get(HUB).api.hq.deepDive = () => ({ hq: { id: "h", name: "The Clinic" }, tier: 3, bath, chairs, cradle: { range: 5, safeMinutes: null, slots: 3, decks: 3, special: "cradle", interface: 1 } });
    assert.deepEqual([DiveOps.rigs(a).find((r) => r.id === "hq:cradle").range, DiveOps.rigs(a).find((r) => r.id === "hq:cradle").rounds], [5, null]);
  } finally {
    game.modules.delete(HUB);
  }
  // an older Neon Hub, with no api.hq: no suite, no crash
  game.modules.set(HUB, { active: true, api: {} });
  assert.equal(DiveOps.rigs(a).some((r) => r.source === "hq"), false);
  game.modules.delete(HUB);
});

/* ------------------------------------------ */
/*  The Wider NET                             */
/* ------------------------------------------ */

test("range bands: Interface −1 a band past the rig's Range; a Link adds one; Professional forgives one; too deep is 3d6", () => {
  const r = (o) => arch.reach(o);
  assert.deepEqual([r({ rank: 2, range: 0, band: null }).remote, r({ rank: 2, range: 0 }).drowned], [false, false], "on site: any Rank");
  assert.deepEqual([r({ rank: 6, range: 2, band: 2 }).pull, r({ rank: 6, range: 2, band: 4 }).pull], [0, 2], "Range 2: band 2 clean, band 4 at −2");
  assert.equal(r({ rank: 6, range: 2, band: 4, link: true }).pull, 1);
  assert.equal(r({ rank: 6, range: 2, band: 4, link: true, pro: true }).pull, 0);
  assert.equal(r({ rank: 2, range: 5, band: 0 }).drowned, true, "a remote dive below Interface 3");
  assert.equal(r({ rank: 3, range: 0, band: 3 }).drowned, true, "Interface 0 or less");
  assert.equal(r({ rank: 4, range: 0, band: 3 }).drowned, false);
  assert.equal(r({ rank: 6, range: 2, band: 3 }).noise, 3, "+1 a band on every hit");
  assert.deepEqual(arch.BANDS, [0, 1, 2, 3, 4, 5]);
});

test("a remote dive: fewer NET Actions and a smaller number; +1 a band on every hit; an Ice Bath reaches too, at a cost; too deep and they're out", async () => {
  const item = await newArch();
  asUser(false);
  // Interface 4 on the old chair (Range 2) at band 3: Interface 3, so 2 NET Actions + 1
  const a = runner("Far");
  const d = await DiveOps.jackIn(a, item.uuid, { rig: "chair", band: 3 });
  assert.deepEqual([d.band, d.pull, d.turn.total], [3, 1, 3]);
  // Backdoor: 4 − 1 + 3 = 6 doesn't beat DV6
  await DiveOps.move(a, "a1");
  dice.next = [3];
  assert.deepEqual(await DiveOps.act(a, "breach"), { ok: false, total: 6 });
  // the Hellhound wins and bites: 2d6 (7) + 3 for the band
  asUser(true);
  dice.next = [1, 9, 7];
  await DiveOps.move(a, "a2");
  assert.equal(a.system.derivedStats.hp.value, 30);
  assert.match(chat.at(-1).content, /\+3 for band 3/);
  dice.next = [1];
  await DiveOps.jackOut(a, { unsafe: true });
  asUser(false);
  // a Long Distance Link in the deck: band 3 is clean
  const linked = rigged("Linked", [hardware("ldl", "Long Distance Link")], ["ldl"]);
  assert.equal((await DiveOps.jackIn(linked, item.uuid, { rig: "chair", band: 3 })).pull, 0);
  await DiveOps.jackOut(linked);
  // the Professional grade forgives the first band past that
  const pro = rigged("Pro", [hardware("ldl", "Long Distance Link, Professional")], ["ldl"]);
  assert.equal((await DiveOps.jackIn(pro, item.uuid, { rig: "chair", band: 4 })).pull, 0);
  await DiveOps.jackOut(pro);
  // a tub of ice has Range 0: clean in its own district, and -1 Interface for every band past it
  const tub = rigged("Tub", [], [], 4);
  const t1 = await DiveOps.jackIn(tub, item.uuid, { rig: "iceBath", band: 1 });
  assert.deepEqual([t1.band, t1.pull], [1, 1], "Night City from a bathtub: Interface 3");
  await DiveOps.jackOut(tub);
  // ...and a Long Distance Link gives it Range 1
  const tubLink = rigged("TubLink", [hardware("ldl", "Long Distance Link")], ["ldl"], 4);
  assert.equal((await DiveOps.jackIn(tubLink, item.uuid, { rig: "iceBath", band: 1 })).pull, 0);
  await DiveOps.jackOut(tubLink);
  // below Interface 3: the current takes them (3d6 = 10, +0 at band 0), and they're not in
  const kid = rigged("Kid", [], [], 2);
  dice.next = [10];
  assert.equal(await DiveOps.jackIn(kid, item.uuid, { rig: "chair", band: 0 }), null);
  assert.equal(kid.system.derivedStats.hp.value, 30);
  assert.equal(DiveOps.dive(kid), null);
  assert.match(chat.at(-1).content, /below Interface 3/);
  // on site they can still run it
  assert.ok(await DiveOps.jackIn(kid, item.uuid, { rig: "chair" }));
  await DiveOps.jackOut(kid);
  // a Satellite Uplink: a Professional Link built in, and −3 at band 5
  const up = rigged("Sat", [{ _id: "up", name: "Satellite Uplink", type: "cyberware", system: { isInstalled: true } }, gearItem("ws", "World Strider Premium")], [], 6);
  up.system.installedItems = { list: ["up"] };
  const dd = await DiveOps.jackIn(up, item.uuid, { rig: "worldStrider", band: 5 });
  assert.equal(dd.pull, 0);
  const rolls = [];
  dice.next = [6];
  await DiveOps.brain(up, "1d6", rolls);
  assert.equal(up.system.derivedStats.hp.value, 32, "6 + 5 − 3");
  await DiveOps.jackOut(up);
  dice.next = [];
});

/* ------------------------------------------ */
/*  Track and Inscribe                        */
/* ------------------------------------------ */

test("Inscribe: a portal with a passkey on the bottom floor; a failure locks it out for 24 hours; Hyperfocus +2", async () => {
  const item = await newArch();
  const a = rigged("Scribe", [{ _id: "hyper", name: "Hyperfocus", type: "program", system: { class: "booster", isRezzed: true, rez: { value: 7, max: 7 } } }], ["hyper"]);
  asUser(true);
  game.time.worldTime = 5000;
  await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  for (const k of ["a1", "a2", "a3"]) {
    dice.next = [9, 1];
    await DiveOps.move(a, k);
  }
  asUser(false);
  await assert.rejects(DiveOps.inscribe(a), /access point, or on the bottom floor/);
  asUser(true);
  await DiveOps.move(a, "a4");
  asUser(false);
  await DiveOps.newTurn(a);
  // 4 + 2 (Hyperfocus) + 3 = 9 beats the architecture's DV8
  dice.next = [3];
  const res = await DiveOps.inscribe(a);
  assert.equal(res.ok, true);
  assert.equal(res.total, 9);
  assert.match(res.passkey, /^[A-Z0-9]{6}$/);
  assert.ok(Array.isArray(chat.at(-1).whisper), "the passkey isn't for the whole table");
  assert.ok(!DiveOps.dive(a).log.some((l) => l.text.includes(res.passkey)));
  assert.deepEqual(DiveOps.portals(item.uuid).map((x) => [x.floor, x.by]), [["a4", "Scribe"]]);
  // the GM's DV; a failure: no Inscribing here for a day
  dice.next = [1];
  assert.equal((await DiveOps.inscribe(a, { dv: 15 })).ok, false);
  await assert.rejects(DiveOps.inscribe(a), /24 hours/);
  game.time.worldTime += 86400;
  await DiveOps.newTurn(a);
  dice.next = [9];
  assert.equal((await DiveOps.inscribe(a)).ok, true);
  await DiveOps.jackOut(a);
  // anyone with the key steps straight onto that floor
  const b = runner("Guest");
  await assert.rejects(DiveOps.jackIn(b, item.uuid, { rig: "chair", passkey: "NOPE00" }), /No portal/);
  const d = await DiveOps.jackIn(b, item.uuid, { rig: "chair", passkey: res.passkey.toLowerCase() });
  assert.equal(d.at, "a4");
  assert.deepEqual(d.seen.sort(), ["a1", "a2", "a3", "a4"]);
  // someone else's portal here: an Interface Check says where it goes
  dice.next = [9];
  const read = await DiveOps.readPortal(b);
  assert.equal(read.ok, true);
  assert.equal(read.portals[0].passkey, null, "not its key: that takes a Wayfinder");
  await DiveOps.jackOut(b);
  asUser(true);
  await DiveOps.closePortal(res.passkey);
  assert.equal(DiveOps.portals(item.uuid).length, 1);
  game.time.worldTime = 0;
  dice.next = [];
});

test("Track: Pathfinder against their Cloak; a week on their deck; 24 hours after a miss; only someone online", async () => {
  const item = await newArch();
  const other = await newArch({ ...LAYOUT, name: "Elsewhere" });
  const hunter = runner("Hunter", [gearItem("tub", "Ice Bath")]);
  const prey = runner("Prey");
  const away = runner("Away");
  asUser(false);
  game.time.worldTime = 100;
  await DiveOps.jackIn(hunter, item.uuid, { rig: "iceBath" });
  await DiveOps.jackIn(away, other.uuid, { rig: "chair" });
  assert.deepEqual(DiveOps.trackable(hunter).map((a) => a.name), [], "from a tub: only someone in the same architecture");
  await assert.rejects(DiveOps.track(hunter, prey.id), /online/);
  await DiveOps.jackIn(prey, item.uuid, { rig: "chair" });
  // Pathfinder 4 + 6 = 10 vs their Interface + 1d10 = 11: lost
  dice.next = [6, 11];
  assert.equal((await DiveOps.track(hunter, prey.id)).ok, false);
  await assert.rejects(DiveOps.track(hunter, prey.id), /24 hours/);
  game.time.worldTime += 86400;
  // they've Cloaked at 9 (4 + 5): 4 + 6 beats it
  dice.next = [5];
  await DiveOps.act(prey, "cloak");
  dice.next = [6];
  const res = await DiveOps.track(hunter, prey.id);
  assert.equal(res.ok, true);
  assert.ok(Array.isArray(chat.at(-1).whisper), "they don't know");
  assert.deepEqual(DiveOps.tracks(hunter).map((t) => t.name), ["Prey"]);
  // even offline; a week; a new deck shakes it
  await DiveOps.newTurn(prey);
  await DiveOps.jackOut(prey);
  assert.equal(DiveOps.tracks(hunter).length, 1);
  game.time.worldTime += 7 * 86400;
  assert.equal(DiveOps.tracks(hunter).length, 0, "a week");
  game.time.worldTime -= 10;
  await prey.deleteEmbeddedDocuments("Item", ["deck"]);
  assert.equal(DiveOps.tracks(hunter).length, 0, "a new deck");
  await DiveOps.jackOut(hunter, { unsafe: true });
  // from a chair: anywhere on the NET. A Bounty Hunter Lounger: +1, and it keeps; a Digital Ghost is −2 to Track
  const bh = runner("Lounger", [gearItem("bh", "Bounty Hunter Lounger")]);
  await DiveOps.jackIn(bh, item.uuid, { rig: "bountyHunter" });
  assert.deepEqual(DiveOps.trackable(bh).map((a) => a.name), ["Away"]);
  // 4 + 1 + 5 = 10 vs their 9
  dice.next = [5, 9];
  assert.deepEqual(await DiveOps.track(bh, away.id), { ok: true, total: 10 });
  game.time.worldTime += 30 * 86400;
  assert.equal(DiveOps.tracks(bh).length, 1, "stored: it doesn't lapse");
  const ghost = runner("Wraith", [gearItem("dg", "Digital Ghost")]);
  await DiveOps.jackIn(ghost, other.uuid, { rig: "digitalGhost" });
  dice.next = [5, 1];
  assert.equal((await DiveOps.track(bh, ghost.id)).total, 8, "4 + 1 − 2 + 5");
  for (const a of [bh, away, ghost]) await DiveOps.jackOut(a, { unsafe: true });
  game.time.worldTime = 0;
  dice.next = [];
});

/* ------------------------------------------ */
/*  Data Fortresses                           */
/* ------------------------------------------ */

test("a Data Fortress's root is its deepest bottom floor: a shallower dead end isn't one", async () => {
  asUser(true);
  const rows = (name, n) => ({ name, difficulty: "basic", demon: null, virus: `a${n}`, floors: Array.from({ length: n }, (_, i) => ({ key: `a${i + 1}`, branch: "a", depth: i + 1, from: i ? `a${i}` : null, kind: "empty", dv: null, ice: [] })) });
  const shallow = await DiveOps.create({}, rows("Annex", 3));
  const deep = await DiveOps.create({}, rows("Vault", 5));
  const top = await DiveOps.create({}, rows("Lobby", 3));
  await DiveOps.save(top, { ...DiveOps.arch(top), below: [shallow.uuid, deep.uuid] });
  const none = { above: [], visited: [] };
  const of = (item) => ({ ...DiveOps.arch(item), uuid: item.uuid });
  assert.equal(DiveOps._isFortressRoot(none, of(deep)), true);
  assert.equal(DiveOps._isFortressRoot(none, of(shallow)), false, "a dead end, but not the deepest");
  assert.equal(DiveOps._isFortressRoot(none, of(top)), false);
  // as deep as each other: both
  const twin = await DiveOps.create({}, rows("Twin", 5));
  await DiveOps.save(top, { ...DiveOps.arch(top), below: [twin.uuid, deep.uuid] });
  assert.equal(DiveOps._isFortressRoot(none, of(twin)), true);
  assert.equal(DiveOps._isFortressRoot(none, of(deep)), true);
});

test("a Data Fortress: architectures chained under the bottom floor; a new Quiet Jack In at each; a Virus at the deepest reaches all", async () => {
  asUser(true);
  const small = (name, demon = null) => ({ name, difficulty: "basic", demon, virus: "a2", floors: [
    { key: "a1", branch: "a", depth: 1, from: null, kind: "ice", dv: null, ice: ["wisp"] },
    { key: "a2", branch: "a", depth: 2, from: "a1", kind: "file", dv: 6, ice: [] }
  ] });
  const vault = await DiveOps.create({}, small("Vault", { type: "imp", at: "a2" }));
  const lobby = await DiveOps.create({}, small("Lobby"));
  await DiveOps.save(lobby, { ...DiveOps.arch(lobby), below: [vault.uuid] });
  assert.deepEqual(DiveOps.arch(lobby).below, [vault.uuid]);
  assert.deepEqual(arch.fortress(DiveOps.arch(lobby), (u) => DiveOps.arch(fromUuidSync(u))), { archs: [lobby.uuid, vault.uuid], floors: 4, error: null });
  // no loops, no more than six, no more than 60 floors
  await assert.rejects(DiveOps.save(vault, { ...DiveOps.arch(vault), below: [lobby.uuid] }), /circle/);
  const tall = (n) => ({ name: `Tower ${n}`, difficulty: "basic", demon: null, virus: "a31", floors: Array.from({ length: 31 }, (_, i) => ({ key: `a${i + 1}`, branch: "a", depth: i + 1, from: i ? `a${i}` : null, kind: "empty", ice: [] })) });
  const t1 = await DiveOps.create({}, tall(1));
  const t2 = await DiveOps.create({}, tall(2));
  await assert.rejects(DiveOps.save(t1, { ...DiveOps.arch(t1), below: [t2.uuid] }), /60 floors/);

  const a = runner("Relay");
  await DiveOps.jackIn(a, lobby.uuid, { rig: "chair" });
  assert.deepEqual(await DiveOps.deeper(a), [], "not from the top");
  await assert.rejects(DiveOps.descend(a, vault.uuid), /bottom floor/);
  // the Lobby's Wisp gets the jump (1d6 = 2)
  dice.next = [1, 9, 2];
  await DiveOps.move(a, "a1");
  assert.equal(a.system.derivedStats.hp.value, 38);
  await DiveOps.move(a, "a2");
  assert.deepEqual((await DiveOps.deeper(a)).map((x) => x.name), ["Vault"]);
  // down quietly: one NET Action, Cloak 4 + 8 against the Vault's Imp (3 + 2)
  const used = DiveOps.dive(a).turn.used;
  dice.next = [8, 2];
  let d = await DiveOps.descend(a, vault.uuid, { quiet: true });
  assert.deepEqual([d.arch, d.name, d.at, d.stealth, d.turn.used, d.above.length], [vault.uuid, "Vault", null, "unseen", used + 1, 1]);
  assert.equal(d.demon.rez, arch.DEMONS.imp.rez, "its own sysadmin");
  assert.equal(d.above[0].floors.a1.ice[0].active, true, "what was left above is kept");
  // a Virus on the fortress's deepest floor
  dice.next = [9, 1];
  await DiveOps.move(a, "a1");
  await DiveOps.move(a, "a2");
  await DiveOps.newTurn(a);
  dice.next = [9];
  await DiveOps.act(a, "virus", { text: "Open every door" });
  assert.deepEqual(DiveOps.dive(a).virus.reach, ["Lobby", "Vault"]);
  assert.match(chat.at(-1).content, /every architecture in it: Lobby, Vault/);
  // back up to the Lobby's bottom floor, and down again loud
  await DiveOps.move(a, "a1");
  await DiveOps.move(a, null);
  d = await DiveOps.ascend(a);
  assert.deepEqual([d.name, d.at, d.above.length], ["Lobby", "a2", 0]);
  d = await DiveOps.descend(a, vault.uuid);
  assert.equal(d.stealth, "seen", "no Quiet Jack In, no hiding");
  // pulled out: the Lobby's Wisp, still up above, hits on the way (1d6 = 3)
  dice.next = [3];
  await DiveOps.jackOut(a, { unsafe: true });
  assert.equal(a.system.derivedStats.hp.value, 35);
  dice.next = [];
});

/* ------------------------------------------ */
/*  Chairs and gear                           */
/* ------------------------------------------ */

test("chair specials: Soul Eater's NET Action, Musashi Ronin's two rolls and 1d6 more, a Paladin's Armor", async () => {
  const item = await newArch();
  asUser(true);
  // Soul Eater: the first Black ICE Derezzed a Round
  const se = runner("Eater", [gearItem("se", "Soul Eater Seat")]);
  await DiveOps.jackIn(se, item.uuid, { rig: "soulEater" });
  await DiveOps.move(se, "a1");
  dice.next = [9, 1];
  await DiveOps.move(se, "a2");
  await DiveOps.rez(se, "sword", true);
  const before = DiveOps.dive(se).turn.total;
  // Sword 4 + 3 + 8 vs 2 + 1, 3d6 = 20: the Hellhound's 20 REZ is gone
  dice.next = [8, 1, 20];
  await DiveOps.attack(se, "sword", 0);
  assert.equal(DiveOps.dive(se).floors.a2.ice[0].derezzed, true);
  assert.equal(DiveOps.dive(se).turn.total, before + 1);
  assert.match(chat.at(-1).content, /\+1 NET Action/);
  await DiveOps.jackOut(se, { unsafe: true });

  // Musashi Ronin: 4 + 3 + 2 = 9, then 4 + 3 + 9 = 16 (kept) vs 2 + 5; 3d6 = 6, and 1d6 = 4 more
  const mr = runner("Ronin", [gearItem("mr", "Musashi Ronin")]);
  await DiveOps.jackIn(mr, item.uuid, { rig: "musashi" });
  await DiveOps.move(mr, "a1");
  dice.next = [9, 1];
  await DiveOps.move(mr, "a2");
  await DiveOps.rez(mr, "sword", true);
  dice.next = [2, 9, 5, 6, 4];
  assert.equal((await DiveOps.attack(mr, "sword", 0)).ok, true);
  assert.equal(DiveOps.dive(mr).floors.a2.ice[0].rez, 10);
  assert.match(chat.at(-1).content, /rolled twice \(9, 16\)/);
  // the second Sword that Round is an ordinary one
  await DiveOps.rez(mr, "sword", true).catch(() => null);
  await mr.items.get("sword").update({ "system.isRezzed": true });
  dice.next = [2, 9];
  assert.equal((await DiveOps.attack(mr, "sword", 0)).ok, false, "4 + 3 + 2 = 9 vs 11: one roll");
  await DiveOps.jackOut(mr, { unsafe: true });

  // Paladin: Armor Rezzed at the door for nothing, and it can't be Derezzed or destroyed
  const armor = { _id: "armor", name: "Armor", type: "program", system: { class: "defender", isRezzed: false, def: 0, rez: { value: 7, max: 7 } } };
  const pd = rigged("Paladin", [gearItem("pd", "Paladin Defensive Model"), armor], ["armor"]);
  const layout = { ...LAYOUT, floors: LAYOUT.floors.map((f) => (f.key === "a2" ? { ...f, ice: ["raven"] } : f)) };
  const nest = await newArch(layout);
  const d = await DiveOps.jackIn(pd, nest.uuid, { rig: "paladin" });
  assert.equal(pd.items.get("armor").system.isRezzed, true);
  assert.equal(d.turn.used, 1, "only the Jack In");
  await assert.rejects(DiveOps.rez(pd, "armor", false), /can't be Derezzed/);
  await DiveOps.move(pd, "a1");
  // a Raven wins: it Derezzes a Defender (not this one), then 1d6 brain (6, Armor takes 4)
  dice.next = [1, 9, 6];
  await DiveOps.move(pd, "a2");
  assert.equal(pd.items.get("armor").system.isRezzed, true);
  assert.equal(pd.system.derivedStats.hp.value, 38);
  dice.next = [1];
  await DiveOps.jackOut(pd, { unsafe: true });
  dice.next = [];
});

test("chair specials: a Digital Ghost's free Jack Out, a Safety Seat's Speedheal, the Admin's second Black ICE, a Wayfinder, a Messiah Black's decks", async () => {
  asUser(false);
  // Digital Ghost: the Demon's search finds them; they know, and the door costs nothing
  const item = await newArch({ ...LAYOUT, demon: { type: "imp", at: "a4" } });
  const g = runner("Wraith", [gearItem("dg", "Digital Ghost")]);
  dice.next = [9, 1];
  await DiveOps.jackIn(g, item.uuid, { rig: "digitalGhost", quiet: true });
  for (let n = 0; n < 2; n++) await DiveOps.act(g, "cloak");
  assert.equal(DiveOps.dive(g).turn.used, DiveOps.dive(g).turn.total);
  asUser(true);
  // the Imp's 12 against their Cloak 4 + 1
  dice.next = [12, 1];
  await DiveOps.demonActs(g, "search");
  assert.deepEqual([DiveOps.dive(g).stealth, DiveOps.dive(g).ghost], ["seen", true]);
  asUser(false);
  await DiveOps.jackOut(g);
  assert.equal(DiveOps.dive(g), null, "no NET Action left, and none needed");

  // Safety Seat RED: at half HP or less, with a Biomonitor, the Speedheal they carry: BODY 6 + WILL 5
  const plain = await newArch();
  asUser(false);
  const s = runner("Safe", [gearItem("ss", "Safety Seat RED"), { _id: "bio", name: "Biomonitor", type: "cyberware", system: { isInstalled: true } }, { _id: "sh", name: "Speedheal", type: "drug", system: { amount: 1 } }]);
  await DiveOps.jackIn(s, plain.uuid, { rig: "safetySeat" });
  dice.next = [22];
  const out = [];
  const text = await DiveOps.brain(s, "5d6", out);
  assert.equal(s.system.derivedStats.hp.value, 29, "40 − 22 = 18, + 11");
  assert.match(text, /Speedheal: 11 HP/);
  assert.equal(s.items.get("sh"), undefined, "the dose is used");
  dice.next = [20];
  await DiveOps.brain(s, "5d6", out);
  assert.equal(s.system.derivedStats.hp.value, 9, "once a dive");
  await DiveOps.jackOut(s);

  // System Admin's Secret: the first NET Action on Black ICE activates a second too
  const ice = (id, name) => ({ _id: id, name, type: "program", system: { class: "blackice", isRezzed: false, rez: { value: 15, max: 15 } } });
  const ad = rigged("Admin", [gearItem("sa", "System Admin's Secret"), ice("i1", "Hellhound"), ice("i2", "Wisp"), ice("i3", "Asp")], ["i1", "i2", "i3"]);
  await DiveOps.jackIn(ad, plain.uuid, { rig: "sysAdmin" });
  await DiveOps.rez(ad, "i1", true);
  await DiveOps.rez(ad, "i2", true);
  assert.equal(DiveOps.dive(ad).turn.used, 2, "the Jack In, and one for both");
  await DiveOps.rez(ad, "i3", true);
  assert.equal(DiveOps.dive(ad).turn.used, 3, "the third is its own");
  await DiveOps.jackOut(ad);

  // Wayfinder Familiar: portals known at the door, and their passkeys read
  const cutter = runner("Cutter");
  await cutter.setFlag(M, "portals", [{ arch: plain.uuid, floor: "a3", passkey: "KEY123", at: 0 }]);
  const w = runner("Way", [gearItem("wf", "Wayfinder Familiar")]);
  await DiveOps.jackIn(w, plain.uuid, { rig: "wayfinder" });
  assert.match(chat.at(-1).content, /finds open portals: floor 3/);
  dice.next = [9];
  assert.deepEqual((await DiveOps.readPortal(w)).portals, [{ floor: "a3", passkey: "KEY123" }]);
  await DiveOps.jackOut(w);
  await cutter.unsetFlag(M, "portals");

  // Messiah Black: switching decks is a NET Action (elsewhere it's a Meat Action: not while under)
  const second = { _id: "deck2", name: "Spare Deck", type: "cyberdeck", system: { equipped: "carried", installedItems: { list: [], slots: 7 } } };
  const m = runner("Messiah", [gearItem("mb", "Messiah Black"), second]);
  await DiveOps.jackIn(m, plain.uuid, { rig: "messiahBlack" });
  await DiveOps.switchDeck(m, "deck2");
  assert.deepEqual([m.items.get("deck2").system.equipped, m.items.get("deck").system.equipped, DiveOps.dive(m).turn.used], ["equipped", "carried", 2]);
  await DiveOps.jackOut(m);
  const c = runner("Surfer", [second]);
  await DiveOps.jackIn(c, plain.uuid, { rig: "chair" });
  await assert.rejects(DiveOps.switchDeck(c, "deck2"), /Meat Action/);
  await DiveOps.jackOut(c);
  dice.next = [];
});

test("dive gear by name: a Microtech Hydra's natural 1, a Biomon Support firing at each wound", async () => {
  const item = await newArch();
  asUser(false);
  const { CPR } = await import("../scripts/cpr.js");
  const real = CPR.netCheck;
  // Cyberpunk RED's roll of a natural 1: the second d10 (4) taken off
  CPR.netCheck = async () => ({ total: 1, html: "<card>", critFail: true, critSuccess: false, critRoll: 4 });
  try {
    const h = runner("Hydra");
    h.items.get("deck").name = "Microtech Hydra";
    await DiveOps.jackIn(h, item.uuid, { rig: "chair" });
    assert.deepEqual(await DiveOps.act(h, "cloak"), { ok: true, total: 5 }, "no implosion");
    assert.match(chat.at(-1).content, /doesn't implode/);
    const p = runner("Plain");
    await DiveOps.jackIn(p, item.uuid, { rig: "chair" });
    assert.equal((await DiveOps.act(p, "cloak")).total, 1);
    CPR.netCheck = real;
    await DiveOps.jackOut(h);
    await DiveOps.jackOut(p);
  } finally {
    CPR.netCheck = real;
  }
  const b = rigged("Biomon", [hardware("bm", "Biomon Support")], ["bm"]);
  await DiveOps.jackIn(b, item.uuid, { rig: "chair" });
  const out = [];
  dice.next = [21];
  assert.match(await DiveOps.brain(b, "6d6", out), /Biomon Support<\/b> fires \(Seriously Wounded\)/);
  dice.next = [1];
  assert.doesNotMatch(await DiveOps.brain(b, "1d6", out), /Biomon/, "once at each");
  dice.next = [30];
  assert.match(await DiveOps.brain(b, "6d6", out), /Mortally Wounded/);
  assert.equal(DiveOps.gear(b).biomon, true);
  await DiveOps.jackOut(b);
  dice.next = [];
});

/* ------------------------------------------ */
/*  The window                                */
/* ------------------------------------------ */

test("the Deep Dive renders: jacking in, the runner's map and HUD, and the GM's Architect", async () => {
  const item = await newArch();
  const a = runner("View");
  const app = { uiState: {}, actor: a };
  asUser(false);
  let ctx = await Dive.prepare(app, a);
  assert.equal(ctx.dive.out, true);
  let html = render("dive.hbs", ctx);
  assert.ok(html.includes('data-action="diveJackIn"'));
  assert.ok(html.includes('name="diveBand"') && html.includes("Band 5: anywhere on Earth") && html.includes('name="diveLive"') && html.includes('name="divePasskey"'));
  assert.deepEqual(ctx.dive.rigs.map((r) => r.key), ["item:chair", "tub"], "the rigs they have: the old chair, and a tub of ice");
  assert.match(ctx.dive.rigs[0].label, /Netrunning Chair · Range 2 · 36 Rounds safe · 1m to set up/);
  await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  await DiveOps.move(a, "a1");
  ctx = await Dive.prepare(app, a);
  assert.equal(ctx.dive.here.key, "a1");
  assert.equal(ctx.dive.can.breach, true);
  assert.equal(ctx.dive.left, 3);
  assert.deepEqual([ctx.dive.round, ctx.dive.safe, ctx.dive.downtime, ctx.dive.band], [1, "35 Rounds", "Not on the clock", "On site"]);
  // the runner sees where they've been and the door below, not the rest
  const shown = ctx.dive.map.rows.flatMap((r) => r.cells).filter(Boolean);
  assert.deepEqual(shown.map((c) => c.key), ["a1", "a2"]);
  assert.equal(shown[1].kind, "unknown");
  html = render("dive.hbs", ctx);
  assert.ok(html.includes('data-floor="a1"') && html.includes("nah-dive-here"));
  assert.ok(html.includes('data-act="breach"'));
  assert.ok(!html.includes("Payroll"), "nothing of the floors not found yet");
  // the GM's Architect: every floor, and who's under
  asUser(true);
  app.uiState.dive.mode = "architect";
  app.uiState.dive.arch = item.uuid;
  ctx = await Dive.prepare(app, a);
  assert.equal(ctx.dive.map.rows.flatMap((r) => r.cells).filter(Boolean).length, 5);
  assert.equal(ctx.dive.runners[0].name, "View");
  html = render("dive.hbs", ctx);
  assert.ok(html.includes("Payroll") && html.includes('data-floor-row="b4"'));
  assert.ok(html.includes('name="access"') && html.includes('name="archBelow"'), "access points, and the architectures chained below");
  assert.ok(html.includes('data-action="diveGenerate"'));
  await DiveOps.jackOut(a);
  assert.equal(DiveApp.APP_ID, "dive");
  assert.deepEqual(DiveApp.featureList().map((f) => f.id), ["dive"]);
  assert.deepEqual([...missingKeys].filter((k) => k.startsWith("NEONHOME.Dive")), []);
});

test("the GM rolls an architecture as a Cyberpunk RED NET Architecture item", async () => {
  asUser(true);
  const item = await DiveOps.create({ difficulty: "advanced", demon: "balron", name: "Arasaka Vault" });
  assert.equal(item.type, "netarch");
  assert.equal(item.name, "Arasaka Vault");
  const a = DiveOps.arch(item);
  assert.equal(a.demon.type, "balron");
  assert.ok(item.system.floors.length >= 1);
  assert.ok(DiveOps.architectures().some((i) => i.id === item.id));
  asUser(false);
  await assert.rejects(DiveOps.create({}), /GM/);
});

test("a File floor's data shard, and the security a Control Node runs", async () => {
  asUser(true);
  const shard = await Item.create({ name: "Payroll dump", type: "gear", flags: { "night-city-messenger": { isDataShard: true } } });
  const item = await newArch({
    name: "Lab subnet", difficulty: "basic", demon: null, virus: "a2",
    floors: [
      { key: "a1", branch: "a", depth: 1, from: null, kind: "file", dv: 6, ice: [], shard: shard.uuid },
      { key: "a2", branch: "a", depth: 2, from: "a1", kind: "node", dv: 6, ice: [] }
    ]
  });
  assert.equal(DiveOps.arch(item).floors[0].shard, shard.uuid, "the layout keeps it");
  // Neon Combat Manager's security, as its API gives it
  const asked = [];
  game.modules.set("cpr-neon-combat-manager", { active: true, api: { security: {
    feeds: () => [],
    devicesOn: (archUuid, key, actor) => (asked.push([archUuid, key]), key === "a2" ? [{ scene: "s1", sceneName: "Lab", tile: "t1", name: "CAM 01", kind: "camera", kindLabel: "Observation Camera", img: "cam.svg", working: true, on: true, held: !!actor && !!DiveOps.dive(actor)?.floors?.a2?.controlled, camera: true }] : [])
  } } });
  try {
    const a = runner("Files");
    const app = { uiState: {}, actor: a };
    // the GM's architect: the shard to pick, and what the node runs
    app.uiState.dive = { mode: "architect", arch: item.uuid };
    let ctx = await Dive.prepare(app, a);
    assert.deepEqual(ctx.dive.rows[0].shards.filter((s) => s.selected).map((s) => s.name), ["Payroll dump"]);
    let html = render("dive.hbs", ctx);
    assert.ok(html.includes('name="shard"') && html.includes("Payroll dump") && html.includes('data-action="diveNewShard"'));
    assert.ok(html.includes("CAM 01"), "the GM sees what's wired to the node");
    app.uiState.dive = { mode: "run" };

    asUser(false);
    await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
    await DiveOps.move(a, "a1");
    ctx = await Dive.prepare(app, a);
    assert.equal(ctx.dive.here.file, null, "not until it's Eye-Dee'd");
    assert.ok(!render("dive.hbs", ctx).includes("Payroll dump"));
    await assert.rejects(DiveOps.download(a), /Eye-Dee the file first/);
    dice.next = [9];
    assert.equal((await DiveOps.act(a, "eyedee")).ok, true);
    ctx = await Dive.prepare(app, a);
    assert.deepEqual([ctx.dive.here.file.name, ctx.dive.here.file.canTake], ["Payroll dump", true]);
    html = render("dive.hbs", ctx);
    assert.ok(html.includes("Payroll dump") && html.includes('data-action="diveDownload"'));
    const before = DiveOps.dive(a).turn.used;
    assert.deepEqual(await DiveOps.download(a), { ok: true, name: "Payroll dump" });
    const copy = a.items.find((i) => i.name === "Payroll dump");
    assert.ok(copy && copy.flags["night-city-messenger"].isDataShard, "a copy, data shard and all");
    assert.equal(DiveOps.dive(a).turn.used, before, "no NET Action");
    await assert.rejects(DiveOps.download(a), /already have this file/);
    ctx = await Dive.prepare(app, a);
    assert.equal(ctx.dive.here.file.taken, true);
    assert.ok(!render("dive.hbs", ctx).includes('data-action="diveDownload"'));

    // the Control Node: something's wired to it; taken, it says what, with a way to look
    await DiveOps.newTurn(a);
    await DiveOps.move(a, "a2");
    ctx = await Dive.prepare(app, a);
    assert.deepEqual([ctx.dive.here.devices.length, ctx.dive.here.deviceCount], [0, 1]);
    assert.ok(!render("dive.hbs", ctx).includes("CAM 01"));
    dice.next = [9];
    assert.equal((await DiveOps.act(a, "control")).ok, true);
    ctx = await Dive.prepare(app, a);
    assert.deepEqual(ctx.dive.here.devices.map((d) => [d.name, d.held]), [["CAM 01", true]]);
    html = render("dive.hbs", ctx);
    assert.ok(html.includes("CAM 01") && html.includes('data-action="diveFeed"') && html.includes('data-tile="t1"'));
    assert.ok(asked.some(([u, k]) => u === item.uuid && k === "a2"));
    await DiveOps.jackOut(a);
  } finally {
    game.modules.delete("cpr-neon-combat-manager");
    asUser(true);
  }
  assert.equal(missingKeys.size, 0, [...missingKeys].join(", "));
});

/* ------------------------------------------ */
/*  Data Caches, Bulletin Boards, addresses   */
/* ------------------------------------------ */

const { CacheOps } = await import("../scripts/home/cache-ops.js");
const { BoardOps, BOARD_HIT, BOARD_DAMAGE } = await import("../scripts/home/board-ops.js");
BoardOps.init();
CacheOps.init();
const NCM = "night-city-messenger";
/** A player's request reaches the GM's client: here the same one (the socket runs the GM's handler). */
async function withGM(fn) {
  game.users.activeGM.isSelf = true;
  try {
    return await fn();
  } finally {
    delete game.users.activeGM.isSelf;
  }
}
const CACHE = {
  name: "Dead drop", difficulty: "uncommon", demon: null, virus: "a2",
  floors: [
    { key: "a1", branch: "a", depth: 1, from: null, kind: "cache", dv: null, ice: [], label: "Runner's stash" },
    { key: "a2", branch: "a", depth: 2, from: "a1", kind: "cache", dv: 5, ice: [] }
  ]
};

test("old architectures and odd flags: no kind, no caches, no board, and never a crash", () => {
  const old = arch.normalizeArch({ name: "Old", difficulty: "basic", floors: [{ key: "a1", branch: "a", depth: 1, kind: "file", dv: 6 }] });
  assert.deepEqual([old.kind, old.private, old.board, old.opened], ["arch", false, null, {}]);
  for (const junk of [null, 7, "x", { floors: "no", board: 3, opened: [1], kind: 9 }]) assert.equal(arch.normalizeArch(junk).kind, "arch");
  const b = arch.normalizeArch({ kind: "board", board: { access: "nope", band: 99, passkey: " ab12 ", posts: [null, { text: "hi" }], regulars: "x", offers: [{ kind: "zzz", price: -4, taken: [null, { actor: "Actor.x" }] }] } });
  assert.deepEqual([b.kind, b.floors.length, b.board.access, b.board.band, b.board.passkey], ["board", 0, "public", 5, "AB12"]);
  assert.deepEqual([b.board.posts.length, b.board.posts[0].text, b.board.regulars.length, b.board.offers[0].kind, b.board.offers[0].price, b.board.offers[0].taken.length], [1, "hi", 0, "rumor", 0, 1]);
  // a Data Cache's DV: the architecture's difficulty, unless the GM set one
  const c = arch.normalizeArch(CACHE);
  assert.deepEqual(c.floors.map((f) => [f.kind, arch.cacheDv(c, f)]), [["cache", 10], ["cache", 5]]);
  assert.deepEqual(arch.DIFFICULTY_KEYS.map((k) => arch.cacheDv({ difficulty: k }, { dv: null })), [6, 8, 10, 12]);
  assert.ok(arch.FLOOR_KINDS.includes("cache"));
  // on Cyberpunk RED's own sheet a cache is a File, named
  const rows = arch.cprFloors(c);
  assert.deepEqual(rows.map((r) => [r.content, r.dv]), [["CPR.netArchitecture.floor.options.file", "10"], ["CPR.netArchitecture.floor.options.file", "5"]]);
  assert.match(rows[0].description, /^Data Cache · Runner's stash/);
  // an emptied cache whose floor is gone is forgotten
  assert.deepEqual(arch.normalizeArch({ ...CACHE, opened: { a1: { by: "X", what: "Y" }, zz: { by: "?" } } }).opened, { a1: { by: "X", at: 0, what: "Y" } });
  assert.deepEqual(arch.normalizeAddresses([null, { arch: "Item.a", passkey: "k9" }, { arch: "Item.a" }, {}]), [{ arch: "Item.a", name: "", passkey: "K9", from: "", at: 0 }]);
  // dives stored before any of this still load
  assert.equal(DiveOpsModule.normalizeDive({ arch: "Item.x", layout: { floors: [{ key: "a1", depth: 1, kind: "cache" }] } }).layout.floors[0].kind, "cache");
  assert.equal(arch.PAYDATA.length, 6);
  assert.deepEqual(arch.PAYDATA.map((p) => p.worth), [500, 100, 500, 100, 1000, null]);
});

test("a Data Cache: Eye-Dee against the architecture's DV, the Paydata roll in chat, a datashard, and the cache emptied for everyone", async () => {
  const item = await newArch(CACHE);
  const a = runner("Cracker");
  const app = { uiState: { dive: { mode: "run" } }, actor: a };
  asUser(false);
  // quiet at the door (no Demon: unseen), to see that a cache doesn't break it
  await DiveOps.jackIn(a, item.uuid, { rig: "chair", quiet: true });
  await DiveOps.move(a, "a1");
  let ctx = await Dive.prepare(app, a);
  assert.deepEqual([ctx.dive.here.kind, ctx.dive.here.dv, ctx.dive.here.cache.opened, ctx.dive.can.eyedee], ["cache", 10, false, true]);
  let html = render("dive.hbs", ctx);
  assert.ok(html.includes("k-cache") && html.includes("fa-box-archive") && html.includes("DV10") && !html.includes('data-action="diveCacheOpen"'));
  await assert.rejects(CacheOps.open(a), /Eye-Dee first/);
  // Interface 4 + 6 = 10 doesn't beat DV10: still sealed, and it can be tried again
  chat.length = 0;
  dice.next = [6];
  assert.equal((await DiveOps.act(a, "eyedee")).ok, false);
  assert.match(chat.at(-1).content, /Eye-?dee: rolled <b>10<\/b> against DV10/i);
  assert.ok(!DiveOps.dive(a).floors.a1.eyed && !a.items.find((i) => /Datashard/.test(i.name)));
  // 4 + 7 = 11 cracks it; the GM's client rolls Paydata (a 2: Manifest) and makes the shard
  chat.length = 0;
  dice.next = [7, 2];
  const res = await withGM(() => DiveOps.act(a, "eyedee"));
  assert.deepEqual([res.ok, res.shard], [true, "Datashard: Manifest"]);
  const rolled = chat.find((m) => m.rolls?.[0]?.formula === "1d6");
  assert.ok(rolled && /Paydata: Manifest/.test(rolled.flavor), "the d6 is in chat");
  const shard = a.items.find((i) => i.name === "Datashard: Manifest");
  assert.equal(shard.type, "gear");
  assert.equal(shard.system.price.market, 100);
  const text = shard.system.description.value;
  assert.ok(/Manifest/.test(text) && /about 100eb/.test(text) && /Dead drop, floor 1A \(Runner&#x27;s stash\)/.test(text) && /\d{4}-\d\d-\d\d/.test(text), text);
  assert.deepEqual([shard.flags[M].datashard.paydata, shard.flags[M].datashard.worth, shard.flags[M].datashard.floor], ["manifest", 100, "a1"]);
  assert.match(chat.at(-1).content, /empties <b>Runner&#x27;s stash<\/b> \(Paydata: 2\): <b>Manifest<\/b>, worth about 100eb/);
  // emptied: on the architecture and on the dive; still unseen
  assert.equal(DiveOps.arch(item).opened.a1.by, "Cracker");
  const d = DiveOps.dive(a);
  assert.deepEqual([d.floors.a1.taken, d.stealth, d.layout.opened.a1.what], [true, "unseen", "Datashard: Manifest"]);
  ctx = await Dive.prepare(app, a);
  assert.deepEqual([ctx.dive.here.cache.opened, ctx.dive.here.done, ctx.dive.can.eyedee, ctx.dive.here.icon], [true, true, false, "fa-solid fa-box-open"]);
  html = render("dive.hbs", ctx);
  assert.ok(html.includes("is-open") && html.includes("Emptied"));
  await assert.rejects(DiveOps.act(a, "eyedee"), /no sealed Data Cache/);
  await assert.rejects(CacheOps.open(a), /already been emptied/);
  // the GM's own DV on the second cache: 4 + 2 = 6 beats DV5; a 6 on the table has no price
  await DiveOps.newTurn(a);
  await DiveOps.move(a, "a2");
  dice.next = [2, 6];
  await withGM(() => DiveOps.act(a, "eyedee"));
  const red = a.items.find((i) => i.name === "Datashard: [REDACTED]");
  assert.ok(red && /Worth: unknown/.test(red.system.description.value) && red.system.price.market === 0);
  await DiveOps.jackOut(a);
  // the next runner finds both open, until the GM fills them again
  const b = runner("Latecomer");
  await DiveOps.jackIn(b, item.uuid, { rig: "chair" });
  await DiveOps.move(b, "a1");
  await assert.rejects(DiveOps.act(b, "eyedee"), /no sealed Data Cache/);
  await assert.rejects(DiveOps.resetCaches(item), /GM/);
  asUser(true);
  const actx = await Dive.prepare({ uiState: { dive: { mode: "architect", arch: item.uuid } }, actor: b }, b);
  assert.deepEqual(actx.dive.opened.map((o) => [o.floor, o.by]), [["1A", "Cracker"], ["2A", "Cracker"]]);
  assert.deepEqual([actx.dive.rows[0].isCache, actx.dive.rows[0].dvHint, actx.dive.rows[1].dv], [true, 10, 5]);
  html = render("dive.hbs", actx);
  assert.ok(html.includes('data-action="diveCacheReset"') && html.includes('data-action="diveNewCache"') && html.includes('placeholder="10"'));
  await DiveOps.resetCaches(item);
  assert.deepEqual(DiveOps.arch(item).opened, {});
  assert.deepEqual(DiveOps.dive(b).layout.opened, {}, "and for whoever's in it");
  asUser(false);
  dice.next = [9, 1];
  assert.equal((await withGM(() => DiveOps.act(b, "eyedee"))).shard, "Datashard: Exclusive blueprints");
  await DiveOps.jackOut(b);
  asUser(true);
  assert.equal(missingKeys.size, 0, [...missingKeys].join(", "));
});

test("a Data Cache with the GM's own datashard, a table of the GM's, and Night City Messenger's shards", async () => {
  asUser(true);
  const placed = await Item.create({ name: "Militech ledger", type: "gear", flags: { [NCM]: { isDataShard: true } } });
  const item = await newArch({ ...CACHE, floors: [{ ...CACHE.floors[0], shard: placed.uuid }, CACHE.floors[1]] });
  const a = runner("Shardy");
  await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  await DiveOps.move(a, "a1");
  // the GM sees what's in it; the runner gets that, and no table is rolled
  const actx = await Dive.prepare({ uiState: { dive: { mode: "architect", arch: item.uuid } }, actor: a }, a);
  assert.ok(render("dive.hbs", actx).includes("Militech ledger"));
  chat.length = 0;
  dice.next = [9];
  assert.equal((await DiveOps.act(a, "eyedee")).shard, "Militech ledger");
  assert.ok(a.items.find((i) => i.name === "Militech ledger").flags[NCM].isDataShard);
  assert.ok(!chat.some((m) => m.rolls?.[0]?.formula === "1d6"));
  assert.equal(DiveOps.arch(item).opened.a1.what, "Militech ledger");
  // a table of the GM's own, named in the setting: drawn from in chat, its wording read
  await DiveOps.newTurn(a);
  await DiveOps.move(a, "a2");
  const drawn = [];
  registryTable("RollTable.mine", {
    name: "My paydata", results: [],
    draw: async (o) => (drawn.push(o), { roll: { total: 3 }, results: [{ name: "", description: "<b>Gang payroll</b>. Who the Maelstrom pays, and when. Worth about 1,250eb.", flags: {} }] })
  });
  await game.settings.set(M, "paydataTable", "RollTable.mine");
  // and Night City Messenger running: the item is converted and the text written as its entry
  const calls = [];
  game.modules.set(NCM, { active: true, api: { v2: { shards: { addEntry: async (ref, e) => (calls.push(["addEntry", ref, e]), { ok: true, data: { messageId: "m1" } }) } } } });
  game.nightcity = { messenger: { convertToDataShard: async (it, config) => (calls.push(["convert", it.name, config]), await it.update({ [`flags.${NCM}.isDataShard`]: true }), { success: true, journalId: "j1" }) } };
  try {
    dice.next = [9];
    assert.equal((await DiveOps.act(a, "eyedee")).shard, "Datashard: Gang payroll");
    assert.equal(drawn[0].displayChat, true, "the table's own card shows the roll");
    const shard = a.items.find((i) => i.name === "Datashard: Gang payroll");
    assert.equal(shard.system.price.market, 1250);
    assert.ok(/Who the Maelstrom pays, and when\./.test(shard.system.description.value) && !/Worth about 1,250eb\.<\/p><p>Worth/.test(shard.system.description.value));
    assert.equal(shard.flags[NCM].isDataShard, true);
    assert.deepEqual(calls.map((c) => c[0]), ["convert", "addEntry"]);
    assert.equal(calls[0][2].metadata.location, "Dead drop, floor 2A (Data Cache)");
    assert.deepEqual([calls[1][1], calls[1][2].subject, calls[1][2].from], [shard.uuid, "Gang payroll", "Dead drop"]);
    assert.match(calls[1][2].body, /about 1,250eb/);
    // an older Messenger with no api v2: its own addShardMessage; one that refuses: the plain item stands
    game.modules.set(NCM, { active: true, api: {} });
    game.nightcity.messenger.addShardMessage = async (it, e) => (calls.push(["old", it.name, e.subject]), { success: true });
    await CacheOps.makeShard(a, { name: "Loose file", what: "x", worth: 20, source: "nowhere" });
    assert.deepEqual(calls.at(-1), ["old", "Datashard: Loose file", "Loose file"]);
    game.nightcity.messenger.convertToDataShard = async () => {
      throw new Error("no");
    };
    const plain = await CacheOps.makeShard(a, { name: "Stubborn", worth: null });
    assert.ok(plain && !plain.flags[NCM]?.isDataShard && /Stubborn/.test(plain.system.description.value));
  } finally {
    game.modules.delete(NCM);
    delete game.nightcity;
    await game.settings.set(M, "paydataTable", "");
    await DiveOps.jackOut(a);
  }
  // the module's own rows, reworded by the GM in a world copy: theirs where they wrote, the module's where they didn't
  assert.deepEqual(CacheOps._read({ name: "", description: "", flags: { [M]: { paydata: "greyOps" } } }), { key: "greyOps", name: "Grey ops", what: "The off-the-books side of someone's business: payoffs, leverage, hidden money, stolen know-how. Dangerous to be seen holding.", worth: 1000 });
  assert.deepEqual(CacheOps._read({ name: "Dirt", description: "<p>On a councilman. 2000eb to the right buyer.</p>", flags: { [M]: { paydata: "greyOps" } } }), { key: "greyOps", name: "Dirt", what: "On a councilman. 2000eb to the right buyer.", worth: 2000 });
  assert.equal(CacheOps._read({ text: "Nothing but static" }).worth, null);
});

/** A RollTable (or any document) fromUuid can find. */
function registryTable(uuid, doc) {
  const real = globalThis.fromUuid;
  globalThis.fromUuid = async (u) => (u === uuid ? doc : real(u));
}

test("the Paydata compendium: a real RollTable of six rows, written from the module's data", async () => {
  const { readFileSync, readdirSync } = await import("node:fs");
  const dir = new URL("../packs/_source/dive-tables/", import.meta.url);
  const files = readdirSync(dir);
  assert.equal(files.length, 1);
  const t = JSON.parse(readFileSync(new URL(files[0], dir), "utf8"));
  assert.deepEqual([t.formula, t.results.length, t.flags[M].paydata, t._key], ["1d6", 6, true, `!tables!${t._id}`]);
  assert.deepEqual(t.results.map((r) => r.range), [1, 2, 3, 4, 5, 6].map((n) => [n, n]));
  assert.deepEqual(t.results.map((r) => r.flags[M].paydata), arch.PAYDATA.map((p) => p.key));
  assert.deepEqual(t.results.map((r) => CacheOps._read(r).worth), [500, 100, 500, 100, 1000, null]);
  assert.deepEqual(t.results.map((r) => CacheOps._read(r).name), ["Exclusive blueprints", "Manifest", "Bank records", "Database", "Grey ops", "[REDACTED]"]);
  const mod = JSON.parse(readFileSync(new URL("../module.json", import.meta.url), "utf8"));
  assert.ok(mod.packs.some((p) => p.name === "dive-tables" && p.type === "RollTable"));
});

test("addresses: a private architecture from afar, the GM giving one, and looking for a board", async () => {
  asUser(true);
  const item = await newArch({ ...LAYOUT, name: "Black site", private: true });
  const a = runner("Seeker");
  asUser(false);
  // on site needs no address; from afar it does
  await assert.rejects(DiveOps.jackIn(a, item.uuid, { rig: "chair", band: 1 }), /keeps a private address/);
  await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  await DiveOps.jackOut(a);
  await DiveOps.addAddress(a, item.uuid, { from: "a friend" });
  assert.deepEqual(DiveOps.addresses(a).map((x) => [x.arch, x.name, x.from]), [[item.uuid, "Black site", "a friend"]]);
  const ctx = await Dive.prepare({ uiState: { dive: { mode: "run" } }, actor: a }, a);
  assert.ok(ctx.dive.archs.find((x) => x.uuid === item.uuid).tag.includes("address known"));
  assert.ok(render("dive.hbs", ctx).includes("Addresses you know"));
  await DiveOps.jackIn(a, item.uuid, { rig: "chair", band: 1 });
  await DiveOps.jackOut(a);
  await DiveOps.removeAddress(a, item.uuid);
  assert.deepEqual(DiveOps.addresses(a), []);
  // an address whose architecture this client can't see is still somewhere to go
  await a.setFlag(M, "addresses", [{ arch: "Item.gone", name: "Somewhere" }]);
  const ctx2 = await Dive.prepare({ uiState: { dive: { mode: "run" } }, actor: a }, a);
  assert.ok(ctx2.dive.archs.some((x) => x.uuid === "Item.gone" && x.name === "Somewhere"));
  await assert.rejects(DiveOps.find(a, item.uuid), /Only a Bulletin Board/);
  asUser(true);
});

test("a Bulletin Board: its own screen, the message board, who's here, what's on offer, and a fight", async () => {
  asUser(true);
  const vault = await newArch({ ...LAYOUT, name: "Biotechnica cold store", private: true });
  const file = await Item.create({ name: "Fixer's list", type: "gear" });
  const item = await DiveOps.create({ name: "The Afterlife BBS" }, BoardOps.blank("The Afterlife BBS"));
  assert.deepEqual([DiveOps.arch(item).kind, item.system.floors.length], ["board", 0]);
  await DiveOps.save(item, { ...DiveOps.arch(item), board: {
    theme: "A bar that never closes", access: "obscure", band: 1, passkey: "mox1",
    regulars: [{ id: "r1", name: "Rache's ghost", line: "Sells nothing, knows everything", iface: 6 }],
    offers: [
      { id: "o1", kind: "address", label: "Cold store", arch: vault.uuid },
      { id: "o2", kind: "rumor", label: "Word on Arasaka", text: "They're hiring runners again", price: 50 },
      { id: "o3", kind: "file", label: "Client list", shard: file.uuid, price: 5000 },
      { id: "o4", kind: "passkey", label: "Back door", arch: vault.uuid, passkey: "zz99zz" }
    ]
  } });
  // the Architect: the board, to edit and to moderate
  const gmApp = { uiState: { dive: { mode: "architect", arch: item.uuid } } };
  const a = runner("Nix");
  a.system.information = { alias: "N1X" };
  const b = runner("Vale");
  let ctx = await Dive.prepare(gmApp, a);
  assert.deepEqual([ctx.dive.isBoard, ctx.dive.map, ctx.dive.boardEdit.accesses.find((x) => x.selected).label, ctx.dive.boardEdit.offers.length], [true, null, "Obscure (DV9)", 5]);
  let html = render("dive.hbs", ctx);
  for (const s of ["The Afterlife BBS", "A bar that never closes", 'data-action="diveBoardSave"', 'data-regular-row="r1"', 'data-offer-row="o3"', 'data-action="diveNewBoard"', 'name="boardPostBy"']) assert.ok(html.includes(s), s);
  await BoardOps.gmPost(item, "House rules: none.");
  // a runner: no address, no way in from afar; Pathfinder finds it (4 + 6 beats DV9); then the door wants its key
  asUser(false);
  await assert.rejects(DiveOps.jackIn(a, item.uuid, { rig: "chair" }), /wants its passkey/);
  await assert.rejects(DiveOps.jackIn(a, item.uuid, { rig: "chair", passkey: "MOX1" }), /keeps a private address/);
  dice.next = [5];
  assert.equal((await DiveOps.find(a, item.uuid)).ok, false);
  dice.next = [6];
  chat.length = 0;
  assert.equal((await DiveOps.find(a, item.uuid)).ok, true);
  assert.match(chat.at(-1).content, /Pathfinder: rolled <b>10<\/b> against DV9/);
  const dive = await DiveOps.jackIn(a, item.uuid, { rig: "chair", passkey: "mox1" });
  // still a dive: the board's band, the rig's safe time, a NET Action to get in
  assert.deepEqual([dive.band, dive.rig.rounds, dive.turn.used, dive.at], [1, 36, 1, null]);
  asUser(true);
  await DiveOps.addAddress(b, item.uuid, { passkey: "MOX1" });
  asUser(false);
  await DiveOps.jackIn(b, item.uuid, { rig: "chair" });
  // the screen
  const app = { uiState: { dive: { mode: "run" } }, actor: a };
  ctx = await Dive.prepare(app, a);
  assert.equal(ctx.dive.onBoard, true);
  assert.deepEqual(ctx.dive.board.here.map((x) => x.name).sort(), ["N1X", "Vale"]);
  assert.deepEqual(ctx.dive.board.regulars.map((x) => x.name), ["Rache's ghost"]);
  assert.deepEqual(ctx.dive.board.offers.map((o) => [o.kind, o.price, o.canTake, o.text]), [["address", "free", true, ""], ["rumor", "50eb", true, ""], ["file", "5000eb", true, ""], ["passkey", "free", true, ""]]);
  assert.deepEqual(ctx.dive.boardTargets.map((t) => t.label), ["Vale", "Rache's ghost"]);
  html = render("dive.hbs", ctx);
  for (const s of ["nah-board", "House rules: none.", "Sysop", 'data-action="diveBoardPost"', 'data-action="diveBoardTake"', 'data-action="diveBoardZap"', 'name="boardTarget"', "Sells nothing, knows everything", 'data-action="diveOut"']) assert.ok(html.includes(s), s);
  assert.ok(!html.includes("nah-dive-map") && !html.includes('data-action="diveBoardMod"') && !html.includes("They&#x27;re hiring"), "no floors, no moderation, no rumor untaken");
  // posting: the handle signs it, it's kept on the board, and everyone on it has it
  await assert.rejects(BoardOps.post(a, "  "), /Write something/);
  await withGM(() => BoardOps.post(a, "Anyone seen Lattice?"));
  const posts = DiveOps.arch(item).board.posts;
  assert.deepEqual(posts.map((p) => [p.by, p.text, p.gm]), [["Sysop", "House rules: none.", true], ["N1X", "Anyone seen Lattice?", false]]);
  assert.equal(DiveOps.dive(b).layout.board.posts.length, 2);
  // the GM pins one, hides the other; the runner sees the pinned one, first
  await assert.rejects(BoardOps.moderate(item, posts[0].id, "pin"), /GM/);
  asUser(true);
  await BoardOps.moderate(item, posts[0].id, "pin");
  await BoardOps.moderate(item, posts[1].id, "hide");
  ctx = await Dive.prepare(gmApp, a);
  assert.deepEqual(ctx.dive.board.posts.map((p) => [p.by, p.pinned, p.hidden]), [["Sysop", true, false], ["N1X", false, true]]);
  assert.ok(render("dive.hbs", ctx).includes('data-action="diveBoardMod"'));
  asUser(false);
  ctx = await Dive.prepare(app, a);
  assert.deepEqual(ctx.dive.board.posts.map((p) => p.by), ["Sysop"]);
  asUser(true);
  await BoardOps.moderate(item, posts[1].id, "delete");
  assert.equal(DiveOps.arch(item).board.posts.length, 1);
  asUser(false);
  // taking: an address (a remote dive can now target it), a rumor paid for, a file they can't afford, a passkey kept with the address
  chat.length = 0;
  await withGM(() => BoardOps.take(a, "o1"));
  assert.deepEqual(DiveOps.addresses(a).map((x) => [x.name, x.from]), [["The Afterlife BBS", "found on the open NET"], ["Biotechnica cold store", "the The Afterlife BBS board"]]);
  assert.ok(chat.at(-1).whisper && /address of <b>Biotechnica cold store<\/b>/.test(chat.at(-1).content));
  await assert.rejects(withGM(() => BoardOps.take(a, "o1")), /already have/);
  await withGM(() => BoardOps.take(a, "o2"));
  assert.equal(a.system.wealth.value, 450);
  assert.match(chat.at(-1).content, /They&#x27;re hiring runners again/);
  assert.match(chat.at(-2).content, /pays 50eb for <b>Word on Arasaka<\/b>/);
  await assert.rejects(withGM(() => BoardOps.take(a, "o3")), /doesn't have 5000eb/);
  a.system.wealth.value = 6000;
  await withGM(() => BoardOps.take(a, "o3"));
  assert.ok(a.items.find((i) => i.name === "Fixer's list") && a.system.wealth.value === 1000);
  await withGM(() => BoardOps.take(a, "o4"));
  assert.equal(DiveOps.addresses(a).find((x) => x.arch === vault.uuid).passkey, "ZZ99ZZ");
  assert.deepEqual(DiveOps.arch(item).board.offers.map((o) => o.taken.map((t) => t.name)), [["Nix"], ["Nix"], ["Nix"], ["Nix"]]);
  ctx = await Dive.prepare(app, a);
  assert.deepEqual(ctx.dive.board.offers.map((o) => [o.had, o.canTake]), [[true, false], [true, false], [true, false], [true, false]]);
  assert.equal(ctx.dive.board.offers[1].text, "They're hiring runners again");
  // nothing stops a fight: Zap 4 + 8 = 12 against Vale's Interface 4 + 3 = 7; the damage from the card, applied by the GM
  chat.length = 0;
  dice.next = [8, 7];
  const used = DiveOps.dive(a).turn.used;
  assert.deepEqual(await BoardOps.attack(a, `actor:${b.id}`), { ok: true, total: 12, against: 7 });
  assert.equal(DiveOps.dive(a).turn.used, used + 1);
  const hitCard = chat.at(-1);
  assert.match(hitCard.content, /Zap: rolled <b>12<\/b> against Vale&#x27;s 7.*data-nah-board="damage"/s);
  assert.equal(hitCard.rolls[0].formula, "1d10 + 4");
  assert.equal(hitCard.getFlag(M, BOARD_HIT).target, b.uuid);
  dice.next = [5];
  assert.deepEqual(await BoardOps.damage(hitCard), { n: 5 });
  assert.equal(await BoardOps.damage(hitCard), null, "once");
  const dmgCard = chat.at(-1);
  assert.ok(dmgCard.rolls.length === 1 && /data-nah-board="apply"/.test(dmgCard.content));
  assert.equal(b.system.derivedStats.hp.value, 40, "not until the GM applies it");
  await assert.rejects(BoardOps.apply(dmgCard), /GM/);
  asUser(true);
  assert.deepEqual(await BoardOps.apply(dmgCard), { n: 5, hp: 35 });
  assert.equal(dmgCard.getFlag(M, BOARD_DAMAGE).done, true);
  asUser(false);
  // a Rezzed Attacker at a regular: Interface 4 + ATK 3 + 2 = 9 against 6 + 9: a miss, and it switches off
  await DiveOps.rez(a, "sword", true);
  dice.next = [2, 15];
  assert.equal((await BoardOps.attack(a, "npc:r1", { program: "sword" })).ok, false);
  assert.ok(!chat.at(-1).content.includes("data-nah-board") && a.items.get("sword").system.isRezzed === false);
  await assert.rejects(BoardOps.attack(a, "npc:nobody"), /still Rezzed/);
  // Dive Time goes on as in any dive, and Jack Out is the same
  const round = DiveOps.dive(a).round;
  await DiveOps.newTurn(a);
  assert.equal(DiveOps.dive(a).round, round + 1);
  await DiveOps.jackOut(a);
  await DiveOps.jackOut(b);
  assert.equal(DiveOps.dive(a), null);
  assert.deepEqual(BoardOps.present(item.uuid), []);
  await assert.rejects(BoardOps.post(a, "hello?"), /jacked into the Bulletin Board/);
  // the passkey that came with the vault's address is no portal there: it's ignored, and the address still gets them in
  await DiveOps.jackIn(a, vault.uuid, { rig: "chair", band: 1 });
  await DiveOps.jackOut(a);
  asUser(true);
  assert.equal(missingKeys.size, 0, [...missingKeys].join(", "));
});

test("a Turbo Magnum Mobility Chair: mobile, but it stops by itself when its pilot Jacks In", async () => {
  asUser(true);
  const item = await newArch();
  const a = runner("Roller");
  assert.equal(arch.RIGS.turboMagnum.mobile, true);
  await DiveOps.jackIn(a, item.uuid, { rig: "any:turboMagnum" });
  const ctx = await Dive.prepare({ uiState: { dive: { mode: "run" } }, actor: a }, a);
  assert.match(ctx.dive.rigStats, /stops by itself when you Jack In/);
  assert.match(ctx.dive.rigSpecial, /Mercurius Cyberchair/);
  await DiveOps.jackOut(a);
  const out = await Dive.prepare({ uiState: { dive: { mode: "run" } }, actor: a }, a);
  assert.ok(out.dive.rigs.find((r) => r.key === "any:turboMagnum").label.endsWith("· mobile"));
});
