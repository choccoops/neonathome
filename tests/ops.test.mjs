/**
 * Neon At Home's operations against mock Cyberpunk RED documents: moving things home and back
 * with what's installed in them, the GM's carry rules, armor upgrades and their effect,
 * attachments, the vehicle bay, and Catharsis.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeActor, asUser, dialogs } from "./helpers/foundry.mjs";
import { NEW, SHAPES, seated } from "./helpers/shapes.mjs";

const M = "cpr-neon-at-home";
const { Settings } = await import("../scripts/settings.js");
Settings.register(class {});
const { HomeOps, RuleBlock } = await import("../scripts/home/ops.js");
// These tests run in downtime (the GM's switch: no Neon Hub here); the downtime tests turn it off.
await game.settings.set("cpr-neon-at-home", "downtimeOn", true);
const { HomeStore } = await import("../scripts/home/store.js");
const { CPR } = await import("../scripts/cpr.js");

/** CPR's character sheet reads flags["cyberpunk-red-core"].changes.cats for every change of every effect. */
const assertCprReadable = (actor) => {
  for (const e of actor.effects) assert.equal(CPR.needsEffectFlags(e), false, `${e.name} lacks CPR's change flags`);
};

const mods = () => ({ attackmod: { type: "modifier", value: null }, magazine: { type: "modifier", value: null }, rof: { type: "modifier", value: null }, damage: { type: "modifier", value: null }, slots: { type: "modifier", value: null } });
const rifle = (id, equipped = "carried") => ({ _id: id, name: `Rifle ${id}`, type: "weapon", system: { equipped, weaponType: "assaultRifle", handsReq: 2, installedItems: { list: [], slots: 3, allowed: true, allowedTypes: ["itemUpgrade"] } } });

function setup() {
  const stash = makeActor({ name: "Stash", type: "container" }, [
    rifle("stashRifle0000aa", "owned"),
    { _id: "padding000000aaa", name: "Plate Padding", type: "itemUpgrade", system: { type: "armor", size: 1, modifiers: mods() }, flags: { [M]: { item: { upgrade: { key: "platePadding", location: "body", classes: ["light"], effects: ["stealth"] } } } } }
  ]);
  const actor = makeActor({
    name: "Rook",
    type: "character",
    system: { stats: { body: { value: 6 } }, derivedStats: { humanity: { value: 32, max: 60 } }, externalData: { currentArmorBody: { id: "" } } },
    flags: { [M]: { home: { stash: stash.uuid } } }
  }, [
    { _id: "jack0000000000aa", name: "Light Armorjack (Body)", type: "armor", system: { equipped: "equipped", isBodyLocation: true, penalty: 0, bodyLocation: { sp: 11, ablation: 0 }, headLocation: { sp: 0 }, installedItems: { list: [], slots: 3, allowed: true, allowedTypes: ["itemUpgrade"] } } },
    { _id: "pistol00000000aa", name: "Pistol", type: "weapon", system: { equipped: "carried", weaponType: "heavyPistol", handsReq: 1, installedItems: { list: ["mag0000000000aaa", "ammo000000000aaa"], slots: 3, allowed: true, allowedTypes: ["itemUpgrade", "ammo"] } } },
    { _id: "mag0000000000aaa", name: "Extended Magazine", type: "itemUpgrade", system: { type: "weapon", size: 1, modifiers: mods() } },
    { _id: "ammo000000000aaa", name: "HP Rounds", type: "ammo", system: { variety: "heavyPistol", amount: 30 } },
    { _id: "scope00000000aaa", name: "Scope", type: "itemUpgrade", system: { type: "weapon", size: 1, modifiers: mods() } },
    { _id: "fixed00000000aaa", name: "Welded Grip", type: "itemUpgrade", system: { type: "weapon", size: 1, modifiers: mods() }, flags: { [M]: { item: { attachment: { fixed: true } } } } },
    rifle("rifle000000000aa")
  ]);
  return { actor, stash };
}

test("stowing a weapon moves its attachments with it and leaves the ammo stack", async () => {
  asUser(true);
  const { actor, stash } = setup();
  await HomeOps.stow(actor, "pistol00000000aa");
  assert.equal(actor.items.get("pistol00000000aa"), undefined);
  assert.equal(actor.items.get("mag0000000000aaa"), undefined);
  assert.equal(actor.items.get("ammo000000000aaa").system.amount, 30);
  const pistol = stash.items.find((i) => i.name === "Pistol");
  assert.equal(pistol.system.equipped, "owned");
  const inside = pistol.system.installedItems.list.map((id) => stash.items.get(id).name).sort();
  assert.deepEqual(inside, ["Extended Magazine", "HP Rounds"]);
});

test("carry slots are a hard limit: a pop-up stops it, the GM can carry it anyway", async () => {
  const { actor, stash } = setup();
  // Light Armorjack: 15 slots. Pistol 2 + rifle 3 + ammo 1 + two loose upgrades 2 = 8 used.
  assert.equal(HomeOps.measure(actor).carry.used, 8);
  asUser(false);
  await HomeOps.retrieve(actor, stash.uuid, "stashRifle0000aa");
  assert.equal(HomeOps.measure(actor).carry.used, 11);
  // Two more rifles: the first fits (14 of 15), the second would be 17.
  const more = makeActor({ name: "Locker", type: "container" }, [rifle("r1"), rifle("r2"), rifle("r3")]);
  await HomeOps.updateHome(actor, { stash: more.uuid });
  await HomeOps.retrieve(actor, more.uuid, "r1");
  dialogs.shown.length = 0;
  dialogs.next = "ok";
  await assert.rejects(() => HomeOps.retrieve(actor, more.uuid, "r2"), RuleBlock);
  assert.equal(dialogs.shown.length, 1, "the pop-up said why");
  assert.equal(dialogs.shown[0].buttons.length, 1, "players can't override");
  assert.ok(dialogs.shown[0].content.includes("Rifle r2"), "it names the item");
  assert.ok(more.items.get("r2"), "nothing moved");
  // Equipping something owned past the slots is stopped the same way.
  await HomeOps.retrieve(actor, more.uuid, "r2", null, "owned");
  dialogs.next = "ok";
  await assert.rejects(() => HomeOps.equip(actor, actor.items.find((i) => i.name === "Rifle r2").id, "carried"), RuleBlock);
  // The GM gets a second button and can go over.
  asUser(true);
  dialogs.next = "override";
  await HomeOps.retrieve(actor, more.uuid, "r3");
  assert.equal(dialogs.shown.at(-1).buttons.length, 2);
  assert.equal(more.items.get("r3"), undefined);
  assert.ok(HomeOps.measure(actor).carry.over);
});

test("the pop-up says when a bonus pool has room but won't take the item", async () => {
  asUser(false);
  const { actor } = setup();
  const [bag] = await actor.createEmbeddedDocuments("Item", [{ name: "Gear bag", type: "itemUpgrade", system: { type: "armor", size: 1 }, flags: { [M]: { item: { upgrade: { pools: [{ slots: 2, accepts: "utility" }] } } } } }]);
  actor.items.get("jack0000000000aa").system.installedItems.list.push(bag.id);
  // No loose gear, so the bag stays empty. 15 slots: pistol 2 + rifle 3 + ammo 1 + three more rifles = 15.
  await actor.deleteEmbeddedDocuments("Item", ["scope00000000aaa", "fixed00000000aaa"]);
  await actor.createEmbeddedDocuments("Item", [rifle("x1"), rifle("x2"), rifle("x3")]);
  assert.equal(HomeOps.measure(actor).carry.used, 15);
  const locker = makeActor({ name: "Locker", type: "container" }, [rifle("x4")]);
  await HomeOps.updateHome(actor, { stash: locker.uuid });
  dialogs.shown.length = 0;
  dialogs.next = "ok";
  await assert.rejects(() => HomeOps.retrieve(actor, locker.uuid, "x4"), RuleBlock);
  assert.match(dialogs.shown[0].content, /Gear bag has \d free, but only for Gear \/ utility/);
  asUser(true);
});

test("installing an upgrade from the stash isn't stopped by full slots", async () => {
  asUser(false);
  const { actor, stash } = setup();
  for (let i = 0; i < 3; i++) await actor.createEmbeddedDocuments("Item", [rifle(`full${i}`)]);
  assert.ok(HomeOps.measure(actor).carry.used >= 15);
  dialogs.shown.length = 0;
  await HomeOps.installArmorUpgrade(actor, "jack0000000000aa", "padding000000aaa", stash.uuid);
  assert.equal(dialogs.shown.length, 0);
  assert.equal(actor.items.get("jack0000000000aa").system.installedItems.list.length, 1);
  asUser(true);
});

const crate = (name, weight = 20) => ({ name, type: "gear", system: { equipped: "carried", amount: 1 }, flags: { [M]: { item: { weight } } } });

test("encumbrance: over the weight limit, then over double, then back", async () => {
  asUser(true);
  const { actor } = setup();
  const effect = () => actor.effects.find((e) => e.getFlag(M, "encumbrance"));
  await HomeOps.syncEncumbrance(actor);
  assert.equal(effect(), undefined);
  // BODY 6: limit 18. A 20-unit crate puts them over; a second over double.
  await actor.createEmbeddedDocuments("Item", [crate("Crate")]);
  await HomeOps.syncEncumbrance(actor);
  assert.equal(effect().getFlag(M, "encumbrance"), "half");
  assert.deepEqual(effect().statuses, ["neonhome-encumbered"], "shown as the Encumbered status");
  assert.deepEqual(effect().changes.map((c) => [c.key, c.mode, c.value]), [["system.stats.move.value", 0, `${M}.half`]]);
  assertCprReadable(actor);
  await actor.createEmbeddedDocuments("Item", [crate("Crate 2")]);
  await HomeOps.syncEncumbrance(actor);
  assert.equal(effect().getFlag(M, "encumbrance"), "one");
  assert.deepEqual(effect().statuses, ["neonhome-overloaded"]);
  assert.equal(actor.effects.size, 1, "the old status went");
  for (const i of actor.items.filter((x) => x.name.startsWith("Crate"))) i.system.equipped = "owned";
  await HomeOps.syncEncumbrance(actor);
  assert.equal(effect(), undefined);
});

test("a status placed by hand (token HUD) is the GM's call: no second one is added", async () => {
  const { actor } = setup();
  const [manual] = await actor.createEmbeddedDocuments("ActiveEffect", [{ name: "Encumbered", statuses: ["neonhome-encumbered"], changes: [HomeOps.encumbranceChange("half")], flags: {} }]);
  await actor.createEmbeddedDocuments("Item", [crate("Crate")]);
  await HomeOps.syncEncumbrance(actor);
  assert.equal(actor.effects.size, 1);
  assert.ok(actor.effects.get(manual.id));
});

test("with Condition Lab & Triggler, its condition is applied and removed, with the MOVE penalty added", async () => {
  const { actor } = setup();
  const CLT = "condition-lab-triggler";
  const calls = [];
  game.modules.set(CLT, { active: true });
  game.clt = {
    supported: true,
    getCondition: (name) => ({ Encumbered: { name: "Encumbered", id: "cltEnc" }, Overloaded: { name: "Overloaded", id: "cltOver" } })[name],
    async addCondition(name, a) {
      calls.push(["add", name]);
      const id = this.getCondition(name).id;
      await a.createEmbeddedDocuments("ActiveEffect", [{ name, statuses: [id], changes: [{ key: "bonuses.allActions", mode: 2, value: "-1" }], flags: { [CLT]: { conditionId: id } } }]);
    },
    async removeCondition(name, a) {
      calls.push(["remove", name]);
      for (const e of a.effects.filter((x) => x.name === name)) await e.delete();
    }
  };
  try {
    await actor.createEmbeddedDocuments("Item", [crate("Crate")]);
    await HomeOps.syncEncumbrance(actor);
    const e = actor.effects.find((x) => x.getFlag(M, "encumbrance"));
    assert.equal(e.getFlag(CLT, "conditionId"), "cltEnc");
    assert.deepEqual(e.changes.map((c) => c.key), ["bonuses.allActions", "system.stats.move.value"], "the GM's own changes are kept");
    assertCprReadable(actor);
    assert.deepEqual(e.flags["cyberpunk-red-core"].changes.cats, { 0: "skill", 1: "stat" });
    await actor.createEmbeddedDocuments("Item", [crate("Crate 2")]);
    await HomeOps.syncEncumbrance(actor);
    assert.deepEqual(calls, [["add", "Encumbered"], ["remove", "Encumbered"], ["add", "Overloaded"]]);
    assert.equal(actor.effects.size, 1);
  } finally {
    game.modules.delete(CLT);
    delete game.clt;
  }
});

test("without Condition Lab & Triggler, effects it left behind don't break the check (an inactive scope)", async () => {
  // Foundry's getFlag throws for an inactive module's scope (the mock does too).
  const CLT = "condition-lab-triggler";
  assert.equal(game.modules.get(CLT)?.active, undefined);
  const { actor } = setup();
  // Placed through CLT before it was switched off: someone else's condition, and Neon At Home's own.
  await actor.createEmbeddedDocuments("ActiveEffect", [{ name: "Blinded", statuses: ["cltBlind"], changes: [], flags: { [CLT]: { conditionId: "cltBlind" } } }]);
  await actor.createEmbeddedDocuments("ActiveEffect", [{ name: "Encumbered", statuses: ["cltEnc"], changes: [HomeOps.encumbranceChange("half")], flags: { [CLT]: { conditionId: "cltEnc" }, [M]: { encumbrance: "half" } } }]);
  await actor.createEmbeddedDocuments("Item", [crate("Crate"), crate("Crate 2")]);
  await HomeOps.syncEncumbrance(actor);
  const ours = actor.effects.filter((e) => e.flags[M]?.encumbrance);
  assert.deepEqual(ours.map((e) => [e.flags[M].encumbrance, e.statuses]), [["one", ["neonhome-overloaded"]]], "the old one went, Neon At Home's own status came");
  for (const i of actor.items.filter((x) => x.name.startsWith("Crate"))) i.system.equipped = "owned";
  await HomeOps.syncEncumbrance(actor);
  assert.deepEqual(actor.effects.map((e) => e.name), ["Blinded"]);
});

test("Neon Combat Manager's stand-in game.clt isn't taken for Condition Lab & Triggler", async () => {
  const { actor } = setup();
  game.clt = { neon: true, supported: true, getCondition: () => ({ name: "Encumbered", id: "x" }), addCondition: () => assert.fail("used the stand-in") };
  try {
    await actor.createEmbeddedDocuments("Item", [crate("Crate")]);
    await HomeOps.syncEncumbrance(actor);
    assert.deepEqual(actor.effects.find((e) => e.flags[M]?.encumbrance).statuses, ["neonhome-encumbered"]);
  } finally {
    delete game.clt;
  }
});

/**
 * Neon Combat Manager's Neon Conditions, as far as Neon At Home uses it: registered conditions
 * resolved by id, and effects carrying flags["cpr-neon-combat-manager"].condition and .managed.
 */
function fakeNeonConditions() {
  const NCM = "cpr-neon-combat-manager";
  const defs = new Map();
  const calls = [];
  const conditions = {
    register: (def) => defs.set(def.id, def),
    get: (id) => (defs.has(id) ? { ...defs.get(id), name: game.i18n.localize(defs.get(id).name), rawChanges: structuredClone(defs.get(id).changes) } : null),
    async add(id, actor, options = {}) {
      calls.push(["add", id, options.managed]);
      const c = this.get(id);
      return actor.createEmbeddedDocuments("ActiveEffect", [{
        name: c.name,
        img: c.img,
        statuses: [id],
        changes: options.changes ?? c.rawChanges,
        // Neon Combat Manager writes CPR's bookkeeping for every effect it makes.
        flags: { [NCM]: { condition: id, managed: options.managed }, "cyberpunk-red-core": { changes: CPR.effectFlags(options.changes ?? c.rawChanges) }, ...options.flags }
      }]);
    },
    async remove(id, actor, options = {}) {
      calls.push(["remove", id, options.managed]);
      for (const e of actor.effects.filter((x) => x.flags[NCM]?.condition === id && (!options.managed || x.flags[NCM].managed === options.managed))) await e.delete();
    }
  };
  game.modules.set(NCM, { active: true, api: { conditions } });
  // What main.js does in Neon Combat Manager's registerConditions hook.
  for (const level of ["half", "one"]) conditions.register(HomeOps.encumbranceCondition(level));
  return { NCM, conditions, defs, calls, off: () => game.modules.delete(NCM) };
}

test("with Neon Combat Manager, encumbrance goes through Neon Conditions", async () => {
  const { actor } = setup();
  const ncm = fakeNeonConditions();
  const effect = () => actor.effects.find((e) => e.getFlag(M, "encumbrance"));
  try {
    await actor.createEmbeddedDocuments("Item", [crate("Crate")]);
    await HomeOps.syncEncumbrance(actor);
    assert.equal(effect().getFlag(M, "encumbrance"), "half");
    assert.deepEqual(effect().statuses, ["neonhome-encumbered"]);
    assert.equal(effect().flags[ncm.NCM].managed, M, "managed by Neon At Home");
    assert.deepEqual(effect().changes.map((c) => [c.key, c.mode, c.value]), [["system.stats.move.value", 0, `${M}.half`]]);
    await actor.createEmbeddedDocuments("Item", [crate("Crate 2")]);
    await HomeOps.syncEncumbrance(actor);
    assert.deepEqual(effect().statuses, ["neonhome-overloaded"]);
    assert.equal(actor.effects.size, 1);
    for (const i of actor.items.filter((x) => x.name.startsWith("Crate"))) i.system.equipped = "owned";
    await HomeOps.syncEncumbrance(actor);
    assert.equal(effect(), undefined);
    assert.deepEqual(ncm.calls, [
      ["add", "neonhome-encumbered", M], ["remove", "neonhome-encumbered", M], ["add", "neonhome-overloaded", M], ["remove", "neonhome-overloaded", M]
    ]);
  } finally {
    ncm.off();
  }
});

test("with Neon Combat Manager, the GM's version of the condition keeps its changes and gets the MOVE penalty", async () => {
  const { actor } = setup();
  const ncm = fakeNeonConditions();
  // Edited in Neon Combat Manager's Condition Lab: its own penalty, and the MOVE change gone.
  ncm.defs.get("neonhome-encumbered").changes = [{ key: "bonuses.allActions", value: -1 }];
  try {
    await actor.createEmbeddedDocuments("Item", [crate("Crate")]);
    await HomeOps.syncEncumbrance(actor);
    const e = actor.effects.find((x) => x.getFlag(M, "encumbrance"));
    assert.deepEqual(e.changes.map((c) => [c.key, String(c.value)]), [["bonuses.allActions", "-1"], ["system.stats.move.value", `${M}.half`]]);
  } finally {
    ncm.off();
  }
});

test("with Neon Combat Manager, a Neon Condition placed by hand is the GM's call", async () => {
  const { actor } = setup();
  const ncm = fakeNeonConditions();
  try {
    await ncm.conditions.add("neonhome-overloaded", actor);
    await actor.createEmbeddedDocuments("Item", [crate("Crate")]);
    await HomeOps.syncEncumbrance(actor);
    assert.equal(actor.effects.size, 1);
    assert.equal(actor.effects.contents[0].flags[M], undefined);
  } finally {
    ncm.off();
  }
});

test("Neon Combat Manager comes before Condition Lab & Triggler", async () => {
  const { actor } = setup();
  const ncm = fakeNeonConditions();
  game.modules.set("condition-lab-triggler", { active: true });
  game.clt = { supported: true, getCondition: () => ({ name: "Encumbered", id: "cltEnc" }), addCondition: () => assert.fail("used CLT") };
  try {
    await actor.createEmbeddedDocuments("Item", [crate("Crate")]);
    await HomeOps.syncEncumbrance(actor);
    assert.deepEqual(ncm.calls, [["add", "neonhome-encumbered", M]]);
  } finally {
    ncm.off();
    game.modules.delete("condition-lab-triggler");
    delete game.clt;
  }
});

test("armor upgrades install from the stash, sync the effect and come out", async () => {
  asUser(true);
  const { actor, stash } = setup();
  await HomeOps.installArmorUpgrade(actor, "jack0000000000aa", "padding000000aaa", stash.uuid);
  const jack = actor.items.get("jack0000000000aa");
  assert.equal(jack.system.installedItems.slots, 4, "Light Armorjack gets its 4 upgrade slots");
  assert.equal(jack.system.installedItems.list.length, 1);
  assert.equal(stash.items.get("padding000000aaa"), undefined);
  const effect = actor.effects.find((e) => e.getFlag(M, "loadoutEffect"));
  assert.deepEqual(effect.changes.map((c) => [c.key, c.value]), [["bonuses.stealth", "2"]]);
  await HomeOps.removeArmorUpgrade(actor, "jack0000000000aa", jack.system.installedItems.list[0]);
  assert.equal(actor.effects.size, 0);
});

test("armor upgrades for the wrong class are refused", async () => {
  const { actor } = setup();
  const flex = actor.items;
  await actor.createEmbeddedDocuments("Item", [{ _id: "x", name: "Improved Flexibility", type: "itemUpgrade", system: { type: "armor", size: 3 }, flags: { [M]: { item: { upgrade: { key: "flex", location: "body", classes: ["medium"] } } } } }]);
  const id = flex.find((i) => i.name === "Improved Flexibility").id;
  await assert.rejects(() => HomeOps.installArmorUpgrade(actor, "jack0000000000aa", id), /isn't made for this class/);
});

test("attachments go on, fixed ones stay on, and slots are checked", async () => {
  const { actor } = setup();
  await HomeOps.attach(actor, "rifle000000000aa", "scope00000000aaa");
  await HomeOps.attach(actor, "rifle000000000aa", "fixed00000000aaa");
  const r = actor.items.get("rifle000000000aa");
  assert.deepEqual(r.system.installedItems.list, ["scope00000000aaa", "fixed00000000aaa"]);
  await assert.rejects(() => HomeOps.detach(actor, "rifle000000000aa", "fixed00000000aaa"), RuleBlock);
  await HomeOps.detach(actor, "rifle000000000aa", "scope00000000aaa");
  assert.deepEqual(r.system.installedItems.list, ["fixed00000000aaa"]);
  await assert.rejects(() => HomeOps.attach(actor, "pistol00000000aa", "fixed00000000aaa"), /attached to something else/);
});

test("the Weaponbench asks Neon Hub before a Range Table Modification goes in", async () => {
  const { actor } = setup();
  const asked = [];
  game.modules.set("cpr-neon-hub", { active: true, api: { items: { rangeMods: { check: (w, u) => (asked.push([w.id, u.id]), u.id === "scope00000000aaa" ? "Scope doesn't fit." : null) } } } });
  try {
    await assert.rejects(() => HomeOps.attach(actor, "rifle000000000aa", "scope00000000aaa"), (err) => err instanceof RuleBlock && /doesn't fit/.test(err.message));
    assert.deepEqual(actor.items.get("rifle000000000aa").system.installedItems.list, [], "nothing went in");
    await HomeOps.attach(actor, "rifle000000000aa", "fixed00000000aaa");
    assert.deepEqual(actor.items.get("rifle000000000aa").system.installedItems.list, ["fixed00000000aaa"]);
    assert.deepEqual(asked, [["rifle000000000aa", "scope00000000aaa"], ["rifle000000000aa", "fixed00000000aaa"]]);
  } finally {
    game.modules.delete("cpr-neon-hub");
  }
});

for (const shape of SHAPES) {
  test(`${shape}: vehicles: add, park, swap and pick a ride`, async () => {
    const { actor } = setup();
    const a = makeActor({ name: "Car A", type: "character", flags: seated(shape, [{ id: "d", name: "Driver", kind: "driver" }]) });
    const b = makeActor({ name: "Car B", type: "character", flags: seated(shape, [{ id: "d", name: "Driver", kind: "driver" }]) });
    await HomeOps.updateHome(actor, { bayOverride: 1 });
    await HomeOps.addVehicle(actor, a.uuid);
    await HomeOps.addVehicle(actor, b.uuid);
    let home = HomeStore.home(actor);
    assert.equal(home.vehicles.find((v) => v.uuid === a.uuid).bay, 0);
    assert.equal(home.vehicles.find((v) => v.uuid === b.uuid).bay, null);
    await HomeOps.park(actor, b.uuid, 0);
    home = HomeStore.home(actor);
    assert.equal(home.vehicles.find((v) => v.uuid === b.uuid).bay, 0);
    assert.equal(home.vehicles.find((v) => v.uuid === a.uuid).bay, null);
    await HomeOps.setActive(actor, a.uuid);
    assert.equal(HomeStore.home(actor).vehicles.find((v) => v.uuid === a.uuid).active, true);
    await assert.rejects(() => HomeOps.addVehicle(actor, actor.uuid), /isn't a vehicle/);
  });
}

test("a vehicle on loan from its driving seat isn't offered for the borrower's garage", async () => {
  const { actor } = setup();
  const car = makeActor({ name: "Loaner", type: "mook", flags: seated(NEW, [{ id: "d", name: "Driver", kind: "driver" }]) });
  const offered = () => HomeStore.candidateVehicles(actor).some((a) => a.uuid === car.uuid);
  car.flags[NEW].loans = { p1: { given: 3, before: null } };
  asUser(false);
  try {
    assert.equal(offered(), false);
    await assert.rejects(() => HomeOps.addVehicle(actor, car.uuid), /only yours while you're seated/);
    delete car.flags[NEW].loans;
    assert.equal(offered(), true, "their own is");
  } finally {
    asUser(true);
  }
  car.flags[NEW].loans = { p1: { given: 3, before: null } };
  assert.equal(offered(), true, "a GM may");
});

test("Catharsis: gained falling into a tier, then takes the next loss", async () => {
  asUser(true);
  const { actor } = setup();
  // 32 -> 25: into EMP 2, +8 Catharsis.
  actor.system.derivedStats.humanity.value = 25;
  await HomeOps.onHumanityChanged(actor, 32);
  let p = HomeStore.psyche(actor);
  assert.equal(p.catharsis, 8);
  assert.equal(p.lastTier, 1);
  // 25 -> 20: the buffer takes all 5.
  actor.system.derivedStats.humanity.value = 20;
  await HomeOps.onHumanityChanged(actor, 25);
  p = HomeStore.psyche(actor);
  assert.equal(actor.system.derivedStats.humanity.value, 25);
  assert.equal(p.catharsis, 3);
  // 25 -> 15: 3 absorbed, 7 lost -> 18, into EMP 1: +10.
  actor.system.derivedStats.humanity.value = 15;
  await HomeOps.onHumanityChanged(actor, 25);
  p = HomeStore.psyche(actor);
  assert.equal(actor.system.derivedStats.humanity.value, 18);
  assert.equal(p.catharsis, 10);
  assert.equal(p.deepest, 2);
});

test("Inspiration: spending one restores 2 LUCK", async () => {
  const { actor } = setup();
  actor.system.stats.luck = { value: 2, max: 7 };
  await HomeOps.updatePsyche(actor, (p) => {
    p.inspiration = 1;
  });
  await HomeOps.spendInspiration(actor, "luck");
  assert.equal(actor.system.stats.luck.value, 4);
  await assert.rejects(() => HomeOps.spendInspiration(actor, "luck"), RuleBlock);
});

test("Give Inspiration: the GM gives each character one, in one chat card; nobody selected is a RuleBlock", async () => {
  const { actor } = setup();
  const wasGM = game.user.isGM;
  game.user.isGM = true;
  try {
    const who = await HomeOps.giveInspiration([actor, actor, { type: "mook" }]);
    assert.equal(who.length, 1, "characters only, each once");
    assert.equal(HomeStore.psyche(actor).inspiration, 1);
    await HomeOps.giveInspiration(actor, 2);
    assert.equal(HomeStore.psyche(actor).inspiration, 3);
    await HomeOps.giveInspiration(actor, -5);
    assert.equal(HomeStore.psyche(actor).inspiration, 0, "never below zero");
    await assert.rejects(() => HomeOps.giveInspiration([]), RuleBlock);
    game.user.isGM = false;
    await assert.rejects(() => HomeOps.giveInspiration(actor), RuleBlock);
  } finally {
    game.user.isGM = wasGM;
  }
});

test("the token-HUD status carries CPR's change flags, and broken effects from 1.2.0-1.3.0 are repaired", async () => {
  const status = HomeOps.encumbranceStatus("half");
  assert.deepEqual(status.flags["cyberpunk-red-core"].changes.cats, { 0: "stat" });
  const { actor } = setup();
  // what CLT + 1.3.0 left behind: our change on an effect without CPR's flags
  await actor.createEmbeddedDocuments("ActiveEffect", [{ name: "Encumbered", changes: [HomeOps.encumbranceChange("half")], flags: { "condition-lab-triggler": { conditionId: "x" } } }]);
  // someone else's effect without flags is left alone
  await actor.createEmbeddedDocuments("ActiveEffect", [{ name: "Other", changes: [{ key: "bonuses.stealth", value: "1" }], flags: {} }]);
  await HomeOps.repairEffects();
  const fixed = actor.effects.find((e) => e.name === "Encumbered");
  assert.equal(CPR.needsEffectFlags(fixed), false);
  assert.equal(CPR.needsEffectFlags(actor.effects.find((e) => e.name === "Other")), true);
});

test("EMP'd cyberware switches off its effects and its options', and they come back when it's fixed", async () => {
  const actor = makeActor({ name: "Chrome", type: "character", system: { installedItems: { list: ["arm"] } } }, [
    { _id: "arm", name: "Cyberarm", type: "cyberware", system: { type: "cyberArm", isFoundational: true, installedItems: { list: ["grip"], slots: 4 } }, effects: [{ _id: "e1", name: "Arm", changes: [{ key: "bonuses.athletics", value: "1" }] }] },
    { _id: "grip", name: "Grip Foot", type: "cyberware", system: { type: "cyberArm", installedItems: { list: [] } }, effects: [{ _id: "e2", name: "Grip", changes: [{ key: "bonuses.athletics", value: "1" }] }, { _id: "e3", name: "Off already", disabled: true }] }
  ]);
  await HomeOps.setEmp(actor, "arm", true);
  assert.equal(actor.items.get("arm").getFlag(M, "item").emp, true);
  assert.equal(actor.items.get("arm").effects.get("e1").disabled, true);
  assert.equal(actor.items.get("grip").effects.get("e2").disabled, true, "what's installed in it goes offline too");
  await HomeOps.setEmp(actor, "arm", false);
  assert.equal(actor.items.get("arm").effects.get("e1").disabled, false);
  assert.equal(actor.items.get("grip").effects.get("e2").disabled, false);
  assert.equal(actor.items.get("grip").effects.get("e3").disabled, true, "an effect someone else switched off stays off");
});

test("only the GM changes whether gear works", async () => {
  const actor = makeActor({ name: "Chrome", type: "character", system: { installedItems: { list: ["link"] } } }, [
    { _id: "link", name: "Neural Link", type: "cyberware", system: { type: "neuralWare", isFoundational: true, installedItems: { list: [] } } }
  ]);
  asUser(false);
  await assert.rejects(HomeOps.setEmp(actor, "link", true), RuleBlock);
  await assert.rejects(HomeOps.setCondition(actor, "link", "destroyed"), RuleBlock);
  assert.equal(actor.items.get("link").getFlag(M, "item"), undefined);
  asUser(true);
  await HomeOps.setEmp(actor, "link", true);
  assert.equal(actor.items.get("link").getFlag(M, "item").emp, true);
});

test("an offline cyberarm or cyberleg is a Dismembered Arm / Leg until it works again", async () => {
  asUser(true);
  const actor = makeActor({ name: "Chrome", type: "character", system: { installedItems: { list: ["armR", "armL", "legR", "meatLeg"] } } }, [
    { _id: "armR", name: "Cyberarm", type: "cyberware", system: { type: "cyberArm", isFoundational: true, installedItems: { list: ["gun"], slots: 4 } } },
    { _id: "gun", name: "Popup Gun", type: "cyberware", system: { type: "cyberArm", installedItems: { list: [] } } },
    { _id: "armL", name: "Cyberarm", type: "cyberware", system: { type: "cyberArm", isFoundational: true, installedItems: { list: [], slots: 4 } } },
    { _id: "legR", name: "Cyberleg", type: "cyberware", system: { type: "cyberLeg", isFoundational: true, installedItems: { list: [], slots: 3 } } },
    { _id: "meatLeg", name: "Meat Leg", type: "cyberware", system: { type: "cyberLeg", isFoundational: true, installedItems: { list: [], slots: 3 } } }
  ]);
  const injuries = () => actor.items.filter((i) => i.type === "criticalInjury");

  // An EMP'd gun in a working arm isn't a lost arm.
  await HomeOps.setEmp(actor, "gun", true);
  assert.equal(injuries().length, 0);
  assert.equal(HomeOps.offlineState(actor, "gun"), "emp");
  assert.equal(HomeOps.offlineState(actor, "armR"), "");
  // A Damaged arm still works: no lost arm.
  await HomeOps.setCondition(actor, "armR", "damaged");
  assert.equal(injuries().length, 0);

  // The left arm (the second one) is EMP'd: CPR's Dismembered Arm, on the left, without the Death Save.
  await HomeOps.setEmp(actor, "armL", true);
  let [arm] = injuries();
  assert.equal(arm.name, "Dismembered Arm (EMP'd Cyberarm)");
  assert.equal(arm.getFlag(M, "cyberLimb"), "armL");
  assert.equal(arm.getFlag(M, "side"), "L");
  assert.equal(arm.system.deathSaveIncrease, false);
  assert.match(arm.system.description.value, /Arm removed/);

  // Destroyed as well as EMP'd: the injury follows the worse; a destroyed meat leg is no lost leg, a cyberleg is.
  await HomeOps.setCondition(actor, "armL", "destroyed");
  await HomeOps.setCondition(actor, "meatLeg", "destroyed");
  await HomeOps.setCondition(actor, "legR", "dbr");
  assert.deepEqual(injuries().map((i) => i.name).sort(), ["Dismembered Arm (Destroyed Cyberarm)", "Dismembered Leg (Cyberleg Destroyed Beyond Repair)"]);
  const leg = injuries().find((i) => i.getFlag(M, "cyberLimb") === "legR");
  assert.equal(leg.getFlag(M, "side"), "R");
  assert.equal(leg.effects.contents?.[0]?.changes?.[0]?.value ?? [...leg.effects][0].changes[0].value, "-6", "with its -6 MOVE");
  assertCprReadable(actor);

  // Repaired, but still EMP'd: back to the EMP injury. Back online too: gone. Uninstalled: gone too.
  await HomeOps.setCondition(actor, "armL", "");
  assert.equal(injuries().find((i) => i.getFlag(M, "cyberLimb") === "armL").name, "Dismembered Arm (EMP'd Cyberarm)");
  await HomeOps.setEmp(actor, "armL", false);
  assert.deepEqual(injuries().map((i) => i.getFlag(M, "cyberLimb")), ["legR"]);
  actor.system.installedItems.list = ["armR", "armL", "meatLeg"];
  await HomeOps.syncCyberLimbs(actor);
  assert.equal(injuries().length, 0);
});

test("the Dismembered injury comes from CPR's compendium when it's there", async () => {
  asUser(true);
  const fromPack = { name: "Dismembered Leg", type: "criticalInjury", img: "pack.svg", system: { deathSaveIncrease: true, description: { value: "<p>From the pack.</p>" } }, effects: [] };
  game.packs = new Map([["cyberpunk-red-core.core_critical-injuries-body", { getDocument: async (id) => (id === "vRhxMWgOHYROHeHm" ? { toObject: () => structuredClone({ _id: id, ...fromPack }) } : null) }]]);
  try {
    const actor = makeActor({ name: "Chrome", type: "character", system: { installedItems: { list: ["leg"] } } }, [
      { _id: "leg", name: "Cyberleg", type: "cyberware", system: { type: "cyberLeg", isFoundational: true, installedItems: { list: [], slots: 3 } } }
    ]);
    await HomeOps.setEmp(actor, "leg", true);
    const [injury] = actor.items.filter((i) => i.type === "criticalInjury");
    assert.equal(injury.img, "pack.svg");
    assert.equal(injury.name, "Dismembered Leg (EMP'd Cyberleg)");
    assert.equal(injury.system.deathSaveIncrease, false, "an offline limb doesn't bleed");
    assert.match(injury.system.description.value, /From the pack/);
  } finally {
    delete game.packs;
  }
});
