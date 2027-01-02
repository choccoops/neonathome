/** Item Piles: eurobucks in the ledger, the registration and its upkeep, giving, and trades (home/item-piles.js, home/piles-ops.js). */
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { makeActor, asUser, asGM, callHook, dialogs } from "./helpers/foundry.mjs";

const M = "cpr-neon-at-home";
const HUB = "cpr-neon-hub";
const { Settings } = await import("../scripts/settings.js");
const { RulesConfig } = await import("../scripts/apps/rules-config.js");
Settings.register(RulesConfig);
await import("../scripts/main.js");
const { pilesIntegration, migratePiles, transformItem, REGISTRATION } = await import("../scripts/home/item-piles.js");
const { PilesOps, givePlan } = await import("../scripts/home/piles-ops.js");
const { HomeSocket } = await import("../scripts/socket.js");
PilesOps.init();

const said = [];
for (const k of ["info", "warn", "error"]) ui.notifications[k] = (m) => said.push([k, m]);
const names = (actor) => actor.items.map((i) => i.name).sort();
const mine = { default: 0, p1: 3 };
const theirs = { default: 0 };
const wallet = (value) => ({ wealth: { value, transactions: [["old", "line"]] } });
const ledger = (actor) => actor.system.wealth.transactions;

beforeEach(() => {
  said.length = 0;
  dialogs.shown.length = 0;
  PilesOps.trades.clear();
  PilesOps._grown.clear();
  ui.windows = {};
  asUser(false);
});

/** A trade window open on this client, between the player's character and a GM's. */
function trade({ left = {}, right = {}, items = [] } = {}) {
  const me = makeActor({ name: "Ash", type: "character", ownership: mine, system: wallet(100), ...left }, items);
  const other = makeActor({ name: "Perk", type: "character", ownership: theirs, system: wallet(50), ...right });
  ui.windows = { 1: { publicTradeId: "t1" } };
  callHook("item-piles-tradeStarted", { user: "gm", actor: other.uuid }, { user: "p1", actor: me.uuid }, "t1", false);
  return { me, other, done: () => callHook("item-piles-tradeComplete", "gm", {}, {}, "t1", false) };
}

/* ------------------------------------------ */
/*  The ledger                                */
/* ------------------------------------------ */

test("a trade's eurobucks get a ledger line in the same update, naming the other side", () => {
  const { me, other } = trade();
  const changes = { system: { wealth: { value: 70 } } };
  callHook("preUpdateActor", me, changes, {}, "p1");
  const lines = changes.system.wealth.transactions;
  assert.equal(lines.length, 2);
  assert.match(lines[1][0], /30/);
  assert.equal(lines[1][1], "Trade with Perk - Player");
  // the other side is its own client's to write
  const theirsToo = { system: { wealth: { value: 80 } } };
  callHook("preUpdateActor", other, theirsToo, {}, "p1");
  assert.equal(theirsToo.system.wealth.transactions, undefined);
});

test("no line when the amount stays the same, when it has one already, or outside a trade", () => {
  const { me } = trade();
  const run = (changes, user = "p1") => (callHook("preUpdateActor", me, changes, {}, user), changes.system.wealth?.transactions);
  assert.equal(run({ system: { wealth: { value: 100 } } }), undefined);
  assert.equal(run({ system: {} }), undefined);
  const own = [["a", "b"]];
  assert.equal(run({ system: { wealth: { value: 1, transactions: own } } }), own);
  assert.equal(run({ system: { wealth: { value: 1 } } }, "gm"), undefined);
  // called off: the window is gone, and so is the trade
  ui.windows = {};
  PilesOps.trades.get("t1").startedAt = 0;
  assert.equal(run({ system: { wealth: { value: 1 } } }), undefined);
});

test("a trade whose window closes before its changes land still gets its line", () => {
  const { me } = trade();
  ui.windows = {};
  PilesOps.trades.get("t1").startedAt = 0;
  callHook("closeTradingApp", { publicTradeId: "t1" });
  const changes = { system: { wealth: { value: 70 } } };
  callHook("preUpdateActor", me, changes, {}, "p1");
  assert.equal(changes.system.wealth.transactions.length, 2);
});

test("transfers, purchases, splits and single changes write both ledgers once", () => {
  const a = makeActor({ name: "Ash", type: "character", system: wallet(100) });
  const b = makeActor({ name: "Bo", type: "character", system: wallet(0) });
  const up = (v) => ({ documentChanges: { "system.wealth.value": v } });
  const last = (c) => c.documentChanges["system.wealth.transactions"]?.at(-1)[1];

  let [x, y] = [up(60), up(40)];
  assert.equal(callHook("item-piles-preTransferCurrencies", a, x, b, y, false), true);
  assert.deepEqual([last(x), last(y)], ["To Bo", "From Ash"]);
  // the same updates seen twice (a trade's own hook, another transfer hook) don't get two
  callHook("item-piles-preTransferEverything", a, x, b, y, false);
  assert.equal(x.documentChanges["system.wealth.transactions"].length, 2);

  // piles combined: several sources
  [x, y] = [up(0), up(100)];
  callHook("item-piles-preTransferEverything", [a], [x], b, y, false);
  assert.deepEqual([last(x), last(y)], ["To Bo", "From Ash"]);

  [x, y] = [up(150), { documentChanges: {} }];
  callHook("item-piles-preTradeItems", a, x, b, y, "p1", false);
  assert.equal(last(x), "Sold to Bo - Player");
  assert.deepEqual(y.documentChanges, {});

  [x, y] = [up(0), up(100)];
  callHook("item-piles-preSplitItemPileContent", a, x, { [b.uuid]: y }, "gm", "gm");
  assert.deepEqual([last(x), last(y)], ["To Bo", "From Ash"]);

  const flat = { "system.wealth.value": 90 };
  callHook("item-piles-preRemoveCurrencies", a, flat, [], false, []);
  assert.equal(flat["system.wealth.transactions"].at(-1)[1], "Item Piles");
  const src = { "system.wealth.value": 90 };
  const dst = { "system.wealth.value": 10 };
  callHook("item-piles-preTransferAttributes", a, src, b, dst, false);
  assert.equal(dst["system.wealth.transactions"].at(-1)[1], "From Ash");
});

/* ------------------------------------------ */
/*  The registration                          */
/* ------------------------------------------ */

/** As Item Piles 3.4.0 compares two items: the stored values, objects never alike. */
const stacks = (a, b) => pilesIntegration().ITEM_SIMILARITIES.every((p) => (foundry.utils.getProperty(a, p) ?? null) === (foundry.utils.getProperty(b, p) ?? null));

test("stacks merge only when they're the same thing", () => {
  const jacket = (flags = {}, list = []) => ({ name: "Jacket", type: "clothing", system: { amount: 1, installedItems: { list } }, flags });
  assert.ok(stacks(jacket(), jacket()));
  assert.ok(stacks(jacket({ [HUB]: { fashion: { style: "kitsch" } } }), jacket({ [HUB]: { fashion: { style: "kitsch" } } })));
  assert.ok(!stacks(jacket({ [HUB]: { fashion: { style: "kitsch" } } }), jacket({ [HUB]: { fashion: { style: "neokitsch" } } })));
  assert.ok(!stacks(jacket({ "night-city-style-over-all": { styleData: { drop: "a" } } }), jacket({ "night-city-style-over-all": { styleData: { drop: "b" } } })));
  assert.ok(!stacks(jacket(), jacket({}, ["lining"])), "upgraded");
  assert.ok(!stacks(jacket(), jacket({ [M]: { item: { condition: "destroyed" } } })));
  assert.ok(!stacks({ name: "Shard", type: "gear", flags: { [M]: { datashard: { text: "a" } } } }, { name: "Shard", type: "gear", flags: {} }));
  // ammo and drugs: RED stacks them by name whatever Item Piles says, so nothing else may tell them apart
  const ammo = (flags) => ({ name: "Basic", type: "ammo", system: { amount: 5 }, flags });
  assert.ok(stacks(ammo({}), ammo({ [HUB]: { attackPenalty: -2 } })));
  const i = pilesIntegration();
  assert.equal(i.CURRENCY_DECIMAL_DIGITS, 1);
  for (const t of ["weapon", "armor", "cyberware", "cyberdeck", "program", "itemUpgrade"]) assert.ok(i.UNSTACKABLE_ITEM_TYPES.includes(t));
  for (const t of ["ammo", "clothing", "drug", "gear"]) assert.ok(!i.UNSTACKABLE_ITEM_TYPES.includes(t));
});

test("the transformer leaves out what stays behind, and keeps what's packed with the item", () => {
  assert.deepEqual(transformItem({}), {});
  const coat = transformItem({ type: "clothing", system: { amount: 1, installedItems: { list: ["a"], usedSlots: 1 } } });
  assert.deepEqual(coat.system.installedItems, { list: [], usedSlots: 0 });
  assert.ok(coat.system.installedUpgrades.length, "RED makes a new item of it");
  const gun = transformItem({ type: "weapon", system: { magazine: { value: 8 }, installedItems: { list: ["ammo"] } } });
  assert.equal(gun.system.magazine.value, 0);
  assert.equal(gun.system.installedUpgrades, undefined);
  const tree = { flags: { "cyberpunk-red-core": { cprInstallTree: [{ _id: "a", name: "Scope" }] } } };
  const packed = transformItem({ type: "weapon", system: { magazine: { value: 8 }, installedItems: { list: ["a"] } }, ...structuredClone(tree) });
  assert.deepEqual(packed.system.installedItems.list, ["a"]);
  // a tree left over from when it was unpacked names other ids
  const stale = transformItem({ type: "weapon", system: { installedItems: { list: ["b"] } }, ...structuredClone(tree) });
  assert.deepEqual(stale.system.installedItems.list, []);
  assert.equal(stale.flags["cyberpunk-red-core"].cprInstallTree, undefined);
});

async function migrate(stored, { version = 0, gm = true } = {}) {
  asUser(true);
  await game.settings.set(M, "pilesRegistration", version);
  asUser(gm);
  const { get } = game.settings;
  const { info } = console;
  const notes = [];
  const set = (key) => async (v) => void (stored[key] = v);
  game.settings.get = (s, k) => (s === "item-piles" ? stored[k] : get.call(game.settings, s, k));
  game.itempiles = { API: { setCurrencyDecimalDigits: set("currencyDecimalDigits"), setItemSimilarities: set("itemSimilarities"), setUnstackableItemTypes: set("unstackableItemTypes") } };
  console.info = (m) => notes.push(m);
  try {
    return { kept: await migratePiles(), notes, version: get.call(game.settings, M, "pilesRegistration") };
  } finally {
    game.settings.get = get;
    console.info = info;
    delete game.itempiles;
  }
}
const OLD = () => ({ systemVersion: "1.0.3", currencyDecimalDigits: 0.01, itemSimilarities: ["name", "type"], unstackableItemTypes: [] });

test("a world with our old Item Piles settings is brought up to date, once", async () => {
  const stored = OLD();
  const out = await migrate(stored);
  const now = pilesIntegration();
  assert.deepEqual(out, { kept: [], notes: [], version: REGISTRATION });
  assert.equal(stored.currencyDecimalDigits, 1);
  assert.deepEqual(stored.itemSimilarities, now.ITEM_SIMILARITIES);
  assert.deepEqual(stored.unstackableItemTypes, now.UNSTACKABLE_ITEM_TYPES);
  // put back by the GM afterwards: theirs to decide
  const again = OLD();
  assert.equal((await migrate(again, { version: REGISTRATION })).kept, null);
  assert.deepEqual(again, OLD());
});

test("settings the GM edited stay, with one console note; unset ones are written", async () => {
  const stored = { systemVersion: "1.0.3", currencyDecimalDigits: 0.5, itemSimilarities: ["name"], unstackableItemTypes: undefined };
  const out = await migrate(stored);
  assert.deepEqual(out.kept, ["currencyDecimalDigits", "itemSimilarities"]);
  assert.equal(out.notes.length, 1);
  assert.equal(stored.currencyDecimalDigits, 0.5);
  assert.deepEqual(stored.itemSimilarities, ["name"]);
  assert.ok(stored.unstackableItemTypes.includes("weapon"));
  assert.equal(out.version, REGISTRATION);
});

test("nothing is written by a player, or before Item Piles has its settings", async () => {
  const stored = OLD();
  assert.equal((await migrate(stored, { gm: false })).kept, null);
  stored.systemVersion = "0.0.0";
  const out = await migrate(stored);
  assert.deepEqual([out.kept, out.version], [null, 0]);
  assert.equal(stored.currencyDecimalDigits, 0.01);
});

/* ------------------------------------------ */
/*  Giving                                    */
/* ------------------------------------------ */

const gun = () => [
  { _id: "gun", name: "Pistol", type: "weapon", system: { equipped: "equipped", magazine: { value: 6, max: 8 }, installedItems: { allowed: true, list: ["scope", "rounds"], slots: 3 } } },
  { _id: "scope", name: "Scope", type: "itemUpgrade", system: { size: 1, installedItems: { list: [] } } },
  { _id: "rounds", name: "Basic Pistol", type: "ammo", system: { amount: 20 } }
];
const pair = (items) => [
  makeActor({ name: "Ash", type: "character", ownership: mine }, items),
  makeActor({ name: "Perk", type: "character", ownership: theirs })
];
const inside = (actor, item) => item.system.installedItems.list.map((id) => actor.items.get(id));
/** With a GM on, who answers the player's requests. */
const asPlayer = async (fn) => {
  const real = HomeSocket.request;
  HomeSocket.request = async (op, payload) => asGM(() => HomeSocket.run(op, payload, game.users.get("p1")));
  try {
    return await fn();
  } finally {
    HomeSocket.request = real;
  }
};

/** Item Piles' hook, then the move it starts, run to its end. */
async function give(source, target, id, quantity = 1, answer = "yes") {
  const real = PilesOps.give;
  let job = null;
  PilesOps.give = (...args) => (job = real.apply(PilesOps, args));
  dialogs.next = answer;
  try {
    const item = source.items.get(id).toObject();
    const through = callHook("item-piles-preGiveItem", source, target, { item, quantity, uuid: source.items.get(id).uuid }, "gm");
    await job;
    return through;
  } finally {
    PilesOps.give = real;
    dialogs.next = null;
  }
}

test("a given weapon arrives with its upgrades on and its rounds loaded", async () => {
  const [me, them] = pair(gun());
  assert.equal(await asPlayer(() => give(me, them, "gun")), false, "Item Piles' own move is stopped");
  const got = them.items.find((i) => i.name === "Pistol");
  assert.ok(got, JSON.stringify(said));
  assert.deepEqual(inside(them, got).map((i) => i?.name).sort(), ["Basic Pistol", "Scope"]);
  assert.equal(got.system.magazine.value, 6);
  assert.equal(got.system.equipped, "carried");
  assert.equal(inside(them, got).find((i) => i.type === "ammo").system.amount, 0);
  // the spare rounds stay, unlinked; nothing is doubled
  assert.deepEqual(names(me), ["Basic Pistol"]);
  assert.equal(me.items.get("rounds").system.amount, 20);
});

test("a cyberdeck keeps its programs; a whole stack of loaded ammo leaves the gun its link", async () => {
  let [me, them] = pair([
    { _id: "deck", name: "Deck", type: "cyberdeck", system: { equipped: "owned", installedItems: { allowed: true, list: ["sword"], slots: 7 } } },
    { _id: "sword", name: "Sword", type: "program", system: { size: 1, installedItems: { list: [] } } }
  ]);
  await asPlayer(() => give(me, them, "deck"));
  assert.deepEqual(inside(them, them.items.find((i) => i.name === "Deck")).map((i) => i.name), ["Sword"]);
  assert.equal(me.items.size, 0);

  [me, them] = pair(gun());
  await asPlayer(() => give(me, them, "rounds", 20));
  assert.equal(them.items.find((i) => i.type === "ammo").system.amount, 20);
  assert.equal(me.items.get("rounds").system.amount, 0);
  assert.deepEqual(me.items.get("gun").system.installedItems.list, ["scope", "rounds"]);
  assert.equal(me.items.get("gun").system.magazine.value, 6);
});

test("nothing moves on a no, without a GM, or for someone else's item", async () => {
  const [me, them] = pair(gun());
  await asPlayer(() => give(me, them, "gun", 1, "no"));
  assert.equal(them.items.size, 0);
  assert.match(said.at(-1)[1], /didn't take Pistol/);

  const gm = game.users.activeGM;
  const active = game.users[0].active;
  game.users.activeGM = null;
  game.users[0].active = false;
  try {
    assert.equal(await give(me, them, "gun"), false);
  } finally {
    game.users.activeGM = gm;
    game.users[0].active = active;
  }
  assert.match(said.at(-1)[1], /needs a GM online/);
  assert.equal(me.items.size, 3);

  await assert.rejects(asGM(() => HomeSocket.run("pilesGive", { item: me.items.get("gun").uuid, target: them.uuid }, { id: "p9", isGM: false })));
  // an empty stack asked for directly makes nothing
  me.items.get("rounds").system.amount = 0;
  dialogs.next = "yes";
  await assert.rejects(asGM(() => HomeSocket.run("pilesGive", { item: me.items.get("rounds").uuid, target: them.uuid }, game.users.get("p1"))));
  assert.equal(them.items.size, 0);
});

test("what can't change hands is refused, and says why", async () => {
  const hub = (lifestyle) => ({ [HUB]: { lifestyle } });
  const things = [
    ["Kind", { type: "role" }], ["Kind", { type: "skill" }], ["Kind", { type: "criticalInjury" }],
    ["Core", { type: "cyberware", system: { core: true } }],
    ["Home", { type: "gear", flags: hub({ category: "housing" }) }],
    ["Perk", { type: "gear", flags: hub({ category: "other", perk: true }) }],
    ["Perk", { type: "gear", flags: { [HUB]: { corpPerk: { id: "x" } } } }],
    ["Borg", { type: "gear", flags: { "cpr-neon-full-borg": { fbcPackage: { actor: "x" } } } }],
    ["BuiltIn", { type: "program", flags: { [M]: { builtIn: true } } }]
  ];
  const [me, them] = pair([
    ...things.map(([, d], i) => ({ _id: `i${i}`, name: `Thing ${i}`, system: {}, ...d })),
    { _id: "arm", name: "Cyberarm", type: "cyberware", system: { installedItems: { list: [] } } },
    { _id: "food", name: "Kibble", type: "gear", system: { amount: 3 }, flags: hub({ category: "houseware" }) }
  ]);
  me.system.installedItems = { list: ["arm"] };
  for (const [i, [why]] of things.entries()) assert.deepEqual(givePlan(me.items.get(`i${i}`)), { act: "refuse", why }, `${i}`);
  assert.equal(givePlan(me.items.get("arm")).why, "Installed");
  assert.equal(await give(me, them, "arm"), false);
  assert.match(said.at(-1)[1], /Cyberarm is installed/);
  // a plain stack is Item Piles' to move
  assert.equal(await give(me, them, "food", 2), true);
});

/* ------------------------------------------ */
/*  Trades                                    */
/* ------------------------------------------ */

test("trading away a whole stack of loaded ammo keeps the magazine's rounds", async () => {
  const { me } = trade({ items: gun() });
  const ammo = me.items.get("rounds");
  // as RED's deleteEmbeddedDocuments: the gun is unloaded onto the stack, then the stack is deleted
  callHook("preUpdateItem", ammo, { system: { amount: 26 } }, {}, "p1");
  await ammo.update({ "system.amount": 26 });
  assert.equal(callHook("preDeleteItem", ammo, {}, "p1"), false);
  await null;
  assert.equal(ammo.system.amount, 6);
  // any other delete goes through
  assert.equal(callHook("preDeleteItem", ammo, {}, "p1"), true);
  assert.equal(callHook("preDeleteItem", me.items.get("gun"), {}, "p1"), true);
});

test("after a trade, slots holding what stayed behind are emptied", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { me, done } = trade({ items: [
    { _id: "coat", name: "Coat", type: "clothing", system: { amount: 1, installedItems: { list: ["gone", "here"], usedSlots: 2 } } },
    { _id: "here", name: "Lining", type: "itemUpgrade", system: { size: 1 } },
    { _id: "mine", name: "Old coat", type: "clothing", system: { amount: 1, installedItems: { list: ["gone"], usedSlots: 1 } } }
  ] });
  callHook("createItem", me.items.get("coat"), {}, "p1");
  done();
  t.mock.timers.tick(1500);
  await null;
  assert.deepEqual(me.items.get("coat").system.installedItems, { list: ["here"], usedSlots: 1 });
  assert.deepEqual(me.items.get("mine").system.installedItems.list, ["gone"], "only what the trade brought");
});

test("a stack that grows past the carry slots is warned about like a new item", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const rifle = (id) => ({ _id: id, name: id, type: "weapon", system: { equipped: "carried", weaponType: "assaultRifle", handsReq: 2, installedItems: { list: [] } } });
  const items = [rifle("a"), rifle("b"), rifle("c"), { _id: "g", name: "Rope", type: "gear", system: { equipped: "carried", amount: 1 } }, { _id: "r", name: "Basic Rifle", type: "ammo", system: { amount: 0 } }];
  const system = { ...wallet(0), stats: { body: { value: 6 } }, installedItems: { list: [] } };
  const { me } = trade({ left: { system }, items });
  const grow = async (id, amount) => {
    const item = me.items.get(id);
    callHook("preUpdateItem", item, { system: { amount } }, {}, "p1");
    await item.update({ "system.amount": amount });
    callHook("updateItem", item, { system: { amount } }, {}, "p1");
    t.mock.timers.tick(500);
    return dialogs.shown.splice(0).map((d) => d.content);
  };
  // an empty stack takes no slot; rounds on it do
  const shown = await grow("r", 30);
  assert.equal(shown.length, 1);
  assert.match(shown[0], /Basic Rifle.*11<\/b> of 10/);
  // more of what already has its slot takes no more of them
  assert.equal((await grow("g", 5)).length, 0);

  // the same through Item Piles' own additions, with no trade
  PilesOps.trades.clear();
  await me.items.get("r").update({ "system.amount": 0 });
  callHook("item-piles-preAddItems", me, [], [{ _id: "r", system: { amount: 10 } }], false);
  await me.items.get("r").update({ "system.amount": 10 });
  callHook("updateItem", me.items.get("r"), { system: { amount: 10 } }, {}, "p1");
  t.mock.timers.tick(500);
  assert.equal(dialogs.shown.length, 1);
});

test("a player's drop the trade window ignores gets one notification, naming Market only when it's on", () => {
  const { me } = trade({ items: [...gun(), { _id: "coat", name: "Coat", type: "clothing", system: { amount: 1, installedItems: { list: ["scope"] } } }] });
  foundry.applications.ux.TextEditor = { implementation: { getDragEventData: (e) => e.data } };
  const drop = (id, inWindow = true) => {
    said.length = 0;
    PilesOps.onDrop({ target: { closest: () => (inWindow ? {} : null) }, data: { type: "Item", uuid: me.items.get(id).uuid } });
    return said.map((s) => s[1]);
  };
  assert.equal(drop("gun").length, 1);
  assert.doesNotMatch(drop("gun")[0], /\/trade/);
  game.modules.set("cpr-neon-market", { active: true });
  assert.match(drop("gun")[0], /\/trade/);
  game.modules.delete("cpr-neon-market");
  assert.deepEqual(drop("rounds"), []);
  assert.match(drop("coat")[0], /stays with you/);
  assert.deepEqual(drop("gun", false), []);
  asUser(true);
  assert.deepEqual(drop("gun"), []);
});
