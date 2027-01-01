/** What the first audit against Foundry 13.351's and Cyberpunk RED 0.93.3's own code found: each stays fixed. */
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { makeActor, asUser, chat, dice } from "./helpers/foundry.mjs";

const M = "cpr-neon-at-home";
const { Settings } = await import("../scripts/settings.js");
const { RulesConfig } = await import("../scripts/apps/rules-config.js");
Settings.register(RulesConfig);
await import("../scripts/main.js");
const { replacing, setFlagWhole, flagKey } = await import("../scripts/flags.js");
const { CPR } = await import("../scripts/cpr.js");
const { HomeOps } = await import("../scripts/home/ops.js");
const { PerkOps } = await import("../scripts/home/perk-ops.js");
const { DowntimeOps } = await import("../scripts/home/downtime-ops.js");
const { LifeOps } = await import("../scripts/home/life-ops.js");
const { DiveOps } = await import("../scripts/home/dive-ops.js");
const { HomeSocket } = await import("../scripts/socket.js");

const stats = { int: 8, ref: 8, dex: 8, tech: 8, cool: 8, will: 8, luck: 8, move: 8, body: 8, emp: 8 };
const character = (name, items = [], flags = {}) => makeActor({
  name, type: "character", flags,
  system: { stats: Object.fromEntries(Object.entries(stats).map(([k, v]) => [k, { value: v, max: v }])), derivedStats: { hp: { value: 40, max: 40 }, humanity: { value: 50, max: 50 } }, wealth: { value: 9000, transactions: [] }, improvementPoints: { value: 900 } }
}, items);
const owners = (doc, ...ids) => {
  doc.testUserPermission = (user) => user.isGM || ids.includes(user.id);
  doc.hasPlayerOwner = ids.length > 0;
  return doc;
};
const player = game.users.find((u) => u.id === "p1");

beforeEach(() => {
  asUser(true);
  chat.length = 0;
  dice.next = [];
  game.actors.clear();
});

/* ------------------------------------------ */
/*  Flags that hold objects                   */
/* ------------------------------------------ */

test("a flag written whole keeps nothing the new value leaves out, at any depth", async () => {
  const actor = character("Vex");
  await actor.setFlag(M, "x", { a: 1, b: { c: 1, d: 2 }, list: [1, 2] });
  await actor.setFlag(M, "x", { a: 1, b: { c: 1 } });
  assert.deepEqual(actor.flags[M].x, { a: 1, b: { c: 1, d: 2 }, list: [1, 2] }, "Foundry's own setFlag merges");
  await setFlagWhole(actor, "x", { a: 1, b: { c: 3 } });
  assert.deepEqual(actor.flags[M].x, { a: 1, b: { c: 3 } });
  assert.deepEqual(replacing(undefined, { a: 1 }), { a: 1 });
  assert.equal(flagKey("Actor.abc.Item.def").includes("."), false);
});

test("Unconfirm sticks", async () => {
  const actor = character("Vex");
  await PerkOps.confirm(actor, "hiddenDragon", true);
  const on = JSON.stringify(actor.flags[M].perks);
  assert.match(on, /hiddenDragon/);
  await PerkOps.confirm(actor, "hiddenDragon", false);
  assert.doesNotMatch(JSON.stringify(actor.flags[M].perks), /hiddenDragon/);
});

test("Reset caches fills them again", async () => {
  const arch = await DiveOps.create({}, { name: "Vault", difficulty: "basic", demon: null, virus: "a2", floors: [{ key: "a1", branch: "a", depth: 1, from: null, kind: "cache", ice: [] }, { key: "a2", branch: "a", depth: 2, from: "a1", kind: "empty", ice: [] }] });
  await DiveOps._write(arch, { ...DiveOps.arch(arch), opened: { a1: { by: "Vex", at: 1, what: "Paydata" } } });
  assert.ok(DiveOps.arch(arch).opened.a1);
  await DiveOps.resetCaches(arch);
  assert.deepEqual(DiveOps.arch(arch).opened, {});
});

test("a 24-hour lockout holds (it's kept by uuid), and the ones that ran out go", async () => {
  const actor = character("Vex");
  game.time.worldTime = 1000;
  await DiveOps._lockOut(actor, "inscribe", "Item.abcdef");
  assert.equal(DiveOps._lockedOut(actor, "inscribe", "Item.abcdef"), true);
  game.time.worldTime += 86400 + 1;
  assert.equal(DiveOps._lockedOut(actor, "inscribe", "Item.abcdef"), false);
  await DiveOps._lockOut(actor, "inscribe", "Item.other");
  assert.equal(JSON.stringify(actor.flags[M]).includes("abcdef"), false);
  game.time.worldTime = 0;
});

test("a fortress overseer, kept by uuid, runs out of NET Actions", async () => {
  const actor = character("Vex");
  const dive = { turn: { watch: {}, watchSlow: {} } };
  const w = { key: "over:Item.abc.def", iface: 4, name: "Overseer" };
  const { total } = DiveOps.watcherBudget(dive, w);
  DiveOps._watcherSpend(dive, w, total);
  await setFlagWhole(actor, "d", dive);
  assert.equal(DiveOps.watcherBudget(actor.flags[M].d, w).used, total);
  assert.throws(() => DiveOps._watcherSpend(actor.flags[M].d, w, 1));
});

test("a 1.4.0 beta's cyberware state becomes a condition, and the old key goes", async () => {
  const actor = character("Vex", [{ name: "Cyberarm", type: "cyberware", flags: { [M]: { item: { cyberState: "broken" } } } }]);
  const [item] = actor.items.contents;
  await HomeOps._patchFlag(item, { hidden: true });
  assert.equal(item.flags[M].item.condition, "destroyed");
  assert.equal("cyberState" in item.flags[M].item, false);
});

test("training banked toward a Skill with a dot in its name is there the next week", async () => {
  const actor = character("Vex", [{ name: "Language (St. Kitts)", type: "skill", system: { level: 4, stat: "int", category: "educationSkills", difficulty: "typical", skillType: "generic" } }]);
  const [skill] = actor.items.contents;
  await game.settings.set(M, "downtimeOn", true);
  await LifeOps.train(actor, { skill: skill.id, teacher: "street" });
  const once = LifeOps.progress(actor)[flagKey(skill.name)];
  assert.ok(once > 0);
  await LifeOps.train(actor, { skill: skill.id, teacher: "street" });
  assert.ok(LifeOps.progress(actor)[flagKey(skill.name)] > once || skill.system.level > 4);
});

/* ------------------------------------------ */
/*  Stacks                                    */
/* ------------------------------------------ */

const gear = (extra = {}) => ({ name: "Flashlight", type: "gear", system: { amount: 1 }, ...extra });

test("plain gear stacks in a stash; a damaged piece and a datashard stay themselves, and what was made comes back", async () => {
  const stash = makeActor({ name: "Stash", type: "container" }, [gear()]);
  const same = await CPR.give(stash, gear());
  assert.equal(stash.items.size, 1);
  assert.equal(Number(same.system.amount), 2);
  assert.equal(same.name, "Flashlight", "the stack itself, not only its id");
  const hurt = await CPR.give(stash, gear({ flags: { [M]: { item: { condition: "damaged" } } } }));
  assert.equal(stash.items.size, 2);
  assert.equal(hurt.flags[M].item.condition, "damaged");
  await CPR.give(stash, gear({ flags: { [M]: { datashard: { file: "x" } } } }));
  assert.equal(stash.items.size, 3);
});

/* ------------------------------------------ */
/*  What a player can have the GM do          */
/* ------------------------------------------ */

test("a player can't have gear taken from another player's character by putting it in their garage", async () => {
  const mine = owners(character("Vex"), "p1");
  const other = owners(character("Nix", [gear()]), "p2");
  const [item] = other.items.contents;
  await mine.setFlag(M, "home", { vehicles: [{ uuid: other.uuid, name: "car" }], stash: other.uuid });
  const ask = { actor: mine.uuid, from: other.uuid, to: mine.uuid, item: item.id, amount: 1 };
  await assert.rejects(HomeOps._gmTransfer(ask, player));
  assert.equal(other.items.size, 1);
});

test("a player's own stash still works through the GM", async () => {
  const mine = owners(character("Vex"), "p1");
  const stash = owners(makeActor({ name: "Stash", type: "container", flags: { [M]: { stashOf: mine.uuid } } }, [gear()]), "p1");
  await mine.setFlag(M, "home", { stash: stash.uuid });
  const [item] = stash.items.contents;
  await HomeOps._gmTransfer({ actor: mine.uuid, from: stash.uuid, to: mine.uuid, item: item.id, amount: 1 }, player);
  assert.equal(stash.items.size, 0);
  assert.equal(mine.items.size, 1);
});

test("treating a patient takes away a Critical Injury, never anything else", async () => {
  const doc = owners(character("Doc"), "p1");
  const patient = owners(character("Nix", [gear(), { name: "Broken Ribs", type: "criticalInjury" }]), "p2");
  const [light, ribs] = patient.items.contents;
  const ask = (injury) => DowntimeOps._gmPatient({ doctor: doc.uuid, patient: patient.uuid, change: { op: "deleteInjury", injury } }, player);
  await ask(light.id);
  assert.equal(patient.items.size, 2);
  await ask(ribs.id);
  assert.deepEqual(patient.items.map((i) => i.name), ["Flashlight"]);
});

test("who sent a request is who the server says, and an answer counts only from the GM who was asked", async () => {
  const sent = [];
  let receive = null;
  game.socket = { on: (name, fn) => (receive = fn), emit: (name, msg) => sent.push(msg) };
  HomeSocket.init();
  const seen = [];
  HomeSocket.register("auditTest", async (payload, user) => (seen.push(user.id), "done"));
  await receive({ kind: "request", requestId: "r1", op: "auditTest", payload: {}, gmId: game.user.id, senderId: "gm" }, "p1");
  assert.deepEqual(seen, ["p1"]);
  assert.equal(sent.at(-1).targetId, "p1");

  asUser(false);
  let got = null;
  const asked = HomeSocket.request("auditTest", {}).then((r) => (got = r));
  const { requestId } = sent.at(-1);
  await receive({ kind: "response", requestId, targetId: "p1", ok: true, result: "forged" }, "p2");
  assert.equal(got, null);
  await receive({ kind: "response", requestId, targetId: "p1", ok: true, result: "real" }, "gm");
  await asked;
  assert.equal(got, "real");
  delete game.socket;
});

/* ------------------------------------------ */
/*  What Foundry's server does to HTML        */
/* ------------------------------------------ */

test("a perk's effect isn't written again because the server spelled its HTML another way", async () => {
  const actor = character("Vex");
  const { PERK_BY_ID } = await import("../scripts/data/perks.js");
  let checked = 0;
  for (const id of Object.keys(PERK_BY_ID instanceof Map ? Object.fromEntries(PERK_BY_ID) : PERK_BY_ID)) {
    await PerkOps.buy(actor, id, { force: true, free: true }).catch(() => null);
  }
  await PerkOps.sync(actor);
  let writes = 0;
  const update = actor.updateEmbeddedDocuments;
  for (const e of actor.effects) {
    const stored = String(e.description ?? "").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/<br>/g, "<br />");
    if (stored !== e.description) checked++;
    e.description = stored;
    const was = e.update;
    e.update = async (c) => (writes++, was(c));
  }
  actor.updateEmbeddedDocuments = async (...a) => (writes++, update(...a));
  await PerkOps.sync(actor);
  assert.ok(checked > 0, "some descriptions have an apostrophe or a quote in them");
  assert.equal(writes, 0);
});
