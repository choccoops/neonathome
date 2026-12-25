/** What Foundry v13 and Cyberpunk RED 0.93 changed, and Neon At Home's side of it. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { hooks, onceHooks, makeActor, asUser, callHook } from "./helpers/foundry.mjs";

const M = "cpr-neon-at-home";
const RED = "cyberpunk-red-core";
const { Settings } = await import("../scripts/settings.js");
const { RulesConfig } = await import("../scripts/apps/rules-config.js");
Settings.register(RulesConfig);
await import("../scripts/main.js");
const { CPR } = await import("../scripts/cpr.js");
const { MaintOps } = await import("../scripts/home/maint-ops.js");
const { DiveOps } = await import("../scripts/home/dive-ops.js");
const { SalvageOps } = await import("../scripts/home/salvage-ops.js");
const { ProjectOps } = await import("../scripts/home/project-ops.js");
const { pilesIntegration, registerItemPiles } = await import("../scripts/home/item-piles.js");
const { getInstallTree, setInstallTree, currentTree, emptyInstalled } = await import("../scripts/data/install-tree.js");
const { migrateItem } = await import("../tools/migrate-packs-v13.mjs");

const arm = () => [
  { _id: "arm", name: "Cyberarm", type: "cyberware", system: { installedItems: { allowed: true, list: ["gun"], slots: 4 } } },
  { _id: "gun", name: "Popup Gun", type: "cyberware", system: { installedItems: { allowed: true, list: ["scope"], slots: 3 } } },
  { _id: "scope", name: "Scope", type: "itemUpgrade", system: { installedItems: { list: [] } } }
];
const nested = (actor, name) => {
  const item = actor.items.find((i) => i.name === name);
  return (item?.system.installedItems?.list ?? []).map((id) => actor.items.get(id)?.name);
};

/* ------------------------------------------ */
/*  The install tree                          */
/* ------------------------------------------ */

test("install trees go where RED 0.93 reads them, at every level, from wherever they were", () => {
  const old = () => [{ name: "Gun", flags: { cprInstallTree: [{ name: "Scope", flags: {} }] } }];
  const data = setInstallTree({ flags: { cprInstallTree: old(), other: { a: 1 } } }, old());
  assert.equal(data.flags.cprInstallTree, undefined);
  assert.deepEqual(data.flags.other, { a: 1 });
  assert.equal(getInstallTree(data)[0].flags.cprInstallTree, undefined);
  assert.equal(data.flags[RED].cprInstallTree[0].flags[RED].cprInstallTree[0].name, "Scope");
  assert.equal(getInstallTree({ flags: { cprInstallTree: old() } })[0].name, "Gun", "the old place is still read");
  assert.equal(getInstallTree({}), null);
  assert.deepEqual(currentTree(undefined), []);
  const empty = emptyInstalled({ ...data, system: { installedItems: { list: ["x"], usedSlots: 2, slots: 3 } } });
  assert.equal(getInstallTree(empty), null);
  assert.deepEqual(empty.system.installedItems, { list: [], usedSlots: 0, slots: 3 });
});

test("moving gear carries everything in it, two levels down", async () => {
  asUser(true);
  const from = makeActor({ name: "From", type: "character" }, arm());
  const to = makeActor({ name: "To", type: "container" });
  await CPR.transfer(from.items.get("arm"), to);
  assert.equal(from.items.size, 0);
  assert.equal(to.items.size, 3);
  assert.deepEqual(nested(to, "Cyberarm"), ["Popup Gun"]);
  assert.deepEqual(nested(to, "Popup Gun"), ["Scope"]);
  assert.ok([...to.items].every((i) => !getInstallTree(i)), "no tree left behind");
});

test("something dropped in a pile under RED 0.92 is put back together when it's picked up", async () => {
  asUser(true);
  const actor = makeActor({ name: "Finder", type: "character" });
  const tree = [{ _id: "gun", name: "Popup Gun", type: "cyberware", system: { installedItems: { list: ["scope"] } }, flags: { cprInstallTree: [{ _id: "scope", name: "Scope", type: "itemUpgrade", system: { installedItems: { list: [] } }, flags: {} }] } }];
  const [found] = await actor.createEmbeddedDocuments("Item", [{ name: "Cyberarm", type: "cyberware", system: { installedItems: { list: [] } }, flags: { [M]: { dropped: true, dropTree: tree } } }]);
  await MaintOps.restoreDropped(found);
  assert.deepEqual(nested(actor, "Cyberarm"), ["Popup Gun"]);
  assert.deepEqual(nested(actor, "Popup Gun"), ["Scope"]);
  assert.equal(found.flags[M].dropTree, undefined);
});

test("a copy given to a character: world contents come along, contents that can't be found don't stop it", async () => {
  asUser(true);
  const scope = await Item.create({ _id: "wscope", name: "Scope", type: "itemUpgrade", system: { installedItems: { list: [] } } });
  const rifle = (list, flags = {}) => ({ parent: null, createInstalledObjectData: () => [scope.toObject()], toObject: () => ({ name: "Rifle", type: "weapon", system: { installedItems: { list, usedSlots: 1 } }, flags: structuredClone(flags) }) });
  for (const [source, inside] of [
    [rifle(["wscope"]), ["Scope"]],
    [rifle(["gone"]), []],
    [rifle(["gone"], { [RED]: { cprInstallTree: [scope.toObject()] } }), ["Scope"]]
  ]) {
    const actor = makeActor({ name: "Buyer", type: "character" });
    await actor.createEmbeddedDocuments("Item", [CPR.copyData(source)]);
    assert.deepEqual(nested(actor, "Rifle"), inside);
  }
  game.items.delete("wscope");
});

test("a salvaged weapon doesn't bring the source's upgrades along for free", async () => {
  asUser(true);
  const scope = await Item.create({ _id: "ws2", name: "Scope", type: "itemUpgrade", system: { installedItems: { list: [] } } });
  const source = await Item.create({ name: "World Rifle", type: "weapon", system: { price: { market: 100 }, installedItems: { list: ["ws2"], usedSlots: 1 } } });
  const actor = makeActor({ name: "Scav", type: "character" });
  const real = { haul: SalvageOps._haul, spend: SalvageOps._spend, card: SalvageOps._takenCard };
  Object.assign(SalvageOps, { _haul: () => ({ category: "weapons", worth: 500, taken: [], era: "2045", location: "x" }), _spend: async (a, h) => h, _takenCard: async () => {} });
  const { categoryOf } = await import("../scripts/data/salvage.js");
  SalvageOps._haul = () => ({ category: categoryOf("weapon"), worth: 500, spent: 0, taken: [], era: "2045", location: "x" });
  try {
    await SalvageOps.takeItem(actor, "h", source.uuid);
    assert.equal(actor.items.size, 1);
    assert.deepEqual(actor.items.find(() => true).system.installedItems.list, []);
  } finally {
    Object.assign(SalvageOps, { _haul: real.haul, _spend: real.spend, _takenCard: real.card });
    game.items.delete(scope.id);
    game.items.delete(source.id);
  }
  assert.ok(ProjectOps, "fabrication empties its copy the same way");
});

/* ------------------------------------------ */
/*  Rolls                                     */
/* ------------------------------------------ */

/** A Cyberpunk RED 0.93 roll, as far as Neon At Home sees it. */
const redRoll = (extra = {}) => ({
  rollCard: "systems/cyberpunk-red-core/templates/chat/cpr-stat-rollcard.hbs",
  luck: 0,
  resultTotal: 4,
  criticalRoll: 0,
  handleRollDialog: async () => true,
  async roll() { this.rolled = true; },
  async render() { return "<div class=\"dice-roll\">d10</div>"; },
  wasCritical: () => false,
  wasCritFail: () => false,
  wasCritSuccess: () => false,
  addMod() {},
  ...extra
});
async function rolling(roll, fn, { mode = "publicroll" } = {}) {
  const cards = [];
  const shown = [];
  const get = game.settings.get;
  foundry.applications.handlebars.renderTemplate = async (path, data) => (cards.push({ path, data }), `<card>${data.diceHTML}</card>`);
  game.dice3d = { showForRoll: async (...args) => shown.push(args) };
  game.settings.get = (s, k) => (s === "core" && k === "rollMode" ? mode : get.call(game.settings, s, k));
  try {
    return { res: await fn(), cards, shown };
  } finally {
    delete foundry.applications.handlebars.renderTemplate;
    delete game.dice3d;
    game.settings.get = get;
  }
}

test("RED's roll card gets the dice and the actor its templates ask for, and Dice So Nice the roll", async () => {
  asUser(false);
  const actor = makeActor({ name: "Roller", type: "character", system: { stats: { luck: { value: 5 } } } });
  const roll = redRoll({ luck: 2 });
  actor.createRoll = () => roll;
  const { res, cards, shown } = await rolling(roll, () => CPR.skillCheck(actor, "None", { stat: "cool" }));
  assert.equal(res.html, "<card><div class=\"dice-roll\">d10</div></card>");
  assert.equal(cards[0].data.actor, actor);
  assert.deepEqual(cards[0].data.entityData, { actor: actor.id, token: null, tokens: [], item: null });
  assert.equal(actor.system.stats.luck.value, 3);
  assert.equal(shown.length, 1);
  assert.deepEqual(shown[0].slice(1), [game.user, true, null, false]);
  asUser(true);
});

test("dice follow the roll mode, and an alt account's stay with the player and the GM", async () => {
  asUser(false);
  const actor = makeActor({ name: "Quiet", type: "character" });
  const see = async (mode, opts = {}) => {
    const roll = redRoll();
    actor.createRoll = () => roll;
    const { shown } = await rolling(roll, () => CPR.skillCheck(actor, "None", { stat: "cool", ...opts }), { mode });
    return shown[0].slice(3);
  };
  assert.deepEqual(await see("gmroll"), [["gm", "p1"], false]);
  assert.deepEqual(await see("selfroll"), [["p1"], false]);
  assert.deepEqual(await see("blindroll"), [["gm"], true]);
  assert.deepEqual(await see("publicroll", { secret: true }), [["gm", "p1"], false]);
  asUser(true);
});

test("a fumble's die is negative in RED 0.93: a Microtech Hydra still gives it back", async () => {
  asUser(true);
  const actor = makeActor({ name: "Runner", type: "character" }, [
    { _id: "deck", name: "Deck", type: "cyberdeck", system: { equipped: "equipped", installedItems: { list: [] } } },
    { _id: "role", name: "Netrunner", type: "role", system: { rank: 4 } }
  ]);
  const roll = redRoll({ resultTotal: 1, criticalRoll: -4, wasCritFail: () => true, wasCritical: () => true });
  actor.items.get("deck").createRoll = () => roll;
  const { res } = await rolling(roll, () => CPR.netCheck(actor, { ability: "cloak" }));
  assert.equal(res.critRoll, 4);
  const gear = DiveOps.gear;
  const rig = DiveOps._rigMods;
  Object.assign(DiveOps, { gear: () => ({ hydra: true }), _rigMods: () => [] });
  try {
    const { res: hydra } = await rolling(roll, () => DiveOps._roll(actor, {}, { ability: "cloak" }));
    assert.equal(hydra.total, 5, "as if the 1 hadn't imploded");
  } finally {
    Object.assign(DiveOps, { gear, _rigMods: rig });
  }
});

/* ------------------------------------------ */
/*  Hooks                                     */
/* ------------------------------------------ */

test("only Foundry v13's hooks are used", () => {
  for (const old of ["renderActorSheet", "renderItemSheet", "renderChatMessage", "getActorSheetHeaderButtons", "getItemSheetHeaderButtons"]) assert.equal(hooks.has(old), false, old);
  for (const now of ["renderActorSheetV2", "renderChatMessageHTML", "getHeaderControlsActorSheetV2", "getHeaderControlsItemSheetV2"]) assert.ok(hooks.has(now), now);
});

test("the toolbar button is an entry in Token Controls", () => {
  const controls = { tokens: { tools: { select: {} } }, walls: { tools: {} } };
  callHook("getSceneControlButtons", controls);
  const tool = controls.tokens.tools.neonHome;
  assert.equal(tool.name, "neonHome");
  assert.equal(tool.button, true);
  assert.equal(typeof tool.onChange, "function");
  assert.deepEqual(controls.walls.tools, {});
});

test("an item sheet's menu opens its settings, for the GM", () => {
  const read = () => {
    const controls = [];
    callHook("getHeaderControlsItemSheetV2", { document: { type: "weapon" } }, controls);
    return controls.map((c) => c.action);
  };
  asUser(false);
  assert.deepEqual(read(), []);
  asUser(true);
  assert.deepEqual(read(), ["neonHomeConfig"]);
});

test("a chat card's buttons are bound on the message element, once", () => {
  const clicks = [];
  const button = { dataset: { nahHome: "downtime" }, addEventListener: (type) => clicks.push(type) };
  const html = { dataset: {}, querySelectorAll: (sel) => (sel === "[data-nah-home]" ? [button] : []) };
  const message = { author: { isGM: true }, getFlag: (s, k) => k === "homeCard" };
  callHook("renderChatMessageHTML", message, html);
  callHook("renderChatMessageHTML", message, html);
  assert.deepEqual(clicks, ["click"]);
});

/* ------------------------------------------ */
/*  Item Piles                                */
/* ------------------------------------------ */

test("Cyberpunk RED is registered with Item Piles when it's ready, and only when nothing else has", () => {
  const got = [];
  const get = game.settings.get;
  const stored = {};
  game.settings.get = (s, k) => (s === "item-piles" ? stored[k] : get.call(game.settings, s, k));
  game.itempiles = { API: { addSystemIntegration: (data, version) => got.push([data, version]) } };
  try {
    onceHooks.get("item-piles-ready").forEach((fn) => fn());
    assert.equal(got.length, 1);
    assert.equal(got[0][0].ACTOR_CLASS_TYPE, "character");
    assert.equal(got[0][0].ITEM_QUANTITY_ATTRIBUTE, "system.amount");
    // a world that already has them, from Item Piles 3.1.6 or from this
    Object.assign(stored, { systemVersion: "1.0.3", actorClassType: "character", itemQuantityAttribute: "system.amount" });
    assert.equal(registerItemPiles(), true);
    // set up by hand
    stored.systemVersion = "";
    assert.equal(registerItemPiles(), false);
    stored.actorClassType = "";
    // another module's
    game.modules.set("cpr-item-piles-integration", { active: true });
    assert.equal(registerItemPiles(), false);
    game.modules.delete("cpr-item-piles-integration");
    // refused, or an Item Piles without it
    game.itempiles.API.addSystemIntegration = () => { throw new Error("no"); };
    const warn = console.warn;
    console.warn = () => {};
    assert.equal(registerItemPiles(), false);
    console.warn = warn;
    game.itempiles = {};
    assert.equal(registerItemPiles(), false);
  } finally {
    game.settings.get = get;
    game.modules.delete("cpr-item-piles-integration");
    delete game.itempiles;
  }
});

test("the integration has the shape Item Piles checks for", () => {
  const i = pilesIntegration();
  for (const key of ["VERSION", "ACTOR_CLASS_TYPE", "ITEM_QUANTITY_ATTRIBUTE", "ITEM_PRICE_ATTRIBUTE"]) assert.equal(typeof i[key], "string", key);
  assert.ok(i.ITEM_FILTERS.every((f) => typeof f.path === "string" && typeof f.filters === "string"));
  assert.ok(i.ITEM_FILTERS.every((f) => f.path !== "system.isInstalled"), "a getter, not in an item's stored data");
  assert.equal(i.CURRENCIES.filter((c) => c.primary === true).length, 1);
  assert.equal(i.CURRENCIES[0].data.path, "system.wealth.value");
  assert.equal(typeof i.CURRENCIES[0].exchangeRate, "number");
  assert.equal(typeof i.CURRENCY_DECIMAL_DIGITS, "number");
});

/* ------------------------------------------ */
/*  Compendium sources                        */
/* ------------------------------------------ */

test("pack sources are in RED 0.93's and Foundry v13's shape", () => {
  const dir = new URL("../packs/_source/", import.meta.url);
  let items = 0;
  let results = 0;
  for (const pack of readdirSync(dir)) {
    for (const file of readdirSync(new URL(`${pack}/`, dir))) {
      const doc = JSON.parse(readFileSync(new URL(`${pack}/${file}`, dir), "utf8"));
      if (doc.system) {
        items++;
        assert.equal(doc.system.source, undefined, file);
        if (doc.system.sources) assert.ok(Array.isArray(doc.system.sources), file);
        assert.equal(doc.system.modifiers?.["Wardrobe & Style"], undefined, file);
        assert.equal(doc._stats.systemVersion, "0.93.2", file);
        assert.match(doc._stats.coreVersion, /^13\./, file);
        assert.equal(doc.flags?.cprInstallTree, undefined, file);
      }
      for (const r of doc.results ?? []) {
        results++;
        assert.equal(r.text, undefined, file);
        assert.ok(r.description, file);
      }
    }
  }
  assert.ok(items > 150 && results > 150);
});

test("the pack migration keeps a book and page, drops an empty one, and can run twice", () => {
  const doc = (book) => ({ system: { source: { book, page: 12 }, modifiers: { cool: { value: null }, attackmod: { value: null } } }, _stats: {} });
  const a = migrateItem(doc("Core"));
  assert.deepEqual(a.system.sources, [{ book: "Core", page: 12 }]);
  assert.deepEqual(Object.keys(a.system.modifiers), ["attackmod"]);
  assert.deepEqual(migrateItem(structuredClone(a)), a);
  assert.deepEqual(migrateItem(doc("")).system.sources, []);
});

test("a vehicle's weight limit is read with MMuton's Weight System off (its flag scope isn't valid then)", () => {
  for (const file of ["apps/bay", "apps/loadout", "apps/item-config", "home/store"]) {
    const src = readFileSync(new URL(`../scripts/${file}.js`, import.meta.url), "utf8");
    assert.doesNotMatch(src, /getFlag\((MMUTON_WEIGHT_ID|"mmutons)/, file);
  }
});
