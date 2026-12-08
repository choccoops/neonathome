/**
 * Trace & Heat (Cyberpunk: The Unification Era, Core Rules, Chapter 10, Part 3 "Trace & Heat"):
 * every missed roll at a shard, terminal or node is a Trace, and Traces add up as Heat, kept for
 * each character against each owner (a corp, a gang, a person). Heat fades about 10 a day; at 50
 * the character is running hot with that owner (+2 to every DV they face from them); at 100 the
 * owner knows who they are. Wiping your line takes one job's Heat back out. Pure: no Foundry calls.
 *
 * The record: { owners: { id: { id, name } }, aliases: { nameKey: id }, chars: { actorUuid: { ownerId:
 * { heat, day, known } } }, traces: [row], seen: [Messenger trace ids], countdowns: { actorUuid: {...} } }.
 * `heat` is the value on game day `day`; what it is today is worked out when read (fade).
 */

/** Heat a Trace adds, by how bad the miss was. */
export const SEVERITY = { minor: 10, major: 20, hostile: 35 };
export const SEVERITIES = Object.keys(SEVERITY);

/** The GM's numbers (world settings): the fade a day and the two lines. */
export const DEFAULT_HEAT_RULES = { fade: 10, hot: 50, known: 100 };

/** The owner a Trace is filed under when nothing says whose it was. */
export const UNKNOWN = "unknown";

/** How many Trace rows and Messenger ids are kept. */
export const TRACE_CAP = 300;
export const SEEN_CAP = 600;

/** The bands a player sees instead of the number. */
export const BANDS = ["cold", "warm", "hot", "known"];

const int = (v, d = 0) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : d);
const clone = (v) => JSON.parse(JSON.stringify(v ?? null));

export function normalizeRules(raw = {}) {
  const fade = Math.max(0, int(raw.fade, DEFAULT_HEAT_RULES.fade));
  const hot = Math.max(1, int(raw.hot, DEFAULT_HEAT_RULES.hot));
  const known = Math.max(hot + 1, int(raw.known, DEFAULT_HEAT_RULES.known));
  return { fade, hot, known };
}

/**
 * A game day as a number of days: a "YYYY-MM-DD" date (a Neon Hub calendar day, or the real one),
 * a Date, or a number already.
 */
export function dayNumber(date) {
  if (typeof date === "number" && Number.isFinite(date)) return Math.floor(date);
  if (date instanceof Date) return Math.floor(date.getTime() / 86_400_000);
  const m = /^(-?\d+)-(\d{1,2})-(\d{1,2})/.exec(String(date ?? ""));
  if (!m) return 0;
  const d = new Date(0);
  d.setUTCFullYear(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Math.floor(d.getTime() / 86_400_000);
}

/** An owner's key: their name, lowercased and tidied; nothing at all is the Unknown owner. */
export function ownerKey(name) {
  const k = String(name ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").slice(0, 60);
  return k || UNKNOWN;
}

export function normalizeState(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  const obj = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
  const owners = {};
  for (const [id, o] of Object.entries(obj(s.owners))) if (o && typeof o === "object") owners[id] = { id, name: String(o.name ?? "") };
  owners[UNKNOWN] ??= { id: UNKNOWN, name: "" };
  const chars = {};
  for (const [actor, byOwner] of Object.entries(obj(s.chars))) {
    const out = {};
    for (const [owner, e] of Object.entries(obj(byOwner))) {
      if (!e || typeof e !== "object") continue;
      out[owner] = { heat: Math.max(0, int(e.heat)), day: int(e.day), known: !!e.known };
    }
    chars[actor] = out;
  }
  const traces = (Array.isArray(s.traces) ? s.traces : []).filter((t) => t && typeof t === "object" && t.id && t.actor).map((t) => ({
    id: String(t.id), actor: String(t.actor), actorName: String(t.actorName ?? ""), owner: String(t.owner || UNKNOWN), amount: Math.max(0, int(t.amount)),
    severity: SEVERITY[t.severity] ? t.severity : "", what: String(t.what ?? ""), day: int(t.day), date: String(t.date ?? ""), job: String(t.job ?? ""),
    jobLabel: String(t.jobLabel ?? ""), source: t.source === "messenger" ? "messenger" : "gm", row: String(t.row ?? ""), wiped: !!t.wiped
  }));
  const aliases = {};
  for (const [k, v] of Object.entries(obj(s.aliases))) if (typeof v === "string") aliases[k] = v;
  const countdowns = {};
  for (const [actor, c] of Object.entries(obj(s.countdowns))) if (c && typeof c === "object") countdowns[actor] = { title: String(c.title ?? ""), seconds: Math.max(0, int(c.seconds)), hidden: !!c.hidden, started: int(c.started), hud: !!c.hud };
  return { owners, aliases, chars, traces, seen: (Array.isArray(s.seen) ? s.seen : []).map(String), countdowns };
}

/** What a character's Heat with an owner is on `today`, after the fade. */
export function current(entry, today, rules = DEFAULT_HEAT_RULES) {
  if (!entry) return 0;
  const days = Math.max(0, int(today) - int(entry.day));
  return Math.max(0, int(entry.heat) - normalizeRules(rules).fade * days);
}

/** The band a value is in: Cold (none), Warm, Hot (running hot) or Known (they know who you are). */
export function band(value, entry = null, rules = DEFAULT_HEAT_RULES) {
  const r = normalizeRules(rules);
  if (value >= r.known || entry?.known) return "known";
  if (value >= r.hot) return "hot";
  return value > 0 ? "warm" : "cold";
}

/** The owner a name files under (through any rename or merge), made if it's new. Mutates `state`. */
function ownerFor(state, name) {
  const k = ownerKey(name);
  const id = state.aliases[k] ?? k;
  if (!state.owners[id]) state.owners[id] = { id, name: id === UNKNOWN ? "" : String(name).trim().slice(0, 80) };
  return id;
}

/** Find (or make) the owner a name means. */
export function resolveOwner(raw, name) {
  const state = normalizeState(clone(raw));
  const id = ownerFor(state, name);
  return { state, id };
}

/** The lines crossed going from `before` to `after` ("hot", and "known" the first time only). */
function crossed(before, after, entry, r) {
  const out = [];
  if (before < r.hot && after >= r.hot && after < r.known) out.push("hot");
  if (after >= r.known && !entry.known) out.push("known");
  return out;
}

/**
 * Add a Trace's Heat. A Messenger trace already counted (its row id) adds nothing.
 * @param {object} t - { actor (uuid), actorName, owner (a name) | ownerId, amount | severity, what, day, date, job, jobLabel, row, source }
 * @returns {{state, added: boolean, before: number, value: number, notices: string[], owner: string}}
 */
export function addHeat(raw, t = {}, rules = DEFAULT_HEAT_RULES) {
  const r = normalizeRules(rules);
  const state = normalizeState(clone(raw));
  const row = String(t.row ?? "");
  if (row && state.seen.includes(row)) return { state, added: false, before: 0, value: 0, notices: [], owner: "" };
  const owner = t.ownerId && state.owners[t.ownerId] ? t.ownerId : ownerFor(state, t.owner);
  const amount = Math.max(0, t.amount !== undefined ? int(t.amount) : SEVERITY[t.severity] ?? 0);
  const day = int(t.day);
  const mine = (state.chars[t.actor] ??= {});
  const entry = mine[owner] ?? { heat: 0, day, known: false };
  const before = current(entry, day, r);
  const value = before + amount;
  const notices = crossed(before, value, entry, r);
  mine[owner] = { heat: value, day, known: entry.known || value >= r.known };
  state.traces.push({
    id: String(t.id ?? `t${day}-${state.traces.length}-${Math.random().toString(36).slice(2, 8)}`), actor: String(t.actor), actorName: String(t.actorName ?? ""), owner, amount,
    severity: SEVERITY[t.severity] ? t.severity : "", what: String(t.what ?? "").slice(0, 200), day, date: String(t.date ?? ""),
    job: String(t.job || `day-${day}`), jobLabel: String(t.jobLabel ?? "").slice(0, 120), source: t.source === "messenger" ? "messenger" : "gm", row, wiped: false
  });
  while (state.traces.length > TRACE_CAP) state.traces.shift();
  if (row) {
    state.seen.push(row);
    while (state.seen.length > SEEN_CAP) state.seen.shift();
  }
  return { state, added: true, before, value, notices, owner };
}

/** The GM sets a character's Heat with an owner (0 clears it, and the owner forgets who they are). */
export function setHeat(raw, actor, ownerId, value, day, rules = DEFAULT_HEAT_RULES) {
  const r = normalizeRules(rules);
  const state = normalizeState(clone(raw));
  const id = state.aliases[ownerId] ?? ownerId;
  if (!state.owners[id]) return { state, value: 0, notices: [] };
  const mine = (state.chars[actor] ??= {});
  const entry = mine[id] ?? { heat: 0, day: int(day), known: false };
  const before = current(entry, day, r);
  const v = Math.max(0, int(value));
  const notices = v > before ? crossed(before, v, entry, r) : [];
  if (v === 0) delete mine[id];
  else mine[id] = { heat: v, day: int(day), known: v >= r.known || entry.known };
  return { state, value: v, notices };
}

/**
 * Wipe your line: one job's Traces come off, and the Heat they added with them (no lower than 0).
 * @returns {{state, removed: number}}
 */
export function wipeJob(raw, actor, ownerId, job, day, rules = DEFAULT_HEAT_RULES) {
  const state = normalizeState(clone(raw));
  const rows = state.traces.filter((t) => t.actor === actor && t.owner === ownerId && t.job === job && !t.wiped);
  const sum = rows.reduce((n, t) => n + t.amount, 0);
  for (const t of rows) t.wiped = true;
  const entry = state.chars[actor]?.[ownerId];
  if (!entry) return { state, removed: 0 };
  const now = current(entry, day, rules);
  const removed = Math.min(now, sum);
  const left = now - removed;
  if (left <= 0 && !entry.known) delete state.chars[actor][ownerId];
  else state.chars[actor][ownerId] = { heat: left, day: int(day), known: entry.known };
  return { state, removed };
}

/**
 * Fold one owner into another: each character's Heat with both adds up (as of `day`), the Traces
 * move over, and the old name files under the new owner from now on. The Unknown owner stays, empty.
 */
export function mergeOwners(raw, fromId, intoId, day, rules = DEFAULT_HEAT_RULES) {
  const state = normalizeState(clone(raw));
  if (!state.owners[fromId] || !state.owners[intoId] || fromId === intoId) return state;
  for (const byOwner of Object.values(state.chars)) {
    const a = byOwner[fromId];
    if (!a) continue;
    const b = byOwner[intoId];
    byOwner[intoId] = { heat: current(a, day, rules) + current(b, day, rules), day: int(day), known: !!(a.known || b?.known) };
    delete byOwner[fromId];
  }
  for (const t of state.traces) if (t.owner === fromId) t.owner = intoId;
  for (const [k, v] of Object.entries(state.aliases)) if (v === fromId) state.aliases[k] = intoId;
  if (fromId !== UNKNOWN) {
    state.aliases[fromId] = intoId;
    const nameKey = ownerKey(state.owners[fromId].name);
    if (nameKey !== UNKNOWN) state.aliases[nameKey] = intoId;
    delete state.owners[fromId];
  }
  return state;
}

/**
 * Rename an owner. A name another owner already has merges the two; renaming the Unknown owner
 * moves what it holds to a new owner of that name (Unknown stays, for the next one).
 */
export function renameOwner(raw, id, name, day, rules = DEFAULT_HEAT_RULES) {
  const state = normalizeState(clone(raw));
  const label = String(name ?? "").trim().slice(0, 80);
  const k = ownerKey(label);
  if (!state.owners[id] || k === UNKNOWN) return state;
  const target = state.aliases[k] ?? k;
  if (target === id) {
    state.owners[id].name = label;
    return state;
  }
  if (state.owners[target]) return mergeOwners(state, id, target, day, rules);
  if (id === UNKNOWN) {
    state.owners[target] = { id: target, name: label };
    return mergeOwners(state, UNKNOWN, target, day, rules);
  }
  state.owners[id].name = label;
  state.aliases[k] = id;
  return state;
}

/**
 * A character's standing with every owner they have Heat with (or that knows them), hottest first.
 * @returns {{owner, value, band, known}[]}
 */
export function standing(raw, actor, today, rules = DEFAULT_HEAT_RULES) {
  const state = normalizeState(raw);
  return Object.entries(state.chars[actor] ?? {})
    .map(([owner, e]) => {
      const value = current(e, today, rules);
      return { owner, value, band: band(value, e, rules), known: !!e.known };
    })
    .filter((x) => x.value > 0 || x.known)
    .sort((a, b) => b.value - a.value || a.owner.localeCompare(b.owner));
}

/** A job's Traces still standing for a character with an owner, newest first: [{ job, label, amount, day }]. */
export function jobs(raw, actor, ownerId) {
  const state = normalizeState(raw);
  const by = new Map();
  for (const t of state.traces) {
    if (t.actor !== actor || t.owner !== ownerId || t.wiped) continue;
    const j = by.get(t.job) ?? { job: t.job, label: t.jobLabel || t.what, amount: 0, day: t.day, date: t.date };
    j.amount += t.amount;
    j.day = Math.max(j.day, t.day);
    by.set(t.job, j);
  }
  return [...by.values()].sort((a, b) => b.day - a.day);
}
