/** Trace & Heat (Core Rules, Chapter 10, Part 3): the arithmetic, the Messenger feed, the heat command, countdowns, terminal presets and the GM's tracker, against mock documents. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeActor, asUser, chat, loadTemplates, render, missingKeys, asGM } from "./helpers/foundry.mjs";

const M = "cpr-neon-at-home";
const NCM = "night-city-messenger";
const { Settings } = await import("../scripts/settings.js");
const { RulesConfig } = await import("../scripts/apps/rules-config.js");
Settings.register(RulesConfig);
await import("../scripts/main.js");
const heat = await import("../scripts/data/heat.js");
const { HeatOps } = await import("../scripts/home/heat-ops.js");
const { MessengerBridge, TRACE_EVENT } = await import("../scripts/home/messenger-ops.js");
const { HeatApp } = await import("../scripts/apps/heat-app.js");
const { Deck } = await import("../scripts/apps/deck.js");
const { terminalPreset, LOCKS } = await import("../scripts/data/quicknet.js");
loadTemplates();

const R = heat.DEFAULT_HEAT_RULES;
const character = (name) => makeActor({ name, type: "character", system: { stats: {}, derivedStats: { hp: { value: 30, max: 30 } } } });
/** Neon Hub's calendar on a given day (the day Heat fades by). */
function onDay(day) {
  game.modules.set("cpr-neon-hub", { active: true, api: { listCalendars: () => [{ year: 2045, month: 3, day, players: [] }] } });
}
const offHub = () => game.modules.delete("cpr-neon-hub");
async function fresh() {
  asUser(true);
  await game.settings.set(M, "heat", {});
  for (const [k, v] of [["heatTracker", true], ["heatFeed", true], ["heatPlayers", true], ["heatFade", 10], ["heatHot", 50], ["heatKnown", 100]]) await game.settings.set(M, k, v);
  asUser(true);
  chat.length = 0;
}

/* ------------------------------------------ */
/*  The arithmetic                            */
/* ------------------------------------------ */

test("Heat: a Trace's severity, the fade a day, never below 0", () => {
  assert.deepEqual(heat.SEVERITY, { minor: 10, major: 20, hostile: 35 });
  let out = heat.addHeat({}, { actor: "A", owner: "Arasaka", severity: "major", day: 100 }, R);
  assert.equal(out.value, 20);
  assert.equal(out.owner, "arasaka");
  out = heat.addHeat(out.state, { actor: "A", owner: "ARASAKA ", severity: "hostile", day: 101 }, R);
  assert.equal(out.before, 10, "a day's fade first");
  assert.equal(out.value, 45);
  assert.equal(heat.current(out.state.chars.A.arasaka, 103, R), 25);
  assert.equal(heat.current(out.state.chars.A.arasaka, 200, R), 0, "never below 0");
  assert.equal(heat.current(out.state.chars.A.arasaka, 103, { ...R, fade: 0 }), 45, "a fade of 0 keeps it");
  assert.equal(heat.dayNumber("2045-03-02") - heat.dayNumber("2045-03-01"), 1);
  assert.equal(heat.dayNumber("0045-01-02") - heat.dayNumber("0045-01-01"), 1, "small years too");
  assert.equal(heat.addHeat({}, { actor: "A", owner: "", amount: 7, day: 1 }, R).owner, heat.UNKNOWN, "no owner: the Unknown owner");
});

test("Heat: bands, and the two lines crossed once each", () => {
  assert.deepEqual([0, 1, 49, 50, 99, 100].map((v) => heat.band(v, null, R)), ["cold", "warm", "warm", "hot", "hot", "known"]);
  let out = heat.addHeat({}, { actor: "A", owner: "Biotechnica", amount: 45, day: 1 }, R);
  assert.deepEqual(out.notices, []);
  out = heat.addHeat(out.state, { actor: "A", owner: "Biotechnica", amount: 10, day: 1 }, R);
  assert.deepEqual(out.notices, ["hot"], "crossing 50");
  out = heat.addHeat(out.state, { actor: "A", owner: "Biotechnica", amount: 10, day: 1 }, R);
  assert.deepEqual(out.notices, [], "already hot: not again");
  out = heat.addHeat(out.state, { actor: "A", owner: "Biotechnica", severity: "hostile", day: 1 }, R);
  assert.deepEqual(out.notices, ["known"], "crossing 100");
  out = heat.addHeat(out.state, { actor: "A", owner: "Biotechnica", severity: "hostile", day: 1 }, R);
  assert.deepEqual(out.notices, [], "known once");
  // Known sticks as the Heat fades, until the GM clears it
  const later = heat.standing(out.state, "A", 30, R);
  assert.deepEqual([later[0].value, later[0].band], [0, "known"]);
  // from 0 straight past both: Known only
  assert.deepEqual(heat.addHeat({}, { actor: "B", owner: "X", amount: 120, day: 1 }, R).notices, ["known"]);
  // cooling under 50 and climbing back is a new crossing
  let c = heat.addHeat({}, { actor: "C", owner: "X", amount: 55, day: 1 }, R);
  c = heat.addHeat(c.state, { actor: "C", owner: "X", amount: 10, day: 3 }, R);
  assert.deepEqual([c.before, c.notices], [35, []]);
  c = heat.addHeat(c.state, { actor: "C", owner: "X", amount: 10, day: 3 }, R);
  assert.deepEqual(c.notices, ["hot"]);
});

test("Heat: set, clear, wipe your line", () => {
  let s = heat.addHeat({}, { actor: "A", owner: "Militech", severity: "major", job: "j1", day: 5 }, R).state;
  s = heat.addHeat(s, { actor: "A", owner: "Militech", severity: "hostile", job: "j2", day: 5 }, R).state;
  s = heat.addHeat(s, { actor: "A", owner: "Militech", severity: "minor", job: "j1", day: 5 }, R).state;
  assert.equal(heat.current(s.chars.A.militech, 5, R), 65);
  assert.deepEqual(heat.jobs(s, "A", "militech").map((j) => [j.job, j.amount]).sort(), [["j1", 30], ["j2", 35]]);
  const w = heat.wipeJob(s, "A", "militech", "j1", 5, R);
  assert.equal(w.removed, 30);
  assert.equal(heat.current(w.state.chars.A.militech, 5, R), 35);
  assert.deepEqual(heat.jobs(w.state, "A", "militech").map((j) => j.job), ["j2"], "wiped Traces stay on record, marked");
  assert.equal(heat.wipeJob(w.state, "A", "militech", "j1", 5, R).removed, 0, "twice wipes nothing more");
  // a wipe after the fade takes no more than is left
  const late = heat.wipeJob(s, "A", "militech", "j2", 8, R);
  assert.equal(late.removed, 35);
  assert.equal(heat.current(late.state.chars.A.militech, 8, R), 0);
  // set and clear
  let set = heat.setHeat(w.state, "A", "militech", 120, 5, R);
  assert.deepEqual(set.notices, ["known"]);
  assert.equal(heat.band(heat.current(set.state.chars.A.militech, 5, R), set.state.chars.A.militech, R), "known");
  set = heat.setHeat(set.state, "A", "militech", 20, 5, R);
  assert.equal(set.state.chars.A.militech.known, true, "setting lower doesn't make them forget");
  set = heat.setHeat(set.state, "A", "militech", 0, 5, R);
  assert.equal(set.state.chars.A.militech, undefined, "0 clears, Known with it");
  assert.equal(heat.setHeat(set.state, "A", "nobody", 10, 5, R).value, 0, "an owner that isn't there");
});

test("Heat: rename and merge owners; the Unknown owner stays", () => {
  let s = heat.addHeat({}, { actor: "A", owner: "", amount: 20, day: 1 }, R).state;
  s = heat.addHeat(s, { actor: "A", owner: "Zetatech", amount: 15, day: 1 }, R).state;
  s = heat.addHeat(s, { actor: "B", owner: "Zeta Tech Corp", amount: 5, day: 1 }, R).state;
  // the Unknown owner turns out to be Zetatech
  s = heat.renameOwner(s, heat.UNKNOWN, "Zetatech", 1, R);
  assert.equal(heat.current(s.chars.A.zetatech, 1, R), 35);
  assert.equal(s.chars.A[heat.UNKNOWN], undefined);
  assert.ok(s.owners[heat.UNKNOWN], "Unknown is still there for the next one");
  // two names for the same people
  s = heat.mergeOwners(s, "zeta-tech-corp", "zetatech", 1, R);
  assert.equal(s.owners["zeta-tech-corp"], undefined);
  assert.equal(heat.current(s.chars.B.zetatech, 1, R), 5);
  assert.ok(s.traces.every((t) => t.owner === "zetatech"), "the Traces moved over");
  // the old name now files under the merged owner
  assert.equal(heat.addHeat(s, { actor: "B", owner: "Zeta Tech Corp", amount: 5, day: 1 }, R).owner, "zetatech");
  // a plain rename keeps the id; the new name finds it
  s = heat.renameOwner(s, "zetatech", "Zetatech Night City", 1, R);
  assert.equal(s.owners.zetatech.name, "Zetatech Night City");
  assert.equal(heat.addHeat(s, { actor: "A", owner: "Zetatech Night City", amount: 1, day: 1 }, R).owner, "zetatech");
  assert.equal(heat.renameOwner(s, "zetatech", "  ", 1, R).owners.zetatech.name, "Zetatech Night City", "no empty names");
});

test("Heat: a Messenger row counts once", () => {
  let out = heat.addHeat({}, { actor: "A", owner: "Arasaka", severity: "minor", row: "r1", day: 1 }, R);
  assert.equal(out.added, true);
  out = heat.addHeat(out.state, { actor: "A", owner: "Arasaka", severity: "minor", row: "r1", day: 1 }, R);
  assert.equal(out.added, false);
  assert.equal(heat.current(out.state.chars.A.arasaka, 1, R), 10);
  assert.equal(out.state.traces.length, 1);
  // a damaged record normalizes instead of throwing
  const n = heat.normalizeState({ chars: { A: { x: null, y: { heat: "12", day: "3" } } }, traces: [null, { id: "t" }], seen: "nope" });
  assert.deepEqual([n.chars.A.y.heat, n.traces.length, n.seen.length], [12, 0, 0]);
  assert.deepEqual(heat.normalizeRules({ hot: 80, known: 40 }), { fade: 10, hot: 80, known: 81 }, "known is always above hot");
});

/* ------------------------------------------ */
/*  The GM's operations                       */
/* ------------------------------------------ */

test("HeatOps: GM only; a whisper when a line is crossed; fades by the Neon Hub calendar", async () => {
  await fresh();
  const a = character("Spider");
  onDay(1);
  try {
    asUser(false);
    await assert.rejects(HeatOps.add(a, { owner: "Arasaka", severity: "hostile" }), /Only the GM/);
    assert.deepEqual(Settings.get("heat"), {}, "a player's client wrote nothing");
    asUser(true);
    await HeatOps.add(a, { owner: "Arasaka", severity: "hostile" });
    assert.equal(chat.length, 0);
    const r = await HeatOps.add(a, { owner: "Arasaka", severity: "major" });
    assert.deepEqual(r.notices, ["hot"]);
    assert.equal(chat.length, 1);
    assert.deepEqual(chat[0].whisper, ["gm"]);
    assert.match(chat[0].content, /Arasaka.*running hot on.*Spider/);
    onDay(3);
    assert.equal(HeatOps.bands(a)[0].band, "warm", "55 two days on is 35");
    await game.settings.set(M, "heatTracker", false);
    await assert.rejects(HeatOps.add(a, { owner: "Arasaka", severity: "minor" }), /turned off/);
    assert.deepEqual(HeatOps.bands(a), []);
  } finally {
    offHub();
  }
});

test("HeatOps: players see their bands, never the number, unless the GM hides them", async () => {
  await fresh();
  const a = character("Kiri");
  await HeatOps.add(a, { owner: "Kang Tao", amount: 60 });
  asUser(false);
  const b = HeatOps.bands(a);
  assert.deepEqual(b.map((x) => [x.name, x.band, x.label]), [["Kang Tao", "hot", "Hot"]]);
  assert.ok(!("value" in b[0]), "no number");
  await asGM(() => game.settings.set(M, "heatPlayers", false));
  assert.deepEqual(HeatOps.bands(a), []);
  asUser(true);
  assert.equal(HeatOps.bands(a).length, 1, "the GM always sees");
  await HeatOps.rename("kang-tao", "Kang Tao Night City");
  await HeatOps.wipe(a, "kang-tao", HeatOps.state.traces[0].job);
  assert.deepEqual(HeatOps.bands(a), []);
  asUser(false);
  await assert.rejects(HeatOps.merge("kang-tao", heat.UNKNOWN), /Only the GM/);
  await assert.rejects(HeatOps.rename("kang-tao", "x"), /Only the GM/);
  await assert.rejects(HeatOps.set(a, "kang-tao", 10), /Only the GM/);
  await assert.rejects(MessengerBridge.countdown(a, {}), /Only the GM/);
  asUser(true);
});

/* ------------------------------------------ */
/*  The Messenger feed                        */
/* ------------------------------------------ */

/** A fake Messenger: api.v2 with what's given, an event bus that keeps its listeners. */
function messenger({ v2 = {}, bus = undefined, nightcity = {} } = {}) {
  const listeners = [];
  const eventBus = bus === undefined ? { on: (ev, cb, owner) => (listeners.push({ ev, cb, owner }), () => {}) } : bus;
  game.modules.set(NCM, { active: true, api: { v2, eventBus } });
  game.nightcity = nightcity;
  return listeners;
}
function noMessenger() {
  game.modules.delete(NCM);
  delete game.nightcity;
  MessengerBridge._sub = null;
  MessengerBridge._command = false;
}
const terminal = (org, owner = "Unknown") => Item.create({ name: "Lobby terminal", type: "gear", flags: { [NCM]: { isTerminal: true, terminalConfig: { metadata: { org, owner } } } } });

test("the feed: a failed trace adds its severity against the terminal's organization, once", async () => {
  await fresh();
  const a = character("Lattice");
  const t = await terminal("Arasaka");
  const listeners = messenger({ v2: { features: { has: (k) => k === "traceConsequences" } } });
  try {
    assert.equal(MessengerBridge.listen(), true);
    assert.deepEqual([listeners[0].ev, listeners[0].owner], [TRACE_EVENT, M]);
    const row = { id: "row1", actorId: a.id, action: "crack", objectName: "Lobby terminal", targetKind: "terminal", targetUuid: t.uuid, severity: "major", outcome: "failure" };
    const r = await MessengerBridge.onTrace({ row, heat: 99 });
    assert.equal(r.value, 20);
    assert.equal(r.owner, "arasaka");
    assert.equal(await MessengerBridge.onTrace({ row }).then((x) => x.added), false, "the same row twice counts once");
    // through the bus, as the Messenger would call it
    listeners[0].cb({ row: { ...row, id: "row2", severity: "hostile" } });
    await HeatOps._queue;
    assert.equal(heat.current(HeatOps.state.chars[a.uuid].arasaka, HeatOps.today(a), HeatOps.rules), 55);
    const tr = HeatOps.state.traces.at(-1);
    assert.deepEqual([tr.source, tr.row, tr.severity], ["messenger", "row2", "hostile"]);
    assert.match(tr.what, /crack on Lobby terminal/);
    assert.ok(tr.job.startsWith(t.uuid), "one job per target and day");
    // successes, unknown severities, unknown characters: nothing
    assert.equal(await MessengerBridge.onTrace({ row: { ...row, id: "s", outcome: "success" } }), null);
    assert.equal(await MessengerBridge.onTrace({ row: { ...row, id: "s2", severity: "apocalyptic" } }), null);
    assert.equal(await MessengerBridge.onTrace({ row: { ...row, id: "s3", actorId: "nobody" } }), null);
    assert.equal(await MessengerBridge.onTrace(null), null);
    assert.equal(await MessengerBridge.onTrace({ row: "garbage" }), null);
    // Trace Consequences off in the Messenger: its traces add nothing
    game.modules.get(NCM).api.v2.features.has = () => false;
    assert.equal(await MessengerBridge.onTrace({ row: { ...row, id: "c1" } }), null);
    game.modules.get(NCM).api.v2.features.has = () => {
      throw new Error("changed");
    };
    assert.ok((await MessengerBridge.onTrace({ row: { ...row, id: "c2" } }))?.added, "a features check that throws counts as on");
    // the feed off; a player's client; a GM who isn't the active GM
    await game.settings.set(M, "heatFeed", false);
    assert.equal(await MessengerBridge.onTrace({ row: { ...row, id: "f1" } }), null);
    await game.settings.set(M, "heatFeed", true);
    asUser(false);
    assert.equal(await MessengerBridge.onTrace({ row: { ...row, id: "f2" } }), null);
    asUser(true);
    const was = game.users.activeGM;
    game.users.activeGM = { id: "other-gm" };
    assert.equal(await MessengerBridge.onTrace({ row: { ...row, id: "f3" } }), null, "only one GM counts it");
    game.users.activeGM = was;
  } finally {
    noMessenger();
  }
});

test("the feed: owners from the network, the shard's maker, else Unknown", async () => {
  await fresh();
  const shard = await Item.create({ name: "Shard", type: "gear", flags: { [NCM]: { isDataShard: true, config: { metadata: { creator: "Voodoo Boys" } } } } });
  const blank = await terminal("", "Unknown");
  messenger({ nightcity: { networkService: { getNetwork: (id) => (id === "n1" ? { name: "Petrochem Grid" } : null) } } });
  try {
    assert.equal(MessengerBridge.ownerOf({ targetUuid: blank.uuid, targetKind: "terminal", targetNetworkId: "n1" }), "Petrochem Grid", "a terminal with no organization: its network");
    assert.equal(MessengerBridge.ownerOf({ targetNetworkId: "n2" }), "n2", "a network with no name: its id");
    assert.equal(MessengerBridge.ownerOf({ targetUuid: shard.uuid, targetKind: "shard" }), "Voodoo Boys");
    assert.equal(MessengerBridge.ownerOf({ targetUuid: blank.uuid, targetKind: "terminal" }), "", "the Unknown owner");
    game.nightcity.networkService.getNetwork = () => {
      throw new Error("renamed");
    };
    assert.equal(MessengerBridge.ownerOf({ targetNetworkId: "n1" }), "n1");
    const a = character("Nix");
    const r = await MessengerBridge.onTrace({ row: { id: "u1", actorId: a.id, severity: "minor", outcome: "failure", objectName: "?" } });
    assert.equal(r.owner, heat.UNKNOWN);
    assert.equal(HeatOps.ownerName(HeatOps.state, r.owner), "Unknown owner");
  } finally {
    noMessenger();
  }
});

test("the feed: no bus, a bus that throws, a listener that throws: one warning, buttons still work", async () => {
  await fresh();
  const warned = [];
  const warn = console.warn;
  console.warn = (...a) => warned.push(a.join(" "));
  MessengerBridge._warned = false;
  try {
    assert.equal(MessengerBridge.listen(), false, "no Messenger: nothing to listen to");
    assert.equal(warned.length, 0, "and nothing to warn about");
    messenger({ bus: null });
    assert.equal(MessengerBridge.listen(), false);
    noMessenger();
    messenger({ bus: { on: () => { throw new Error("internal changed"); } } });
    assert.equal(MessengerBridge.listen(), false);
    noMessenger();
    messenger({ bus: { on: 42 } });
    assert.equal(MessengerBridge.listen(), false);
    assert.equal(warned.length, 1, "one warning, ever");
    // a bus that works, then hands over something odd: the listener never throws back
    noMessenger();
    const listeners = messenger();
    assert.equal(MessengerBridge.listen(), true);
    assert.doesNotThrow(() => listeners[0].cb(undefined));
    assert.doesNotThrow(() => listeners[0].cb({ row: { id: "x", get severity() { throw new Error("boom"); } } }));
    await new Promise((r) => setTimeout(r, 0));
    // the buttons still do it all
    const a = character("Sable");
    assert.equal((await HeatOps.add(a, { owner: "Arasaka", severity: "minor" })).value, 10);
  } finally {
    console.warn = warn;
    noMessenger();
  }
});

/* ------------------------------------------ */
/*  The heat command, countdowns, terminals   */
/* ------------------------------------------ */

test("the heat command: the band with this terminal's owner, never the number", async () => {
  await fresh();
  const a = character("Echo");
  const t = await terminal("Arasaka");
  const registered = [];
  messenger({ v2: { terminals: { registerCommand: async (c) => (registered.push(c), { ok: true }) } } });
  try {
    MessengerBridge.start();
    await new Promise((r) => setTimeout(r, 0));
    assert.equal(registered[0]?.name, "heat");
    assert.equal(typeof registered[0].run, "function");
    await HeatOps.add(a, { owner: "Arasaka", amount: 70 });
    asUser(false);
    const out = registered[0].run({ actorId: a.id, itemUuid: t.uuid });
    assert.deepEqual(out, ["Arasaka: HOT", "  They're looking for you."]);
    assert.ok(!/70/.test(out.join(" ")));
    const other = await asGM(() => terminal("Militech"));
    assert.equal(registered[0].run({ actorId: a.id, itemUuid: other.uuid })[0], "Militech: COLD");
    assert.match(registered[0].run({ actorId: a.id, itemUuid: (await asGM(() => terminal(""))).uuid }), /isn't looking/);
    await asGM(() => game.settings.set(M, "heatPlayers", false));
    assert.match(registered[0].run({ actorId: a.id, itemUuid: t.uuid }), /to themselves/);
    asUser(true);
  } finally {
    noMessenger();
  }
});

test("a countdown: the Messenger's HUD with the time hidden, else a whisper; cleared either way", async () => {
  await fresh();
  const a = character("Rook");
  const calls = [];
  messenger({ v2: { hud: { countdown: async (o) => (calls.push(["countdown", o]), { ok: true, data: { id: o.id } }), clear: async (id) => (calls.push(["clear", id]), { ok: true }) } } });
  try {
    const r = await MessengerBridge.countdown(a, { title: "Arasaka response", minutes: 20, hidden: true });
    assert.equal(r.hud, true);
    const o = calls[0][1];
    assert.equal(o.id, `${M}-heat-${a.id}`);
    assert.deepEqual([o.title, o.tone, o.icon, o.everyone, o.actorIds], ["Arasaka response", "red", "fa-hourglass-half", false, [a.id]]);
    assert.ok(o.count && !("seconds" in o), "hidden: no time shown");
    assert.match(o.icon, /^fa-[a-z0-9-]+$/);
    assert.equal(chat.length, 1, "only the GM's line");
    assert.deepEqual(chat[0].whisper, ["gm"]);
    assert.equal(HeatOps.state.countdowns[a.uuid].seconds, 1200);
    await MessengerBridge.clearCountdown(a);
    assert.deepEqual(calls.at(-1), ["clear", `${M}-heat-${a.id}`]);
    assert.equal(HeatOps.state.countdowns[a.uuid], undefined);
    // shown with the time
    await MessengerBridge.countdown(a, { minutes: 5, hidden: false });
    assert.equal(calls.at(-1)[1].seconds, 300);
  } finally {
    noMessenger();
  }
  // without the Messenger: a whisper to the player and the GM
  chat.length = 0;
  const r = await MessengerBridge.countdown(a, { title: "Trauma Team", minutes: 10, hidden: false });
  assert.equal(r.hud, false);
  assert.equal(chat.length, 2);
  assert.match(chat[0].content, /Trauma Team.*10 minutes/);
  await MessengerBridge.clearCountdown(a);
  assert.match(chat.at(-1).content, /Trauma Team.*is over/);
  assert.equal(HeatOps.state.countdowns[a.uuid], undefined);
});

test("a terminal at a lock grade: terminals.create gets the name, the organization and the lock", async () => {
  await fresh();
  assert.deepEqual(Object.fromEntries(Object.entries(LOCKS).map(([k, v]) => [k, [v.iface, v.skill]])), { street: [7, 13], standard: [9, 15], corporate: [12, 17], black: [15, 21] });
  const p = terminalPreset({ name: "Vault 3", org: "Arasaka", grade: "black", password: "sakura" });
  assert.equal(p.config.metadata.org, "Arasaka");
  const sec = p.accounts[0].security;
  assert.deepEqual([sec.bypassDC, sec.bypassSkillDCs.Interface, sec.bypassSkillDCs["Electronics/Security Tech"], sec.allowPassword, sec.password], [15, 15, 21, true, "sakura"]);
  const made = [];
  await assert.rejects(MessengerBridge.createTerminal({ name: "x" }), /isn't running/);
  messenger({ v2: { terminals: { create: async (o) => (made.push(o), { ok: true, data: { itemId: "i1", uuid: "Item.i1", accountIds: ["a1"] } }) } } });
  try {
    asUser(false);
    await assert.rejects(MessengerBridge.createTerminal({ name: "x" }), /Only the GM/);
    asUser(true);
    await assert.rejects(MessengerBridge.createTerminal({ name: " " }), /Give the terminal a name/);
    const res = await MessengerBridge.createTerminal({ name: "Lobby", org: "Biotechnica", grade: "street" });
    assert.equal(res.uuid, "Item.i1");
    assert.deepEqual([made[0].name, made[0].config.metadata.org, made[0].config.metadata.classification, made[0].accounts[0].security.bypassDC, made[0].accounts[0].security.allowPassword], ["Lobby", "Biotechnica", "Street", 7, false]);
    await MessengerBridge.createTerminal({ name: "Odd", grade: "mythic" });
    assert.equal(made[1].accounts[0].security.bypassDC, 9, "an unknown grade is Standard");
    game.modules.get(NCM).api.v2.terminals.create = async () => ({ ok: false, error: "no folder" });
    await assert.rejects(MessengerBridge.createTerminal({ name: "Bad" }), /no folder/);
  } finally {
    noMessenger();
  }
});

/* ------------------------------------------ */
/*  The windows                               */
/* ------------------------------------------ */

test("the tracker renders every view, and the Deck shows a player their bands", async () => {
  await fresh();
  const a = character("Vex");
  await HeatOps.add(a, { owner: "Arasaka", amount: 60, what: "Tripped the lobby ICE", job: "lobby" });
  await HeatOps.add(a, { owner: "", amount: 10 });
  await MessengerBridge.countdown(a, { title: "Response", minutes: 15 });
  const app = new HeatApp();
  for (const view of ["chars", "owners", "terminals"]) {
    app.uiState.view = view;
    const ctx = await app._prepareContext();
    assert.equal(ctx.view[view], true);
    const html = render("heat.hbs", ctx);
    if (view === "chars") {
      assert.ok(html.includes("Arasaka") && html.includes("Tripped the lobby ICE") && html.includes("Wipe your line"));
      assert.ok(ctx.sel.countdown && html.includes("Response"));
      assert.match(ctx.feed.line, /isn't running/);
    }
    if (view === "owners") assert.ok(html.includes("Unknown owner") && html.includes("Merge"));
    if (view === "terminals") {
      assert.ok(html.includes("Night City Messenger isn"));
      messenger();
      try {
        const withNcm = render("heat.hbs", await app._prepareContext());
        assert.ok(withNcm.includes("Corporate (Interface DV12 / DV17)") && withNcm.includes("Black (Interface DV15 / DV21)"));
      } finally {
        noMessenger();
      }
    }
  }
  // with nobody at all
  await game.settings.set(M, "heat", {});
  render("heat.hbs", await new HeatApp()._prepareContext());
  // a player can't open it
  asUser(false);
  assert.equal(HeatApp.open(), null);
  asUser(true);
  // the Deck's bands
  await HeatOps.add(a, { owner: "Arasaka", amount: 60 });
  asUser(false);
  let ctx = await Deck.prepare({ uiState: {} }, a);
  assert.deepEqual(ctx.deck.heat.bands.map((b) => [b.name, b.band]), [["Arasaka", "hot"]]);
  const html = render("deck.hbs", ctx);
  assert.ok(html.includes("Arasaka") && !html.includes(">60<"));
  await asGM(() => game.settings.set(M, "heatPlayers", false));
  ctx = await Deck.prepare({ uiState: {} }, a);
  assert.equal(ctx.deck.heat, null, "hidden from players");
  asUser(true);
  assert.deepEqual([...missingKeys].filter((k) => /NEONHOME\.Heat/.test(k)), []);
});
