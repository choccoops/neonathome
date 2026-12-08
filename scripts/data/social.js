/**
 * Patchwork, the city's social feed: the pure data rules (no Foundry calls).
 *
 * One world record holds it all: accounts (a character's handles and the GM's NPC handles), posts
 * (a Patch by an account, or a news story on a Screamsheet feed), the feeds and who subscribes,
 * trending topics, friendships, and the news stories waiting for the GM.
 *
 * Every number here is a default the GM can change in Patchwork's Rules view.
 */
import { int, str } from "./util.js";

/** The feed every Patchwork user reads for free. */
export const WIRE = "wire";

export const LIMITS = { handle: 24, text: 500, news: 2000, headline: 120, bio: 200, posts: 300, replies: 40, drafts: 40, topics: 12, mail: 300, imported: 200 };

/** Traction, lowest to highest. A total under the first DV sinks. */
export const TIERS = ["noticed", "trending", "viral", "breaks"];

/** What the module can write a news story about, each with its own switch. */
export const NEWS_SOURCES = ["standing", "heat", "reputation", "gig", "hq", "response", "chase", "psycho", "viral", "hubSheets"];

/** The Skills offered first for a push's Complementary Check: the ones a Patch most often puts to work. */
export const PUSH_SKILLS = ["Composition", "Photography/Film", "Wardrobe & Style", "Persuasion"];

export const DEFAULT_RULES = Object.freeze({
  maxAccounts: 3,
  // pushes an account gets a week (a calendar week, Monday to Sunday)
  pushPerWeek: 1,
  // the Core Rules' difficulty table: Professional, Heroic, Incredible, Legendary
  dv: { noticed: 17, trending: 21, viral: 24, breaks: 29 },
  // followers gained: 1d10 × this
  gain: { noticed: 50, trending: 500, viral: 5000, breaks: 10000 },
  // a critical failure is ratioed and loses 1d10 × this: what a Noticed Patch would have gained
  ratio: 50,
  tips: true,
  tipMult: 50,
  repEvery: 3,
  repMax: 3,
  followerSteps: [1000, 10000, 100000],
  topicBonus: 2,
  imageBonus: 1,
  // a Rocker's fans share it: +1 per fan group the account has made, up to this
  fanBonusMax: 3,
  // a Complementary Check (Core Rules, Chapter 02) for a push: the DV a relevant Skill must reach for its +1 (0: none)
  compDv: 15,
  // a Rocker's account gets one more push a week per this many Ranks of Charismatic Impact (0: none)
  rockerPushEvery: 5,
  factionBonus: 1,
  factionAt: 4,
  feedPrice: 50,
  nameAtRep: 5,
  autoPublish: false,
  urls: true,
  deadZone: true,
  mail: true,
  shareNumbers: true,
  news: Object.fromEntries(NEWS_SOURCES.map((k) => [k, true]))
});

/** The traction DVs before 1.32.0. */
const OLD_DV = { noticed: 13, trending: 17, viral: 21, breaks: 25 };
const OLD_GAIN = { noticed: 10, trending: 100, viral: 1000, breaks: 1000 };

const bool = (v, fallback) => (v === undefined || v === null ? fallback : v === true || v === "true" || v === "on" || v === 1);

export function normalizeRules(raw = {}) {
  const d = DEFAULT_RULES;
  const r = raw && typeof raw === "object" ? raw : {};
  const dv = {};
  let floor = 2;
  // Rules saved before 1.32.0 still holding the first defaults move to the difficulty table's; a GM's own numbers stay
  const stale = !(Number(r.dvRev) >= 2) && !!r.dv && TIERS.every((t) => Number(r.dv[t]) === OLD_DV[t]);
  // the same for the followers a push wins or loses, which were set for a push a day
  const oldGain = !(Number(r.gainRev) >= 2);
  const staleGain = oldGain && !!r.gain && TIERS.every((t) => Number(r.gain[t]) === OLD_GAIN[t]);
  for (const t of TIERS) {
    dv[t] = int((stale ? null : r.dv?.[t]) ?? d.dv[t], floor, 60);
    floor = dv[t] + 1;
  }
  const steps = (Array.isArray(r.followerSteps) ? r.followerSteps : String(r.followerSteps ?? "").split(/[,\s]+/))
    .map((n) => int(n, 0)).filter((n) => n > 0).sort((a, b) => a - b).slice(0, 6);
  return {
    maxAccounts: int(r.maxAccounts ?? d.maxAccounts, 1, 10),
    pushPerWeek: int(r.pushPerWeek ?? d.pushPerWeek, 0, 20),
    dv,
    dvRev: 2,
    gain: Object.fromEntries(TIERS.map((t) => [t, int((staleGain ? null : r.gain?.[t]) ?? d.gain[t], 0, 1_000_000)])),
    ratio: int((oldGain && Number(r.ratio) === 10 ? null : r.ratio) ?? d.ratio, 0, 100_000),
    gainRev: 2,
    tips: bool(r.tips, d.tips),
    tipMult: int(r.tipMult ?? d.tipMult, 0, 10_000),
    repEvery: int(r.repEvery ?? d.repEvery, 0, 10),
    repMax: int(r.repMax ?? d.repMax, 0, 10),
    followerSteps: steps.length || Array.isArray(r.followerSteps) ? steps : [...d.followerSteps],
    topicBonus: int(r.topicBonus ?? d.topicBonus, 0, 10),
    imageBonus: int(r.imageBonus ?? d.imageBonus, 0, 10),
    fanBonusMax: int(r.fanBonusMax ?? d.fanBonusMax, 0, 10),
    compDv: int(r.compDv ?? d.compDv, 0, 40),
    rockerPushEvery: int(r.rockerPushEvery ?? d.rockerPushEvery, 0, 10),
    factionBonus: int(r.factionBonus ?? d.factionBonus, 0, 10),
    factionAt: int(r.factionAt ?? d.factionAt, 1, 10),
    feedPrice: int(r.feedPrice ?? d.feedPrice, 0, 100_000),
    nameAtRep: int(r.nameAtRep ?? d.nameAtRep, 0, 11),
    autoPublish: bool(r.autoPublish, d.autoPublish),
    urls: bool(r.urls, d.urls),
    deadZone: bool(r.deadZone, d.deadZone),
    mail: bool(r.mail, d.mail),
    shareNumbers: bool(r.shareNumbers, d.shareNumbers),
    news: Object.fromEntries(NEWS_SOURCES.map((k) => [k, bool(r.news?.[k], d.news[k])]))
  };
}

/* ---------------------------------------- */
/*  Text                                     */
/* ---------------------------------------- */

const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u0008\u000b-\u001f]/g, "").trim().slice(0, max);
const oneLine = (v, max) => clean(v, max * 2).replace(/\s+/g, " ").slice(0, max);

/** A handle: letters, digits, _ . - and nothing else, without the leading @. */
export const cleanHandle = (v) => String(v ?? "").trim().replace(/^@+/, "").replace(/\s+/g, "_").replace(/[^\p{L}\p{N}_.-]/gu, "").slice(0, LIMITS.handle);
export const handleKey = (v) => cleanHandle(v).toLowerCase();

const IMAGE_EXT = /\.(?:png|jpe?g|webp|gif|avif|bmp|svg)$/i;

/**
 * A picture a post may show: a file in the world's storage or an http(s) address, ending in an
 * image extension. Anything else (scripts, data: addresses, other file types) is dropped.
 */
export function cleanImage(v) {
  const src = String(v ?? "").trim();
  if (!src || src.length > 600 || /[\s"'<>\\]/.test(src)) return "";
  const scheme = /^([a-z][a-z0-9+.-]*):/i.exec(src)?.[1]?.toLowerCase() ?? null;
  if (scheme && scheme !== "http" && scheme !== "https") return "";
  if (!scheme && (src.startsWith("//") || src.includes(".."))) return "";
  const path = src.split(/[?#]/)[0];
  return IMAGE_EXT.test(path) ? src : "";
}

/* ---------------------------------------- */
/*  The record                               */
/* ---------------------------------------- */

const idOk = (v) => (typeof v === "string" && /^[A-Za-z0-9_-]{1,32}$/.test(v) ? v : "");

function normalizeAccount(raw = {}) {
  const id = idOk(raw.id);
  const handle = cleanHandle(raw.handle);
  if (!id || !handle) return null;
  return {
    id,
    handle,
    actor: str(raw.actor),
    name: oneLine(raw.name, 60),
    bio: clean(raw.bio, LIMITS.bio),
    avatar: cleanImage(raw.avatar),
    followers: int(raw.followers, 0, 2_000_000_000),
    fans: int(raw.fans, 0, 9999),
    alt: !!raw.alt,
    npc: !!raw.npc,
    contact: str(raw.contact),
    created: int(raw.created, 0),
    // the week its pushes were counted in (accounts saved before 1.32.0 counted by the day: that count is dropped)
    pushWeek: Number.isFinite(Number(raw.pushWeek)) ? Math.floor(Number(raw.pushWeek)) : null,
    pushes: int(raw.pushes, 0, 999)
  };
}

const normalizeDate = (d) => (d && Number(d.year) && Number(d.month) && Number(d.day)
  ? { year: int(d.year, 1), month: int(d.month, 1, 12), day: int(d.day, 1, 31) } : null);

function normalizeReply(raw = {}) {
  const id = idOk(raw.id);
  const text = clean(raw.text, LIMITS.text);
  return id && text ? { id, account: idOk(raw.account), text, at: int(raw.at, 0) } : null;
}

export function normalizePost(raw = {}) {
  const id = idOk(raw.id);
  if (!id) return null;
  const kind = raw.kind === "news" ? "news" : "patch";
  const text = clean(raw.text, kind === "news" ? LIMITS.news : LIMITS.text);
  const headline = kind === "news" ? oneLine(raw.headline, LIMITS.headline) : "";
  const image = cleanImage(raw.image);
  if (!text && !image && !headline) return null;
  const pushed = raw.pushed && typeof raw.pushed === "object"
    ? { total: int(raw.pushed.total, 0, 999), tier: TIERS.includes(raw.pushed.tier) ? raw.pushed.tier : "", followers: Math.trunc(Number(raw.pushed.followers) || 0), eb: int(raw.pushed.eb, 0) }
    : null;
  const published = raw.published && typeof raw.published === "object"
    ? { roll: int(raw.published.roll, 0, 10), target: int(raw.published.target, 0, 20), believed: !!raw.published.believed }
    : null;
  return {
    id,
    kind,
    account: idOk(raw.account),
    feed: kind === "news" ? idOk(raw.feed) || WIRE : "",
    headline,
    text,
    image,
    at: int(raw.at, 0),
    date: normalizeDate(raw.date),
    topic: idOk(raw.topic),
    faction: oneLine(raw.faction, 40),
    replies: (Array.isArray(raw.replies) ? raw.replies : []).map(normalizeReply).filter(Boolean).slice(-LIMITS.replies),
    likes: [...new Set((Array.isArray(raw.likes) ? raw.likes : []).map(idOk).filter(Boolean))],
    pushed,
    published,
    pinned: !!raw.pinned,
    hidden: !!raw.hidden,
    breaking: !!raw.breaking,
    source: oneLine(raw.source, 24),
    byline: oneLine(raw.byline, 60)
  };
}

function normalizeFeed(raw = {}) {
  const id = idOk(raw.id);
  const name = oneLine(raw.name, 60);
  if (!id || !name) return null;
  return {
    id,
    name,
    blurb: clean(raw.blurb, 240),
    img: cleanImage(raw.img),
    price: id === WIRE ? 0 : int(raw.price, 0, 100_000),
    dv: id === WIRE ? 0 : int(raw.dv, 0, 40),
    contact: str(raw.contact),
    hub: !!raw.hub
  };
}

/** The whole record, made safe: unknown ids dropped, lists capped, the City Wire always there. */
export function normalizeSocial(raw = {}, wireName = "City Wire") {
  const r = raw && typeof raw === "object" ? raw : {};
  const accounts = {};
  const taken = new Set();
  for (const a of Object.values(r.accounts ?? {})) {
    const acc = normalizeAccount(a);
    if (!acc || accounts[acc.id] || taken.has(handleKey(acc.handle))) continue;
    taken.add(handleKey(acc.handle));
    accounts[acc.id] = acc;
  }
  const feeds = {};
  for (const f of Object.values(r.feeds ?? {})) {
    const feed = normalizeFeed(f);
    if (feed && !feeds[feed.id]) feeds[feed.id] = feed;
  }
  feeds[WIRE] ??= { id: WIRE, name: wireName, blurb: "", img: "", price: 0, dv: 0, contact: "", hub: false };
  const fix = (p) => {
    const post = normalizePost(p);
    if (!post) return null;
    if (post.kind === "patch" && !accounts[post.account]) return null;
    if (post.kind === "news" && !feeds[post.feed]) post.feed = WIRE;
    post.replies = post.replies.filter((x) => accounts[x.account]);
    post.likes = post.likes.filter((id) => accounts[id]);
    return post;
  };
  const seen = new Set();
  const once = (p) => p && !seen.has(p.id) && seen.add(p.id);
  let posts = (Array.isArray(r.posts) ? r.posts : []).map(fix).filter(once);
  if (posts.length > LIMITS.posts) {
    // the oldest unpinned ones go first
    const drop = posts.length - LIMITS.posts;
    const old = new Set(posts.filter((p) => !p.pinned).slice(0, drop).map((p) => p.id));
    posts = posts.filter((p) => !old.has(p.id));
  }
  const drafts = (Array.isArray(r.drafts) ? r.drafts : []).map((p) => fix({ ...p, kind: "news" })).filter(once).slice(-LIMITS.drafts);
  const subs = {};
  for (const [actor, list] of Object.entries(r.subs ?? {})) {
    const mine = {};
    for (const [feedId, sub] of Object.entries(list ?? {})) {
      if (!feeds[feedId] || feedId === WIRE) continue;
      mine[feedId] = { paid: Math.floor(Number(sub?.paid) || 0) };
    }
    if (Object.keys(mine).length) subs[actor] = mine;
  }
  const topics = [];
  for (const t of Array.isArray(r.topics) ? r.topics : []) {
    const id = idOk(t?.id);
    const name = oneLine(t?.name, 40);
    if (id && name && !topics.some((x) => x.id === id)) topics.push({ id, name });
  }
  const friends = [];
  for (const f of Array.isArray(r.friends) ? r.friends : []) {
    const a = idOk(f?.a);
    const b = idOk(f?.b);
    if (!accounts[a] || !accounts[b] || a === b || friends.some((x) => pairOf(x, a, b))) continue;
    friends.push({ a, b, status: f.status === "friends" ? "friends" : "asked", at: int(f.at, 0) });
  }
  const mail = {};
  for (const [messageId, postId] of Object.entries(r.mail ?? {}).slice(-LIMITS.mail)) {
    if (typeof postId === "string" && postId) mail[messageId] = postId;
  }
  return {
    accounts,
    feeds,
    posts,
    drafts,
    subs,
    topics: topics.slice(-LIMITS.topics),
    friends,
    mail,
    imported: (Array.isArray(r.imported) ? r.imported : []).filter((x) => typeof x === "string").slice(-LIMITS.imported),
    contact: str(r.contact)
  };
}

const pairOf = (f, a, b) => (f.a === a && f.b === b) || (f.a === b && f.b === a);

/** The friendship between two accounts, if any: { a, b, status }. `a` asked. */
export const friendship = (state, a, b) => state.friends.find((f) => pairOf(f, a, b)) ?? null;
export const areFriends = (state, a, b) => friendship(state, a, b)?.status === "friends";

/** A character's accounts, the main one first. */
export const accountsOf = (state, actorUuid) => Object.values(state.accounts)
  .filter((a) => a.actor && a.actor === actorUuid && !a.npc)
  .sort((a, b) => Number(a.alt) - Number(b.alt) || a.created - b.created);

/* ---------------------------------------- */
/*  Time                                     */
/* ---------------------------------------- */

/** A day number, a week number and a month number from the calendar's date, or from world time without one. */
export function clock(date, worldTime = 0) {
  const d = normalizeDate(date);
  // the week: a real day count from the date (months as the calendar has them), cut at Monday
  if (d) return { day: d.year * 372 + (d.month - 1) * 31 + d.day, month: d.year * 12 + d.month, week: Math.floor((Math.floor(Date.UTC(d.year, d.month - 1, d.day) / 86400000) + 3) / 7) };
  const days = Math.floor((Number(worldTime) || 0) / 86400);
  return { day: days, month: Math.floor(days / 30), week: Math.floor(days / 7) };
}

/* ---------------------------------------- */
/*  Traction                                 */
/* ---------------------------------------- */

/** +1 per so many points of Reputation, up to a cap. */
export const reputationBonus = (rep, rules) => (rules.repEvery > 0 ? Math.min(rules.repMax, Math.floor(Math.max(0, Number(rep) || 0) / rules.repEvery)) : 0);

/**
 * A Media's evidence, as Publishing counts it (Core Rules, Chapter 04): +1 for one verifiable piece in the Patch,
 * and +2 more for more than four. Index: 0 none, 1 one piece, 2 more than four.
 */
export const EVIDENCE = [0, 1, 3];

/** A Media's Believability by Credibility Rank: how many in 10 believe a published story (Core Rules, Chapter 04). */
export const believability = (rank) => [0, 2, 2, 3, 3, 4, 4, 5, 5, 6, 7][Math.max(0, Math.min(10, Math.floor(Number(rank) || 0)))];

/** The Credibility table's row for a Rank: the key of its Audience and Impact lines. */
export const credBand = (rank) => { const r = Math.floor(Number(rank) || 0); return r >= 10 ? "r10" : r >= 9 ? "r9" : r >= 7 ? "r7" : r >= 5 ? "r5" : r >= 3 ? "r3" : "r1"; };

/**
 * What a Media's 1d10 must not beat to be believed: their Believability, the evidence in the story, and how far its
 * Patch travelled when pushed (+1 Trending, +2 Viral or better).
 */
export const publishTarget = ({ rank = 0, evidence = 0, tier = "" } = {}) =>
  believability(rank) + (EVIDENCE[Math.floor(Number(evidence) || 0)] ?? 0) + (tier === "trending" ? 1 : tier === "viral" || tier === "breaks" ? 2 : 0);

/** +1 for each follower step the account has reached. */
export const followerBonus = (followers, rules) => rules.followerSteps.filter((n) => (Number(followers) || 0) >= n).length;

/**
 * The bonuses a push gets, as the roll dialog shows them: [{ key, value }].
 * @param {object} o - { reputation, followers, topic: rides a trending topic, image: has a picture,
 *   standing: the poster's Standing with the faction the Patch tags (null: none tagged) }
 */
export function pushMods({ reputation = 0, followers = 0, topic = false, image = false, standing = null, fans = 0 } = {}, rules = DEFAULT_RULES) {
  const mods = [
    { key: "reputation", value: reputationBonus(reputation, rules) },
    { key: "followers", value: followerBonus(followers, rules) },
    { key: "topic", value: topic ? rules.topicBonus : 0 },
    { key: "image", value: image ? rules.imageBonus : 0 },
    { key: "fans", value: Math.min(rules.fanBonusMax, Math.max(0, Number(fans) || 0)) },
    { key: "faction", value: standing !== null && Math.abs(Number(standing) || 0) >= rules.factionAt ? rules.factionBonus : 0 }
  ];
  return mods.filter((m) => m.value);
}

/** The tier a roll total reaches: "" when it sinks. */
export function tierFor(total, rules = DEFAULT_RULES) {
  let hit = "";
  for (const t of TIERS) if ((Number(total) || 0) >= rules.dv[t]) hit = t;
  return hit;
}

/**
 * What a push is worth, given the dice the GM's client rolled.
 * @param {string} tier - "" (sank) or a TIERS key
 * @param {object} o - { d10, d6, critFail, rocker }
 * @returns {{followers: number, eb: number, fans: number, reputation: boolean, news: boolean}}
 */
export function pushReward(tier, { d10 = 0, d6 = 0, critFail = false, rocker = false, media = false } = {}, rules = DEFAULT_RULES) {
  if (!tier) return { followers: critFail ? -d10 * rules.ratio : 0, eb: 0, fans: 0, reputation: false, news: false };
  const big = tier === "viral" || tier === "breaks";
  return {
    followers: d10 * rules.gain[tier],
    eb: big && rules.tips ? d6 * rules.tipMult : 0,
    // a Rocker's Patch that trends makes a small group of fans; one the whole city sees, a crowd of them
    fans: !rocker || tier === "noticed" ? 0 : big ? 2 : 1,
    reputation: big,
    // the City Wire picks up whatever breaks the Data Pool, and a Media's story as soon as it goes viral
    news: tier === "breaks" || (media && big)
  };
}

/** How many pushes a week an account gets: the rule's, and a Rocker's extra by Charismatic Impact Rank (-1: not a Rocker). */
export const pushLimit = (rockerRank = -1, rules = DEFAULT_RULES) =>
  rules.pushPerWeek + (rockerRank >= 0 && rules.rockerPushEvery > 0 ? Math.floor(rockerRank / rules.rockerPushEvery) : 0);

/** Which dice a push needs: followers gained, or lost to a ratio, on a d10; tips on a d6. */
export const pushDice = (tier, { critFail = false } = {}, rules = DEFAULT_RULES) => ({
  d10: tier ? rules.gain[tier] > 0 : critFail && rules.ratio > 0,
  d6: (tier === "viral" || tier === "breaks") && rules.tips && rules.tipMult > 0
});

/* ---------------------------------------- */
/*  Street Cred bands (for the news)         */
/* ---------------------------------------- */

/** A Standing worth a headline: trusted or better, marked or worse. */
export const standingBand = (v) => {
  const n = Number(v) || 0;
  if (n >= 10) return "legend";
  if (n >= 8) return "made";
  if (n >= 6) return "inner";
  if (n >= 4) return "trusted";
  if (n <= -9) return "kos";
  if (n <= -7) return "hunted";
  if (n <= -5) return "marked";
  return "";
};

/** A Heat worth a headline: wanted and up. */
export const heatBand = (v) => {
  const n = Number(v) || 0;
  if (n >= 9) return "enemy";
  if (n >= 7) return "mostWanted";
  if (n >= 5) return "wanted";
  return "";
};

/**
 * The Street Cred changes worth a story, from one person's log (newest first) since `since`.
 * @returns {Array<{what: "standing"|"heat", up: boolean, band: string, name: string, key: string, at: number}>}
 */
export function credNews(log = [], since = 0) {
  const out = [];
  for (const e of Array.isArray(log) ? log : []) {
    if (!(Number(e?.at) > since)) continue;
    const from = Number(e.from) || 0;
    const to = Number(e.to) || 0;
    if (e.what === "standing") {
      const band = standingBand(to);
      if (band && band !== standingBand(from) && Math.abs(to) > Math.abs(from)) out.push({ what: "standing", up: to > 0, band, name: String(e.name ?? ""), key: String(e.key ?? ""), at: Number(e.at) });
    }
    else if (e.what === "heat") {
      const band = heatBand(to);
      if (band && band !== heatBand(from) && to > from) out.push({ what: "heat", up: true, band, name: "", key: "ncpd", at: Number(e.at) });
    }
  }
  return out.reverse();
}

/* ---------------------------------------- */
/*  Who sees what                            */
/* ---------------------------------------- */

/** Whether a character reads a feed's stories in full: the City Wire, a free feed that needs no finding, or one they subscribe to. */
export function reads(state, actorUuid, feedId) {
  const feed = state.feeds[feedId];
  if (!feed) return false;
  if (feedId === WIRE || (!feed.price && !feed.dv)) return true;
  return !!state.subs[actorUuid]?.[feedId];
}

/** Newest first (the record keeps them in the order they were posted), pinned on top. */
export const sortPosts = (posts) => posts.map((p, i) => [p, i]).sort((a, b) => Number(b[0].pinned) - Number(a[0].pinned) || b[1] - a[1]).map((x) => x[0]);
