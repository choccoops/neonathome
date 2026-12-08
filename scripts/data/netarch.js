/**
 * The Deep Dive (Cyberpunk: The Unification Era, Core Rules Chapter 10, Part 2): Black ICE and
 * Demons, rigs, NET Architectures and the GM's generator (Building an Architecture). Pure: no
 * Foundry calls; dice come in as a function so the generator can be tested.
 */
import { int } from "./util.js";

/* ------------------------------------------ */
/*  Black ICE and Demons                      */
/* ------------------------------------------ */

/**
 * Black ICE (CORE p.201-207; Chapter 10's table). kind: what its Effect does, for the dive:
 * brain (damage to the runner's HP), program (damage to a random Rezzed Program), or what else.
 */
export const BLACK_ICE = {
  asp: { name: "Asp", cls: "antiPersonnel", per: 4, spd: 6, atk: 2, def: 2, rez: 15, effect: "Destroys one random program on your deck.", destroyProgram: true },
  giant: { name: "Giant", cls: "antiPersonnel", per: 2, spd: 2, atk: 8, def: 4, rez: 25, effect: "3d6 brain; unsafe Jack Out through every other Rezzed ICE.", brain: "3d6", ejects: true },
  hellhound: { name: "Hellhound", cls: "antiPersonnel", per: 6, spd: 6, atk: 6, def: 2, rez: 20, effect: "2d6 brain; deck and clothes On Fire (2/Turn).", brain: "2d6", fire: true },
  kraken: { name: "Kraken", cls: "antiPersonnel", per: 6, spd: 2, atk: 8, def: 4, rez: 30, effect: "3d6 brain; no going deeper or safe Jack Out until your next Turn ends.", brain: "3d6", locks: true },
  liche: { name: "Liche", cls: "antiPersonnel", per: 8, spd: 2, atk: 6, def: 2, rez: 25, effect: "INT, REF, DEX −1d6 for an hour.", stats: ["int", "ref", "dex"] },
  raven: { name: "Raven", cls: "antiPersonnel", per: 6, spd: 4, atk: 4, def: 2, rez: 15, effect: "Derezz a random Defender, then 1d6 brain.", brain: "1d6", derezDefender: true },
  scorpion: { name: "Scorpion", cls: "antiPersonnel", per: 2, spd: 6, atk: 2, def: 2, rez: 15, effect: "MOVE −1d6 for an hour.", stats: ["move"] },
  skunk: { name: "Skunk", cls: "antiPersonnel", per: 2, spd: 4, atk: 4, def: 2, rez: 10, effect: "−2 to Slide until Derezzed. Stacks.", slidePenalty: 2 },
  wisp: { name: "Wisp", cls: "antiPersonnel", per: 4, spd: 4, atk: 4, def: 2, rez: 15, effect: "1d6 brain; −1 NET Action next Turn.", brain: "1d6", slows: true },
  dragon: { name: "Dragon", cls: "antiProgram", per: 6, spd: 4, atk: 6, def: 6, rez: 30, effect: "6d6 to a program; Destroyed instead of Derezzed.", program: "6d6" },
  killer: { name: "Killer", cls: "antiProgram", per: 4, spd: 8, atk: 6, def: 2, rez: 20, effect: "4d6 to a program; Destroyed instead of Derezzed.", program: "4d6" },
  sabertooth: { name: "Sabertooth", cls: "antiProgram", per: 8, spd: 6, atk: 6, def: 2, rez: 25, effect: "6d6 to a program; Destroyed instead of Derezzed.", program: "6d6" }
};
export const ICE_IDS = Object.keys(BLACK_ICE);

/** Demons: they run the place (always aware; win every Speed contest; can't be Slid from). */
export const DEMONS = {
  imp: { name: "Imp", rez: 15, iface: 3, net: 2, combat: 14 },
  efreet: { name: "Efreet", rez: 25, iface: 4, net: 3, combat: 14 },
  balron: { name: "Balron", rez: 30, iface: 7, net: 4, combat: 14 }
};

/* ------------------------------------------ */
/*  Rigs and the dive                         */
/* ------------------------------------------ */

/** One Round of a Deep Dive is ten minutes of the world outside (Dive Time): six to the hour. */
export const DIVE_ROUND_MINUTES = 10;

/** A chair takes a minute to set up; an Ice Bath ten, and 50eb of ice a dive. */
const CHAIR_SETUP = 1;
export const ICE_EB = 50;

/**
 * Dive Rigs (Chapter 10; the catalogue is the Item Compendium's): Range (how many range bands out
 * it reaches cleanly), minutes of safe time (null: indefinitely), extra Hardware slots, decks it
 * runs, minutes to set up, and its special, as what the dive does with it:
 *  bath (on site or within its Range only), track (+n to Track; a Track kept past the week),
 *  speedheal, admin, ghost and tracked (−n to anyone Tracking them), soulEater, paladin, wayfinder,
 *  ronin, deckSwitch, iface (+n to Interface Checks), noBurnout, mobile (also a Mercurius Cyberchair,
 *  which stops by itself when its pilot Jacks In: Item Compendium, Chapter 06; nothing else of that is automated).
 * The keys are Neon Hub's ids for them (its items' diveRig.special).
 */
export const RIGS = {
  iceBath: { name: "Ice Bath", range: 0, minutes: 60, slots: 0, decks: 1, setup: 10, bath: true },
  ntechBasic: { name: "Ntech Basic Netrunner Chair", range: 1, minutes: 180, slots: 0, decks: 1 },
  chromeSurfer: { name: "Chrome Surfer One Seater", range: 2, minutes: 360, slots: 1, decks: 2 },
  turboMagnum: { name: "Turbo Magnum Mobility Chair", range: 2, minutes: 240, slots: 1, decks: 1, mobile: true },
  bountyHunter: { name: "Bounty Hunter Lounger", range: 3, minutes: 360, slots: 0, decks: 1, track: 1 },
  safetySeat: { name: "Safety Seat RED", range: 2, minutes: 480, slots: 1, decks: 1, speedheal: true },
  sysAdmin: { name: "System Admin's Secret", range: 0, minutes: 720, slots: 3, decks: 2, admin: true },
  digitalGhost: { name: "Digital Ghost", range: 2, minutes: 480, slots: 0, decks: 2, ghost: true, tracked: 2 },
  soulEater: { name: "Soul Eater Seat", range: 3, minutes: 480, slots: 1, decks: 2, soulEater: true },
  paladin: { name: "Paladin Defensive Model", range: 2, minutes: 600, slots: 2, decks: 1, paladin: true },
  wayfinder: { name: "Wayfinder Familiar", range: 3, minutes: 600, slots: 1, decks: 1, wayfinder: true },
  musashi: { name: "Musashi Ronin", range: 3, minutes: 600, slots: 2, decks: 2, ronin: true },
  worldStrider: { name: "World Strider Premium", range: 5, minutes: 720, slots: 1, decks: 2 },
  messiahBlack: { name: "Messiah Black", range: 4, minutes: 1440, slots: 2, decks: 3, deckSwitch: true },
  cradle: { name: "Immersion Cradle", range: 5, minutes: null, slots: 3, decks: 3, iface: 1, noBurnout: true }
};
export const RIG_KEYS = Object.keys(RIGS);

/**
 * Rigs from before the catalogue: the one "Netrunning Chair" (kind "chair") dives as a Chrome Surfer
 * One Seater; the Ice Bath and the Immersion Cradle are themselves.
 */
const OLD_RIGS = { chair: "chromeSurfer", netrunningchair: "chromeSurfer", messiah: "messiahBlack" };
const slugOf = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");

/** A rig's key from a key, an old kind, or an item's name; null when it isn't one. */
export function rigKey(v) {
  if (RIGS[v]) return v;
  const s = slugOf(v);
  if (!s) return null;
  if (OLD_RIGS[s]) return OLD_RIGS[s];
  return RIG_KEYS.find((k) => slugOf(k) === s || slugOf(RIGS[k].name) === s) ?? null;
}

/**
 * A rig as a dive uses it: the catalogue's numbers for its key, or the ones given (an item's own,
 * a Headquarters' bay).
 * @param {string} key - a key of RIGS
 * @param {object} [over] - { name, range, minutes (null: indefinite), slots, decks, setup }
 */
export function rigOf(key, over = {}) {
  const k = rigKey(key);
  if (!k) return null;
  const base = RIGS[k];
  const minutes = over.minutes === null ? null : over.minutes === undefined ? base.minutes : int(over.minutes, 0);
  return {
    key: k,
    name: String(over.name ?? base.name),
    range: int(over.range ?? base.range, 0, 5),
    minutes,
    rounds: minutes === null ? null : Math.floor(minutes / DIVE_ROUND_MINUTES),
    slots: int(over.slots ?? base.slots, 0, 9),
    decks: int(over.decks ?? base.decks, 1, 9),
    setup: int(over.setup ?? base.setup ?? CHAIR_SETUP, 0)
  };
}

/* ------------------------------------------ */
/*  The Wider NET                             */
/* ------------------------------------------ */

/** Range bands, from the runner's body to the target: 0 their district ... 5 anywhere on Earth. */
export const BANDS = [0, 1, 2, 3, 4, 5];

/** Interface a remote dive takes; and the brain damage for going too deep. */
export const REMOTE_INTERFACE = 3;
export const TOO_DEEP = "3d6";

/**
 * What distance does to a dive (The Wider NET). On site (band null) there's none. Remote: each band
 * past the rig's Range (a Long Distance Link or a Headquarters' line adds 1, not both) is −1
 * Interface (a Professional Link forgives the first); Interface 0 or less that way, or any remote
 * dive under Interface 3, and the current takes them. Every hit to HP is +1 a band.
 * @param {object} o - { rank, range, band: null|0-5, link: +1 Range, pro: forgives a band }
 * @returns {{remote, band, reach, over, pull, iface, drowned, noise}}
 */
export function reach({ rank = 0, range = 0, band = null, link = false, pro = false } = {}) {
  if (band === null || band === undefined || band === "" || band === "site") return { remote: false, band: null, reach: int(range), over: 0, pull: 0, iface: int(rank), drowned: false, noise: 0 };
  const b = int(band, 0, 5);
  const r = int(range, 0, 5) + (link ? 1 : 0);
  const over = Math.max(0, b - r);
  const pull = Math.max(0, over - (pro ? 1 : 0));
  const iface = int(rank) - pull;
  return { remote: true, band: b, reach: r, over, pull, iface, drowned: int(rank) < REMOTE_INTERFACE || iface <= 0, noise: b };
}

/** Finding a place on the open NET with no address: the Pathfinder DV. */
export const FIND_DV = { public: 3, wellKnown: 6, obscure: 9, hidden: 12 };

/** How hard a place is to find: the keys of FIND_DV. */
export const FIND_KEYS = Object.keys(FIND_DV);

/**
 * Paydata (1d6): what an unlabelled Data Cache turns out to hold, and roughly what it's worth in
 * eb (null: nobody can say). The names and what each is are the module's own words (lang/en.json,
 * NEONHOME.Dive.Paydata); the compendium's RollTable is written from this (tools/gen-dive-tables.mjs).
 */
export const PAYDATA = [
  { key: "blueprints", worth: 500 },
  { key: "manifest", worth: 100 },
  { key: "bank", worth: 500 },
  { key: "database", worth: 100 },
  { key: "greyOps", worth: 1000 },
  { key: "redacted", worth: null }
];

/** The Paydata row for a d6. */
export const paydataFor = (n) => PAYDATA[int(n, 1, PAYDATA.length) - 1];

/** A Data Fortress: two to six architectures chained, no more than 60 floors top to bottom. */
export const FORTRESS = { max: 6, floors: 60 };

/** How long a Track holds, and how long a lost Track or a failed Inscribe locks out: world seconds. */
export const TRACK_SECONDS = 7 * 86400;
export const LOCKOUT_SECONDS = 86400;

/** NET Actions a Turn: by Interface (2 / 3 / 4 / 5), +1 under full immersion, +1 with a Hummingbird deck. None at Interface 0. */
export function netActions(rank, { immersed = true, hummingbird = false, slowed = 0 } = {}) {
  if (rank <= 0) return 0;
  const base = rank >= 10 ? 5 : rank >= 7 ? 4 : rank >= 4 ? 3 : 2;
  return Math.max(0, base + (immersed ? 1 : 0) + (hummingbird ? 1 : 0) - int(slowed));
}

/* ------------------------------------------ */
/*  Architectures                             */
/* ------------------------------------------ */

/** Difficulty: the DVs on its floors, and the Interface it's fair for (a step below might not make it). */
export const DIFFICULTIES = {
  basic: { dv: 6, iface: 2 },
  standard: { dv: 8, iface: 4 },
  uncommon: { dv: 10, iface: 6 },
  advanced: { dv: 12, iface: 8 }
};
export const DIFFICULTY_KEYS = Object.keys(DIFFICULTIES);

/** What a floor can be. A Data Cache: sealed until it's Eye-Dee'd, then it gives up a datashard, once. */
export const FLOOR_KINDS = ["password", "file", "node", "cache", "ice", "empty"];

/** The DV to crack a Data Cache: its own when the GM set one, else the architecture's difficulty. */
export const cacheDv = (arch, floor) => (floor?.dv === null || floor?.dv === undefined ? DIFFICULTIES[arch?.difficulty]?.dv ?? DIFFICULTIES.standard.dv : floor.dv);

/** What an architecture is: one to run floor by floor, or a Bulletin Board (a place to be, no floors). */
export const ARCH_KINDS = ["arch", "board"];

/** What a Bulletin Board can have on offer. */
export const OFFER_KINDS = ["address", "passkey", "rumor", "file"];

const text = (v, max = 2000) => String(v ?? "").slice(0, max);
const rid = () => Math.random().toString(36).slice(2, 10);

/**
 * A Bulletin Board as stored (on its architecture): its theme, how hard it is to find, how far out
 * it is, a passkey for the door (""; none), what's been posted, the regulars, and what's on offer.
 * Anything missing or odd in a stored one is filled in, never thrown at.
 */
export function normalizeBoard(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const list = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
  return {
    theme: text(r.theme, 400),
    access: FIND_DV[r.access] !== undefined ? r.access : "public",
    band: int(r.band, 0, 5),
    passkey: text(r.passkey, 24).trim().toUpperCase(),
    posts: list(r.posts).map((p) => ({
      id: text(p.id || rid(), 24), by: text(p.by, 80), actor: text(p.actor, 120), text: text(p.text), at: Number(p.at) || 0, pinned: !!p.pinned, hidden: !!p.hidden, gm: !!p.gm
    })).slice(-200),
    regulars: list(r.regulars).map((n) => ({ id: text(n.id || rid(), 24), name: text(n.name, 80), line: text(n.line, 400), iface: int(n.iface ?? 4, 0, 10) })).slice(0, 40),
    offers: list(r.offers).map((o) => ({
      id: text(o.id || rid(), 24),
      kind: OFFER_KINDS.includes(o.kind) ? o.kind : "rumor",
      label: text(o.label, 120),
      text: text(o.text),
      price: int(o.price, 0),
      // an address or a passkey: the architecture it's for; a passkey: the key itself; a file: the item (a datashard) it holds
      arch: text(o.arch, 120),
      passkey: text(o.passkey, 24).trim().toUpperCase(),
      // a passkey into an architecture: the floor its portal opens on (a key or a depth; "": the bottom floor)
      floor: text(o.floor, 8).trim().toLowerCase(),
      // a passkey: one of the GM's portals on the architecture (its id), sold in place of a key of the offer's own
      portal: text(o.portal, 24),
      shard: text(o.shard, 160),
      taken: list(o.taken).map((t) => ({ actor: text(t.actor, 120), name: text(t.name, 80), at: Number(t.at) || 0 }))
    })).slice(0, 60)
  };
}

/** A runner's known addresses as stored (an actor flag): [{ arch, name, passkey, from, at }], one per architecture. */
export function normalizeAddresses(raw) {
  const out = [];
  for (const a of Array.isArray(raw) ? raw : []) {
    if (!a || typeof a !== "object" || !a.arch || out.some((x) => x.arch === String(a.arch))) continue;
    out.push({ arch: String(a.arch), name: text(a.name, 120), passkey: text(a.passkey, 24).trim().toUpperCase(), from: text(a.from, 120), at: Number(a.at) || 0 });
  }
  return out;
}

const P = (dv) => ({ kind: "password", dv });
const F = (dv) => ({ kind: "file", dv });
const N = (dv) => ({ kind: "node", dv });
const I = (...ice) => ({ kind: "ice", ice });

/** Lobby (1d6): floors 1 and 2. */
export const LOBBY = [F(6), P(6), P(8), I("skunk"), I("wisp"), I("killer")];

/** Architecture Body (3d6, results 3-18), by difficulty. */
export const BODY = {
  basic: [I("hellhound"), I("sabertooth"), I("raven", "raven"), I("hellhound"), I("wisp"), I("raven"), P(6), F(6), N(6), P(6), I("skunk"), I("asp"), I("scorpion"), I("killer", "skunk"), I("wisp", "wisp", "wisp"), I("liche")],
  standard: [I("hellhound", "hellhound"), I("hellhound", "killer"), I("skunk", "skunk"), I("sabertooth"), I("scorpion"), I("hellhound"), P(8), F(8), N(8), P(8), I("asp"), I("killer"), I("liche"), I("asp"), I("raven", "raven", "raven"), I("liche", "raven")],
  uncommon: [I("kraken"), I("hellhound", "scorpion"), I("hellhound", "killer"), I("raven", "raven"), I("sabertooth"), I("hellhound"), P(10), F(10), N(10), P(10), I("killer"), I("liche"), I("dragon"), I("asp", "raven"), I("dragon", "wisp"), I("giant")],
  advanced: [I("hellhound", "hellhound", "hellhound"), I("asp", "asp"), I("hellhound", "liche"), I("wisp", "wisp", "wisp"), I("hellhound", "sabertooth"), I("kraken"), P(12), F(12), N(12), P(12), I("giant"), I("dragon"), I("killer", "scorpion"), I("kraken"), I("raven", "wisp", "hellhound"), I("dragon", "dragon")]
};

/** A floor's key: its branch letter and depth ("a3", "b5"). */
export const floorKey = (branch, depth) => `${branch}${depth}`;

const same = (a, b) => a.kind === b.kind && (a.kind === "ice" ? a.ice.join() === b.ice.join() : a.dv === b.dv);

/**
 * Build an architecture (Building an Architecture): 3d6 floors; on a d10 of 7+ a branch (roll
 * again for more), never before floor 3; the longest branch's bottom is where Viruses go. Floors
 * 1-2 from the Lobby table, the rest from the Body table for the difficulty, rerolling duplicate
 * Programs and Passwords.
 * @param {object} opts - { difficulty, name, demon: imp|efreet|balron|"" }
 * @param {(sides: number) => number} roll - a die: 1..sides
 * @returns {{name, difficulty, demon, floors: object[], virus: string}}
 */
export function generate({ difficulty = "standard", name = "", demon = "" } = {}, roll = (s) => 1 + Math.floor(Math.random() * s)) {
  const diff = DIFFICULTIES[difficulty] ? difficulty : "standard";
  const d = (n, s) => Array.from({ length: n }, () => roll(s)).reduce((a, b) => a + b, 0);
  const depth = d(3, 6);
  // branches: each hangs below a trunk floor (3 or deeper) and stays shorter than the trunk
  const branches = [];
  let guard = 0;
  while (roll(10) >= 7 && guard++ < 6 && depth >= 4) {
    const from = 2 + roll(Math.max(1, depth - 3));
    const length = Math.min(depth - from - 1, roll(6));
    if (length >= 1) branches.push({ from, length });
  }
  const used = [];
  const pick = (table, die) => {
    for (let tries = 0; tries < 20; tries++) {
      const r = table[die() - (table === LOBBY ? 1 : 3)];
      const dupe = (r.kind === "ice" || r.kind === "password") && used.some((u) => same(u, r));
      if (!dupe || tries === 19) {
        used.push(r);
        return { ...r, ice: r.ice ? [...r.ice] : undefined };
      }
    }
    return null;
  };
  const fill = (lvl) => (lvl <= 2 ? pick(LOBBY, () => roll(6)) : pick(BODY[diff], () => d(3, 6)));
  const floors = [];
  for (let lvl = 1; lvl <= depth; lvl++) floors.push({ key: floorKey("a", lvl), branch: "a", depth: lvl, from: lvl > 1 ? floorKey("a", lvl - 1) : null, ...fill(lvl) });
  branches.forEach((b, i) => {
    const letter = String.fromCharCode(98 + i); // b, c, ...
    for (let n = 1; n <= b.length; n++) {
      const lvl = b.from + n;
      floors.push({ key: floorKey(letter, lvl), branch: letter, depth: lvl, from: n === 1 ? floorKey("a", b.from) : floorKey(letter, lvl - 1), ...fill(lvl) });
    }
  });
  // a Demon minds the place from near a Control Node, or the top of the Body
  const nodeFloor = floors.find((f) => f.kind === "node") ?? floors.find((f) => f.depth === 3) ?? floors[0];
  return {
    name: name || "",
    difficulty: diff,
    demon: DEMONS[demon] ? { type: demon, at: nodeFloor.key } : null,
    floors: floors.map((f) => ({ ...f, label: "", note: "" })),
    virus: floorKey("a", depth)
  };
}

/** Fill in a stored architecture (an item flag): floors kept in order, keys and links checked. */
export function normalizeArch(raw = {}) {
  const r = raw && typeof raw === "object" ? raw : {};
  const floors = (Array.isArray(r.floors) ? r.floors : []).map((f) => ({
    key: String(f.key ?? floorKey(f.branch ?? "a", int(f.depth, 1))),
    branch: /^[a-h]$/.test(f.branch) ? f.branch : "a",
    depth: int(f.depth, 1, 99),
    from: f.from ? String(f.from) : null,
    kind: FLOOR_KINDS.includes(f.kind) ? f.kind : "empty",
    dv: f.dv === undefined || f.dv === null ? null : int(f.dv, 0, 40),
    ice: Array.isArray(f.ice) ? f.ice.filter((i) => BLACK_ICE[i]) : [],
    label: String(f.label ?? ""),
    note: String(f.note ?? ""),
    // a File floor: the item (a data shard) a runner downloads once they've Eye-Dee'd it.
    // A Data Cache: the datashard the GM put in it (none: the Paydata table is rolled)
    shard: String(f.shard ?? ""),
    // an access point on this floor: a portal can be Inscribed here (as on the bottom floor)
    access: !!f.access
  }));
  const keys = new Set(floors.map((f) => f.key));
  // an architecture from before Bulletin Boards and Data Caches has none of what follows: the defaults
  const kind = r.kind === "board" || (r.board && typeof r.board === "object" && r.kind !== "arch") ? "board" : "arch";
  const opened = {};
  for (const [k, v] of Object.entries(r.opened && typeof r.opened === "object" ? r.opened : {})) {
    if (keys.has(k) && v) opened[k] = { by: text(v.by, 80), at: Number(v.at) || 0, what: text(v.what, 160) };
  }
  return {
    kind,
    // its address is private: a runner needs it (or a portal's passkey) to dive it from afar
    private: !!r.private,
    board: kind === "board" ? normalizeBoard(r.board) : null,
    // the Data Caches emptied, by floor, until the GM resets them: { [key]: { by, at, what } }
    opened,
    name: String(r.name ?? ""),
    difficulty: DIFFICULTIES[r.difficulty] ? r.difficulty : "standard",
    demon: r.demon && DEMONS[r.demon.type] ? { type: r.demon.type, at: keys.has(r.demon.at) ? r.demon.at : floors[0]?.key ?? null } : null,
    floors,
    virus: keys.has(r.virus) ? r.virus : floors.filter((f) => f.branch === "a").at(-1)?.key ?? null,
    // a Data Fortress: the architectures (uuids) under this one's bottom floor
    below: [...new Set((Array.isArray(r.below) ? r.below : []).map(String).filter(Boolean))].slice(0, FORTRESS.max - 1),
    // no address dive at all: the only way in is a portal's passkey (a Data Cache only a portal reaches)
    portalOnly: kind !== "board" && !!r.portalOnly,
    // the GM's own portals, cut on its floors: [{ id, floor, passkey, label, close: a runner who came
    // in through it may close it behind them, at }]
    portals: kind === "board" ? [] : normalizePortals(r.portals, keys),
    // the passkeys of portals closed here: they open nothing now, and a runner is told so
    closed: (Array.isArray(r.closed) ? r.closed : []).filter((c) => c && typeof c === "object" && c.passkey)
      .map((c) => ({ passkey: text(c.passkey, 24).trim().toUpperCase(), at: Number(c.at) || 0, by: text(c.by, 80) })).slice(-40),
    // its Watchers besides the Demon: NPC Netrunners on its floors, one of them perhaps its sysadmin
    watchers: kind === "board" ? [] : normalizeWatchers(r.watchers, floors, keys.has(r.virus) ? r.virus : floors.filter((f) => f.branch === "a").at(-1)?.key ?? null),
    // the top of a Data Fortress: its overseer, a Watcher in every architecture of it (null: none)
    overseer: kind === "board" ? null : normalizeOverseer(r.overseer)
  };
}

/* ------------------------------------------ */
/*  Watchers: sysadmins and the overseer      */
/* ------------------------------------------ */

/** The most Watchers an architecture keeps (besides its Demon). */
export const MAX_WATCHERS = 8;

/**
 * A Watcher's HP when the GM gives none (and every Watcher from before 1.31.0): the book gives NPC
 * Netrunners in the NET no number of their own, so a small one; the overseer a little more.
 */
export const WATCHER_HP = 20;
export const OVERSEER_HP = 30;

/** The most Programs a Watcher runs: a Standard deck's slots and some. */
export const MAX_WATCHER_PROGRAMS = 9;

/**
 * The Programs a Watcher can run (Item Compendium, Programs; CORE p.200), with what each does in a
 * fight between Netrunners, in the shape BLACK_ICE's Effects use: brain (damage to the target's
 * brain), program (damage to one of their Rezzed Programs' REZ), ejects (an unsafe Jack Out),
 * destroyProgram (one of theirs Destroyed; nonIce: not Black ICE), stats, slows, locks (glue: for
 * so many Rounds), fire. Boosters add to a Watcher's rolls (cloak, pathfinder); defenders stand
 * between it and an attack (armor: brain damage less 4; flak: a non-Black ICE Attacker's ATK counts
 * 0; shield: the first brain damage stopped, then it Derezzes). Speed, Backdoor and Inscribe
 * boosters do nothing for a Watcher and aren't offered.
 */
export const NET_PROGRAMS = {
  eraser: { name: "Eraser", cls: "booster", cloak: 2 },
  seeYa: { name: "See Ya", cls: "booster", pathfinder: 2 },
  armor: { name: "Armor", cls: "defender", armor: 4 },
  flak: { name: "Flak", cls: "defender", flak: true },
  shield: { name: "Shield", cls: "defender", shield: true },
  hellbolt: { name: "Hellbolt", cls: "antiPersonnel", atk: 2, brain: "2d6", fire: true },
  vrizzbolt: { name: "Vrizzbolt", cls: "antiPersonnel", atk: 1, brain: "1d6", slows: true },
  nervescrub: { name: "Nervescrub", cls: "antiPersonnel", atk: 0, stats: ["int", "ref", "dex"] },
  deckkrash: { name: "DeckKRASH", cls: "antiPersonnel", atk: 0, ejects: true },
  poisonFlatline: { name: "Poison Flatline", cls: "antiPersonnel", atk: 0, destroyProgram: true, nonIce: true },
  superglue: { name: "Superglue", cls: "antiPersonnel", atk: 2, locks: true, glue: "1d6" },
  sword: { name: "Sword", cls: "antiProgram", atk: 1, program: "2d6" },
  banhammer: { name: "Banhammer", cls: "antiProgram", atk: 1, program: "3d6" }
};
export const NET_PROGRAM_KEYS = Object.keys(NET_PROGRAMS);

/** The key in NET_PROGRAMS of a Program by its name ("See Ya", "DeckKRASH", "poison flatline"), or null. */
export function programKey(name) {
  const want = slugOf(name);
  return want ? NET_PROGRAM_KEYS.find((k) => slugOf(NET_PROGRAMS[k].name) === want) ?? null : null;
}

/**
 * What a Watcher's Programs add up to: Cloak and Pathfinder from its boosters, its defenders (a
 * Shield already spent stops nothing more), and its Attackers.
 * @param {string[]} programs - keys of NET_PROGRAMS
 * @param {string[]} [spent] - defenders used up this run (a Shield that has stopped a hit)
 */
export function watcherKit(programs = [], spent = []) {
  const has = (k) => programs.includes(k);
  const kit = { cloak: 0, pathfinder: 0, armor: 0, flak: false, shield: false, attackers: [] };
  for (const k of programs) {
    const p = NET_PROGRAMS[k];
    if (!p) continue;
    if (p.cls === "booster") {
      kit.cloak = Math.max(kit.cloak, p.cloak ?? 0);
      kit.pathfinder = Math.max(kit.pathfinder, p.pathfinder ?? 0);
    }
    if (p.cls === "antiPersonnel" || p.cls === "antiProgram") kit.attackers.push(k);
  }
  kit.armor = has("armor") ? NET_PROGRAMS.armor.armor : 0;
  kit.flak = has("flak");
  kit.shield = has("shield") && !spent.includes("shield");
  return kit;
}

/**
 * NET Actions a Watcher has each of a runner's Turns: the runners' table by Interface (2 / 3 / 4 /
 * 5), with no immersion bonus (it isn't diving from a rig), less a Vrizzbolt's one (never below 2).
 */
export function watcherActions(iface, slowed = 0) {
  const base = netActions(int(iface, 0, 10), { immersed: false });
  if (!base) return 0;
  return Math.max(Math.min(2, base), base - int(slowed, 0));
}

/**
 * One NPC Netrunner's numbers: its Interface Rank, what its programs add to Cloak and to Pathfinder
 * besides the Programs it runs, its HP, its Programs, the actor it's played from (if any), and how
 * it's faring: out of the NET, the defenders it has used up, the Programs it has lost.
 */
function watcherStats(w, hpDefault = WATCHER_HP) {
  const max = int(w.hp?.max ?? hpDefault, 1, 200);
  const keys = (v, ok) => [...new Set((Array.isArray(v) ? v : []).map(String).filter(ok))];
  return {
    id: text(w.id || rid(), 24),
    name: text(w.name, 80).trim(),
    iface: int(w.iface ?? 4, 0, 10),
    cloak: int(w.cloak ?? 0, 0, 10),
    pathfinder: int(w.pathfinder ?? 0, 0, 10),
    // on duty: one off duty is in no contest and takes no action
    duty: w.duty === undefined ? true : !!w.duty,
    // its brain: HP now and at most (an actor-linked one's are the actor's, read live)
    hp: { value: w.hp?.value === undefined || w.hp?.value === null ? max : int(w.hp.value, 0, max), max },
    programs: keys(w.programs, (k) => !!NET_PROGRAMS[k]).slice(0, MAX_WATCHER_PROGRAMS),
    // an actor in the world it's played from: Interface, HP and Programs read from it, damage written to it
    actor: text(w.actor, 160),
    // out of the NET (brought to 0 HP, or thrown out): in no contest and takes no action until the GM brings it back
    out: !!w.out,
    spent: keys(w.spent, (k) => NET_PROGRAMS[k]?.cls === "defender"),
    lost: keys(w.lost, (k) => !!NET_PROGRAMS[k])
  };
}

/**
 * An architecture's Watchers as stored: NPC Netrunners, each on a floor (none given, or one that's
 * gone: the bottom floor, where Netrunners usually camp), on duty or not, and at most one its
 * sysadmin (the first so marked). A row with no name is dropped.
 * @param {object[]} raw
 * @param {object[]} floors - the architecture's floors, normalized
 * @param {string|null} bottom - its bottom floor's key
 */
export function normalizeWatchers(raw, floors = [], bottom = null) {
  const keys = new Set(floors.map((f) => f.key));
  const out = [];
  let admin = false;
  for (const w of Array.isArray(raw) ? raw : []) {
    if (!w || typeof w !== "object") continue;
    const s = watcherStats(w);
    if (!s.name || out.some((x) => x.id === s.id)) continue;
    const sysadmin = !!w.sysadmin && !admin;
    if (sysadmin) admin = true;
    out.push({ ...s, at: keys.has(String(w.at ?? "")) ? String(w.at) : bottom, sysadmin });
  }
  return out.slice(0, MAX_WATCHERS);
}

/** A Data Fortress's overseer as stored on its top architecture (null: none). No floor: it's in all of them. */
export function normalizeOverseer(raw) {
  if (!raw || typeof raw !== "object") return null;
  const s = watcherStats(raw, OVERSEER_HP);
  return s.name ? s : null;
}

/**
 * Every Watcher in an architecture, as a dive meets them (Chapter 10, Stealth Netrunning: anything
 * there with an Interface Rank): its Demon, its Watchers on duty, and the overseer of every Data
 * Fortress it's in. Each with a key a dive keeps ("demon", "w:<id>", "o:<top's uuid>"), its
 * Interface, its Pathfinder and Cloak bonuses, its floor (null: the overseer, everywhere), and how
 * far its word goes when it spots a runner ("arch": this architecture; "fortress": all of it).
 * @param {object} arch - normalized, with its uuid
 * @param {object[]} all - every architecture known, normalized, each with its uuid
 * A Watcher that's out of the NET counts for no one until the GM brings it back.
 * @param {object} [opts] - { demon: the dive's Demon state (a Derezzed one watches nothing), offDuty: list those too, out: and those out of the NET }
 */
export function watchersOf(arch, all = [], { demon = undefined, offDuty = false, out: downed = false } = {}) {
  if (!arch || arch.kind === "board") return [];
  const out = [];
  const dem = arch.demon ? DEMONS[arch.demon.type] : null;
  if (dem && !(demon && demon.derezzed) && demon !== null) {
    out.push({ key: "demon", kind: "demon", name: dem.name, iface: dem.iface, pathfinder: 0, cloak: 0, at: arch.demon.at, scope: "arch", duty: true, sysadmin: false });
  }
  for (const w of arch.watchers ?? []) {
    if ((!w.duty && !offDuty) || (w.out && !downed)) continue;
    out.push({ ...w, key: `w:${w.id}`, kind: "watcher", scope: "arch", home: arch.uuid });
  }
  const list = all.some((a) => a.uuid === arch.uuid) ? all : [...all, arch];
  for (const top of fortressRoots(arch.uuid, list)) {
    const o = top.overseer;
    if (!o || (!o.duty && !offDuty) || (o.out && !downed)) continue;
    out.push({ ...o, key: `o:${top.uuid}`, kind: "overseer", at: null, scope: "fortress", top: top.uuid, topName: top.name, sysadmin: false, home: top.uuid });
  }
  return out;
}

/**
 * A contest between a runner and a Watcher: the runner's total against the Watcher's (each with
 * their 1d10 in). The Watcher wins ties: the runner has to beat it to stay hidden.
 */
export const slipsPast = (mine, theirs) => Number(mine) > Number(theirs);

/** The GM's portals on an architecture as stored: each on a floor it has, each passkey once. */
export function normalizePortals(raw, keys = null) {
  const out = [];
  for (const p of Array.isArray(raw) ? raw : []) {
    if (!p || typeof p !== "object") continue;
    const passkey = text(p.passkey, 24).trim().toUpperCase();
    const floor = String(p.floor ?? "");
    if (!passkey || (keys && !keys.has(floor)) || out.some((x) => x.passkey === passkey)) continue;
    out.push({ id: text(p.id || rid(), 24), floor, passkey, label: text(p.label, 120), close: !!p.close, at: Number(p.at) || 0 });
  }
  return out.slice(0, 30);
}

/** What a portal's passkey is made of (nothing that reads as something else). */
export const PASSKEY_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** A fresh passkey: six of those, none already taken. */
export function newPasskey(taken = [], rand = Math.random) {
  const used = new Set(taken.map((k) => String(k).toUpperCase()));
  for (let tries = 0; tries < 100; tries++) {
    const key = Array.from({ length: 6 }, () => PASSKEY_CHARS[Math.floor(rand() * PASSKEY_CHARS.length)]).join("");
    if (!used.has(key)) return key;
  }
  return `${Date.now().toString(36).toUpperCase()}`.slice(-6);
}

/**
 * How a runner may get into an architecture, past what any of them can (null: by its address, or
 * on site). "fortress": it sits under another's bottom floor in a Data Fortress, so it has no
 * address of its own (from above, or a portal); "portal": the GM made a portal the only way in.
 * @param {object} arch - normalized, with its uuid
 * @param {object[]} all - every architecture, normalized, each with its uuid
 * @returns {null|{why: "fortress"|"portal", tops: object[]}}
 */
export function archDoor(arch, all) {
  if (!arch || arch.kind === "board") return null;
  if (all.some((b) => b.uuid !== arch.uuid && b.below?.includes(arch.uuid))) {
    return { why: "fortress", tops: fortressRoots(arch.uuid, all).filter((t) => t.uuid !== arch.uuid) };
  }
  if (arch.portalOnly) return { why: "portal", tops: [] };
  return null;
}

/**
 * Where a runner is in a Data Fortress: which architecture down (of how many rows), and which floor
 * of the whole (of its deepest way down), counted as fortressTree counts them. `path` is the
 * architectures they've been through this dive, the one they came in at first and the one they're
 * in last; they came in where they came in (the top, or a portal's architecture, which starts
 * after the longest way down to it), and every architecture they went down through counts its own
 * floors.
 * @param {object} top
 * @param {(uuid: string) => object|null} get
 * @param {string[]} path - uuids, first to current
 * @param {number|null} depth - the floor they're on in the current one (null: its access point)
 * @returns {null|{arch: number, archs: number, floor: number|null, floors: number}}
 */
export function fortressPlace(top, get, path, depth = null) {
  if (!top || !path?.length) return null;
  const tree = fortressTree(top, get);
  if (tree.nodes.length < 2) return null;
  const node = (u) => tree.nodes.find((n) => n.uuid === u);
  if (!path.every(node)) return null;
  const first = node(path[0]);
  const before = first.start + path.slice(0, -1).reduce((n, u) => n + node(u).own, 0);
  return {
    arch: first.level + path.length,
    archs: tree.rows.length,
    floor: depth === null || depth === undefined ? null : before + depth,
    floors: tree.floors
  };
}

/**
 * A Data Fortress from its top architecture: the architectures in it and the most floors top to
 * bottom, with what's wrong with it (a loop, more than six, more than 60 floors).
 * @param {object} top - a normalized architecture with its uuid
 * @param {(uuid: string) => object|null} get - the architecture for a uuid
 * @returns {{archs: string[], floors: number, error: null|"loop"|"many"|"deep"}}
 */
export function fortress(top, get) {
  const archs = [];
  let error = null;
  const walk = (a, path) => {
    if (!a) return 0;
    if (path.includes(a.uuid)) {
      error = "loop";
      return 0;
    }
    if (!archs.includes(a.uuid)) archs.push(a.uuid);
    const own = floorOf(a, a.virus)?.depth ?? deepest(a);
    return own + Math.max(0, ...(a.below ?? []).map((u) => walk(get(u), [...path, a.uuid])));
  };
  const floors = walk(top, []);
  if (!error && archs.length > FORTRESS.max) error = "many";
  if (!error && floors > FORTRESS.floors) error = "deep";
  return { archs, floors, error };
}

/**
 * The tops of every Data Fortress an architecture is part of: the architectures no other one has
 * under its bottom floor whose chain reaches it (itself, when it's a top with something below).
 * @param {string} uuid
 * @param {object[]} all - every architecture, normalized, each with its uuid
 * @returns {object[]} the tops, as given
 */
export function fortressRoots(uuid, all) {
  const byUuid = new Map(all.map((a) => [a.uuid, a]));
  const reaches = (a, seen = new Set()) => {
    if (!a || seen.has(a.uuid)) return false;
    if (a.uuid === uuid) return true;
    seen.add(a.uuid);
    return (a.below ?? []).some((u) => reaches(byUuid.get(u), seen));
  };
  return all.filter((a) => a.below?.length && !all.some((b) => b.below?.includes(a.uuid)) && reaches(a));
}

/**
 * Every architecture of every Data Fortress this one is part of, tops first, each once (the
 * branches not taken too). Empty when it's in no fortress.
 * @returns {string[]} uuids
 */
export function fortressMembers(uuid, all) {
  const byUuid = new Map(all.map((a) => [a.uuid, a]));
  const out = [];
  for (const top of fortressRoots(uuid, all)) {
    for (const u of fortress(top, (x) => byUuid.get(x) ?? null).archs) if (!out.includes(u)) out.push(u);
  }
  return out;
}

/**
 * What's wrong with the Data Fortresses an architecture is part of once it's changed (null:
 * nothing): checked from the architecture itself and from the top of every fortress it's in,
 * whichever member changed. The checks the GM's save makes.
 * @param {object} edited - the changed architecture, normalized, with its uuid
 * @param {object[]} all - every architecture, the changed one as it now is
 * @param {(uuid: string) => object|null} [get] - an architecture not among them (default: none)
 * @returns {null|{archs: string[], floors: number, error: "loop"|"many"|"deep"}}
 */
export function fortressProblem(edited, all, get = () => null) {
  const find = (u) => all.find((a) => a.uuid === u) ?? get(u);
  for (const top of [edited, ...fortressRoots(edited.uuid, all)]) {
    if (!top.below?.length) continue;
    const f = fortress(top, find);
    if (f.error) return f;
  }
  return null;
}

/**
 * Whether one architecture can go under another's bottom floor (null: it can). Refused: itself,
 * one that isn't there, a Bulletin Board, one already there, and whatever would break a Data
 * Fortress (a loop, a seventh architecture, more than 60 floors).
 * @returns {null|{error: "self"|"missing"|"board"|"already"|"loop"|"many"|"deep", archs?: string[], floors?: number}}
 */
export function linkProblem(parentUuid, childUuid, all) {
  if (!parentUuid || parentUuid === childUuid) return { error: "self" };
  const parent = all.find((a) => a.uuid === parentUuid);
  const child = all.find((a) => a.uuid === childUuid);
  if (!parent || !child) return { error: "missing" };
  if (parent.kind === "board" || child.kind === "board") return { error: "board" };
  if (parent.below.includes(childUuid)) return { error: "already" };
  // not normalized: a sixth link under one architecture is a seventh architecture, not dropped
  const edited = { ...parent, below: [...parent.below, childUuid] };
  return fortressProblem(edited, all.map((a) => (a.uuid === parentUuid ? edited : a)));
}

/** An architecture's own floors, top to bottom floor, as a fortress counts them. */
const ownFloors = (a) => floorOf(a, a.virus)?.depth ?? deepest(a);

/**
 * A Data Fortress as a tree, from its top: each architecture once, with the row it sits on (one
 * below the lowest of the ones above it, so a branch that joins again sits under both), the
 * floor it starts after and ends on (the deepest way down to it), and which are its root: the
 * bottom floor of the deepest architecture, every one that's as deep when two are.
 * @param {object} top - a normalized architecture with its uuid
 * @param {(uuid: string) => object|null} get
 * @returns {{top: string, nodes: object[], rows: object[][], archs: number, floors: number, error: string|null, root: string[]}}
 *   a node: { uuid, arch, level, start, own, end, below: uuids there, missing: uuids not found, parents: uuids, leaf, root }
 */
export function fortressTree(top, get) {
  const f = fortress(top, get);
  const nodes = new Map();
  const order = [];
  // breadth first: every architecture reached, each once
  const queue = [top];
  while (queue.length) {
    const a = queue.shift();
    if (!a || nodes.has(a.uuid)) continue;
    const there = (a.below ?? []).filter((u) => get(u));
    nodes.set(a.uuid, { uuid: a.uuid, arch: a, level: 0, start: 0, own: ownFloors(a), end: 0, below: there, missing: (a.below ?? []).filter((u) => !get(u)), parents: [], leaf: !there.length, root: false });
    order.push(a.uuid);
    for (const u of there) queue.push(get(u));
  }
  for (const n of nodes.values()) for (const u of n.below) nodes.get(u)?.parents.push(n.uuid);
  if (f.error === "loop") {
    // no longest way down in a circle: rows as first found
    for (const u of order) {
      const n = nodes.get(u);
      for (const c of n.below) {
        const k = nodes.get(c);
        if (k.level === 0 && c !== top.uuid) {
          k.level = n.level + 1;
          k.start = n.start + n.own;
        }
      }
    }
  } else {
    // the longest way down to each: an architecture is placed once everything above it is
    const left = new Map(order.map((u) => [u, nodes.get(u).parents.length]));
    const ready = [top.uuid];
    while (ready.length) {
      const n = nodes.get(ready.shift());
      for (const c of n.below) {
        const k = nodes.get(c);
        k.level = Math.max(k.level, n.level + 1);
        k.start = Math.max(k.start, n.start + n.own);
        left.set(c, left.get(c) - 1);
        if (!left.get(c)) ready.push(c);
      }
    }
  }
  for (const n of nodes.values()) n.end = n.start + n.own;
  const list = order.map((u) => nodes.get(u));
  const deepestEnd = Math.max(0, ...list.filter((n) => n.leaf).map((n) => n.end));
  for (const n of list) n.root = list.length > 1 && n.leaf && n.end === deepestEnd;
  const rows = [];
  for (const n of list) (rows[n.level] ??= []).push(n);
  return { top: top.uuid, nodes: list, rows: rows.filter(Boolean), archs: f.archs.length, floors: f.floors, error: f.error, root: list.filter((n) => n.root).map((n) => n.uuid) };
}

/** The fewest floors an architecture has by the book's roll (3d6). */
export const MIN_ARCH_FLOORS = 3;

/**
 * An architecture cut down to so many floors at most: the trunk ends there, a branch stops a floor
 * short of the trunk's bottom (the longest branch stays the trunk, where Viruses go), and a Demon
 * whose floor went moves to a Control Node, else the top of the Body.
 */
export function trimArch(arch, max) {
  const cap = Math.max(MIN_ARCH_FLOORS, int(max, MIN_ARCH_FLOORS));
  if (arch.floors.filter((f) => f.branch === "a").length <= cap) return arch;
  const floors = arch.floors.filter((f) => (f.branch === "a" ? f.depth <= cap : f.depth < cap));
  const keys = new Set(floors.map((f) => f.key));
  const kept = floors.filter((f) => !f.from || keys.has(f.from));
  const at = kept.find((f) => f.key === arch.demon?.at) ?? kept.find((f) => f.kind === "node") ?? kept.find((f) => f.depth === 3) ?? kept[0];
  return { ...arch, floors: kept, demon: arch.demon ? { ...arch.demon, at: at.key } : null, virus: floorKey("a", cap) };
}

/** The shapes the GM's "Build a fortress" makes: one under another, or a branch of two that joins again below. */
export const FORTRESS_SHAPES = ["chain", "rejoin"];

/**
 * A fortress's shape before anything's rolled: each architecture's row, which side of a branch
 * it's on ("" where there's no branch, "A" or "B"), and the ones under it (by index). A rejoining
 * branch needs four architectures at least: the top, two side by side, and the one they join in.
 * @param {number} count - 2 to 6
 * @param {"chain"|"rejoin"} shape
 * @returns {{level: number, side: string, below: number[]}[]}
 */
export function fortressShape(count, shape = "chain") {
  const n = int(count, 2, FORTRESS.max);
  if (shape === "rejoin" && n >= 4) {
    const out = [{ level: 1, side: "", below: [1, 2] }, { level: 2, side: "A", below: [3] }, { level: 2, side: "B", below: [3] }];
    for (let i = 3; i < n; i++) out.push({ level: i, side: "", below: i + 1 < n ? [i + 1] : [] });
    return out;
  }
  return Array.from({ length: n }, (_, i) => ({ level: i + 1, side: "", below: i + 1 < n ? [i + 1] : [] }));
}

/**
 * Roll a Data Fortress (the GM's "Build a fortress"): every architecture by the book's own steps
 * (generate, with its own dice), in the shape asked for. When the deepest way down comes to more
 * than 60 floors, the tallest architectures are cut down to one height, as tall as still fits
 * (never under 3 floors), so no one layer is squeezed for the others.
 * @param {object} opts - { count 2-6, shape: chain|rejoin, difficulty, demon }
 * @param {(sides: number) => number} [roll] - a die, as generate takes
 * @returns {{level: number, side: string, below: number[], arch: object}[]} the top first; below: indices
 */
export function buildFortress({ count = 3, shape = "chain", difficulty = "standard", demon = "" } = {}, roll = undefined) {
  const plan = fortressShape(count, shape);
  const archs = plan.map(() => generate({ difficulty, demon }, roll));
  const own = archs.map(ownFloors);
  // the deepest way down for these heights (every architecture's below comes after it in the plan)
  const longest = (h) => {
    const start = plan.map(() => 0);
    plan.forEach((p, i) => p.below.forEach((c) => (start[c] = Math.max(start[c], start[i] + h[i]))));
    return Math.max(...plan.map((p, i) => start[i] + h[i]));
  };
  let cap = Math.max(...own);
  while (cap > MIN_ARCH_FLOORS && longest(own.map((h) => Math.min(h, cap))) > FORTRESS.floors) cap--;
  const heights = own.map((h) => Math.min(h, cap));
  // what room is left goes back a floor at a time, from the top down
  heights.forEach((h, i) => {
    if (own[i] <= h) return;
    const more = heights.map((x, j) => (j === i ? x + 1 : x));
    if (longest(more) <= FORTRESS.floors) heights[i] += 1;
  });
  return plan.map((p, i) => ({ ...p, arch: trimArch(archs[i], heights[i]) }));
}

/**
 * A floor of an architecture from what the GM wrote: its key ("b5"), or a depth on the trunk ("5");
 * anything else (or nothing) is its bottom floor.
 */
export function floorFor(arch, ref) {
  const r = String(ref ?? "").trim().toLowerCase();
  if (r && floorOf(arch, r)) return r;
  if (/^\d+$/.test(r)) {
    const f = arch.floors.find((x) => x.branch === "a" && x.depth === Number(r)) ?? arch.floors.find((x) => x.depth === Number(r));
    if (f) return f.key;
  }
  return arch.virus ?? arch.floors.at(-1)?.key ?? null;
}

/** The floors right below one (the next on its branch, and the first of any branch hanging from it); the top's are the first floor. */
export function below(arch, key) {
  if (!key) return arch.floors.filter((f) => f.depth === 1);
  return arch.floors.filter((f) => f.from === key);
}

export const floorOf = (arch, key) => arch.floors.find((f) => f.key === key) ?? null;

/** The path from the top down to a floor: [floor 1, ..., the floor]. */
export function pathTo(arch, key) {
  const out = [];
  let f = floorOf(arch, key);
  while (f) {
    out.unshift(f);
    f = f.from ? floorOf(arch, f.from) : null;
  }
  return out;
}

/** The deepest floor of an architecture. */
export const deepest = (arch) => Math.max(0, ...arch.floors.map((f) => f.depth));

/**
 * An architecture's root node: its bottom-most Control Node, the Control Node floor deepest down
 * (not necessarily its bottom floor). When two are as deep, the main branch's, then the first
 * branch's by letter. Null: it has no Control Node (nothing in it can be held past Jacking Out).
 */
export function rootNode(arch) {
  const nodes = (arch?.kind === "board" ? [] : arch?.floors ?? []).filter((f) => f.kind === "node");
  return nodes.sort((a, b) => b.depth - a.depth || a.branch.localeCompare(b.branch))[0] ?? null;
}

/* ------------------------------------------ */
/*  Cyberpunk RED's NET Architecture item     */
/* ------------------------------------------ */

const CPR_CONTENT = { password: "CPR.netArchitecture.floor.options.password", file: "CPR.netArchitecture.floor.options.file", node: "CPR.netArchitecture.floor.options.controlnode", ice: "CPR.global.programClass.blackice" };
/** Cyberpunk RED has no Data Cache floor: on its own sheet and tiles one is a File, named as a cache. */
const CPR_CACHE = "Data Cache";

/**
 * The floors as Cyberpunk RED's NET Architecture item keeps them (its sheet and its scene tiles):
 * one row per floor, numbered in order, the first Black ICE named (the rest in the description).
 */
export function cprFloors(arch) {
  // index: the row's place in the list. Cyberpunk RED's data model requires it (its sheet moves and deletes floors by it).
  return arch.floors.filter((f) => f.kind !== "empty").map((f, index) => ({
    index,
    floor: String(Math.min(18, f.depth)),
    branch: f.branch,
    content: CPR_CONTENT[f.kind === "cache" ? "file" : f.kind],
    blackice: f.kind === "ice" ? `CPR.netArchitecture.floor.options.blackIce.${f.ice[0]}` : "--",
    dv: f.kind === "ice" ? "N/A" : String(Math.min(20, Math.max(4, f.kind === "cache" ? cacheDv(arch, f) : f.dv ?? 6))),
    description: [f.kind === "cache" ? CPR_CACHE : "", f.label, f.kind === "ice" && f.ice.length > 1 ? f.ice.map((i) => BLACK_ICE[i].name).join(", ") : "", f.note].filter(Boolean).join(" · ")
  }));
}

/** An architecture read back from a NET Architecture item's own floors (one made on its sheet, not by the generator). */
export function fromCprFloors(floors, { name = "", difficulty = "standard" } = {}) {
  const kindOf = (c) => Object.entries(CPR_CONTENT).find(([, v]) => v === c)?.[0] ?? "empty";
  const rows = (floors ?? []).map((f) => ({
    branch: /^[a-h]$/.test(f.branch) ? f.branch : "a",
    depth: int(f.floor, 1, 99),
    kind: kindOf(f.content),
    dv: Number.isFinite(Number(f.dv)) ? Number(f.dv) : null,
    ice: String(f.blackice ?? "").startsWith("CPR.netArchitecture.floor.options.blackIce.") ? [f.blackice.split(".").pop()] : [],
    label: String(f.description ?? "")
  })).sort((a, b) => a.branch.localeCompare(b.branch) || a.depth - b.depth);
  // a branch hangs from the trunk floor above its first one
  const out = rows.map((r) => ({ ...r, key: floorKey(r.branch, r.depth) }));
  for (const f of out) {
    const prev = out.filter((x) => x.branch === f.branch && x.depth < f.depth).at(-1);
    f.from = prev ? prev.key : f.branch === "a" ? null : out.filter((x) => x.branch === "a" && x.depth < f.depth).at(-1)?.key ?? null;
  }
  return normalizeArch({ name, difficulty, floors: out });
}
