/** Shard programs (Core Rules, Chapter 10, Part 3): the programs as data, Night City Messenger's entries for them, and a Netrunner writing one at the bench, against mock documents. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeActor, asUser, chat, loadTemplates, render, missingKeys } from "./helpers/foundry.mjs";

const M = "cpr-neon-at-home";
const NCM = "night-city-messenger";
const { Settings } = await import("../scripts/settings.js");
const { RulesConfig } = await import("../scripts/apps/rules-config.js");
Settings.register(RulesConfig);
await import("../scripts/main.js");
const { CPR } = await import("../scripts/cpr.js");
const { ProjectOps } = await import("../scripts/home/project-ops.js");
const { ProgramOps, PROGRAM_FLAG } = await import("../scripts/home/program-ops.js");
const { DowntimeTab } = await import("../scripts/apps/downtime.js");
const qn = await import("../scripts/data/quicknet.js");
const { materialsItemData } = await import("../scripts/data/materials.js");
loadTemplates();
await game.settings.set(M, "downtimeOn", true);

const rolled = [];
/** CPR's skill rolls come out at the totals given, in turn (the last one repeats). */
function rolls(...totals) {
  CPR.skillCheck = async (actor, skill, opts = {}) => {
    rolled.push({ skill, stat: opts.stat, mods: (opts.mods ?? []).map((m) => m.value) });
    const total = totals.length > 1 ? totals.shift() : totals[0];
    return { total, html: "<roll>", critFail: false, critSuccess: false };
  };
}
const mats = (tier, amount) => {
  const m = materialsItemData(tier, M);
  return { ...m, _id: `mat${tier}`, system: { ...m.system, amount } };
};
const netrunner = (name, rank = 5, extra = []) => makeActor({
  name, type: "character",
  system: { stats: {}, derivedStats: { hp: { value: 40, max: 40 } }, wealth: { value: 0, transactions: [] }, installedItems: { list: [] } }
}, [{ _id: "role0", name: "Netrunner", type: "role", system: { rank, abilities: [] } }, ...extra]);

/* ------------------------------------------ */
/*  The programs                              */
/* ------------------------------------------ */

test("the 18 shard programs: 7 payloads at 100eb, 5 malware at 500eb, 6 network programs at 1,000eb", () => {
  const by = (k) => qn.SHARD_PROGRAMS.filter((p) => p.kind === k);
  assert.equal(qn.SHARD_PROGRAMS.length, 18);
  assert.deepEqual([by("payload").length, by("malware").length, by("network").length], [7, 5, 6]);
  for (const p of qn.SHARD_PROGRAMS.filter((x) => !x.custom)) {
    const spec = qn.programSpec(p.key);
    assert.equal(spec.eb, { payload: 100, malware: 500, network: 1000 }[p.kind], p.key);
    const e = qn.messengerEntry(spec, { total: 18 });
    assert.ok(["payload", "malware"].includes(e.contentType), p.key);
    assert.equal(e.contentData.uploadDV, undefined, "the push is against the target's DV, not the maker's roll");
    assert.equal(e.contentData.sniffDV, 18, "the maker's roll is what spotting it has to beat");
    assert.equal(e.contentData.uploadTraceOnFail, true);
    assert.equal(e.contentData.sniffDV, 18, "and the DV to spot it");
  }
  assert.equal(qn.programSpec("nope"), null);
  // Custom: the GM's Price Category
  assert.equal(qn.programSpec("custom", { category: "luxury" }).eb, 5000);
  assert.equal(qn.programSpec("custom", { category: "made-up" }).category, "expensive");
});

test("malware takes one of the four triggers; Messenger's trigger shape for each", () => {
  assert.equal(qn.takesTrigger(qn.programSpec("plant")), false, "a Plant just waits to be opened");
  assert.equal(qn.takesTrigger(qn.programSpec("icebreaker")), false);
  assert.deepEqual(qn.trigger(qn.programSpec("keylogger", { trigger: "login" })), { kind: "onLogin" });
  assert.deepEqual(qn.trigger(qn.programSpec("iceTrap", { trigger: "action", action: "exfil" })), { kind: "onAction", action: "exfil" });
  assert.deepEqual(qn.trigger(qn.programSpec("keylogger", { trigger: "hot" }), 60), { kind: "onHeat", atLeast: 60 });
  const d = qn.trigger(qn.programSpec("logicBomb", { trigger: "date", at: "2045-06-01" }));
  assert.equal(d.kind, "onDate");
  assert.equal(new Date(d.atMs).toISOString().slice(0, 10), "2045-06-01");
  assert.equal(qn.programSpec("keylogger", { trigger: "bogus" }).trigger, "login");
});

test("Messenger entries: one of each kind, as its Workshop writes them", () => {
  // a payload: its effect, run now
  const ice = qn.messengerEntry(qn.programSpec("icebreaker"), { total: 17 });
  assert.equal(ice.contentType, "payload");
  assert.deepEqual(ice.contentData.effect, { type: "icebreaker", duration: 0 });
  assert.equal(ice.contentData.uploadSkill, "Interface");
  // Wipe and Corrupt: the GM rules on them (the files to hit can't be known at the bench)
  assert.equal(qn.messengerEntry(qn.programSpec("wipe")).contentData.effect.type, "adjudicate");
  // a Backdoor: its build
  const bd = qn.messengerEntry(qn.programSpec("backdoor", { admin: "1", lasting: "0" }));
  assert.deepEqual(bd.contentData.effect.params, { username: "", password: "", admin: true, ttlHours: 24 });
  // malware: left behind, with its trigger
  const kl = qn.messengerEntry(qn.programSpec("keylogger", { trigger: "action", action: "unlock", disguise: "note", cover: "lunch.txt" }), { total: 20 });
  assert.equal(kl.contentType, "malware");
  assert.deepEqual([kl.contentData.uploadEffect, kl.contentData.deployable, kl.contentData.uploadTrigger], ["keylog", true, { kind: "onAction", action: "unlock" }]);
  assert.deepEqual([kl.subject, kl.contentData.name, kl.contentData.program, kl.contentData.disguised, kl.contentData.disguiseType], ["lunch.txt", "lunch.txt", "Keylogger", true, "note"]);
  const bomb = qn.messengerEntry(qn.programSpec("logicBomb", { holds: "deployICE" }));
  assert.deepEqual(bomb.contentData.uploadParams, { inner: { effectType: "deployICE", params: {} } });
  const plant = qn.messengerEntry(qn.programSpec("plant"));
  assert.equal(plant.contentData.uploadEffect, undefined, "a Plant is the file itself");
  // a network program: into a node, never disguised
  const worm = qn.messengerEntry(qn.programSpec("worm", { carries: "tap", disguise: "note" }));
  assert.deepEqual([worm.contentType, worm.contentData.uploadEffect, worm.contentData.deployable, worm.contentData.disguised], ["malware", "nodeWorm", false, false]);
  assert.deepEqual(worm.contentData.uploadParams, { every: 3, maxNodes: 6, carry: "tap" });
  // Custom, wherever it runs
  assert.equal(qn.messengerEntry(qn.programSpec("custom", { runs: "machine" })).contentType, "payload");
  assert.equal(qn.messengerEntry(qn.programSpec("custom", { runs: "left", trigger: "login" })).contentData.uploadTrigger.kind, "onLogin");
  assert.equal(qn.messengerEntry(qn.programSpec("custom", { runs: "node" })).contentData.uploadEffect, "nodeCustom");
  // no roll: Messenger's own defaults
  assert.equal("uploadDV" in qn.messengerEntry(qn.programSpec("tap")).contentData, false);
});

/* ------------------------------------------ */
/*  At the bench                              */
/* ------------------------------------------ */

test("writing a payload without Messenger: a Maker project, a failure starts it over, a plain shard with the roll as its DV", async () => {
  const run = netrunner("Lattice", 5, [mats("costly", 2)]);
  rolled.length = 0;
  rolls(12, 19);
  const res = await ProjectOps.start(run, "fabricate", { program: "icebreaker", domain: "net" }, { minutes: "all" });
  let p = ProjectOps.get(run, res.id);
  assert.deepEqual([p.dv, p.minutes, p.skill, p.stat, p.data.program.key], [17, 1440, "Electronics/Security Tech", "tech", "icebreaker"]);
  assert.equal(p.restarts, 1, "12 against DV17: caught halfway, it starts over");
  assert.equal(run.items.get("matcostly").system.amount, 1, "Costly materials, one");
  await ProjectOps.work(run, p.id, "all");
  assert.equal(ProjectOps.get(run, p.id), null, "done");
  const shard = run.items.find((i) => i.getFlag(M, PROGRAM_FLAG));
  const flag = shard.getFlag(M, PROGRAM_FLAG);
  assert.equal(shard.name, "Shard: Icebreaker");
  assert.deepEqual([flag.total, flag.maker, flag.messenger, shard.system.price.market], [19, "Lattice", false, 100]);
  assert.match(shard.system.description.value, /DV 19/);
  assert.match(shard.system.description.value, /Chapter 10, Part 3/);
  assert.deepEqual(rolled.map((r) => r.skill), ["Electronics/Security Tech", "Electronics/Security Tech"]);
  // only a Netrunner who builds
  await assert.rejects(ProjectOps.start(netrunner("Kid", 3), "fabricate", { program: "icebreaker", domain: "net" }));
  await assert.rejects(ProjectOps.start(run, "fabricate", { program: "nope", domain: "net" }), /Pick a program/);
});

test("writing malware and a network program with Messenger: converted on the GM's client, the entry added with the Workshop's content type", async () => {
  const calls = [];
  game.modules.set(NCM, { active: true, api: { v2: { shards: { addEntry: async (ref, e) => (calls.push(["addEntry", ref, e]), { ok: true, data: { messageId: "m1" } }) } } } });
  game.nightcity = { messenger: { convertToDataShard: async (it, config) => (calls.push(["convert", it.name, config]), await it.update({ [`flags.${NCM}.isDataShard`]: true }), { success: true }) } };
  try {
    const run = netrunner("Glitch", 6, [mats("premium", 1), mats("expensive", 1)]);
    rolls(23);
    await ProjectOps.start(run, "fabricate", { program: "keylogger", trigger: "hot", domain: "net" }, { minutes: "all" });
    const shard = run.items.find((i) => i.name === "Shard: Keylogger");
    assert.equal(shard.flags[NCM].isDataShard, true);
    const add = calls.find((c) => c[0] === "addEntry");
    assert.equal(add[1], shard.uuid);
    assert.equal(add[2].contentType, "malware");
    assert.deepEqual([add[2].contentData.uploadEffect, add[2].contentData.sniffDV, add[2].contentData.uploadDV, add[2].contentData.uploadTrigger], ["keylog", 23, undefined, { kind: "onHeat", atLeast: 50 }]);
    assert.equal(add[2].file.filename, "Keylogger");
    assert.equal(shard.getFlag(M, PROGRAM_FLAG).messenger, true);
    // a network program
    calls.length = 0;
    rolls(26);
    await ProjectOps.start(run, "fabricate", { program: "sniffer", domain: "net" }, { minutes: "all" });
    const sn = calls.find((c) => c[0] === "addEntry");
    assert.deepEqual([sn[2].contentType, sn[2].contentData.uploadEffect, sn[2].contentData.deployable], ["malware", "nodeSniffer", false]);
    // and a payload
    calls.length = 0;
    const p = await ProgramOps.makeShard(run, qn.programSpec("scanner"), 15);
    assert.equal(calls.find((c) => c[0] === "addEntry")[2].contentType, "payload");
    assert.equal(p.getFlag(M, PROGRAM_FLAG).messenger, true);
    // a Messenger that refuses: the plain shard stands, nothing thrown
    game.modules.get(NCM).api.v2.shards.addEntry = async () => ({ ok: false, error: "nope" });
    const warn = console.warn;
    console.warn = () => {};
    try {
      const plain = await ProgramOps.makeShard(run, qn.programSpec("patch"), 20);
      assert.ok(plain && plain.getFlag(M, PROGRAM_FLAG).messenger === false);
      game.nightcity.messenger.convertToDataShard = async () => {
        throw new Error("changed");
      };
      const plain2 = await ProgramOps.makeShard(run, qn.programSpec("tap"), 20);
      assert.ok(plain2 && plain2.getFlag(M, PROGRAM_FLAG).messenger === false);
    } finally {
      console.warn = warn;
    }
    // a player can't have the GM convert someone else's shard
    const other = netrunner("Other");
    const theirs = await ProgramOps.makeShard(other, qn.programSpec("jammer"), 10);
    other.testUserPermission = () => false;
    await assert.rejects(ProgramOps._gmMessenger({ item: theirs.uuid }, { id: "p1", isGM: false }));
  } finally {
    game.modules.delete(NCM);
    delete game.nightcity;
  }
});

test("the Downtime panel: a Netrunner's Write a program, its fields and facts", async () => {
  const run = netrunner("Panel", 5, [mats("premium", 1)]);
  const app = { uiState: { downtime: { action: "program", params: { program: { program: "logicBomb", trigger: "date" } } } } };
  let ctx = await DowntimeTab.prepare(app, run);
  const sel = ctx.dt.selected;
  assert.equal(sel.blocked, "");
  assert.deepEqual(sel.fields.map((f) => f.name), ["program", "trigger", "at", "holds", "disguise", "pace", "now"]);
  assert.ok(sel.facts.some((f) => f.value === "DV21"));
  assert.ok(sel.facts.some((f) => /spot it/.test(f.value)));
  let html = render("downtime.hbs", ctx);
  assert.ok(html.includes("Logic Bomb"));
  // a Custom program: name, where it runs, the GM's Price Category
  app.uiState.downtime = { action: "program", params: { program: { program: "custom", runs: "node", category: "luxury" } } };
  ctx = await DowntimeTab.prepare(app, run);
  assert.deepEqual(ctx.dt.selected.fields.map((f) => f.name), ["program", "name", "runs", "category", "text", "pace", "now"]);
  assert.ok(ctx.dt.selected.facts.some((f) => f.value === "DV29" || /Luxury/.test(f.value)));
  render("downtime.hbs", ctx);
  assert.deepEqual([...missingKeys].filter((k) => /NEONHOME\.(ShardProgram|Downtime\.(Action|Blurb)\.program)/.test(k)), []);
  asUser(true);
  chat.length = 0;
});
