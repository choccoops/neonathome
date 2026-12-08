import { MODULE_ID, TEMPLATE_PATH } from "../constants.js";
import { Settings } from "../settings.js";
import { HomeOps } from "../home/ops.js";
import { HeatOps } from "../home/heat-ops.js";
import { MessengerBridge } from "../home/messenger-ops.js";
import { LOCKS, PART3_REF } from "../data/quicknet.js";
import { SEVERITY } from "../data/heat.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

const VIEWS = [
  { id: "chars", icon: "fa-solid fa-fire" },
  { id: "owners", icon: "fa-solid fa-building" },
  { id: "terminals", icon: "fa-solid fa-terminal" }
];

/**
 * Trace & Heat (GM): each character's Heat with each owner, as bars and bands, the recent Traces,
 * and the GM's buttons (add, set, clear, wipe a job, start a countdown); the owners (rename, merge);
 * and terminals at the book's lock grades for Night City Messenger.
 */
export class HeatApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static instance = null;

  static DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-heat`,
    classes: ["neon-home", "nah-heat"],
    tag: "div",
    window: { title: "NEONHOME.Heat.Title", icon: "fa-solid fa-fire", resizable: true },
    position: { width: 940, height: 720 },
    actions: {
      heatView: HeatApp.#onView,
      heatPick: HeatApp.#onPick,
      heatAdd: HeatApp.#onAdd,
      heatSet: HeatApp.#onSet,
      heatClear: HeatApp.#onClear,
      heatWipe: HeatApp.#onWipe,
      heatRename: HeatApp.#onRename,
      heatMerge: HeatApp.#onMerge,
      heatCountdown: HeatApp.#onCountdown,
      heatCountdownClear: HeatApp.#onCountdownClear,
      heatTerminal: HeatApp.#onTerminal
    }
  };

  static PARTS = {
    body: { template: `${TEMPLATE_PATH}/heat.hbs`, scrollable: [".nah-heat-main"] }
  };

  uiState = { view: "chars", actor: null, busy: false };

  /** Open the tracker (GM only). */
  static open({ view = null, actor = null } = {}) {
    if (!game.user?.isGM) {
      ui.notifications.warn(L("NEONHOME.Heat.GMOnly"));
      return null;
    }
    if (!HeatOps.on) {
      ui.notifications.warn(L("NEONHOME.Heat.Off"));
      return null;
    }
    const app = (this.instance ??= new this());
    if (view && VIEWS.some((v) => v.id === view)) app.uiState.view = view;
    if (actor) app.uiState.actor = typeof actor === "string" ? actor : actor.uuid;
    app.render({ force: true });
    return app;
  }

  static refresh() {
    const app = this.instance;
    if (!app?.rendered) return;
    const active = globalThis.document?.activeElement;
    if (active && app.element?.contains(active) && active.matches?.("input[type=text], input[type=number]")) return;
    app.render();
  }

  async act(fn) {
    if (this.uiState.busy) return null;
    this.uiState.busy = true;
    try {
      return await HomeOps.run(fn);
    } finally {
      this.uiState.busy = false;
      if (this.rendered) this.render();
    }
  }

  async _prepareContext() {
    const ui_ = this.uiState;
    const rows = HeatOps.rows();
    if (!rows.some((r) => r.uuid === ui_.actor)) ui_.actor = rows[0]?.uuid ?? null;
    const sel = rows.find((r) => r.uuid === ui_.actor) ?? null;
    const owners = HeatOps.owners();
    const rules = HeatOps.rules;
    const api = MessengerBridge.api;
    return {
      views: VIEWS.map((v) => ({ ...v, label: L(`NEONHOME.Heat.View.${v.id}`), active: v.id === ui_.view })),
      view: { chars: ui_.view === "chars", owners: ui_.view === "owners", terminals: ui_.view === "terminals" },
      ref: PART3_REF,
      rules: { ...rules, line: L("NEONHOME.Heat.RulesLine", rules) },
      messenger: !!api,
      feed: {
        on: Settings.get("heatFeed") !== false,
        live: !!MessengerBridge._sub,
        line: !api ? L("NEONHOME.Heat.Feed.NoMessenger") : Settings.get("heatFeed") === false ? L("NEONHOME.Heat.Feed.Off") : MessengerBridge._sub ? L("NEONHOME.Heat.Feed.Live") : L("NEONHOME.Heat.Feed.Down")
      },
      chars: rows.map((r) => ({ uuid: r.uuid, name: r.name, img: r.img, selected: r.uuid === ui_.actor, top: r.owners[0] ? `${r.owners[0].name}: ${r.owners[0].value}` : L("NEONHOME.Heat.Band.cold"), hot: r.hot, countdown: !!r.countdown })),
      sel,
      amounts: Object.entries(SEVERITY).map(([k, n]) => ({ key: k, n, label: L(`NEONHOME.Heat.Severity.${k}`) })),
      ownerOptions: owners.map((o) => ({ value: o.id, label: o.name })),
      owners: owners.map((o) => ({ ...o, into: owners.filter((x) => x.id !== o.id).map((x) => ({ value: x.id, label: x.name })) })),
      locks: Object.entries(LOCKS).map(([k, v]) => ({ key: k, label: L(`NEONHOME.Heat.Lock.${k}`), iface: v.iface, skill: v.skill, selected: k === "standard" })),
      countdown: sel?.countdown ? { ...sel.countdown, minutes: Math.round(sel.countdown.seconds / 60) } : null
    };
  }

  /* ---------------------------------------- */
  /*  Actions                                  */
  /* ---------------------------------------- */

  static #val(target, name) {
    const box = target.closest("[data-heat-box]") ?? this.element;
    const el = box?.querySelector?.(`[name="${name}"]`);
    if (!el) return "";
    return el.type === "checkbox" ? el.checked : el.value;
  }

  static #onView(event, target) {
    this.uiState.view = target.dataset.view;
    this.render();
  }

  static #onPick(event, target) {
    this.uiState.actor = target.closest("[data-actor]")?.dataset.actor ?? null;
    this.render();
  }

  static #onAdd(event, target) {
    const actor = this.uiState.actor;
    const named = String(HeatApp.#val.call(this, target, "owner") ?? "").trim();
    const picked = HeatApp.#val.call(this, target, "ownerId");
    const note = String(HeatApp.#val.call(this, target, "note") ?? "").trim();
    const job = String(HeatApp.#val.call(this, target, "job") ?? "").trim();
    const severity = target.dataset.severity;
    return this.act(() => HeatOps.add(actor, {
      ...(named ? { owner: named } : { ownerId: picked || "unknown" }),
      severity,
      what: note || L("NEONHOME.Heat.ByHand", { severity: L(`NEONHOME.Heat.Severity.${severity}`) }),
      job: job ? `gm:${job.toLowerCase()}` : "",
      jobLabel: job || ""
    }));
  }

  static #onSet(event, target) {
    const owner = target.closest("[data-owner]")?.dataset.owner;
    const value = Number(HeatApp.#val.call(this, target, "value")) || 0;
    return this.act(() => HeatOps.set(this.uiState.actor, owner, value));
  }

  static #onClear(event, target) {
    const owner = target.closest("[data-owner]")?.dataset.owner;
    return this.act(() => HeatOps.clear(this.uiState.actor, owner));
  }

  static #onWipe(event, target) {
    const owner = target.closest("[data-owner]")?.dataset.owner;
    return this.act(() => HeatOps.wipe(this.uiState.actor, owner, target.dataset.job));
  }

  static #onRename(event, target) {
    const owner = target.closest("[data-owner]")?.dataset.owner;
    return this.act(() => HeatOps.rename(owner, HeatApp.#val.call(this, target, "rename")));
  }

  static #onMerge(event, target) {
    const owner = target.closest("[data-owner]")?.dataset.owner;
    const into = HeatApp.#val.call(this, target, "into");
    if (!into) return null;
    return this.act(() => HeatOps.merge(owner, into));
  }

  static #onCountdown(event, target) {
    return this.act(() => MessengerBridge.countdown(this.uiState.actor, {
      title: HeatApp.#val.call(this, target, "cdTitle"),
      minutes: Number(HeatApp.#val.call(this, target, "cdMinutes")) || 30,
      hidden: !!HeatApp.#val.call(this, target, "cdHidden")
    }));
  }

  static #onCountdownClear() {
    return this.act(() => MessengerBridge.clearCountdown(this.uiState.actor));
  }

  static #onTerminal(event, target) {
    const v = (n) => HeatApp.#val.call(this, target, n);
    return this.act(() => MessengerBridge.createTerminal({ name: v("tName"), org: v("tOrg"), grade: v("tGrade"), username: v("tUser"), password: v("tPass"), tty: !!v("tTty") }));
  }
}
