/** A Relic Biochip (2.0) that has woken: Stability in place of EMP, no Humanity Loss, a roll every week, the chart's rows. */
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { makeActor, asUser, chat, dice, loadTemplates, render, missingKeys, callHook } from "./helpers/foundry.mjs";

const M = "cpr-neon-at-home";
const HUB = "cpr-neon-hub";
const { Settings } = await import("../scripts/settings.js");
const { RulesConfig } = await import("../scripts/apps/rules-config.js");
Settings.register(RulesConfig);
await import("../scripts/main.js");
const R = await import("../scripts/data/relic.js");
const { RelicOps } = await import("../scripts/home/relic-ops.js");
const { BiomonitorApp } = await import("../scripts/apps/biomonitor-app.js");
loadTemplates();

const chip = (name = "Relic Biochip (2.0)") => ({ _id: "relic", name, type: "cyberware", system: { installedItems: { list: [] } } });
function character(name, items = [], installed = true) {
  const actor = makeActor({
    name, type: "character",
    system: { stats: { emp: { value: 3, max: 6 }, body: { value: 6 }, will: { value: 6 } }, derivedStats: { hp: { value: 40, max: 40 }, humanity: { value: 34, max: 50 } }, installedItems: { list: installed ? items.map((i) => i._id) : [] } }
  }, items);
  actor.isOwner = true;
  // Cyberpunk RED's own sum of the maximum, with what effects add.
  actor.calcMaxHp = () => 40 + [...actor.effects].flatMap((e) => e.changes ?? []).filter((c) => c.key === "bonuses.maxHp").reduce((n, c) => n + Number(c.value), 0);
  return actor;
}
const calendar = { id: "c1", year: 2070, month: 3, day: 1, players: [] };
const hub = { active: true, api: { listCalendars: () => [calendar] } };

beforeEach(async () => {
  asUser(true);
  chat.length = 0;
  dice.next = [];
  game.modules.delete(HUB);
  await game.settings.set(M, "relicScale", "stab");
});

test("Stability on paper: STAB from what's left, the week's dice, the rows reached, the HP it takes, the weeks gone by", () => {
  assert.deepEqual(R.normalizeRelic(undefined), { awake: false, points: 10, scale: 1, emp: 0, at: null });
  assert.equal(R.stabOf({ points: 10, scale: 1 }), 10);
  assert.equal(R.stabOf({ points: 99, scale: 10 }), 9);
  assert.equal(R.stabOf({ points: 0, scale: 10 }), 0);
  assert.deepEqual([R.weekDice(10), R.weekDice(5), R.weekDice(4), R.weekDice(4, true), R.weekDice(7, true)], [2, 2, 4, 3, 1]);
  assert.deepEqual(R.rowsReached(11, 10), [10], "waking");
  assert.deepEqual(R.rowsReached(10, 7), [9, 8, 7]);
  assert.deepEqual(R.rowsReached(7, 7), []);
  assert.deepEqual(R.rowsReached(2, -3), [1, 0]);
  assert.deepEqual([R.hpLost(10), R.hpLost(5), R.hpLost(4), R.hpLost(3), R.hpLost(0)], [0, 5, 5, 10, 10]);
  const lost = R.loseStability({ awake: true, points: 10, scale: 1, emp: 6 }, 7);
  assert.deepEqual([lost.before, lost.after, lost.lost, lost.rows, lost.relic.points], [10, 3, 7, [9, 8, 7, 6, 5, 4, 3], 3]);
  assert.deepEqual(R.loseStability({ awake: true, points: 3, scale: 1 }, 9).relic.points, 0, "never below nothing");
  const slow = R.loseStability({ awake: true, points: 100, scale: 10 }, 7);
  assert.deepEqual([slow.after, slow.rows, slow.relic.points], [9, [9], 93]);
  const at = { cal: "c1", day: 100 };
  assert.equal(R.weeksDue({ awake: true, at }, { cal: "c1", day: 106 }), 0);
  assert.equal(R.weeksDue({ awake: true, at }, { cal: "c1", day: 107 }), 1);
  assert.equal(R.weeksDue({ awake: true, at }, { cal: "c1", day: 121 }), 3);
  assert.equal(R.weeksDue({ awake: true, at }, { cal: "c2", day: 121 }), 0, "another calendar's days");
  assert.equal(R.weeksDue({ awake: false, at }, { cal: "c1", day: 121 }), 0);
  for (const n of ["Relic Biochip (2.0)", "relic biochip 2.0"]) assert.ok(R.RELIC.test(n), n);
  assert.equal(R.RELIC.test("Relic Biochip (1.0)"), false);
});

test("without the chip nothing is read, written or shown; with it in and asleep, only the GM's switch", async () => {
  const plain = character("Plain");
  assert.equal(RelicOps.state(plain), null);
  assert.equal(RelicOps.guard(plain, { "system.derivedStats.humanity.value": 20 }), false);
  await assert.rejects(RelicOps.wake(plain), /no Relic Biochip/);
  await assert.rejects(RelicOps.week(plain), /hasn't woken/);
  await RelicOps.syncEffect(plain);
  assert.equal(await RelicOps.weeksCheck(), 0);
  assert.deepEqual([plain.flags, plain.effects.size, chat.length], [{}, 0, 0]);
  const one = character("One", [chip("Relic Biochip (1.0)")]);
  assert.equal(RelicOps.state(one), null, "a Relic 1.0 only shows its engram");
  const loose = character("Loose", [chip()], false);
  assert.equal(RelicOps.state(loose), null, "not installed");
  const v = character("V", [chip()]);
  assert.deepEqual(RelicOps.state(v), { awake: false, points: 10, scale: 1, emp: 0, at: null, stab: null });
  const changes = { "system.derivedStats.humanity.value": 20 };
  assert.equal(RelicOps.guard(v, changes), false, "asleep: Humanity Loss lands as ever");
  assert.equal(changes["system.derivedStats.humanity.value"], 20);
  await assert.rejects(RelicOps.week(v), /hasn't woken/);
  // On the Biomonitor: nothing for the one, the switch for the other.
  const bio = new BiomonitorApp();
  bio.tab = "biomonitor";
  bio.actorId = plain.id;
  const none = await bio._prepareContext();
  assert.equal(none.bio.relic, null);
  assert.ok(!render("shell.hbs", none).includes("nah-relic"));
  bio.actorId = v.id;
  const asleep = await bio._prepareContext();
  assert.deepEqual(asleep.bio.relic, { awake: false, canWake: true });
  assert.match(render("shell.hbs", asleep), /data-action="bioRelicWake"/);
});

test("the engram wakes: STAB 10, Empathy by the EMP they started with, and no Humanity Loss from then on", async () => {
  const v = character("V", [chip()]);
  const st = await RelicOps.wake(v, { emp: 6 });
  assert.deepEqual([st.awake, st.stab, st.emp, st.scale], [true, 10, 6, 1]);
  assert.equal(v.system.stats.emp.value, 6, "Empathy Checks go by it");
  assert.match(chat.at(-1).content, /wakes with the engram/);
  assert.match(chat.at(-1).content, /STAB 10<\/b>: A second life/);
  assert.ok(chat.at(-1).whisper.length, "for the bearer's players and the GM");
  assert.equal((await RelicOps.wake(v, { emp: 2 })).emp, 6, "it wakes once");
  // A Humanity Loss on its way in (new chrome, a horror): the update goes through with the number put back.
  const flat = { "system.derivedStats.humanity.value": 27, "system.stats.emp.value": 2, name: "V" };
  assert.equal(RelicOps.guard(v, flat), true);
  assert.deepEqual(flat, { "system.derivedStats.humanity.value": 34, "system.stats.emp.value": 6, name: "V" });
  const nested = { system: { derivedStats: { humanity: { value: 10 } } } };
  assert.equal(RelicOps.guard(v, nested), true);
  assert.equal(nested.system.derivedStats.humanity.value, 34);
  const gain = { "system.derivedStats.humanity.value": 40 };
  assert.equal(RelicOps.guard(v, gain), false, "Humanity coming back is left alone");
  assert.equal(gain["system.derivedStats.humanity.value"], 40);
  assert.equal(RelicOps.guard(v, { "system.derivedStats.hp.value": 3 }), false);
  // The hook itself never cancels the write, and says what it held off.
  const before = chat.length;
  const hooked = { "system.derivedStats.humanity.value": 20 };
  assert.notEqual(callHook("preUpdateActor", v, hooked, {}, game.user.id), false);
  assert.equal(hooked["system.derivedStats.humanity.value"], 34);
  await new Promise((r) => setTimeout(r, 5));
  assert.match(chat.slice(before).map((m) => m.content).join(" "), /Humanity Loss doesn't land/);
});

test("a week costs 2d6 Stability, 4d6 below STAB 5, 1d6 less when restful: rolled in the open, with the chart's rows and the HP it takes", async () => {
  const v = character("V", [chip()]);
  await RelicOps.wake(v, { emp: 6 });
  chat.length = 0;
  dice.next = [3];
  const w1 = await RelicOps.week(v);
  assert.deepEqual([w1.before, w1.after, w1.rows, w1.roll], [10, 7, [9, 8, 7], 3]);
  assert.deepEqual([chat[0].rolls[0].formula, chat[0].flavor], ["2d6", "V: a week with the engram"], "the dice in chat");
  assert.match(chat[1].content, /loses 3 Stability: STAB 10 to 7/);
  assert.match(chat[1].content, /STAB 8<\/b>: The dread arrives/);
  assert.equal(v.effects.size, 0);
  // A restful week: one die less.
  dice.next = [2];
  const w2 = await RelicOps.week(v, { restful: true });
  assert.deepEqual([chat.at(-2).rolls[0].formula, w2.after], ["1d6", 5]);
  // STAB 5: maximum HP −5, as an effect Cyberpunk RED adds in, and the maximum counted again.
  assert.deepEqual([...v.effects][0].changes, [{ key: "bonuses.maxHp", mode: 2, value: "-5" }]);
  assert.deepEqual(v.system.derivedStats.hp, { value: 35, max: 35 });
  // The GM's dramatic moment (from STAB 8 down): 1d6, two Actions, and on a 6 at STAB 5 or lower the engram drives.
  dice.next = [6];
  const m = await RelicOps.moment(v);
  assert.deepEqual([chat.at(-2).rolls[0].formula, m.after], ["1d6", 0]);
  assert.match(chat.at(-1).content, /Two Actions go/);
  assert.match(chat.at(-1).content, /the engram drives the body/);
  assert.match(chat.at(-1).content, /STAB 0<\/b>: Nothing left/);
  assert.deepEqual(v.system.derivedStats.hp, { value: 30, max: 30 });
  // Below 5 it's 4d6 a week (3d6 restful); nothing goes below nothing.
  dice.next = [14];
  await RelicOps.week(v);
  assert.equal(chat.at(-2).rolls[0].formula, "4d6");
  assert.equal(RelicOps.state(v).stab, 0);
  // Not before STAB 8.
  const fresh = character("Fresh", [chip()]);
  await RelicOps.wake(fresh);
  assert.equal(RelicOps.state(fresh).emp, 6, "the EMP stat's own maximum, when nobody says");
  await assert.rejects(RelicOps.moment(fresh), /still above 8/);
  // The chip comes out: what it took from the body goes with it.
  v.items.delete("relic");
  await RelicOps.syncEffect(v);
  assert.equal(v.effects.size, 0);
  assert.equal(v.system.derivedStats.hp.max, 40);
  assert.deepEqual([...missingKeys].filter((k) => /Relic/.test(k)), []);
});

test("the slower reading: the dice come off a track of 100, ten to a point of STAB", async () => {
  await game.settings.set(M, "relicScale", "track");
  const v = character("V", [chip()]);
  const st = await RelicOps.wake(v, { emp: 5 });
  assert.deepEqual([st.points, st.scale, st.stab], [100, 10, 10]);
  dice.next = [7];
  const w = await RelicOps.week(v);
  assert.deepEqual([w.after, w.rows, w.relic.points], [9, [9], 93]);
  assert.match(chat.at(-1).content, /93 of 100 on the track/);
  // The scale is the one it woke on, whatever the setting says later.
  await game.settings.set(M, "relicScale", "stab");
  assert.equal(RelicOps.state(v).scale, 10);
});

test("a week on Neon Hub's calendar: the lead GM gets a whispered card to roll it, once for each week", async () => {
  game.modules.set(HUB, hub);
  Object.assign(calendar, { year: 2070, month: 3, day: 1 });
  const v = character("V", [chip()]);
  await RelicOps.wake(v, { emp: 6 });
  const woke = RelicOps.state(v).at;
  assert.equal(woke.cal, "c1");
  chat.length = 0;
  calendar.day = 7;
  assert.equal(await RelicOps.weeksCheck(), 0, "six days");
  calendar.day = 8;
  assert.equal(await RelicOps.weeksCheck(), 1);
  assert.equal(chat.length, 1);
  assert.deepEqual(chat[0].whisper, game.users.filter((u) => u.isGM).map((u) => u.id));
  assert.match(chat[0].content, /A week has gone by for <b>V<\/b>/);
  assert.match(chat[0].content, /data-nah-relic="week"[^>]*data-actor="Actor\./);
  assert.match(chat[0].content, /data-nah-relic="restful"/);
  assert.equal(await RelicOps.weeksCheck(), 0, "asked once");
  // A player's client asks nothing.
  asUser(false);
  calendar.day = 20;
  assert.equal(await RelicOps.weeksCheck(), 0);
  asUser(true);
  // Rolled: that week is counted, and with another one behind them the GM is asked again.
  calendar.day = 16;
  dice.next = [4];
  await RelicOps.week(v);
  assert.equal(RelicOps.state(v).at.day, woke.day + 7);
  assert.match(chat.at(-1).content, /A week has gone by for <b>V<\/b> and the engram \(STAB 6\)/);
  dice.next = [2];
  await RelicOps.week(v, { restful: true });
  assert.equal(RelicOps.state(v).at.day, woke.day + 14);
  assert.equal(await RelicOps.weeksCheck(), 0, "nothing more is due");
  // On the Biomonitor: Stability, the rows reached, the rolls.
  const bio = new BiomonitorApp();
  bio.tab = "biomonitor";
  bio.actorId = v.id;
  const ctx = await bio._prepareContext();
  assert.deepEqual([ctx.bio.relic.stab, ctx.bio.relic.rows.map((r) => r.n), ctx.bio.relic.dice, ctx.bio.relic.canMoment], [4, [10, 9, 8, 7, 6, 5, 4], 4, true]);
  const html = render("shell.hbs", ctx);
  assert.match(html, /STAB 4/);
  assert.match(html, /data-action="bioRelicWeek"/);
  assert.match(html, /data-action="bioRelicMoment"/);
  assert.deepEqual([...missingKeys].filter((k) => /Relic/.test(k)), []);
});

test("the chip's chance: a dying bearer's 1d100 wakes it on 10 or less, and does nothing above", async () => {
  const v = character("V", [chip()]);
  dice.next = [11];
  assert.deepEqual(await RelicOps.chance(v), { roll: 11, woke: false });
  assert.equal(RelicOps.awake(v), false, "11 or more: nothing happens");
  assert.match(chat.at(-1).content, /stays silent/);
  dice.next = [10];
  assert.deepEqual(await RelicOps.chance(v, { emp: 6 }), { roll: 10, woke: true });
  assert.equal(RelicOps.state(v).stab, 10, "10 or less: the engram wakes");
  const n = chat.length;
  assert.deepEqual(await RelicOps.chance(v), { roll: 0, woke: true }, "already awake: no roll");
  assert.equal(chat.length, n);
  await assert.rejects(RelicOps.chance(character("Plain")), /no Relic Biochip/);
});
