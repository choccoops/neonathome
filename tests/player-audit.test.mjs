/** What happens when the person at the keyboard is a player: whose character it is, who's asked, and what the GM's client works out for itself. */
import { test, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { makeActor, asUser, asGM, withGM, chat, dice, dialogs, hooks, callHook } from "./helpers/foundry.mjs";

const M = "cpr-neon-at-home";
globalThis.CONFIG ??= {};
CONFIG.statusEffects ??= [];
const { Settings } = await import("../scripts/settings.js");
const { RulesConfig } = await import("../scripts/apps/rules-config.js");
Settings.register(RulesConfig);
await import("../scripts/main.js");
const { CPR } = await import("../scripts/cpr.js");
const { HomeSocket } = await import("../scripts/socket.js");
const { HomeOps, RuleBlock } = await import("../scripts/home/ops.js");
const { PatientOps, ASK_QUERY } = await import("../scripts/home/patient-ops.js");
const { DowntimeOps } = await import("../scripts/home/downtime-ops.js");
const { LifeOps } = await import("../scripts/home/life-ops.js");
const { ProjectOps } = await import("../scripts/home/project-ops.js");
const { MaintOps } = await import("../scripts/home/maint-ops.js");
const { RelicOps } = await import("../scripts/home/relic-ops.js");
const { HeldOps } = await import("../scripts/home/held-ops.js");
const { DiveOps, WATCH_HIT } = await import("../scripts/home/dive-ops.js");
const { BoardOps, BOARD_HIT } = await import("../scripts/home/board-ops.js");
const { SocialOps } = await import("../scripts/home/social-ops.js");
PatientOps.init();
HomeOps.init();
SocialOps.init();
await game.settings.set(M, "downtimeOn", true);

// the other player, whose character it is
const p2 = { id: "p2", name: "Other player", isGM: false, active: false, asked: [], answer: "yes", async query(name, data, { timeout }) {
  this.asked.push({ name, data, timeout });
  return this.answer;
} };
game.users.push(p2);
after(() => game.users.splice(game.users.indexOf(p2), 1));

const player = game.users.find((u) => u.id === "p1");

const MT = [{ name: "Medical Tech Skill", rank: 4 }, { name: "Surgery Skill", rank: 4 }];
const character = (name, owner, items = [], extra = {}) => makeActor({
  name, type: "character", ownership: { default: 0, [owner]: 3 },
  system: { stats: { body: { value: 6 }, int: { value: 5 } }, derivedStats: { hp: { value: 10, max: 40 }, humanity: { value: 30, max: 50 } }, wealth: { value: 5000, transactions: [] } }, ...extra
}, items);
const medtech = (items = []) => character("Doc", "p1", [{ _id: "role0", name: "Medtech", type: "role", system: { rank: 6, abilities: MT } }, ...items]);
const RIBS = { _id: "ribs", name: "Broken Ribs", type: "criticalInjury", system: { treatment: { type: "paramedicSurgery", dvParamedic: 15, dvSurgery: 13 } } };
const humanity = (a) => a.system.derivedStats.humanity.value;
let rolled = 0;
const rolls = (total) => {
  rolled = 0;
  CPR.skillCheck = async () => (rolled++, { total, html: "<roll>", critFail: false, critSuccess: false });
};

beforeEach(() => {
  asUser(false);
  chat.length = 0;
  dice.next = [];
  dialogs.next = null;
  dialogs.shown.length = 0;
  p2.active = false;
  p2.answer = "yes";
  p2.asked.length = 0;
  PatientOps._agreed.clear();
  game.combat = null;
});

/* ------------------------------------------ */
/*  The stand-ins                             */
/* ------------------------------------------ */

test("the test documents refuse a player what Foundry's server refuses", async () => {
  const theirs = character("Nix", "p2", [RIBS]);
  await assert.rejects(theirs.update({ name: "x" }), /lacks permission/);
  await assert.rejects(theirs.setFlag(M, "x", 1), /lacks permission/);
  await assert.rejects(theirs.items.get("ribs").update({ name: "x" }), /lacks permission/);
  await assert.rejects(theirs.deleteEmbeddedDocuments("Item", ["ribs"]), /lacks permission/);
  await assert.rejects(game.settings.set(M, "downtimeOn", false), /lacks permission/);
  await assert.rejects(Item.create({ name: "x", type: "gear" }), /lacks permission/);
  const gms = await asGM(() => ChatMessage.create({ content: "" }));
  await assert.rejects(gms.setFlag(M, "x", 1), /lacks permission/);
  await character("Vex", "p1").setFlag(M, "x", 1);
});

/* ------------------------------------------ */
/*  A Medtech and someone else's character    */
/* ------------------------------------------ */

test("the patient's player is asked before anything's spent; a no, or no answer, costs nothing", async () => {
  const doc = medtech();
  const patient = character("Nix", "p2", [RIBS]);
  p2.active = true;
  rolls(20);
  for (const [answer, says] of [["no", /said no/], ["late", /nobody answered/]]) {
    p2.answer = answer;
    await assert.rejects(withGM(() => DowntimeOps.perform(doc, "therapy", { patient: patient.id })), (e) => e instanceof RuleBlock && says.test(e.message));
  }
  assert.deepEqual([rolled, doc.system.wealth.value, humanity(patient)], [0, 5000, 30]);
  assert.deepEqual(p2.asked[0].data, { doctor: "Doc", patient: "Nix", kind: "therapy", what: p2.asked[0].data.what });
  assert.equal(p2.asked[0].name, ASK_QUERY);
  assert.ok(p2.asked[0].data.what.length > 3 && !p2.asked[0].data.what.includes("NEONHOME"));
  // yes: one question for the whole treatment, and the next one is asked again
  p2.answer = "yes";
  p2.asked.length = 0;
  dice.next = [7];
  const res = await withGM(() => DowntimeOps.perform(doc, "therapy", { patient: patient.id }));
  assert.deepEqual([res.healed, humanity(patient), doc.system.wealth.value], [7, 37, 4000]);
  assert.equal(p2.asked.length, 1);
  assert.equal(dialogs.shown.length, 0, "the GM isn't asked too");
  p2.answer = "no";
  await assert.rejects(withGM(() => DowntimeOps.perform(doc, "therapy", { patient: patient.id })), /said no/);
});

test("with the patient's player away the GM is asked; closing the question is a no", async () => {
  const doc = medtech();
  const patient = character("Nix", "p2", [RIBS]);
  rolls(15);
  dialogs.next = null;
  await assert.rejects(withGM(() => DowntimeOps.perform(doc, "treat", { patient: patient.id, injury: "ribs" })), /said no/);
  assert.ok(patient.items.get("ribs"));
  dialogs.next = "yes";
  await withGM(() => DowntimeOps.perform(doc, "treat", { patient: patient.id, injury: "ribs" }));
  assert.equal(patient.items.get("ribs"), undefined);
  assert.equal(dialogs.shown.length, 2);
  assert.match(dialogs.shown[1].content, /<b>Doc<\/b> wants to treat <b>Nix<\/b>: Broken Ribs/);
});

test("a question left open closes itself, as no answer", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const real = foundry.applications.api.DialogV2.wait;
  foundry.applications.api.DialogV2.wait = (o) => new Promise((resolve) => o.render({}, { close: () => resolve(null) }));
  try {
    const asked = PatientOps._dialog({ doctor: "Doc", patient: "Nix", kind: "dose", what: "" });
    t.mock.timers.tick(90_000);
    assert.equal(await asked, "late");
  } finally {
    foundry.applications.api.DialogV2.wait = real;
  }
});

test("your own second character needs nobody's word, nor a GM", async () => {
  const doc = medtech();
  const mine = character("Spare", "p1", [RIBS]);
  rolls(15);
  await DowntimeOps.perform(doc, "treat", { patient: mine.id, injury: "ribs" });
  assert.equal(mine.items.size, 0);
  assert.equal(dialogs.shown.length, 0);
});

test("with no GM online the Medtech is told at once, and nothing's spent", async () => {
  const doc = medtech();
  const patient = character("Nix", "p2", [RIBS]);
  rolls(20);
  const { activeGM } = game.users;
  const gm = game.users.find((u) => u.id === "gm");
  game.users.activeGM = null;
  gm.active = false;
  try {
    for (const [id, p] of [["treat", { injury: "ribs" }], ["therapy", {}], ["bodysculpt", { kind: "exotic" }]]) {
      const run = id === "bodysculpt" ? LifeOps.bodysculpt(doc, { patient: patient.id, ...p }) : DowntimeOps.perform(doc, id, { patient: patient.id, ...p });
      await assert.rejects(run, (e) => e instanceof RuleBlock && /needs a GM online/.test(e.message), id);
    }
  } finally {
    game.users.activeGM = activeGM;
    gm.active = true;
  }
  assert.deepEqual([rolled, doc.system.wealth.value], [0, 5000]);
});

test("a request from the console: the amount is the therapy's own, whatever it says, and it's still asked", async () => {
  const doc = medtech();
  const patient = character("Nix", "p2", [RIBS]);
  const send = (payload, op = "patientApply") => withGM(() => HomeSocket.request(op, { doctor: doc.uuid, patient: patient.uuid, ...payload }));
  // straight to the result: the GM's asked all the same
  await assert.rejects(send({ kind: "therapy", detail: "standard", total: 30 }), /said no/);
  dialogs.next = "yes";
  dice.next = [4];
  await send({ kind: "therapy", detail: "standard", total: 30, amount: 999, change: { op: "humanity", amount: 999 } });
  assert.equal(humanity(patient), 34);
  // the same thing sent twice at once: one question, and its yes is good for one
  dialogs.next = "yes";
  const before = dialogs.shown.length;
  dice.next = [1, 1];
  const twice = await asGM(() => Promise.allSettled([1, 2].map(() => HomeSocket.run("patientApply", { doctor: doc.uuid, patient: patient.uuid, kind: "therapy", detail: "standard", total: 30 }, player))));
  assert.deepEqual(twice.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
  assert.deepEqual([dialogs.shown.length - before, humanity(patient)], [1, 35]);
  await asGM(() => patient.update({ "system.derivedStats.humanity.value": 34 }));
  dice.next = [];
  // kinds and therapies that aren't
  for (const bad of [{ kind: "humanity", amount: 50 }, { kind: "therapy", detail: "constructor" }, { kind: "sculpt", detail: "__proto__" }, { kind: "treat", detail: "role0" }]) await assert.rejects(send(bad));
  // a doctor who isn't theirs
  await assert.rejects(withGM(() => HomeSocket.request("patientAsk", { doctor: patient.uuid, patient: doc.uuid, kind: "treat", detail: "x" })), /can't open that/);
  // the old ways in are gone
  await assert.rejects(send({ change: { op: "humanity", amount: 9 } }, "downtimePatient"), /Unknown operation/);
  assert.equal(humanity(patient), 34);
  // a dose: taken from the Medtech on the GM's client, 1d6, and only if they have one
  await assert.rejects(send({ kind: "dose" }), /dose/i);
  await doc.createEmbeddedDocuments("Item", [{ name: "Immunosuppressant", type: "drug", system: { amount: 1 } }]);
  dialogs.next = "yes";
  dice.next = [5];
  await withGM(() => DowntimeOps._dose(doc, { patient: patient.id }));
  assert.equal(humanity(patient), 39);
  assert.equal(patient.getFlag(M, "immuno").gained, 5);
  assert.equal(doc.items.find((i) => i.type === "drug"), undefined);
});

test("exotic bodysculpting: 4d6 rolled on the GM's side, after the patient agreed", async () => {
  const doc = medtech();
  const patient = character("Nix", "p2");
  rolls(17);
  await assert.rejects(withGM(() => LifeOps.bodysculpt(doc, { patient: patient.id, kind: "exotic" })), /said no/);
  assert.equal(doc.system.wealth.value, 5000);
  dialogs.next = "yes";
  dice.next = [12];
  const res = await withGM(() => LifeOps.bodysculpt(doc, { patient: patient.id, kind: "exotic" }));
  assert.deepEqual([res.lost, humanity(patient), doc.system.wealth.value], [12, 18, 4500]);
});

test("a shop repair is paid for once it's done; a refused one isn't", async () => {
  const mech = character("Mech", "p1");
  const other = character("Nix", "p2", [{ _id: "gun", name: "Rifle", type: "weapon", system: { price: { market: 500 } }, flags: { [M]: { item: { condition: "destroyed" } } } }]);
  const go = () => withGM(() => ProjectOps.shop(mech, { owner: other, item: "gun" }));
  await assert.rejects(go(), /said no/);
  assert.equal(mech.system.wealth.value, 5000);
  dialogs.next = "yes";
  await go();
  assert.ok(mech.system.wealth.value < 5000);
  assert.ok(!other.items.get("gun").getFlag(M, "item").condition);
});

test("a finished repair stays on the list until its owner takes it back", async () => {
  const mech = character("Mech", "p1");
  const other = character("Nix", "p2", [{ _id: "gun", name: "Rifle", type: "weapon", system: {}, flags: { [M]: { item: { condition: "destroyed" } } } }]);
  const p = { id: "rep1", kind: "repair", label: "Rifle", skill: "Weaponstech", dv: 10, minutes: 60, done: 60, check: "passed", data: { owner: other.uuid, item: "gun" } };
  await ProjectOps._put(mech, p);
  await assert.rejects(withGM(() => ProjectOps.work(mech, "rep1")), /said no/);
  assert.equal(ProjectOps.list(mech).length, 1);
  dialogs.next = "yes";
  await withGM(() => ProjectOps.work(mech, "rep1"));
  assert.equal(ProjectOps.list(mech).length, 0);
  assert.ok(!other.items.get("gun").getFlag(M, "item").condition);
});

test("maintenance on gear that isn't yours stops before the roll", async () => {
  const other = character("Nix", "p2", [{ _id: "gun", name: "Rifle", type: "weapon", system: {} }]);
  rolls(20);
  await assert.rejects(MaintOps.check(other, "gun", { mechanic: character("Mech", "p1") }), /isn't yours/);
  assert.equal(rolled, 0);
});

/* ------------------------------------------ */
/*  The home                                  */
/* ------------------------------------------ */

test("gear only comes out of a vehicle the GM put in the garage, not one a player wrote there", async () => {
  const mine = character("Vex", "p1");
  const van = makeActor({ name: "Arasaka van", type: "character", ownership: { default: 0 } }, [{ _id: "crate", name: "Crate", type: "gear", system: { amount: 1 } }]);
  await mine.setFlag(M, "home", { vehicles: [{ uuid: van.uuid, bay: 0 }] });
  const ask = () => withGM(() => HomeSocket.request("transfer", { actor: mine.uuid, from: van.uuid, to: mine.uuid, item: "crate", amount: 1 }));
  await assert.rejects(ask(), /isn't part of your character's home/);
  await asGM(async () => {
    await HomeOps.removeVehicle(mine, van.uuid);
    await HomeOps.addVehicle(mine, van.uuid);
  });
  await ask();
  assert.deepEqual([van.items.size, mine.items.size], [0, 1]);
  await asGM(() => HomeOps.removeVehicle(mine, van.uuid));
  assert.deepEqual(HomeOps.garages(van), []);
});

test("a stash follows its character to a new player", async () => {
  const actor = character("Vex", "p2");
  const stash = makeActor({ name: "Stash", type: "container", ownership: { default: 0, p2: 3 }, flags: { [M]: { stashOf: actor.uuid } } });
  await asGM(() => actor.setFlag(M, "home", { stash: stash.uuid }));
  actor.ownership = { default: 0, p1: 3 };
  await HomeOps.syncStashOwners(actor);
  assert.equal(stash.isOwner, false, "the lead GM's to do");
  await asGM(() => HomeOps.syncStashOwners(actor));
  assert.equal(stash.isOwner, true);
});

/* ------------------------------------------ */
/*  Once, and by whom                         */
/* ------------------------------------------ */

test("Maximum Humanity is written by one client, however many own the character", async () => {
  const actor = makeActor({ name: "Shared", type: "character", ownership: { default: 0, p1: 3, p0: 3 } });
  Object.setPrototypeOf(actor, Actor.prototype);
  const real = LifeOps.syncMaxHumanity;
  let n = 0;
  LifeOps.syncMaxHumanity = async () => n++;
  const p0 = { id: "p0", name: "Co-owner", isGM: false, active: true };
  const change = async () => {
    callHook("updateItem", { type: "cyberware", parent: actor, flags: {}, system: {}, getFlag() {} }, {}, {}, "gm");
    await new Promise((r) => setTimeout(r, 450));
    return n;
  };
  game.users.push(p0);
  try {
    assert.equal(await change(), 0, "p0 comes first");
    p0.active = false;
    assert.equal(await change(), 1);
  } finally {
    game.users.splice(game.users.indexOf(p0), 1);
    LifeOps.syncMaxHumanity = real;
  }
});

test("a GM who leaves while asked is said at once, and a rule that stopped a request stays a warning", async () => {
  const sent = [];
  let receive = null;
  game.socket = { on: (name, fn) => (receive = fn), emit: (name, msg) => sent.push(msg) };
  try {
    HomeSocket.init();
    const asked = HomeSocket.request("x", {});
    for (const fn of hooks.get("userConnected")) fn({ id: "gm" }, false);
    await assert.rejects(asked, (e) => e instanceof RuleBlock && /GM left/.test(e.message));
    const again = HomeSocket.request("x", {});
    await receive({ kind: "response", requestId: sent.at(-1).requestId, targetId: "p1", ok: false, rule: true, error: "No." }, "gm");
    await assert.rejects(again, RuleBlock);
  } finally {
    delete game.socket;
  }
});

test("someone waiting on an answer doesn't hold up the others' requests", async () => {
  let answer;
  HomeSocket.register("slow", () => new Promise((r) => (answer = r)), { queued: false });
  HomeSocket.register("quick", async () => "done");
  const slow = HomeSocket.run("slow", {}, game.user);
  assert.equal(await HomeSocket.run("quick", {}, game.user), "done");
  answer("yes");
  assert.equal(await slow, "yes");
});

test("the GM's part of the Relic stays the GM's", async () => {
  const a = character("Jax", "p1", [], { flags: { [M]: { relic: { awake: true, points: 5, scale: 1 } } } });
  await assert.rejects(RelicOps.moment(a), /Only the GM/);
  await assert.rejects(RelicOps.sleep(a), /Only the GM/);
});

/* ------------------------------------------ */
/*  Chat cards and the NET                    */
/* ------------------------------------------ */

test("a damage button on someone else's card says so before the dice are rolled", async () => {
  const a = character("Runner", "p1");
  const card = (key) => asGM(() => ChatMessage.create({ content: "", flags: { [M]: { [key]: { attacker: a.uuid, formula: "1d6", who: "Vale", targetName: "Vale" } } } }));
  for (const [key, fn] of [[WATCH_HIT, (m) => DiveOps.damageWatcher(m)], [BOARD_HIT, (m) => BoardOps.damage(m)]]) {
    const m = await card(key);
    chat.length = 0;
    await assert.rejects(fn(m), /That card is GM's/);
    assert.equal(chat.length, 0);
  }
});

test("Jacking Out with no GM to record the nodes a Virus keeps: the runner chooses", async () => {
  const layout = { name: "Tower", difficulty: "basic", demon: null, virus: "a1", floors: [{ key: "a1", branch: "a", depth: 1, from: null, kind: "node", dv: 6, ice: [] }] };
  const item = await asGM(() => DiveOps.create({}, layout));
  const a = character("Ivo", "p1", [
    { _id: "chair", name: "Netrunning Chair", type: "gear", system: {} }, { _id: "role", name: "Netrunner", type: "role", system: { rank: 4, abilities: [] } },
    { _id: "deck", name: "Deck", type: "cyberdeck", system: { equipped: "equipped", installedItems: { list: [], slots: 9 } } }
  ]);
  await DiveOps.jackIn(a, item.uuid, { rig: "chair" });
  const real = HeldOps.canKeep;
  const keep = HeldOps.keep;
  const warned = [];
  const { warn } = ui.notifications;
  ui.notifications.warn = (m) => warned.push(m);
  try {
    HeldOps.canKeep = async () => false;
    HeldOps.keep = async () => {
      throw new RuleBlock("This needs a GM online.");
    };
    dialogs.next = false;
    await DiveOps.jackOut(a);
    assert.ok(DiveOps.dive(a), "still under");
    dialogs.next = true;
    await DiveOps.jackOut(a);
    assert.ok(!DiveOps.dive(a));
    assert.match(warned.join(), /weren't recorded: This needs a GM online/);
  } finally {
    HeldOps.canKeep = real;
    HeldOps.keep = keep;
    ui.notifications.warn = warn;
  }
  assert.equal(await HeldOps.canKeep(a, { virusHolds: [] }), true, "nothing to keep: nothing to ask");
});

/* ------------------------------------------ */
/*  Patchwork                                 */
/* ------------------------------------------ */

test("a push higher than the character could roll, or evidence that isn't any, gets nowhere", async () => {
  await asGM(async () => {
    await game.settings.set(M, "social", {});
    await game.settings.set(M, "socialRules", {});
  });
  const a = character("Lyra", "p1", [{ _id: "role", name: "Media", type: "role", system: { rank: 4, abilities: [] } }]);
  a.hasPlayerOwner = true;
  await withGM(async () => {
    const acc = await SocialOps.createAccount(a, { handle: "lyra" });
    const post = await SocialOps.post(acc.id, { text: "The ledger." });
    await assert.rejects(SocialOps._ask({ op: "push", post: post.id, actor: a.uuid, total: 500, critFail: false }), /more than Lyra can roll/);
    assert.ok(!SocialOps.state.posts[0].pushed);
    dice.next = [9];
    const res = await SocialOps._ask({ op: "publish", post: post.id, actor: a.uuid, evidence: "length" });
    assert.equal(res.target, 3, "Believability at Rank 4, nothing added");
    assert.equal(res.believed, false);
  });
});
