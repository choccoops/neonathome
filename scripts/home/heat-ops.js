import { MODULE_ID } from "../constants.js";
import { Settings } from "../settings.js";
import { HomeOps, RuleBlock } from "./ops.js";
import { CacheOps } from "./cache-ops.js";
import {
  SEVERITY, UNKNOWN, normalizeRules, normalizeState, dayNumber, addHeat, setHeat, wipeJob, mergeOwners, renameOwner, standing, jobs, current, band, ownerKey
} from "../data/heat.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const esc = (s) => Handlebars.escapeExpression(String(s ?? ""));
const gmIds = () => game.users?.filter?.((u) => u.isGM)?.map?.((u) => u.id) ?? [];

/**
 * Trace & Heat (Core Rules, Chapter 10, Part 3): the module's own tracker, on the book's numbers.
 * One world setting, written by a GM's client only (a player's client never writes it); the
 * Messenger feed and the GM's buttons both come through here.
 */
export const HeatOps = {
  /** The tracker's switch. */
  get on() {
    return Settings.get("heatTracker") !== false;
  },

  /** The GM's numbers: the fade a day, running hot, known. */
  get rules() {
    return normalizeRules({ fade: Settings.get("heatFade"), hot: Settings.get("heatHot"), known: Settings.get("heatKnown") });
  },

  get state() {
    return normalizeState(Settings.get("heat"));
  },

  /** Whether players see their own bands (the GM always does). */
  get playersSee() {
    return this.on && Settings.get("heatPlayers") !== false;
  },

  /** Today for a character: the day on their Neon Hub calendar, else the real one (as a datashard is stamped). */
  date(actor) {
    return CacheOps.date(actor);
  },

  today(actor) {
    return dayNumber(this.date(actor));
  },

  /** An owner's name as shown (the Unknown owner's, in the user's language). */
  ownerName(state, id) {
    const o = state.owners[id];
    return o?.name || (id === UNKNOWN ? L("NEONHOME.Heat.UnknownOwner") : id);
  },

  _gm() {
    if (!game.user?.isGM) throw new RuleBlock(L("NEONHOME.Heat.GMOnly"));
    if (!this.on) throw new RuleBlock(L("NEONHOME.Heat.Off"));
  },

  _queue: Promise.resolve(),

  /** Change the record, one change at a time: fn(state) returns the new state (and what to say). */
  _write(fn) {
    const job = this._queue.then(async () => {
      const out = await fn(this.state);
      if (out?.state) await game.settings.set(MODULE_ID, "heat", out.state);
      return out;
    });
    this._queue = job.catch(() => null);
    return job;
  },

  _actor(ref) {
    const actor = typeof ref === "string" ? fromUuidSync(ref) ?? game.actors?.get?.(ref) : ref;
    if (!actor) throw new RuleBlock(L("NEONHOME.Error.NotFound"));
    return actor;
  },

  /**
   * GM: add a Trace's Heat for a character against an owner.
   * @param {object} o - { owner: a name, ownerId, amount | severity, what, job, jobLabel, row: a Messenger trace id, source }
   * @returns {Promise<{added, value, notices, owner}>}
   */
  async add(actorRef, o = {}) {
    this._gm();
    const actor = this._actor(actorRef);
    const date = this.date(actor);
    const day = dayNumber(date);
    const out = await this._write((state) => addHeat(state, { ...o, actor: actor.uuid, actorName: actor.name, day, date }, this.rules));
    if (out?.added) await this._notify(actor, out.owner, out.notices, out.value);
    return out;
  },

  /** GM: set (or with 0, clear) a character's Heat with an owner. */
  async set(actorRef, ownerId, value) {
    this._gm();
    const actor = this._actor(actorRef);
    const day = this.today(actor);
    const out = await this._write((state) => setHeat(state, actor.uuid, ownerId, value, day, this.rules));
    await this._notify(actor, ownerId, out?.notices ?? [], out?.value ?? 0);
    return out;
  },

  clear(actorRef, ownerId) {
    return this.set(actorRef, ownerId, 0);
  },

  /** GM: wipe your line, one job's Heat off. */
  async wipe(actorRef, ownerId, job) {
    this._gm();
    const actor = this._actor(actorRef);
    const day = this.today(actor);
    const out = await this._write((state) => wipeJob(state, actor.uuid, ownerId, job, day, this.rules));
    return out?.removed ?? 0;
  },

  /** GM: rename an owner (to a name another has: the two become one). */
  async rename(ownerId, name) {
    this._gm();
    if (!String(name ?? "").trim()) throw new RuleBlock(L("NEONHOME.Heat.NeedName"));
    const day = dayNumber(new Date());
    return this._write((state) => ({ state: renameOwner(state, ownerId, name, day, this.rules) }));
  },

  /** GM: fold one owner into another. */
  async merge(fromId, intoId) {
    this._gm();
    const day = dayNumber(new Date());
    return this._write((state) => ({ state: mergeOwners(state, fromId, intoId, day, this.rules) }));
  },

  /** The GM, told once a character runs hot or becomes known (a whisper, and the tracker shows it). */
  async _notify(actor, ownerId, notices, value) {
    if (!notices?.length) return;
    const name = this.ownerName(this.state, ownerId);
    for (const n of notices) {
      await ChatMessage.create({
        content: HomeOps._card(n === "known" ? "fa-solid fa-user-secret" : "fa-solid fa-fire", L(`NEONHOME.Heat.Notice.${n}`, { name: esc(actor.name), owner: esc(name), n: value })),
        whisper: gmIds(),
        speaker: { alias: L("NEONHOME.Heat.Title") }
      });
    }
  },

  /**
   * A character's bands, for anyone who may see them: [{ owner, name, band, label }] (no numbers).
   * Empty when the tracker is off, or players don't see theirs (the GM always does).
   */
  bands(actor) {
    if (!actor || !this.on || (!game.user?.isGM && !this.playersSee)) return [];
    const state = this.state;
    return standing(state, actor.uuid, this.today(actor), this.rules).map((s) => ({ owner: s.owner, name: this.ownerName(state, s.owner), band: s.band, label: L(`NEONHOME.Heat.Band.${s.band}`) }));
  },

  /** The band a character is in with an owner named (Cold when there's nothing). */
  bandWith(actor, ownerName) {
    const state = this.state;
    const k = ownerKey(ownerName);
    const id = state.aliases[k] ?? k;
    const e = state.chars[actor.uuid]?.[id];
    const value = current(e, this.today(actor), this.rules);
    const name = state.owners[id] ? this.ownerName(state, id) : String(ownerName ?? "").trim();
    return { owner: id, name, band: band(value, e, this.rules) };
  },

  /** For the GM's tracker: every character with Heat (and the player characters), their owners, jobs and recent Traces. */
  rows() {
    const state = this.state;
    const rules = this.rules;
    const uuids = new Set(Object.keys(state.chars));
    for (const a of game.actors ?? []) if (a.type === "character" && a.hasPlayerOwner) uuids.add(a.uuid);
    return [...uuids].map((uuid) => {
      const actor = fromUuidSync(uuid);
      if (!actor) return null;
      const today = this.today(actor);
      const owners = standing(state, uuid, today, rules).map((s) => ({
        ...s,
        name: this.ownerName(state, s.owner),
        label: L(`NEONHOME.Heat.Band.${s.band}`),
        pct: Math.min(100, Math.round((s.value / rules.known) * 100)),
        hotAt: Math.round((rules.hot / rules.known) * 100),
        hot: s.value >= rules.hot,
        jobs: jobs(state, uuid, s.owner).map((j) => ({ ...j, label: j.label || j.job }))
      }));
      const traces = state.traces.filter((t) => t.actor === uuid).slice(-8).reverse().map((t) => ({ ...t, ownerName: this.ownerName(state, t.owner) }));
      return { uuid, id: actor.id, name: actor.name, img: actor.img, owners, traces, countdown: state.countdowns[uuid] ?? null, hot: owners.some((o) => o.hot) };
    }).filter(Boolean).sort((a, b) => (b.owners[0]?.value ?? 0) - (a.owners[0]?.value ?? 0) || a.name.localeCompare(b.name));
  },

  /** The owners in the record, for the GM: [{ id, name, count }]. */
  owners() {
    const state = this.state;
    return Object.values(state.owners).map((o) => ({
      id: o.id,
      name: this.ownerName(state, o.id),
      unknown: o.id === UNKNOWN,
      count: Object.values(state.chars).filter((by) => by[o.id]).length
    })).sort((a, b) => (a.unknown - b.unknown) || a.name.localeCompare(b.name));
  },

  /** Keep a countdown on the record (so the tracker shows it), or take it off. */
  async noteCountdown(actor, data) {
    this._gm();
    return this._write((state) => {
      if (data) state.countdowns[actor.uuid] = { ...data, started: Date.now() };
      else delete state.countdowns[actor.uuid];
      return { state };
    });
  },

  severity: SEVERITY
};
