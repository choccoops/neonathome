/**
 * The defender's side (Core Rules, Chapter 10, NET Combat; the NET Actions' Zap; Programs from the
 * Item Compendium): Watchers and the overseer with HP and Programs (or played from an actor), a
 * runner going for one they know of, the damage from the card's buttons, a Watcher out of the NET
 * and brought back, a Watcher's Attackers and its NET Actions each of the runner's Turns. Dice are
 * scripted: a runner's roll is Interface 4 (+ a Program's ATK) + the die; a Watcher's roll is the
 * die as given (the mock Roll keeps the formula, which is checked).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeActor, asUser, dice, chat, loadTemplates, render, missingKeys } from "./helpers/foundry.mjs";

const { Settings } = await import("../scripts/settings.js");
const { RulesConfig } = await import("../scripts/apps/rules-config.js");
Settings.register(RulesConfig);
await import("../scripts/main.js");
const N = await import("../scripts/data/netarch.js");
const { DiveOps, normalizeDive, WATCH_HIT, WATCH_DAMAGE, WATCH_STRIKE } = await import("../scripts/home/dive-ops.js");
const { HeldOps } = await import("../scripts/home/held-ops.js");
const { PortalOps } = await import("../scripts/home/portal-ops.js");
const { Dive } = await import("../scripts/apps/dive.js");
const { MODULE_ID } = await import("../scripts/constants.js");
loadTemplates();
PortalOps.init();

/** A Program on a deck: class as Cyberpunk RED has it. */
const prog = (id, name, cls, { atk = 0, def = 0, rez = 7, on = false } = {}) => ({ _id: id, name, type: "program", system: { class: cls, atk, def, isRezzed: on, rez: { value: rez, max: rez }, damage: { standard: "", blackIce: "" } } });

function runner(name, programs = []) {
  return makeActor({ name, type: "character", system: { stats: { body: { value: 6 }, will: { value: 5 } }, derivedStats: { hp: { value: 40, max: 40 } }, wealth: { value: 500, transactions: [] } } }, [
    { _id: "chair", name: "Netrunning Chair", type: "gear", system: {} },
    { _id: "role", name: "Netrunner", type: "role", system: { rank: 4, abilities: [] } },
    { _id: "deck", name: "Zetatech Parraline 6000", type: "cyberdeck", system: { equipped: "equipped", installedItems: { list: programs.map((p) => p._id), slots: 9 } } },
    ...programs
  ]);
}

const tall = (name, n, extra = {}) => ({
  name, difficulty: "basic", demon: null, virus: `a${n}`,
  floors: Array.from({ length: n }, (_, i) => ({ key: `a${i + 1}`, branch: "a", depth: i + 1, from: i ? `a${i}` : null, kind: "empty", dv: null, ice: [] })),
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

const plain = (html) => String(html ?? "").replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
const formulas = (msg) => (msg?.rolls ?? []).map((r) => r.formula);
const watcher = (item, id) => DiveOps.arch(item).watchers.find((w) => w.id === id);
const runApp = (actor) => ({ uiState: { dive: { mode: "run" } }, actor, render() {}, act: async (fn) => fn() });

/* ------------------------------------------ */
/*  Pure                                      */
/* ------------------------------------------ */

test("a Watcher's body as stored: HP (20, the overseer 30), Programs it can run, an actor, out, spent, lost; old ones get the defaults", () => {
  const old = N.normalizeArch(tall("Old", 3, { watchers: [{ id: "r", name: "Rook", iface: 5 }], overseer: { name: "Mother", iface: 7 } }));
  const r = old.watchers[0];
  assert.deepEqual([r.hp, r.programs, r.actor, r.out, r.spent, r.lost], [{ value: 20, max: 20 }, [], "", false, [], []], "a Watcher from 1.30.0");
  assert.deepEqual(old.overseer.hp, { value: 30, max: 30 });
  const a = N.normalizeArch(tall("New", 3, {
    watchers: [{ id: "g", name: "Gull", hp: { value: 50, max: 12 }, programs: ["hellbolt", "armor", "nonsense", "hellbolt", "speedyGonzalvez"], actor: "Actor.x", out: 1, spent: ["shield", "hellbolt"], lost: ["armor", "zz"] }]
  }));
  const g = a.watchers[0];
  assert.deepEqual([g.hp, g.programs, g.actor, g.out, g.spent, g.lost], [{ value: 12, max: 12 }, ["hellbolt", "armor"], "Actor.x", true, ["shield"], ["armor"]]);
  assert.deepEqual(N.normalizeArch(a).watchers, a.watchers, "normalized twice, the same");
  // the catalogue, by name
  assert.deepEqual([N.programKey("See Ya"), N.programKey("DECKKRASH"), N.programKey("Poison Flatline"), N.programKey("Speedy Gonzalvez")], ["seeYa", "deckkrash", "poisonFlatline", null]);
  // what they add up to
  const kit = N.watcherKit(["eraser", "seeYa", "armor", "flak", "shield", "hellbolt", "sword"], ["shield"]);
  assert.deepEqual(kit, { cloak: 2, pathfinder: 2, armor: 4, flak: true, shield: false, attackers: ["hellbolt", "sword"] });
  // NET Actions: the runners' table, no immersion; a Vrizzbolt takes one, never below 2
  assert.deepEqual([1, 3, 4, 6, 7, 10, 0].map((i) => N.watcherActions(i)), [2, 2, 3, 3, 4, 5, 0]);
  assert.deepEqual([N.watcherActions(4, 1), N.watcherActions(7, 1), N.watcherActions(10, 4), N.watcherActions(2, 1)], [2, 3, 2, 2]);
  // out of the NET: in nobody's list but the GM's
  const top = { ...N.normalizeArch(tall("Top", 2, { overseer: { name: "Mother", out: true } })), uuid: "T", below: ["L"] };
  const low = { ...N.normalizeArch(tall("Low", 2, { watchers: [{ id: "r", name: "Rook" }, { id: "x", name: "Down", out: true }] })), uuid: "L" };
  assert.deepEqual(N.watchersOf(low, [top, low]).map((w) => w.key), ["w:r"]);
  assert.deepEqual(N.watchersOf(low, [top, low], { out: true }).map((w) => [w.key, w.home]), [["w:r", "L"], ["w:x", "L"], ["o:T", "T"]]);
  // a dive from before: no Watcher actions, nobody faced
  const d = normalizeDive({ arch: "Item.x", turn: { used: 1 } });
  assert.deepEqual([d.faced, d.turn.watch, d.turn.watchSlow, d.watchSlowed, d.glued], [[], {}, {}, {}, 0]);
});

/* ------------------------------------------ */
/*  Played from an actor                      */
/* ------------------------------------------ */

test("an actor-linked Watcher: Interface, HP and Programs read from the actor, damage written to it; at 0 it's out; brought back healed", async () => {
  const mook = makeActor({ name: "Tanaka", type: "mook", system: { derivedStats: { hp: { value: 30, max: 30 } } } }, [
    { _id: "role", name: "Netrunner", type: "role", system: { rank: 6, abilities: [] } },
    { _id: "deck", name: "Militech Paraline", type: "cyberdeck", system: { equipped: "equipped", installedItems: { list: ["p1", "p2", "p3"], slots: 9 } } },
    prog("p1", "Hellbolt", "antipersonnelattacker", { atk: 2 }), prog("p2", "Armor", "defender"), prog("p3", "Homebrew Thing", "booster")
  ]);
  const item = await make(tall("Tower", 3, { watchers: [{ id: "t", name: "Tanaka", iface: 2, hp: { max: 10 }, programs: ["eraser"], actor: mook.uuid, at: "a1" }] }));
  const arch = DiveOps.arch(item);
  const [w] = N.watchersOf(arch, [arch]).map((x) => DiveOps._body(x));
  assert.deepEqual([w.iface, w.hp, w.programs, w.kit.armor, w.kit.attackers, w.linkedName], [6, { value: 30, max: 30 }, ["hellbolt", "armor"], 4, ["hellbolt"], "Tanaka"]);
  // 10 damage through its Armor: 6 to the actor; the item's own HP untouched
  chat.length = 0;
  await DiveOps.hurtWatcher(item, "w:t", { n: 10 });
  assert.equal(mook.system.derivedStats.hp.value, 24);
  assert.deepEqual(watcher(item, "t").hp, { value: 10, max: 10 });
  assert.match(plain(chat.at(-1).content), /Tanaka<\/b>'s Armor takes 4 off: <b>6<\/b> to the brain \(24\/30 HP\)/);
  // to 0: out of the NET, for every runner
  const r = await DiveOps.hurtWatcher(item.uuid, "w:t", { n: 40 });
  assert.deepEqual([r.hp, r.out, mook.system.derivedStats.hp.value, watcher(item, "t").out], [0, true, 0, true]);
  assert.match(plain(chat.at(-1).content), /out of the NET: it counts for no runner in Tower/);
  assert.equal(N.watchersOf(DiveOps.arch(item), []).length, 0);
  // an actor at 0 HP counts as out even before the item says so
  const item2 = await make(tall("Tower 2", 2, { watchers: [{ id: "t", name: "Tanaka", actor: mook.uuid }] }));
  assert.equal(DiveOps._body({ ...watcher(item2, "t"), key: "w:t", kind: "watcher" }).out, true);
  // brought back: the actor healed to its maximum, out no longer
  await DiveOps.reviveWatcher(item, "w:t");
  assert.deepEqual([mook.system.derivedStats.hp.value, watcher(item, "t").out], [30, false]);
  assert.match(plain(chat.at(-1).content), /Tanaka<\/b> is back in Tower/);
  // an actor gone from the world: the Architect's numbers
  const item3 = await make(tall("Tower 3", 2, { watchers: [{ id: "t", name: "Ghost", iface: 3, actor: "Actor.gone", programs: ["eraser"] }] }));
  const g = DiveOps._body({ ...watcher(item3, "t"), key: "w:t", kind: "watcher" });
  assert.deepEqual([g.iface, g.hp.max, g.programs, g.cloak, g.linked], [3, 20, ["eraser"], 2, ""]);
});

/* ------------------------------------------ */
/*  The runner goes for a Watcher             */
/* ------------------------------------------ */

test("going for a Watcher: refused unknown, on another floor, with the wrong Program, not Rezzed, or no NET Actions; a Zap hits and misses; the damage from the card's buttons", async () => {
  const item = await make(tall("Spire", 3, { watchers: [{ id: "rook", name: "Rook", iface: 5, at: "a2" }, { id: "gull", name: "Gull", iface: 3, at: "a3" }] }));
  const a = runner("Wren", [prog("hb", "Hellbolt", "antipersonnelattacker", { atk: 2 }), prog("sw", "Sword", "antiprogramattacker", { atk: 1, on: true })]);
  asUser(false);
  await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  await assert.rejects(DiveOps.attackWatcher(a, "w:rook"), /don't know of that Watcher/);
  await DiveOps.move(a, "a1");
  await DiveOps.move(a, "a2");
  // in loud: no contest on Rook's floor, but they're face to face now
  assert.deepEqual(DiveOps.dive(a).faced, ["w:rook"]);
  await assert.rejects(DiveOps.attackWatcher(a, "w:gull"), /don't know of that Watcher/, "Gull, a floor down, unmet");
  await assert.rejects(DiveOps.attackWatcher(a, "w:rook", { program: "sw" }), /only hits Programs/);
  await assert.rejects(DiveOps.attackWatcher(a, "w:rook", { program: "hb" }), /Rez Hellbolt first/);
  // a Zap that hits: Interface 4 + 8 against Rook's 1d10 + 5 (9)
  chat.length = 0;
  const used = DiveOps.dive(a).turn.used;
  dice.next = [8, 9];
  let r = await DiveOps.attackWatcher(a, "w:rook");
  assert.deepEqual([r.ok, r.total, r.against, DiveOps.dive(a).turn.used], [true, 12, 9, used + 1]);
  let card = chat.at(-1);
  assert.deepEqual(formulas(card), ["1d10 + 5"]);
  assert.match(plain(card.content), /Wren<\/b> hits <b>Rook<\/b> with Zap/);
  assert.match(card.content, /data-nah-watch="damage"/);
  const hit = card.getFlag(MODULE_ID, WATCH_HIT);
  assert.deepEqual([hit.key, hit.home, hit.formula, hit.done], ["w:rook", item.uuid, "1d6", false]);
  assert.equal(watcher(item, "rook").hp.value, 20, "nothing applied yet");
  // the runner rolls the damage: a card for the GM to apply
  dice.next = [5];
  await DiveOps.damageWatcher(card);
  assert.equal(card.getFlag(MODULE_ID, WATCH_HIT).done, true);
  const dmgCard = chat.at(-1);
  assert.deepEqual(formulas(dmgCard), ["1d6"]);
  assert.equal(dmgCard.getFlag(MODULE_ID, WATCH_DAMAGE).n, 5);
  assert.equal(await DiveOps.damageWatcher(card), null, "rolled once");
  await assert.rejects(DiveOps.applyToWatcher(dmgCard), /GM/);
  asUser(true);
  await DiveOps.applyToWatcher(dmgCard);
  assert.equal(watcher(item, "rook").hp.value, 15);
  assert.match(plain(chat.at(-1).content), /Rook<\/b> takes <b>5<\/b> to the brain \(15\/20 HP\)/);
  assert.equal(await DiveOps.applyToWatcher(dmgCard), null, "applied once");
  // a Zap that misses: no button
  asUser(false);
  dice.next = [2, 9];
  r = await DiveOps.attackWatcher(a, "w:rook");
  assert.equal(r.ok, false);
  assert.ok(!/data-nah-watch/.test(chat.at(-1).content));
  assert.match(plain(chat.at(-1).content), /goes for <b>Rook<\/b> with Zap and misses/);
  // no NET Actions left
  const d = DiveOps.dive(a);
  await DiveOps._save(a, { ...d, turn: { ...d.turn, used: d.turn.total } });
  await assert.rejects(DiveOps.attackWatcher(a, "w:rook"), /No NET Actions left/);
  asUser(true);
  await DiveOps.jackOut(a, { unsafe: true });
});

test("a Rezzed Hellbolt at a Watcher: a miss, then a hit through its Flak (ATK 0) and Armor; its Shield stops the first; DeckKRASH throws it out; Poison Flatline takes a Program; a Vrizzbolt slows it", async () => {
  const item = await make(tall("Vault", 2, { watchers: [{ id: "k", name: "Keeper", iface: 4, at: "a1", hp: { max: 30 }, programs: ["armor", "flak", "shield", "hellbolt", "seeYa"] }] }));
  const hb = prog("hb", "Hellbolt", "antipersonnelattacker", { atk: 2, on: true });
  const a = runner("Moth", [hb, prog("dk", "DeckKRASH", "antipersonnelattacker", { on: true }), prog("pf", "Poison Flatline", "antipersonnelattacker", { on: true }), prog("vz", "Vrizzbolt", "antipersonnelattacker", { atk: 1, on: true })]);
  asUser(false);
  await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  await DiveOps.move(a, "a1");
  // Flak: the Hellbolt's ATK counts 0 (4 + 2 - 2 + 3 = 7 against 9): a miss, and the Hellbolt switches itself off
  chat.length = 0;
  dice.next = [3, 9];
  let r = await DiveOps.attackWatcher(a, "w:k", { program: "hb" });
  assert.deepEqual([r.ok, r.total], [false, 7]);
  assert.match(plain(chat.at(-1).content), /Keeper's Flak made the Program's ATK 0/);
  assert.equal(a.items.get("hb").system.isRezzed, false, "an Attacker switches itself off after use");
  // Rezzed again: a hit (4 + 0 + 9 = 13 against 6); its damage is 2d6, rolled by the runner
  await a.items.get("hb").update({ "system.isRezzed": true });
  dice.next = [9, 6];
  r = await DiveOps.attackWatcher(a, "w:k", { program: "hb" });
  assert.equal(r.ok, true);
  const card = chat.at(-1);
  assert.equal(card.getFlag(MODULE_ID, WATCH_HIT).formula, "2d6");
  dice.next = [11];
  await DiveOps.damageWatcher(card);
  assert.deepEqual(formulas(chat.at(-1)), ["2d6"]);
  asUser(true);
  // its Shield stops the first, and is spent
  await DiveOps.applyToWatcher(chat.at(-1));
  assert.deepEqual([watcher(item, "k").hp.value, watcher(item, "k").spent], [30, ["shield"]]);
  assert.match(plain(chat.at(-1).content), /Keeper<\/b>'s Shield stops it/);
  // the next one through its Armor: 11 - 4
  await DiveOps.hurtWatcher(item, "w:k", { n: 11, effect: "hellbolt" });
  assert.equal(watcher(item, "k").hp.value, 23);
  // Poison Flatline: no damage to roll, the GM applies the Effect straight from the hit; one of its Programs Destroyed
  await DiveOps.newTurn(a);
  asUser(false);
  dice.next = [9, 2];
  await DiveOps.attackWatcher(a, "w:k", { program: "pf" });
  let fx = chat.at(-1);
  assert.ok(!fx.getFlag(MODULE_ID, WATCH_HIT));
  assert.deepEqual([fx.getFlag(MODULE_ID, WATCH_DAMAGE).n, fx.getFlag(MODULE_ID, WATCH_DAMAGE).effect], [0, "poisonFlatline"]);
  assert.match(fx.content, /data-nah-watch="apply"/);
  asUser(true);
  await DiveOps.applyToWatcher(fx);
  assert.equal(watcher(item, "k").lost.length, 1);
  assert.match(plain(chat.at(-1).content), /Keeper<\/b>'s .+ is Destroyed/);
  // a Vrizzbolt: 1d6, and one NET Action less on the attacker's next Turn
  asUser(false);
  dice.next = [9, 2];
  await DiveOps.attackWatcher(a, "w:k", { program: "vz" });
  dice.next = [3];
  await DiveOps.damageWatcher(chat.at(-1));
  asUser(true);
  await DiveOps.applyToWatcher(chat.at(-1));
  assert.deepEqual(DiveOps.dive(a).watchSlowed, { "w:k": 1 });
  assert.match(plain(chat.at(-1).content), /one NET Action less on <b>Moth<\/b>'s next Turn/);
  await DiveOps.newTurn(a);
  const k = DiveOps._watchers(DiveOps.dive(a), await DiveOps._arch(DiveOps.dive(a))).find((x) => x.key === "w:k");
  assert.deepEqual(DiveOps.watcherBudget(DiveOps.dive(a), k), { used: 0, total: 2, ran: [] }, "Interface 4: 3, less the Vrizzbolt's one");
  // DeckKRASH: thrown out of the NET
  asUser(false);
  dice.next = [9, 2];
  await DiveOps.attackWatcher(a, "w:k", { program: "dk" });
  asUser(true);
  await DiveOps.applyToWatcher(chat.at(-1));
  assert.equal(watcher(item, "k").out, true);
  assert.match(plain(chat.at(-1).content), /deck crashes: thrown out of the NET/);
  asUser(false);
  await assert.rejects(DiveOps.attackWatcher(a, "w:k"), /Keeper is out of the NET/);
  asUser(true);
  await DiveOps.jackOut(a, { unsafe: true });
});

/* ------------------------------------------ */
/*  Stealth                                   */
/* ------------------------------------------ */

test("going for a Watcher while hidden gives the runner away: here for a sysadmin, the whole fortress for the overseer", async () => {
  const [top, low] = await chain(
    tall("Kiroshi: Gate", 2, { overseer: { id: "mom", name: "Mother", iface: 6 } }),
    tall("Kiroshi: Core", 3, { watchers: [{ id: "rook", name: "Rook", iface: 4, at: "a2", sysadmin: true }] })
  );
  asUser(true);
  const gp = await PortalOps.cut(low.uuid, { floor: "a1" });
  const a = runner("Ash");
  asUser(false);
  // quiet past Rook and Mother at the portal (4 + 9 against 2 and 3)
  dice.next = [9, 2, 3];
  await DiveOps.jackIn(a, low.uuid, { rig: "chair", quiet: true, passkey: gp.passkey });
  // slipping past Rook on its floor (4 + 8 against 5): met, still hidden
  dice.next = [8, 5];
  await DiveOps.move(a, "a2");
  let d = DiveOps.dive(a);
  assert.deepEqual([d.stealth, d.met], ["unseen", ["w:rook"]]);
  // Zap Rook, and miss: still found out, in this architecture only
  chat.length = 0;
  dice.next = [1, 10];
  await DiveOps.attackWatcher(a, "w:rook");
  d = DiveOps.dive(a);
  assert.deepEqual([d.stealth, d.seenBy.map((w) => w.key), d.known], ["seen", ["w:rook"], []]);
  assert.match(plain(chat.at(-1).content), /Ash<\/b> is no longer hidden: every Watcher in this architecture knows/);
  // the overseer: a hidden runner who knows of it (here, as left by an earlier fight) and goes for it is known in the whole fortress
  await DiveOps._save(a, { ...d, stealth: "unseen", seenBy: [], faced: ["w:rook", `o:${top.uuid}`] });
  dice.next = [9, 3];
  const r = await DiveOps.attackWatcher(a, `o:${top.uuid}`);
  assert.equal(r.ok, true);
  d = DiveOps.dive(a);
  assert.deepEqual([d.stealth, d.known.map((k) => [k.top, k.by])], ["seen", [[top.uuid, "Mother"]]]);
  assert.match(plain(chat.at(-1).content), /known in every architecture of Kiroshi: Gate/);
  // the overseer has no floor: from any floor of its fortress
  await DiveOps.newTurn(a);
  await DiveOps.move(a, "a3");
  dice.next = [1, 10];
  assert.equal((await DiveOps.attackWatcher(a, `o:${top.uuid}`)).ok, false);
  // Rook is a floor up now
  await assert.rejects(DiveOps.attackWatcher(a, "w:rook"), /Rook \(sysadmin\) is on floor 2/);
  asUser(true);
  await DiveOps.jackOut(a, { unsafe: true });
});

/* ------------------------------------------ */
/*  Out of the NET, and back                  */
/* ------------------------------------------ */

test("a Watcher at 0 HP: gone from every runner's Watchers, no Search, Zap or taking nodes back, until the GM brings it back; a downed overseer keeps who it knew", async () => {
  const [top, low] = await chain(
    tall("Zhirafa: Gate", 2, { overseer: { id: "mom", name: "Mother", iface: 6 } }),
    tall("Zhirafa: Core", 2, { watchers: [{ id: "rook", name: "Rook", iface: 5, sysadmin: true }, { id: "gull", name: "Gull", iface: 3 }] })
  );
  const a = runner("Kite");
  const b = runner("Bram");
  asUser(true);
  // Mother sees Kite at the door: known in the whole fortress
  dice.next = [1, 9];
  await DiveOps.jackIn(a, top.uuid, { rig: "chair", quiet: true });
  assert.deepEqual(DiveOps.dive(a).known.map((k) => k.by), ["Mother"]);
  // Rook down to 0
  await DiveOps.hurtWatcher(low, "w:rook", { n: 25 });
  assert.equal(watcher(low, "rook").out, true);
  assert.deepEqual(HeldOps.rollers(DiveOps.arch(low)).map((x) => x.key), ["w:gull", `o:${top.uuid}`], "no taking nodes back for one out of the NET");
  assert.equal(HeldOps.sysadmin(DiveOps.arch(low)), "");
  // Bram in through the Core's door (the GM's say-so): Rook rolls in nothing
  dice.next = [9, 2, 2];
  await DiveOps.jackIn(b, low.uuid, { rig: "chair", quiet: true });
  assert.deepEqual(formulas(chat.at(-1)), ["1d10 + 3", "1d10 + 6"], "Gull and Mother; not Rook");
  await assert.rejects(DiveOps.watcherActs(b, "w:rook", "search"), /Rook \(sysadmin\) is out of the NET/);
  await assert.rejects(DiveOps.watcherActs(b, "w:rook", "zap"), /out of the NET/);
  // the GM's list still has it, with the button to bring it back
  const app = runApp(b);
  let ctx = await Dive.prepare(app, b);
  const row = ctx.dive.gmWatchers.find((w) => w.key === "w:rook");
  assert.deepEqual([row.out, row.hp, row.home], [true, "0/20", low.uuid]);
  let html = plain(render("dive.hbs", ctx));
  assert.ok(html.includes('data-action="diveWatcherRevive"'));
  // the overseer down: it knows no one new, but Kite stays known
  await DiveOps.hurtWatcher(top, `o:${top.uuid}`, { n: 30 });
  assert.match(plain(chat.at(-1).content), /the fortress learns of no one new from it.+Whoever it has already seen stays known/);
  assert.deepEqual(DiveOps.dive(a).known.map((k) => k.by), ["Mother"]);
  assert.equal(HeldOps.overseer(DiveOps.arch(top)), null);
  await assert.rejects(DiveOps.watcherActs(b, `o:${top.uuid}`, "search"), /Mother \(overseer\) is out of the NET/);
  // brought back from the runner's screen (its home on the button), and from the Architect
  await Dive.actions.diveWatcherRevive.call(app, null, { dataset: { home: low.uuid }, closest: () => ({ dataset: { watcher: "w:rook" } }) });
  assert.deepEqual([watcher(low, "rook").out, watcher(low, "rook").hp.value], [false, 20]);
  const arch = { uiState: { dive: { mode: "architect", arch: top.uuid } }, actor: b, render() {}, act: async (fn) => fn() };
  ctx = await Dive.prepare(arch, b);
  assert.equal(ctx.dive.watch.overseer.out, true);
  html = plain(render("dive.hbs", ctx));
  assert.ok(html.includes(`data-watcher="o:${top.uuid}"`) && html.includes("Bring back"));
  await Dive.actions.diveWatcherRevive.call(arch, null, { dataset: { watcher: `o:${top.uuid}`, home: top.uuid }, closest: () => null });
  assert.deepEqual([DiveOps.arch(top).overseer.out, DiveOps.arch(top).overseer.hp.value], [false, 30]);
  dice.next = [1, 2];
  assert.equal((await DiveOps.watcherActs(b, "w:rook", "search")).won, false, "Rook acts again");
  // GM only: hurting and bringing back
  asUser(false);
  await assert.rejects(DiveOps.hurtWatcher(low, "w:rook", { n: 1 }), /GM/);
  await assert.rejects(DiveOps.reviveWatcher(low, "w:rook"), /GM/);
  asUser(true);
  await DiveOps.jackOut(a, { unsafe: true });
  await DiveOps.jackOut(b, { unsafe: true });
});

/* ------------------------------------------ */
/*  Watchers fight back                       */
/* ------------------------------------------ */

test("a Watcher's Attackers: two NET Actions each, once a Round, the runner's defense rolled, the Effect from the card's button; its See Ya in its Search; Flak and Shield on the runner's side", async () => {
  const item = await make(tall("Den", 2, { watchers: [{ id: "rook", name: "Rook", iface: 5, at: "a1", programs: ["hellbolt", "sword", "seeYa", "deckkrash", "superglue"] }] }));
  const a = runner("Vesper", [prog("arm", "Armor", "defender"), prog("flk", "Flak", "defender"), prog("shd", "Shield", "defender"), prog("ers", "Eraser", "booster", { rez: 7 })]);
  asUser(true);
  await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  await DiveOps.move(a, "a1");
  // a player can't
  asUser(false);
  await assert.rejects(DiveOps.watcherActs(a, "w:rook", "program", { program: "hellbolt" }), /GM/);
  asUser(true);
  await assert.rejects(DiveOps.watcherActs(a, "w:rook", "program", { program: "nervescrub" }), /doesn't run Nervescrub/);
  // Hellbolt: Interface 5 + ATK 2 + 1d10 (14) against the runner's Interface 4 + 3
  chat.length = 0;
  dice.next = [14, 3];
  let r = await DiveOps.watcherActs(a, "w:rook", "program", { program: "hellbolt" });
  assert.equal(r.won, true);
  const card = chat.at(-1);
  assert.deepEqual(formulas(card), ["1d10 + 7"]);
  assert.match(plain(card.content), /Rook<\/b>'s <b>Hellbolt<\/b> hits <b>Vesper<\/b> \(14 vs 7\)/);
  assert.match(card.content, /data-nah-watch="strike"/);
  assert.equal(a.system.derivedStats.hp.value, 40, "nothing applied yet");
  let d = DiveOps.dive(a);
  assert.deepEqual(d.turn.watch["w:rook"], { used: 2, ran: ["hellbolt"] });
  assert.deepEqual(d.faced, ["w:rook"]);
  // the GM applies it: 2d6 brain, On Fire
  asUser(false);
  await assert.rejects(DiveOps.applyStrike(card), /GM/);
  asUser(true);
  dice.next = [9];
  await DiveOps.applyStrike(card);
  assert.equal(a.system.derivedStats.hp.value, 31);
  assert.match(plain(chat.at(-1).content), /On Fire/);
  assert.equal(await DiveOps.applyStrike(card), null, "applied once");
  // once a Round, and the NET Actions: Interface 5 has 3; one left for a Zap, none for a Search
  await assert.rejects(DiveOps.watcherActs(a, "w:rook", "program", { program: "hellbolt" }), /already run Hellbolt this Round/);
  await assert.rejects(DiveOps.watcherActs(a, "w:rook", "program", { program: "sword" }), /spent 2 of its 3 NET Actions/);
  dice.next = [2, 9];
  await DiveOps.watcherActs(a, "w:rook", "zap");
  await assert.rejects(DiveOps.watcherActs(a, "w:rook", "search"), /spent 3 of its 3 NET Actions/);
  // the GM's screen: its budget, HP and Attackers
  const app = runApp(a);
  let ctx = await Dive.prepare(app, a);
  const row = ctx.dive.gmWatchers[0];
  assert.deepEqual([row.budget, row.hp, row.attacks.map((x) => [x.key, x.ran])], ["NET Actions 3/3", "20/20", [["hellbolt", true], ["sword", false], ["deckkrash", false], ["superglue", false]]]);
  let html = plain(render("dive.hbs", ctx));
  assert.ok(html.includes('data-what="program" data-program="sword"') && !html.includes('data-program="hellbolt"'));
  // a new Turn: everything back; See Ya in its Search (5 + 2 + 1d10)
  await DiveOps.newTurn(a);
  dice.next = [12, 1];
  await DiveOps.watcherActs(a, "w:rook", "search");
  assert.deepEqual(formulas(chat.at(-1)), ["1d10 + 7"]);
  // the runner's Flak: the Hellbolt's ATK 0 (5 + 0); their Shield stops its brain damage, and Derezzes
  await a.items.get("flk").update({ "system.isRezzed": true });
  await a.items.get("shd").update({ "system.isRezzed": true });
  dice.next = [12, 1];
  await DiveOps.watcherActs(a, "w:rook", "program", { program: "hellbolt" });
  assert.deepEqual(formulas(chat.at(-1)), ["1d10 + 5"]);
  assert.match(plain(chat.at(-1).content), /Their Flak makes its ATK 0/);
  dice.next = [9];
  await DiveOps.applyStrike(chat.at(-1));
  assert.deepEqual([a.system.derivedStats.hp.value, a.items.get("shd").system.isRezzed], [31, false]);
  assert.match(plain(chat.at(-1).content), /Shield stops it, and Derezzes/);
  // the Sword at a Rezzed Program of theirs (the Flak, the only one): its DEF + 1d10; 2d6 to its REZ, Derezzed at 0
  await DiveOps.newTurn(a);
  dice.next = [12, 2];
  r = await DiveOps.watcherActs(a, "w:rook", "program", { program: "sword" });
  assert.equal(r.won, true);
  assert.deepEqual(formulas(chat.at(-1)), ["1d10 + 6", "1d10 + 0"]);
  dice.next = [8];
  await DiveOps.applyStrike(chat.at(-1));
  assert.deepEqual([a.items.get("flk").system.rez.value, a.items.get("flk").system.isRezzed], [0, false]);
  assert.match(plain(chat.at(-1).content), /Flak takes 8 and Derezzes/);
  // Superglue: stuck for 1d6 Rounds (3: this one and the next two)
  await DiveOps.newTurn(a);
  dice.next = [12, 1];
  await DiveOps.watcherActs(a, "w:rook", "program", { program: "superglue" });
  dice.next = [3];
  await DiveOps.applyStrike(chat.at(-1));
  d = DiveOps.dive(a);
  assert.deepEqual([d.turn.locked, d.glued], [true, 2]);
  await DiveOps.newTurn(a);
  await DiveOps.newTurn(a);
  assert.equal(DiveOps.dive(a).turn.locked, true);
  await DiveOps.newTurn(a);
  assert.equal(DiveOps.dive(a).turn.locked, false);
  // DeckKRASH: an unsafe Jack Out
  dice.next = [12, 1];
  await DiveOps.watcherActs(a, "w:rook", "program", { program: "deckkrash" });
  assert.equal(chat.at(-1).getFlag(MODULE_ID, WATCH_STRIKE).program, "deckkrash");
  await DiveOps.applyStrike(chat.at(-1));
  assert.equal(DiveOps.dive(a), null);
  assert.ok(chat.some((m) => /unsafe Jack Out/.test(plain(m.content))));
  assert.deepEqual([...missingKeys].filter((k) => k.startsWith("NEONHOME.Dive")), []);
});

/* ------------------------------------------ */
/*  The runner's screen and the Architect     */
/* ------------------------------------------ */

test("the runner's screen: the Watchers they know of, where, out or not, what they can do; one they haven't met stays hidden. The Architect saves HP, Programs and an actor", async () => {
  const mook = makeActor({ name: "Saburo", type: "mook", system: { derivedStats: { hp: { value: 25, max: 25 } } } });
  const item = await make(tall("Arasaka: Annex", 3, { watchers: [{ id: "rook", name: "Rook", iface: 5, at: "a1" }, { id: "gull", name: "Gull", iface: 3, at: "a3" }] }));
  const a = runner("Latch", [prog("hb", "Hellbolt", "antipersonnelattacker", { atk: 2, on: true }), prog("sw", "Sword", "antiprogramattacker", { atk: 1, on: true })]);
  asUser(false);
  await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  await DiveOps.move(a, "a1");
  const app = runApp(a);
  let ctx = await Dive.prepare(app, a);
  assert.deepEqual(ctx.dive.knownWatchers.map((w) => [w.key, w.name, w.where, w.out, w.can, w.attacks.map((x) => x.name)]), [["w:rook", "Rook", "floor 1A", false, true, ["Hellbolt"]]]);
  let html = plain(render("dive.hbs", ctx));
  assert.ok(html.includes("Watchers you know of") && html.includes('data-action="diveWatcherHit" data-program="hb"'));
  assert.ok(!html.includes("Gull"), "a Watcher they haven't met");
  // from the button: a Zap
  dice.next = [8, 3];
  await Dive.actions.diveWatcherHit.call(app, null, { dataset: {}, closest: () => ({ dataset: { watcher: "w:rook" } }) });
  assert.match(plain(chat.at(-1).content), /Latch<\/b> hits <b>Rook<\/b> with Zap/);
  // a floor down: Rook isn't on their floor; then out of the NET
  await DiveOps.move(a, "a2");
  ctx = await Dive.prepare(app, a);
  assert.deepEqual([ctx.dive.knownWatchers[0].can, ctx.dive.knownWatchers[0].why], [false, "not on your floor"]);
  asUser(true);
  await DiveOps.hurtWatcher(item, "w:rook", { n: 99 });
  asUser(false);
  ctx = await Dive.prepare(app, a);
  assert.deepEqual([ctx.dive.knownWatchers[0].out, ctx.dive.knownWatchers[0].can], [true, false]);
  html = plain(render("dive.hbs", ctx));
  assert.ok(html.includes("out of the NET") && !html.includes('data-action="diveWatcherRevive"'), "a player can't bring it back");
  asUser(true);
  await DiveOps.jackOut(a, { unsafe: true });
  // the Architect: HP, Programs, an actor; what's not in the form is kept (Rook is still out, its HP 0)
  const field = (vals) => (sel) => {
    const n = /\[name=(\w+)\]/.exec(sel)?.[1];
    if (!(n in vals)) return null;
    const v = vals[n];
    if (Array.isArray(v)) return { value: v[0] ?? "", selectedOptions: v.map((x) => ({ value: x })) };
    return typeof v === "boolean" ? { checked: v, value: v ? "on" : "" } : { value: String(v), checked: false };
  };
  const rows = [
    { id: "rook", name: "Rook", iface: 5, cloak: 0, pathfinder: 0, at: "a1", duty: true, hp: 24, programs: ["armor", "hellbolt"], actor: "" },
    { id: "gull", name: "Gull", iface: 3, cloak: 0, pathfinder: 0, at: "a3", duty: true, hp: 15, programs: [], actor: "" },
    { id: "", name: "", iface: 4, cloak: 0, pathfinder: 0, at: "a2", duty: true, hp: 20, programs: [], actor: mook.uuid }
  ];
  const box = {
    querySelectorAll: (sel) => (sel === "[data-watch-row]" ? rows.map((r) => ({ dataset: { watchRow: r.id }, querySelector: field(r) })) : []),
    querySelector: (sel) => (sel === "[name=watchSysadmin]:checked" ? null : null)
  };
  const archApp = { uiState: { dive: { mode: "architect", arch: item.uuid } }, actor: a, render() {}, act: async (fn) => fn() };
  await Dive.actions.diveWatchersSave.call(archApp, null, { closest: () => box });
  const ws = DiveOps.arch(item).watchers;
  assert.deepEqual(ws.map((w) => [w.name, w.hp.max, w.hp.value, w.programs, w.actor, w.out]), [
    ["Rook", 24, 0, ["armor", "hellbolt"], "", true],
    ["Gull", 15, 15, [], "", false],
    ["Saburo", 20, 20, [], mook.uuid, false]
  ], "Rook keeps its HP and stays out; Gull unhurt takes the new maximum; the new one named after its actor");
  ctx = await Dive.prepare(archApp, a);
  const [rook, , saburo] = ctx.dive.watch.rows;
  assert.deepEqual([rook.out, rook.hpNow, rook.programs.filter((p) => p.selected).map((p) => p.key)], [true, 0, ["armor", "hellbolt"]]);
  assert.deepEqual([saburo.linkedName, saburo.hpNow, saburo.actors.find((x) => x.selected).name], ["Saburo", 25, "Saburo"]);
  html = plain(render("dive.hbs", ctx));
  assert.ok(html.includes('name="programs" multiple') && html.includes('name="actor"') && html.includes("Played from") && html.includes('data-action="diveWatcherRevive"'));
  assert.deepEqual([...missingKeys].filter((k) => k.startsWith("NEONHOME.Dive")), []);
});
