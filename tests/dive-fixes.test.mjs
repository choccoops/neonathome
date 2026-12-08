/**
 * The Deep Dive held to its rules (Chapter 10, Part 2; Item Compendium, Chapter 06): a fortress's
 * Virus and limits, the levels of a fortress kept through a dive, coming up for air, the decks'
 * drawbacks and tricks, the GM's passkeys, Burnout with no rig, and a Headquarters' chair bays.
 * Most of it run from a player's side.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeActor, asUser, dice, chat } from "./helpers/foundry.mjs";

const M = "cpr-neon-at-home";
const HUB = "cpr-neon-hub";
const { Settings } = await import("../scripts/settings.js");
const { RulesConfig } = await import("../scripts/apps/rules-config.js");
Settings.register(RulesConfig);
await import("../scripts/main.js");
const { DiveOps, normalizeDive } = await import("../scripts/home/dive-ops.js");
const { BoardOps } = await import("../scripts/home/board-ops.js");

function runner(name, extra = [], { deck = "Zetatech Parraline 6000", inDeck = [] } = {}) {
  return makeActor({ name, type: "character", system: { stats: { body: { value: 6 }, will: { value: 5 } }, derivedStats: { hp: { value: 40, max: 40 } }, wealth: { value: 500, transactions: [] } } }, [
    { _id: "chair", name: "Netrunning Chair", type: "gear", system: {} },
    { _id: "role", name: "Netrunner", type: "role", system: { rank: 4, abilities: [] } },
    { _id: "deck", name: deck, type: "cyberdeck", system: { equipped: "equipped", installedItems: { list: [...inDeck], slots: 9 } } },
    ...extra
  ]);
}

const program = (id, name, cls = "defender", rez = 7) => ({ _id: id, name, type: "program", system: { class: cls, atk: 0, def: 0, rez: { value: rez, max: rez }, isRezzed: false } });

/** Two floors: nothing on the first, a File at the bottom (or a Password then the File). */
const small = (name, { first = "empty", demon = null } = {}) => ({ name, difficulty: "basic", demon, virus: "a2", floors: [
  { key: "a1", branch: "a", depth: 1, from: null, kind: first, dv: first === "password" ? 6 : null, ice: first === "ice" ? ["wisp"] : [] },
  { key: "a2", branch: "a", depth: 2, from: "a1", kind: "file", dv: 6, ice: [] }
] });
const tall = (name, n) => ({ name, difficulty: "basic", demon: null, virus: `a${n}`, floors: Array.from({ length: n }, (_, i) => ({ key: `a${i + 1}`, branch: "a", depth: i + 1, from: i ? `a${i}` : null, kind: "empty", ice: [] })) });

async function make(layout) {
  asUser(true);
  return DiveOps.create({}, layout);
}

/* ------------------------------------------ */
/*  Data Fortresses                           */
/* ------------------------------------------ */

test("a Virus at the bottom of a fortress reaches every architecture in it: the other branch too, and from a portal", async () => {
  const left = await make(small("Left wing"));
  const right = await make(small("Right wing"));
  const top = await make(small("Gatehouse"));
  await DiveOps.save(top, { ...DiveOps.arch(top), below: [left.uuid, right.uuid] });
  const a = runner("Wren");
  asUser(false);
  await DiveOps.jackIn(a, top.uuid, { rig: "chair" });
  await DiveOps.move(a, "a1");
  await DiveOps.move(a, "a2");
  await DiveOps.descend(a, left.uuid);
  await DiveOps.move(a, "a1");
  await DiveOps.move(a, "a2");
  await DiveOps.newTurn(a);
  dice.next = [9];
  await DiveOps.act(a, "virus", { text: "Every lock open" });
  assert.deepEqual(DiveOps.dive(a).virus.reach, ["Gatehouse", "Left wing", "Right wing"], "the branch not taken too");
  await DiveOps.jackOut(a);
  // in through a portal on the Right wing's bottom floor: no way down taken at all
  const scribe = runner("Scribe");
  await scribe.setFlag(M, "portals", [{ arch: right.uuid, archName: "Right wing", floor: "a2", passkey: "RW2222", at: 0 }]);
  const b = runner("Kite");
  const d = await DiveOps.jackIn(b, right.uuid, { rig: "chair", passkey: "RW2222" });
  assert.deepEqual([d.at, d.above.length], ["a2", 0]);
  dice.next = [9];
  await DiveOps.act(b, "virus", { text: "Every lock open" });
  assert.deepEqual(DiveOps.dive(b).virus.reach, ["Gatehouse", "Left wing", "Right wing"]);
  assert.match(chat.at(-1).content, /every architecture in it: Gatehouse, Left wing, Right wing/);
  await DiveOps.jackOut(b);
  // the top's own bottom floor isn't the fortress's deepest
  const c = runner("Moth");
  await DiveOps.jackIn(c, top.uuid, { rig: "chair" });
  await DiveOps.move(c, "a1");
  await DiveOps.move(c, "a2");
  dice.next = [9];
  await DiveOps.act(c, "virus", { text: "x" });
  assert.equal(DiveOps.dive(c).virus.reach, null);
  await DiveOps.jackOut(c);
  dice.next = [];
});

test("a fortress's limits are checked whichever of its architectures the GM edits", async () => {
  const bottom = await make(tall("Bottom", 20));
  const mid = await make(tall("Middle", 20));
  const top = await make(tall("Top", 20));
  await DiveOps.save(mid, { ...DiveOps.arch(mid), below: [bottom.uuid] });
  await DiveOps.save(top, { ...DiveOps.arch(top), below: [mid.uuid] });
  // 60 floors exactly: a 21st on the bottom architecture (which has nothing below it) is one too many
  const deeper = tall("Bottom", 21);
  await assert.rejects(DiveOps.save(bottom, { ...DiveOps.arch(bottom), floors: deeper.floors, virus: deeper.virus }), /60 floors/);
  assert.equal(DiveOps.arch(bottom).floors.length, 20, "not saved");
  // something chained under the middle one, from where the top's chain counts it
  const extra = await make(tall("Annex", 21));
  await assert.rejects(DiveOps.save(mid, { ...DiveOps.arch(mid), below: [bottom.uuid, extra.uuid] }), /60 floors/);
  // six architectures at most, counted from the top whichever member gains one
  const hub = await make(tall("Hub", 2));
  const spokes = [];
  for (let n = 1; n <= 4; n++) spokes.push(await make(tall(`Spoke ${n}`, 2)));
  await DiveOps.save(hub, { ...DiveOps.arch(hub), below: spokes.map((s) => s.uuid) });
  const sixth = await make(tall("Sixth", 2));
  await DiveOps.save(spokes[0], { ...DiveOps.arch(spokes[0]), below: [sixth.uuid] });
  const seventh = await make(tall("Seventh", 2));
  await assert.rejects(DiveOps.save(spokes[1], { ...DiveOps.arch(spokes[1]), below: [seventh.uuid] }), /six architectures at most \(7 here\)/);
  // and an architecture on its own still saves
  await DiveOps.save(seventh, { ...DiveOps.arch(seventh), name: "Seventh, renamed" });
  assert.equal(DiveOps.arch(seventh).name, "Seventh, renamed");
});

test("going back down into an architecture already run this dive finds it as it was left", async () => {
  const vault = await make(small("Strongroom", { first: "password", demon: { type: "imp", at: "a2" } }));
  const lobby = await make(small("Front desk"));
  await DiveOps.save(lobby, { ...DiveOps.arch(lobby), below: [vault.uuid] });
  const a = runner("Tern");
  asUser(false);
  await DiveOps.jackIn(a, lobby.uuid, { rig: "chair" });
  await DiveOps.move(a, "a1");
  await DiveOps.move(a, "a2");
  await DiveOps.descend(a, vault.uuid);
  await DiveOps.move(a, "a1");
  dice.next = [6];
  await DiveOps.act(a, "breach");
  await DiveOps.move(a, "a2");
  await DiveOps.newTurn(a);
  dice.next = [9];
  await DiveOps.act(a, "eyedee");
  // the Imp, Zapped down: 4 + 9 vs its 3 + 1, then 1d6 = 5
  dice.next = [9, 1, 5];
  await DiveOps.act(a, "zap", { target: "demon" });
  const rez = DiveOps.dive(a).demon.rez;
  await DiveOps.move(a, "a1");
  await DiveOps.move(a, null);
  let d = await DiveOps.ascend(a);
  assert.equal(d.name, "Front desk");
  d = await DiveOps.descend(a, vault.uuid);
  assert.deepEqual([d.floors.a1?.breached, d.floors.a2?.eyed, d.demon.rez, d.at], [true, true, rez, null], "the Password stays open, the File read, the Imp hurt");
  assert.ok(d.seen.includes("a2"));
  await DiveOps.move(a, "a1");
  await DiveOps.move(a, "a2");
  assert.equal(DiveOps.dive(a).at, "a2", "nothing in the way any more");
  await DiveOps.jackOut(a);
  // a new dive starts it fresh (Jacking Out resets the architecture)
  d = await DiveOps.jackIn(a, lobby.uuid, { rig: "chair" });
  assert.deepEqual(d.visited, []);
  await DiveOps.jackOut(a, { unsafe: true });
  // a dive saved before this kept no visited levels
  assert.deepEqual(normalizeDive({ arch: "Item.x", above: [] }).visited, []);
  dice.next = [];
});

test("the GM editing an architecture above reaches the copy a dive below holds for the way out", async () => {
  const vault = await make(small("Under"));
  const lobby = await make(small("Over", { first: "ice" }));
  await DiveOps.save(lobby, { ...DiveOps.arch(lobby), below: [vault.uuid] });
  const a = runner("Gull");
  asUser(false);
  await DiveOps.jackIn(a, lobby.uuid, { rig: "chair" });
  asUser(true);
  // the Wisp wins the Speed Check (1 vs 9) and hits (1d6 = 2)
  dice.next = [1, 9, 2];
  await DiveOps.move(a, "a1");
  await DiveOps.move(a, "a2");
  await DiveOps.descend(a, vault.uuid);
  assert.equal(a.system.derivedStats.hp.value, 38);
  // the GM takes the Wisp out of the floor above
  const over = DiveOps.arch(lobby);
  await DiveOps.save(lobby, { ...over, floors: over.floors.map((f) => (f.key === "a1" ? { ...f, kind: "empty", ice: [] } : f)) });
  assert.equal(DiveOps.dive(a).above[0].layout.floors[0].kind, "empty", "the dive's copy follows");
  asUser(false);
  dice.next = [6];
  await DiveOps.jackOut(a, { unsafe: true });
  assert.equal(a.system.derivedStats.hp.value, 38, "no Wisp left to hit on the way out");
  dice.next = [];
});

/* ------------------------------------------ */
/*  Coming up for air                         */
/* ------------------------------------------ */

test("coming up for air: a chair cycles for as long as the dive was under (an hour at most) before its safe time starts again", async () => {
  const item = await make(small("Clinic"));
  const a = runner("Lark");
  asUser(false);
  game.time.worldTime = 1000;
  await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  for (let n = 0; n < 4; n++) await DiveOps.newTurn(a);
  await DiveOps.jackOut(a);
  // straight back in: five of the Chrome Surfer's 36 Rounds already gone
  let d = await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  assert.equal(d.rig.used, 5);
  assert.equal(DiveOps.clock(a, d).safe, 30);
  assert.match(chat.at(-1).content, /hadn't finished cycling/);
  await DiveOps.jackOut(a);
  // six Rounds under in all now: an hour's cycle, and 59 minutes isn't it
  game.time.worldTime += 59 * 60;
  d = await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  assert.equal(d.rig.used, 6);
  await DiveOps.jackOut(a);
  game.time.worldTime += 3600;
  d = await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  assert.deepEqual([d.rig.used, DiveOps.clock(a, d).safe], [0, 35]);
  await DiveOps.jackOut(a);
  const b = runner("Finch", [{ _id: "tub", name: "Ice Bath", type: "gear", system: {} }]);
  // an Ice Bath is refilled each dive: no cycling
  await DiveOps.jackIn(b, item.uuid, { rig: "item:tub" });
  for (let n = 0; n < 3; n++) await DiveOps.newTurn(b);
  await DiveOps.jackOut(b);
  d = await DiveOps.jackIn(b, item.uuid, { rig: "item:tub" });
  assert.deepEqual([d.rig.used, DiveOps.clock(b, d).safe], [0, 5]);
  await DiveOps.jackOut(b);
  game.time.worldTime = 0;
});

test("a chair with its safe time spent before the dive: Burnout from the first Turn", async () => {
  const item = await make(small("Clinic 2"));
  const a = runner("Shrike");
  asUser(false);
  await a.setFlag(M, "rigRest", { "item:chair": { used: 36, until: 99999 } });
  dice.next = [];
  const d = await DiveOps.jackIn(a, item.uuid, { rig: "item:chair" });
  assert.equal(DiveOps.clock(a, d).burning, true);
  assert.equal(a.system.derivedStats.hp.value, 39, "1d6 (1) as the first Turn starts");
  await DiveOps.jackOut(a, { unsafe: true });
});

/* ------------------------------------------ */
/*  Burnout with no rig                       */
/* ------------------------------------------ */

test("no rig at all (the GM's say-so): Burnout from the first Turn, not the second", async () => {
  const item = await make(small("Bare"));
  const a = runner("Ember");
  asUser(true);
  dice.next = [4];
  const d = await DiveOps.jackIn(a, item.uuid, { rig: "nothing" });
  assert.equal(d.rig.kind, null);
  assert.equal(a.system.derivedStats.hp.value, 36, "the first Turn burns");
  assert.ok(chat.some((m) => /past the rig's safe time: Burnout/.test(m.content)));
  dice.next = [2];
  await DiveOps.newTurn(a);
  assert.equal(a.system.derivedStats.hp.value, 34, "and every Turn after");
  await DiveOps.jackOut(a, { unsafe: true });
  dice.next = [];
});

/* ------------------------------------------ */
/*  Decks                                     */
/* ------------------------------------------ */

test("a Kirama Training Deck: within 2m of the access point only, and brain damage doubled; a Zetatech MicroMate doubles it too", async () => {
  const item = await make(small("Arcade"));
  const a = runner("Pip", [], { deck: "Kirama Training Deck" });
  asUser(false);
  await assert.rejects(DiveOps.jackIn(a, item.uuid, { rig: "chair", band: 0 }), /within 2m/);
  await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  dice.next = [3];
  const text = await DiveOps.brain(a, "1d6");
  assert.equal(a.system.derivedStats.hp.value, 34, "3, doubled");
  assert.match(text, /doubled/);
  await DiveOps.jackOut(a);
  const b = runner("Dot", [], { deck: "Zetatech MicroMate" });
  await DiveOps.jackIn(b, item.uuid, { rig: "chair", band: 1 });
  dice.next = [3];
  await DiveOps.brain(b, "1d6");
  assert.equal(b.system.derivedStats.hp.value, 32, "(3 + 1 for band 1), doubled");
  await DiveOps.jackOut(b);
  dice.next = [];
});

test("deck tricks on the way in: a Microtech Scout's free Pathfinder, a Warrior's Armor, a Kestrel 2's Speedy Gonzalvez", async () => {
  const item = await make(small("Showroom"));
  const scout = runner("Scout", [], { deck: "Microtech Scout" });
  asUser(false);
  let d = await DiveOps.jackIn(scout, item.uuid, { rig: "chair" });
  const used = d.turn.used;
  dice.next = [9];
  await DiveOps.act(scout, "pathfinder");
  assert.equal(DiveOps.dive(scout).turn.used, used, "the first one costs nothing");
  dice.next = [9];
  await DiveOps.act(scout, "pathfinder");
  assert.equal(DiveOps.dive(scout).turn.used, used + 1);
  await DiveOps.jackOut(scout);

  const warrior = runner("Warrior", [program("armor", "Armor"), program("armor2", "Armor")], { deck: "Microtech Warrior", inDeck: ["armor", "armor2"] });
  d = await DiveOps.jackIn(warrior, item.uuid, { rig: "chair" });
  assert.equal(d.turn.used, 1);
  assert.deepEqual([warrior.items.get("armor").system.isRezzed, warrior.items.get("armor2").system.isRezzed], [true, false], "one Armor");
  await DiveOps.jackOut(warrior);

  const kestrel = runner("Kestrel", [program("sg1", "Speedy Gonzalvez", "booster"), program("sg2", "Speedy Gonzalvez", "booster"), program("sg3", "Speedy Gonzalvez", "booster")], { deck: "Raven Microcyb Kestrel 2", inDeck: ["sg1", "sg2", "sg3"] });
  d = await DiveOps.jackIn(kestrel, item.uuid, { rig: "chair" });
  assert.equal(d.turn.used, 1);
  assert.deepEqual(["sg1", "sg2", "sg3"].map((k) => kestrel.items.get(k).system.isRezzed), [true, true, false], "up to two");
  await DiveOps.jackOut(kestrel);
});

test("a Raven Microcyb Phoenix: a safe Jack Out restores the Programs destroyed this run; an unsafe one doesn't", async () => {
  const item = await make(small("Aviary"));
  const a = runner("Phoebe", [program("flak", "Flak"), program("shield", "Shield")], { deck: "Raven Microcyb Phoenix", inDeck: ["flak", "shield"] });
  asUser(false);
  await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  await DiveOps._destroyProgram(a, a.items.get("flak"));
  assert.equal(a.items.get("flak").getFlag(M, "item").condition, "destroyed");
  assert.ok(!a.items.get("deck").system.installedItems.list.includes("flak"));
  await DiveOps.jackOut(a);
  assert.equal(a.items.get("flak").getFlag(M, "item").condition, "");
  assert.ok(a.items.get("deck").system.installedItems.list.includes("flak"), "back on the deck");
  assert.match(chat.at(-1).content, /Flak/);
  await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  await DiveOps._destroyProgram(a, a.items.get("shield"));
  await DiveOps.jackOut(a, { unsafe: true });
  assert.equal(a.items.get("shield").getFlag(M, "item").condition, "destroyed", "an unsafe Jack Out restores nothing");
});

/* ------------------------------------------ */
/*  Passkeys the GM sells                     */
/* ------------------------------------------ */

test("a passkey the GM sells on a Bulletin Board opens its portal, as one a runner cut", async () => {
  const vault = await make({ ...small("Deep store"), private: true });
  const board = await DiveOps.create({ name: "Night Market" }, BoardOps.blank("Night Market"));
  await DiveOps.save(board, { ...DiveOps.arch(board), board: { ...DiveOps.arch(board).board, offers: [
    { id: "k1", kind: "passkey", label: "Way in", arch: vault.uuid, passkey: "mk7744", floor: "a2" },
    { id: "k2", kind: "passkey", label: "Other way", arch: vault.uuid, passkey: "bt0000" }
  ] } });
  assert.deepEqual(DiveOps.portals(vault.uuid).map((x) => [x.floor, x.passkey, x.by]), [["a2", "MK7744", "Night Market"], ["a2", "BT0000", "Night Market"]], "no floor given: the bottom floor");
  const a = runner("Rook");
  asUser(false);
  let d = await DiveOps.jackIn(a, vault.uuid, { rig: "chair", band: 1, passkey: "mk7744" });
  assert.equal(d.at, "a2", "straight onto its floor, from afar");
  await DiveOps.jackOut(a);
  // bought: the key kept with its address opens it without typing
  await DiveOps.addAddress(a, vault.uuid, { passkey: "MK7744", from: "Night Market" });
  d = await DiveOps.jackIn(a, vault.uuid, { rig: "chair", band: 1 });
  assert.equal(d.at, "a2");
  await DiveOps.jackOut(a);
  // the GM closes it
  asUser(true);
  await DiveOps.closePortal("MK7744");
  assert.deepEqual(DiveOps.portals(vault.uuid).map((x) => x.passkey), ["BT0000"]);
});

/* ------------------------------------------ */
/*  The Headquarters' chair bays              */
/* ------------------------------------------ */

test("a Netrunning Suite has bays for two chairs: no more of them are offered, and a crewmate's dive takes one", async () => {
  const chairs = { bays: 2, rangeBonus: 1, safeMultiplier: 1.5, stacksWithLink: false };
  const bath = { range: 1, safeMinutes: 120, slots: 0, decks: 1, special: "iceBath", setupMinutes: 1, freeIce: true };
  game.modules.set(HUB, { active: true, api: { hq: { deepDive: () => ({ hq: { id: "h1", name: "The Loft" }, tier: 2, bath, chairs, cradle: null }) } } });
  try {
    const a = runner("Owl", [
      { _id: "c2", name: "Ntech Basic Netrunner Chair", type: "gear", system: {} },
      { _id: "c3", name: "Safety Seat RED", type: "gear", system: {} }
    ]);
    asUser(false);
    const bays = () => DiveOps.rigs(a).filter((r) => r.source === "hq" && r.id !== "hq:bath").map((r) => r.id);
    assert.deepEqual(bays(), ["hq:chair", "hq:c2"], "three chairs owned, two bays");
    const item = await make(small("Uplink"));
    const mate = runner("Crow");
    asUser(false);
    const d = await DiveOps.jackIn(mate, item.uuid, { rig: "hq:chair" });
    assert.deepEqual([d.rig.bay, d.rig.hq], [true, "h1"]);
    assert.deepEqual(bays(), ["hq:chair"], "one bay left");
    await DiveOps.jackOut(mate);
    assert.equal(bays().length, 2);
  } finally {
    game.modules.delete(HUB);
  }
});

test("Pathfinder sees past an architecture's bottom floor into the one below", async () => {
  const vault = await make(tall("Vault", 5));
  const lobby = await make(small("Lobby"));
  await DiveOps.save(lobby, { ...DiveOps.arch(lobby), below: [vault.uuid] });
  const a = runner("Gull");
  asUser(false);
  await DiveOps.jackIn(a, lobby.uuid, { rig: "chair" });
  // Interface 4 + 5 = 9: the Lobby's two floors (its File's DV6 doesn't stop a 9), then 7 more floors' worth below: all 5
  dice.next = [5];
  await DiveOps.act(a, "pathfinder");
  assert.deepEqual(DiveOps.dive(a).mapped, ["a1", "a2"]);
  assert.deepEqual(DiveOps.dive(a).visited.find((l) => l.arch === vault.uuid).mapped, ["a1", "a2", "a3", "a4", "a5"]);
  assert.match(chat.at(-1).content, /runs on under the bottom floor: 5 floor/);
  // going down, the map is already theirs; nothing else about the level is touched
  await DiveOps.move(a, "a1");
  await DiveOps.move(a, "a2");
  await DiveOps.descend(a, vault.uuid);
  assert.deepEqual([DiveOps.dive(a).arch, DiveOps.dive(a).at, DiveOps.dive(a).mapped.length], [vault.uuid, null, 5]);
  await DiveOps.jackOut(a);
  // a short roll stops inside the first architecture and sees nothing under it
  const b = runner("Shrike");
  await DiveOps.jackIn(b, lobby.uuid, { rig: "chair" });
  dice.next = [-3];
  await DiveOps.act(b, "pathfinder");
  assert.equal(DiveOps.dive(b).visited.length, 0);
});
