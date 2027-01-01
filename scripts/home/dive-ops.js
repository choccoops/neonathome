import { MODULE_ID, SYSTEM_ID, NEON_HUB_ID } from "../constants.js";
import { flagKey, replacing, setFlagWhole } from "../flags.js";
import { CPR } from "../cpr.js";
import { HomeOps, RuleBlock } from "./ops.js";
import { Compat } from "../compat.js";
import { HQ } from "./hq.js";
import { Downtime, formatMinutes } from "./downtime.js";
import {
  BLACK_ICE, DEMONS, RIGS, RIG_KEYS, rigKey, rigOf, reach, DIVE_ROUND_MINUTES, ICE_EB, REMOTE_INTERFACE, TOO_DEEP, TRACK_SECONDS, LOCKOUT_SECONDS, fortress,
  DIFFICULTIES, netActions, normalizeArch, fromCprFloors, below, floorOf, pathTo, generate, cprFloors, cacheDv, normalizeAddresses, FIND_DV,
  fortressRoots, fortressMembers, fortressTree, floorFor, rootNode, fortressProblem, linkProblem, buildFortress, FORTRESS,
  archDoor, fortressPlace, newPasskey, watchersOf, slipsPast, normalizeWatchers, normalizeOverseer,
  NET_PROGRAMS, programKey, watcherKit, watcherActions
} from "../data/netarch.js";
import { CacheOps } from "./cache-ops.js";
import { HeldOps } from "./held-ops.js";
import { normalizeVirusHolds, virusReach, takeOverDv } from "../data/held.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const esc = (s) => Handlebars.escapeExpression(String(s ?? ""));

/** Actor flag: the Deep Dive a character is on (see normalizeDive). Item flag on a NET Architecture: its full layout. */
export const DIVE_FLAG = "dive";
export const ARCH_FLAG = "arch";
/** ActiveEffect flag: when a Black ICE effect wears off (world time, seconds). */
export const DIVE_EXPIRES = "diveExpires";
/**
 * ChatMessage flags of a fight with a Watcher: the runner's hit (its damage still to roll), damage
 * or an Effect on a Watcher (the GM's to apply), and a Watcher's Attacker that hit a runner (the
 * GM's to apply).
 */
export const WATCH_HIT = "watchHit";
export const WATCH_DAMAGE = "watchDamage";
export const WATCH_STRIKE = "watchStrike";
/** Decks whose unsafe Jack Out counts as safe: a Kirama Entry or Advanced Deck. */
const SAFE_EXIT = /\bkirama\s+(?:entry|advanced)\b/i;
/** Decks that double the brain damage their runner takes: a Kirama Training Deck, a Zetatech MicroMate (Item Compendium, Chapter 06). */
const BRAIN_TWICE = /\b(?:kirama\s+training|zetatech\s+micromate)\b/i;
/** A Kirama Training Deck: within 2m of an architecture's access point, so never a remote dive. */
const ACCESS_ONLY = /\bkirama\s+training\b/i;
/** Decks with a trick right after Jacking In: a free Pathfinder, a free Armor, two free Speedy Gonzalvez; and one that mends its Programs. */
const SCOUT = /\bmicrotech\s+scout\b/i;
const WARRIOR = /\bmicrotech\s+warrior\b/i;
const KESTREL = /\bkestrel\s*2\b/i;
const PHOENIX = /\braven\s+microcyb\s+phoenix\b/i;

/** Actor flags: the portals a runner has Inscribed, the runners they've Tracked, and their 24-hour lockouts. */
export const PORTALS_FLAG = "portals";
export const TRACKS_FLAG = "tracks";
export const LOCKS_FLAG = "diveLocks";
/** Actor flag: the addresses a runner knows (see normalizeAddresses): the private places they can dive from afar. */
export const ADDRESSES_FLAG = "addresses";
/**
 * Actor flag: coming up for air (Dive Time). A chair cycles after a dive for as long as it was
 * under, an hour at most, before its safe time starts again: { [rig id]: { used: safe Rounds
 * spent, until: world seconds } }. An Ice Bath is refilled each dive instead.
 */
export const RIG_REST_FLAG = "rigRest";
const CYCLE_MAX_MINUTES = 60;
/** The chair a rig id is, whether it stands at home or in a Headquarters' bay. */
const restKey = (id) => String(id ?? "").replace(/^hq:(?!bath$|cradle$)/, "item:");

const now = () => Number(game.time?.worldTime) || 0;
const roll = async (f) => (await new Roll(String(f)).evaluate());
/** A roll made for the other side, with its dice: "11 (7 + 4)". */
const shown = (r) => (r?.result && String(r.result) !== String(r.total) ? `${r.total} (${esc(r.result)})` : r?.total ?? "—");

/** A dive's rig as stored: its key (null: none), name, Range, safe Rounds (null: no limit), set-up minutes. */
function normalizeRig(raw) {
  const key = rigKey(raw?.kind);
  if (!key) return { kind: null, name: "", range: 0, rounds: 0, setup: 0, suite: false, lined: false, used: 0, id: "", bay: false, hq: "" };
  const base = rigOf(key);
  // a dive begun before Dive Rounds has no count of its own: the catalogue's
  const rounds = raw.rounds === null ? null : raw.rounds === undefined ? base.rounds : Math.max(0, Math.floor(Number(raw.rounds) || 0));
  return {
    kind: key,
    name: String(raw.name || base.name),
    range: Math.max(0, Math.min(5, Math.floor(Number(raw.range ?? base.range) || 0))),
    rounds,
    setup: Math.max(0, Math.floor(Number(raw.setup ?? base.setup) || 0)),
    // one of a Headquarters' Deep Dive Suite (its line already reaches a band further: no Long Distance Link on top)
    suite: !!raw.suite,
    lined: !!raw.lined,
    // safe Rounds already spent when they jacked in: the chair hadn't finished cycling since the last dive
    used: Math.max(0, Math.floor(Number(raw.used) || 0)),
    // which of rigs() it is ("": a dive from before this was kept)
    id: String(raw.id ?? ""),
    // one of a Headquarters' chair bays, and which Headquarters (an older dive: a suite's rig that isn't its bath or cradle)
    bay: raw.bay === undefined ? !!raw.suite && !RIGS[key].bath && key !== "cradle" : !!raw.bay,
    hq: String(raw.hq ?? "")
  };
}

/** One architecture's worth of a dive: where the runner is in it and what they've done there. */
function normalizeLevel(raw) {
  return {
    arch: String(raw.arch),
    name: String(raw.name ?? ""),
    at: raw.at ? String(raw.at) : null,
    seen: Array.isArray(raw.seen) ? raw.seen.map(String) : [],
    mapped: Array.isArray(raw.mapped) ? raw.mapped.map(String) : [],
    floors: raw.floors && typeof raw.floors === "object" ? raw.floors : {},
    demon: raw.demon && typeof raw.demon === "object" ? { rez: Number(raw.demon.rez) || 0, derezzed: !!raw.demon.derezzed } : null,
    stealth: raw.stealth === "unseen" ? "unseen" : "seen",
    // the Watchers that have seen them here ({ key, name, kind }), and the ones met on their floors (keys)
    seenBy: (Array.isArray(raw.seenBy) ? raw.seenBy : []).filter((w) => w && typeof w === "object" && w.key)
      .map((w) => ({ key: String(w.key), name: String(w.name ?? ""), kind: ["demon", "watcher", "overseer"].includes(w.kind) ? w.kind : "watcher" })),
    met: Array.isArray(raw.met) ? [...new Set(raw.met.map(String))] : [],
    // the Watchers they've come face to face with while seen (on its floor, or in a fight): known, no contest
    faced: Array.isArray(raw.faced) ? [...new Set(raw.faced.map(String))] : [],
    // the architecture as it was when they jacked in (a player can't always read the GM's item)
    layout: raw.layout && typeof raw.layout === "object" ? normalizeArch(raw.layout) : null
  };
}

/** { [key]: n } with whole numbers above 0. */
function normalizeCounts(raw) {
  const out = {};
  for (const [k, v] of Object.entries(raw && typeof raw === "object" ? raw : {})) if (Math.floor(Number(v) || 0) > 0) out[String(k)] = Math.floor(Number(v));
  return out;
}

/** A Turn's Watcher actions: { [key]: { used: NET Actions spent, ran: Attackers run (each once a Round) } }. */
function normalizeWatchTurn(raw) {
  const out = {};
  for (const [k, v] of Object.entries(raw && typeof raw === "object" ? raw : {})) {
    if (!v || typeof v !== "object") continue;
    out[String(k)] = { used: Math.max(0, Math.floor(Number(v.used) || 0)), ran: Array.isArray(v.ran) ? [...new Set(v.ran.map(String))] : [] };
  }
  return out;
}

/** Fill in a stored dive (one from before Dive Rounds, range bands and fortresses too). */
export function normalizeDive(raw) {
  if (!raw || typeof raw !== "object" || !raw.arch) return null;
  const band = raw.band === null || raw.band === undefined || raw.band === "" ? null : Math.max(0, Math.min(5, Math.floor(Number(raw.band) || 0)));
  return {
    ...normalizeLevel(raw),
    rig: normalizeRig(raw.rig),
    // Dive Time: the Round they're in (each ten minutes outside), and whether it's run live with a fight
    round: Math.max(1, Math.floor(Number(raw.round) || 1)),
    live: !!raw.live,
    // The Wider NET: the range band (null: on site) and the Interface the distance costs
    band,
    pull: band === null ? 0 : Math.max(0, Math.floor(Number(raw.pull) || 0)),
    turn: {
      used: Number(raw.turn?.used) || 0, total: Number(raw.turn?.total) || 0, slowed: Number(raw.turn?.slowed) || 0, locked: !!raw.turn?.locked, slid: !!raw.turn?.slid,
      rezzed: Array.isArray(raw.turn?.rezzed) ? raw.turn.rezzed : [],
      // a chair's once-a-Round tricks, used
      soul: !!raw.turn?.soul, ronin: !!raw.turn?.ronin, admin: raw.turn?.admin === "free" || raw.turn?.admin === "used" ? raw.turn.admin : "",
      // the Watchers that have searched for them this Turn (keys): once a Turn each
      searched: Array.isArray(raw.turn?.searched) ? raw.turn.searched.map(String) : [],
      // what each Watcher has spent of its NET Actions this Turn, and the Attackers it has run ({ [key]: { used, ran } })
      watch: normalizeWatchTurn(raw.turn?.watch),
      // the Watchers a Vrizzbolt slowed: one NET Action less this Turn ({ [key]: n })
      watchSlow: normalizeCounts(raw.turn?.watchSlow)
    },
    // Watchers a Vrizzbolt has hit this Turn: slowed next Turn ({ [key]: n })
    watchSlowed: normalizeCounts(raw.watchSlowed),
    // a Superglue's hold: Turns still to come with no going deeper or safe Jack Out
    glued: Math.max(0, Math.floor(Number(raw.glued) || 0)),
    cloak: raw.cloak === null || raw.cloak === undefined ? null : Number(raw.cloak),
    virus: raw.virus ?? null,
    // each Virus that landed this dive: the Control Nodes held where it reaches are kept at Jack Out
    virusHolds: normalizeVirusHolds(raw.virusHolds),
    // a Digital Ghost's free Jack Out, once a Watcher has found them
    ghost: !!raw.ghost,
    // what's fired once this dive: a Safety Seat's Speedheal, a Biomon Support's dose at each wound
    once: raw.once && typeof raw.once === "object" ? { ...raw.once } : {},
    // the Data Fortresses whose overseer has seen them: known in every architecture of it for the
    // rest of this dive ({ top: its top's uuid, name: the fortress's, by: the overseer's })
    known: (Array.isArray(raw.known) ? raw.known : []).filter((k) => k && typeof k === "object" && k.top)
      .map((k) => ({ top: String(k.top), name: String(k.name ?? ""), by: String(k.by ?? "") })),
    // a Data Fortress: the architectures gone down through to get here, top first
    above: (Array.isArray(raw.above) ? raw.above : []).filter((l) => l && typeof l === "object" && l.arch).map(normalizeLevel),
    // and the ones below gone back up out of this dive, as they were left (a dive from before: none)
    visited: (Array.isArray(raw.visited) ? raw.visited : []).filter((l) => l && typeof l === "object" && l.arch).map(normalizeLevel),
    // Programs destroyed this dive, and the deck they were on (a Raven Microcyb Phoenix mends them)
    lost: (Array.isArray(raw.lost) ? raw.lost : []).filter((x) => x && typeof x === "object" && x.id).map((x) => ({ id: String(x.id), deck: String(x.deck ?? "") })),
    log: Array.isArray(raw.log) ? raw.log.slice(-40) : [],
    startedAt: Number(raw.startedAt) || 0,
    // the portal they came in through (null: the door): its architecture, floor and passkey, whose
    // it is ("runner": Inscribed by a character, "gm": the GM's own, "board": a key the GM sold),
    // and whether they've closed it behind them
    came: raw.came && typeof raw.came === "object" && raw.came.passkey ? {
      arch: String(raw.came.arch ?? raw.arch), floor: String(raw.came.floor ?? ""), passkey: String(raw.came.passkey).toUpperCase(),
      source: ["runner", "gm", "board"].includes(raw.came.source) ? raw.came.source : "runner", closed: !!raw.came.closed
    } : null
  };
}

/**
 * The Deep Dive (Chapter 10, Part 2): jacking a netrunner into a NET Architecture, moving floor to
 * floor, the NET Actions, Black ICE and Demons, Programs from their deck, stealth, and Burnout.
 * Everything a dive is rides on the netrunner (an actor flag); the architecture is a Cyberpunk RED
 * NET Architecture item, its full layout in a flag.
 *
 * Dive Time: a Round is ten minutes outside. A rig's safe time is counted in Rounds; each Round
 * spends ten minutes of the runner's downtime (Neon Hub's), and at none left they're pulled out
 * unsafely. Run live (alongside a fight) a Round costs no downtime, only the rig's safe time.
 */
export const DiveOps = {
  /* ---------------------------------------- */
  /*  Architectures                           */
  /* ---------------------------------------- */

  /** An architecture from its item: Neon At Home's layout, else the item's own floors. */
  arch(item) {
    if (!item) return null;
    const f = item.getFlag?.(MODULE_ID, ARCH_FLAG);
    const a = f ? normalizeArch(f) : fromCprFloors(item.system?.floors, { name: item.name });
    return { ...a, name: a.name || item.name, uuid: item.uuid, id: item.id };
  },

  /** The NET Architectures this user can see (the GM: all). */
  architectures() {
    return (game.items?.filter?.((i) => i.type === "netarch" && (game.user.isGM || i.visible)) ?? []).sort((a, b) => a.name.localeCompare(b.name));
  },

  /** GM: a new architecture by the book's steps, saved as a Cyberpunk RED NET Architecture item. */
  async create({ difficulty = "standard", name = "", demon = "" } = {}, layout = null) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    const arch = layout ? normalizeArch(layout) : generate({ difficulty, name, demon });
    const title = name || arch.name || L("NEONHOME.Dive.NewArch", { difficulty: L(`NEONHOME.Dive.Difficulty.${arch.difficulty}`) });
    const data = {
      name: title,
      type: "netarch",
      img: "icons/svg/net.svg",
      system: { floors: cprFloors(arch), description: { value: `<p>${esc(L("NEONHOME.Dive.ArchNote", { difficulty: L(`NEONHOME.Dive.Difficulty.${arch.difficulty}`), dv: DIFFICULTIES[arch.difficulty].dv }))}</p>` } },
      flags: { [MODULE_ID]: { [ARCH_FLAG]: { ...arch, name: title } } }
    };
    return Item.create(data);
  },

  /** GM: save an edited layout back to its item (and its Cyberpunk RED floors). */
  async save(item, layout, { check = true } = {}) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    const arch = normalizeArch(layout);
    // a Data Fortress: two to six architectures, 60 floors top to bottom, and no going round in
    // circles; checked from the top of every fortress this one is part of, whichever member changed
    // (not when a link is only taken away: that can't break one)
    if (check) {
      const edited = { ...arch, uuid: item.uuid };
      const all = [...this._allArchs().filter((a) => a.uuid !== item.uuid), edited];
      const f = fortressProblem(edited, all, (u) => this.arch(fromUuidSync(u)));
      if (f) throw new RuleBlock(this._fortressError(f));
    }
    await item.update({ "system.floors": cprFloors(arch), [`flags.${MODULE_ID}.${ARCH_FLAG}`]: replacing(item.getFlag(MODULE_ID, ARCH_FLAG), arch) });
    await this._relayout(item.uuid, arch);
  },

  /** Every NET Architecture in the world, read (the players' clients have them all too, seen or not). */
  _allArchs() {
    return (game.items?.filter?.((i) => i.type === "netarch") ?? []).map((i) => this.arch(i)).filter(Boolean);
  },

  /**
   * Anyone under in an architecture now runs its new layout: where they are, and the copies a dive
   * keeps of a fortress's architectures above them (their ICE on an unsafe Jack Out) and below.
   */
  async _relayout(uuid, arch) {
    for (const a of game.actors?.filter?.((x) => x.type === "character") ?? []) {
      const dive = this.dive(a);
      if (!dive) continue;
      const changes = {};
      if (dive.arch === uuid) changes[`flags.${MODULE_ID}.${DIVE_FLAG}.layout`] = replacing(a.getFlag(MODULE_ID, DIVE_FLAG).layout, arch);
      for (const key of ["above", "visited"]) {
        if (dive[key].some((l) => l.arch === uuid)) changes[`flags.${MODULE_ID}.${DIVE_FLAG}.${key}`] = dive[key].map((l) => (l.arch === uuid ? { ...l, layout: arch } : l));
      }
      if (Object.keys(changes).length) await a.update(changes);
    }
  },

  /**
   * Write an architecture's layout to its item, whoever asked (the GM's client does this for a
   * runner: a Data Cache emptied, a post on a Bulletin Board), and to the dives of everyone in it.
   */
  async _write(item, arch) {
    await setFlagWhole(item, ARCH_FLAG, arch);
    await this._relayout(item.uuid, arch);
  },

  /** GM: put what was taken from an architecture's Data Caches back (they fill again). */
  async resetCaches(item) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    const arch = this.arch(item);
    if (!arch) throw new RuleBlock(L("NEONHOME.Dive.NoArch"));
    await this._write(item, normalizeArch({ ...arch, opened: {} }));
  },

  /**
   * GM: an architecture's Watchers (its NPC Netrunners, one perhaps its sysadmin) and, on the top
   * of a Data Fortress, its overseer (null or no name: none). Rows with no name are dropped.
   * A row for a Watcher already there keeps whatever it doesn't give (how it's faring: its HP now,
   * out of the NET, defenders spent, Programs lost); a new HP maximum heals an unhurt one to it.
   * @param {object} opts - { watchers: [{ id, name, iface, cloak, pathfinder, at, duty, sysadmin, hp: { max }, programs, actor }], overseer }
   */
  async setWatchers(item, { watchers = undefined, overseer = undefined } = {}) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    const arch = this.arch(item);
    if (!arch || arch.kind === "board") throw new RuleBlock(L("NEONHOME.Dive.NoArch"));
    const keep = (row, was) => {
      if (!row || typeof row !== "object" || !was) return row;
      const out = { ...was };
      for (const [k, v] of Object.entries(row)) if (v !== undefined) out[k] = v;
      // HP: the new maximum, and the HP now kept (an unhurt one stays unhurt)
      const max = Number(row.hp?.max ?? was.hp.max) || was.hp.max;
      out.hp = { max, value: row.hp?.value ?? (was.hp.value >= was.hp.max ? max : Math.min(was.hp.value, max)) };
      return out;
    };
    const next = {
      ...arch,
      watchers: watchers === undefined ? arch.watchers : normalizeWatchers(watchers.map((w) => keep(w, arch.watchers.find((x) => x.id === w?.id))), arch.floors, arch.virus),
      overseer: overseer === undefined ? arch.overseer : normalizeOverseer(keep(overseer, arch.overseer && arch.overseer.id === overseer?.id ? arch.overseer : null))
    };
    await this.save(item, next, { check: false });
    return this.arch(item);
  },

  /* ---------------------------------------- */
  /*  Addresses                               */
  /* ---------------------------------------- */

  /** The addresses a runner knows: [{ arch (uuid), name, passkey, from, at }]. */
  addresses(actor) {
    return normalizeAddresses(actor?.getFlag?.(MODULE_ID, ADDRESSES_FLAG));
  },

  /** Does a runner need an address to dive this from afar: a private architecture, a Bulletin Board that isn't public. */
  needsAddress(arch) {
    return arch?.kind === "board" ? arch.board.access !== "public" : !!arch?.private;
  },

  /**
   * The only way into an architecture is a portal (null: its address will do, or being on site):
   * one under another's bottom floor in a Data Fortress has no address of its own (Chapter 10,
   * Data Fortresses: you come down from the one above, or through a portal), and the GM can make a
   * portal the only way in to any architecture. Either way a private address doesn't come into it.
   * @returns {null|{why: "fortress"|"portal", tops: {uuid, name}[]}}
   */
  door(arch) {
    if (!arch || arch.kind === "board") return null;
    const all = this._allArchs();
    if (!all.some((a) => a.uuid === arch.uuid)) all.push(arch);
    const d = archDoor(arch, all);
    return d ? { why: d.why, tops: d.tops.map((t) => ({ uuid: t.uuid, name: t.name })) } : null;
  },

  /** Why the door is shut, said to the runner. */
  _doorText(door, arch) {
    if (door.why === "fortress") return L("NEONHOME.Dive.Door.fortress", { arch: arch.name, top: door.tops.map((t) => t.name).join(" / ") || "?" });
    return L("NEONHOME.Dive.Door.portal", { arch: arch.name });
  },

  /**
   * Give a runner an address (and a passkey with it, if there is one): theirs to dive from afar.
   * The GM, or whoever owns the character.
   * @param {object} [opts] - { passkey, from: where they had it from, name }
   */
  async addAddress(actor, archUuid, { passkey = "", from = "", name = "" } = {}) {
    if (!actor || !archUuid) throw new RuleBlock(L("NEONHOME.Error.NotFound"));
    const list = this.addresses(actor);
    const had = list.find((a) => a.arch === archUuid);
    const title = name || had?.name || this.arch(fromUuidSync(archUuid))?.name || "";
    const entry = { arch: String(archUuid), name: title, passkey: String(passkey || had?.passkey || ""), from: String(from || had?.from || ""), at: had?.at || now() };
    await actor.setFlag(MODULE_ID, ADDRESSES_FLAG, normalizeAddresses([...list.filter((a) => a.arch !== archUuid), entry]));
    return entry;
  },

  /** Take an address back off a runner. */
  async removeAddress(actor, archUuid) {
    const list = this.addresses(actor);
    if (list.some((a) => a.arch === archUuid)) await actor.setFlag(MODULE_ID, ADDRESSES_FLAG, list.filter((a) => a.arch !== archUuid));
  },

  /**
   * Looking for a Bulletin Board on the open NET with no address: Pathfinder against how well
   * known it is (public 3, well known 6, obscure 9, hidden 12). Found: its address is theirs.
   */
  async find(actor, archUuid, { event = null } = {}) {
    if (this.dive(actor)) throw new RuleBlock(L("NEONHOME.Dive.Already", { name: actor.name }));
    const arch = this.arch(await fromUuid(archUuid));
    if (arch?.kind !== "board") throw new RuleBlock(L("NEONHOME.Dive.Address.cantFind"));
    if (!CPR.netrunning(actor).deck && !game.user.isGM) throw new RuleBlock(L("NEONHOME.Deck.NoDeck", { name: actor.name }));
    const me = await CPR.netCheck(actor, { ability: "pathfinder", event });
    if (!me) return null;
    const dv = FIND_DV[arch.board.access];
    const ok = me.total > dv;
    if (ok) await this.addAddress(actor, arch.uuid, { from: L("NEONHOME.Dive.Address.found") });
    await ChatMessage.create({
      content: `${me.html}${HomeOps._card("fa-solid fa-map-location-dot", this._check(this._ability("pathfinder"), me.total, `DV${dv}`, ok) + L(`NEONHOME.Dive.Address.find.${ok ? "ok" : "fail"}`, { name: esc(actor.name), arch: esc(arch.name) }))}`,
      speaker: ChatMessage.getSpeaker({ actor }), rolls: me.roll ? [me.roll] : []
    });
    return { ok, total: me.total };
  },

  /* ---------------------------------------- */
  /*  The dive                                */
  /* ---------------------------------------- */

  dive(actor) {
    return normalizeDive(actor?.getFlag?.(MODULE_ID, DIVE_FLAG));
  },

  async _save(actor, dive) {
    await setFlagWhole(actor, DIVE_FLAG, dive);
  },

  _log(dive, text) {
    dive.log = [...dive.log, { t: now(), text: String(text).replace(/<[^>]+>/g, "") }].slice(-40);
  },

  /** A card; `before` is the runner's own roll, as Cyberpunk RED's roll card, shown above it. */
  async _card(actor, html, icon = "fa-solid fa-network-wired", rolls = [], before = "") {
    return ChatMessage.create({ content: `${before ?? ""}${HomeOps._card(icon, html)}`, speaker: ChatMessage.getSpeaker({ actor }), rolls });
  },

  /**
   * The roll, said in the card itself: what was rolled, what it had to beat, how it went.
   * @param {string} what - the Interface ability or Program rolled
   * @param {number} total
   * @param {string|number|null} against - "DV8", or what the other side rolled; null when there's nothing to beat
   * @param {boolean|null} ok
   */
  _check(what, total, against = null, ok = null) {
    const text = against === null || against === undefined || against === ""
      ? L("NEONHOME.Dive.Check.plain", { what: esc(what), total })
      : L("NEONHOME.Dive.Check.versus", { what: esc(what), total, against: esc(against) });
    const tone = ok === null ? "" : ok ? " is-ok" : " is-fail";
    const verdict = ok === null ? "" : ` <b class="nah-check-verdict">${L(`NEONHOME.Dive.Check.${ok ? "ok" : "fail"}`)}</b>`;
    return `<span class="nah-check${tone}">${text}${verdict}</span>`;
  },

  /** An Interface ability's name, as Cyberpunk RED has it. */
  _ability(key) {
    const k = `CPR.global.role.netrunner.interfaceAbility.${key}`;
    const name = game.i18n.localize(k);
    return name === k ? key.charAt(0).toUpperCase() + key.slice(1) : name;
  },

  /* ---------------------------------------- */
  /*  Rigs, gear and distance                 */
  /* ---------------------------------------- */

  /**
   * The Deep Dive gear a runner has, by item name: a Long Distance Link (and its Professional
   * grade) and a Biolock or Biomon Support among their deck's Hardware, a Satellite Uplink in their
   * chrome (a Professional Link built in), a Microtech Hydra deck, a Rezzed Hyperfocus.
   */
  gear(actor) {
    const { deck } = CPR.netrunning(actor);
    const inDeck = (deck?.system?.installedItems?.list ?? []).map((id) => actor.items.get(id)).filter(Boolean);
    const named = (list, re) => list.some((i) => re.test(i.name ?? ""));
    const all = actor?.items?.filter?.(() => true) ?? [];
    const uplink = all.some((i) => /satellite uplink/i.test(i.name ?? "") && (i.type !== "cyberware" || CPR.isInstalled(i) || i.type === "itemUpgrade"));
    const linked = named(inDeck, /^long distance link/i);
    return {
      link: linked || uplink,
      pro: named(inDeck, /^long distance link.*professional/i) || uplink,
      uplink,
      hydra: /microtech hydra/i.test(deck?.name ?? ""),
      hyperfocus: inDeck.some((i) => i.type === "program" && /^hyperfocus/i.test(i.name) && i.system?.isRezzed),
      biolock: named(inDeck, /^biolock/i),
      biomon: named(inDeck, /^biomon support/i) || named(all, /^biomon support/i)
    };
  },

  /** A rig item's own numbers: Neon Hub's diveRig flag, else its name in the catalogue (the old "Netrunning Chair" too). */
  _rigItem(item) {
    const hub = item?.flags?.[NEON_HUB_ID]?.diveRig;
    const key = rigKey(hub?.special) ?? rigKey(item?.getFlag?.(MODULE_ID, "diveRig")) ?? rigKey(item?.name);
    if (!key || !["gear", "cyberware", "itemUpgrade", "vehicle"].includes(item.type ?? "gear")) return null;
    const over = hub && typeof hub === "object" ? { range: hub.range, minutes: hub.safeMinutes, slots: hub.slots, decks: hub.decks } : {};
    for (const k of Object.keys(over)) if (over[k] === undefined) delete over[k];
    return rigOf(key, { ...over, name: item.name });
  },

  /**
   * The rigs a runner can dive from: the ones they own, what their crew's Headquarters has (the
   * Deep Dive Suite: its plumbed bath, their own chairs in its bays, its cradle), and a tub of ice,
   * which anyone can fill. The GM can also sit them in any rig of the catalogue.
   * @returns {{id, key, name, range, minutes, rounds, slots, decks, setup, source, suite, lined, ice}[]}
   */
  rigs(actor, { gm = game.user.isGM } = {}) {
    const out = [];
    const owned = (actor?.items?.filter?.(() => true) ?? []).map((i) => ({ item: i, rig: this._rigItem(i) })).filter((x) => x.rig);
    for (const { item, rig } of owned) out.push({ ...rig, id: `item:${item.id}`, source: "item", ice: RIGS[rig.key].bath ? ICE_EB : 0 });
    const suite = HQ.deepDive(actor);
    if (suite) {
      const hq = suite.hq?.name ?? "";
      if (suite.bath) out.push({ ...rigOf("iceBath", { range: suite.bath.range, minutes: suite.bath.safeMinutes, slots: suite.bath.slots, decks: suite.bath.decks, setup: suite.bath.setupMinutes, name: L("NEONHOME.Dive.Suite.bath", { hq }) }), id: "hq:bath", source: "hq", suite: true, lined: true, ice: suite.bath.freeIce === false ? ICE_EB : 0 });
      if (suite.chairs) {
        const bonus = Math.max(0, Math.floor(Number(suite.chairs.rangeBonus) || 0));
        const mult = Number(suite.chairs.safeMultiplier) || 1;
        // bays for so many chairs (two, Chapter 13), less the ones crewmates are diving from now
        const bays = Math.max(0, Math.floor(Number(suite.chairs.bays ?? 2) || 0));
        const hqId = String(suite.hq?.id ?? "");
        const taken = (game.actors?.filter?.((a) => a.type === "character" && a.id !== actor?.id) ?? []).filter((a) => {
          const r = this.dive(a)?.rig;
          return r?.bay && (!r.hq || !hqId || r.hq === hqId);
        }).length;
        for (const { item, rig } of owned.filter((x) => !RIGS[x.rig.key].bath).slice(0, Math.max(0, bays - taken))) {
          out.push({ ...rigOf(rig.key, { ...rig, range: Math.min(5, rig.range + bonus), minutes: rig.minutes === null ? null : Math.floor(rig.minutes * mult), name: L("NEONHOME.Dive.Suite.chair", { rig: rig.name, hq }) }), id: `hq:${item.id}`, source: "hq", suite: true, lined: bonus > 0 && !suite.chairs.stacksWithLink, ice: 0, bay: true, hq: hqId });
        }
      }
      if (suite.cradle) out.push({ ...rigOf("cradle", { range: suite.cradle.range, minutes: suite.cradle.safeMinutes, slots: suite.cradle.slots, decks: suite.cradle.decks, name: L("NEONHOME.Dive.Suite.cradle", { hq }) }), id: "hq:cradle", source: "hq", suite: true, lined: true, ice: 0 });
    }
    if (!out.some((r) => r.key === "iceBath" && r.source === "item")) out.push({ ...rigOf("iceBath", { name: L("NEONHOME.Dive.TubOfIce") }), id: "tub", source: "tub", ice: ICE_EB });
    if (gm) for (const k of RIG_KEYS) out.push({ ...rigOf(k), id: `any:${k}`, source: "gm", ice: 0 });
    return out;
  },

  /** The rig asked for: one of rigs() by its id, or the first of a kind (a key, an old "chair", a name). */
  _pickRig(actor, wanted) {
    const list = this.rigs(actor);
    const byId = list.find((r) => r.id === wanted);
    if (byId) return byId;
    const key = rigKey(wanted);
    return key ? list.find((r) => r.key === key) ?? null : null;
  },

  /** The Interface a runner dives at: their Rank, less what the distance takes. */
  iface(actor, dive) {
    return Math.max(0, CPR.netrunning(actor).rank - (dive?.pull ?? 0));
  },

  /** NET Actions a Turn for this runner now. */
  actions(actor, dive) {
    const { deck } = CPR.netrunning(actor);
    return netActions(this.iface(actor, dive), { immersed: true, hummingbird: /hummingbird/i.test(deck?.name ?? ""), slowed: dive?.turn?.slowed ?? 0 });
  },

  /** Spend NET Actions this Turn (the GM can go past them). */
  _spend(dive, n = 1) {
    if (!game.user.isGM && dive.turn.used + n > dive.turn.total) throw new RuleBlock(L("NEONHOME.Dive.NoActions"));
    dive.turn.used += n;
  },

  /** What rides on every Interface Check of a dive: an Immersion Cradle's +1, the pull of the distance. */
  _rigMods(dive) {
    const out = [];
    const bonus = RIGS[dive?.rig?.kind]?.iface ?? 0;
    if (bonus) out.push({ value: bonus, source: dive.rig.name });
    if (dive?.pull) out.push({ value: -dive.pull, source: L("NEONHOME.Dive.Pull") });
    return out;
  },

  /**
   * An Interface Check (or a Program's roll) on a dive: Cyberpunk RED's roll, with the rig and the
   * distance on it. A Microtech Hydra: a natural 1 doesn't implode (the second die is given back).
   */
  async _roll(actor, dive, opts = {}) {
    const res = await CPR.netCheck(actor, { ...opts, mods: [...this._rigMods(dive), ...(opts.mods ?? [])] });
    if (res?.critFail && res.critRoll && opts.executionType !== "damage" && this.gear(actor).hydra) {
      // (always positive: RED 0.93 gives a fumble's die as a negative number, and netCheck turns it round)
      res.total += res.critRoll;
      res.html = `${res.html ?? ""}<p class="nah-check">${L("NEONHOME.Dive.Hydra", { n: res.critRoll, total: res.total })}</p>`;
    }
    return res;
  },

  /**
   * Dive Time for this runner now: whether the dive spends their downtime (Neon Hub's, and not run
   * live), the Rounds of it left, and the Rounds of the rig's safe time left (null: no limit).
   */
  clock(actor, dive) {
    const st = Downtime.state(actor);
    const timed = !dive?.live && st.active && st.source === "hub";
    // the safe Rounds spent: this dive's, and any the chair still carried when they jacked in
    const spent = (dive?.round ?? 1) + (dive?.rig?.used ?? 0);
    const safe = !dive?.rig?.kind ? 0 : dive.rig.rounds === null ? null : Math.max(0, dive.rig.rounds - spent);
    return {
      timed,
      // Rounds after this one the downtime still pays for
      downtime: timed ? Math.floor(Math.max(0, st.left) / DIVE_ROUND_MINUTES) : null,
      safe,
      burning: !dive?.rig?.kind || (dive.rig.rounds !== null && spent > dive.rig.rounds),
      lastSafe: safe === 0 && !!dive?.rig?.kind && spent === dive.rig.rounds,
      lastDowntime: timed && st.left < DIVE_ROUND_MINUTES
    };
  },

  _floorState(dive, key) {
    return (dive.floors[key] ??= {});
  },

  /** The Black ICE on a floor, as met (REZ, Derezzed, active, slid past). */
  _ice(dive, floor) {
    const st = this._floorState(dive, floor.key);
    if (!st.ice) st.ice = floor.ice.map((id) => ({ id, rez: BLACK_ICE[id].rez, derezzed: false, active: false }));
    return st.ice;
  },

  /** Is a floor in the way of going deeper? An unbroken Password, or Black ICE still up and not slipped past. */
  blocks(dive, floor) {
    if (!floor) return false;
    const st = dive.floors[floor.key] ?? {};
    if (floor.kind === "password") return !st.breached;
    if (floor.kind === "ice") return !st.passed && (st.ice ?? floor.ice.map(() => ({}))).some((i) => !i.derezzed);
    return false;
  },

  /**
   * Jack in to an architecture (Requirements for a Deep Dive: a deck, a rig, a way in, time). Quiet:
   * one more NET Action, Interface + 1d10 against every Watcher's (its Demon).
   * @param {object} opts - { rig: one of rigs() by id (or a kind: iceBath, chromeSurfer, the old
   *   "chair"...), band: null on site, 0-5 remote, live: run alongside a fight (no downtime spent),
   *   passkey: step in through a portal, quiet, event }
   */
  async jackIn(actor, archUuid, { rig = null, band = null, live = false, passkey = "", quiet = false, event = null } = {}) {
    if (this.dive(actor)) throw new RuleBlock(L("NEONHOME.Dive.Already", { name: actor.name }));
    const item = await fromUuid(archUuid);
    const arch = this.arch(item);
    const isBoard = arch?.kind === "board";
    if (!arch || (!arch.floors.length && !isBoard)) throw new RuleBlock(L("NEONHOME.Dive.NoArch"));
    const { deck, rank } = CPR.netrunning(actor);
    const gm = game.user.isGM;
    // a Bulletin Board is out on the NET: at its own range band, unless another is given
    if (isBoard && (band === null || band === undefined || band === "")) band = arch.board.band;
    const known = this.addresses(actor).find((a) => a.arch === arch.uuid) ?? null;
    const typed = String(passkey ?? "").trim().toUpperCase();
    if (!deck && !gm) throw new RuleBlock(L("NEONHOME.Deck.NoDeck", { name: actor.name }));
    // no rig, no dive (the GM can throw them in anyway: Burnout from the first Turn)
    const chosen = this._pickRig(actor, rig ?? "chromeSurfer") ?? (rig === null ? this.rigs(actor).find((r) => r.source !== "gm") : null);
    if (!chosen && !gm) throw new RuleBlock(L("NEONHOME.Dive.NoRig", { name: actor.name }));
    // The Wider NET: on site, or out through the CitiNet to a range band
    const gear = this.gear(actor);
    const far = reach({ rank, range: chosen?.range ?? 0, band, link: gear.link && !chosen?.lined, pro: gear.pro });
    // A rig's Range is how far it reaches cleanly, not a limit (Core Rules Ch10, The Wider NET): an Ice Bath dives
    // past band 0 like any rig, at -1 Interface a band (`far.pull`).
    // a Kirama Training Deck has to be within 2m of the access point
    if (far.remote && ACCESS_ONLY.test(deck?.name ?? "") && !gm) throw new RuleBlock(L("NEONHOME.Dive.AccessOnly", { deck: deck.name }));
    // a portal: the passkey of one cut into this architecture
    // (typed, or the one that came with its address)
    const cut = isBoard ? [] : this.portals(arch.uuid).filter((x) => floorOf(arch, x.floor));
    const portal = (typed ? cut.find((x) => x.passkey === typed) : null) ?? (!typed && known?.passkey ? cut.find((x) => x.passkey === known.passkey) : null) ?? null;
    // a portal that's been closed: its passkey opens nothing, and they're told so
    const shut = (k) => !!k && !isBoard && (arch.closed ?? []).some((c) => c.passkey === k);
    if (typed && !isBoard && !portal) throw new RuleBlock(shut(typed) ? L("NEONHOME.Dive.Portal.shut", { arch: arch.name }) : L("NEONHOME.Dive.NoPortal"));
    const stale = !typed && !portal && shut(known?.passkey);
    // a Bulletin Board's door: its own passkey, when it has one
    if (isBoard && arch.board.passkey && !gm && (typed || known?.passkey) !== arch.board.passkey) throw new RuleBlock(L("NEONHOME.Dive.Board.NeedKey", { board: arch.name }));
    // under the top of a Data Fortress, or a place only a portal reaches: a portal's passkey or
    // nothing, on site or from afar, address or none (the GM can send them in anyway)
    const door = this.door(arch);
    if (door && !portal && !gm) throw new RuleBlock(stale ? L("NEONHOME.Dive.Portal.shut", { arch: arch.name }) : this._doorText(door, arch));
    // from afar, a private place takes its address (a portal's passkey is one)
    if (!gm && !door && far.remote && this.needsAddress(arch) && !known && !portal) throw new RuleBlock(L("NEONHOME.Dive.Address.need", { arch: arch.name }));
    // the ice, and the time: the rig's setup and the first Round, from their downtime
    const ice = chosen?.ice && (!gm || CPR.wealth(actor) >= chosen.ice) ? chosen.ice : 0;
    if (ice && CPR.wealth(actor) < ice) throw new RuleBlock(L("NEONHOME.Dive.NoIce", { name: actor.name, eb: `${ice}eb` }));
    const st = Downtime.state(actor);
    const timed = !live && st.active && st.source === "hub";
    const minutes = (chosen?.setup ?? 0) + DIVE_ROUND_MINUTES;
    const label = L("NEONHOME.Dive.TimeLabel", { arch: arch.name });
    if (timed) Downtime.require(actor, minutes);
    // too deep: the current takes them before they're in
    if (far.drowned) {
      const rolls = [];
      const text = await this.brain(actor, TOO_DEEP, rolls, { band: far.band, uplink: gear.uplink });
      await this._card(actor, L(`NEONHOME.Dive.TooDeep.${rank < REMOTE_INTERFACE ? "rank" : "pull"}`, { name: esc(actor.name), arch: esc(arch.name), band: far.band, n: far.pull }) + ` ${text}`, "fa-solid fa-water", rolls);
      return null;
    }
    const dive = normalizeDive({ arch: arch.uuid, name: arch.name, startedAt: now(), layout: arch });
    dive.rig = normalizeRig(chosen ? { kind: chosen.key, name: chosen.name, range: chosen.range, rounds: chosen.rounds, setup: chosen.setup, suite: chosen.suite, lined: chosen.lined, id: chosen.id, bay: !!chosen.bay, hq: chosen.hq ?? "", used: this._resting(actor, chosen) } : null);
    dive.live = !!live;
    dive.band = far.band;
    dive.pull = far.pull;
    dive.turn.total = this.actions(actor, dive);
    dive.demon = arch.demon ? { rez: DEMONS[arch.demon.type].rez, derezzed: false } : null;
    // Control Nodes still theirs from a dive before (kept by a Virus in a root node): taken from the start
    const holding = isBoard ? [] : HeldOps.restore(actor, dive, arch);
    this._spend(dive, quiet ? 2 : 1);
    let verdict = L("NEONHOME.Dive.In", { name: esc(actor.name), arch: esc(arch.name) });
    let html = "";
    let check = "";
    let rolls = [];
    if (quiet) {
      const q = await this._quiet(actor, dive, arch, event);
      if (!q) return null;
      ({ html, check, verdict, rolls } = q);
    }
    if (portal) {
      // straight onto its floor, past everything above it; what's on the floor itself is still there
      dive.at = portal.floor;
      dive.seen = [...new Set([...dive.seen, ...pathTo(arch, portal.floor).map((f) => f.key)])];
      dive.came = { arch: arch.uuid, floor: portal.floor, passkey: portal.passkey, source: portal.gm ? "gm" : portal.owner ? "runner" : "board", closed: false };
      verdict += ` ${L("NEONHOME.Dive.ThroughPortal", { floor: floorOf(arch, portal.floor).depth })}`;
    } else if (stale) verdict += ` ${L("NEONHOME.Dive.Portal.staleNote")}`;
    if (holding.length) verdict += ` ${L("NEONHOME.Dive.Held.restored", { floors: holding.join(", ") })}`;
    // a Paladin: one Armor Program Rezzed for no NET Action
    const special = RIGS[dive.rig.kind] ?? {};
    if (special.paladin) {
      const armor = this.programs(actor).find((x) => /^armor$/i.test(x.name) && !x.system?.isRezzed);
      if (armor) {
        await armor.update({ "system.isRezzed": true });
        verdict += ` ${L("NEONHOME.Dive.Special.paladinIn", { rig: esc(dive.rig.name) })}`;
      }
    }
    // a Wayfinder: any open portal in the place, known at once
    if (special.wayfinder) {
      const open = this.portals(arch.uuid).filter((x) => floorOf(arch, x.floor));
      if (open.length) verdict += ` ${L("NEONHOME.Dive.Special.wayfinderIn", { rig: esc(dive.rig.name), floors: open.map((x) => floorOf(arch, x.floor).depth).join(", ") })}`;
    }
    // the deck's own tricks right after Jacking In: one Armor (a Microtech Warrior), two Speedy Gonzalvez (a Kestrel 2)
    const deckName = deck?.name ?? "";
    const free = WARRIOR.test(deckName) ? { re: /^armor$/i, n: 1 } : KESTREL.test(deckName) ? { re: /^speedy gonzalvez$/i, n: 2 } : null;
    if (free) {
      const mine = this.programs(actor).filter((x) => free.re.test(x.name));
      const up = mine.filter((x) => !x.system?.isRezzed).slice(0, Math.max(0, free.n - mine.filter((x) => x.system?.isRezzed).length));
      for (const p of up) await p.update({ "system.isRezzed": true });
      if (up.length) verdict += ` ${L("NEONHOME.Dive.DeckIn", { deck: esc(deckName), programs: up.map((x) => esc(x.name)).join(", ") })}`;
    }
    // a chair that hadn't finished cycling since the last dive: its safe time goes on from there
    if (dive.rig.used) verdict += ` ${L("NEONHOME.Dive.Cycling", { rig: esc(dive.rig.name), n: dive.rig.used, left: this.clock(actor, dive).safe })}`;
    const where = far.remote ? L("NEONHOME.Dive.FromBand", { rig: esc(dive.rig.name || L("NEONHOME.Dive.NoRigShort")), band: L(`NEONHOME.Dive.Band.${far.band}`), pull: far.pull ? L("NEONHOME.Dive.PullNote", { n: far.pull }) : "" }) : L("NEONHOME.Dive.FromSite", { rig: esc(dive.rig.name || L("NEONHOME.Dive.NoRigShort")) });
    verdict += ` <small>${where}${dive.live ? ` ${L("NEONHOME.Dive.LiveNote")}` : timed ? ` ${L("NEONHOME.Dive.TimeNote", { time: formatMinutes(minutes) })}` : ""}</small>`;
    if (ice) await CPR.changeWealth(actor, -ice, L("NEONHOME.Dive.IceLedger"));
    if (timed) await Downtime.spend(actor, minutes, { label, data: { action: "dive", arch: arch.uuid } });
    this._log(dive, verdict);
    await this._save(actor, dive);
    await ChatMessage.create({ content: `${html}${HomeOps._card("fa-solid fa-plug", check + verdict)}`, speaker: ChatMessage.getSpeaker({ actor }), rolls });
    // in through a portal onto a floor a Watcher sits on: passing it, if they're hidden
    if (portal) await this._passHere(actor, { event });
    // no rig, or a chair with its safe time already spent: Burnout from the start of the first Turn
    if (this.clock(actor, dive).burning && !RIGS[dive.rig.kind]?.noBurnout) await this._burnout(actor);
    return this.dive(actor);
  },

  /** Burnout (Dive Time): 1d6 brain damage at the start of the runner's Turn. */
  async _burnout(actor) {
    const rolls = [];
    const text = await this.brain(actor, "1d6", rolls);
    await this._card(actor, L("NEONHOME.Dive.Burnout", { name: esc(actor.name) }) + ` ${text}`, "fa-solid fa-temperature-high", rolls);
  },

  /** The safe Rounds a rig still carries from the last dive, if it hasn't finished cycling (an Ice Bath is refilled: none). */
  _resting(actor, rig) {
    if (!rig?.key || RIGS[rig.key]?.bath || rig.rounds === null) return 0;
    const rest = actor?.getFlag?.(MODULE_ID, RIG_REST_FLAG) ?? {};
    const r = rest[restKey(rig.id)] ?? rest[`kind:${rig.key}`];
    return r && (Number(r.until) || 0) > now() ? Math.max(0, Math.floor(Number(r.used) || 0)) : 0;
  },

  /** Out of a dive: the chair cycles for as long as it was under (an hour at most) before its safe time starts again. */
  async _rest(actor, dive) {
    if (!dive.rig.kind || RIGS[dive.rig.kind]?.bath || dive.rig.rounds === null) return;
    const used = dive.rig.used + dive.round;
    const minutes = Math.min(CYCLE_MAX_MINUTES, used * DIVE_ROUND_MINUTES);
    const rest = actor.getFlag(MODULE_ID, RIG_REST_FLAG);
    await actor.setFlag(MODULE_ID, RIG_REST_FLAG, { ...(rest && typeof rest === "object" ? rest : {}), [restKey(dive.rig.id) || `kind:${dive.rig.kind}`]: { used, until: now() + minutes * 60 } });
  },

  /**
   * A Quiet Jack In (at the door, and at every architecture of a fortress; Chapter 10, Stealth
   * Netrunning): one roll of the runner's, against every Watcher there, each with its Interface +
   * 1d10: the Demon, the Watchers on duty, and the fortress's overseer. Losing to any one of them
   * is enough to be seen; each contest is a line on the card. Every new Quiet Jack In starts over:
   * who had seen them here before, and who they'd slipped past, is forgotten.
   */
  async _quiet(actor, dive, arch, event) {
    dive.stealth = "unseen";
    dive.seenBy = [];
    dive.met = [];
    dive.faced = [];
    const watchers = this._watchers(dive, arch);
    if (!watchers.length) return { html: "", check: "", verdict: L("NEONHOME.Dive.Quiet.unseen", { name: esc(actor.name), arch: esc(arch.name), me: "—", them: "—" }), rolls: [] };
    const me = await this._roll(actor, dive, { ability: "cloak", event });
    if (!me) return null;
    const rolls = [];
    const lines = [];
    const saw = [];
    for (const w of watchers) {
      const them = await roll(`1d10 + ${w.iface}`);
      rolls.push(them);
      const ok = slipsPast(me.total, them.total);
      if (!ok) saw.push(w);
      lines.push(this._check(this._ability("cloak"), me.total, L("NEONHOME.Dive.Check.their", { who: esc(this._watcherName(w)), total: shown(them) }), ok));
    }
    let verdict;
    if (!saw.length) {
      verdict = watchers.length === 1
        ? L("NEONHOME.Dive.Quiet.unseen", { name: esc(actor.name), arch: esc(arch.name), me: me.total, them: rolls[0].total })
        : L("NEONHOME.Dive.Quiet.unseenAll", { name: esc(actor.name), arch: esc(arch.name), n: watchers.length });
    } else {
      verdict = L("NEONHOME.Dive.Quiet.seenBy", { name: esc(actor.name), arch: esc(arch.name), who: saw.map((w) => esc(this._watcherName(w))).join(", ") });
      for (const w of saw) verdict += this._spotted(dive, w, actor);
    }
    return { html: me.html, check: lines.join(""), verdict, rolls };
  },

  /** A Watcher's name as a card says it: the Demon's kind, a Watcher (and whether it's the sysadmin), the overseer. */
  _watcherName(w) {
    if (w.kind === "demon") return w.name;
    return L(`NEONHOME.Dive.Watch.named.${w.kind === "overseer" ? "overseer" : w.sysadmin ? "sysadmin" : "watcher"}`, { name: w.name });
  },

  /**
   * The Watchers in the architecture a dive is in (see watchersOf): its Demon while it's up, those
   * on duty, the overseer; each with its body (see _body). One out of the NET only when asked for.
   */
  _watchers(dive, arch, { offDuty = false, out = false } = {}) {
    return watchersOf(arch, this._fortressArchs(dive, arch), { demon: dive.demon, offDuty, out: true }).map((w) => this._body(w)).filter((w) => out || !w.out);
  },

  /** The actor a Watcher is played from, or null (gone from the world: none). */
  _linked(w) {
    if (!w?.actor) return null;
    try {
      const a = fromUuidSync(w.actor);
      return a?.documentName === "Actor" ? a : null;
    } catch {
      return null;
    }
  },

  /**
   * A Watcher as it fights (the Demon as it is): its Interface, HP and Programs (an actor-linked
   * one's from its actor: its Netrunner Rank, its HP, the Programs on its deck that Neon At Home
   * knows, each falling back to the Architect's when the actor has none), less the Programs it has
   * lost; what they add up to (kit: see watcherKit); its Cloak and Pathfinder with its boosters in;
   * and out of the NET if its actor has no HP left. Done once: a body passed in comes back as it is.
   */
  _body(w) {
    if (!w || w.kind === "demon" || w.bodied) return w;
    const actor = this._linked(w);
    let iface = w.iface;
    let hp = { ...(w.hp ?? { value: 0, max: 0 }) };
    let programs = w.programs ?? [];
    if (actor) {
      const rank = CPR.netrunning(actor).rank;
      if (rank > 0) iface = rank;
      const h = CPR.hp(actor);
      if (h.max > 0) hp = h;
      const list = CPR.netrunning(actor).deck ? this.programs(actor) : (actor.items?.filter?.((i) => i.type === "program") ?? []);
      const keys = [...new Set(list.map((i) => programKey(i.name)).filter(Boolean))];
      if (keys.length) programs = keys;
    }
    programs = programs.filter((k) => !(w.lost ?? []).includes(k));
    const kit = watcherKit(programs, w.spent ?? []);
    return {
      ...w, bodied: true, iface, hp, programs, kit, linked: actor?.uuid ?? "", linkedName: actor?.name ?? "",
      cloak: (w.cloak ?? 0) + kit.cloak, pathfinder: (w.pathfinder ?? 0) + kit.pathfinder,
      out: !!w.out || (!!actor && hp.max > 0 && hp.value <= 0)
    };
  },

  /** Does the runner know of this Watcher here: met on its floor, seen by it, or face to face with it? */
  _knows(dive, w) {
    return dive.met.includes(w.key) || dive.seenBy.some((x) => x.key === w.key) || dive.faced.includes(w.key);
  },

  /** A Watcher's NET Actions this runner's Turn: { used, total, ran } (the Demon keeps none: as before). */
  watcherBudget(dive, w) {
    const t = dive.turn.watch[flagKey(w.key)] ?? { used: 0, ran: [] };
    return { used: t.used, total: watcherActions(w.iface, dive.turn.watchSlow[flagKey(w.key)] ?? 0), ran: t.ran };
  },

  /**
   * A Watcher has seen the runner (Chapter 10, Data Fortresses, Sysadmins). The Demon or one of
   * the architecture's own: they're known in this architecture. The overseer: in the whole
   * fortress, for the rest of this dive. Returns what to say of it on the card.
   */
  _spotted(dive, w, actor = null) {
    if (!dive.seenBy.some((x) => x.key === w.key)) dive.seenBy.push({ key: w.key, name: w.name, kind: w.kind });
    this._seen(dive);
    if (w.kind !== "overseer" || dive.known.some((k) => k.top === w.top)) return "";
    dive.known.push({ top: w.top, name: w.topName ?? "", by: w.name });
    return ` ${L("NEONHOME.Dive.Watch.fortressKnows", { name: esc(actor?.name ?? ""), who: esc(w.name), fortress: esc(w.topName ?? "") })}`;
  },

  /**
   * Is the runner known in this architecture because a Data Fortress's overseer has seen them (in
   * any architecture of it, this dive)? The entry for that fortress, or null.
   */
  _knownIn(dive, arch) {
    if (!dive?.known?.length || !arch || arch.kind === "board") return null;
    const tops = fortressRoots(arch.uuid, this._fortressArchs(dive, arch)).map((t) => t.uuid);
    return dive.known.find((k) => tops.includes(k.top)) ?? null;
  },

  /** Arriving in an architecture where the overseer already knows them: seen, by the overseer. */
  _arriveKnown(dive, known) {
    dive.stealth = "seen";
    const key = `o:${known.top}`;
    if (!dive.seenBy.some((x) => x.key === key)) dive.seenBy.push({ key, name: known.by, kind: "overseer" });
  },

  /**
   * Passing a Watcher (Chapter 10, Stealth Netrunning): an unseen runner who comes onto a floor a
   * Watcher sits on (the Demon's included) rolls Interface + Cloak + 1d10 against its Interface +
   * Pathfinder + 1d10. No NET Action for either side. Win and they're still hidden; lose and that
   * Watcher has seen them. Each Watcher is met once a Quiet Jack In, and once seen, there's no
   * more slipping past anyone here.
   */
  async _passHere(actor, { event = null } = {}) {
    const dive = this.dive(actor);
    if (!dive?.at) return;
    // seen: no contest, but they come face to face with whoever sits here, and know of them
    if (dive.stealth !== "unseen") {
      const here = this._watchers(dive, await this._arch(dive)).filter((x) => x.kind !== "demon" && x.at === dive.at && !this._knows(dive, x));
      if (!here.length) return;
      dive.faced = [...dive.faced, ...here.map((x) => x.key)];
      await this._save(actor, dive);
      return;
    }
    const arch = await this._arch(dive);
    for (const w of this._watchers(dive, arch).filter((x) => x.at === dive.at && !dive.met.includes(x.key))) {
      if (dive.stealth !== "unseen") break;
      const me = await this._roll(actor, dive, { ability: "cloak", event });
      if (!me) return;
      const them = await roll(`1d10 + ${w.iface + w.pathfinder}`);
      dive.met.push(w.key);
      const ok = slipsPast(me.total, them.total);
      const floor = floorOf(arch, dive.at);
      let verdict = L(`NEONHOME.Dive.Watch.pass.${ok ? "ok" : "fail"}`, { name: esc(actor.name), who: esc(this._watcherName(w)), floor: floor?.depth ?? "?" });
      if (!ok) {
        verdict += this._spotted(dive, w, actor);
        if (dive.ghost) verdict += ` ${L("NEONHOME.Dive.Special.ghost", { rig: esc(dive.rig.name) })}`;
      }
      this._log(dive, verdict);
      await this._save(actor, dive);
      await ChatMessage.create({
        content: `${me.html}${HomeOps._card("fa-solid fa-user-ninja", this._check(this._ability("cloak"), me.total, L("NEONHOME.Dive.Check.their", { who: esc(this._watcherName(w)), total: shown(them) }), ok) + verdict)}`,
        speaker: ChatMessage.getSpeaker({ actor }), rolls: [them]
      });
    }
  },

  /** A Watcher has found the runner. In a Digital Ghost they know it, and may Jack Out safely for no NET Action. */
  _seen(dive) {
    if (dive.stealth === "unseen" && RIGS[dive.rig.kind]?.ghost) dive.ghost = true;
    dive.stealth = "seen";
  },

  /** Load the architecture a dive is in. */
  async _arch(dive) {
    const item = await fromUuid(dive.arch).catch(() => null);
    const arch = this.arch(item) ?? (dive.layout ? { ...dive.layout, name: dive.layout.name || dive.name, uuid: dive.arch } : null);
    if (!arch) throw new RuleBlock(L("NEONHOME.Dive.NoArch"));
    return arch;
  },

  /**
   * Move to a floor: one down (past nothing in the way) or back up, free. Entering a floor shows it;
   * Black ICE there is met (a Speed Check, or Interface + Cloak vs its PER if you're unseen).
   */
  async move(actor, key, { event = null } = {}) {
    const dive = this.dive(actor);
    if (!dive) throw new RuleBlock(L("NEONHOME.Dive.NotIn", { name: actor.name }));
    const arch = await this._arch(dive);
    const here = floorOf(arch, dive.at);
    // back up from the first floor: at the access point again
    if (!key) {
      if (here && !here.from) {
        dive.at = null;
        await this._save(actor, dive);
      }
      return this.dive(actor);
    }
    const to = floorOf(arch, key);
    if (!to) throw new RuleBlock(L("NEONHOME.Error.NotFound"));
    const down = below(arch, dive.at).some((f) => f.key === key);
    const up = here && here.from === key;
    if (!down && !up) throw new RuleBlock(L("NEONHOME.Dive.NotAdjacent"));
    if (down && !game.user.isGM) {
      if (this.blocks(dive, here)) throw new RuleBlock(L("NEONHOME.Dive.Blocked", { what: L(`NEONHOME.Dive.Kind.${here.kind}`) }));
      if (dive.turn.locked) throw new RuleBlock(L("NEONHOME.Dive.Locked"));
    }
    dive.at = key;
    if (!dive.seen.includes(key)) dive.seen.push(key);
    this._log(dive, L("NEONHOME.Dive.Log.move", { floor: to.depth, branch: to.branch.toUpperCase() }));
    await this._save(actor, dive);
    // a Watcher on this floor (the Demon's too): slipping past it, if they're hidden
    await this._passHere(actor, { event });
    if (to.kind === "ice" && down) await this.meetIce(actor, to, { event });
    return this.dive(actor);
  },

  /** Meeting Black ICE on its floor, each in turn. */
  async meetIce(actor, floor, { event = null } = {}) {
    const dive = this.dive(actor);
    const ice = this._ice(dive, floor);
    const st = this._floorState(dive, floor.key);
    for (let i = 0; i < ice.length; i++) {
      const it = ice[i];
      if (it.derezzed || it.met) continue;
      const def = BLACK_ICE[it.id];
      const unseen = dive.stealth === "unseen";
      const me = await this._roll(actor, dive, { ability: unseen ? "cloak" : "speed", event });
      if (!me) return;
      const them = await roll(`1d10 + ${unseen ? def.per : def.spd}`);
      it.met = true;
      const won = me.total > them.total;
      if (unseen && won) {
        st.passed = true;
        this._log(dive, L("NEONHOME.Dive.Log.unnoticed", { ice: def.name }));
      } else {
        it.active = true;
        this._log(dive, L(`NEONHOME.Dive.Log.${won ? "meetWon" : "meetLost"}`, { ice: def.name }));
      }
      await this._save(actor, dive);
      await ChatMessage.create({
        content: `${me.html}${HomeOps._card("fa-solid fa-skull", this._check(unseen ? this._ability("cloak") : L("NEONHOME.Dive.Check.speed"), me.total, L("NEONHOME.Dive.Check.their", { who: def.name, total: shown(them) }), won) + L(`NEONHOME.Dive.Meet.${unseen ? (won ? "unseen" : "spotted") : won ? "won" : "lost"}`, { name: esc(actor.name), ice: def.name, me: me.total, them: them.total }))}`,
        speaker: ChatMessage.getSpeaker({ actor }), rolls: [them]
      });
      if (!won) await this.applyIce(actor, floor.key, i);
    }
  },

  /* ---------------------------------------- */
  /*  NET Actions                             */
  /* ---------------------------------------- */

  /**
   * A NET Action against the floor the runner's on (or the ICE or Demon there).
   * @param {"breach"|"eyedee"|"control"|"pathfinder"|"slide"|"zap"|"cloak"|"virus"|"operate"} action
   * @param {object} opts - { event, target: ICE index or "demon", dv (Virus: the GM's DV), text (Virus), dir (Slide: up|down) }
   */
  async act(actor, action, { event = null, target = null, dv = null, text = "", dir = "up" } = {}) {
    const dive = this.dive(actor);
    if (!dive) throw new RuleBlock(L("NEONHOME.Dive.NotIn", { name: actor.name }));
    const arch = await this._arch(dive);
    const here = floorOf(arch, dive.at);
    const st = here ? this._floorState(dive, here.key) : {};
    const need = (cond, why) => {
      if (!cond) throw new RuleBlock(L(`NEONHOME.Dive.Need.${why}`));
    };
    const ability = { breach: "backdoor", eyedee: "eyedee", control: "control", pathfinder: "pathfinder", slide: "slide", zap: "zap", cloak: "cloak", virus: "virus" }[action];
    switch (action) {
      case "breach": need(here?.kind === "password" && !st.breached, "password"); break;
      case "eyedee":
        if (here?.kind === "cache") need(!st.eyed && !arch.opened?.[here.key], "cache");
        else need(here?.kind === "file" && !st.eyed, "file");
        break;
      case "control": need(here?.kind === "node" && !st.controlled, "node"); break;
      case "operate": need(here?.kind === "node" && st.controlled, "controlled"); break;
      case "slide": need(here?.kind === "ice" && (st.ice ?? []).some((i) => i.active && !i.derezzed) && !dive.turn.slid, "slide"); break;
      case "virus":
        // the bottom floor, as ever; or the architecture's root node (its bottom-most Control Node), held
        need(!!here && (here.key === arch.virus || here.key === rootNode(arch)?.key), "bottom");
        need(here.key === arch.virus || !!st.controlled, "rootHeld");
        break;
      case "zap": need(target === "demon" ? dive.demon && !dive.demon.derezzed : (st.ice ?? [])[target] && !st.ice[target].derezzed, "target"); break;
      case "pathfinder": case "cloak": break;
      default: throw new Error(`Unknown NET Action: ${action}`);
    }
    if (action === "operate") {
      this._spend(dive, 1);
      this._log(dive, L("NEONHOME.Dive.Log.operate", { text: text || L("NEONHOME.Dive.Kind.node") }));
      await this._save(actor, dive);
      await this._card(actor, L("NEONHOME.Dive.Operate", { name: esc(actor.name), text: esc(text || "") }), "fa-solid fa-gamepad");
      return { ok: true };
    }
    // a Microtech Scout: one Pathfinder right after Jacking In (the first Turn) costs no NET Action
    const scout = action === "pathfinder" && dive.round === 1 && !dive.once.scout && SCOUT.test(CPR.netrunning(actor).deck?.name ?? "");
    if (scout) dive.once.scout = true;
    else this._spend(dive, 1);
    // Skunks still up on this floor make Sliding harder
    const mods = action === "slide" ? (st.ice ?? []).filter((i) => i.id === "skunk" && !i.derezzed).map(() => ({ value: -2, source: "Skunk" })) : [];
    const me = await this._roll(actor, dive, { ability, event, mods });
    if (!me) {
      if (!scout) dive.turn.used -= 1;
      return null;
    }
    let ok = false;
    let verdict = "";
    // a Data Cache's DV: its own, or the architecture's difficulty
    const cache = action === "eyedee" && here?.kind === "cache";
    // a Control Node another runner holds through a Virus: its total is to beat, if it's higher than the node's DV
    const held = action === "control" ? HeldOps.heldByOther(actor, arch.uuid, here.key) : null;
    const nodeDv = held ? takeOverDv(here.dv, held) : here?.dv;
    let against = cache ? `DV${cacheDv(arch, here)}` : nodeDv !== null && nodeDv !== undefined ? `DV${nodeDv}` : null;
    const rolls = [];
    switch (action) {
      case "breach":
        ok = me.total > (here.dv ?? 0);
        if (ok) st.breached = true;
        verdict = L(`NEONHOME.Dive.Result.breach.${ok ? "ok" : "fail"}`, { name: esc(actor.name), dv: here.dv });
        break;
      case "eyedee":
        if (cache) {
          // cracked, or still sealed (another NET Action tries again); either way it doesn't break stealth
          ok = me.total > cacheDv(arch, here);
          if (ok) st.eyed = true;
          verdict = L(`NEONHOME.Dive.Result.cache.${ok ? "ok" : "fail"}`, { name: esc(actor.name), dv: cacheDv(arch, here), cache: esc(here.label || L("NEONHOME.Dive.Kind.cache")) });
          break;
        }
        ok = me.total > (here.dv ?? 0);
        if (ok) st.eyed = true;
        verdict = L(`NEONHOME.Dive.Result.eyedee.${ok ? "ok" : "fail"}`, { name: esc(actor.name), dv: here.dv, file: esc(here.label || L("NEONHOME.Dive.Kind.file")) });
        break;
      case "control":
        ok = me.total > (nodeDv ?? 0);
        if (ok) st.controlled = true;
        // taking a Control Node always breaks stealth (the alarm, not a Watcher's eye: no Ghost's warning)
        dive.stealth = "seen";
        verdict = L(`NEONHOME.Dive.Result.control.${ok ? "ok" : "fail"}`, { name: esc(actor.name), dv: nodeDv, node: esc(here.label || L("NEONHOME.Dive.Kind.node")) });
        if (held) verdict += ` ${L("NEONHOME.Dive.Held.heldNote", { name: esc(game.actors?.get?.(held.actor)?.name ?? held.name), dv: held.dv })}`;
        break;
      case "pathfinder": {
        // map floors down to the roll, or to the first obstruction whose DV beats it
        const found = [];
        const through = new Set(dive.at ? [dive.at] : []);   // floors the map runs past, obstruction and all
        const stops = (a, f, roll) => ((f.kind === "password" || f.kind === "node" || f.kind === "file") && (f.dv ?? 0) > roll) || (f.kind === "cache" && cacheDv(a, f) > roll);
        const walk = (key) => {
          for (const f of below(arch, key)) {
            if (f.depth > me.total) continue;
            if (!dive.mapped.includes(f.key) && !dive.seen.includes(f.key)) found.push(f.key);
            if (stops(arch, f, me.total)) continue;
            through.add(f.key);
            walk(f.key);
          }
        };
        walk(dive.at);
        dive.mapped = [...new Set([...dive.mapped, ...found])];
        // In a Data Fortress the map runs on past the bottom floor into what lies under it (Chapter 10, Data Fortresses):
        // whatever the roll has left after this architecture's depth, floor for floor, kept for when they go down.
        let under = 0;
        const root = floorOf(arch, arch.virus);
        if (root && arch.below.length && through.has(root.key)) {
          const left = me.total - root.depth;
          for (const uuid of arch.below) {
            const next = this.arch(fromUuidSync(uuid));
            if (!next?.floors.length) continue;
            const keys = [];
            const down = (key) => {
              for (const f of below(next, key)) {
                if (f.depth > left) continue;
                keys.push(f.key);
                if (stops(next, f, me.total)) continue;
                down(f.key);
              }
            };
            down(null);
            if (!keys.length) continue;
            const kept = dive.visited.find((l) => l.arch === uuid);
            const before = kept?.mapped.length ?? 0;
            const level = normalizeLevel({ ...(kept ?? { arch: uuid, name: next.name, layout: next }), mapped: [...new Set([...(kept?.mapped ?? []), ...keys])] });
            dive.visited = [...dive.visited.filter((l) => l.arch !== uuid), level];
            under += level.mapped.length - before;
          }
        }
        ok = true;
        against = null;
        verdict = L("NEONHOME.Dive.Result.pathfinder", { name: esc(actor.name), n: found.length });
        if (under) verdict += ` ${L("NEONHOME.Dive.Fortress.mappedBelow", { n: under })}`;
        if (scout) verdict += ` ${L("NEONHOME.Dive.ScoutFree", { deck: esc(CPR.netrunning(actor).deck?.name ?? "") })}`;
        break;
      }
      case "slide": {
        const active = st.ice.map((i, n) => ({ ...i, n })).filter((i) => i.active && !i.derezzed);
        const them = await roll(`1d10 + ${Math.max(...active.map((i) => BLACK_ICE[i.id].per))}`);
        rolls.push(them);
        ok = me.total > them.total;
        against = L("NEONHOME.Dive.Check.their", { who: L("NEONHOME.Dive.Kind.ice"), total: shown(them) });
        dive.turn.slid = true;
        if (ok) {
          st.passed = true;
          const to = dir === "down" ? below(arch, here.key)[0] : floorOf(arch, here.from);
          dive.at = to?.key ?? null;
          if (to && !dive.seen.includes(to.key)) dive.seen.push(to.key);
        }
        verdict = L(`NEONHOME.Dive.Result.slide.${ok ? "ok" : "fail"}`, { name: esc(actor.name), them: them.total });
        break;
      }
      case "zap": {
        const isDemon = target === "demon";
        const def = isDemon ? DEMONS[arch.demon.type].iface : BLACK_ICE[st.ice[target].id].def;
        const them = await roll(`1d10 + ${def}`);
        rolls.push(them);
        ok = me.total > them.total;
        against = L("NEONHOME.Dive.Check.their", { who: isDemon ? DEMONS[arch.demon.type].name : BLACK_ICE[st.ice[target].id].name, total: shown(them) });
        if (ok) {
          const dmg = await roll("1d6");
          rolls.push(dmg);
          const who = isDemon ? dive.demon : st.ice[target];
          who.rez = Math.max(0, who.rez - dmg.total);
          if (!who.rez) who.derezzed = true;
          verdict = L("NEONHOME.Dive.Result.zap.ok", { name: esc(actor.name), target: isDemon ? DEMONS[arch.demon.type].name : BLACK_ICE[st.ice[target].id].name, n: dmg.total, rez: who.rez });
          if (!who.rez && !isDemon) verdict += this._soulEater(dive);
        } else verdict = L("NEONHOME.Dive.Result.zap.fail", { name: esc(actor.name), them: them.total });
        break;
      }
      case "cloak":
        dive.cloak = me.total;
        ok = true;
        against = null;
        verdict = L("NEONHOME.Dive.Result.cloak", { name: esc(actor.name), n: me.total });
        break;
      case "virus": {
        const target = Number(dv) || DIFFICULTIES[arch.difficulty].dv;
        ok = me.total > target;
        against = `DV${target}`;
        // at the root of a Data Fortress (the bottom floor of its deepest architecture; a shallower
        // dead end isn't one) a Virus reaches every architecture in it, however the runner got here
        const all = here.key === arch.virus && this._isFortressRoot(dive, arch) ? this._fortressNames(dive, arch) : null;
        // left in the architecture's root node, held: it keeps the Control Nodes they hold where it reaches,
        // past Jacking Out (this architecture; the fortress's root architecture's: all of the fortress)
        const keeps = here.key === rootNode(arch)?.key && !!st.controlled;
        const r = keeps ? virusReach(arch, this._fortressArchs(dive, arch)) : null;
        if (ok) {
          dive.virus = { text: String(text ?? ""), total: me.total, reach: all };
          if (keeps) dive.virusHolds = normalizeVirusHolds([...dive.virusHolds.filter((v) => v.arch !== arch.uuid), { arch: arch.uuid, reach: r.reach, total: me.total, scope: r.scope }]);
        }
        verdict = L(`NEONHOME.Dive.Result.virus.${ok ? "ok" : "fail"}`, { name: esc(actor.name), dv: target, text: esc(text) });
        if (ok && all) verdict += ` ${L("NEONHOME.Dive.Fortress.virus", { archs: all.map(esc).join(", ") })}`;
        if (ok && keeps) verdict += ` ${L(`NEONHOME.Dive.Held.virusKeeps${r.scope === "fortress" ? "Fortress" : ""}`, { total: me.total })}`;
        break;
      }
    }
    this._log(dive, verdict.replace(/<[^>]+>/g, ""));
    await this._save(actor, dive);
    // a Control Node another runner still held after Jacking Out: theirs no longer
    if (action === "control" && ok) {
      const over = await HeldOps.takeOver(actor, dive.arch, here.key).catch((err) => {
        console.warn(`${MODULE_ID} | a held Control Node couldn't be taken over in the record`, err);
        ui.notifications.warn(L("NEONHOME.Dive.Held.notTaken", { why: err.message }));
        return null;
      });
      if (over?.from) verdict += ` ${L("NEONHOME.Dive.Held.tookOver", { from: esc(over.from) })}`;
    }
    const check = this._check(this._ability(ability), me.total, against, against === null ? null : ok);
    await ChatMessage.create({ content: `${me.html}${HomeOps._card("fa-solid fa-network-wired", check + verdict)}`, speaker: ChatMessage.getSpeaker({ actor }), rolls });
    // a cracked Data Cache gives up what it holds (if that can't be done now, it waits: Take what's inside)
    if (cache && ok) {
      const got = await CacheOps.open(actor).catch((err) => {
        if (!(err instanceof RuleBlock)) console.warn(`${MODULE_ID} | the Data Cache is cracked, but what it holds couldn't be made`, err);
        ui.notifications?.warn?.(err.message);
        return null;
      });
      return { ok, total: me.total, shard: got?.name ?? null };
    }
    return { ok, total: me.total };
  },

  /* ---------------------------------------- */
  /*  Files                                   */
  /* ---------------------------------------- */

  /** The item on a File floor (a data shard), or null. */
  fileOf(floor) {
    if (floor?.kind !== "file" || !floor.shard) return null;
    try {
      return fromUuidSync(floor.shard) ?? null;
    } catch {
      return null;
    }
  },

  /**
   * Download the file on this floor: a copy of its item (a data shard) into the runner's gear.
   * Only once it's been Eye-Dee'd, and once. It costs no NET Action.
   */
  async download(actor) {
    const dive = this.dive(actor);
    if (!dive) throw new RuleBlock(L("NEONHOME.Dive.NotIn", { name: actor.name }));
    const arch = await this._arch(dive);
    const here = floorOf(arch, dive.at);
    const st = here ? this._floorState(dive, here.key) : {};
    if (here?.kind !== "file" || !st.eyed) throw new RuleBlock(L("NEONHOME.Dive.Need.eyed"));
    if (st.taken) throw new RuleBlock(L("NEONHOME.Dive.Need.untaken"));
    const source = here.shard ? await fromUuid(here.shard).catch(() => null) : null;
    if (!source || source.documentName !== "Item") throw new RuleBlock(L("NEONHOME.Dive.Need.shard"));
    const data = CPR.copyData(source);
    for (const k of ["_id", "folder", "sort", "ownership"]) delete data[k];
    await CPR.give(actor, data);
    st.taken = true;
    const verdict = L("NEONHOME.Dive.Downloaded", { name: esc(actor.name), file: esc(source.name) });
    this._log(dive, verdict);
    await this._save(actor, dive);
    await this._card(actor, verdict, "fa-solid fa-download");
    return { ok: true, name: source.name };
  },

  /* ---------------------------------------- */
  /*  Programs                                */
  /* ---------------------------------------- */

  /** The Programs on the runner's deck (Cyberpunk RED's installed programs), with what they are. */
  programs(actor) {
    const { deck } = CPR.netrunning(actor);
    if (!deck) return [];
    return (deck.system?.installedItems?.list ?? []).map((id) => actor.items.get(id)).filter((i) => i?.type === "program");
  },

  /** Rez or Derez a Program (a NET Action; each can be activated once per Round). */
  async rez(actor, programId, on = true) {
    const dive = this.dive(actor);
    if (!dive) throw new RuleBlock(L("NEONHOME.Dive.NotIn", { name: actor.name }));
    const p = actor.items.get(programId);
    if (!p || p.type !== "program") throw new RuleBlock(L("NEONHOME.Error.NotFound"));
    if (on && dive.turn.rezzed.includes(programId) && !game.user.isGM) throw new RuleBlock(L("NEONHOME.Dive.OncePerRound", { program: p.name }));
    // a Paladin's Armor can't be Derezzed
    if (!on && RIGS[dive.rig.kind]?.paladin && p.id === this._shielded(actor, dive)?.id) throw new RuleBlock(L("NEONHOME.Dive.Special.paladinHolds", { program: p.name }));
    // a System Admin's Secret: the first NET Action a Round spent activating Black ICE activates a second too
    const blackIce = on && /blackice/i.test(p.system?.class ?? "");
    const second = blackIce && RIGS[dive.rig.kind]?.admin && dive.turn.admin === "free";
    if (!second) this._spend(dive, 1);
    if (blackIce && RIGS[dive.rig.kind]?.admin) dive.turn.admin = dive.turn.admin === "" ? "free" : "used";
    if (on) dive.turn.rezzed.push(programId);
    await p.update({ "system.isRezzed": !!on });
    this._log(dive, L(`NEONHOME.Dive.Log.${on ? "rez" : "derez"}`, { program: p.name }));
    await this._save(actor, dive);
  },

  /**
   * Attack ICE (or the Demon) with a Rezzed Program: Interface + its ATK + 1d10 vs the ICE's DEF + 1d10;
   * a hit deals the program's damage to its REZ. Attackers switch themselves off after use.
   */
  async attack(actor, programId, target, { event = null } = {}) {
    const dive = this.dive(actor);
    if (!dive) throw new RuleBlock(L("NEONHOME.Dive.NotIn", { name: actor.name }));
    const arch = await this._arch(dive);
    const p = actor.items.get(programId);
    if (!p?.system?.isRezzed) throw new RuleBlock(L("NEONHOME.Dive.NotRezzed", { program: p?.name ?? "" }));
    const st = this._floorState(dive, dive.at);
    const isDemon = target === "demon";
    const victim = isDemon ? dive.demon : (st.ice ?? [])[target];
    if (!victim || victim.derezzed) throw new RuleBlock(L("NEONHOME.Dive.Need.target"));
    this._spend(dive, 1);
    let me = await this._roll(actor, dive, { program: p, executionType: "atk", event });
    if (!me) {
      dive.turn.used -= 1;
      return null;
    }
    // a Musashi Ronin: the first Sword or Banhammer a Round is rolled twice, the better kept, and deals 1d6 more
    const ronin = RIGS[dive.rig.kind]?.ronin && /^(sword|banhammer)$/i.test(p.name) && !dive.turn.ronin;
    let twice = "";
    if (ronin) {
      dive.turn.ronin = true;
      const again = await this._roll(actor, dive, { program: p, executionType: "atk", event: { ctrlKey: true } });
      if (again) {
        twice = `<p class="nah-check">${L("NEONHOME.Dive.Special.roninTwice", { rig: esc(dive.rig.name), a: me.total, b: again.total })}</p>`;
        if (again.total > me.total) me = { ...again, html: `${me.html ?? ""}${again.html ?? ""}` };
        else me = { ...me, html: `${me.html ?? ""}${again.html ?? ""}` };
      }
    }
    const def = isDemon ? DEMONS[arch.demon.type].iface : BLACK_ICE[victim.id].def;
    const them = await roll(`1d10 + ${def}`);
    const rolls = [them];
    const ok = me.total > them.total;
    let verdict;
    let damageHtml = "";
    const name = isDemon ? DEMONS[arch.demon.type].name : BLACK_ICE[victim.id].name;
    if (ok) {
      // The damage is the runner's roll too: Cyberpunk RED's own prompt and card (Ctrl-click the attack to skip both prompts).
      const dmg = await CPR.netCheck(actor, { program: p, executionType: "damage", event: event?.ctrlKey ? event : null }) ?? await CPR.netCheck(actor, { program: p, executionType: "damage", event: { ctrlKey: true } });
      let n = dmg?.total ?? 0;
      if (dmg?.roll) rolls.push(dmg.roll);
      damageHtml = dmg?.html || (dmg?.roll ? `<p class="nah-check">${esc(p.name)}: ${shown(dmg.roll)}</p>` : "");
      if (ronin) {
        const more = await roll("1d6");
        rolls.push(more);
        n += more.total;
        damageHtml += `<p class="nah-check">${L("NEONHOME.Dive.Special.roninMore", { rig: esc(dive.rig.name), n: shown(more) })}</p>`;
      }
      victim.rez = Math.max(0, victim.rez - n);
      if (!victim.rez) victim.derezzed = true;
      verdict = L("NEONHOME.Dive.Result.attack.ok", { name: esc(actor.name), program: esc(p.name), target: name, n, rez: victim.rez });
      if (!victim.rez && !isDemon) verdict += this._soulEater(dive);
    } else verdict = L("NEONHOME.Dive.Result.attack.fail", { name: esc(actor.name), program: esc(p.name), target: name, them: them.total });
    if (/attacker/.test(p.system?.class ?? "")) await p.update({ "system.isRezzed": false });
    this._log(dive, verdict.replace(/<[^>]+>/g, ""));
    await this._save(actor, dive);
    const check = this._check(p.name, me.total, L("NEONHOME.Dive.Check.their", { who: name, total: shown(them) }), ok);
    await ChatMessage.create({ content: `${me.html}${twice}${damageHtml}${HomeOps._card("fa-solid fa-burst", check + verdict)}`, speaker: ChatMessage.getSpeaker({ actor }), rolls });
    return { ok };
  },

  /** A Soul Eater Seat: the first Black ICE Derezzed each Round gives a NET Action. Returns what to say of it. */
  _soulEater(dive) {
    if (!RIGS[dive.rig.kind]?.soulEater || dive.turn.soul) return "";
    dive.turn.soul = true;
    dive.turn.total += 1;
    return ` ${L("NEONHOME.Dive.Special.soulEaterGain", { rig: esc(dive.rig.name) })}`;
  },

  /** A Paladin's one Rezzed Armor Program, which can't be Derezzed or destroyed. */
  _shielded(actor, dive) {
    if (!RIGS[dive?.rig?.kind]?.paladin) return null;
    return this.programs(actor).find((x) => /^armor$/i.test(x.name) && x.system?.isRezzed) ?? null;
  },

  /* ---------------------------------------- */
  /*  Black ICE and Demons (the GM)           */
  /* ---------------------------------------- */

  /**
   * Black ICE on the runner's floor attacks: its ATK + 1d10 vs the runner's Interface + 1d10 (Anti-
   * Program ICE: a random Rezzed Program's DEF + 1d10). A hit applies its Effect.
   */
  async iceAttacks(actor, key, index) {
    const dive = this.dive(actor);
    if (!dive) return null;
    const arch = await this._arch(dive);
    const floor = floorOf(arch, key);
    const it = this._ice(dive, floor)[index];
    if (!it || it.derezzed) return null;
    const def = BLACK_ICE[it.id];
    const atk = await roll(`1d10 + ${def.atk}`);
    let target = null;
    let defense;
    let mine = "";
    if (def.cls === "antiProgram") {
      const rezzed = this.programs(actor).filter((p) => p.system?.isRezzed);
      target = rezzed.length ? rezzed[Math.floor(Math.random() * rezzed.length)] : null;
      defense = target ? await roll(`1d10 + ${Number(target.system?.def) || 0}`) : null;
    } else {
      const me = await this._roll(actor, dive, { ability: "defense", event: { ctrlKey: true } });
      defense = me ? { total: me.total } : await roll("1d10");
      mine = me?.html ?? "";
    }
    const hit = !defense || atk.total > defense.total;
    await this._card(actor, L(`NEONHOME.Dive.IceAttack.${hit ? "hit" : "miss"}`, { ice: def.name, name: esc(actor.name), atk: shown(atk), def: defense ? shown(defense) : "—", target: esc(target?.name ?? actor.name) }), "fa-solid fa-skull", [atk], mine);
    if (hit) await this.applyIce(actor, key, index, { program: target });
    return { hit };
  },

  /** A Black ICE's Effect on the runner (or, for Anti-Program ICE, one of their Programs). */
  async applyIce(actor, key, index, { program = null, leaving = false, level = null } = {}) {
    const dive = this.dive(actor);
    // on the way out of a fortress: the ICE of an architecture above, as it was left
    const arch = level?.arch ?? await this._arch(dive);
    const floor = floorOf(arch, key);
    const it = level ? level.floors[key].ice[index] : this._ice(dive, floor)[index];
    const def = BLACK_ICE[it.id];
    const lines = [];
    const rolls = [];
    const shield = this._shielded(actor, dive);
    const programs = this.programs(actor).filter((p) => p.id !== shield?.id);
    if (def.program) {
      const target = program ?? programs.filter((p) => p.system?.isRezzed)[0] ?? (shield && !program ? shield : null);
      if (target && target.id === shield?.id) lines.push(L("NEONHOME.Dive.Special.paladinHolds", { program: esc(target.name) }));
      else if (target) {
        const dmg = await roll(def.program);
        rolls.push(dmg);
        const rez = Math.max(0, (Number(target.system?.rez?.value) || 0) - dmg.total);
        await target.update({ "system.rez.value": rez, ...(rez ? {} : { "system.isRezzed": false }) });
        if (!rez) await this._destroyProgram(actor, target);
        lines.push(L(`NEONHOME.Dive.Effect.program${rez ? "" : "Destroyed"}`, { program: esc(target.name), n: dmg.total }));
      } else lines.push(L("NEONHOME.Dive.Effect.noProgram"));
    }
    if (def.derezDefender) {
      const d = programs.filter((p) => p.system?.isRezzed && p.system?.class === "defender");
      if (d.length) {
        await d[0].update({ "system.isRezzed": false });
        lines.push(L("NEONHOME.Dive.Effect.derezDefender", { program: esc(d[0].name) }));
      }
    }
    if (def.brain) lines.push(await this.brain(actor, def.brain, rolls));
    if (def.destroyProgram && programs.length) {
      const victim = programs[Math.floor(Math.random() * programs.length)];
      await this._destroyProgram(actor, victim);
      lines.push(L("NEONHOME.Dive.Effect.destroyed", { program: esc(victim.name) }));
    }
    if (def.stats) {
      const n = await roll("1d6");
      rolls.push(n);
      await this._statPenalty(actor, def, n.total);
      lines.push(L("NEONHOME.Dive.Effect.stats", { stats: def.stats.map((s) => s.toUpperCase()).join(", "), n: n.total }));
    }
    const d2 = this.dive(actor);
    if (def.locks) {
      d2.turn.locked = true;
      lines.push(L("NEONHOME.Dive.Effect.locked"));
    }
    if (def.slows) {
      d2.turn.slowed += 1;
      lines.push(L("NEONHOME.Dive.Effect.slowed"));
    }
    if (def.fire) lines.push(L("NEONHOME.Dive.Effect.fire"));
    if (def.slidePenalty) lines.push(L("NEONHOME.Dive.Effect.skunk"));
    this._log(d2, `${def.name}: ${lines.join(" ").replace(/<[^>]+>/g, "")}`);
    await this._save(actor, d2);
    await this._card(actor, `<b>${def.name}</b>: ${lines.join(" ")}`, "fa-solid fa-skull-crossbones", rolls);
    // a Giant throws the runner out, through every other Rezzed ICE (not again while already on the way out)
    if (def.ejects && !leaving) await this.jackOut(actor, { unsafe: true, except: `${key}:${index}` });
  },

  /**
   * Brain damage: straight to HP, no armor, no Critical Injuries. A Rezzed Armor program takes 4
   * off. On a remote dive every hit is +1 a range band (a Satellite Uplink takes 3 off at band 5).
   * Then what the rig does about the wound: a Safety Seat's Speedheal, a Biomon Support's dose.
   * @param {object} [far] - { band, uplink } for a hit before the dive exists (too deep at the door)
   */
  async brain(actor, formula, rolls = [], far = null) {
    const r = await roll(formula);
    rolls.push(r);
    const dive = this.dive(actor);
    const gear = far ? null : this.gear(actor);
    const band = far ? far.band : dive?.band;
    const noise = band ? band : 0;
    const uplink = band === 5 && (far ? far.uplink : gear?.uplink) ? 3 : 0;
    const armor = this.programs(actor).some((p) => p.system?.isRezzed && /^armor$/i.test(p.name));
    // a Kirama Training Deck or a Zetatech MicroMate: all of it doubled
    const deckName = CPR.netrunning(actor).deck?.name ?? "";
    const twice = BRAIN_TWICE.test(deckName);
    const n = Math.max(0, r.total + noise - uplink - (armor ? 4 : 0)) * (twice ? 2 : 1);
    const hp = CPR.hp(actor);
    const left = Math.max(0, hp.value - n);
    await actor.update({ "system.derivedStats.hp.value": left });
    let text = L(`NEONHOME.Dive.Effect.brain${armor ? "Armor" : ""}`, { n, rolled: r.total });
    if (noise) text += ` ${L("NEONHOME.Dive.Effect.noise", { n: noise, band })}`;
    if (uplink) text += ` ${L("NEONHOME.Dive.Effect.uplink", { n: uplink })}`;
    if (twice) text += ` ${L("NEONHOME.Dive.Effect.doubled", { deck: esc(deckName) })}`;
    if (dive && n) text += await this._wounded(actor, dive, gear, { value: left, max: hp.max });
    return text;
  },

  /**
   * Hurt while under: a Safety Seat RED with a Biomonitor gives its Speedheal at half HP or less; a
   * Biomon Support on a chair fires at Seriously and at Mortally Wounded. Each once a dive.
   */
  async _wounded(actor, dive, gear, hp) {
    const once = { ...dive.once };
    let text = "";
    const half = Math.ceil(hp.max / 2);
    const chair = dive.rig.kind && !RIGS[dive.rig.kind].bath;
    if (RIGS[dive.rig.kind]?.speedheal && !once.speedheal && hp.value <= half) {
      const dose = actor.items.find((i) => i.type === "drug" && /^speedheal$/i.test(i.name) && (Number(i.system?.amount) || 0) >= 1);
      const monitor = actor.items.some((i) => /biomonitor/i.test(i.name ?? ""));
      if (dose && monitor) {
        once.speedheal = true;
        const amount = (Number(dose.system?.amount) || 0) - 1;
        if (amount > 0) await dose.update({ "system.amount": amount });
        else await actor.deleteEmbeddedDocuments("Item", [dose.id]);
        // Speedheal: BODY + WILL HP at once, not when Mortally Wounded
        const heal = hp.value < 1 ? 0 : (Number(actor.system?.stats?.body?.value) || 0) + (Number(actor.system?.stats?.will?.value) || 0);
        if (heal) await actor.update({ "system.derivedStats.hp.value": Math.min(hp.max, hp.value + heal) });
        text += ` ${L(`NEONHOME.Dive.Special.speedheal${heal ? "" : "Mortal"}`, { rig: esc(dive.rig.name), n: heal })}`;
      }
    }
    if (gear?.biomon && chair) {
      const state = hp.value < 1 ? "mortal" : hp.value < half ? "serious" : null;
      if (state && !once[`biomon_${state}`]) {
        once[`biomon_${state}`] = true;
        text += ` ${L("NEONHOME.Dive.Gear.biomonFires", { state: L(`NEONHOME.Dive.Wound.${state}`) })}`;
      }
    }
    if (JSON.stringify(once) !== JSON.stringify(dive.once)) await actor.update({ [`flags.${MODULE_ID}.${DIVE_FLAG}.once`]: once });
    return text;
  },

  async _destroyProgram(actor, program) {
    const { deck } = CPR.netrunning(actor);
    const onDeck = !!deck && !!program.system?.isInstalled;
    if (onDeck) await CPR.uninstall(deck, [program]);
    await HomeOps._patchFlag(program, { condition: "destroyed" });
    // kept with the dive: a Raven Microcyb Phoenix mends what its run destroyed
    const dive = this.dive(actor);
    if (dive && onDeck) await actor.update({ [`flags.${MODULE_ID}.${DIVE_FLAG}.lost`]: [...dive.lost, { id: program.id, deck: deck.id }] });
  },

  /** A Raven Microcyb Phoenix, after a safe Jack Out: every Program destroyed on it this run back, whole. Returns what to say of it. */
  async _phoenix(actor, dive) {
    const { deck } = CPR.netrunning(actor);
    if (!deck || !PHOENIX.test(deck.name ?? "") || !dive.lost.length) return "";
    const back = [];
    for (const { id, deck: was } of dive.lost) {
      const p = actor.items.get(id);
      if (!p || (was && was !== deck.id)) continue;
      await HomeOps._patchFlag(p, { condition: "" });
      const max = Number(p.system?.rez?.max);
      if (Number.isFinite(max) && max > 0) await p.update({ "system.rez.value": max });
      if (!p.system?.isInstalled) await CPR.install(deck, [p]).catch((err) => console.warn(`${MODULE_ID} | the Phoenix couldn't put ${p.name} back on the deck`, err));
      back.push(p.name);
    }
    return back.length ? ` ${L("NEONHOME.Dive.PhoenixMends", { deck: esc(deck.name), programs: back.map(esc).join(", ") })}` : "";
  },

  /** INT, REF, DEX or MOVE down for an hour (world time), as an effect on the character. */
  async _statPenalty(actor, def, n) {
    const changes = def.stats.map((s) => ({ key: `system.stats.${s}.value`, mode: CONST.ACTIVE_EFFECT_MODES.ADD, value: String(-n) }));
    await actor.createEmbeddedDocuments("ActiveEffect", [{
      name: L("NEONHOME.Dive.EffectName", { ice: def.name }),
      img: "icons/svg/daze.svg",
      changes,
      duration: { seconds: 3600, startTime: now() },
      flags: { [MODULE_ID]: { [DIVE_EXPIRES]: now() + 3600 }, [SYSTEM_ID]: { changes: { cats: Object.fromEntries(changes.map((c, i) => [i, "stat"])) } } }
    }]);
  },

  /** The Demon acts: it Zaps the runner (its Interface + 1d10 vs theirs: 1d6 brain), or searches for one who's hidden. */
  async demonActs(actor, what = "zap") {
    const dive = this.dive(actor);
    if (!dive?.demon || dive.demon.derezzed) return null;
    return this.watcherActs(actor, "demon", what);
  },

  /**
   * GM: a Watcher where the runner is acts (Chapter 10, Stealth Netrunning; NET Combat): the
   * Demon, one of the architecture's Watchers on duty, or the fortress's overseer, who's in every
   * architecture of it. Search: once a Turn (the Demon as before, whenever the GM says), its
   * Interface + Pathfinder (its See Ya in) + 1d10 against the runner's Interface + Cloak + 1d10; if
   * it wins, it has found them. Zap: its Interface + 1d10 against the runner's Interface + 1d10, 1d6
   * brain damage on a hit (a Rezzed Shield of theirs stops it). An Attacker it runs: see
   * _watcherProgram. A Watcher (not the Demon) spends its NET Actions for each (see watcherBudget),
   * and one that has attacked the runner has found them. Each posts its card, the runner's roll as
   * Cyberpunk RED's card above it. A Watcher out of the NET does nothing.
   * @param {string} key - "demon", "w:<id>", "o:<top's uuid>" (see watchersOf)
   * @param {"zap"|"search"|"program"} what
   * @param {object} [opts] - { program: the Attacker it runs (a key of NET_PROGRAMS) }
   */
  async watcherActs(actor, key, what = "zap", { program = null } = {}) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    const dive = this.dive(actor);
    if (!dive) throw new RuleBlock(L("NEONHOME.Dive.NotIn", { name: actor.name }));
    const arch = await this._arch(dive);
    const w = this._watchers(dive, arch, { offDuty: true, out: true }).find((x) => x.key === key);
    if (!w) throw new RuleBlock(L("NEONHOME.Dive.Watch.notHere"));
    if (w.out) throw new RuleBlock(L("NEONHOME.Dive.Watch.isOut", { who: this._watcherName(w) }));
    if (!w.duty) throw new RuleBlock(L("NEONHOME.Dive.Watch.offDuty", { who: w.name }));
    if (what === "program") return this._watcherProgram(actor, dive, w, program);
    const search = what === "search";
    if (search && w.kind !== "demon" && dive.turn.searched.includes(key)) throw new RuleBlock(L("NEONHOME.Dive.Watch.searched", { who: w.name }));
    // a Watcher's NET Action (the Demon keeps no count, as before)
    if (w.kind !== "demon") this._watcherSpend(dive, w, 1);
    if (search && w.kind !== "demon") dive.turn.searched.push(key);
    const them = await roll(`1d10 + ${w.iface + (search ? w.pathfinder : 0)}`);
    const me = await this._roll(actor, dive, { ability: search ? "cloak" : "defense", event: { ctrlKey: true } });
    const won = them.total > (me?.total ?? 0);
    const rolls = [them];
    const who = this._watcherName(w);
    const keys = w.kind === "demon" ? "NEONHOME.Dive.Demon" : "NEONHOME.Dive.Watch";
    const data = { demon: esc(who), who: esc(who), name: esc(actor.name), them: shown(them), me: me?.total ?? 0 };
    let text;
    if (search) {
      text = L(`${keys}.${won ? "searchFound" : "searchMissed"}`, data);
      if (won) {
        text += this._spotted(dive, w, actor);
        if (dive.ghost) text += ` ${L("NEONHOME.Dive.Special.ghost", { rig: esc(dive.rig.name) })}`;
      }
      this._log(dive, text);
      await this._save(actor, dive);
    } else {
      text = L(`${keys}.${won ? "zapHit" : "zapMiss"}`, data);
      if (w.kind !== "demon") text += this._faceOff(dive, w, actor);
      this._log(dive, text);
      await this._save(actor, dive);
      if (won) text += ` ${await this._brainFrom(actor, "1d6", rolls)}`;
    }
    await this._card(actor, text, w.kind === "demon" ? "fa-solid fa-ghost" : "fa-solid fa-user-ninja", rolls, me?.html ?? "");
    return { won };
  },

  /** A Watcher spends NET Actions this runner's Turn (an Attacker run is kept: each once a Round). None left: refused. */
  _watcherSpend(dive, w, n, ran = null) {
    const b = this.watcherBudget(dive, w);
    if (b.used + n > b.total) throw new RuleBlock(L("NEONHOME.Dive.Watch.noActions", { who: this._watcherName(w), used: b.used, total: b.total, n }));
    dive.turn.watch[flagKey(w.key)] = { used: b.used + n, ran: ran ? [...b.ran, ran] : b.ran };
  },

  /**
   * A Watcher has gone for the runner, or the runner for it: face to face, the runner knows of it,
   * and it has found them (their stealth here is gone; the overseer's: in the whole fortress).
   * Returns what to say of it on the card.
   */
  _faceOff(dive, w, actor) {
    if (!dive.faced.includes(w.key)) dive.faced.push(w.key);
    const hidden = dive.stealth === "unseen";
    const spotted = this._spotted(dive, w, actor);
    return (hidden ? ` ${L(`NEONHOME.Dive.Watch.broke.${w.kind === "overseer" ? "fortress" : "arch"}`, { name: esc(actor.name) })}` : "") + spotted;
  },

  /** Brain damage from something that isn't Black ICE: a Rezzed Shield stops the first, and Derezzes. */
  async _brainFrom(actor, formula, rolls = []) {
    const shield = this.programs(actor).find((p) => p.system?.isRezzed && /^shield$/i.test(p.name ?? ""));
    if (shield) {
      await shield.update({ "system.isRezzed": false });
      return L("NEONHOME.Dive.Watch.shieldStops", { program: esc(shield.name) });
    }
    return this.brain(actor, formula, rolls);
  },

  /**
   * GM: a Watcher runs one of its Attackers at the runner (NET Combat): Rezzing it and running it,
   * two of its NET Actions, each Attacker once a Round. Anti-Personnel: its Interface + the
   * Program's ATK + 1d10 against the runner's Interface + 1d10 (their roll as Cyberpunk RED's card;
   * a Rezzed Flak of theirs makes the ATK 0). Anti-Program: against a random Rezzed Program's DEF
   * + 1d10. A hit puts its Effect on the card for the GM to apply (see applyStrike).
   */
  async _watcherProgram(actor, dive, w, program) {
    const def = NET_PROGRAMS[program];
    const who = this._watcherName(w);
    if (!def || !w.kit.attackers.includes(program)) throw new RuleBlock(L("NEONHOME.Dive.Watch.noProgram", { who, program: def?.name ?? String(program ?? "") }));
    if (this.watcherBudget(dive, w).ran.includes(program)) throw new RuleBlock(L("NEONHOME.Dive.Watch.ranProgram", { who, program: def.name }));
    this._watcherSpend(dive, w, 2, program);
    const flak = def.cls === "antiPersonnel" && this.programs(actor).some((p) => p.system?.isRezzed && /^flak$/i.test(p.name ?? ""));
    const them = await roll(`1d10 + ${w.iface + (flak ? 0 : def.atk)}`);
    const rolls = [them];
    let me = null;
    let mine = "";
    let target = null;
    if (def.cls === "antiProgram") {
      const rezzed = this.programs(actor).filter((p) => p.system?.isRezzed);
      target = rezzed.length ? rezzed[Math.floor(Math.random() * rezzed.length)] : null;
      if (target) {
        me = await roll(`1d10 + ${Number(target.system?.def) || 0}`);
        rolls.push(me);
      }
    } else {
      const r = await this._roll(actor, dive, { ability: "defense", event: { ctrlKey: true } });
      me = { total: r?.total ?? 0 };
      mine = r?.html ?? "";
    }
    const hit = !!me && them.total > me.total;
    let text = !me ? L("NEONHOME.Dive.Watch.program.nothing", { who: esc(who), program: def.name, name: esc(actor.name) })
      : L(`NEONHOME.Dive.Watch.program.${hit ? "hit" : "miss"}`, { who: esc(who), program: def.name, target: esc(target?.name ?? actor.name), them: shown(them), me: shown(me) });
    if (flak) text += ` ${L("NEONHOME.Dive.Watch.flakRunner")}`;
    text += this._faceOff(dive, w, actor);
    this._log(dive, text);
    await this._save(actor, dive);
    const button = hit ? `<p class="nah-card-actions"><button type="button" data-nah-watch="strike"><i class="fa-solid fa-skull-crossbones"></i> ${esc(L("NEONHOME.Dive.Watch.ApplyStrike", { program: def.name }))}</button></p>` : "";
    await ChatMessage.create({
      content: `${mine}${HomeOps._card("fa-solid fa-user-ninja", text)}${button}`,
      speaker: ChatMessage.getSpeaker({ actor }), rolls,
      flags: hit ? { [MODULE_ID]: { [WATCH_STRIKE]: { actor: actor.uuid, key: w.key, who, program, target: target?.id ?? "", done: false } } } : {}
    });
    return { won: hit };
  },

  /**
   * GM: a Watcher's Attacker that hit, applied from its card: its Effect on the runner (brain
   * damage, a Shield of theirs stopping the first; a Program hit, Derezzed at REZ 0, or one
   * Destroyed; INT, REF and DEX down for an hour; no going deeper or safe Jack Out for 1d6 Rounds;
   * one NET Action less next Turn; On Fire; an unsafe Jack Out).
   */
  async applyStrike(message) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    const s = message?.getFlag?.(MODULE_ID, WATCH_STRIKE);
    if (!s || s.done) return null;
    const actor = await fromUuid(s.actor);
    const def = NET_PROGRAMS[s.program];
    if (!actor || !def || !this.dive(actor)) throw new RuleBlock(L("NEONHOME.Dive.NotIn", { name: actor?.name ?? "" }));
    await message.setFlag(MODULE_ID, WATCH_STRIKE, { ...s, done: true });
    const lines = [];
    const rolls = [];
    const shield = this.dive(actor) ? this._shielded(actor, this.dive(actor)) : null;
    if (def.program) {
      const target = s.target ? actor.items.get(s.target) : null;
      if (target && target.id === shield?.id) lines.push(L("NEONHOME.Dive.Special.paladinHolds", { program: esc(target.name) }));
      else if (target) {
        const dmg = await roll(def.program);
        rolls.push(dmg);
        const rez = Math.max(0, (Number(target.system?.rez?.value) || 0) - dmg.total);
        await target.update({ "system.rez.value": rez, ...(rez ? {} : { "system.isRezzed": false }) });
        lines.push(L(`NEONHOME.Dive.Watch.Effect.program${rez ? "" : "Down"}`, { program: esc(target.name), n: dmg.total }));
      } else lines.push(L("NEONHOME.Dive.Effect.noProgram"));
    }
    if (def.brain) lines.push(await this._brainFrom(actor, def.brain, rolls));
    if (def.destroyProgram) {
      const pool = this.programs(actor).filter((p) => p.id !== shield?.id && !/blackice/i.test(p.system?.class ?? ""));
      if (pool.length) {
        const victim = pool[Math.floor(Math.random() * pool.length)];
        await this._destroyProgram(actor, victim);
        lines.push(L("NEONHOME.Dive.Effect.destroyed", { program: esc(victim.name) }));
      } else lines.push(L("NEONHOME.Dive.Watch.Effect.noneToDestroy"));
    }
    if (def.stats) {
      const n = await roll("1d6");
      rolls.push(n);
      await this._statPenalty(actor, def, n.total);
      lines.push(L("NEONHOME.Dive.Effect.stats", { stats: def.stats.map((x) => x.toUpperCase()).join(", "), n: n.total }));
    }
    const d2 = this.dive(actor);
    if (d2 && def.locks) {
      const n = await roll(def.glue ?? "1");
      rolls.push(n);
      d2.turn.locked = true;
      d2.glued = Math.max(d2.glued, Math.max(0, n.total - 1));
      lines.push(L("NEONHOME.Dive.Watch.Effect.glued", { n: n.total }));
    }
    if (d2 && def.slows) {
      d2.turn.slowed += 1;
      lines.push(L("NEONHOME.Dive.Effect.slowed"));
    }
    if (def.fire) lines.push(L("NEONHOME.Dive.Effect.fire"));
    if (def.ejects) lines.push(L("NEONHOME.Dive.Watch.Effect.krash"));
    if (d2) {
      this._log(d2, `${s.who} · ${def.name}: ${lines.join(" ").replace(/<[^>]+>/g, "")}`);
      await this._save(actor, d2);
    }
    await this._card(actor, `<b>${esc(s.who)} · ${def.name}</b>: ${lines.join(" ")}`, "fa-solid fa-skull-crossbones", rolls);
    if (def.ejects) await this.jackOut(actor, { unsafe: true });
    return { applied: true };
  },

  /* ---------------------------------------- */
  /*  The runner against a Watcher            */
  /* ---------------------------------------- */

  /** A Program's own damage formula when Neon At Home doesn't know it: its standard damage, if it rolls dice. */
  _damageFormula(p) {
    const f = String(p?.system?.damage?.standard ?? "").trim();
    return /\d*d\d+/i.test(f) ? f : null;
  },

  /**
   * Go for a Watcher (NET Combat; the NET Actions' Zap): one the runner knows of here (met on its
   * floor, seen by it, or face to face), on their floor (the overseer, with no floor of its own,
   * anywhere in its fortress), and not out of the NET. A Zap, or a Rezzed Anti-Personnel Attacker
   * (an Anti-Program one only hits Programs): a NET Action, the runner's roll as Cyberpunk RED's card
   * (Interface + 1d10, or Interface + the Program's ATK + 1d10, its ATK 0 against a Watcher's Flak)
   * against the Watcher's Interface + 1d10. Hit or miss, the Watcher has found them: their stealth
   * goes, in this architecture (the overseer's: the whole fortress). A hit puts a card up: the damage
   * to roll (the runner's), or for an Effect with no damage, the GM's to apply.
   * @param {string} key - "w:<id>" or "o:<top's uuid>"
   * @param {object} [opts] - { program: a Rezzed Program's id (none: Zap), event }
   */
  async attackWatcher(actor, key, { program = null, event = null } = {}) {
    const dive = this.dive(actor);
    if (!dive) throw new RuleBlock(L("NEONHOME.Dive.NotIn", { name: actor.name }));
    const arch = await this._arch(dive);
    const w = this._watchers(dive, arch, { out: true }).find((x) => x.key === key && x.kind !== "demon");
    if (!w || !this._knows(dive, w)) throw new RuleBlock(L("NEONHOME.Dive.Watch.unknown"));
    const who = this._watcherName(w);
    if (w.out) throw new RuleBlock(L("NEONHOME.Dive.Watch.isOut", { who }));
    if (w.at && w.at !== dive.at) throw new RuleBlock(L("NEONHOME.Dive.Watch.notOnFloor", { who, floor: floorOf(arch, w.at)?.depth ?? "?" }));
    const p = program ? actor.items.get(program) : null;
    if (program && p?.type !== "program") throw new RuleBlock(L("NEONHOME.Error.NotFound"));
    if (p && !p.system?.isRezzed) throw new RuleBlock(L("NEONHOME.Dive.NotRezzed", { program: p.name }));
    if (p && !/antipersonnel/i.test(p.system?.class ?? "")) throw new RuleBlock(L("NEONHOME.Dive.Watch.notAntiPersonnel", { program: p.name }));
    this._spend(dive, 1);
    const atk = p ? Number(p.system?.atk) || 0 : 0;
    const flak = !!p && w.kit.flak;
    const me = await this._roll(actor, dive, p ? { program: p, executionType: "atk", event, mods: flak && atk ? [{ value: -atk, source: NET_PROGRAMS.flak.name }] : [] } : { ability: "zap", event });
    if (!me) {
      dive.turn.used -= 1;
      return null;
    }
    const them = await roll(`1d10 + ${w.iface}`);
    const ok = me.total > them.total;
    const what = p ? p.name : this._ability("zap");
    const effect = p ? programKey(p.name) ?? "" : "";
    const def = NET_PROGRAMS[effect] ?? null;
    const formula = p ? (def ? def.brain ?? null : this._damageFormula(p)) : "1d6";
    let verdict = L(`NEONHOME.Dive.Watch.attack.${ok ? "hit" : "miss"}`, { name: esc(actor.name), who: esc(who), what: esc(what) });
    if (flak) verdict += ` ${L("NEONHOME.Dive.Watch.flak", { who: esc(who) })}`;
    verdict += this._faceOff(dive, w, actor);
    if (p && /attacker/.test(p.system?.class ?? "")) await p.update({ "system.isRezzed": false });
    this._log(dive, verdict);
    await this._save(actor, dive);
    const check = this._check(what, me.total, L("NEONHOME.Dive.Check.their", { who: esc(who), total: shown(them) }), ok);
    const base = { attacker: actor.uuid, home: w.home, key: w.key, who, what, effect, done: false };
    let button = "";
    let flags = {};
    if (ok && formula) {
      button = `<p class="nah-card-actions"><button type="button" data-nah-watch="damage"><i class="fa-solid fa-burst"></i> ${esc(L("NEONHOME.Dive.Board.Fight.RollDamage", { formula }))}</button></p>`;
      flags = { [MODULE_ID]: { [WATCH_HIT]: { ...base, program: p?.id ?? "", formula } } };
    } else if (ok) {
      button = `<p class="nah-card-actions"><button type="button" data-nah-watch="apply"><i class="fa-solid fa-heart-crack"></i> ${esc(L("NEONHOME.Dive.Watch.ApplyEffect", { what, who }))}</button></p>`;
      flags = { [MODULE_ID]: { [WATCH_DAMAGE]: { ...base, n: 0 } } };
    }
    await ChatMessage.create({ content: `${me.html ?? ""}${HomeOps._card("fa-solid fa-bolt", check + verdict)}${button}`, speaker: ChatMessage.getSpeaker({ actor }), rolls: [them], flags });
    return { ok, total: me.total, against: them.total };
  },

  /** The attacker rolls a hit's damage on a Watcher (a Program's as Cyberpunk RED's damage card; a Zap's 1d6 in chat), for the GM to apply. */
  async damageWatcher(message) {
    const hit = message?.getFlag?.(MODULE_ID, WATCH_HIT);
    if (!hit || hit.done) return null;
    const actor = await fromUuid(hit.attacker);
    if (!actor || !(game.user.isGM || actor.isOwner)) throw new RuleBlock(L("NEONHOME.Dive.Board.Fight.NotYours"));
    HomeOps.ownCard(message);
    const p = hit.program ? actor.items.get(hit.program) : null;
    const { deck, role } = CPR.netrunning(actor);
    const rolls = [];
    let n = 0;
    let html = "";
    const viaSystem = p && deck && role && typeof deck.createRoll === "function" ? await CPR.netCheck(actor, { program: p, executionType: "damage", event: { ctrlKey: true } }).catch(() => null) : null;
    if (viaSystem) {
      n = viaSystem.total;
      html = viaSystem.html || "";
      if (viaSystem.roll) rolls.push(viaSystem.roll);
    } else {
      const r = await roll(hit.formula || "1d6");
      n = r.total;
      rolls.push(r);
    }
    await message.setFlag(MODULE_ID, WATCH_HIT, { ...hit, done: true });
    const text = L("NEONHOME.Dive.Watch.damage", { name: esc(actor.name), who: esc(hit.who), what: esc(hit.what), n: rolls[0] && !html ? shown(rolls[0]) : n });
    const button = `<p class="nah-card-actions"><button type="button" data-nah-watch="apply"><i class="fa-solid fa-heart-crack"></i> ${esc(L("NEONHOME.Dive.Board.Fight.Apply", { n, target: hit.who }))}</button></p>`;
    await ChatMessage.create({
      content: `${html}${HomeOps._card("fa-solid fa-burst", text)}${button}`,
      speaker: ChatMessage.getSpeaker({ actor }), rolls,
      flags: { [MODULE_ID]: { [WATCH_DAMAGE]: { attacker: hit.attacker, home: hit.home, key: hit.key, who: hit.who, what: hit.what, effect: hit.effect, n, done: false } } }
    });
    return { n };
  },

  /** GM: a hit on a Watcher, applied from its card (see hurtWatcher). */
  async applyToWatcher(message) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    const dmg = message?.getFlag?.(MODULE_ID, WATCH_DAMAGE);
    if (!dmg || dmg.done) return null;
    await message.setFlag(MODULE_ID, WATCH_DAMAGE, { ...dmg, done: true });
    return this.hurtWatcher(dmg.home, dmg.key, { n: dmg.n, effect: dmg.effect, by: dmg.attacker, what: dmg.what });
  },

  /** A Watcher as stored on its architecture's item, and that item's layout: { item, arch, raw, overseer } (null: gone). */
  async _stored(home, key) {
    const item = typeof home === "string" ? await Promise.resolve(fromUuid(home)).catch(() => null) : home;
    const arch = this.arch(item);
    if (!arch || arch.kind === "board") return null;
    const overseer = String(key).startsWith("o:");
    const raw = overseer ? arch.overseer : arch.watchers.find((x) => `w:${x.id}` === key);
    return raw ? { item, arch, raw, overseer } : null;
  },

  /** Write a Watcher back onto its architecture's item (and the dives of everyone in it). */
  async _restore(s, next) {
    const arch = s.overseer ? { ...s.arch, overseer: next } : { ...s.arch, watchers: s.arch.watchers.map((x) => (x.id === next.id ? next : x)) };
    await this._write(s.item, normalizeArch(arch));
  },

  /**
   * GM: what a runner's hit does to a Watcher (Chapter 10: brain damage goes straight to HP). Its
   * defenders first: a Shield stops the first brain damage and is spent, an Armor takes 4 off. Then
   * the Effect: DeckKRASH throws it out of the NET; Poison Flatline Destroys one of its Programs at
   * random; a Vrizzbolt costs it a NET Action on the attacker's next Turn; Nervescrub and Superglue
   * are the GM's to play. At 0 HP it's out of the NET: it counts for no runner until the GM brings
   * it back (see reviveWatcher). An actor-linked Watcher's HP is its actor's, and is written there.
   * The card says all of it.
   * @param {string|object} home - the item (or its uuid) the Watcher is stored on: its architecture, the fortress's top for the overseer
   * @param {string} key - "w:<id>" or "o:<top's uuid>"
   * @param {object} [opts] - { n: damage, effect: a key of NET_PROGRAMS, by: the attacker's uuid, what: what hit it }
   */
  async hurtWatcher(home, key, { n = 0, effect = "", by = "", what = "" } = {}) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    const s = await this._stored(home, key);
    if (!s) throw new RuleBlock(L("NEONHOME.Dive.Watch.notHere"));
    const kind = s.overseer ? "overseer" : "watcher";
    const w = this._body({ ...s.raw, key, kind, sysadmin: !s.overseer && s.raw.sysadmin });
    const who = this._watcherName(w);
    const def = NET_PROGRAMS[effect] ?? null;
    const next = { ...s.raw, spent: [...s.raw.spent], lost: [...s.raw.lost] };
    const lines = [];
    let hp = w.hp.value;
    const dmg = Math.max(0, Math.floor(Number(n) || 0));
    if (dmg > 0 || def?.brain) {
      if (w.kit.shield) {
        next.spent.push("shield");
        lines.push(L("NEONHOME.Dive.Watch.shieldHolds", { who: esc(who) }));
      } else {
        const taken = Math.max(0, dmg - w.kit.armor);
        hp = Math.max(0, hp - taken);
        lines.push(L(`NEONHOME.Dive.Watch.hurt${w.kit.armor ? "Armor" : ""}`, { who: esc(who), n: taken, hp, max: w.hp.max }));
      }
    }
    if (def?.ejects) {
      next.out = true;
      lines.push(L("NEONHOME.Dive.Watch.krashed", { who: esc(who) }));
    }
    if (def?.destroyProgram) {
      const pool = w.programs;
      if (pool.length) {
        const k = pool[Math.floor(Math.random() * pool.length)];
        next.lost.push(k);
        lines.push(L("NEONHOME.Dive.Watch.lostProgram", { who: esc(who), program: NET_PROGRAMS[k].name }));
      } else lines.push(L("NEONHOME.Dive.Watch.Effect.noneToDestroy"));
    }
    if (def?.slows && by) {
      const attacker = await Promise.resolve(fromUuid(by)).catch(() => null);
      const d = attacker ? this.dive(attacker) : null;
      if (d) {
        d.watchSlowed[flagKey(key)] = (d.watchSlowed[flagKey(key)] ?? 0) + 1;
        await this._save(attacker, d);
        lines.push(L("NEONHOME.Dive.Watch.slowed", { who: esc(who), name: esc(attacker.name) }));
      }
    }
    if (def?.stats || def?.locks || (!def && !dmg)) lines.push(L("NEONHOME.Dive.Watch.gmPlays", { what: esc(what || def?.name || "") }));
    if (hp <= 0) next.out = true;
    const actor = this._linked(w);
    if (actor) {
      if (hp !== w.hp.value) await actor.update({ "system.derivedStats.hp.value": hp });
    } else next.hp = { ...s.raw.hp, value: hp };
    const down = next.out && !s.raw.out;
    if (down) lines.push(L(`NEONHOME.Dive.Watch.down.${kind}`, { who: esc(who), arch: esc(s.arch.name) }));
    await this._restore(s, next);
    await ChatMessage.create({ content: HomeOps._card(down ? "fa-solid fa-user-slash" : "fa-solid fa-heart-crack", lines.join(" ")), speaker: { alias: w.name } });
    return { hp, out: !!next.out };
  },

  /**
   * GM: a Watcher out of the NET comes back (the Architect's button, or the runner's screen): out no
   * longer, its HP full (an actor-linked one's actor healed to its maximum), its Shield and lost
   * Programs back. It counts for every runner again from now; who it saw before stays seen.
   */
  async reviveWatcher(home, key) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    const s = await this._stored(home, key);
    if (!s) throw new RuleBlock(L("NEONHOME.Dive.Watch.notHere"));
    const kind = s.overseer ? "overseer" : "watcher";
    const w = this._body({ ...s.raw, key, kind });
    const actor = this._linked(w);
    if (actor) await actor.update({ "system.derivedStats.hp.value": CPR.hp(actor).max });
    await this._restore(s, { ...s.raw, out: false, spent: [], lost: [], hp: { ...s.raw.hp, value: s.raw.hp.max } });
    await ChatMessage.create({ content: HomeOps._card("fa-solid fa-user-check", L(`NEONHOME.Dive.Watch.back.${kind}`, { who: esc(this._watcherName({ ...w, sysadmin: !s.overseer && s.raw.sysadmin })), arch: esc(s.arch.name) })), speaker: { alias: w.name } });
    return this._body({ ...((await this._stored(home, key))?.raw ?? s.raw), key, kind });
  },

  /* ---------------------------------------- */
  /*  Turns and leaving                       */
  /* ---------------------------------------- */

  /**
   * A new Turn, and a new Dive Round: ten minutes of the runner's downtime (none when it's run live,
   * or outside a timed downtime), and with none left to pay for it they're pulled out where they
   * stand: an unsafe Jack Out. Then the NET Actions back, a Kraken's hold let go, and Burnout past
   * the rig's safe time.
   * @param {object} [opts] - { live: this Round is one of a fight's (no downtime spent) }
   */
  async newTurn(actor, { live = false } = {}) {
    const dive = this.dive(actor);
    if (!dive) return null;
    const st = Downtime.state(actor);
    // a Turn that comes round in a fight is a live one, whatever the dive was set to
    const timed = !dive.live && !live && st.active && st.source === "hub";
    if (timed) {
      if (st.left < DIVE_ROUND_MINUTES) {
        await this._card(actor, L("NEONHOME.Dive.OutOfTime", { name: esc(actor.name) }), "fa-solid fa-hourglass-end");
        await this.jackOut(actor, { unsafe: true });
        return null;
      }
      await Downtime.spend(actor, DIVE_ROUND_MINUTES, { label: L("NEONHOME.Dive.TimeLabel", { arch: dive.name }), data: { action: "dive", arch: dive.arch, round: dive.round + 1 } });
    }
    dive.round += 1;
    // the Watchers' NET Actions come back too, less one for each a Vrizzbolt hit last Turn; a Superglue holds on
    dive.turn = { used: 0, total: this.actions(actor, dive), slowed: 0, locked: dive.glued > 0, slid: false, rezzed: [], soul: false, ronin: false, admin: "", searched: [], watch: {}, watchSlow: dive.watchSlowed };
    dive.watchSlowed = {};
    dive.glued = Math.max(0, dive.glued - 1);
    await this._save(actor, dive);
    const clock = this.clock(actor, dive);
    // past the rig's safe time (or diving with no rig at all, on the GM's say-so): Burnout
    if (clock.burning && !RIGS[dive.rig.kind]?.noBurnout) await this._burnout(actor);
    // the last Round of each: leave one for the door
    const warn = [clock.lastSafe ? L("NEONHOME.Dive.LastSafe", { rig: esc(dive.rig.name) }) : "", clock.lastDowntime ? L("NEONHOME.Dive.LastDowntime") : ""].filter(Boolean);
    if (warn.length) await this._card(actor, `<b>${esc(actor.name)}</b>: ${warn.join(" ")}`, "fa-solid fa-hourglass-half");
    return this.dive(actor);
  },

  /** GM: run the dive live (alongside a fight: 3-second Rounds that cost the rig's safe time but no downtime), or back on Dive Time. */
  async setLive(actor, on = true) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    const dive = this.dive(actor);
    if (!dive) throw new RuleBlock(L("NEONHOME.Dive.NotIn", { name: actor.name }));
    dive.live = !!on;
    this._log(dive, L(`NEONHOME.Dive.Live.${on ? "on" : "off"}`, { name: actor.name }));
    await this._save(actor, dive);
    await this._card(actor, L(`NEONHOME.Dive.Live.${on ? "on" : "off"}`, { name: esc(actor.name) }), "fa-solid fa-stopwatch");
  },

  /**
   * Jack Out. Safely (a NET Action; none for a Digital Ghost a Watcher has just found): the
   * architecture resets. Unsafe (ejected, out of range, the rig cut out, the time run out): every
   * Rezzed enemy Black ICE met on the way out hits, in every architecture of a fortress. A Kirama
   * Entry or Advanced Deck makes an unsafe Jack Out a safe one (Item Compendium, Chapter 06).
   */
  async jackOut(actor, { unsafe = false, except = null } = {}) {
    const dive = this.dive(actor);
    if (!dive) return;
    if (!unsafe && dive.turn.locked && !game.user.isGM) throw new RuleBlock(L("NEONHOME.Dive.Locked"));
    if (!unsafe && !dive.ghost) {
      if (!game.user.isGM && dive.turn.used + 1 > dive.turn.total) throw new RuleBlock(L("NEONHOME.Dive.NoActionsOut"));
    }
    // the GM's client records the Control Nodes a Virus of theirs keeps: with no GM on they'd be lost, so that's theirs to choose
    if (!unsafe && !await HeldOps.canKeep(actor, dive)) {
      const go = await Compat.DialogV2.confirm({
        window: { title: L("NEONHOME.Dive.Held.NoGMTitle"), icon: "fa-solid fa-plug-circle-xmark" },
        content: `<p>${L("NEONHOME.Dive.Held.NoGMAsk")}</p>`,
        classes: ["neon-home-dialog"],
        rejectClose: false
      });
      if (!go) return;
    }
    const { deck } = CPR.netrunning(actor);
    const cushioned = unsafe && SAFE_EXIT.test(deck?.name ?? "");
    if (unsafe && !cushioned) {
      // every enemy Black ICE met and still Rezzed hits on the way out (ICE that never noticed a hidden runner doesn't)
      const here = await this._arch(dive);
      // the architectures above as they are now (the GM may have changed them), else the dive's copies
      const live = (l) => {
        try {
          return this.arch(fromUuidSync(l.arch)) ?? l.layout;
        } catch {
          return l.layout;
        }
      };
      const levels = [{ arch: here, floors: dive.floors }, ...dive.above.map((l) => ({ arch: live(l), floors: l.floors }))];
      for (const lvl of levels) {
        const hits = [];
        for (const [key, st] of Object.entries(lvl.floors)) {
          (st.ice ?? []).forEach((it, i) => {
            if (it.active && !it.derezzed && `${key}:${i}` !== except) hits.push([key, i]);
          });
        }
        for (const [key, i] of hits) {
          // only ICE still on its floor: what the GM took out doesn't hit
          const floor = lvl.arch ? floorOf(lvl.arch, key) : null;
          if (floor?.kind === "ice" && floor.ice[i] === lvl.floors[key].ice[i].id) await this.applyIce(actor, key, i, { leaving: true, level: lvl });
        }
      }
    }
    const left = this.dive(actor) ?? dive;
    const mended = unsafe ? "" : await this._phoenix(actor, left);
    // a Virus of theirs in a root node they held: the nodes they hold where it reaches stay theirs (recorded before the dive is gone)
    const kept = await HeldOps.keep(actor, left).catch((err) => {
      console.warn(`${MODULE_ID} | the Control Nodes held at Jack Out couldn't be recorded`, err);
      ui.notifications.warn(L("NEONHOME.Dive.Held.notKept", { why: err.message }));
      return null;
    });
    await actor.unsetFlag(MODULE_ID, DIVE_FLAG);
    await this._rest(actor, left);
    await this._card(actor, L(`NEONHOME.Dive.Out.${cushioned ? "cushioned" : unsafe ? "unsafe" : "safe"}`, { name: esc(actor.name), arch: esc(dive.name), deck: esc(deck?.name ?? "") }) + mended + HeldOps.keptText(actor, kept), "fa-solid fa-plug-circle-xmark");
  },

  /* ---------------------------------------- */
  /*  Data Fortresses                         */
  /* ---------------------------------------- */

  /**
   * The names of every architecture in the Data Fortresses this one is part of, tops first (null:
   * it's in none). Read from the world's items; a player's client also has the dive's own copies.
   */
  _fortressNames(dive, arch) {
    const all = this._fortressArchs(dive, arch);
    const members = fortressMembers(arch.uuid, all);
    return members.length > 1 ? members.map((u) => all.find((a) => a.uuid === u)?.name ?? "?") : null;
  },

  /** Every architecture this client knows: the world's, and the dive's own copies of the ones it has been through. */
  _fortressArchs(dive, arch) {
    const all = this._allArchs();
    for (const l of [...dive.above, ...dive.visited]) if (l.layout && !all.some((a) => a.uuid === l.arch)) all.push({ ...l.layout, name: l.layout.name || l.name, uuid: l.arch });
    if (!all.some((a) => a.uuid === arch.uuid)) all.push(arch);
    return all;
  },

  /** Is this architecture's bottom floor the root of a Data Fortress it's in: the deepest bottom floor (each one, when two are as deep)? */
  _isFortressRoot(dive, arch) {
    if (arch.below.length) return false;
    const all = this._fortressArchs(dive, arch);
    const get = (u) => all.find((a) => a.uuid === u) ?? null;
    return fortressRoots(arch.uuid, all).some((top) => fortressTree(top, get).root.includes(arch.uuid));
  },

  /**
   * Where a runner is in the Data Fortress they're in (null: it's in none): the architecture down
   * their own way (those they went down through this dive, from where they came in) of the
   * fortress's rows, and the floor of its deepest way down (see fortressPlace).
   * @returns {null|{arch: number, archs: number, floor: number|null, floors: number}}
   */
  place(dive, arch) {
    if (!dive || !arch || arch.kind === "board") return null;
    const all = this._fortressArchs(dive, arch);
    const get = (u) => all.find((a) => a.uuid === u) ?? null;
    const path = [...dive.above.map((l) => l.arch), arch.uuid];
    const depth = dive.at ? floorOf(arch, dive.at)?.depth ?? null : null;
    for (const top of fortressRoots(path[0], all)) {
      const p = fortressPlace(top, get, path, depth);
      if (p) return p;
    }
    return null;
  },

  /** What's wrong with a fortress (or a link), said for the GM. */
  _fortressError(f) {
    return L(`NEONHOME.Dive.Fortress.${f.error}`, { n: f.archs?.length ?? 0, floors: f.floors ?? 0 });
  },

  /**
   * GM: put one architecture under another's bottom floor, making or growing a Data Fortress.
   * Refused, with why, when it would break one (save's own checks): itself, a Bulletin Board, a
   * loop, a seventh architecture, more than 60 floors.
   */
  async link(parentUuid, childUuid) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    const all = this._allArchs();
    const f = linkProblem(parentUuid, childUuid, all);
    if (f) throw new RuleBlock(this._fortressError(f));
    const item = await fromUuid(parentUuid);
    const arch = this.arch(item);
    await this.save(item, { ...arch, below: [...arch.below, childUuid] });
  },

  /** GM: take one architecture out from under another (both items stay as they are otherwise). */
  async unlink(parentUuid, childUuid) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    const item = await fromUuid(parentUuid);
    const arch = this.arch(item);
    if (!arch?.below.includes(childUuid)) return;
    await this.save(item, { ...arch, below: arch.below.filter((u) => u !== childUuid) }, { check: false });
  },

  /**
   * GM: take a Data Fortress apart: every architecture in it unlinked from the ones under it. The
   * items stay, each an architecture on its own; nothing is deleted.
   * @returns {string[]} the uuids unlinked
   */
  async dissolve(topUuid) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    const top = this.arch(await fromUuid(topUuid));
    if (!top) throw new RuleBlock(L("NEONHOME.Dive.NoArch"));
    const members = fortress(top, (u) => this.arch(fromUuidSync(u))).archs;
    for (const u of members) {
      const item = await fromUuid(u);
      const arch = this.arch(item);
      if (arch?.below.length) await this.save(item, { ...arch, below: [] }, { check: false });
    }
    return members;
  },

  /**
   * GM: roll a Data Fortress (2 to 6 architectures, one difficulty, a chain or a branch that joins
   * again) with the architecture generator, save each as a NET Architecture item named for the
   * fortress and its row, and link them. Within 60 floors. The architectures under the top are
   * private: they have no address of their own on the open NET.
   * @param {object} opts - { count, shape, difficulty, demon, name }
   * @param {(sides: number) => number} [roll] - the generator's die (tests)
   * @returns {Promise<object>} the top's item
   */
  async buildFortress({ count = 3, shape = "chain", difficulty = "standard", demon = "", name = "" } = {}, roll = undefined) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    const n = Math.floor(Number(count));
    if (!(n >= 2 && n <= FORTRESS.max)) throw new RuleBlock(L("NEONHOME.Dive.Fortress.count"));
    if (shape === "rejoin" && n < 4) throw new RuleBlock(L("NEONHOME.Dive.Fortress.rejoinFew"));
    const diff = DIFFICULTIES[difficulty] ? difficulty : "standard";
    const title = String(name ?? "").trim() || L("NEONHOME.Dive.Fortress.NewName", { difficulty: L(`NEONHOME.Dive.Difficulty.${diff}`) });
    const plan = buildFortress({ count: n, shape, difficulty: diff, demon }, roll);
    const items = [];
    for (const [i, p] of plan.entries()) {
      const member = L("NEONHOME.Dive.Fortress.MemberName", { name: title, level: p.level, side: p.side });
      items.push(await this.create({ name: member }, { ...p.arch, name: member, private: i > 0 }));
    }
    for (const [i, p] of plan.entries()) {
      if (!p.below.length) continue;
      await this.save(items[i], { ...this.arch(items[i]), below: p.below.map((c) => items[c].uuid) });
    }
    return items[0];
  },

  /** The architectures under the one the runner's in, once they stand on its bottom floor with nothing in the way. */
  async deeper(actor) {
    const dive = this.dive(actor);
    if (!dive) return [];
    const arch = await this._arch(dive);
    const here = floorOf(arch, dive.at);
    if (!arch.below.length || !here || here.key !== arch.virus || (this.blocks(dive, here) && !game.user.isGM)) return [];
    return arch.below.map((uuid) => this.arch(fromUuidSync(uuid))).filter((a) => a?.floors.length);
  },

  /**
   * Go down from the bottom floor into the next architecture of a Data Fortress. It costs nothing,
   * but they arrive seen unless they make a new Quiet Jack In there (one NET Action, against its
   * own Demon). What was done above is kept: its ICE still hits on an unsafe Jack Out. An
   * architecture already run this dive and gone back up out of is found as it was left (its
   * Passwords open, its ICE as hurt as it was, its Files taken): only Jacking Out resets it.
   */
  async descend(actor, archUuid, { quiet = false, event = null } = {}) {
    const dive = this.dive(actor);
    if (!dive) throw new RuleBlock(L("NEONHOME.Dive.NotIn", { name: actor.name }));
    const next = (await this.deeper(actor)).find((a) => a.uuid === archUuid);
    if (!next) throw new RuleBlock(L("NEONHOME.Dive.Fortress.notHere"));
    if (dive.turn.locked && !game.user.isGM) throw new RuleBlock(L("NEONHOME.Dive.Locked"));
    // the fortress's overseer already knows them: no hiding from it here, so no Quiet Jack In
    const known = this._knownIn(dive, next);
    if (quiet && known) throw new RuleBlock(L("NEONHOME.Dive.Watch.noQuiet", { fortress: known.name, who: known.by }));
    const from = await this._arch(dive);
    const kept = dive.visited.find((l) => l.arch === next.uuid) ?? null;
    dive.above = [...dive.above, normalizeLevel({ ...dive, layout: dive.layout ?? from })];
    dive.visited = dive.visited.filter((l) => l.arch !== next.uuid);
    // they come in at the top, seen until a Quiet Jack In says otherwise
    Object.assign(dive, normalizeLevel({ ...(kept ?? {}), arch: next.uuid, name: next.name, at: null, stealth: "seen", layout: next }));
    dive.demon = kept?.demon ?? (next.demon ? { rez: DEMONS[next.demon.type].rez, derezzed: false } : null);
    const holding = HeldOps.restore(actor, dive, next);
    let html = "";
    let check = "";
    let verdict = L("NEONHOME.Dive.Fortress.down", { name: esc(actor.name), arch: esc(next.name), from: esc(from.name) });
    if (holding.length) verdict += ` ${L("NEONHOME.Dive.Held.restored", { floors: holding.join(", ") })}`;
    let rolls = [];
    if (quiet) {
      this._spend(dive, 1);
      const q = await this._quiet(actor, dive, next, event);
      if (!q) return null;
      ({ html, check, rolls } = q);
      verdict += ` ${q.verdict}`;
    } else if (known) {
      this._arriveKnown(dive, known);
      verdict += ` ${L("NEONHOME.Dive.Watch.arriveKnown", { name: esc(actor.name), fortress: esc(known.name), who: esc(known.by) })}`;
    }
    this._log(dive, verdict);
    await this._save(actor, dive);
    await ChatMessage.create({ content: `${html}${HomeOps._card("fa-solid fa-layer-group", check + verdict)}`, speaker: ChatMessage.getSpeaker({ actor }), rolls });
    return this.dive(actor);
  },

  /** Back up from the top of an architecture into the one above it in the fortress, onto its bottom floor. */
  async ascend(actor) {
    const dive = this.dive(actor);
    if (!dive) throw new RuleBlock(L("NEONHOME.Dive.NotIn", { name: actor.name }));
    if (!dive.above.length || dive.at) throw new RuleBlock(L("NEONHOME.Dive.Fortress.notTop"));
    const up = dive.above.at(-1);
    // the one left is kept as it is, should they come back down this dive
    dive.visited = [...dive.visited.filter((l) => l.arch !== dive.arch), normalizeLevel(dive)];
    dive.above = dive.above.slice(0, -1);
    Object.assign(dive, up);
    // the overseer has seen them since they left it: they're known up there too now
    const upArch = up.layout ? { ...up.layout, name: up.layout.name || up.name, uuid: up.arch } : await this._arch(dive);
    const known = this._knownIn(dive, upArch);
    if (known) this._arriveKnown(dive, known);
    this._log(dive, L("NEONHOME.Dive.Fortress.up", { arch: up.name }));
    await this._save(actor, dive);
    return this.dive(actor);
  },

  /* ---------------------------------------- */
  /*  Inscribe and Track                      */
  /* ---------------------------------------- */

  /** The portals cut into an architecture, by whoever cut them: [{ arch, floor, passkey, by, at }]. */
  portals(archUuid) {
    const out = [];
    for (const a of game.actors?.filter?.((x) => x.type === "character") ?? []) {
      const list = a.getFlag?.(MODULE_ID, PORTALS_FLAG);
      for (const x of Array.isArray(list) ? list : []) if (x?.arch === archUuid && x.passkey) out.push({ ...x, by: a.name, owner: a.id });
    }
    // the GM's own, cut on the architecture itself
    let target = null;
    try {
      target = this.arch(fromUuidSync(archUuid));
    } catch {
      target = null;
    }
    for (const p of target?.kind === "board" ? [] : target?.portals ?? []) {
      out.push({ arch: archUuid, archName: target.name, floor: p.floor, passkey: p.passkey, at: p.at, by: p.label || L("NEONHOME.Dive.Portal.gmBy"), owner: null, gm: true, id: p.id, label: p.label, close: p.close });
    }
    // and the GM's keys sold as passkeys on a Bulletin Board: each opens onto the floor its offer
    // names (an offer that sells one of the GM's portals is that portal, listed above)
    for (const b of this._allArchs()) {
      if (b.kind !== "board") continue;
      for (const o of b.board.offers) {
        if (o.kind !== "passkey" || o.arch !== archUuid || !o.passkey || o.portal) continue;
        if (!target || target.kind === "board") continue;
        out.push({ arch: archUuid, archName: target.name, floor: floorFor(target, o.floor), passkey: o.passkey, at: 0, by: b.name, owner: null, board: b.uuid, offer: o.id });
      }
    }
    return out;
  },

  /** A 24-hour lockout still running (world time): a failed Inscribe in an architecture, a lost Track of a runner. */
  _lockedOut(actor, kind, id) {
    return (Number(actor.getFlag?.(MODULE_ID, LOCKS_FLAG)?.[kind]?.[flagKey(id)]) || 0) > now();
  },

  async _lockOut(actor, kind, id) {
    const all = foundry.utils.deepClone(actor.getFlag(MODULE_ID, LOCKS_FLAG) ?? {});
    // the ones that have run out go
    for (const k of Object.keys(all)) for (const [i, until] of Object.entries(all[k] ?? {})) if ((Number(until) || 0) <= now()) delete all[k][i];
    (all[kind] ??= {})[flagKey(id)] = now() + LOCKOUT_SECONDS;
    await setFlagWhole(actor, LOCKS_FLAG, all);
  },

  /**
   * Inscribe: on a floor with an access point, or the bottom floor, cut a portal (the GM sets the
   * DV). It has a passkey; anyone with it can Jack In straight onto that floor. A failure locks
   * Inscribing in that architecture for 24 hours. A Rezzed Hyperfocus: +2.
   * @param {object} opts - { dv: the GM's DV (default: the architecture's), event }
   */
  async inscribe(actor, { dv = null, event = null } = {}) {
    const dive = this.dive(actor);
    if (!dive) throw new RuleBlock(L("NEONHOME.Dive.NotIn", { name: actor.name }));
    const arch = await this._arch(dive);
    const here = floorOf(arch, dive.at);
    if ((!here || !(here.access || here.key === arch.virus)) && !game.user.isGM) throw new RuleBlock(L("NEONHOME.Dive.Need.inscribe"));
    if (!here) throw new RuleBlock(L("NEONHOME.Dive.Need.inscribe"));
    if (this._lockedOut(actor, "inscribe", arch.uuid) && !game.user.isGM) throw new RuleBlock(L("NEONHOME.Dive.InscribeLocked"));
    this._spend(dive, 1);
    const mods = this.gear(actor).hyperfocus ? [{ value: 2, source: "Hyperfocus" }] : [];
    const me = await this._roll(actor, dive, { ability: "inscribe", title: L("NEONHOME.Dive.Act.inscribe"), event, mods });
    if (!me) {
      dive.turn.used -= 1;
      return null;
    }
    const target = Number(dv) || DIFFICULTIES[arch.difficulty].dv;
    const ok = me.total > target;
    let passkey = "";
    if (ok) {
      passkey = newPasskey(this.portals(arch.uuid).map((x) => x.passkey));
      const mine = actor.getFlag(MODULE_ID, PORTALS_FLAG);
      await actor.setFlag(MODULE_ID, PORTALS_FLAG, [...(Array.isArray(mine) ? mine : []), { arch: arch.uuid, archName: arch.name, floor: here.key, passkey, at: now() }]);
    } else await this._lockOut(actor, "inscribe", arch.uuid);
    const verdict = L(`NEONHOME.Dive.Result.inscribe.${ok ? "ok" : "fail"}`, { name: esc(actor.name), dv: target, floor: here.depth, passkey });
    // the passkey is the runner's to keep: the log and the public card don't carry it
    this._log(dive, L(`NEONHOME.Dive.Result.inscribe.${ok ? "ok" : "fail"}`, { name: actor.name, dv: target, floor: here.depth, passkey: "…" }));
    await this._save(actor, dive);
    await ChatMessage.create({
      content: `${me.html}${HomeOps._card("fa-solid fa-dungeon", this._check(L("NEONHOME.Dive.Act.inscribe"), me.total, `DV${target}`, ok) + verdict)}`,
      speaker: ChatMessage.getSpeaker({ actor }), whisper: this._private(actor)
    });
    return { ok, total: me.total, passkey };
  },

  /**
   * Someone else's portal on this floor (in a Wayfinder Familiar: any portal in the architecture):
   * an Interface Check against the GM's DV tells where it goes; a Wayfinder reads its passkey too.
   */
  async readPortal(actor, { dv = null, event = null } = {}) {
    const dive = this.dive(actor);
    if (!dive) throw new RuleBlock(L("NEONHOME.Dive.NotIn", { name: actor.name }));
    const arch = await this._arch(dive);
    const wayfinder = !!RIGS[dive.rig.kind]?.wayfinder;
    const found = this.portals(arch.uuid).filter((x) => x.owner !== actor.id && floorOf(arch, x.floor) && (wayfinder || x.floor === dive.at));
    if (!found.length) throw new RuleBlock(L("NEONHOME.Dive.Need.portal"));
    this._spend(dive, 1);
    const mods = this.gear(actor).hyperfocus ? [{ value: 2, source: "Hyperfocus" }] : [];
    const me = await this._roll(actor, dive, { ability: "inscribe", title: L("NEONHOME.Dive.Act.inscribe"), event, mods });
    if (!me) {
      dive.turn.used -= 1;
      return null;
    }
    const target = Number(dv) || DIFFICULTIES[arch.difficulty].dv;
    const ok = me.total > target;
    const lines = ok ? found.map((x) => L(`NEONHOME.Dive.Result.portal.${wayfinder ? "key" : "where"}`, { floor: floorOf(arch, x.floor).depth, by: esc(x.by), passkey: x.passkey })) : [];
    const verdict = ok ? L("NEONHOME.Dive.Result.portal.ok", { name: esc(actor.name) }) + ` ${lines.join(" ")}` : L("NEONHOME.Dive.Result.portal.fail", { name: esc(actor.name), dv: target });
    await this._save(actor, dive);
    await ChatMessage.create({
      content: `${me.html}${HomeOps._card("fa-solid fa-dungeon", this._check(L("NEONHOME.Dive.Act.inscribe"), me.total, `DV${target}`, ok) + verdict)}`,
      speaker: ChatMessage.getSpeaker({ actor }), whisper: this._private(actor)
    });
    return { ok, portals: ok ? found.map((x) => ({ floor: x.floor, passkey: wayfinder ? x.passkey : null })) : [] };
  },

  /** GM: close a portal (they don't last: big systems hunt for them), whoever cut it; into one architecture only, when it's named. */
  async closePortal(passkey, archUuid = null) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    return this._closeKey(passkey, { by: game.user.name, arch: archUuid });
  },

  /**
   * Close a portal on the GM's client, wherever it's kept: a character's Inscribed one (off their
   * list), one of the GM's own (off its architecture), a key the GM sold on a board (the offer
   * stays, who took it with it, but its key opens nothing). The passkey is noted on the
   * architecture it opened into, so anyone who tries it again is told it's closed.
   * @returns {Promise<number>} how many were closed
   */
  async _closeKey(passkey, { by = "", arch: only = null } = {}) {
    const key = String(passkey ?? "").trim().toUpperCase();
    if (!key) return 0;
    let n = 0;
    const into = new Set();
    const hit = (x) => x?.passkey === key && (!only || x.arch === only);
    for (const a of game.actors?.filter?.((x) => x.type === "character") ?? []) {
      const list = a.getFlag?.(MODULE_ID, PORTALS_FLAG);
      if (!Array.isArray(list) || !list.some(hit)) continue;
      for (const x of list) if (hit(x)) into.add(x.arch);
      n += list.filter(hit).length;
      await a.setFlag(MODULE_ID, PORTALS_FLAG, list.filter((x) => !hit(x)));
    }
    const items = game.items?.filter?.((i) => i.type === "netarch") ?? [];
    const sold = (o) => o.kind === "passkey" && hit(o) && !o.portal && this.arch(fromUuidSync(o.arch))?.kind !== "board";
    for (const item of items) {
      const b = this.arch(item);
      if (b?.kind !== "board" || !b.board.offers.some(sold)) continue;
      const offers = b.board.offers.map((o) => {
        if (!sold(o)) return o;
        into.add(o.arch);
        n += 1;
        return { ...o, passkey: "" };
      });
      await this._write(item, normalizeArch({ ...b, board: { ...b.board, offers } }));
    }
    for (const item of items) {
      const a = this.arch(item);
      if (!a || a.kind === "board" || (only && a.uuid !== only)) continue;
      const mine = a.portals.some((p) => p.passkey === key);
      if (!mine && !into.has(a.uuid)) continue;
      if (mine) n += 1;
      await this._write(item, normalizeArch({ ...a, portals: a.portals.filter((p) => p.passkey !== key), closed: [...a.closed.filter((c) => c.passkey !== key), { passkey: key, at: now(), by: String(by ?? "") }] }));
    }
    return n;
  },

  /** Who a card is for when the other side mustn't know: the GMs and the runner's own players. */
  _private(actor) {
    return game.users?.filter?.((u) => u.isGM || actor.testUserPermission?.(u, "OWNER"))?.map?.((u) => u.id) ?? [];
  },

  /** The runners someone could Track now: under in the same architecture, or anywhere from a Netrunning Chair. */
  trackable(actor) {
    const dive = this.dive(actor);
    if (!dive) return [];
    const chair = !!dive.rig.kind && !RIGS[dive.rig.kind].bath;
    return (game.actors?.filter?.((a) => a.type === "character" && a.id !== actor.id) ?? []).filter((a) => {
      const d = this.dive(a);
      return d && (chair || d.arch === dive.arch);
    });
  },

  /** The Tracks a runner holds that still stand: not run out (a week; a Bounty Hunter Lounger keeps them), and the same deck. */
  tracks(actor) {
    const list = actor?.getFlag?.(MODULE_ID, TRACKS_FLAG);
    return (Array.isArray(list) ? list : []).filter((t) => {
      if (t.until !== null && (Number(t.until) || 0) <= now()) return false;
      const target = fromUuidSync(t.target);
      return !!target && (!t.deck || !!target.items?.get?.(t.deck));
    });
  },

  /**
   * Track (Pathfinder): find another runner who's online. Their Pathfinder Check against the
   * other's Cloak Check; win and they have that deck's position for a week, and the other doesn't
   * know. Lose, and that runner can't be tried again for 24 hours. A Bounty Hunter Lounger: +1,
   * and the Track is kept; a Digital Ghost is Tracked at −2.
   */
  async track(actor, targetId, { event = null } = {}) {
    const dive = this.dive(actor);
    if (!dive) throw new RuleBlock(L("NEONHOME.Dive.NotIn", { name: actor.name }));
    const target = this.trackable(actor).find((a) => a.id === targetId);
    if (!target) throw new RuleBlock(L("NEONHOME.Dive.Need.track"));
    if (this._lockedOut(actor, "track", target.uuid) && !game.user.isGM) throw new RuleBlock(L("NEONHOME.Dive.TrackLocked", { target: target.name }));
    const theirs = this.dive(target);
    this._spend(dive, 1);
    const rig = RIGS[dive.rig.kind] ?? {};
    const mods = [];
    if (rig.track) mods.push({ value: rig.track, source: dive.rig.name });
    const hidden = RIGS[theirs.rig.kind]?.tracked ?? 0;
    if (hidden) mods.push({ value: -hidden, source: theirs.rig.name });
    const me = await this._roll(actor, dive, { ability: "pathfinder", event, mods });
    if (!me) {
      dive.turn.used -= 1;
      return null;
    }
    // their Cloak: what they've already rolled to hide their traces, else rolled for them now (they don't know)
    const them = theirs.cloak !== null ? { total: theirs.cloak } : await roll(`1d10 + ${this.iface(target, theirs)}`);
    const ok = me.total > them.total;
    if (ok) {
      const mine = actor.getFlag(MODULE_ID, TRACKS_FLAG);
      const kept = (Array.isArray(mine) ? mine : []).filter((t) => t.target !== target.uuid);
      await actor.setFlag(MODULE_ID, TRACKS_FLAG, [...kept, { target: target.uuid, name: target.name, deck: CPR.netrunning(target).deck?.id ?? "", at: now(), until: rig.track ? null : now() + TRACK_SECONDS }]);
    } else await this._lockOut(actor, "track", target.uuid);
    const verdict = L(`NEONHOME.Dive.Result.track.${ok ? (rig.track ? "kept" : "ok") : "fail"}`, { name: esc(actor.name), target: esc(target.name) });
    this._log(dive, verdict);
    await this._save(actor, dive);
    // (no dice in the message: a whisper with dice tells everyone that someone rolled, and the target doesn't know)
    await ChatMessage.create({
      content: `${me.html}${HomeOps._card("fa-solid fa-crosshairs", this._check(L("NEONHOME.Dive.Act.track"), me.total, L("NEONHOME.Dive.Check.their", { who: esc(target.name), total: them.result ? shown(them) : them.total }), ok) + verdict)}`,
      speaker: ChatMessage.getSpeaker({ actor }), whisper: this._private(actor)
    });
    return { ok, total: me.total };
  },

  /* ---------------------------------------- */
  /*  Decks                                   */
  /* ---------------------------------------- */

  /** The other decks a runner could switch to under: only in a rig that runs more than one. */
  spareDecks(actor) {
    const dive = this.dive(actor);
    const { deck } = CPR.netrunning(actor);
    if (!dive || (rigOf(dive.rig.kind)?.decks ?? 1) < 2) return [];
    return actor.items.filter((i) => i.type === "cyberdeck" && i.id !== deck?.id);
  },

  /**
   * Switch decks under. It's a Meat Action, and the only Meat Action under is Jack Out: so only
   * in a Messiah Black, where it's a NET Action (the GM can do it for any rig that runs two).
   */
  async switchDeck(actor, deckId) {
    const dive = this.dive(actor);
    if (!dive) throw new RuleBlock(L("NEONHOME.Dive.NotIn", { name: actor.name }));
    const next = this.spareDecks(actor).find((i) => i.id === deckId);
    if (!next) throw new RuleBlock(L("NEONHOME.Error.NotFound"));
    if (!RIGS[dive.rig.kind]?.deckSwitch && !game.user.isGM) throw new RuleBlock(L("NEONHOME.Dive.Need.deckSwitch"));
    if (RIGS[dive.rig.kind]?.deckSwitch) this._spend(dive, 1);
    const { deck } = CPR.netrunning(actor);
    if (deck) await CPR.setEquipped(actor, deck, "carried");
    await CPR.setEquipped(actor, next, "equipped");
    dive.turn.total = Math.max(dive.turn.used, this.actions(actor, dive));
    const verdict = L("NEONHOME.Dive.Switched", { name: esc(actor.name), deck: esc(next.name) });
    this._log(dive, verdict);
    await this._save(actor, dive);
    await this._card(actor, verdict, "fa-solid fa-microchip");
    return { ok: true };
  },

  /** World time moved: Black ICE effects that ran their hour come off. */
  async expire() {
    const t = now();
    for (const a of game.actors?.filter?.((x) => x.type === "character") ?? []) {
      const gone = a.effects?.filter?.((e) => Number(e.getFlag?.(MODULE_ID, DIVE_EXPIRES)) && Number(e.getFlag(MODULE_ID, DIVE_EXPIRES)) <= t).map((e) => e.id) ?? [];
      if (gone.length) await a.deleteEmbeddedDocuments("ActiveEffect", gone);
    }
  },

  /** For display: the floors of an architecture this runner knows about (the GM: all). */
  known(dive, arch, gm = false) {
    return arch.floors.map((f) => ({ f, seen: gm || dive?.seen.includes(f.key), mapped: dive?.mapped.includes(f.key) }));
  },

  pathTo
};
