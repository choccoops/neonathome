import { MODULE_ID } from "../constants.js";
import { CPR } from "../cpr.js";
import { Settings } from "../settings.js";
import { HomeOps, RuleBlock } from "./ops.js";
import { RelicOps } from "./relic-ops.js";
import { PERKS_FLAG, normalizeRecord, pickDone } from "../data/perks.js";
import { URGE_FLAG, urgeDrug, urgeDv, firstDoseOf, normalizeUrge, urgeWeeksDue, closeWeek, openWeek, feedUrge, actsFirst } from "../data/urge.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const esc = (s) => Handlebars.escapeExpression(String(s ?? ""));
const RESIST = "Resist Torture/Drugs";
/** Actor flag: the day whose end the lead GM already posted a card for. */
const ASKED_FLAG = "urgeAsked";

/**
 * Dark Urge (data/urge.js) in play: the week's itch, feeding it, the first dose, and acting on it before
 * deciding to. Weeks are counted as the Relic's are: on the character's Neon Hub calendar, or the world
 * clock. Everything asks for the perk first: a character without it is never read further or written.
 */
export const UrgeOps = {
  /** Where a character's urge stands, or null without the perk. */
  state(actor) {
    const record = normalizeRecord(actor?.getFlag?.(MODULE_ID, PERKS_FLAG));
    const owned = record.owned.find((o) => o.id === "darkUrge");
    if (!owned) return null;
    const pick = owned.pick ?? { kind: "habit", habit: "", drug: null };
    const rimbo = record.owned.some((o) => o.id === "rimbo");
    const urge = normalizeUrge(actor.getFlag(MODULE_ID, URGE_FLAG));
    const today = RelicOps.today(actor);
    return {
      ...urge, kind: pick.kind, habit: pick.kind === "habit" ? (rimbo ? L("NEONHOME.Urge.Intimate") : pick.habit) : "",
      drug: urgeDrug(pick.drug), dv: urgeDv(pick), bonus: pick.drug ? firstDoseOf(pick.drug) : "", rimbo,
      ready: pickDone("darkUrge", rimbo && pick.kind === "habit" ? { ...pick, habit: pick.habit || "-" } : pick),
      due: urgeWeeksDue(urge, today), cost: closeWeek(urge).dice, today,
      actedToday: !!urge.acted && urge.acted.cal === today.cal && urge.acted.day === today.day
    };
  },

  _need(actor) {
    const st = this.state(actor);
    if (!st) throw new RuleBlock(L("NEONHOME.Urge.NoPerk", { name: actor?.name ?? "" }));
    if (!actor.isOwner) throw new RuleBlock(L("NEONHOME.Error.NoPermission"));
    if (!st.ready) throw new RuleBlock(L("NEONHOME.Urge.NotSet", { name: actor.name }));
    return st;
  },

  async _save(actor, urge) {
    await actor.setFlag(MODULE_ID, URGE_FLAG, normalizeUrge(urge));
  },

  /** Start counting weeks from today: the perk just bought, or its choice just made. */
  async begin(actor) {
    await this._save(actor, { at: RelicOps.today(actor) });
  },

  /** The perk's gone: forget the week. */
  async clear(actor) {
    for (const flag of [URGE_FLAG, ASKED_FLAG]) if (actor.getFlag(MODULE_ID, flag) !== undefined) await actor.unsetFlag(MODULE_ID, flag);
  },

  /** What the urge is for, as a card names it. */
  what(st) {
    return esc(st.kind === "habit" ? st.habit : st.drug?.name);
  },

  _card(actor, html, rolls = [], before = "") {
    return ChatMessage.create({ content: `${before}${HomeOps._card("fa-solid fa-hand-holding-droplet", html)}`, speaker: ChatMessage.getSpeaker({ actor }), ...(rolls.length ? { rolls } : {}) });
  },

  /**
   * The week ends and the next begins: Humanity Loss if the urge was on and unfed, then the itch:
   * WILL + Resist Torture/Drugs + 1d10 against the drug's Secondary DV, or given in to.
   * @param {object} o - { giveIn, mark: the day the week being ended began (a card's button: an old card does nothing), event }
   * @returns {Promise<{passed: boolean, loss: number, total: number|null}|null>} null when the roll was cancelled
   */
  async week(actor, { giveIn = false, mark = null, event = null } = {}) {
    const fresh = (st) => {
      // this week's itch is settled: only the GM can say the next week's come before the calendar does
      if (st.itched && !st.due && !game.user.isGM) throw new RuleBlock(L("NEONHOME.Urge.TooSoon"));
      if (mark !== null && st.at?.day !== mark) throw new RuleBlock(L("NEONHOME.Urge.Settled"));
      return st;
    };
    fresh(this._need(actor));
    const res = giveIn ? null : await CPR.skillCheck(actor, RESIST, { event, stat: "will" });
    if (!giveIn && !res) return null;
    // read again: the roll dialog may have stood open while someone fed it or settled the week
    const st = fresh(this._need(actor));
    const next = openWeek(normalizeUrge(st), { total: res?.total, dv: st.dv, giveIn, today: st.today });
    // the week is written first: a second click finds it settled and can't cost the Humanity twice
    await this._save(actor, next.urge);
    let loss = 0;
    if (next.dice) {
      const roll = await new Roll(`${next.dice}d6`).evaluate();
      loss = roll.total;
      await CPR.changeHumanity(actor, -loss, L("NEONHOME.Urge.Reason"));
      await this._card(actor, L("NEONHOME.Urge.Card.unfed", { name: esc(actor.name), what: this.what(st), dice: next.dice, n: loss }), [roll]);
    }
    await this._card(actor, L(`NEONHOME.Urge.Card.${giveIn ? "giveIn" : next.passed ? "pass" : "fail"}`, {
      name: esc(actor.name), what: this.what(st), total: res?.total ?? "", dv: st.dv
    }), [], res?.html ?? "");
    return { passed: next.passed, loss, total: res?.total ?? null };
  },

  /**
   * They feed the urge. A drug: a dose, and the week's first is better than anyone else's. A habit:
   * the drug's Primary Effect while the urge is on.
   */
  async feed(actor) {
    const st = this._need(actor);
    const { urge, first } = feedUrge(normalizeUrge(st), { dose: st.kind === "drug" });
    await this._save(actor, urge);
    await this._card(actor, this._fed(actor, st, first));
    return { first };
  },

  _fed(actor, st, first) {
    const data = { name: esc(actor.name), what: this.what(st), drug: esc(st.drug.name), lasts: esc(st.drug.lasts), primary: esc(st.drug.primary), bonus: esc(st.bonus) };
    const key = st.kind === "drug" ? (first ? "first" : "dose") : st.on ? "habit" : "habitOff";
    return L(`NEONHOME.Urge.Card.${key}`, data) + (st.rimbo && st.kind === "habit" ? `<br>${L("NEONHOME.Urge.Card.rimbo", data)}` : "");
  },

  /**
   * A chance presents itself (a habit, the urge on and unfed): 1d10, and over their current EMP they act
   * on it before they've decided to, which feeds it. Once a day; the GM can call it again (force).
   */
  async impulse(actor, { force = false } = {}) {
    const st = this._need(actor);
    if (st.kind !== "habit") throw new RuleBlock(L("NEONHOME.Urge.HabitOnly"));
    if (!st.on || st.fed) throw new RuleBlock(L("NEONHOME.Urge.NotHungry", { name: actor.name }));
    if (st.actedToday && !(force && game.user.isGM)) throw new RuleBlock(L("NEONHOME.Urge.OnceADay"));
    const emp = CPR.emp(actor).value;
    const roll = await new Roll("1d10").evaluate();
    const acts = actsFirst(roll.total, emp);
    const urge = { ...normalizeUrge(st), acted: st.today };
    await this._save(actor, acts ? feedUrge(urge).urge : urge);
    await this._card(actor, L(`NEONHOME.Urge.Card.${acts ? "acts" : "holds"}`, { name: esc(actor.name), what: this.what(st), roll: roll.total, emp })
      + (acts ? `<br>${this._fed(actor, st, false)}` : ""), [roll]);
    return { acts, roll: roll.total };
  },

  /**
   * The lead GM, when the calendar or the clock moves: a card, for the character's players and the GM,
   * for whoever has a week behind them. Once for each week.
   */
  async weeksCheck() {
    if (!HomeOps.isLeadGM || Settings.get("perks") === false) return 0;
    let n = 0;
    for (const actor of game.actors.filter((a) => a.type === "character")) {
      const st = this.state(actor);
      if (!st?.ready) continue;
      // not counted yet, or on another calendar: count from today, the week as it stands
      if (!st.at || st.at.cal !== st.today.cal) {
        await this._save(actor, { ...st, at: st.today });
        continue;
      }
      const mark = st.at.day;
      if (!st.due || actor.getFlag(MODULE_ID, ASKED_FLAG) === mark) continue;
      await actor.setFlag(MODULE_ID, ASKED_FLAG, mark);
      await this.ask(actor, st);
      n++;
    }
    return n;
  },

  /** The card that asks for a new week's itch. */
  ask(actor, st = this.state(actor)) {
    const button = (how, icon) => `<button type="button" data-nah-urge="${how}" data-actor="${esc(actor.uuid)}" data-mark="${st.at.day}"><i class="${icon}"></i> ${esc(L(`NEONHOME.Urge.Ask.${how}`, { dv: st.dv }))}</button>`;
    const data = { name: esc(actor.name), what: this.what(st), n: st.due, dice: st.cost };
    return ChatMessage.create({
      content: HomeOps._card("fa-solid fa-hand-holding-droplet", L("NEONHOME.Urge.Ask.week", data)
        + (st.due > 1 ? ` ${L("NEONHOME.Urge.Ask.more", data)}` : "") + (st.cost ? ` ${L("NEONHOME.Urge.Ask.owed", data)}` : "")
        + `<p class="nah-card-actions">${button("roll", "fa-solid fa-dice")}${button("giveIn", "fa-solid fa-face-grin-tongue")}</p>`),
      whisper: HomeOps._owners(actor),
      speaker: ChatMessage.getSpeaker({ actor })
    });
  }
};
