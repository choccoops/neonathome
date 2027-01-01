import { MODULE_ID, SYSTEM_ID, NEON_HUB_ID } from "../constants.js";
import { CPR } from "../cpr.js";
import { Settings } from "../settings.js";
import { HomeOps, RuleBlock } from "./ops.js";
import { RELIC, RELIC_FLAG, STAB_START, SCALES, MOMENT_STAB, TAKEOVER_STAB, WEEK, normalizeRelic, stabOf, weekDice, loseStability, hpLost, weeksDue, rowsReached } from "../data/relic.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const esc = (s) => Handlebars.escapeExpression(String(s ?? ""));
const { getProperty, hasProperty } = foundry.utils;
const DAY = 86400;
const HUMANITY = "system.derivedStats.humanity.value";
const EMP = "system.stats.emp.value";
/** The 1d100 a dormant chip needs, at most, to wake its dying bearer. */
const REVIVE_AT = 10;

/**
 * Stability, for a character with a Relic Biochip (2.0) that has woken (data/relic.js). Everything here asks for
 * the chip first: a character without one installed is never read, written or shown anything.
 *
 * The record is a flag on the character; what Stability takes from the body (maximum HP) is an effect Cyberpunk
 * RED adds in; every change is a card in chat, and every die is rolled in the open.
 */
export const RelicOps = {
  /** The chip, installed. */
  chip(actor) {
    return [...(actor?.items ?? [])].find((i) => i.type === "cyberware" && i.system?.isInstalled !== false && RELIC.test(String(i.name ?? "").trim())) ?? null;
  },

  /** Where a character's Relic stands, or null without the chip: { awake, points, scale, emp, at, stab }. */
  state(actor) {
    if (!this.chip(actor)) return null;
    const relic = normalizeRelic(actor.getFlag?.(MODULE_ID, RELIC_FLAG) ?? actor.flags?.[MODULE_ID]?.[RELIC_FLAG]);
    return { ...relic, stab: relic.awake ? stabOf(relic) : null };
  },

  awake(actor) {
    return !!this.state(actor)?.awake;
  },

  /** The day it is for a character: on the Neon Hub calendar they live by, or by the world clock. */
  today(actor) {
    const hub = game.modules.get(NEON_HUB_ID);
    let list = [];
    try {
      list = (hub?.active ? hub.api?.listCalendars?.() : null) ?? [];
    } catch {
      list = [];
    }
    if (list.length) {
      const owners = game.users.filter((u) => !u.isGM && actor?.testUserPermission?.(u, "OWNER")).map((u) => u.id);
      const c = list.find((x) => (x.players ?? []).some((p) => owners.includes(p))) ?? list[0];
      return { cal: c.id, day: Math.round(Date.UTC(c.year, c.month - 1, c.day) / (DAY * 1000)) };
    }
    return { cal: "world", day: Math.floor((Number(game.time?.worldTime) || 0) / DAY) };
  },

  /**
   * The engram wakes (the GM says when: the bearer would have died, slept six hours and woke at 5 HP). STAB 10,
   * and EMP back to what they started the game with, for Empathy Checks.
   * @param {object} o - { emp: the EMP they started with (default: the EMP stat's own maximum, else its value) }
   */
  async wake(actor, { emp = null } = {}) {
    const st = this.state(actor);
    if (!st) throw new RuleBlock(L("NEONHOME.Relic.NoChip", { name: actor?.name ?? "" }));
    if (st.awake) return st;
    const scale = SCALES[Settings.get("relicScale")] ?? SCALES.stab;
    const own = CPR.emp(actor);
    const start = Math.max(1, Math.floor(Number(emp ?? own.max ?? own.value) || own.value || 1));
    await actor.setFlag(MODULE_ID, RELIC_FLAG, { awake: true, points: STAB_START * scale, scale, emp: start, at: this.today(actor) });
    if (hasProperty(actor, EMP) && own.value !== start) await actor.update({ [EMP]: start }, { [MODULE_ID]: { relic: true } });
    await this.syncEffect(actor);
    await this.card(actor, L("NEONHOME.Relic.WakeCard", { name: esc(actor.name), emp: start }), rowsReached(STAB_START + 1, STAB_START));
    return this.state(actor);
  },

  /**
   * The chip's chance (Item Compendium, Chapter 11): a living bearer who is Mortally Wounded and fails a Death Save, or
   * is stabilized, rolls 1d100. On 10 or less the engram wakes; on anything higher nothing happens, and they flatline
   * or lie stabilized like anyone else. Rolled in the open, each time it comes up, until the engram has woken.
   * @returns {{roll: number, woke: boolean}}
   */
  async chance(actor, { emp = null } = {}) {
    const st = this.state(actor);
    if (!st) throw new RuleBlock(L("NEONHOME.Relic.NoChip", { name: actor?.name ?? "" }));
    if (st.awake) return { roll: 0, woke: true };
    const roll = await new Roll("1d100").evaluate();
    await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor: L("NEONHOME.Relic.Chance", { name: actor.name, at: REVIVE_AT }) });
    const woke = roll.total <= REVIVE_AT;
    if (woke) await this.wake(actor, { emp });
    else await this.card(actor, L("NEONHOME.Relic.NoRevive", { name: esc(actor.name), roll: roll.total, at: REVIVE_AT }));
    return { roll: roll.total, woke };
  },

  /** GM: take the record off (the chip is still in their head; it's as if it never woke). */
  async sleep(actor) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    if (!this.state(actor)) return;
    await actor.unsetFlag(MODULE_ID, RELIC_FLAG);
    await this.syncEffect(actor);
  },

  /**
   * A week with the engram: 2d6 off Stability (4d6 below STAB 5), 1d6 less for a restful week.
   * @param {object} o - { restful }
   */
  async week(actor, { restful = false } = {}) {
    const st = this.state(actor);
    if (!st?.awake) throw new RuleBlock(L("NEONHOME.Relic.NotAwake", { name: actor?.name ?? "" }));
    const dice = weekDice(st.stab, restful);
    const res = await this.lose(actor, `${dice}d6`, L(`NEONHOME.Relic.${restful ? "RestfulWeek" : "Week"}`, { name: actor.name }));
    // The week is counted: the next one is seven days on.
    const now = this.today(actor);
    const at = st.at && st.at.cal === now.cal && weeksDue(st, now) > 0 ? { cal: st.at.cal, day: st.at.day + WEEK } : now;
    await actor.setFlag(MODULE_ID, RELIC_FLAG, { ...res.relic, at });
    // More weeks behind them than this one: the GM is asked for the next (a player's roll: their client sees the record change).
    await this.weeksCheck();
    return res;
  },

  /** GM: a dramatic moment (from STAB 8 down): 1d6 more, and two Actions lost to it. */
  async moment(actor) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    const st = this.state(actor);
    if (!st?.awake) throw new RuleBlock(L("NEONHOME.Relic.NotAwake", { name: actor?.name ?? "" }));
    if (st.stab > MOMENT_STAB) throw new RuleBlock(L("NEONHOME.Relic.NoMoment", { name: actor.name, stab: MOMENT_STAB }));
    return this.lose(actor, "1d6", L("NEONHOME.Relic.Moment", { name: actor.name }), { moment: true });
  },

  /** Roll what's lost in the open, take it off, and say what it brings. */
  async lose(actor, formula, flavor, { moment = false } = {}) {
    const st = this.state(actor);
    const roll = await new Roll(formula).evaluate();
    await roll.toMessage({ speaker: ChatMessage.getSpeaker({ actor }), flavor });
    const res = loseStability(st, roll.total);
    await actor.setFlag(MODULE_ID, RELIC_FLAG, res.relic);
    await this.syncEffect(actor);
    const lines = [L("NEONHOME.Relic.LossCard", { name: esc(actor.name), lost: res.lost, before: res.before, after: res.after })];
    if (res.relic.scale > 1) lines.push(L("NEONHOME.Relic.Track", { points: res.relic.points, top: STAB_START * res.relic.scale }));
    if (moment) lines.push(L("NEONHOME.Relic.MomentCost"));
    // The engram takes the wheel on a 6, once Stability is low enough.
    if (moment && roll.total === 6 && res.before <= TAKEOVER_STAB) lines.push(L("NEONHOME.Relic.Takeover"));
    await this.card(actor, lines.join("<br>"), res.rows);
    return { ...res, roll: roll.total };
  },

  /** A card for the bearer's players and the GM: what happened, and the chart's rows just reached. */
  card(actor, text, rows = []) {
    const list = rows.map((n) => `<br><b>STAB ${n}</b>: ${L(`NEONHOME.Relic.Row.${n}`)}`).join("");
    return ChatMessage.create({
      content: HomeOps._card("fa-solid fa-memory", `${text}${list}`),
      whisper: HomeOps._owners(actor),
      speaker: ChatMessage.getSpeaker({ actor })
    });
  },

  /**
   * What Stability takes from the body, as an effect Cyberpunk RED adds in (bonuses.maxHp), and the maximum worked
   * out again. Gone with the record, or with the chip.
   */
  async syncEffect(actor) {
    if (!actor?.isOwner) return;
    const st = this.state(actor);
    const lost = st?.awake ? hpLost(st.stab) : 0;
    const existing = actor.effects?.find?.((e) => e.getFlag?.(MODULE_ID, RELIC_FLAG)) ?? null;
    const current = -(Number(existing?.changes?.[0]?.value) || 0);
    const changes = [{ key: "bonuses.maxHp", mode: CONST.ACTIVE_EFFECT_MODES.ADD, value: String(-lost) }];
    if (!lost && existing) await existing.delete();
    else if (lost && !existing) {
      await actor.createEmbeddedDocuments("ActiveEffect", [{
        name: L("NEONHOME.Relic.EffectName"), img: "icons/svg/skull.svg", changes,
        flags: { [MODULE_ID]: { [RELIC_FLAG]: true }, [SYSTEM_ID]: { changes: { cats: { 0: "combat" } } } }
      }]);
    } else if (lost && current !== lost) await existing.update({ changes });
    else return;
    // Cyberpunk RED keeps the maximum as a number of its own: have it count again.
    if (typeof actor.calcMaxHp !== "function") return;
    const max = Number(actor.calcMaxHp());
    const hp = CPR.hp(actor);
    if (Number.isFinite(max) && max > 0 && max !== hp.max) await actor.update({ "system.derivedStats.hp.max": max, "system.derivedStats.hp.value": Math.min(hp.value, max) });
  },

  /**
   * An update about to be written to a character whose engram is awake: Humanity doesn't go down, and EMP stays
   * what they started with. The numbers are put back inside the same update (nothing is cancelled).
   * @returns {boolean} whether a Humanity Loss was held off
   */
  guard(actor, changes, options = {}) {
    if (options?.[MODULE_ID]?.relic) return false;
    const st = this.state(actor);
    if (!st?.awake) return false;
    const read = (path) => (path in (changes ?? {}) ? changes[path] : getProperty(changes ?? {}, path));
    const write = (path, value) => {
      if (path in changes) changes[path] = value;
      else foundry.utils.setProperty(changes, path, value);
    };
    let held = false;
    const hum = read(HUMANITY);
    const have = CPR.humanity(actor).value;
    if (hum !== undefined && Number(hum) < have) {
      write(HUMANITY, have);
      held = true;
    }
    const emp = read(EMP);
    if (emp !== undefined && st.emp && Number(emp) !== st.emp) write(EMP, st.emp);
    return held;
  },

  /** The characters whose engram is awake. */
  bearers() {
    return game.actors.filter((a) => a.type === "character" && this.awake(a));
  },

  /**
   * The lead GM, when the calendar or the clock moves: whoever has a week behind them since the last one counted
   * gets a card (whispered to the GM) to roll it, as it was or as a restful one. Once for each week.
   */
  async weeksCheck() {
    if (!HomeOps.isLeadGM) return 0;
    let n = 0;
    for (const actor of this.bearers()) {
      const st = this.state(actor);
      const now = this.today(actor);
      // Another calendar than the one the weeks were counted on: start counting on this one.
      if (!st.at || st.at.cal !== now.cal) {
        await actor.setFlag(MODULE_ID, RELIC_FLAG, { ...normalizeRelic(st), at: now });
        continue;
      }
      const due = weeksDue(st, now);
      const mark = st.at.day + WEEK;
      if (!due || actor.getFlag(MODULE_ID, "relicAsked") === mark) continue;
      await actor.setFlag(MODULE_ID, "relicAsked", mark);
      await this.ask(actor, st, due);
      n++;
    }
    return n;
  },

  /** The card that asks for a week's roll. */
  ask(actor, st = this.state(actor), due = 1) {
    const dice = weekDice(st.stab);
    const button = (how, icon, n) => `<button type="button" data-nah-relic="${how}" data-actor="${esc(actor.uuid)}"><i class="${icon}"></i> ${esc(L(`NEONHOME.Relic.Ask.${how}`, { dice: n }))}</button>`;
    return ChatMessage.create({
      content: HomeOps._card("fa-solid fa-memory", L(due > 1 ? "NEONHOME.Relic.Ask.Weeks" : "NEONHOME.Relic.Ask.Week", { name: esc(actor.name), n: due, stab: st.stab })
        + `<p class="nah-card-actions">${button("week", "fa-solid fa-dice", dice)}${button("restful", "fa-solid fa-mug-hot", weekDice(st.stab, true))}</p>`),
      whisper: game.users.filter((u) => u.isGM).map((u) => u.id),
      speaker: ChatMessage.getSpeaker({ actor })
    });
  }
};
