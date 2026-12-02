import { NEON_HUB_ID, NCM_ID } from "../constants.js";
import { Compat } from "../compat.js";
import { credNews } from "../data/social.js";
import { excerpt } from "../data/util.js";
import { SocialOps } from "./social-ops.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const lead = () => game.user.isGM && Compat.activeGM?.id === game.user.id;
const setting = (scope, key) => {
  try {
    return game.modules.get(scope)?.active ? game.settings.get(scope, key) : null;
  } catch {
    return null;
  }
};

/** Whether a version string is at least another ("1.40.0"). */
export const atLeast = (version, min) => {
  const a = String(version ?? "").split(".").map((n) => parseInt(n, 10) || 0);
  const b = String(min).split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  return true;
};

/**
 * The city's news, written from what the other Neon modules report. Neon Hub (1.40.0 and later)
 * calls a hook for each Standing, Heat and gig change, and Neon Combat Manager (1.83.0 and later)
 * for the Alert's security response and a chase ending; Patchwork listens to those. With an
 * earlier version of either it falls back to watching what that module stores (Street Cred's
 * log, a gig's status, a combat's Alert and chase flags) and comparing it with what it saw last.
 * A headquarters lost and Reputation are always read that way. Nothing that was already true when
 * the world loaded makes a story.
 *
 * Only the lead GM's client writes; each kind of story has a switch in Patchwork's Rules.
 */
export const SocialNews = {
  _boot: 0,
  _cred: new Map(),
  _rep: new Map(),
  _gigs: new Map(),
  _hq: new Map(),
  _combat: new Map(),
  _psycho: new Set(),

  init() {
    this.snapshot();
    Hooks.on(`${NEON_HUB_ID}.credChanged`, () => this.cred());
    Hooks.on(`${NEON_HUB_ID}.standingChanged`, (actor, change) => this.onCred(actor, "standing", change));
    Hooks.on(`${NEON_HUB_ID}.heatChanged`, (actor, change) => this.onCred(actor, "heat", change));
    Hooks.on(`${NEON_HUB_ID}.gigChanged`, (entry, change) => this.onGig(change));
    Hooks.on(`${NCM_ID}.alertResponse`, () => this.onResponse());
    Hooks.on(`${NCM_ID}.chaseEnded`, () => this.onChase());
    Hooks.on("updateActor", (actor, changes) => this.reputation(actor, changes));
    Hooks.on("createJournalEntryPage", (page) => this.page(page, true));
    Hooks.on("updateJournalEntryPage", (page) => this.page(page));
    Hooks.on(`${NEON_HUB_ID}.hqChanged`, () => this.hq());
    Hooks.on("updateCombat", (combat) => this.combat(combat));
    Hooks.on("deleteCombat", (combat) => this._combat.delete(combat.id));
    Hooks.on(`${NCM_ID}.conditionAdded`, (actor, condition) => this.condition(actor, condition));
    // subscriptions are charged when the month turns
    Hooks.on(`${NEON_HUB_ID}.calendarChanged`, (list) => list && this.month());
    Hooks.on("updateWorldTime", () => this.month());
  },

  month() {
    if (!lead()) return;
    SocialOps.renew().catch((err) => console.warn("cpr-neon-at-home | Patchwork: renewing subscriptions failed", err));
  },

  /** What is true now, so only what changes from here on is news. */
  snapshot() {
    this._boot = Date.now();
    for (const [uuid, person] of Object.entries(setting(NEON_HUB_ID, "streetCred")?.people ?? {})) this._cred.set(uuid, Number(person?.log?.[0]?.at) || 0);
    for (const actor of game.actors ?? []) this._rep.set(actor.id, this._repOf(actor));
    for (const entry of game.journal ?? []) for (const page of entry.pages ?? []) this._gigs.set(page.id, this._gig(page)?.status ?? null);
    for (const [id, hq] of Object.entries(setting(NEON_HUB_ID, "headquarters") ?? {})) this._hq.set(id, hq?.status ?? "active");
    for (const combat of game.combats ?? []) this._combat.set(combat.id, this._combatState(combat));
    SocialOps._month = SocialOps.clock().month;
  },

  _repOf: (actor) => Number(foundry.utils.getProperty(actor, "system.reputation.value")) || 0,

  /** How a story names a character: by name once they're known, else as somebody. */
  who(actor) {
    return actor && this._repOf(actor) >= SocialOps.rules.nameAtRep ? actor.name : L("NEONHOME.Social.News.Someone");
  },

  /** The district a character is in on Neon Combat Manager's city map, else just the city. */
  where(actor) {
    try {
      const ncm = game.modules.get(NCM_ID);
      const place = ncm?.active && actor ? ncm.api?.hub?.whereIs?.(actor) : null;
      if (typeof place === "string" && place) return place;
    } catch { /* no map */ }
    return L("NEONHOME.Social.News.City");
  },

  _tell(source, key, data, extra = {}) {
    if (!lead()) return null;
    return SocialOps.report(source, { headline: L(`NEONHOME.Social.News.${key}.Headline`, data), text: L(`NEONHOME.Social.News.${key}.Text`, data), ...extra })
      .catch((err) => console.warn("cpr-neon-at-home | Patchwork: a story wasn't written", err));
  },

  /** Neon Hub calls standingChanged, heatChanged and gigChanged itself (1.40.0 and later). */
  get hubEvents() {
    const hub = game.modules.get(NEON_HUB_ID);
    return !!hub?.active && atLeast(hub.version, "1.40.0");
  },

  /** Neon Combat Manager calls alertResponse and chaseEnded itself (1.83.0 and later: the names are in its api.hooks). */
  get ncmEvents() {
    const ncm = game.modules.get(NCM_ID);
    return !!ncm?.active && !!ncm.api?.hooks?.alertResponse && !!ncm.api.hooks.chaseEnded;
  },

  /* Neon Hub: Street Cred */

  _credStory(actor, n) {
    const data = { who: this.who(actor), faction: n.name, where: this.where(actor) };
    if (n.what === "heat") this._tell("heat", "heat", data);
    else this._tell("standing", n.up ? "standingUp" : "standingDown", data);
  },

  /** Neon Hub's standingChanged / heatChanged: (actor, { faction, from, to }). */
  onCred(actor, what, change = {}) {
    if (!actor?.hasPlayerOwner) return;
    const entry = { at: 1, what, key: change.faction?.id ?? "ncpd", name: change.faction?.name ?? "", from: change.from, to: change.to };
    for (const n of credNews([entry], 0)) this._credStory(actor, n);
  },

  /** An earlier Neon Hub: read the record's log. */
  cred() {
    if (this.hubEvents) return;
    const people = setting(NEON_HUB_ID, "streetCred")?.people ?? {};
    for (const [uuid, person] of Object.entries(people)) {
      const since = this._cred.get(uuid) ?? this._boot;
      this._cred.set(uuid, Math.max(since, Number(person?.log?.[0]?.at) || 0));
      if (!lead()) continue;
      const actor = fromUuidSync(uuid);
      if (!actor?.hasPlayerOwner) continue;
      for (const n of credNews(person?.log, since)) this._credStory(actor, n);
    }
  },

  reputation(actor, changes) {
    if (foundry.utils.getProperty(changes ?? {}, "system.reputation.value") === undefined) return;
    const before = this._rep.get(actor.id);
    const value = this._repOf(actor);
    this._rep.set(actor.id, value);
    if (before === undefined || value <= before || !actor.hasPlayerOwner) return;
    this._tell("reputation", "reputation", { who: actor.name, where: this.where(actor) });
  },

  /* Neon Hub: the Journal's gigs and screamsheets */

  _record(page) {
    const flag = page?.flags?.[NEON_HUB_ID]?.page;
    return flag && typeof flag === "object" ? flag : null;
  },

  _gig(page) {
    const flag = this._record(page);
    return flag?.kind === "gig" ? flag.data ?? null : null;
  },

  page(page, created = false) {
    const flag = this._record(page);
    if (flag?.kind === "screamsheet") {
      const sheet = flag.data ?? {};
      if (!created && sheet.published && lead()) {
        const stories = (Array.isArray(sheet.stories) ? sheet.stories : [])
          .filter((s) => s?.headline || s?.body)
          .map((s) => ({ headline: String(s.headline ?? ""), text: excerpt(s.body, 1800), image: String(s.image ?? "") }));
        SocialOps.importSheet(page.uuid ?? page.id, { masthead: sheet.masthead, stories })
          .catch((err) => console.warn("cpr-neon-at-home | Patchwork: a screamsheet wasn't carried", err));
      }
      return;
    }
    const gig = this._gig(page);
    if (!gig) return;
    const before = this._gigs.get(page.id);
    this._gigs.set(page.id, gig.status ?? null);
    // an earlier Neon Hub: tell a move from the page itself
    if (this.hubEvents || created || before === undefined || before === gig.status) return;
    this._gigStory(gig);
  },

  _gigStory(gig) {
    const data = { where: String(gig?.location ?? "").trim() || L("NEONHOME.Social.News.City"), client: String(gig?.client ?? "").trim() || L("NEONHOME.Social.News.Someone") };
    if (gig?.status === "completed") this._tell("gig", "gigDone", data);
    else if (gig?.status === "failed") this._tell("gig", "gigFailed", data);
  },

  /** Neon Hub's gigChanged: (entry, { from, to, gig }). A gig made already finished isn't a story. */
  onGig({ from = null, gig = null } = {}) {
    if (from !== null) this._gigStory(gig);
  },

  /* Neon Hub: headquarters */

  hq() {
    for (const [id, hq] of Object.entries(setting(NEON_HUB_ID, "headquarters") ?? {})) {
      const before = this._hq.get(id);
      const status = hq?.status ?? "active";
      this._hq.set(id, status);
      if (before !== "active" || status === "active") continue;
      this._tell("hq", status === "destroyed" ? "hqDestroyed" : "hqLost", { name: String(hq?.name ?? ""), where: String(hq?.location ?? "").trim() || L("NEONHOME.Social.News.City") });
    }
  },

  /* Neon Combat Manager: the Alert's security response, and chases */

  _combatState(combat) {
    const flags = combat?.flags?.[NCM_ID] ?? {};
    return { called: !!flags.alert?.called, chase: !!flags.chase, over: !!flags.chase?.ended };
  },

  /** An earlier Neon Combat Manager: read the combat's flags. */
  combat(combat) {
    const before = this._combat.get(combat.id) ?? { called: false, chase: false, over: false };
    const state = this._combatState(combat);
    this._combat.set(combat.id, state);
    if (this.ncmEvents) return;
    if (state.called && !before.called) this.onResponse();
    if (before.chase && !before.over && (state.over || !state.chase)) this.onChase();
  },

  /** Neon Combat Manager's alertResponse: the countdown ran out. */
  onResponse() {
    this._tell("response", "response", { where: L("NEONHOME.Social.News.City") });
  },

  /** Neon Combat Manager's chaseEnded. */
  onChase() {
    this._tell("chase", "chase", { where: L("NEONHOME.Social.News.City") });
  },

  /* Neon Combat Manager: Extreme Cyberpsychosis */

  condition(actor, condition) {
    if (condition?.id !== "extremeCyberpsychosis" || !actor || this._psycho.has(actor.id)) return;
    this._psycho.add(actor.id);
    this._tell("psycho", "psycho", { who: this.who(actor), where: this.where(actor) });
  }
};
