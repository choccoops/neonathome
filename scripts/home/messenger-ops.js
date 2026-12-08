import { MODULE_ID } from "../constants.js";
import { Compat } from "../compat.js";
import { Settings } from "../settings.js";
import { HomeOps, RuleBlock } from "./ops.js";
import { HeatOps } from "./heat-ops.js";
import { NC_MESSENGER } from "./cache-ops.js";
import { SEVERITY } from "../data/heat.js";
import { LOCKS, terminalPreset } from "../data/quicknet.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const esc = (s) => Handlebars.escapeExpression(String(s ?? ""));

/** Night City Messenger's internal event for a recorded trace (GM side; not part of its versioned API). */
export const TRACE_EVENT = "trace:recorded";

/**
 * Neon At Home and Night City Messenger, for quick netrunning: the Trace feed into the Heat
 * tracker, terminals at the book's lock grades, a `heat` command at its TTY prompt, and countdowns
 * in its HUD. Everything public goes through api.v2; the one thing that isn't (the trace event on
 * its internal bus) is touched only behind feature checks and try/catch, and never throws back
 * into the Messenger. Without the Messenger (or with an internal that changed) it all degrades: the
 * tracker runs on the GM's buttons, countdowns go to chat.
 */
export const MessengerBridge = {
  _warned: false,
  _sub: null,
  _command: false,

  /** The Messenger's api.v2, or null. */
  get api() {
    try {
      const mod = game.modules.get(NC_MESSENGER);
      const api = mod?.active ? mod.api?.v2 : null;
      return api && typeof api === "object" ? api : null;
    } catch {
      return null;
    }
  },

  /** One console warning, ever, for anything about the Messenger's internals not being as expected. */
  warnOnce(what, err) {
    if (this._warned) return;
    this._warned = true;
    console.warn(`${MODULE_ID} | Night City Messenger: ${what}. The Heat tracker carries on from the GM's buttons.`, err ?? "");
  },

  /** The Messenger's internal event bus (its api v1 field, else its game.nightcity service), or null. */
  bus() {
    try {
      const mod = game.modules.get(NC_MESSENGER);
      if (!mod?.active) return null;
      const bus = mod.api?.eventBus ?? globalThis.game?.nightcity?.eventBus ?? null;
      return bus && typeof bus.on === "function" ? bus : null;
    } catch {
      return null;
    }
  },

  /** Start what can start (every client: the command; the GM: the feed). Safe to call twice. */
  start() {
    if (!this.api) return;
    this.registerCommand();
    if (game.user?.isGM) this.listen();
  },

  /** GM: listen for the Messenger's recorded traces. False when its bus isn't there to listen to. */
  listen() {
    if (this._sub) return true;
    if (!game.modules.get(NC_MESSENGER)?.active) return false;
    const bus = this.bus();
    if (!bus) {
      this.warnOnce("its trace event bus isn't there");
      return false;
    }
    try {
      this._sub = bus.on(TRACE_EVENT, (data) => {
        try {
          this.onTrace(data).catch((err) => this.warnOnce("a trace couldn't be read", err));
        } catch (err) {
          this.warnOnce("a trace couldn't be read", err);
        }
      }, MODULE_ID) ?? true;
      return true;
    } catch (err) {
      this.warnOnce("its trace event couldn't be listened to", err);
      this._sub = null;
      return false;
    }
  },

  /** Whether the Messenger's Trace Consequences are on (off: its failures add no Heat). */
  consequencesOn() {
    try {
      const has = this.api?.features?.has;
      return typeof has === "function" ? has.call(this.api.features, "traceConsequences") !== false : true;
    } catch {
      return true;
    }
  },

  /**
   * A recorded trace, as the Messenger hands it over ({ row, heat }): a failure's severity becomes
   * Heat against the owner of what it was on. Only one GM's client counts it, and each row once.
   * @returns {Promise<object|null>} what was added, or null for nothing
   */
  async onTrace(data) {
    try {
      if (!game.user?.isGM || Compat.activeGM?.id !== game.user.id) return null;
      if (!HeatOps.on || Settings.get("heatFeed") === false) return null;
      const row = data?.row;
      if (!row || typeof row !== "object" || !row.id) return null;
      if (row.outcome === "success" || !SEVERITY[row.severity]) return null;
      if (!this.consequencesOn()) return null;
      const actor = row.actorId ? game.actors?.get?.(String(row.actorId)) : null;
      if (!actor) return null;
      const owner = this.ownerOf(row);
      const object = String(row.objectName || row.source || L("NEONHOME.Heat.Feed.Something")).slice(0, 80);
      const day = HeatOps.date(actor);
      return await HeatOps.add(actor, {
        owner,
        severity: row.severity,
        what: L("NEONHOME.Heat.Feed.What", { action: String(row.action ?? "").replace(/[-_]/g, " ") || "?", object }),
        job: `${row.targetUuid || row.objectId || row.targetNetworkId || object}@${day}`,
        jobLabel: L("NEONHOME.Heat.Feed.Job", { object, date: day }),
        row: String(row.id),
        source: "messenger"
      });
    } catch (err) {
      this.warnOnce("a trace couldn't be read", err);
      return null;
    }
  },

  /**
   * Whose a trace was: the terminal's organization (or its owner), the network's name, the
   * shard's maker; "" for the Unknown owner.
   */
  ownerOf(row = {}) {
    const real = (v) => {
      const s = String(v ?? "").trim();
      return s && !/^unknown$/i.test(s) ? s : "";
    };
    try {
      const item = row.targetUuid ? globalThis.fromUuidSync?.(row.targetUuid) : null;
      const flags = item?.flags?.[NC_MESSENGER] ?? {};
      if (flags.isTerminal || row.targetKind === "terminal") {
        const meta = flags.terminalConfig?.metadata ?? {};
        const who = real(meta.org) || real(meta.owner);
        if (who) return who;
      }
      if (row.targetNetworkId) {
        const name = this.networkName(row.targetNetworkId);
        if (name) return name;
      }
      if (flags.isDataShard || row.targetKind === "shard") {
        const who = real(flags.config?.metadata?.creator);
        if (who) return who;
      }
    } catch {
      // nothing to go on: the Unknown owner
    }
    return "";
  },

  /** A network's name from the Messenger's network service (internal, so guarded), else its id. */
  networkName(id) {
    try {
      const n = globalThis.game?.nightcity?.networkService?.getNetwork?.(id);
      if (n?.name) return String(n.name);
    } catch {
      // fall back to the id
    }
    return String(id ?? "");
  },

  /* ---------------------------------------- */
  /*  The heat command                         */
  /* ---------------------------------------- */

  /** Every client: a `heat` command at the Messenger's TTY prompt. */
  async registerCommand() {
    const reg = this.api?.terminals?.registerCommand;
    if (this._command || typeof reg !== "function") return false;
    try {
      const res = await reg.call(this.api.terminals, { name: "heat", help: L("NEONHOME.Heat.Command.Help"), run: (ctx) => this.heatCommand(ctx) });
      this._command = !!res?.ok;
      return this._command;
    } catch (err) {
      console.warn(`${MODULE_ID} | the heat command wasn't added to Night City Messenger's terminals`, err);
      return false;
    }
  },

  /** What `heat` prints: how hot the character is with this machine's owner, as a band. */
  heatCommand(ctx = {}) {
    try {
      if (!HeatOps.on) return L("NEONHOME.Heat.Command.Off");
      if (!game.user?.isGM && !HeatOps.playersSee) return L("NEONHOME.Heat.Command.Hidden");
      const actor = ctx.actorId ? game.actors?.get?.(ctx.actorId) : game.user?.character ?? null;
      if (!actor) return L("NEONHOME.Heat.Command.NoOne");
      const owner = this.ownerOf({ targetUuid: ctx.itemUuid, targetKind: "terminal" });
      if (!owner) return L("NEONHOME.Heat.Command.NoOwner");
      const b = HeatOps.bandWith(actor, owner);
      return [L("NEONHOME.Heat.Command.Line", { owner: b.name, band: L(`NEONHOME.Heat.Band.${b.band}`).toUpperCase() }), L(`NEONHOME.Heat.Command.Means.${b.band}`)];
    } catch {
      return L("NEONHOME.Heat.Command.Off");
    }
  },

  /* ---------------------------------------- */
  /*  Terminal presets                         */
  /* ---------------------------------------- */

  /**
   * GM: a Messenger terminal at one of the four lock grades (its terminals.create): a name, the
   * organization that owns it, one account behind the grade's lock.
   * @param {object} o - { name, org, grade, username, password, tty }
   * @returns {Promise<{itemId, uuid, accountIds}>}
   */
  async createTerminal(o = {}) {
    if (!game.user?.isGM) throw new RuleBlock(L("NEONHOME.Heat.GMOnly"));
    const api = this.api;
    if (typeof api?.terminals?.create !== "function") throw new RuleBlock(L("NEONHOME.Heat.Terminal.NoMessenger"));
    if (!String(o.name ?? "").trim()) throw new RuleBlock(L("NEONHOME.Heat.Terminal.NeedName"));
    const grade = LOCKS[o.grade] ? o.grade : "standard";
    const preset = terminalPreset({ ...o, grade, classification: L(`NEONHOME.Heat.Lock.${grade}`) });
    const res = await api.terminals.create(preset);
    if (!res?.ok) throw new RuleBlock(L("NEONHOME.Heat.Terminal.Failed", { error: res?.error ?? "?" }));
    ui.notifications?.info?.(L("NEONHOME.Heat.Terminal.Made", { name: preset.name, grade: L(`NEONHOME.Heat.Lock.${grade}`), iface: LOCKS[grade].iface, skill: LOCKS[grade].skill }));
    return res.data;
  },

  /* ---------------------------------------- */
  /*  Countdowns                               */
  /* ---------------------------------------- */

  _hudId: (actor) => `${MODULE_ID}-heat-${actor.id}`,

  /**
   * GM: tell a character's player a countdown is running (the GM says it runs, not necessarily for
   * how long): the Messenger's HUD for that character's owners, with the time or a plain "running"
   * when hidden; without the Messenger, a whisper.
   * @param {object} o - { title, minutes, hidden }
   */
  async countdown(actorRef, { title = "", minutes = 30, hidden = true } = {}) {
    HeatOps._gm();
    const actor = HeatOps._actor(actorRef);
    const name = String(title).trim().slice(0, 40) || L("NEONHOME.Heat.Countdown.Default");
    const seconds = Math.max(60, Math.round((Number(minutes) || 30) * 60));
    let hud = false;
    const api = this.api;
    if (typeof api?.hud?.countdown === "function") {
      try {
        const o = { id: this._hudId(actor), title: name, tone: "red", icon: "fa-hourglass-half", everyone: false, actorIds: [actor.id] };
        const res = await api.hud.countdown(hidden ? { ...o, count: L("NEONHOME.Heat.Countdown.Running") } : { ...o, seconds });
        hud = !!res?.ok;
      } catch (err) {
        console.warn(`${MODULE_ID} | Night City Messenger's HUD didn't take the countdown: told in chat`, err);
      }
    }
    const owners = game.users?.filter?.((u) => !u.isGM && actor.testUserPermission?.(u, "OWNER"))?.map?.((u) => u.id) ?? [];
    const gms = game.users?.filter?.((u) => u.isGM)?.map?.((u) => u.id) ?? [];
    const time = `${Math.round(seconds / 60)}`;
    if (!hud) {
      const said = hidden ? L("NEONHOME.Heat.Countdown.Player", { title: esc(name) }) : L("NEONHOME.Heat.Countdown.PlayerTimed", { title: esc(name), minutes: time });
      await ChatMessage.create({ content: HomeOps._card("fa-solid fa-hourglass-half", said), whisper: [...owners, ...gms], speaker: { alias: L("NEONHOME.Heat.Title") } });
    }
    await ChatMessage.create({ content: HomeOps._card("fa-solid fa-hourglass-half", L("NEONHOME.Heat.Countdown.GM", { name: esc(actor.name), title: esc(name), minutes: time })), whisper: gms, speaker: { alias: L("NEONHOME.Heat.Title") } });
    await HeatOps.noteCountdown(actor, { title: name, seconds, hidden: !!hidden, hud });
    return { hud };
  },

  /** GM: the countdown is over (off the HUD, or a whisper that it's done). */
  async clearCountdown(actorRef) {
    HeatOps._gm();
    const actor = HeatOps._actor(actorRef);
    const had = HeatOps.state.countdowns[actor.uuid];
    if (had?.hud && typeof this.api?.hud?.clear === "function") {
      try {
        await this.api.hud.clear(this._hudId(actor));
      } catch {
        // gone already
      }
    } else if (had) {
      const owners = game.users?.filter?.((u) => !u.isGM && actor.testUserPermission?.(u, "OWNER"))?.map?.((u) => u.id) ?? [];
      await ChatMessage.create({ content: HomeOps._card("fa-solid fa-hourglass-end", L("NEONHOME.Heat.Countdown.Over", { title: esc(had.title) })), whisper: [...owners, ...(game.users?.filter?.((u) => u.isGM)?.map?.((u) => u.id) ?? [])], speaker: { alias: L("NEONHOME.Heat.Title") } });
    }
    await HeatOps.noteCountdown(actor, null);
  }
};
