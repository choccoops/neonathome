/** Dark Urge (and what became of Dark Appetite), Rimbo and School of One (Cyberpunk: The Unification Era, Chapter 17). */
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { makeActor, asUser, chat, dice, dialogs, loadTemplates, render, missingKeys, callHook } from "./helpers/foundry.mjs";

const M = "cpr-neon-at-home";
const HUB = "cpr-neon-hub";
const { Settings } = await import("../scripts/settings.js");
const { RulesConfig } = await import("../scripts/apps/rules-config.js");
Settings.register(RulesConfig);
await import("../scripts/main.js");
const P = await import("../scripts/data/perks.js");
const U = await import("../scripts/data/urge.js");
const { TEACHERS, trainingWeek, crewTeacher } = await import("../scripts/data/living.js");
const { PerkOps } = await import("../scripts/home/perk-ops.js");
const { UrgeOps } = await import("../scripts/home/urge-ops.js");
const { IPOps } = await import("../scripts/home/ip-ops.js");
const { LifeOps } = await import("../scripts/home/life-ops.js");
const { PerksApp } = await import("../scripts/apps/perks-app.js");
loadTemplates();
await game.settings.set(M, "downtimeOn", true);

const DAY = 86400;
const calendar = { id: "c1", year: 2070, month: 3, day: 1, players: [] };
const skill = (name, level, skillType = "generic") => ({ name, type: "skill", system: { level, category: "fightingSkills", stat: "dex", difficulty: /^Martial/.test(name) ? "difficult" : "typical", skillType, description: { value: "<p>Mine.</p>" } } });
function character(name, { stats = {}, items = [], flags = {} } = {}) {
  const s = { int: 5, ref: 5, dex: 5, tech: 5, cool: 6, will: 5, luck: 5, move: 5, body: 5, emp: 5, ...stats };
  const actor = makeActor({
    name, type: "character", flags,
    system: {
      stats: Object.fromEntries(Object.entries(s).map(([k, v]) => [k, { value: v, max: v }])),
      derivedStats: { hp: { value: 40, max: 40 }, humanity: { value: 50, max: 50 } },
      lifestyle: { lifeStyle: { description: "Kibble", cost: 100 } }, wealth: { value: 10000, transactions: [] }, improvementPoints: { value: 500 }
    }
  }, items);
  actor.itch = null; // what the next itch roll comes to; null: its dialog is closed
  actor.createRoll = () => ({ resultTotal: actor.itch, handleRollDialog: async () => actor.itch !== null, roll: async () => {} });
  return actor;
}
const humanity = (a) => a.system.derivedStats.humanity.value;
const effect = (a, id) => a.effects.find((e) => e.flags?.[M]?.perk === id);
const urgeFlag = (a) => a.flags[M].urge;
const drugUrge = { kind: "drug", drug: "Boost" };
const habitUrge = { kind: "habit", habit: "gambling", drug: "Smash" };

beforeEach(async () => {
  asUser(true);
  chat.length = 0;
  dice.next = [];
  dialogs.next = null;
  game.time.worldTime = 0;
  game.modules.delete(HUB);
  game.actors.clear();
});

/* ------------------------------------------ */
/*  On paper                                  */
/* ------------------------------------------ */

test("the perks as the chapter has them: Dark Urge in Dark Appetite's place, Rimbo on a habit, School of One after Hidden Dragon", () => {
  assert.equal(P.PERK_BY_ID.has("darkAppetite"), false);
  assert.equal(P.PERKS[0].id, "darkUrge");
  assert.deepEqual([P.PERKS[0].cost, P.PERKS[0].req], [2, []]);
  assert.equal(P.PERKS[0].table.length, 7);
  const i = P.PERKS.findIndex((p) => p.id === "schoolOfOne");
  assert.equal(P.PERKS[i - 1].id, "hiddenDragon");
  assert.deepEqual([P.PERKS[i].cost, P.PERKS[i].repeat], [2, true]);
  const meets = (id, skills, owned = []) => P.checkPerk(P.PERK_BY_ID.get(id), { stats: { cool: 6 }, skills }, P.normalizeRecord({ owned })).every((c) => c.ok);
  assert.equal(meets("schoolOfOne", [{ name: "Martial Arts (Karate)", level: 4, type: "generic" }]), true, "Cyberpunk RED's own Karate is a generic skill");
  assert.equal(meets("schoolOfOne", [{ name: "Martial Arts (Karate)", level: 3, type: "martialArt" }, { name: "Brawling", level: 5 }]), false);
  assert.equal(meets("schoolOfOne", [{ name: "Brawling", level: 6 }]), true);
  assert.equal(meets("rimbo", []), false);
  assert.equal(meets("rimbo", [], [{ id: "darkUrge", pick: drugUrge }]), false, "a drug isn't a habit");
  assert.equal(meets("rimbo", [], [{ id: "darkUrge", pick: habitUrge }]), true);
});

test("the urge's DV and first dose, by drug; never Immunoblockers", () => {
  assert.deepEqual(["Blue Glass", "Boost", "Smash", "Synthcoke", "White Lace", "Red Lace", "Black Lace", "Smokestack"].map((drug) => U.urgeDv({ drug })), [15, 17, 15, 15, 15, 17, 17, 13]);
  assert.equal(U.urgeDv({ drug: null }), null);
  assert.equal(U.urgeDrug("Immunoblockers"), null);
  assert.equal(U.urgeDrug("Brainfog"), null);
  assert.equal(U.urgeDrug("Dark Mirror"), null);
  assert.equal(U.URGE_DRUGS.length, 19);
  for (const name of Object.keys(U.FIRST_DOSE)) assert.ok(U.urgeDrug(name), name);
  assert.equal(U.firstDoseOf("Boost"), "INT +3 instead of +2.");
  assert.equal(U.firstDoseOf("Black Lace"), U.FIRST_DOSE_OTHER);
});

test("the run: 1d6 for the first unfed week, 2d6 for each after it, and feeding or passing ends it", () => {
  const today = { cal: "world", day: 0 };
  const next = (u, o) => U.openWeek(u, { dv: 15, today, ...o });
  let r = next(U.normalizeUrge(null), { total: 14 });
  assert.deepEqual([r.passed, r.dice, r.urge.on, r.urge.unfed], [false, 0, true, 0]);
  r = next(r.urge, { giveIn: true, total: 30 });
  assert.deepEqual([r.passed, r.dice, r.urge.unfed], [false, 1, 1], "giving in is a choice, whatever the dice");
  r = next(r.urge, { total: 2 });
  assert.deepEqual([r.dice, r.urge.unfed], [2, 2]);
  r = next(r.urge, { total: 2 });
  assert.deepEqual([r.dice, r.urge.unfed], [2, 3], "never more than 2d6");
  // passing: last week is still paid for, then the run is over
  const passed = next(r.urge, { total: 15 });
  assert.deepEqual([passed.passed, passed.dice, passed.urge.on, passed.urge.unfed], [true, 2, false, 0]);
  assert.equal(next(next(passed.urge, { total: 1 }).urge, { total: 1 }).dice, 1, "a new run starts at 1d6");
  // feeding
  const fed = U.feedUrge(r.urge);
  assert.deepEqual([fed.urge.fed, fed.urge.unfed, U.closeWeek(fed.urge).dice], [true, 0, 0]);
  // a week whose itch was never rolled costs nothing and leaves the run as it was
  assert.deepEqual(U.closeWeek(U.normalizeUrge({ unfed: 1 })), { unfed: 1, dice: 0 });
  // doses
  const one = U.feedUrge(U.normalizeUrge(null), { dose: true });
  assert.deepEqual([one.first, U.feedUrge(one.urge, { dose: true }).first], [true, false]);
  assert.deepEqual([U.actsFirst(5, 5), U.actsFirst(6, 5)], [false, true]);
  // the weeks: seven days on, one at a time
  const at = { cal: "c", day: 10 };
  assert.deepEqual([16, 17, 31].map((day) => U.urgeWeeksDue({ at }, { cal: "c", day })), [0, 1, 3]);
  assert.equal(U.urgeWeeksDue({ at }, { cal: "other", day: 40 }), 0);
  assert.deepEqual(U.openWeek({ ...U.normalizeUrge({ at }) }, { total: 1, dv: 15, today: { cal: "c", day: 31 } }).urge.at, { cal: "c", day: 17 });
});

/* ------------------------------------------ */
/*  Dark Appetite becomes Dark Urge           */
/* ------------------------------------------ */

test("an old record with Dark Appetite reads as Dark Urge: a habit, for the 1 point paid, and again the same", () => {
  const old = { started: true, baseline: { solo: 4 }, awards: [{ n: 2, reason: "x", at: 1 }], deeds: { witchy: true }, kills: 7, forfeit: 1,
    owned: [{ id: "decentShape", at: 5, stat: null, free: false }, { id: "darkAppetite", at: 9, stat: null, free: false }, { id: "rimbo", at: 10, stat: null, free: false }] };
  assert.equal(P.isOldRecord(old), true);
  const rec = P.normalizeRecord(old);
  assert.deepEqual(rec.owned.map((o) => o.id), ["decentShape", "darkUrge", "rimbo"]);
  assert.deepEqual([rec.owned[1].paid, rec.owned[1].at, rec.owned[1].pick], [1, 9, { kind: "habit", habit: "", drug: null }]);
  assert.deepEqual([rec.kills, rec.forfeit, rec.awards.length, rec.deeds, rec.baseline], [7, 1, 1, { witchy: true }, { solo: 4 }]);
  assert.deepEqual(P.points(rec, { solo: 4 }), { total: 5, spent: 3, forfeit: 1, available: 1 }, "as before the change");
  assert.ok(P.checkPerk(P.PERK_BY_ID.get("rimbo"), { stats: { cool: 6 }, skills: [] }, rec).every((c) => c.ok), "Rimbo still stands");
  assert.equal(P.isOldRecord(rec), false);
  assert.deepEqual(P.normalizeRecord(rec), rec);
  assert.deepEqual(P.normalizeRecord(JSON.parse(JSON.stringify(rec))), rec);
  // a habit's name, if one was ever kept; a free one stays free; gone for good stays gone
  assert.equal(P.normalizeRecord({ owned: [{ id: "darkAppetite", habit: "gambling" }] }).owned[0].pick.habit, "gambling");
  assert.equal(P.points(P.normalizeRecord({ owned: [{ id: "darkAppetite", free: true }] }), {}).spent, 0);
  assert.deepEqual(P.normalizeRecord({ gone: ["darkAppetite"] }).gone, ["darkUrge"]);
  assert.equal(P.points(P.normalizeRecord({ owned: [{ id: "darkUrge", pick: drugUrge }] }), {}).spent, 2, "bought now, it's 2");
});

test("in the world: the record and its effect carried over once, switched off as it was, one card, and the player sets the habit", async () => {
  const a = character("Vex", { flags: { [M]: { perks: { started: true, owned: [{ id: "darkAppetite", at: 9, stat: null, free: false }] } } } });
  await a.createEmbeddedDocuments("ActiveEffect", [{ name: "Perk: Dark Appetite", description: "old", disabled: true, changes: [], flags: { [M]: { perk: "darkAppetite" } } }]);
  const id = [...a.effects][0].id;
  await PerkOps.sync(a);
  await PerkOps.sync(a);
  assert.equal(a.effects.size, 1);
  const e = effect(a, "darkUrge");
  assert.deepEqual([e.id, e.name, e.disabled], [id, "Perk: Dark Urge", true]);
  assert.match(e.description, /The itch: at the start of each week/);
  assert.equal(a.flags[M].perks.owned[0].id, "darkUrge");
  assert.equal(PerkOps.points(a).available, 2);
  assert.equal(chat.filter((m) => /Dark Appetite is now/.test(m.content)).length, 1);
  // no drug yet: no itch, and nothing asked
  await assert.rejects(UrgeOps.week(a, { giveIn: true }), /Set what/);
  assert.equal(await UrgeOps.weeksCheck(), 0);
  asUser(false);
  await PerkOps.setUrge(a, habitUrge);
  assert.deepEqual(PerkOps.record(a).owned[0].pick, habitUrge);
  assert.equal(PerkOps.record(a).owned[0].paid, 1);
  assert.equal(UrgeOps.state(a).dv, 15);
  await assert.rejects(PerkOps.setUrge(a, drugUrge), /GM/, "settled: the GM's to change");
  asUser(true);
  await PerkOps.remove(a, "darkUrge", "refund");
  assert.equal(PerkOps.points(a).available, 3, "the 1 point paid, not 2");
  assert.deepEqual([a.flags[M].urge, a.effects.size], [undefined, 0]);
});

/* ------------------------------------------ */
/*  Dark Urge in play                         */
/* ------------------------------------------ */

test("buying Dark Urge asks what for, and says so on the sheet", async () => {
  const a = character("Ash");
  assert.equal(await PerkOps.buy(a, "darkUrge"), null, "the dialog closed: nothing bought");
  assert.equal(PerkOps.record(a).owned.length, 0);
  assert.ok(!dialogs.shown.at(-1).content.includes("Immunoblockers</option>") && dialogs.shown.at(-1).content.includes("Boost (DV17, 24 hours)"));
  await assert.rejects(PerkOps.buy(a, "darkUrge", { pick: { kind: "drug", drug: "Immunoblockers" } }), /Pick a street drug/);
  await assert.rejects(PerkOps.buy(a, "darkUrge", { pick: { kind: "habit", habit: " ", drug: "Boost" } }), /needs a name/);
  dialogs.next = { kind: "drug", habit: "left over", drug: "Boost" };
  await PerkOps.buy(a, "darkUrge");
  assert.deepEqual(PerkOps.record(a).owned[0].pick, { kind: "drug", habit: "", drug: "Boost" });
  assert.match(chat.at(-1).content, /Street drug: Boost \(DV17\)/);
  assert.match(effect(a, "darkUrge").description, /First dose each week: INT \+3 instead of \+2/);
  assert.equal(PerkOps.points(a).available, 1);
  await assert.rejects(PerkOps.buy(a, "darkUrge", { pick: drugUrge }), /already has/);
});

test("the weeks: a card when one's gone by, the itch rolled or given in to, Humanity Loss for a run of unfed ones", async () => {
  const a = character("Ash");
  await PerkOps.buy(a, "darkUrge", { pick: drugUrge });
  // the itch's dialog is closed: nothing happens
  assert.equal(await UrgeOps.week(a), null);
  assert.equal(urgeFlag(a).itched, false);
  a.itch = 16;
  assert.deepEqual(await UrgeOps.week(a), { passed: false, loss: 0, total: 16 });
  assert.match(chat.at(-1).content, /16 vs DV17/);
  assert.equal(await UrgeOps.weeksCheck(), 0, "no week gone by");
  asUser(false);
  await assert.rejects(UrgeOps.week(a, { giveIn: true }), /already|settled/, "a player waits for the week");
  asUser(true);
  game.time.worldTime = 15 * DAY;
  assert.equal(await UrgeOps.weeksCheck(), 1);
  assert.match(chat.at(-1).content, /2 weeks have gone by/);
  assert.match(chat.at(-1).content, /1d6 Humanity Loss/);
  assert.match(chat.at(-1).content, /data-nah-urge="roll".*data-mark="0"/);
  assert.equal(await UrgeOps.weeksCheck(), 0, "asked once");
  // the first unfed week, then the second
  asUser(false);
  dice.next = [4];
  assert.equal((await UrgeOps.week(a, { giveIn: true, mark: 0 })).loss, 4);
  assert.equal(chat.at(-2).rolls[0].formula, "1d6");
  assert.equal(humanity(a), 46);
  await assert.rejects(UrgeOps.week(a, { giveIn: true, mark: 0 }), /already settled/, "a second click on the same card");
  asUser(true);
  assert.equal(await UrgeOps.weeksCheck(), 1, "the other week");
  dice.next = [9];
  a.itch = 17;
  assert.deepEqual(await UrgeOps.week(a, { mark: 7 }), { passed: true, loss: 9, total: 17 });
  assert.equal(chat.at(-2).rolls[0].formula, "2d6");
  assert.equal(humanity(a), 37);
  assert.deepEqual([urgeFlag(a).unfed, urgeFlag(a).on, urgeFlag(a).at.day], [0, false, 14]);
});

test("a dose feeds it: the week's first with its bonus, the next without, and the bonus back the week after", async () => {
  const a = character("Ash");
  await PerkOps.buy(a, "darkUrge", { pick: drugUrge });
  await UrgeOps.week(a, { giveIn: true });
  assert.deepEqual(await UrgeOps.feed(a), { first: true });
  assert.match(chat.at(-1).content, /INT \+3 instead of \+2/);
  assert.deepEqual(await UrgeOps.feed(a), { first: false });
  assert.ok(!/INT \+3/.test(chat.at(-1).content));
  assert.equal((await UrgeOps.week(a, { giveIn: true })).loss, 0, "fed");
  assert.equal(urgeFlag(a).dosed, false);
  await assert.rejects(UrgeOps.impulse(a), /Only a habit/);
  assert.equal(humanity(a), 50);
});

test("a habit: its drug's Primary while the urge is on, and acting before they've decided to, once a day", async () => {
  const a = character("Ash", { stats: { emp: 5 } });
  await PerkOps.buy(a, "darkUrge", { pick: habitUrge });
  await UrgeOps.feed(a);
  assert.match(chat.at(-1).content, /no Primary Effect/);
  await assert.rejects(UrgeOps.impulse(a), /isn't on/);
  await UrgeOps.week(a, { giveIn: true });
  asUser(false);
  dice.next = [5];
  assert.deepEqual(await UrgeOps.impulse(a), { acts: false, roll: 5 });
  await assert.rejects(UrgeOps.impulse(a, { force: true }), /Once a day/);
  game.time.worldTime = DAY;
  dice.next = [6];
  assert.deepEqual(await UrgeOps.impulse(a), { acts: true, roll: 6 });
  assert.match(chat.at(-1).content, /\+2 Dance/);
  assert.equal(urgeFlag(a).fed, true, "it counts as feeding");
  asUser(true);
  // Rimbo makes the habit intimate encounters
  await PerkOps.award(a, 2, "x");
  await PerkOps.buy(a, "rimbo");
  assert.equal(UrgeOps.state(a).habit, "intimate encounters");
  assert.match(effect(a, "darkUrge").description, /intimate encounters/);
  await UrgeOps.feed(a);
  assert.match(chat.at(-1).content, /For 12 hours, Ash and their partner/);
  assert.equal(PerkOps.record(a).owned[0].pick.habit, "gambling", "the one they wrote is kept");
});

test("weeks follow Neon Hub's calendar; a character without the perk is never written", async () => {
  game.modules.set(HUB, { active: true, api: { listCalendars: () => [calendar] } });
  calendar.day = 1;
  const plain = character("Plain");
  const a = character("Ash");
  await PerkOps.buy(a, "darkUrge", { pick: drugUrge });
  await UrgeOps.week(a, { giveIn: true });
  calendar.day = 8;
  assert.equal(await UrgeOps.weeksCheck(), 1);
  assert.deepEqual([plain.flags, plain.effects.size, UrgeOps.state(plain)], [{}, 0, null]);
  await assert.rejects(UrgeOps.feed(plain), /doesn't have Dark Urge/);
  // the card's buttons: live until that week is settled
  const html = chat.at(-1).content;
  const mark = Number(/data-mark="(-?\d+)"/.exec(html)[1]);
  const button = { dataset: { nahUrge: "giveIn", actor: a.uuid, mark: String(mark) }, disabled: false, addEventListener(type, fn) { this.click = fn; } };
  const card = () => ({ dataset: {}, querySelectorAll: (q) => (q === "[data-nah-urge]" ? [button] : []), querySelector: () => null });
  callHook("renderChatMessageHTML", chat.at(-1), card());
  dice.next = [3];
  await button.click({ preventDefault() {} });
  assert.deepEqual([humanity(a), button.disabled], [47, true]);
  const again = { ...button, disabled: false, click: null };
  callHook("renderChatMessageHTML", chat.at(-1), { ...card(), querySelectorAll: (q) => (q === "[data-nah-urge]" ? [again] : []) });
  assert.deepEqual([again.disabled, again.click], [true, null]);
});

/* ------------------------------------------ */
/*  School of One                             */
/* ------------------------------------------ */

const move = (name) => ({ name, text: `${name} text` });

test("School of One on paper: a new name, a Form at 4+, and no more than three Special Moves", () => {
  const skills = [{ id: "k", name: "Martial Arts (Karate)", level: 4, type: "generic" }, { id: "j", name: "Martial Arts (Judo)", level: 3, type: "generic" }];
  const rec = P.normalizeRecord({});
  const why = (raw, o = {}) => P.checkSchool(rec, raw, { skills, known: ["Martial Arts (Aikido)"], ...o }).why;
  assert.equal(P.formName(" Martial Arts (St. Elmo's  Fire) "), "Martial Arts (St Elmo's Fire)");
  assert.equal(why({ kind: "form", form: "  " }), "name");
  assert.equal(why({ kind: "form", form: "karate" }), "have");
  assert.equal(why({ kind: "form", form: "Aikido" }), "known");
  const ok = P.checkSchool(rec, { kind: "form", form: "Gutter Waltz", moves: [move("A")] }, { skills });
  assert.deepEqual([ok.why, ok.pick.form, ok.pick.moves], ["", "Martial Arts (Gutter Waltz)", [move("A"), { name: "", text: "" }]]);
  assert.equal(why({ kind: "move", skill: "j" }), "level");
  assert.equal(why({ kind: "move", skill: "j" }, { force: true }), "");
  assert.equal(why({ kind: "move", form: "Martial Arts (Karate)" }), "");
  assert.equal(why({ kind: "move", skill: "nope" }), "form");
  const full = P.normalizeRecord({ owned: [{ id: "schoolOfOne", uid: "1", pick: { kind: "move", form: "Martial Arts (Karate)", skill: "k" } }] });
  assert.equal(P.movesOf(full, skills[0]), 3);
  assert.equal(P.checkSchool(full, { kind: "move", skill: "k" }, { skills, force: true }).why, "full", "the GM can't either");
  assert.equal(P.isFounder(full, skills[0]), false);
});

test("founding a Form: a Martial Arts Skill (×2) at Level 1 with its two Special Moves, which other perks see", async () => {
  const a = character("Lattice", { stats: { dex: 8 }, items: [skill("Brawling", 6)] });
  asUser(false);
  await PerkOps.buy(a, "schoolOfOne", { pick: { kind: "form", form: "Gutter Waltz", moves: [move("Curb Step"), { name: "<b>x</b>", text: "" }] } });
  const form = a.items.find((i) => i.name === "Martial Arts (Gutter Waltz)");
  assert.deepEqual([form.type, form.system.level, form.system.stat, form.system.category, form.system.difficulty, form.system.skillType], ["skill", 1, "dex", "fightingSkills", "difficult", "martialArt"]);
  assert.match(form.system.description.value, /<strong>Curb Step<\/strong> Curb Step text/);
  assert.match(form.system.description.value, /&lt;b&gt;x/);
  const owned = PerkOps.record(a).owned[0];
  assert.equal(owned.pick.skill, form.id);
  assert.match(effect(a, "schoolOfOne").description, /Founded Martial Arts \(Gutter Waltz\)/);
  // a move written later replaces the old text, and only that
  await PerkOps.setMoves(a, owned.uid, [move("Curb Step"), move("Last Call")]);
  assert.equal(form.system.description.value.match(/nah-special-moves/g).length, 1);
  assert.match(form.system.description.value, /Last Call text/);
  // Hidden Dragon counts it
  form.system.level = 6;
  await PerkOps.award.call(PerkOps, a, 3, "x", { gmCheck: false });
  await PerkOps.buy(a, "hiddenDragon");
  assert.ok(effect(a, "hiddenDragon").changes.some((c) => c.key === "bonuses.martialArts(GutterWaltz)"));
  // Level 1 came with the perk: no IP back for it
  form.system.level = 1;
  assert.equal(IPOps.plan(a, [form.id], "refund").lines.length, 0);
  form.system.level = 2;
  assert.equal(IPOps.plan(a, [form.id], "refund").lines.length, 1);
});

test("bought again: a move for a Form they have, each its own; one refund leaves the other", async () => {
  const a = character("Lattice", { items: [skill("Martial Arts (Karate)", 4)] });
  await PerkOps.award(a, 5, "x");
  const karate = a.items.find((i) => i.name.includes("Karate"));
  await PerkOps.buy(a, "schoolOfOne", { pick: { kind: "form", form: "Gutter Waltz", moves: [] } });
  await PerkOps.buy(a, "schoolOfOne", { pick: { kind: "move", skill: karate.id, moves: [move("Third")] } });
  assert.equal(PerkOps.points(a).spent, 4);
  assert.equal(a.effects.size, 1, "one effect for the perk, with both in it");
  assert.match(effect(a, "schoolOfOne").description, /Founded.*A third Special Move for Martial Arts \(Karate\)/);
  assert.match(karate.system.description.value, /^<p>Mine\.<\/p>.*Third text/);
  await assert.rejects(PerkOps.buy(a, "schoolOfOne", { pick: { kind: "move", skill: karate.id, moves: [] } }), /already has 3 Special Moves/);
  assert.equal(PerkOps.points(a).spent, 4);
  // the dialog offers no Form that's full or under 4
  await PerkOps.buy(a, "schoolOfOne");
  assert.ok(!dialogs.shown.at(-1).content.includes('value="move"'));
  assert.match(dialogs.shown.at(-1).content, /Writing a Special Move.*Bone Breaking Strike/s);
  // two owned count as one perk for Perk Fiend's "4 other perks"
  assert.equal(P.checkPerk(P.PERK_BY_ID.get("perkFiend"), { skills: [] }, P.normalizeRecord({ owned: [...PerkOps.record(a).owned, { id: "witchy" }, { id: "festive" }] }))[0].ok, false);
  const second = PerkOps.record(a).owned[1];
  await PerkOps.remove(a, "schoolOfOne", "refund", second.uid);
  assert.deepEqual(PerkOps.record(a).owned.map((o) => o.pick.kind), ["form"]);
  assert.equal(karate.system.description.value, "<p>Mine.</p>", "the move's out of Karate's description");
  await PerkOps.remove(a, "schoolOfOne", "refund", PerkOps.record(a).owned[0].uid);
  assert.ok(a.items.find((i) => i.name === "Martial Arts (Gutter Waltz)"), "a founded Form stays on the sheet");
  assert.equal(a.effects.size, 0);
});

test("only its founder self-studies a Form, and nobody else teaches it to them", async () => {
  const s = { level: 1, double: true };
  assert.equal(trainingWeek(TEACHERS.selfSide, s).why, "double");
  assert.deepEqual([trainingWeek(TEACHERS.selfSide, { ...s, founder: true }).ok, trainingWeek(TEACHERS.selfDedicated, { ...s, founder: true }).progress], [true, 10]);
  assert.equal(trainingWeek(TEACHERS.selfSide, { ...s, level: 4, founder: true }).why, "max", "Self-study still stops at 4");
  for (const t of ["bdSide", "street", "professional", "master"]) assert.equal(trainingWeek(TEACHERS[t], { ...s, founder: true }).why, "founded", t);
  assert.equal(trainingWeek(crewTeacher(6), { ...s, founder: true }).ok, true, "someone they taught");
  const a = character("Lattice", { items: [skill("Martial Arts (Karate)", 4)] });
  await PerkOps.buy(a, "schoolOfOne", { pick: { kind: "form", form: "Gutter Waltz", moves: [] } });
  const form = a.items.find((i) => i.name.includes("Gutter"));
  const res = await LifeOps.train(a, { skill: form.id, teacher: "selfSide" });
  assert.deepEqual([res.progress, res.level], [5, 1]);
  await assert.rejects(LifeOps.train(a, { skill: a.items.find((i) => i.name.includes("Karate")).id, teacher: "selfSide" }), /can't be self-studied/);
  // a student with the same Skill didn't found it
  const b = character("Student", { items: [skill("Martial Arts (Gutter Waltz)", 1)] });
  await assert.rejects(LifeOps.train(b, { skill: [...b.items][0].id, teacher: "selfSide" }), /can't be self-studied/);
});

/* ------------------------------------------ */
/*  The Perk Tree                             */
/* ------------------------------------------ */

test("the Perk Tree shows the urge's week and each School of One, with their buttons", async () => {
  const a = character("Ash", { items: [skill("Brawling", 6)] });
  const app = new PerksApp();
  app.actorId = a.id;
  const show = async (branch, focus) => {
    app.uiState.perks = { branch, focus };
    const html = render("shell.hbs", await app._prepareContext());
    assert.ok(!/NEONHOME\./.test(html), "no raw keys");
    return html;
  };
  let html = await show("general", "darkUrge");
  assert.ok(html.includes("nah-perk-table") && html.includes("No flash-outs in combat.") && !html.includes("urgeFeed"));
  assert.match(await show("cool", "rimbo"), /Perk: Dark Urge \(a habit\)/);
  await PerkOps.award(a, 5, "x");
  await PerkOps.buy(a, "darkUrge", { pick: habitUrge });
  html = await show("general", "darkUrge");
  assert.ok(html.includes("hasn&#x27;t been rolled") && html.includes('data-how="giveIn"') && !html.includes("urgeImpulse"));
  await UrgeOps.week(a, { giveIn: true });
  asUser(false);
  html = await show("general", "darkUrge");
  assert.ok(html.includes("The urge is on.") && html.includes("urgeImpulse") && html.includes("1d6 Humanity Loss"));
  assert.ok(!html.includes("urgeWeek") && !html.includes("urgeSet"), "the next week, and changing it, are the GM's");
  asUser(true);
  await PerkOps.buy(a, "schoolOfOne", { pick: { kind: "form", form: "Gutter Waltz", moves: [move("Curb Step")] } });
  html = await show("dex", "schoolOfOne");
  assert.ok(html.includes("Curb Step text") && html.includes("not written yet") && html.includes("Unlock another: 2"));
  assert.equal(html.match(/data-how="refund"/g).length, 1, "refunded one at a time");
  assert.deepEqual([...missingKeys], []);
});
