import { test } from "node:test";
import assert from "node:assert/strict";
import { makeActor, asUser, chat, dice, callHook, missingKeys, loadTemplates, render } from "./helpers/foundry.mjs";

const M = "cpr-neon-at-home";
const HUB = "cpr-neon-hub";
const NCM = "cpr-neon-combat-manager";
const MSG = "night-city-messenger";

const { Settings } = await import("../scripts/settings.js");
const { RulesConfig } = await import("../scripts/apps/rules-config.js");
Settings.register(RulesConfig);
await import("../scripts/main.js");
const { CPR } = await import("../scripts/cpr.js");
const { SocialOps, SOCIAL_PUSH } = await import("../scripts/home/social-ops.js");
const { SocialNews } = await import("../scripts/home/social-news.js");
const { SocialMsg } = await import("../scripts/home/social-msg.js");
const { SocialApp } = await import("../scripts/apps/social-app.js");
const S = await import("../scripts/data/social.js");
SocialOps.init();
loadTemplates();

/** A player's request reaches the GM's client: here the same one (the socket runs the GM's handler). */
async function withGM(fn) {
  game.users.activeGM.isSelf = true;
  try {
    return await fn();
  } finally {
    delete game.users.activeGM.isSelf;
  }
}

let rolled = [];
/** The next system rolls come out at this total (null: the dialog is cancelled). */
function rolls(total, { critFail = false } = {}) {
  rolled = [];
  CPR.skillCheck = async (actor, skill, opts = {}) => {
    rolled.push({ actor: actor.name, skill, stat: opts.stat, mods: opts.mods ?? [] });
    return total === null ? null : { total, html: "<roll>", critFail, critSuccess: false };
  };
}

function character(name, roles = [], { rep = 0, eb = 1000, skills = [] } = {}) {
  const actor = makeActor({ name, type: "character", system: { stats: { cool: { value: 6 }, int: { value: 5 }, tech: { value: 4 } }, reputation: { value: rep }, wealth: { value: eb, transactions: [] } } }, [
    ...roles.map(([role, rank], i) => ({ _id: `role${i}`, name: role, type: "role", system: { rank, abilities: [] } })),
    ...skills.map(([skill, level, stat], i) => ({ _id: `skill${i}`, name: skill, type: "skill", system: { level, stat } }))
  ]);
  actor.hasPlayerOwner = true;
  return actor;
}

const reset = async () => {
  await game.settings.set(M, "social", {});
  await game.settings.set(M, "socialRules", {});
  chat.length = 0;
  game.time.worldTime = 0;
  SocialOps._month = null;
};
const account = async (actor, handle) => (await SocialOps.createAccount(actor, { handle })).id;

/* ------------------------------------------ */

test("the rules: defaults, clamped and kept in order", () => {
  const r = S.normalizeRules({});
  assert.deepEqual(r.dv, { noticed: 13, trending: 17, viral: 21, breaks: 25 });
  assert.equal(r.feedPrice, 50);
  assert.equal(r.autoPublish, false, "the module's stories wait for the GM by default");
  assert.ok(S.NEWS_SOURCES.every((k) => r.news[k] === true));
  const odd = S.normalizeRules({ dv: { noticed: 20, trending: 10, viral: 5, breaks: 1 }, followerSteps: "500, 20", tips: false, news: { chase: false } });
  assert.deepEqual(odd.dv, { noticed: 20, trending: 21, viral: 22, breaks: 23 }, "each tier stays above the one before");
  assert.deepEqual(odd.followerSteps, [20, 500]);
  assert.equal(odd.tips, false);
  assert.equal(odd.news.chase, false);
  assert.equal(odd.news.gig, true);
});

test("traction: the bonuses, the tier and what it's worth", () => {
  const r = S.normalizeRules({});
  assert.deepEqual(S.pushMods({ reputation: 7, followers: 12000, topic: true, image: true, standing: -5 }, r), [
    { key: "reputation", value: 2 }, { key: "followers", value: 2 }, { key: "topic", value: 2 }, { key: "image", value: 1 }, { key: "faction", value: 1 }
  ]);
  assert.deepEqual(S.pushMods({ reputation: 2, followers: 10, standing: 3 }, r), [], "nothing under the thresholds");
  assert.equal(S.reputationBonus(10, r), 3, "capped");
  assert.equal(S.tierFor(12, r), "");
  assert.equal(S.tierFor(13, r), "noticed");
  assert.equal(S.tierFor(20, r), "trending");
  assert.equal(S.tierFor(21, r), "viral");
  assert.equal(S.tierFor(30, r), "breaks");
  assert.deepEqual(S.pushReward("", { d6: 4, critFail: true }, r), { followers: -40, eb: 0, fans: 0, reputation: false, news: false });
  assert.deepEqual(S.pushReward("", {}, r), { followers: 0, eb: 0, fans: 0, reputation: false, news: false });
  assert.deepEqual(S.pushReward("noticed", { d10: 7, rocker: true }, r), { followers: 70, eb: 0, fans: 0, reputation: false, news: false });
  assert.deepEqual(S.pushReward("trending", { d10: 3, rocker: true }, r), { followers: 300, eb: 0, fans: 1, reputation: false, news: false });
  assert.deepEqual(S.pushReward("viral", { d10: 5, d6: 2 }, r), { followers: 5000, eb: 100, fans: 0, reputation: true, news: false });
  assert.equal(S.pushReward("breaks", { d10: 1, d6: 1 }, r).news, true);
  assert.equal(S.pushReward("viral", { d10: 5, d6: 6 }, S.normalizeRules({ tips: false })).eb, 0, "tips are the GM's switch");
});

test("pictures: a world file or a web address that ends like an image, and nothing else", () => {
  assert.equal(S.cleanImage("worlds/nc/patch/selfie.webp"), "worlds/nc/patch/selfie.webp");
  assert.equal(S.cleanImage("https://assets.forge-vtt.com/abc/selfie.PNG?v=2"), "https://assets.forge-vtt.com/abc/selfie.PNG?v=2");
  for (const bad of ["javascript:alert(1)", "data:image/png;base64,AAAA", "worlds/nc/notes.pdf", "x.png\" onerror=\"1", "../../secret.png", "//evil.example/x.png", "file:///etc/x.png", ""]) {
    assert.equal(S.cleanImage(bad), "", bad);
  }
  assert.equal(S.cleanHandle("  @Kerry Eurodyne!! "), "Kerry_Eurodyne");
});

test("the record: junk is dropped, the City Wire is always there", () => {
  const s = S.normalizeSocial({
    accounts: { a: { id: "a", handle: "one" }, b: { id: "b", handle: "ONE" }, c: { id: "c", handle: "" } },
    posts: [{ id: "p1", account: "a", text: "hi", likes: ["a", "zz"], replies: [{ id: "r", account: "gone", text: "x" }] }, { id: "p2", account: "gone", text: "orphan" }, { id: "p3", kind: "news", feed: "nowhere", headline: "H" }],
    subs: { "Actor.x": { wire: { paid: 1 }, nowhere: { paid: 1 } } },
    friends: [{ a: "a", b: "a" }, { a: "a", b: "zz" }]
  }, "City Wire");
  assert.deepEqual(Object.keys(s.accounts), ["a"], "a handle is one account's, whatever the case");
  assert.deepEqual(s.posts.map((p) => p.id), ["p1", "p3"]);
  assert.deepEqual(s.posts[0].likes, ["a"]);
  assert.equal(s.posts[0].replies.length, 0);
  assert.equal(s.posts[1].feed, S.WIRE);
  assert.equal(s.feeds[S.WIRE].name, "City Wire");
  assert.deepEqual(s.subs, {});
  assert.deepEqual(s.friends, []);
});

test("Street Cred's log: only a band crossed in the direction of trouble or trust is a story", () => {
  const log = [
    { at: 50, what: "heat", key: "ncpd", from: 4, to: 6 },
    { at: 40, what: "standing", key: "maelstrom", name: "Maelstrom", from: -4, to: -5 },
    { at: 30, what: "standing", key: "mox", name: "The Mox", from: 3, to: 4 },
    { at: 20, what: "standing", key: "mox", name: "The Mox", from: 1, to: 2 },
    { at: 10, what: "standing", key: "old", name: "Old", from: 0, to: 9 }
  ];
  const news = S.credNews(log, 15);
  assert.deepEqual(news.map((n) => [n.what, n.band, n.up]), [["standing", "trusted", true], ["standing", "marked", false], ["heat", "wanted", true]]);
  assert.deepEqual(S.credNews([{ at: 60, what: "standing", from: 6, to: 4 }, { at: 61, what: "heat", from: 6, to: 5 }], 0), [], "cooling off isn't news");
});

/* ------------------------------------------ */

test("accounts: a character's first carries their name, the rest are alts, up to the GM's limit", async () => {
  await reset();
  const a = character("Vex");
  asUser(false);
  try {
    assert.throws(() => SocialOps.createAccount(a, { handle: "!!!" }), /needs a handle/);
    const main = await withGM(() => SocialOps.createAccount(a, { handle: "@vex", bio: "Solo for hire" }));
    const alt = await withGM(() => SocialOps.createAccount(a, { handle: "nobody_2070" }));
    await assert.rejects(withGM(() => SocialOps.createAccount(a, { handle: "VEX" })), /@VEX is taken/);
    await withGM(() => SocialOps.createAccount(a, { handle: "third" }));
    await assert.rejects(withGM(() => SocialOps.createAccount(a, { handle: "fourth" })), /3 accounts at most/);
    const s = SocialOps.state;
    assert.equal(s.accounts[main.id].alt, false);
    assert.equal(s.accounts[main.id].handle, "vex");
    assert.equal(s.accounts[alt.id].alt, true);
    assert.deepEqual(S.accountsOf(s, a.uuid).map((x) => x.handle), ["vex", "nobody_2070", "third"]);
    await assert.rejects(withGM(() => SocialOps.createNpc({ handle: "n54" })), /Only the GM/);
  } finally {
    asUser(true);
  }
  const npc = await SocialOps.createNpc({ handle: "N54_News", name: "N54", followers: 2_000_000 });
  assert.equal(SocialOps.state.accounts[npc.id].npc, true);
  assert.equal(SocialOps.state.accounts[npc.id].followers, 2_000_000);
});

test("someone else's account isn't yours to post from", async () => {
  await reset();
  const a = character("Owner");
  const id = await account(a, "owner");
  asUser(false);
  a.testUserPermission = () => false;
  try {
    await assert.rejects(withGM(() => SocialOps.post(id, { text: "hijacked" })), /can't open that/);
    assert.equal(SocialOps.state.posts.length, 0);
  } finally {
    a.testUserPermission = () => true;
    asUser(true);
  }
});

test("a Patch: text and a picture, replies and likes; a bad picture is refused", async () => {
  await reset();
  const a = character("Poster");
  const b = character("Reader");
  const pa = await account(a, "poster");
  const pb = await account(b, "reader");
  await assert.rejects(SocialOps.post(pa, { text: "" }), /nothing to post/);
  await assert.rejects(SocialOps.post(pa, { text: "look", image: "worlds/x/malware.exe" }), /isn't a picture/);
  const post = await SocialOps.post(pa, { text: "  Night City never sleeps  ", image: "worlds/nc/skyline.webp" });
  let p = SocialOps.state.posts[0];
  assert.equal(p.id, post.id);
  assert.equal(p.text, "Night City never sleeps");
  assert.equal(p.image, "worlds/nc/skyline.webp");
  await SocialOps.reply(pb, p.id, "preem shot");
  await SocialOps.like(pb, p.id);
  await SocialOps.like(pa, p.id);
  await SocialOps.like(pa, p.id);
  p = SocialOps.state.posts[0];
  assert.deepEqual(p.replies.map((r) => [r.account, r.text]), [[pb, "preem shot"]]);
  assert.deepEqual(p.likes, [pb], "a second like takes it back");
  await SocialOps.moderate(p.id, "hide");
  assert.equal(SocialOps.state.posts[0].hidden, true);
  await SocialOps.remove(p.id, p.replies[0].id);
  assert.equal(SocialOps.state.posts[0].replies.length, 0);
  await SocialOps.remove(p.id);
  assert.equal(SocialOps.state.posts.length, 0);
});

test("pushing a Patch: a Rocker rolls Charismatic Impact, on the system's card, and gains followers", async () => {
  await reset();
  const a = character("Kerry", [["Rockerboy", 6]], { rep: 6 });
  const id = await account(a, "kerry");
  await SocialOps.topic("NightCityRiots");
  const topic = SocialOps.state.topics[0].id;
  const post = await SocialOps.post(id, { text: "New single drops at midnight", image: "worlds/nc/cover.png", topic });
  rolls(19);
  dice.next = [4];
  const res = await SocialOps.push(a, post.id);
  assert.deepEqual(rolled[0], { actor: "Kerry", skill: "__Charismatic Impact", stat: "cool", mods: [
    { value: 6, source: "Charismatic Impact" }, { value: 2, source: "Reputation" }, { value: 2, source: "Trending topic" }, { value: 1, source: "Picture" }
  ] });
  assert.deepEqual(res, { ok: true, tier: "trending", followers: 400, eb: 0 });
  const s = SocialOps.state;
  assert.equal(s.accounts[id].followers, 400);
  assert.equal(s.accounts[id].fans, 1, "a Rocker's trending Patch makes fans");
  assert.deepEqual(s.posts[0].pushed, { total: 19, tier: "trending", followers: 400, eb: 0 });
  const card = chat.at(-1);
  assert.equal(chat.at(-2).content, "<roll>", "the system's roll card first, the roller's own message");
  assert.doesNotMatch(card.content, /<roll>/, "the GM's card carries none of the player's markup");
  assert.match(card.content, /trending/);
  assert.match(card.content, /\+400 followers/);
  assert.equal(card.rolls[0].formula, "1d10", "the followers die is in the message");
  assert.doesNotMatch(card.content, /data-nah-social="rep"/, "no Reputation button below viral");
  assert.match(card.content, /data-nah-social-you[^>]*>.*Your Patch is trending/, "the poster's notice is on the card");
  assert.match(card.content, /data-nah-social-gm[^>]*>GM: pushed at 19\. Viral starts at 21\./, "and the GM's line");
  await assert.rejects(SocialOps.push(a, post.id), /already been pushed/);
  const second = await SocialOps.post(id, { text: "encore" });
  await assert.rejects(SocialOps.push(a, second.id), /used its pushes for today/);
  assert.equal(SocialOps.pushesLeft(SocialOps.state.accounts[id]), 0);
  game.time.worldTime = 86400 * 2;
  assert.equal(SocialOps.pushesLeft(SocialOps.state.accounts[id]), 1, "a new day, a new push");
});

test("pushing: a Media rolls Credibility, anyone else their best fitting Skill; a cancelled roll costs nothing", async () => {
  await reset();
  const media = character("Lyra", [["Media", 4]]);
  const solo = character("Vex", [["Solo", 5]], { skills: [["Composition", 2, "int"], ["Wardrobe & Style", 6, "cool"]] });
  const plain = character("Nobody");
  assert.deepEqual(SocialOps.pushRoll(media), { skill: "__Credibility", stat: "cool", rank: 4, label: "Credibility", rocker: false });
  assert.equal(SocialOps.pushRoll(solo).skill, "Wardrobe & Style");
  assert.equal(SocialOps.pushRoll(plain).skill, "__Patchwork", "none of the Skills: COOL alone");
  const id = await account(solo, "vex");
  const post = await SocialOps.post(id, { text: "fit check" });
  rolls(null);
  assert.equal(await SocialOps.push(solo, post.id), null);
  assert.equal(SocialOps.state.posts[0].pushed, null);
  assert.equal(SocialOps.pushesLeft(SocialOps.state.accounts[id]), 1);
  rolls(9, { critFail: true });
  dice.next = [3];
  const res = await SocialOps.push(solo, post.id);
  assert.equal(res.tier, "");
  assert.equal(SocialOps.state.accounts[id].followers, 0, "nobody to lose yet");
  assert.match(chat.at(-1).content, /ratioed/);
  assert.equal(chat.at(-1).rolls[0].formula, "1d6");
});

test("an alt's push doesn't say who is behind it: the roll goes to its owner and the GM, the card is signed with the handle", async () => {
  await reset();
  const a = character("Quiet One", [["Rockerboy", 4]]);
  await account(a, "quiet_one");
  const alt = await account(a, "ghost_in_watson");
  assert.equal(SocialOps.state.accounts[alt].alt, true);
  const post = await SocialOps.post(alt, { text: "you didn't hear this from me" });
  rolls(14);
  dice.next = [2];
  await SocialOps.push(a, post.id);
  const [roll, card] = chat.slice(-2);
  assert.equal(roll.content, "<roll>");
  assert.ok(Array.isArray(roll.whisper), "the roll card names the character, so it's whispered");
  assert.deepEqual(card.speaker, { alias: "@ghost_in_watson" });
  assert.equal(card.whisper, undefined, "the traction card is public");
  assert.doesNotMatch(card.content, /Quiet One/);
});

test("a viral Patch: tips, a GM's +1 Reputation button (once), and the one that breaks the Data Pool is news", async () => {
  await reset();
  const a = character("Star", [["Rockerboy", 8]], { rep: 4, eb: 100 });
  const id = await account(a, "star");
  const post = await SocialOps.post(id, { text: "I saw what Arasaka did" });
  rolls(26);
  dice.next = [5, 3];
  const res = await SocialOps.push(a, post.id);
  assert.deepEqual(res, { ok: true, tier: "breaks", followers: 5000, eb: 150 });
  assert.equal(CPR.wealth(a), 250);
  const card = chat.find((m) => m.flags?.[M]?.[SOCIAL_PUSH]);
  assert.match(card.content, /data-nah-social="rep"/);
  assert.deepEqual(card.rolls.map((r) => r.formula), ["1d10", "1d6"]);
  const s = SocialOps.state;
  assert.equal(s.drafts.length, 1, "held on the News Desk");
  assert.match(s.drafts[0].headline, /everyone is sharing/);
  assert.equal(s.drafts[0].source, "viral");
  assert.equal(s.posts.length, 1);
  // the button: on the GM's own card only, the GM's to press, and only once
  assert.equal(await SocialOps.grantReputation(card), null, "a card that isn't the GM's does nothing");
  card.author = { isGM: true };
  asUser(false);
  assert.equal(await SocialOps.grantReputation(card), null);
  asUser(true);
  assert.equal(await SocialOps.grantReputation(card), true);
  assert.equal(a.system.reputation.value, 5);
  assert.equal(await SocialOps.grantReputation(card), null);
  assert.equal(a.system.reputation.value, 5);
  // publish the story from the desk
  await SocialOps.draft(s.drafts[0].id, "publish", { headline: "Rocker names Arasaka" });
  const after = SocialOps.state;
  assert.equal(after.drafts.length, 0);
  assert.equal(after.posts.at(-1).kind, "news");
  assert.equal(after.posts.at(-1).headline, "Rocker names Arasaka");
  assert.equal(after.posts.at(-1).feed, S.WIRE);
});

test("Screamsheet feeds: the GM makes them, a character pays by the month, a DV has to be found, and a broke one lapses", async () => {
  await reset();
  const a = character("Reader", [], { eb: 120 });
  asUser(false);
  await assert.rejects(withGM(() => SocialOps.saveFeed({ name: "Mine" })), /Only the GM/);
  asUser(true);
  const feed = (await SocialOps.saveFeed({ name: "Insider Trading Today", blurb: "Markets" })).id;
  await assert.rejects(SocialOps.saveFeed({ name: "Bad", img: "worlds/x/logo.exe" }), /isn't a picture/);
  const open = (await SocialOps.saveFeed({ name: "Free Press", price: 0 })).id;
  assert.equal(S.reads(SocialOps.state, a.uuid, open), true, "free and in plain sight: everyone reads it");
  const hidden = (await SocialOps.saveFeed({ name: "The Dirt", price: 0, dv: 15 })).id;
  assert.equal(SocialOps.state.feeds[feed].price, 50, "the lifestyle chapter's price by default");
  await SocialOps.news({ feed, headline: "Petrochem slides", text: "Sell." });
  assert.equal(S.reads(SocialOps.state, a.uuid, feed), false);
  assert.equal(S.reads(SocialOps.state, a.uuid, S.WIRE), true);
  await SocialOps.subscribe(a, feed);
  assert.equal(CPR.wealth(a), 70);
  assert.equal(S.reads(SocialOps.state, a.uuid, feed), true);
  // one with a DV: Library Search, on the card
  asUser(false);
  rolls(12);
  const miss = await withGM(() => SocialOps.subscribe(a, hidden));
  assert.equal(miss.found, false);
  assert.equal(rolled[0].skill, "Library Search");
  assert.match(chat.at(-1).content, /12 vs DV15/);
  assert.equal(chat.at(-2).content, "<roll>");
  assert.equal(S.reads(SocialOps.state, a.uuid, hidden), false);
  rolls(16);
  await withGM(() => SocialOps.subscribe(a, hidden));
  asUser(true);
  assert.equal(S.reads(SocialOps.state, a.uuid, hidden), true);
  // the month turns: 70eb covers one more, then it lapses; the free one stays
  assert.equal(await SocialOps.renew(), false, "same month: nothing to do");
  game.time.worldTime = 86400 * 31;
  await SocialOps.renew();
  assert.equal(CPR.wealth(a), 20);
  game.time.worldTime = 86400 * 61;
  chat.length = 0;
  await SocialOps.renew();
  assert.equal(CPR.wealth(a), 20);
  assert.equal(S.reads(SocialOps.state, a.uuid, feed), false);
  assert.equal(S.reads(SocialOps.state, a.uuid, hidden), true);
  assert.match(chat[0].content, /has lapsed/);
  assert.ok(Array.isArray(chat[0].whisper));
  await SocialOps.unsubscribe(a, hidden);
  assert.deepEqual(SocialOps.state.subs, {});
});

test("city news: the module's stories respect their switches and wait for the GM unless told otherwise", async () => {
  await reset();
  assert.equal((await SocialOps.report("chase", { headline: "Chase on the 101", text: "Wrecks." })).ok, true);
  assert.equal(SocialOps.state.drafts.length, 1);
  assert.equal(SocialOps.state.posts.length, 0);
  await SocialOps.draft(SocialOps.state.drafts[0].id, "drop");
  assert.equal(SocialOps.state.drafts.length, 0);
  await SocialOps.saveRules({ autoPublish: true, news: { gig: false } });
  assert.equal(await SocialOps.report("gig", { headline: "Job done", text: "x" }), null, "switched off");
  await SocialOps.report("chase", { headline: "Chase on the 101", text: "Wrecks." });
  assert.deepEqual(SocialOps.state.posts.map((p) => [p.kind, p.feed, p.headline, p.source]), [["news", S.WIRE, "Chase on the 101", "chase"]]);
  // a breaking story from the GM is a chat card too
  chat.length = 0;
  await SocialOps.news({ headline: "Blackout in Watson", text: "Dark.", breaking: true });
  assert.match(chat[0].content, /Breaking/);
  assert.match(chat[0].content, /Blackout in Watson/);
  asUser(false);
  await assert.rejects(withGM(() => SocialOps.news({ headline: "fake" })), /Only the GM/);
  asUser(true);
});

test("city news: what Neon Hub and Neon Combat Manager record becomes a story", async () => {
  await reset();
  await SocialOps.saveRules({ autoPublish: true });
  const a = character("Known", [], { rep: 6 });
  const b = character("Unknown", [], { rep: 1 });
  SocialNews._boot = 0;
  const headlines = () => SocialOps.state.posts.map((p) => p.headline);
  const settle = () => SocialOps._chain;
  // Reputation going up
  SocialNews._rep.set(a.id, 6);
  a.system.reputation.value = 7;
  SocialNews.reputation(a, { system: { reputation: { value: 7 } } });
  await settle();
  assert.deepEqual(headlines(), ["A name to know: Known"]);
  SocialNews.reputation(a, { system: { wealth: { value: 1 } } });
  // a gig moved to completed (Neon Hub's journal page flag)
  const page = { id: "pg1", uuid: "JournalEntry.j.JournalEntryPage.pg1", flags: { [HUB]: { page: { kind: "gig", data: { status: "active", location: "Kabuki", client: "Wakako" } } } } };
  SocialNews.page(page, true);
  page.flags[HUB].page.data.status = "completed";
  SocialNews.page(page);
  await settle();
  assert.match(headlines().at(-1), /Kabuki/);
  // a published Hub screamsheet is carried on a feed of its masthead, once
  const sheet = { id: "pg2", uuid: "JournalEntry.j.JournalEntryPage.pg2", flags: { [HUB]: { page: { kind: "screamsheet", data: { masthead: "Night City Today", published: true, stories: [{ headline: "Mayor resigns", body: "<p>Again.</p>" }, { headline: "", body: "" }] } } } } };
  SocialNews.page(sheet);
  await settle();
  SocialNews.page(sheet);
  await settle();
  const s = SocialOps.state;
  const nct = Object.values(s.feeds).find((f) => f.name === "Night City Today");
  assert.ok(nct?.hub);
  assert.equal(nct.price, 0);
  assert.deepEqual(s.posts.filter((p) => p.feed === nct.id).map((p) => [p.headline, p.text]), [["Mayor resigns", "Again."]]);
  // a security response and a chase, from the combat's flags
  const combat = { id: "c1", flags: { [NCM]: { alert: { called: false }, chase: { ended: false } } } };
  SocialNews.combat(combat);
  combat.flags[NCM].alert.called = true;
  SocialNews.combat(combat);
  combat.flags[NCM].chase.ended = true;
  SocialNews.combat(combat);
  SocialNews.combat(combat);
  await settle();
  assert.deepEqual(headlines().slice(-2), ["Armed response called to break-in", "High-speed chase tears through Night City"]);
  // Extreme Cyberpsychosis: an unknown isn't named
  SocialNews.condition(b, { id: "extremeCyberpsychosis" });
  SocialNews.condition(b, { id: "extremeCyberpsychosis" });
  await settle();
  const psycho = SocialOps.state.posts.filter((p) => p.source === "psycho");
  assert.equal(psycho.length, 1);
  assert.match(psycho[0].text, /an unidentified party/);
  assert.doesNotMatch(psycho[0].text, /Unknown/);
});

test("city news: with Neon Hub 1.40 and Neon Combat Manager 1.83 their hooks are the source, and the old watching stands down", async () => {
  await reset();
  await SocialOps.saveRules({ autoPublish: true });
  const { atLeast } = await import("../scripts/home/social-news.js");
  assert.deepEqual([atLeast("1.40.0", "1.40.0"), atLeast("1.39.9", "1.40.0"), atLeast("2.0.0", "1.40.0"), atLeast("1.100.0", "1.40.0"), atLeast(undefined, "1.40.0")], [true, false, true, true, false]);
  const a = character("Known", [], { rep: 6 });
  const settle = () => SocialOps._chain;
  const headlines = () => SocialOps.state.posts.map((p) => p.headline);
  assert.equal(SocialNews.hubEvents, false);
  assert.equal(SocialNews.ncmEvents, false);
  game.modules.set(HUB, { active: true, version: "1.40.0" });
  game.modules.set(NCM, { active: true, version: "1.83.0", api: { hooks: { alertResponse: "x", chaseEnded: "y" } } });
  try {
    assert.equal(SocialNews.hubEvents, true);
    assert.equal(SocialNews.ncmEvents, true);
    // Neon Hub's hooks: a threshold crossed is a story, a step inside a band isn't
    SocialNews.onCred(a, "standing", { faction: { id: "mox", name: "The Mox" }, from: 3, to: 4 });
    SocialNews.onCred(a, "standing", { faction: { id: "mox", name: "The Mox" }, from: 4, to: 5 });
    SocialNews.onCred(a, "standing", { faction: { id: "maelstrom", name: "Maelstrom" }, from: -4, to: -6 });
    SocialNews.onCred(a, "heat", { from: 4, to: 5 });
    SocialNews.onCred(a, "heat", { from: 6, to: 5 });
    await settle();
    assert.deepEqual(headlines(), ["The Mox seen keeping new company", "Maelstrom has a problem, and it has a face", "NCPD steps up search after string of incidents"]);
    SocialNews.onGig({ from: "active", to: "completed", gig: { status: "completed", location: "Kabuki", client: "Wakako" } });
    SocialNews.onGig({ from: null, to: "completed", gig: { status: "completed", location: "Nowhere" } });
    SocialNews.onGig({ from: "found", to: "active", gig: { status: "active" } });
    SocialNews.onResponse();
    SocialNews.onChase();
    await settle();
    assert.deepEqual(headlines().slice(3), ["Quiet night ends loudly in Kabuki", "Armed response called to break-in", "High-speed chase tears through Night City"]);
    // the same events seen the old way are not told twice
    const before = headlines().length;
    const page = { id: "pgX", flags: { [HUB]: { page: { kind: "gig", data: { status: "active" } } } } };
    SocialNews.page(page, true);
    page.flags[HUB].page.data.status = "failed";
    SocialNews.page(page);
    const combat = { id: "cX", flags: { [NCM]: { alert: { called: false }, chase: { ended: false } } } };
    SocialNews.combat(combat);
    combat.flags[NCM].alert.called = true;
    combat.flags[NCM].chase.ended = true;
    SocialNews.combat(combat);
    SocialNews.cred();
    await settle();
    assert.equal(headlines().length, before);
  } finally {
    game.modules.delete(HUB);
    game.modules.delete(NCM);
  }
});

test("friends swap numbers through Night City Messenger (and an alt never does); stories reach a subscriber's Agent", async () => {
  await reset();
  const calls = [];
  const directory = [];
  const v2 = {
    directory: {
      list: async () => ({ ok: true, data: directory }),
      add: async (data) => {
        const c = { id: `c${directory.length + 1}`, ...data };
        directory.push(c);
        return { ok: true, data: { contactId: c.id } };
      },
      pushToPlayer: async (contactId, actorId) => {
        calls.push(["push", contactId, actorId]);
        return { ok: true, data: {} };
      }
    },
    messages: {
      send: async (data) => {
        calls.push(["mail", data.fromContactId, data.toActorId, data.subject, data.priority]);
        return { ok: true, data: { messageId: `m${calls.length}` } };
      }
    }
  };
  game.modules.set(MSG, { active: true, api: { v2 } });
  try {
    assert.equal(SocialMsg.active, true);
    const a = character("Ana");
    const b = character("Ben");
    const pa = await account(a, "ana");
    const pb = await account(b, "ben");
    const alt = await account(b, "shadow");
    assert.deepEqual(await SocialOps.friend(pa, pb), { ok: true, friends: false });
    assert.equal(S.friendship(SocialOps.state, pa, pb).status, "asked");
    assert.equal(calls.filter((c) => c[0] === "mail").length, 1, "the other one is told");
    assert.match(calls[0][3], /@ana wants to be friends/);
    assert.equal(calls.filter((c) => c[0] === "push").length, 0, "nothing shared until they accept");
    const res = await SocialOps.friend(pb, pa);
    assert.deepEqual(res, { ok: true, friends: true, shared: 2 });
    assert.equal(S.areFriends(SocialOps.state, pa, pb), true);
    const pushes = calls.filter((c) => c[0] === "push");
    const card = (actor) => directory.find((c) => c.actorId === actor.id).id;
    assert.deepEqual(pushes.map((c) => [c[1], c[2]]).sort(), [[card(a), b.id], [card(b), a.id]].sort());
    assert.match(chat.at(-1).content, /swapped numbers/);
    assert.ok(Array.isArray(chat.at(-1).whisper));
    // with an alt: friends, but no card (it would say who's behind the handle)
    calls.length = 0;
    await SocialOps.friend(pa, alt);
    const withAlt = await SocialOps.friend(alt, pa);
    assert.equal(withAlt.friends, true);
    assert.equal(withAlt.shared, 0);
    assert.equal(calls.filter((c) => c[0] === "push").length, 0);
    await SocialOps.unfriend(pa, pb);
    assert.equal(S.friendship(SocialOps.state, pa, pb), null);
    // a story on a feed is mailed to who subscribes; a breaking one to everyone
    const feed = (await SocialOps.saveFeed({ name: "The Dirt", price: 0 })).id;
    await SocialOps.subscribe(a, feed);
    calls.length = 0;
    const story = await SocialOps.news({ feed, headline: "Who's who", text: "Names." });
    assert.deepEqual(calls.filter((c) => c[0] === "mail").map((c) => [c[2], c[3], c[4]]), [[a.id, "Who's who", "normal"]]);
    assert.ok(Object.values(SocialOps.state.mail).includes(story.id), "the mail knows its post, for the Open in Patchwork button");
    assert.ok(SocialOps.state.feeds[feed].contact, "the feed is a directory contact now");
    calls.length = 0;
    await SocialOps.news({ headline: "Curfew", text: "Stay in.", breaking: true });
    assert.equal(calls.filter((c) => c[0] === "mail" && c[4] === "urgent").length, game.actors.filter((x) => x.hasPlayerOwner).length);
    await SocialOps.saveRules({ mail: false, shareNumbers: false });
    calls.length = 0;
    await SocialOps.news({ feed, headline: "Quiet", text: "." });
    assert.equal(calls.length, 0);
  } finally {
    game.modules.delete(MSG);
  }
  assert.equal(SocialMsg.active, false);
  assert.equal(await SocialMsg.deadZone(), false);
  assert.equal(SocialMsg.number({ id: "x" }), "");
});

test("the window: a timeline, a locked story for who doesn't subscribe, the GM's desk; and it opens from the API", async () => {
  await reset();
  const a = character("Vex", [["Solo", 4]]);
  const id = await account(a, "vex");
  const feed = (await SocialOps.saveFeed({ name: "The Dirt" })).id;
  await SocialOps.news({ feed, headline: "Who paid whom", text: "SECRET NAMES" });
  await SocialOps.post(id, { text: "<b>not markup</b>", image: "worlds/nc/a.png" });
  await SocialOps.report("chase", { headline: "Held story", text: "x" });
  const app = new SocialApp();
  app.uiState.account = id;
  asUser(false);
  let html;
  try {
    html = render("social.hbs", await app._prepareContext());
  } finally {
    asUser(true);
  }
  assert.match(html, /@vex/);
  assert.match(html, /&lt;b&gt;not markup&lt;\/b&gt;/, "a Patch is text, never markup");
  assert.match(html, /data-action="socialPush"/);
  assert.match(html, /Who paid whom/);
  assert.doesNotMatch(html, /SECRET NAMES/, "the story's body is for subscribers");
  assert.match(html, /Subscribers of The Dirt/);
  assert.doesNotMatch(html, /data-view="desk"/, "the News Desk is the GM's");
  app.uiState.view = "desk";
  const desk = render("social.hbs", await app._prepareContext());
  assert.match(desk, /Held story/);
  assert.match(desk, /data-action="socialBreaking"/);
  for (const view of ["feeds", "people", "rules"]) {
    app.uiState.view = view;
    assert.ok(render("social.hbs", await app._prepareContext()).length > 200, view);
  }
  app.uiState.profile = id;
  app.uiState.view = "people";
  assert.match(render("social.hbs", await app._prepareContext()), /nah-social-profile/);
  assert.equal(SocialOps.state.posts.length, 2);
  await game.settings.set(M, "patchwork", false);
  assert.equal(SocialOps.on, false);
  await assert.rejects(SocialOps.post(id, { text: "off" }), /switched off/);
  await game.settings.set(M, "patchwork", true);
  // the sidebar and toolbar launchers
  const tools = [{ name: "token", tools: [] }];
  callHook("getSceneControlButtons", tools);
  assert.ok(tools[0].tools.some((t) => t.name === "neonPatchwork"));
  assert.deepEqual([...missingKeys].filter((k) => k.includes("Social")), []);
});
