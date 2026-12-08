import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_CARRY_RULES, normalizeCarryRules, classFromName, classFromSP, describeArmor, describeCarry, computeLoadout,
  canInstallUpgrade, armorEffects, wouldFit, poolsThatWontTake
} from "../scripts/data/capacity.js";

const M = "cpr-neon-at-home";
const rules = normalizeCarryRules({});
let n = 0;
const id = () => `i${++n}`;

const armor = (name, { sp = 11, head = false, equipped = "equipped", penalty = 0, list = [], flag } = {}) => ({
  _id: id(), name, type: "armor",
  system: {
    equipped, isBodyLocation: !head, isHeadLocation: head, isShield: false, penalty,
    bodyLocation: { sp: head ? 0 : sp, ablation: 0 }, headLocation: { sp: head ? sp : 0, ablation: 0 },
    installedItems: { list, slots: 3 }
  },
  flags: flag ? { [M]: { item: flag } } : {}
});
const weapon = (name, { weaponType = "heavyPistol", handsReq = 1, equipped = "carried", weaponSkill = "Handgun", list = [] } = {}) => ({
  _id: id(), name, type: "weapon", system: { equipped, weaponType, handsReq, weaponSkill, installedItems: { list } }, flags: {}
});
const ammo = (name, variety = "heavyPistol", amount = 50) => ({ _id: id(), name, type: "ammo", system: { variety, amount }, flags: {} });
const gear = (name, { equipped = "carried", flag } = {}) => ({ _id: id(), name, type: "gear", system: { equipped }, flags: flag ? { [M]: { item: flag } } : {} });
const upgrade = (name, flag, { size = 1, type = "armor" } = {}) => ({ _id: id(), name, type: "itemUpgrade", system: { type, size }, flags: { [M]: { item: flag } } });

test("rules default to the spreadsheet and clamp what the GM enters", () => {
  assert.equal(rules.classes.unarmored.carry, 10);
  assert.equal(rules.classes.metalgear.carry, 42);
  assert.equal(rules.classes.flak.upgrades, 8);
  assert.equal(rules.costs.twoHanded, 3);
  assert.equal(rules.costs.heavy, 4);
  const odd = normalizeCarryRules({ classes: { light: { carry: -4, upgrades: "x" } }, costs: { ammo: 500 } });
  assert.equal(odd.classes.light.carry, 0);
  assert.equal(odd.classes.light.upgrades, 0);
  assert.equal(odd.costs.ammo, 99);
  assert.equal(odd.classes.heavy.carry, DEFAULT_CARRY_RULES.classes.heavy.carry);
});

test("armor class from name, then stopping power", () => {
  assert.equal(classFromName("Light Armorjack (Body)"), "light");
  assert.equal(classFromName("Heavy Armorjack (Head)"), "heavy");
  assert.equal(classFromName("Metalgear (Body)"), "metalgear");
  assert.equal(classFromName("Flak (Body)"), "flak");
  assert.equal(classFromName("Kevlar (Body)"), "unarmored");
  // A Mimic Clothing Kit carries as the Light Armorjack it becomes: 15 carry slots, 4 upgrade slots (Ch03).
  assert.equal(classFromName("Mimic Clothing Kit (Body)"), "light");
  const mimic = describeArmor(armor("Mimic Clothing Kit (Body)", { sp: 11 }), M, rules);
  assert.deepEqual([mimic.cls, mimic.upgradeSlots], ["light", 4]);
  assert.equal(classFromName("Mystery Coat"), "");
  assert.equal(classFromSP(7), "unarmored");
  assert.equal(classFromSP(11), "light");
  assert.equal(classFromSP(12), "medium");
  assert.equal(classFromSP(13), "heavy");
  assert.equal(classFromSP(15), "flak");
  assert.equal(classFromSP(18), "metalgear");
  const flagged = describeArmor(armor("Mystery Coat", { sp: 4, flag: { armorClass: "flak" } }), M, rules);
  assert.equal(flagged.cls, "flak");
  assert.equal(flagged.upgradeSlots, 8);
});

test("slot costs by kind; owned, installed and worn things cost nothing", () => {
  const ctx = { installed: new Set() };
  assert.equal(describeCarry(weapon("Pistol"), M, rules, ctx).cost, 2);
  assert.equal(describeCarry(weapon("Rifle", { weaponType: "assaultRifle", handsReq: 2 }), M, rules, ctx).cost, 3);
  assert.equal(describeCarry(weapon("RPG", { weaponType: "rocketLauncher", handsReq: 2 }), M, rules, ctx).cost, 4);
  assert.equal(describeCarry(weapon("Minigun", { weaponType: "assaultRifle", handsReq: 2, weaponSkill: "Heavy Weapons" }), M, rules, ctx).cost, 4);
  assert.equal(describeCarry(ammo("Rounds"), M, rules, ctx).cost, 1);
  assert.equal(describeCarry(gear("Agent"), M, rules, ctx).cost, 1);
  assert.equal(describeCarry(weapon("Pistol", { equipped: "owned" }), M, rules, ctx).cost, 0);
  assert.equal(describeCarry(armor("Light Armorjack"), M, rules, ctx).cost, 0);
  assert.equal(describeCarry(armor("Light Armorjack", { equipped: "carried" }), M, rules, ctx).cost, 3);
  const scope = { ...upgrade("Scope", {}, { type: "weapon" }) };
  assert.equal(describeCarry(scope, M, rules, { installed: new Set([scope._id]) }).cost, 0);
  const custom = gear("Big Case", { flag: { slots: 5 } });
  assert.equal(describeCarry(custom, M, rules, ctx).cost, 5);
  const ownedCounts = normalizeCarryRules({ ownedCounts: true });
  assert.equal(describeCarry(weapon("Pistol", { equipped: "owned" }), M, ownedCounts, ctx).cost, 2);
});

test("worn body armor sets carry slots", () => {
  const none = computeLoadout([weapon("Pistol")], rules, M);
  assert.equal(none.armorClass, "unarmored");
  assert.equal(none.capacity, 10);
  assert.equal(none.used, 2);
  const heavy = computeLoadout([armor("Heavy Armorjack (Body)", { sp: 13 }), armor("Light Armorjack (Head)", { head: true })], rules, M);
  assert.equal(heavy.armorClass, "heavy");
  assert.equal(heavy.capacity, 25);
  const carried = computeLoadout([armor("Metalgear (Body)", { sp: 18, equipped: "carried" })], rules, M);
  assert.equal(carried.armorClass, "unarmored");
  assert.equal(carried.used, 3);
});

test("bonus pools: holster takes pistols and pistol ammo, bag adds general slots", () => {
  const holster = gear("Shoulder holster", { equipped: "equipped", flag: { carry: { noArmor: true, group: "holster", pools: [{ slots: 4, accepts: "pistol" }, { slots: 2, accepts: "pistolAmmo" }] } } });
  const bag = gear("Carryall Bag", { equipped: "equipped", flag: { carry: { pools: [{ slots: 10, accepts: "any" }] } } });
  const items = [holster, bag, weapon("Pistol A"), weapon("Pistol B"), weapon("Pistol C"), ammo("HP rounds"), ammo("Rifle rounds", "rifle")];
  const l = computeLoadout(items, rules, M);
  assert.equal(l.capacity, 20);
  const pistolPool = l.pools.find((p) => p.accepts === "pistol");
  assert.equal(pistolPool.used, 4);
  assert.equal(l.pools.find((p) => p.accepts === "pistolAmmo").used, 1);
  // third pistol (2) and the rifle rounds (1) go to the general slots
  assert.equal(l.used, 3);
  assert.equal(l.over, false);
});

test("a holster can't be used with armor, and only one per group counts", () => {
  const holsterFlag = { carry: { noArmor: true, group: "holster", pools: [{ slots: 4, accepts: "pistol" }] } };
  const l = computeLoadout([armor("Light Armorjack (Body)"), gear("Holster", { equipped: "equipped", flag: holsterFlag }), weapon("Pistol")], rules, M);
  assert.equal(l.pools.length, 0);
  assert.equal(l.warnings[0].key, "noArmor");
  const two = computeLoadout([gear("H1", { equipped: "equipped", flag: holsterFlag }), gear("H2", { equipped: "equipped", flag: holsterFlag })], rules, M);
  assert.equal(two.pools.length, 1);
  assert.equal(two.warnings[0].key, "group");
});

test("over capacity is flagged and wouldFit checks a change", () => {
  const items = [weapon("R1", { weaponType: "assaultRifle", handsReq: 2 }), weapon("R2", { weaponType: "assaultRifle", handsReq: 2 }), weapon("P1")];
  const l = computeLoadout(items, rules, M);
  assert.equal(l.used, 8);
  assert.equal(l.over, false);
  const extra = weapon("R3", { weaponType: "assaultRifle", handsReq: 2 });
  assert.equal(wouldFit(items, { id: extra._id, data: extra }, rules, M).fits, false);
  const lighter = { ...items[2], system: { ...items[2].system, equipped: "owned" } };
  assert.equal(wouldFit(items, { id: lighter._id, data: lighter }, rules, M).after.used, 6);
});

test("armor upgrades: class, location, requirements and slots", () => {
  const neuro = upgrade("Neuro-port", { upgrade: { key: "neuroport", location: "head", classes: ["flak", "metalgear"] } }, { size: 3 });
  const ai = upgrade("Targeting Link", { upgrade: { key: "targetLink", location: "head", classes: ["flak", "metalgear"], requires: "neuroport" } }, { size: 3 });
  const knife = upgrade("Combat Knife", { upgrade: { key: "combatKnife", location: "body", classes: ["light", "medium", "heavy"] } });
  const helmet = armor("Flak (Head)", { sp: 15, head: true, list: [] });
  const items = [helmet, neuro, ai, knife];
  const l = computeLoadout(items, rules, M);
  const h = l.armors[0];
  assert.equal(h.upgradeSlots, 8);
  assert.equal(canInstallUpgrade(h, ai, M).reason, "requires");
  assert.equal(canInstallUpgrade(h, knife, M).reason, "location");
  assert.equal(canInstallUpgrade(h, neuro, M).ok, true);
  helmet.system.installedItems.list = [neuro._id];
  const h2 = computeLoadout(items, rules, M).armors[0];
  assert.equal(h2.upgradesUsed, 3, "an upgrade takes its own size in slots (Armor & Carrying 2.0)");
  assert.equal(canInstallUpgrade(h2, ai, M).ok, true);
  assert.equal(canInstallUpgrade(h2, neuro, M).reason, "duplicate");
  const light = computeLoadout([armor("Light Armorjack (Body)", { sp: 11 }), knife], rules, M).armors[0];
  const flex = upgrade("Improved Flexibility", { upgrade: { key: "flex", location: "body", classes: ["medium", "heavy"] } }, { size: 3 });
  assert.equal(canInstallUpgrade(light, flex, M).reason, "class");
  const four = [1, 2, 3, 4].map((n) => upgrade(`Pad ${n}`, {}, { size: 5 }));
  const full = { ...light, upgrades: four.map((u) => ({ size: 1, flag: { upgrade: {} } })), upgradesUsed: 4 };
  assert.equal(canInstallUpgrade(light, four[0], M).reason, "slots", "an upgrade bigger than the armor's slots doesn't fit");
  assert.equal(canInstallUpgrade(light, upgrade("Paint", {}, { size: 0 }), M).ok, true, "a free upgrade takes no slot");
  const mid = computeLoadout([armor("Medium Armorjack (Body)", { sp: 12 }), knife], rules, M).armors[0];
  assert.equal(canInstallUpgrade(mid, flex, M).ok, true, "3 of a Medium Armorjack's 5");
  assert.equal(canInstallUpgrade({ ...mid, upgradesUsed: 3 }, flex, M).reason, "slots", "3 more won't fit in the 2 left");
  assert.equal(canInstallUpgrade(full, upgrade("Fifth", {}), M).reason, "slots", "a Light Armorjack has 4");
  assert.equal(canInstallUpgrade(light, upgrade("Scope", {}, { type: "weapon" }), M).reason, "type");
});

test("ammo bag on worn armor adds an ammo-only pool", () => {
  const bag = upgrade("Ammo bag", { upgrade: { key: "ammoBag", location: "body", pools: [{ slots: 2, accepts: "ammo" }] } });
  const jack = armor("Medium Armorjack (Body)", { sp: 12, list: [bag._id] });
  const l = computeLoadout([jack, bag, ammo("A"), ammo("B"), ammo("C")], rules, M);
  assert.equal(l.capacity, 21);
  assert.equal(l.pools[0].used, 2);
  assert.equal(l.used, 1);
});

test("armor effects: penalty relief, stealth, war paint pair", () => {
  const flex = upgrade("Improved Flexibility", { upgrade: { effects: ["reliefDex"] } }, { size: 3 });
  const pad = upgrade("Plate Padding", { upgrade: { effects: ["stealth"] } });
  const paintB = upgrade("War Paint", { upgrade: { effects: ["warPaint"], pair: true } }, { size: 0 });
  const paintH = upgrade("War Paint", { upgrade: { effects: ["warPaint"], pair: true } }, { size: 0 });
  const bodyA = armor("Heavy Armorjack (Body)", { sp: 13, penalty: -2, list: [flex._id, pad._id, paintB._id] });
  const head = armor("Light Armorjack (Head)", { sp: 11, head: true, list: [paintH._id] });
  const fx = armorEffects(computeLoadout([bodyA, head, flex, pad, paintB, paintH], rules, M).armors);
  const keys = Object.fromEntries(fx.changes.map((c) => [c.key, c.value]));
  assert.equal(keys["system.stats.dex.value"], 2);
  assert.equal(keys["system.stats.ref.value"], undefined);
  assert.equal(keys["bonuses.stealth"], 2);
  assert.equal(keys["bonuses.wardrobeAndStyle"], 2);
  // a penalised helmet without relief keeps the penalty
  const badHead = armor("Heavy Armorjack (Head)", { sp: 13, head: true, penalty: -2 });
  const fx2 = armorEffects(computeLoadout([bodyA, badHead, flex, pad, paintB], rules, M).armors);
  assert.equal(fx2.changes.find((c) => c.key === "system.stats.dex.value"), undefined);
  assert.equal(fx2.changes.find((c) => c.key === "bonuses.wardrobeAndStyle"), undefined);
});

test("Neon Hub lifestyle items take no slots, even equipped", () => {
  const kibble = { _id: "kib", name: "Kibble", type: "gear", system: { equipped: "equipped", amount: 1 }, flags: { "cpr-neon-hub": { lifestyle: { category: "lifestyle" } } } };
  const flat = { _id: "apt", name: "Cube Apartment", type: "gear", system: { equipped: "equipped", amount: 1 }, flags: { "cpr-neon-hub": { lifestyle: { category: "housing" } } } };
  const l = computeLoadout([kibble, flat, gear("Agent")], rules, M);
  assert.equal(l.used, 1);
  assert.equal(l.items.find((d) => d.id === "kib").onPerson, false);
});

test("cyberware installed in the body (the actor's own list) takes no slots and doesn't fill gear pools", () => {
  const link = { _id: "neural", name: "Neural Link", type: "cyberware", system: { installedItems: { list: [] } }, flags: {} };
  const bag = upgrade("Gear bag", { upgrade: { pools: [{ slots: 2, accepts: "utility" }] } });
  const jack = armor("Medium Armorjack (Body)", { sp: 12, list: [bag._id] });
  const without = computeLoadout([jack, bag, link], rules, M);
  assert.equal(without.pools[0].used, 1, "seen as loose gear when the actor's list is ignored");
  const l = computeLoadout([jack, bag, link], rules, M, { actorInstalled: ["neural"] });
  assert.equal(l.used, 0);
  assert.equal(l.pools[0].used, 0);
});

test("a gear-only bonus pool doesn't take a pistol, and the pop-up can say why", () => {
  const bag = upgrade("Gear bag", { upgrade: { pools: [{ slots: 2, accepts: "utility" }] } });
  const jack = armor("Medium Armorjack (Body)", { sp: 12, list: [bag._id] });
  const rifles = Array.from({ length: 7 }, (_, i) => weapon(`R${i}`, { weaponType: "assaultRifle", handsReq: 2 }));
  const pistol = weapon("Heavy Pistol");
  const l = computeLoadout([jack, bag, ...rifles, pistol], rules, M);
  assert.equal(l.used, 23);
  assert.equal(l.pools[0].used, 0, "the pistol didn't go in the gear bag");
  assert.deepEqual(poolsThatWontTake(l, pistol._id), [{ name: "Gear bag", free: 2, accepts: "utility" }]);
  const agent = gear("Agent");
  const l2 = computeLoadout([jack, bag, ...rifles, agent], rules, M);
  assert.equal(l2.pools[0].used, 1, "gear goes in the bag");
  assert.deepEqual(poolsThatWontTake(l2, agent._id), []);
});

test("each installed Subdermal Pocket adds 2 slots for gear or a one-handed weapon", () => {
  const pocket = (id) => ({ _id: id, name: "Subdermal Pocket", type: "cyberware", system: { type: "cyberwareExternal", installedItems: { list: [] } }, flags: {} });
  const p1 = pocket("pk1");
  const p2 = pocket("pk2");
  const loose = pocket("pk3");
  const pistol = weapon("Pistol");
  const knife = weapon("Knife", { weaponType: "lightMelee" });
  const rifle = weapon("Rifle", { weaponType: "assaultRifle", handsReq: 2 });
  const agent = gear("Agent");
  const l = computeLoadout([p1, p2, loose, pistol, knife, rifle, agent], rules, M, { actorInstalled: ["pk1", "pk2"] });
  assert.deepEqual(l.pools.map((p) => [p.name, p.slots, p.accepts]), [["Subdermal Pocket", 2, "pocket"], ["Subdermal Pocket 2", 2, "pocket"]]);
  // pistol (2) and knife (2) fill the pockets; the rifle can't go in one; the agent (1) and the loose pocket (1) go general
  assert.equal(l.pools.reduce((n, p) => n + p.used, 0), 4);
  assert.equal(l.items.find((d) => d.id === rifle._id).pool, "general");
  assert.equal(l.used, 5);
  // not installed: no slots
  assert.equal(computeLoadout([loose, pistol], rules, M).pools.length, 0);
  // the GM can change a pocket's slots
  const big = { ...pocket("pk4"), flags: { [M]: { item: { carry: { pools: [{ slots: 4, accepts: "utility" }] } } } } };
  assert.deepEqual(computeLoadout([big], rules, M, { actorInstalled: ["pk4"] }).pools.map((p) => [p.slots, p.accepts]), [[4, "utility"]]);
  // no other cyberware gives slots, even with slots set on it
  const arm = { _id: "arm", name: "Cyberarm", type: "cyberware", system: { installedItems: { list: [] } }, flags: { [M]: { item: { carry: { pools: [{ slots: 4, accepts: "any" }] } } } } };
  const l2 = computeLoadout([arm], rules, M, { actorInstalled: ["arm"] });
  assert.equal(l2.pools.length, 0);
  assert.equal(l2.capacity, 10);
});

test("armor effects aren't added twice when Neon Hub applies them", () => {
  const flex = upgrade("Improved Flexibility", { upgrade: { effects: ["reliefDex"] } }, { size: 3 });
  const pad = upgrade("Plate Padding", { upgrade: { effects: ["stealth"] } });
  pad.effects = [{ name: "Plate Padding", disabled: false, changes: [{ key: "bonuses.stealth", value: "2" }] }];
  const bodyA = armor("Heavy Armorjack (Body)", { sp: 13, penalty: -2, list: [flex._id, pad._id] });
  const armors = computeLoadout([bodyA, flex, pad], rules, M).armors;
  assert.deepEqual(armorEffects(armors, { relief: false }).changes, [], "Neon Hub takes the penalty off; the padding carries its own Stealth");
  assert.equal(armorEffects(armors).changes.length, 1, "without Neon Hub's penalty rule the relief is still ours");
  pad.effects[0].name = "Plate Padding (situational)";
  assert.ok(armorEffects(computeLoadout([bodyA, flex, pad], rules, M).armors, { relief: false }).changes.some((c) => c.key === "bonuses.stealth"), "a tick-box isn't always on");
});

test("a Magnetic Back Holster holds one two-handed weapon at no carry cost", () => {
  const holster = { _id: "holster", name: "Magnetic Back Holster", type: "gear", system: { equipped: "equipped" }, flags: {} };
  const rifle = weapon("Rifle", { weaponType: "assaultRifle", handsReq: 2 });
  const lmg = weapon("HMG", { weaponType: "hmg", handsReq: 2, weaponSkill: "Heavy Weapons" });
  const pistol = weapon("Pistol");
  const bare = computeLoadout([rifle, pistol], rules, M);
  assert.equal(bare.used, 5, "3 for the rifle, 2 for the pistol");
  const one = computeLoadout([holster, rifle, pistol], rules, M);
  assert.equal(one.used, 2, "the rifle rides the holster for nothing");
  assert.deepEqual(one.pools.map((p) => [p.accepts, p.used, p.slots]), [["twoHands", 1, 1]]);
  const two = computeLoadout([holster, rifle, lmg, pistol], rules, M);
  assert.equal(two.used, 5, "it holds one: the dearer gun goes on it, the other is carried");
  const stowed = computeLoadout([{ ...holster, system: { equipped: "carried" } }, rifle], rules, M);
  assert.equal(stowed.pools.length, 0, "only when it's worn");
  const hub = { ...holster, _id: "h2", name: "Kendachi Maglock", flags: { "cpr-neon-hub": { countsAs: "Magnetic Back Holster" } } };
  assert.equal(computeLoadout([hub, rifle], rules, M).used, 0, "a variant counts as one");
});

test("an Armored Trench Coat: SP11 body armor hiding one weapon that isn't concealable for no slots, two with its Upgrade", async () => {
  const { readFileSync } = await import("node:fs");
  // Neon At Home's own, as its compendium carries it
  const ours = JSON.parse(readFileSync(new URL("../packs/_source/carry-gear/armor_armored-trench-coat_YaGtH8EY4hPpYMlT.json", import.meta.url), "utf8"));
  assert.deepEqual([ours.type, ours.system.bodyLocation.sp, ours.system.penalty, ours.system.price.market, ours.flags[M].item.carry.conceals], ["armor", 11, 0, 500, 1]);
  const plain = JSON.parse(readFileSync(new URL("../packs/_source/carry-gear/clothing_trench-coat_q42L7EduJ5MWVFTz.json", import.meta.url), "utf8"));
  assert.deepEqual([plain.type, plain.system.price.market, plain.flags[M].item.carry.conceals], ["clothing", 100, 1], "the plain Trench Coat is as it was");
  const rifle = () => ({ ...weapon("Rifle", { weaponType: "assaultRifle", handsReq: 2 }), system: { equipped: "carried", weaponType: "assaultRifle", handsReq: 2, weaponSkill: "Shoulder Arms", installedItems: { list: [] }, concealable: { concealable: false } } });
  const pistol = { ...weapon("Pistol"), system: { equipped: "carried", weaponType: "heavyPistol", handsReq: 1, weaponSkill: "Handgun", installedItems: { list: [] }, concealable: { concealable: true } } };
  const [r1, r2] = [rifle(), rifle()];
  const mine = { ...ours, _id: "ours", system: { ...ours.system, equipped: "equipped" } };
  let l = computeLoadout([mine, r1, pistol], rules, M);
  assert.equal(l.armorClass, "light", "SP11: Light Armorjack's class");
  assert.equal(l.used, 2, "the rifle is hidden for nothing; the pistol (concealable anyway) is carried");
  assert.deepEqual(l.pools.map((p) => [p.accepts, p.used, p.slots]), [["hidden", 1, 1]]);
  // Neon Hub's: an armor item of that name, with no Neon At Home data
  const hub = armor("Armored Trench Coat", { sp: 11 });
  l = computeLoadout([hub, r1, r2], rules, M);
  assert.equal(l.used, 3, "one hidden, one carried");
  // its Tech Upgrade: a second one hidden (the upgrade itself is sewn in: no slot)
  const tup = { _id: "tup", name: "Armored Trench Coat Upgrade", type: "gear", system: { equipped: "carried" }, flags: {} };
  l = computeLoadout([hub, tup, r1, r2], rules, M);
  assert.equal(l.used, 0, "both hidden");
  assert.deepEqual(l.pools.map((p) => [p.accepts, p.used, p.slots]), [["hidden", 2, 2]]);
  // the upgrade is for the armored coat only
  const coat = { _id: "tc", name: "Trench Coat", type: "gear", system: { equipped: "equipped" }, flags: {} };
  l = computeLoadout([coat, tup, r1, r2], rules, M);
  assert.equal(l.used, 3, "Neon Hub's plain Trench Coat hides one");
  assert.equal(computeLoadout([{ ...hub, system: { ...hub.system, equipped: "carried" } }, r1], rules, M).pools.length, 0, "only worn");
});

test("Neon Hub's shield upgrades only fit a shield, and its worn-armor upgrades never do", () => {
  const hubUp = (name, madeFor) => ({ ...upgrade(name, {}), flags: { "cpr-neon-hub": { upgradeFor: madeFor } } });
  const [hide, carbon] = [hubUp("Armored Hide", "shield"), hubUp("Carbon Plated", "armor")];
  const shield = { _id: "sh", name: "Bulletproof Shield", type: "armor", system: { isShield: true, equipped: "equipped", shieldHitPoints: { value: 10, max: 10 }, installedItems: { list: [], slots: 4 } }, flags: {} };
  const l = computeLoadout([shield, armor("Light Armorjack (Body)", { sp: 11 }), hide, carbon], rules, M);
  const sh = l.armors.find((a) => a.location === "shield");
  const body = l.armors.find((a) => a.location === "body");
  assert.equal(sh.upgradeSlots, 4, "a shield has 4 upgrade slots");
  assert.equal(canInstallUpgrade(sh, hide, M).ok, true);
  assert.equal(canInstallUpgrade(body, hide, M).reason, "location");
  assert.equal(canInstallUpgrade(sh, carbon, M).reason, "location");
  assert.equal(canInstallUpgrade(body, carbon, M).ok, true);
});

test("the Combat Weave line's upper tiers go by armor class, and take 3 slots", () => {
  const hub = (name, classes, size) => ({ ...upgrade(name, {}, { size }), flags: { "cpr-neon-hub": { upgradeFor: "armor", ...(classes ? { armorClasses: classes } : {}) } } });
  const [basic, improved, servo] = [hub("Combat Weave", null, 1), hub("Improved Combat Weave", ["medium", "heavy", "flak"], 3), hub("Servo Combat Weave", ["metalgear"], 4)];
  const worn = (name, sp) => computeLoadout([armor(name, { sp }), basic, improved, servo], rules, M).armors[0];
  const [light, heavy, metal] = [worn("Light Armorjack (Body)", 11), worn("Heavy Armorjack (Body)", 13), worn("Metalgear (Body)", 18)];
  assert.deepEqual([light, heavy, metal].map((a) => canInstallUpgrade(a, basic, M).ok), [true, true, true]);
  assert.deepEqual([light, heavy, metal].map((a) => canInstallUpgrade(a, improved, M).reason), ["class", "", "class"]);
  assert.deepEqual([light, heavy, metal].map((a) => canInstallUpgrade(a, servo, M).reason), ["class", "class", ""]);
  assert.equal(canInstallUpgrade({ ...heavy, upgradesUsed: 4 }, improved, M).reason, "slots", "3 more won't fit in a Heavy Armorjack's last 2");
  assert.equal(canInstallUpgrade({ ...metal, upgradesUsed: 8 }, servo, M).reason, "slots", "Metalgear's 10 slots hold two Servo weaves, not three");
  assert.equal(canInstallUpgrade({ ...metal, upgradesUsed: 4 }, servo, M).ok, true);
});

test("Neon Hub's helmet enhancements only go in a helmet of the right class", () => {
  const hub = (name, where, classes, size = 1) => ({ ...upgrade(name, {}, { size }), flags: { "cpr-neon-hub": { upgradeFor: "armor", armorWhere: where, armorClasses: classes } } });
  const visor = hub("Night Visor", "head", ["light", "medium", "heavy", "flak", "metalgear"], 2);
  const plate = hub("Combat Faceplate", "head", ["heavy", "flak", "metalgear"], 2);
  const boots = hub("Mag Boots", "body", ["flak", "metalgear"]);
  const lamp = hub("Helmet Lamp", "head", ["light"], 0);
  const piece = (name, sp, head) => computeLoadout([armor(name, { sp, head }), visor, plate, boots, lamp], rules, M).armors[0];
  const [lightHelm, flakHelm, flakBody] = [piece("Light Armorjack (Head)", 11, true), piece("Flak (Head)", 15, true), piece("Flak (Body)", 15, false)];
  assert.deepEqual([lightHelm, flakHelm, flakBody].map((a) => canInstallUpgrade(a, visor, M).reason), ["", "", "location"]);
  assert.deepEqual([lightHelm, flakHelm, flakBody].map((a) => canInstallUpgrade(a, plate, M).reason), ["class", "", "location"]);
  assert.deepEqual([lightHelm, flakHelm, flakBody].map((a) => canInstallUpgrade(a, boots, M).reason), ["class", "location", ""], "a Light helmet fails on class first");
  assert.equal(canInstallUpgrade({ ...lightHelm, upgradesUsed: 4 }, lamp, M).ok, true, "a Helmet Lamp takes no slot");
  assert.equal(canInstallUpgrade({ ...lightHelm, upgradesUsed: 3 }, visor, M).reason, "slots");
});
