import { MODULE_ID, SYSTEM_ID, NEON_HUB_ID, ITEM_PILES_ID, CHECKED } from "../constants.js";
import { Compat } from "../compat.js";
import { CPR } from "../cpr.js";
import { Settings } from "../settings.js";
import { HomeOps, RuleBlock } from "./ops.js";
import { Downtime } from "./downtime.js";
import { HomeStore } from "./store.js";
import { itemFlag } from "../data/item-flag.js";
import { getInstallTree, currentTree, emptyInstalled } from "../data/install-tree.js";
import { traumaMap, placeInjury } from "../data/injuries.js";
import { flatten, HAND_OPTION } from "../data/cyberware.js";
import {
  MALFUNCTIONS, rentPeriod, rentMonth, DURATIONS, maintenanceList, flattenList, lifestyleTier, rolesOf,
  malfunctionResult, tableOf, fieldExpertise
} from "../data/maintenance.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const esc = (s) => Handlebars.escapeExpression(String(s ?? ""));

/**
 * Mark item data (and the data of everything installed in it, in Cyberpunk RED's install tree or
 * Neon At Home's dropped tree) Destroyed.
 */
function markDestroyed(data) {
  data.flags ??= {};
  const ours = (data.flags[MODULE_ID] ??= {});
  ours.item = { ...(ours.item ?? {}), condition: "destroyed", hidden: false, malfunction: null };
  for (const inner of [...(getInstallTree(data) ?? []), ...(ours.dropTree ?? [])]) markDestroyed(inner);
  return data;
}

/** DV of the check to tell whether gear is Damaged (Breaking Your Stuff, p.2). */
export const INSPECT_DV = 13;

/**
 * Breaking Your Stuff: maintaining gear, inspecting it, repairing it, jury-rigging malfunctions,
 * malfunctions themselves (on a fumble or the GM's call), the maintenance cycle, and dropping
 * what a lost hand was holding (through Item Piles when it's there).
 */
export const MaintOps = {
  /** Neon Hub's API, when it's on and can tell a character's rent month. */
  get hub() {
    const mod = game.modules.get(NEON_HUB_ID);
    return mod?.active && typeof mod.api?.lifestyleBill === "function" ? mod.api : null;
  },

  /**
   * How maintenance months are kept: "rent" (Neon Hub's Rent Day: each character's calendar, or its
   * month counter without calendars), else "month" or "week" counted here, started by the GM.
   */
  get mode() {
    const m = Settings.get("maintCycleMode");
    if (m === "month" || m === "week") return m;
    return this.hub ? "rent" : "month";
  },

  /**
   * Whose gear it is: a home stash's character (their Lifestyle, Rent Day and Role keep up what's
   * stored at home too), or the actor itself.
   */
  ownerOf(actor) {
    if (!actor || actor.type === "character") return actor;
    // the stash's own note of whose it is, else the character whose home points at it
    return HomeStore.ownerOfStash(actor) ?? game.actors?.find?.((a) => a.type === "character" && HomeStore.home(a).stash === actor.uuid) ?? actor;
  },

  /** Whether an actor is a character's home stash. */
  isStash(actor) {
    return !!actor && this.ownerOf(actor) !== actor;
  },

  /**
   * A character's maintenance cycle: { scheme, n, label, next, calendar }.
   * With Neon Hub's calendars, it's their calendar's rent month (it starts on Rent Day, as their
   * Lifestyle bill does); without calendars, Neon Hub's month counter; otherwise the GM's counter.
   */
  async cycleFor(actor) {
    actor = this.ownerOf(actor);
    if (this.mode === "rent") {
      try {
        const billing = (await this.hub.lifestyleBill(actor))?.billing;
        const n = Number(billing?.period);
        if (billing && Number.isFinite(n)) {
          const cal = billing.mode === "calendar" && billing.calendar ? billing.calendar : null;
          return {
            scheme: cal ? "cal" : "hub",
            n,
            label: String(billing.label ?? ""),
            next: cal && billing.next ? { days: Number(billing.next.days) || 0, today: !!billing.next.today } : null,
            calendar: cal ? { id: cal.id, name: cal.name } : null
          };
        }
      } catch (err) {
        console.warn(`${MODULE_ID} | couldn't read ${actor.name}'s rent month from Neon Hub`, err);
      }
    }
    const n = Settings.maintCycle.n;
    return { scheme: "own", n, label: L(`NEONHOME.Maint.Cycle.${this.mode === "week" ? "week" : "month"}`, { n }), next: null, calendar: null };
  },

  /** World time in seconds, for how long malfunctions last. */
  now() {
    return Number(game.time?.worldTime) || 0;
  },

  /**
   * A character's Lifestyle tier for maintenance (0 none, 1 Kibble ... 4 Fresh Food) and where it
   * comes from: the GM's override, their Neon Hub lifestyle package (2045 or 2070), or the sheet.
   */
  lifestyle(actor) {
    actor = this.ownerOf(actor);
    const override = actor.getFlag(MODULE_ID, "maint")?.lifestyle;
    if (override !== undefined && override !== null && override !== "" && Number.isFinite(Number(override))) {
      return { tier: Math.max(0, Math.min(4, Math.floor(Number(override)))), source: "gm" };
    }
    const items = actor.items.map((i) => i.toObject());
    const hub = items.some((i) => i.flags?.[NEON_HUB_ID]?.lifestyle?.category === "lifestyle" && i.system?.equipped === "equipped");
    return { tier: lifestyleTier(items, actor.system, NEON_HUB_ID), source: hub ? "hub" : "sheet" };
  },

  /** GM: set (or with null, clear) a character's Lifestyle tier for maintenance. */
  async setLifestyle(actor, tier) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    const value = tier === null || tier === "" ? null : Math.max(0, Math.min(4, Math.floor(Number(tier) || 0)));
    await actor.setFlag(MODULE_ID, "maint", { ...(actor.getFlag(MODULE_ID, "maint") ?? {}), lifestyle: value });
  },

  /**
   * Everything an actor holds that needs looking after, as trees (see data/maintenance.js): a
   * character's gear, or what's in their home stash, kept up by the character's Lifestyle and Role.
   */
  async list(actor, cycle = null) {
    cycle ??= await this.cycleFor(actor);
    const owner = this.ownerOf(actor);
    const items = actor.items.map((i) => i.toObject());
    return maintenanceList(items, {
      moduleId: MODULE_ID,
      cycle,
      lifestyle: this.lifestyle(owner).tier,
      roles: rolesOf(owner.items.map((i) => i.toObject())),
      now: this.now()
    });
  },

  /** What's in a character's home stash that needs looking after: { stash, list }, or null. */
  async stashList(actor, cycle = null) {
    const stash = HomeStore.stash(actor);
    return stash ? { stash, list: await this.list(stash, cycle) } : null;
  },

  async entry(actor, itemId, cycle = null) {
    return flattenList(await this.list(actor, cycle)).find((e) => e.id === itemId) ?? null;
  },

  /* ---------------------------------------- */
  /*  Checks                                  */
  /* ---------------------------------------- */

  /**
   * A check on a piece of gear, rolled with Cyberpunk RED's skill roll:
   *  - maintain: the gear's maintenance skill against its DV. Success: maintained this cycle, no
   *    longer Damaged, no more malfunction. Failure: start over (the time is lost).
   *  - inspect: DV13, to tell whether it's Damaged.
   *  - repair: a Destroyed item, against the DV the GM sets (the gear's maintenance DV by default).
   *  - rig: a Tech's jury rig (Field Expertise) against the maintenance DV: the malfunction holds off
   *    for 10 minutes per point of Field Expertise.
   * @param {object} opts - { mode, mechanic (who does the work, default the owner), event, dv }
   */
  async check(actor, itemId, { mode = "maintain", mechanic = null, event = null, dv = null } = {}) {
    const item = actor.items.get(itemId);
    const cycle = await this.cycleFor(actor);
    const e = await this.entry(actor, itemId, cycle);
    if (!item || !e) return null;
    const who = mechanic ?? actor;
    // (before the time's spent and the roll made, not after)
    if (!item.isOwner) throw new RuleBlock(L("NEONHOME.Maint.NotYours", { item: item.name }));
    const flag = itemFlag(item.toObject(), MODULE_ID);
    let rig = 0;
    if (mode === "rig") {
      rig = fieldExpertise(who.items.map((i) => i.toObject()));
      if (!rig) throw new RuleBlock(L("NEONHOME.Maint.NoExpertise", { name: esc(who.name) }));
      if (!e.malfunction) return null;
    }
    if (mode === "repair") {
      if (flag.condition === "dbr") throw new RuleBlock(L("NEONHOME.Maint.BeyondRepair", { item: esc(item.name) }));
      if (flag.condition !== "destroyed") return null;
    }
    const target = mode === "inspect" ? INSPECT_DV : Math.max(1, Math.floor(Number(dv) || (mode === "repair" ? e.repair.dv : e.dv)));
    // Maintenance and repairs take the worker's downtime (when the GM keeps them to it, and spends it
    // with Neon Hub): the tier's time for maintenance, the item's repair time (p.140) for a repair.
    let spent = null;
    if (mode === "maintain" || mode === "repair") {
      Downtime.check(who, "maintenance");
      // gear in the home stash is worked on at home
      if (this.isStash(actor)) Downtime.check(who, "stash");
      const minutes = mode === "repair" ? e.repair.minutes : e.minutes;
      // kept to downtime (the GM's setting): it needs the worker's time, whoever clicks
      spent = await Downtime.spend(who, minutes, { label: L(`NEONHOME.Maint.Check.${mode}`, { item: item.name }), data: { kind: mode, item: item.uuid }, strict: Downtime.gated("maintenance") });
    }
    // A Tech adds Field Expertise to TECH Skill Checks outside Maker work (Cyberpunk RED p.147).
    const fe = fieldExpertise(who.items.map((i) => i.toObject()));
    const mods = fe ? [{ value: fe, source: L("NEONHOME.Maint.FieldExpertise") }] : [];
    let res;
    try {
      res = await CPR.skillCheck(who, e.skill, { event, mods });
    } catch (err) {
      await Downtime.refund(spent);
      throw err;
    }
    if (!res) {
      await Downtime.refund(spent);
      return null;
    }
    const ok = res.total >= target;
    let outcome = `${mode}.${ok ? "ok" : "fail"}`;
    if (ok) {
      switch (mode) {
        case "maintain": {
          const patch = { maintained: { scheme: cycle.scheme, n: cycle.n }, malfunction: null };
          if (flag.condition === "damaged") {
            Object.assign(patch, { condition: "", hidden: false, cause: "" });
            outcome = "maintain.fixed";
          }
          await HomeOps._patchFlag(item, patch);
          break;
        }
        case "inspect":
          if (flag.condition === "damaged") {
            await HomeOps._patchFlag(item, { hidden: false });
            outcome = "inspect.damaged";
          }
          break;
        case "repair":
          await HomeOps._patchFlag(item, { condition: "", hidden: false, cause: "", malfunction: null });
          await HomeOps.syncOfflineEffects(actor);
          break;
        case "rig":
          await HomeOps._patchFlag(item, { malfunction: { ...flag.malfunction, rigUntil: this.now() + rig * 600, rigMinutes: rig * 10 } });
          break;
      }
    }
    const verdict = L(`NEONHOME.Maint.Result.${outcome}`, {
      name: esc(who.name),
      owner: esc(actor.name),
      item: esc(item.name),
      minutes: rig * 10,
      time: L(`NEONHOME.Maint.Time.${e.time}`)
    });
    await this._post(who, res.html, {
      icon: { maintain: "fa-solid fa-screwdriver-wrench", inspect: "fa-solid fa-magnifying-glass", repair: "fa-solid fa-toolbox", rig: "fa-solid fa-bolt-lightning" }[mode],
      title: L(`NEONHOME.Maint.Check.${mode}`, { item: esc(item.name) }),
      dv: target,
      total: res.total,
      ok,
      verdict
    });
    return { ok, total: res.total, outcome };
  },

  /** Post a roll card with Neon At Home's verdict under it, in the user's roll mode. */
  async _post(actor, rollHtml, { icon, title, dv, total, ok, verdict }) {
    const content = `${rollHtml}<div class="neon-home-chat nah-maint-verdict ${ok ? "is-ok" : "is-fail"}">`
      + `<header><i class="${icon}"></i> ${title}</header>`
      + `<p class="nah-maint-dv">${esc(L("NEONHOME.Maint.VsDV", { total, dv }))}</p><p>${verdict}</p></div>`;
    const data = { content, speaker: ChatMessage.getSpeaker({ actor }) };
    if (typeof ChatMessage.applyRollMode === "function") ChatMessage.applyRollMode(data, game.settings.get("core", "rollMode"));
    return ChatMessage.create(data);
  },

  /* ---------------------------------------- */
  /*  Malfunctions                            */
  /* ---------------------------------------- */

  /** A world RollTable the GM imported (and maybe edited) for a malfunction table, if any. */
  worldTable(key) {
    return game.tables?.find?.((t) => t.getFlag?.(MODULE_ID, "malfunction") === key) ?? null;
  },

  /** One malfunction: the module's summary, or the text of the GM's world table for that roll. */
  result(table, roll) {
    const res = malfunctionResult(table, roll);
    if (!res) return null;
    const world = this.worldTable(table);
    const row = world?.results?.find?.((r) => r.range?.[0] <= roll && roll <= r.range?.[1]);
    const text = row ? String(row.description || row.name || "") : "";
    return { ...res, text: text || res.text, custom: !!text };
  },

  /**
   * A malfunction: roll 1d6 on the item's table (or one the GM picks), keep it on the item for as
   * long as it lasts, and post it. Anyone who can change the item can do this (a fumble rolls it on
   * the roller's client); the GM's buttons on the card do what Neon At Home can do about it.
   * @param {object} [opts] - { table, reason: "gm" | "fumble" }
   */
  async malfunction(actor, itemId, { table = null, reason = "gm" } = {}) {
    const item = actor.items.get(itemId);
    if (!item) return null;
    const key = MALFUNCTIONS[table] ? table : tableOf(item.toObject(), MODULE_ID);
    const roll = await new Roll("1d6").evaluate();
    const n = Math.max(1, Math.min(6, roll.total));
    const res = this.result(key, n);
    const seconds = DURATIONS[res.duration];
    const now = this.now();
    if (res.duration !== "now") {
      await HomeOps._patchFlag(item, { malfunction: { table: key, roll: n, at: now, until: seconds ? now + seconds : null, rigUntil: null, rigMinutes: 0 } });
    }
    const action = this.actionFor(item, key, res.action);
    const content = `<div class="neon-home-chat nah-malfunction">`
      + `<header><i class="fa-solid fa-triangle-exclamation"></i> ${L("NEONHOME.Malfunction.Title", { item: esc(item.name) })}</header>`
      + `<p class="nah-malf-why">${L(`NEONHOME.Malfunction.Reason.${reason}`, { name: esc(actor.name), item: esc(item.name) })}</p>`
      + `<p class="nah-malf-table">${esc(L(`NEONHOME.Malfunction.Table.${key}`))} · ${n}</p>`
      + `<p class="nah-malf-text">${esc(res.text)}</p>`
      + `<p class="nah-malf-dur"><i class="fa-regular fa-clock"></i> ${esc(L(`NEONHOME.Malfunction.Duration.${res.duration}`))}`
      + ` · <span class="nah-malf-src">${esc(L("NEONHOME.Malfunction.Source", { page: res.page }))}</span></p>`
      + (action ? `<p class="nah-malf-actions"><button type="button" data-nah-malf="${action}"><i class="fa-solid fa-hand"></i> ${esc(L(`NEONHOME.Malfunction.Action.${action}`))}</button></p>` : "")
      + `</div>`;
    await ChatMessage.create({
      content,
      rolls: [roll],
      speaker: ChatMessage.getSpeaker({ actor }),
      flags: { [MODULE_ID]: { malfunction: { actor: actor.uuid, item: item.id, action, table: key, roll: n } } }
    });
    return { table: key, roll: n, ...res };
  },

  /** What the card's button can do for this result on this item, or null. */
  actionFor(item, table, action) {
    if (!action) return null;
    if (action === "drop") {
      // a cyberarm drops what its hand holds; a cyberleg's glitch is a fall, nothing to drop
      if (table === "cyberlimb") return item.type === "cyberware" && item.system?.type === "cyberArm" ? "dropHeld" : null;
      return item.type === "weapon" ? "drop" : null;
    }
    if (action === "emptyMag") return item.type === "weapon" && item.system?.isRanged ? "emptyMag" : null;
    return action;
  },

  /** GM: do what a malfunction card's button says. */
  async cardAction(message) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    const data = message.getFlag(MODULE_ID, "malfunction");
    const actor = data?.actor ? await fromUuid(data.actor) : null;
    const item = actor?.items?.get(data.item);
    if (!item) return;
    switch (data.action) {
      case "drop":
        await this.dropItem(actor, item, { reason: "malfunction" });
        break;
      case "dropHeld":
        await this.dropHeld(actor, this.sideOf(actor, item.id), { reason: "malfunction" });
        break;
      case "destroy":
        await HomeOps.setCondition(actor, item.id, "destroyed");
        break;
      case "emptyMag":
        await item.update({ "system.magazine.value": 0 });
        await ChatMessage.create({ content: HomeOps._card("fa-solid fa-ban", L("NEONHOME.Malfunction.Done.emptyMag", { name: esc(actor.name), item: esc(item.name) })), speaker: ChatMessage.getSpeaker({ actor }) });
        break;
      case "missCycle": {
        const cycle = await this.cycleFor(actor);
        await HomeOps._patchFlag(item, { missCycle: { scheme: cycle.scheme, n: cycle.n + 1 } });
        await ChatMessage.create({ content: HomeOps._card("fa-solid fa-calendar-xmark", L("NEONHOME.Malfunction.Done.missCycle", { item: esc(item.name) })), whisper: game.users.filter((u) => u.isGM).map((u) => u.id) });
        break;
      }
    }
    await message.setFlag(MODULE_ID, "malfunction", { ...data, done: true });
  },

  /** GM: a malfunction is over (or never happened). */
  async clearMalfunction(actor, itemId) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    const item = actor.items.get(itemId);
    if (item) await HomeOps._patchFlag(item, { malfunction: null });
  },

  /**
   * Lead GM, when world time moves on: malfunctions whose time has run out end, and EMP'd gear
   * whose minute is up comes back online.
   */
  async expireMalfunctions() {
    const now = this.now();
    for (const actor of game.actors) {
      if (actor.type !== "character") continue;
      for (const item of actor.items) {
        const flag = itemFlag(item.toObject(), MODULE_ID);
        const m = flag.malfunction;
        if (m && m.until !== null && now >= m.until) await HomeOps._patchFlag(item, { malfunction: null });
        if (flag.emp && flag.empUntil !== null && now >= flag.empUntil) await HomeOps.setEmp(actor, item.id, false);
      }
    }
  },

  /**
   * After a roll with an item (from Cyberpunk RED's confirmRoll): a natural 1 with a Damaged item
   * (or, if the GM chose, any item that's due for maintenance) malfunctions. Damage rolls and
   * skills don't count.
   */
  async onItemRoll(item, cprRoll) {
    const mode = Settings.get("malfunctionOnFumble");
    if (!mode || mode === "off") return;
    const actor = item?.parent;
    if (!actor || actor.documentName !== "Actor" || item.type === "skill") return;
    if (String(cprRoll?.rollCard ?? "").includes("damage-rollcard")) return;
    if (typeof cprRoll?.wasCritFail !== "function" || !cprRoll.wasCritFail()) return;
    const e = await this.entry(actor, item.id);
    if (!e) return;
    const poorly = e.condition === "damaged" || (mode === "unmaintained" && e.status === "due" && e.missed > 0);
    if (!poorly) return;
    // An attack with a cyberweapon malfunctions as a weapon.
    const attack = /attack-rollcard|autofire-rollcard|suppressive-fire-rollcard/.test(String(cprRoll.rollCard)) && !/program/.test(String(cprRoll.rollCard));
    const table = attack && item.type !== "itemUpgrade" ? "weapon" : null;
    // after Cyberpunk RED's own roll card
    setTimeout(() => this.malfunction(actor, item.id, { table, reason: "fumble" }).catch((err) => console.warn(`${MODULE_ID} | malfunction failed`, err)), 800);
  },

  /* ---------------------------------------- */
  /*  The maintenance cycle                   */
  /* ---------------------------------------- */

  /** Player characters (not Item Piles' piles, which are character actors in Cyberpunk RED). */
  players() {
    return game.actors.filter((a) => a.type === "character" && a.hasPlayerOwner && !game.itempiles?.API?.isValidItemPile?.(a));
  },

  /** "Gearhead: 2 to maintain" lines for whoever has gear due. */
  async _dueRows(actors) {
    const rows = [];
    for (const a of actors) {
      const stored = await this.stashList(a);
      const due = [...flattenList(await this.list(a)), ...flattenList(stored?.list ?? [])].filter((e) => e.status === "due").length;
      if (due) rows.push(`<li>${esc(a.name)}: ${L("NEONHOME.Maint.DueCount", { n: due })}</li>`);
    }
    return rows.length ? `<ul>${rows.join("")}</ul>` : "";
  },

  /**
   * GM: start the next month (or week) of the GM's own counter. With Neon Hub's Rent Day keeping
   * the months, Neon Hub starts them instead.
   */
  async newCycle() {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    if (this.mode === "rent") throw new RuleBlock(L("NEONHOME.Maint.FollowsRent"));
    const cur = Settings.maintCycle;
    const n = cur.n + 1;
    await game.settings.set(MODULE_ID, "maintCycle", { ...cur, n });
    const rows = await this._dueRows(this.players());
    await ChatMessage.create({
      content: HomeOps._card("fa-solid fa-calendar-check", `${L(`NEONHOME.Maint.NewCycle.${this.mode === "week" ? "week" : "month"}`, { n })}${rows}`),
      speaker: { alias: L("NEONHOME.Maint.Title") }
    });
  },

  /**
   * Where Neon Hub's months stand: each calendar's rent month, and its month counter.
   * @returns {{calendars: Map<string, {period, calendar}>, counter: number|null}}
   */
  hubMonths() {
    const api = this.hub;
    const calendars = new Map();
    for (const c of api?.listCalendars?.() ?? []) calendars.set(c.id, { period: rentPeriod(c, c.rentDay), calendar: c });
    const counter = Number(api?.lifestyleMonth?.());
    return { calendars, counter: Number.isFinite(counter) ? counter : null };
  },

  /** Every client, as the world loads: remember where Neon Hub's months stand. */
  primeRent() {
    this._months = this.mode === "rent" ? this.hubMonths() : null;
  },

  /**
   * Every client, when Neon Hub's calendars or lifestyle month change: note where they stand now,
   * and (the lead GM) announce each calendar that passed its Rent Day, or Neon Hub's month counter
   * moving on when there are no calendars.
   */
  async onHubChange() {
    if (this.mode !== "rent") return;
    const before = this._months;
    const now = this.hubMonths();
    this._months = now;
    if (!before || !HomeOps.isLeadGM) return;
    for (const [id, cur] of now.calendars) {
      const was = before.calendars.get(id);
      if (was && cur.period > was.period) await this.announceRentDay(cur.calendar, cur.period);
    }
    if (!now.calendars.size && now.counter !== null && before.counter !== null && now.counter > before.counter) {
      await this.announceRentDay(null, now.counter);
    }
  },

  /**
   * Lead GM: a new maintenance month began on a calendar's Rent Day (or Neon Hub's counter): post
   * which player characters living by it have gear to maintain, one card per calendar, to the same
   * players Neon Hub's own Rent Day card goes to.
   */
  async announceRentDay(calendar, period) {
    // Player characters only: a GM's NPCs would flood the card (and Neon Hub puts every character
    // without a player on the first calendar). No player characters on it: no card.
    const living = [];
    for (const actor of this.players()) {
      const c = await this.cycleFor(actor);
      if (calendar ? c.calendar?.id === calendar.id : c.scheme === "hub") living.push(actor);
    }
    if (!living.length) return;
    const rows = await this._dueRows(living);
    let head;
    if (calendar) {
      const { year, month } = rentMonth(period);
      const name = game.i18n.has?.(`NEONHUB.Calendar.Month.${month}`) ? `${L(`NEONHUB.Calendar.Month.${month}`)} ${year}` : `${month}/${year}`;
      head = L("NEONHOME.Maint.RentDay", { month: esc(name), calendar: esc(calendar.name) });
    } else {
      head = L("NEONHOME.Maint.HubMonth", { month: esc(L("NEONHOME.Maint.Cycle.month", { n: period })) });
    }
    // As Neon Hub's card: the calendar's players and the GMs, or everyone if it has no players.
    const players = Array.isArray(calendar?.players) ? calendar.players : [];
    const whisper = players.length ? [...new Set([...players, ...game.users.filter((u) => u.isGM).map((u) => u.id)])] : [];
    await ChatMessage.create({
      content: HomeOps._card("fa-solid fa-calendar-check", `${head}${rows || `<p>${L("NEONHOME.Maint.NothingDue")}</p>`}`),
      speaker: { alias: L("NEONHOME.Maint.Title") },
      whisper
    });
  },

  /** GM: jump a character's Neon Hub calendar to its next Rent Day (Neon Hub bills and rolls the month). */
  async toRentDay(actor) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    const c = await this.cycleFor(actor);
    if (!c.calendar || typeof this.hub?.toRentDay !== "function") return;
    await this.hub.toRentDay(c.calendar.id);
  },

  /* ---------------------------------------- */
  /*  Breaking stuff                          */
  /* ---------------------------------------- */

  /** GM: Damage several pieces of a character's gear for one reason (Breaking Stuff, p.5). */
  async damage(actor, itemIds, { cause = "other", hidden = false } = {}) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    const items = itemIds.map((id) => actor.items.get(id)).filter(Boolean);
    if (!items.length) return;
    for (const item of items) await HomeOps._patchFlag(item, { condition: "damaged", hidden: !!hidden, cause });
    await ChatMessage.create({
      content: HomeOps._card("fa-solid fa-screwdriver-wrench", L("NEONHOME.Maint.DamagedCard", {
        name: esc(actor.name),
        cause: L(`NEONHOME.Maint.Cause.${cause}`),
        items: items.map((i) => esc(i.name)).join(", ")
      })),
      whisper: hidden ? game.users.filter((u) => u.isGM).map((u) => u.id) : HomeOps._owners(actor),
      speaker: ChatMessage.getSpeaker({ actor })
    });
  },

  /* ---------------------------------------- */
  /*  Dropping things                         */
  /* ---------------------------------------- */

  /** What a character holds: equipped weapons and shields (not installed ones, not cyberweapons). */
  held(actor) {
    return HomeOps.held(actor);
  },

  /** Hands an item takes. */
  hands(item) {
    return HomeOps.handsFor(item);
  },

  /** The side a cyberlimb is on (as the Biomonitor draws it), or null. */
  sideOf(actor, itemId) {
    for (const t of HomeOps.cyberware(actor).types) {
      const r = t.roots.find((x) => x.id === itemId);
      if (r) return r.side ?? null;
    }
    return null;
  },

  /**
   * What's wrong with Item Piles' setup for making piles, or null. Item Piles makes piles as actors
   * of the type in its System Specific settings ("Actor class type"); blank or not one of Cyberpunk
   * RED's types, it fails (and can leave half-made actors behind). With its "Item quantity
   * attribute" blank, everything in a pile counts as 0 and can't be picked up. Either way Neon At
   * Home doesn't use it.
   */
  itemPilesProblem() {
    const setting = (key) => {
      try {
        return game.settings.get(ITEM_PILES_ID, key);
      } catch {
        return undefined;
      }
    };
    const type = setting("actorClassType");
    const quantity = setting("itemQuantityAttribute");
    // an Item Piles without these settings: nothing to check
    if (type === undefined) return null;
    const types = (game.documentTypes?.Actor ?? Object.keys(game.system?.documentTypes?.Actor ?? {})).filter((t) => t !== "base");
    if (!type || (types.length && !types.includes(type))) return L("NEONHOME.Drop.PilesSetting", { type: type || "—", types: types.join(", ") });
    // Blank, every item in a pile counts as 0 and can't be taken out again.
    if (typeof quantity === "string" && !quantity.trim()) return L("NEONHOME.Drop.PilesQuantity");
    return null;
  },

  /** Drop an item where the character stands (see dropItems). */
  async dropItem(actor, item, opts = {}) {
    if (item) await this.dropItems(actor, [item], opts);
  },

  /**
   * Drop items where the character stands, together: an Item Piles pile beside their token when Item
   * Piles is on and they're on the scene (what's installed in each goes with it and goes back on when
   * it's picked up; the pile goes once it's emptied), otherwise they're just no longer on them:
   * gear isn't carried any more, and cyberware comes out of the body (or the limb it was in).
   */
  async dropItems(actor, items, { reason = "drop", destroyed = [] } = {}) {
    items = items.filter(Boolean);
    if (!items.length) return;
    const names = items.map((i) => esc(i.name)).join(", ");
    const api = game.modules.get(ITEM_PILES_ID)?.active ? game.itempiles?.API : null;
    const token = actor.isToken ? actor.token?.object : actor.getActiveTokens?.()?.[0] ?? null;
    let piled = false;
    const problem = api?.createItemPile && token?.document?.parent ? this.itemPilesProblem() : null;
    if (problem) {
      ui.notifications.warn(problem);
      console.warn(`${MODULE_ID} | ${problem}`);
    } else if (api?.createItemPile && token?.document?.parent) {
      const grid = Number(token.document.parent.grid?.size ?? canvas?.grid?.size) || 100;
      try {
        const made = await api.createItemPile({
          position: { x: token.document.x + grid, y: token.document.y },
          sceneId: token.document.parent.id,
          items: items.map((i) => this._pileData(i, destroyed.includes(i.id))),
          // the pile shows what was dropped, and goes when it's empty
          itemPileFlags: { deleteWhenEmpty: true, displayOne: true, showItemName: true, overrideSingleItemScale: true, singleItemScale: 0.75 },
          tokenOverrides: { flags: { [MODULE_ID]: { dropPile: true } } }
        });
        // false: a hook stopped it; nothing was made
        if (!made) throw new Error("Item Piles made no pile");
        for (const item of items) {
          // already gone with what it was installed in
          if (!actor.items.get(item.id)) continue;
          if (item.type === "armor" && item.system.equipped === "equipped") await CPR.setEquipped(actor, item, "owned");
          await CPR.removeWithInstalled(item);
        }
        piled = true;
      } catch (err) {
        console.warn(`${MODULE_ID} | Item Piles couldn't take ${names}`, err);
      }
    }
    if (!piled) {
      for (const item of items) {
        await this._putDown(actor, item);
        // out of the body now, so no lost-limb injury follows from it
        if (destroyed.includes(item.id)) await this._destroyTree(actor, item);
      }
    }
    await ChatMessage.create({
      content: HomeOps._card("fa-solid fa-hand", L(`NEONHOME.Drop.${piled ? "Piled" : "Owned"}`, { name: esc(actor.name), item: names })
        + (reason === "drop" ? "" : ` <em>${esc(L(`NEONHOME.Drop.Reason.${reason}`))}</em>`)),
      speaker: ChatMessage.getSpeaker({ actor })
    });
  },

  /**
   * An item's data for a pile: marked as dropped, with what's installed in it carried along.
   * @param {boolean} destroyed - torn off a body: it and everything in it arrive Destroyed
   */
  _pileData(item, destroyed = false) {
    const data = item.toObject();
    delete data._id;
    if (data.system?.equipped) data.system.equipped = "owned";
    // marked, so its pile goes once it's picked up (see clearPile)
    data.flags ??= {};
    data.flags[MODULE_ID] = { ...(data.flags[MODULE_ID] ?? {}), dropped: true };
    if (item.system?.installedItems?.list?.length && typeof item.createInstalledObjectData === "function") {
      const tree = item.createInstalledObjectData();
      emptyInstalled(data);
      data.flags[MODULE_ID].dropTree = tree;
    }
    if (destroyed) markDestroyed(data);
    return data;
  },

  /** An item still on the character, and everything installed in it, marked Destroyed (quietly). */
  async _destroyTree(actor, item) {
    if (!item || !actor.items.get(item.id)) return;
    await HomeOps._patchFlag(item, { condition: "destroyed", hidden: false, malfunction: null });
    for (const id of item.system?.installedItems?.list ?? []) await this._destroyTree(actor, actor.items.get(id));
  },

  /** Without a pile: gear is no longer carried; cyberware comes out of the body or the limb it's in. */
  async _putDown(actor, item) {
    if (!actor.items.get(item.id)) return;
    if (CPR.isEquippable(item)) return CPR.setEquipped(actor, item, "owned");
    if (!CPR.isInstalled(item)) return;
    const holder = actor.items.find((i) => i.system?.installedItems?.list?.includes(item.id))
      ?? (actor.system?.installedItems?.list?.includes(item.id) ? actor : null);
    if (holder) await CPR.uninstall(holder, [item]);
  },

  /**
   * Drop what one hand holds. Two-handed weapons can't be held with one arm, so they go too; with
   * both arms gone, everything does. Which hand held a one-handed item isn't recorded, so the GM is
   * asked (and which arm, if that's not known either).
   * @param {"L"|"R"|null} side - the arm that's gone (null: ask)
   * @param {object} [opts] - { reason, lostSides: sides already gone, injury: to remember the side on }
   */
  async dropHeld(actor, side, { reason = "dismembered", lostSides = [], injury = null } = {}) {
    const held = this.held(actor);
    if (!held.length) return;
    const both = side && lostSides.includes(side === "L" ? "R" : "L");
    const sure = both ? held : held.filter((i) => this.hands(i) >= 2);
    const unsure = both ? [] : held.filter((i) => this.hands(i) < 2);
    let drop = sure;
    if (unsure.length || !side) {
      const answer = await this._askHand(actor, side, sure, unsure);
      if (!answer) return;
      drop = held.filter((i) => answer.ids.includes(i.id));
      if (!side && answer.side && injury) await injury.setFlag(MODULE_ID, "side", answer.side);
    }
    await this.dropItems(actor, drop, { reason });
  },

  /** GM: which arm, and what was in its hand. Resolves to { side, ids } or null. */
  async _askHand(actor, side, sure, unsure) {
    const box = (i, checked) => `<label class="nah-check"><input type="checkbox" name="drop" value="${i.id}" ${checked ? "checked" : ""}> ${esc(i.name)}${this.hands(i) >= 2 ? ` <small>(${esc(L("NEONHOME.Drop.TwoHanded"))})</small>` : ""}</label>`;
    const sideField = side ? "" : `<div class="form-group"><label>${esc(L("NEONHOME.Drop.Which"))}</label><select name="side"><option value="R">${esc(L("NEONHOME.Bio.Side.R"))}</option><option value="L">${esc(L("NEONHOME.Bio.Side.L"))}</option></select></div>`;
    const content = `<p>${L("NEONHOME.Drop.Ask", { name: esc(actor.name), side: side ? esc(L(`NEONHOME.Bio.Side.${side}`)) : "" })}</p>${sideField}`
      + `<div class="nah-drop-list">${sure.map((i) => box(i, true)).join("")}${unsure.map((i) => box(i, false)).join("")}</div>`;
    return Compat.DialogV2.prompt({
      window: { title: L("NEONHOME.Drop.Title"), icon: "fa-solid fa-hand" },
      content,
      classes: ["neon-home-dialog"],
      rejectClose: false,
      ok: {
        label: L("NEONHOME.Drop.Confirm"),
        callback: (event, button) => {
          const f = button.form;
          return { side: f.elements.side?.value ?? side, ids: [...f.querySelectorAll("[name=drop]:checked")].map((el) => el.value) };
        }
      }
    });
  },

  /**
   * The cyberware that comes off with a lost arm, hand or leg, by side:
   *  - arm: each cyberarm (with everything in it), a glove on that hand, and the options in a meat arm;
   *  - hand: the hand options in that arm (cyberhands, cyberfingers, palm and knuckle gear, blades), and
   *    a glove;
   *  - leg: each cyberleg (with everything in it), and the options in a meat leg.
   * @returns {{id, side, label}[]}
   */
  severedChrome(actor, anchor) {
    const type = anchor === "leg" ? "cyberLeg" : "cyberArm";
    const roots = HomeOps.cyberware(actor).types.find((t) => t.type === type)?.roots ?? [];
    const label = (n) => {
      const inside = flatten(n.children).map((c) => c.name);
      return inside.length ? L("NEONHOME.Drop.With", { name: n.name, items: inside.join(", ") }) : n.name;
    };
    const out = [];
    for (const r of roots) {
      const side = r.side ?? "R";
      const add = (n) => out.push({ id: n.id, side, label: label(n) });
      if (r.glove) {
        if (anchor !== "leg") add(r);
      } else if (anchor === "hand") {
        for (const c of r.children) if (HAND_OPTION.test(c.name)) add(c);
      } else if (r.meat) {
        for (const c of r.children) add(c);
      } else {
        add(r);
      }
    }
    return out;
  },

  /**
   * GM: which side lost the limb, what that hand held, and which cyberware comes off with it.
   * Resolves to { side, held: ids, chrome: ids } or null.
   */
  async _askLimb(actor, anchor, side, held, chrome, lostSides) {
    const sideOpt = (s) => `<option value="${s}" ${s === side ? "selected" : ""}>${esc(L(`NEONHOME.Bio.Side.${s}`))}</option>`;
    const heldRows = held.map((i) => `<label class="nah-check" data-hands="${this.hands(i)}"><input type="checkbox" name="held" value="${i.id}"> ${esc(i.name)}${this.hands(i) >= 2 ? ` <small>(${esc(L("NEONHOME.Drop.TwoHanded"))})</small>` : ""}</label>`).join("");
    const chromeRows = chrome.map((c) => `<label class="nah-check" data-side="${c.side}"><input type="checkbox" name="chrome" value="${c.id}" checked> ${esc(c.label)}</label>`).join("");
    const content = `<p>${L("NEONHOME.Drop.LimbAsk", { name: esc(actor.name), part: L(`NEONHOME.Drop.Part.${anchor}`) })}</p>`
      + `<div class="form-group"><label>${esc(L("NEONHOME.Drop.Side"))}</label><select name="side">${sideOpt("R")}${sideOpt("L")}</select></div>`
      + (held.length ? `<h4>${esc(L("NEONHOME.Drop.Held"))}</h4><div class="nah-drop-list">${heldRows}</div>` : "")
      + `<h4>${esc(L("NEONHOME.Drop.Chrome"))}</h4><div class="nah-drop-list">${chromeRows}<em class="nah-no-chrome">${esc(L("NEONHOME.Drop.NoChrome"))}</em></div>`;
    return Compat.DialogV2.prompt({
      window: { title: L("NEONHOME.Drop.LimbTitle"), icon: "fa-solid fa-hand" },
      position: { width: 460 },
      content,
      classes: ["neon-home-dialog"],
      rejectClose: false,
      render: (event, dialog) => {
        const form = dialog.element.querySelector("form") ?? dialog.element;
        const select = form?.querySelector("[name=side]");
        if (!select) return;
        const sync = () => {
          const s = select.value;
          // a hand's two-handed weapon goes; with the other arm gone too, everything does
          const both = lostSides.includes(s === "L" ? "R" : "L");
          for (const row of form.querySelectorAll("[data-hands]")) row.querySelector("input").checked = both || Number(row.dataset.hands) >= 2;
          let any = false;
          for (const row of form.querySelectorAll("[data-side]")) {
            const here = row.dataset.side === s;
            row.hidden = !here;
            row.querySelector("input").disabled = !here;
            any ||= here;
          }
          form.querySelector(".nah-no-chrome").hidden = any;
        };
        select.addEventListener("change", sync);
        sync();
      },
      ok: {
        label: L("NEONHOME.Drop.Confirm"),
        callback: (event, button) => {
          const f = button.form;
          return {
            side: f.elements.side.value,
            held: [...f.querySelectorAll("[name=held]:checked")].map((el) => el.value),
            chrome: [...f.querySelectorAll("[name=chrome]:checked:not(:disabled)")].map((el) => el.value)
          };
        }
      }
    });
  },

  /**
   * Lead GM: a Dismembered Arm, Hand or Leg. A lost hand drops what it was holding ("drop anything it
   * was holding"), and a lost cyberlimb comes off with its cyberware: the GM picks the side, and
   * everything lands in one pile. An offline cyberlimb's own injury only drops what's held (the limb
   * is still attached).
   */
  async onInjury(actor, injury) {
    if (actor?.type !== "character") return;
    const { anchor, kind } = placeInjury(String(injury.name ?? ""), injury.system?.location === "head" ? "head" : "body");
    if (kind !== "severed" || !["arm", "hand", "leg"].includes(anchor)) return;
    const offline = !!injury.getFlag(MODULE_ID, "cyberLimb");
    const held = Settings.get("dropHeld") && anchor !== "leg" ? this.held(actor) : [];
    const chrome = Settings.get("dropCyberlimbs") && !offline ? this.severedChrome(actor, anchor) : [];
    if (!held.length && !chrome.length) return;
    const flagSide = injury.getFlag(MODULE_ID, "side");
    const known = flagSide === "L" || flagSide === "R" ? flagSide : null;
    const others = actor.items.filter((i) => i.type === "criticalInjury" && i.id !== injury.id);
    const lostSides = traumaMap(others, MODULE_ID).severed.filter((s) => s.limb === "arm" || s.limb === "hand").map((s) => s.side);
    if (!chrome.length) return this.dropHeld(actor, known, { reason: "dismembered", lostSides, injury });
    const sides = [...new Set(chrome.map((c) => c.side))];
    const side = known ?? (sides.length === 1 ? sides[0] : "R");
    const answer = await this._askLimb(actor, anchor, side, held, chrome, lostSides);
    if (!answer) return;
    if (answer.side && answer.side !== flagSide) await injury.setFlag(MODULE_ID, "side", answer.side);
    // On a cyberlimb, Cybertech treats the injury (Cyberpunk RED p.223): say so on it.
    if (this.isCyberSide(actor, anchor, answer.side)) await this.noteCybertech(injury);
    const chromeItems = answer.chrome.map((id) => actor.items.get(id)).filter(Boolean);
    const drop = [...held.filter((i) => answer.held.includes(i.id)), ...chromeItems];
    // Torn off, the cyberware needs repairing with Cybertech before it's any use (p.226).
    await this.dropItems(actor, drop, { reason: "severed", destroyed: chromeItems.map((i) => i.id) });
  },

  /** Is the arm, hand or leg on this side cyberware (a cyberarm's hand is cyberware too)? */
  isCyberSide(actor, anchor, side) {
    const type = anchor === "leg" ? "cyberLeg" : "cyberArm";
    const roots = HomeOps.cyberware(actor).types.find((t) => t.type === type)?.roots ?? [];
    return roots.some((r) => !r.meat && !r.glove && (r.side ?? "R") === side);
  },

  /** Add the Cybertech note to an injury on a cyberlimb, once. */
  async noteCybertech(injury) {
    if (injury.getFlag(MODULE_ID, "cybertech")) return;
    const desc = String(injury.system?.description?.value ?? "");
    await injury.update({
      "system.description.value": `${desc}<p><em>${L("NEONHOME.Drop.CybertechNote")}</em></p>`,
      [`flags.${MODULE_ID}.cybertech`]: true
    });
  },

  /**
   * Picked up from a pile: it's no longer a dropped item, and what was installed in it (the scope on
   * the rifle) goes back on. Runs on the client that created the item.
   */
  async restoreDropped(item) {
    const actor = item.parent;
    const tree = item.getFlag(MODULE_ID, "dropTree");
    if (!actor || (!tree && !item.getFlag(MODULE_ID, "dropped"))) return;
    if (game.itempiles?.API?.isValidItemPile?.(actor)) return;
    const rebuild = tree && typeof item.createInstalledItemsOnActor === "function";
    const update = { [`flags.${MODULE_ID}.-=dropped`]: null, [`flags.${MODULE_ID}.-=dropTree`]: null };
    // (what was dropped before Cyberpunk RED 0.93 has its nested trees where 0.92 kept them)
    if (rebuild) update[`flags.${SYSTEM_ID}.cprInstallTree`] = currentTree(foundry.utils.deepClone(tree));
    await item.update(update, { [MODULE_ID]: { [CHECKED]: true } });
    if (rebuild) await item.createInstalledItemsOnActor(true);
  },

  /**
   * Lead GM, when an item leaves a pile Neon At Home made: once nothing it dropped is left, the pile
   * token goes. (Item Piles' own "delete when empty" can't tell, with Cyberpunk RED's skills and
   * built-in cyberware on character-type pile actors.)
   */
  async clearPile(actor) {
    const token = actor?.isToken ? actor.token : null;
    if (!token?.getFlag?.(MODULE_ID, "dropPile")) return;
    if (actor.items.some((i) => i.getFlag(MODULE_ID, "dropped"))) return;
    if (token.parent?.tokens?.has?.(token.id) === false) return;
    await token.delete();
  }
};

