import { test } from "node:test";
import assert from "node:assert/strict";
import { makeActor, asUser, chat, dice, callHook, missingKeys, loadTemplates, render, withGM, asGM } from "./helpers/foundry.mjs";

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


let rolled = [];
/** The next system rolls come out at this total (null: the dialog is cancelled). */
function rolls(total, { critFail = false } = {}) {
  rolled = [];
  CPR.skillCheck = async (actor, skill, opts = {}) => {
    rolled.push({ actor: actor.name, skill, stat: opts.stat, mods: opts.mods ?? [], ...(opts.flat ? { flat: opts.flat } : {}) });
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

/** The last push or story: the card everyone gets, and the GM's whisper after it. */
const cards = () => chat.slice(-2);

const reset = async () => {
  asUser(true);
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
  assert.deepEqual(r.dv, { noticed: 17, trending: 21, viral: 24, breaks: 29 }, "Professional, Heroic, Incredible, Legendary");
  assert.deepEqual(S.normalizeRules({ dv: { noticed: 13, trending: 17, viral: 21, breaks: 25 } }).dv, r.dv, "Rules saved with the first defaults move to the table's");
  assert.deepEqual(S.normalizeRules({ dvRev: 2, dv: { noticed: 13, trending: 17, viral: 21, breaks: 25 } }).dv, { noticed: 13, trending: 17, viral: 21, breaks: 25 }, "saved since, they're the GM's own");
  assert.deepEqual(S.normalizeRules({ dv: { noticed: 12, trending: 17, viral: 21, breaks: 25 } }).dv.noticed, 12, "a GM's own numbers were never the defaults");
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
  // a Rocker: the fans they've made share it, and Charismatic Impact buys more pushes a week
  assert.deepEqual(S.pushMods({ fans: 2 }, r), [{ key: "fans", value: 2 }]);
  assert.deepEqual(S.pushMods({ fans: 9 }, r), [{ key: "fans", value: 3 }], "capped");
  assert.deepEqual([-1, 0, 4, 5, 9, 10].map((rank) => S.pushLimit(rank, r)), [1, 1, 1, 2, 2, 3]);
  assert.equal(S.pushLimit(10, S.normalizeRules({ rockerPushEvery: 0 })), 1, "the GM can switch the extra pushes off");
  // once a week, with the followers scaled to match; Rules saved with the daily numbers move over
  assert.equal(r.pushPerWeek, 1);
  assert.deepEqual([r.gain, r.ratio], [{ noticed: 50, trending: 500, viral: 5000, breaks: 10000 }, 50]);
  const old = S.normalizeRules({ gain: { noticed: 10, trending: 100, viral: 1000, breaks: 1000 }, ratio: 10 });
  assert.deepEqual([old.gain, old.ratio], [r.gain, 50]);
  const kept = S.normalizeRules({ gainRev: 2, gain: { noticed: 10, trending: 100, viral: 1000, breaks: 1000 }, ratio: 10 });
  assert.deepEqual([kept.gain.noticed, kept.ratio], [10, 10], "saved since, they're the GM's own");
  // a week is Monday to Sunday by the calendar, or seven days of world time without one
  assert.equal(S.clock({ year: 2070, month: 3, day: 9 }).week, S.clock({ year: 2070, month: 3, day: 3 }).week, "Monday 3 March to Sunday 9 March 2070");
  assert.equal(S.clock({ year: 2070, month: 3, day: 10 }).week, S.clock({ year: 2070, month: 3, day: 3 }).week + 1);
  assert.deepEqual([S.clock(null, 86400 * 6).week, S.clock(null, 86400 * 7).week], [0, 1]);
  assert.equal(S.pushReward("viral", { d10: 1, d6: 1, rocker: true }, r).fans, 2, "a crowd");
  assert.equal(S.tierFor(16, r), "");
  assert.equal(S.tierFor(17, r), "noticed");
  assert.equal(S.tierFor(23, r), "trending");
  assert.equal(S.tierFor(24, r), "viral");
  assert.equal(S.tierFor(30, r), "breaks");
  assert.deepEqual(S.pushReward("", { d10: 4, critFail: true }, r), { followers: -200, eb: 0, fans: 0, reputation: false, news: false });
  assert.deepEqual(S.pushReward("", {}, r), { followers: 0, eb: 0, fans: 0, reputation: false, news: false });
  assert.deepEqual(S.pushReward("noticed", { d10: 7, rocker: true }, r), { followers: 350, eb: 0, fans: 0, reputation: false, news: false });
  assert.deepEqual(S.pushReward("trending", { d10: 3, rocker: true }, r), { followers: 1500, eb: 0, fans: 1, reputation: false, news: false });
  assert.deepEqual(S.pushReward("viral", { d10: 5, d6: 2 }, r), { followers: 25000, eb: 100, fans: 0, reputation: true, news: false });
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
  rolls(22);
  dice.next = [4];
  const res = await SocialOps.push(a, post.id);
  assert.deepEqual(rolled[0], { actor: "Kerry", skill: "__Patchwork", stat: "cool", flat: "Patchwork push", mods: [
    { value: 6, source: "Charismatic Impact" }, { value: 2, source: "Reputation" }, { value: 2, source: "Trending topic" }, { value: 1, source: "Picture" }
  ] }, "a straight roll: 1d10 and the bonuses, no STAT");
  assert.deepEqual(res, { ok: true, tier: "trending", followers: 2000, eb: 0 });
  const s = SocialOps.state;
  assert.equal(s.accounts[id].followers, 2000);
  assert.equal(s.accounts[id].fans, 1, "a Rocker's trending Patch makes fans");
  assert.deepEqual(s.posts[0].pushed, { total: 22, tier: "trending", followers: 2000, eb: 0 });
  const [card, gm] = cards();
  assert.equal(chat.at(-3).content, "<roll>", "the system's roll card first, the roller's own message");
  assert.doesNotMatch(card.content, /<roll>/, "the GM's card carries none of the player's markup");
  assert.match(card.content, /trending/);
  assert.match(card.content, /\+2,000 followers/);
  assert.equal(card.rolls[0].formula, "1d10", "the followers die is in the message");
  assert.doesNotMatch(card.content, /data-nah-social="rep"/, "no Reputation button below viral");
  assert.match(card.content, /data-nah-social-you[^>]*>.*Your Patch is trending/, "the poster's notice is on the card");
  assert.doesNotMatch(card.content, /GM:|24|data-nah-social-gm/, "and nothing of the GM's");
  assert.deepEqual(card.flags[M][SOCIAL_PUSH], { account: id, post: post.id, tier: "trending" });
  assert.match(gm.content, /data-nah-social-gm[^>]*>GM: pushed at 22\. Viral starts at 24\./, "the GM's line is a message of its own");
  assert.deepEqual(gm.whisper, ["gm"]);
  assert.equal(gm.rolls, undefined, "no dice: a whisper with dice is announced to everyone");
  await assert.rejects(SocialOps.push(a, post.id), /already been pushed/);
  // a Rocker at Rank 6 has a second push a week, and the fans the first one made share it
  assert.equal(SocialOps.pushesLeft(SocialOps.state.accounts[id]), 1);
  const second = await SocialOps.post(id, { text: "encore" });
  rolls(25);
  dice.next = [2, 3];
  const viral = await SocialOps.push(a, second.id);
  assert.deepEqual(rolled[0].mods, [{ value: 6, source: "Charismatic Impact" }, { value: 2, source: "Reputation" }, { value: 1, source: "Followers" }, { value: 1, source: "Fans sharing it" }]);
  assert.equal(viral.tier, "viral");
  assert.equal(SocialOps.state.accounts[id].fans, 3, "a Rocker's viral Patch makes a crowd of them");
  assert.match(cards()[0].content, /A crowd of new fans/);
  const third = await SocialOps.post(id, { text: "one more" });
  await assert.rejects(SocialOps.push(a, third.id), /used its pushes for this week \(2 a week\)/);
  assert.equal(SocialOps.pushesLeft(SocialOps.state.accounts[id]), 0);
  game.time.worldTime = 86400 * 6;
  assert.equal(SocialOps.pushesLeft(SocialOps.state.accounts[id]), 0, "still the same week");
  game.time.worldTime = 86400 * 7;
  assert.equal(SocialOps.pushesLeft(SocialOps.state.accounts[id]), 2, "a new week, new pushes");
});

test("pushing: a Media rolls Credibility, anyone else their best fitting Skill; a cancelled roll costs nothing", async () => {
  await reset();
  const media = character("Lyra", [["Media", 4]]);
  const solo = character("Vex", [["Solo", 5]], { skills: [["Composition", 2, "int"], ["Wardrobe & Style", 6, "cool"]] });
  const plain = character("Nobody");
  assert.deepEqual(SocialOps.pushKit(media), { role: { label: "Credibility", rank: 4, rocker: false }, media: true });
  assert.deepEqual(SocialOps.pushKit(solo), { role: null, media: false }, "a Skill adds nothing to a push by itself");
  assert.deepEqual(SocialOps.pushKit(plain), { role: null, media: false });
  // the Skills on offer for a Complementary Check: the usual ones for a Patch first
  assert.deepEqual(SocialOps.complementarySkills(solo), [{ name: "Composition", level: 2, usual: true }, { name: "Wardrobe & Style", level: 6, usual: true }]);
  assert.deepEqual(SocialOps.complementarySkills(plain), []);
  const id = await account(solo, "vex");
  const post = await SocialOps.post(id, { text: "fit check" });
  rolls(null);
  assert.equal(await SocialOps.push(solo, post.id), null);
  assert.deepEqual(rolled[0], { actor: "Vex", skill: "__Patchwork", stat: "cool", flat: "Patchwork push", mods: [] }, "no Skill, no STAT: the die alone");
  // a Complementary Check: the relevant Skill is rolled first, as the system rolls it, and a good roll is +1
  chat.length = 0;
  rolls(16);
  dice.next = [];
  const helped = await SocialOps.push(solo, post.id, { complementary: "Wardrobe & Style" });
  assert.deepEqual(rolled.map((r) => [r.skill, r.flat ?? "", r.mods.map((m) => m.source)]), [["Wardrobe & Style", "", []], ["__Patchwork", "Patchwork push", ["Complementary Check"]]]);
  assert.equal(rolled[1].mods[0].value, 1);
  assert.match(chat.map((m) => m.content).join("|"), /Complementary Check, Wardrobe &amp; Style: 16 against DV15\. \+1 to the push\./);
  assert.equal(helped.tier, "", "16 still sinks");
  // a poor one gives nothing, and the push still happens; one already made at the table is simply +1
  const more = await SocialOps.post(id, { text: "second look" });
  game.time.worldTime = 86400 * 7;
  rolls(12);
  await SocialOps.push(solo, more.id, { complementary: "Composition" });
  assert.deepEqual(rolled[1].mods, [], "12 against DV15: no help");
  assert.match(chat.map((m) => m.content).join("|"), /Composition: 12 against DV15\. No help to the push\./);
  const third = await SocialOps.post(id, { text: "third look" });
  game.time.worldTime = 86400 * 14;
  rolls(null);
  await SocialOps.push(solo, third.id, { complementary: true });
  assert.deepEqual(rolled.map((r) => r.mods), [[{ value: 1, source: "Complementary Check" }]], "no first roll: the crew's help is taken as given");
  await assert.rejects(SocialOps.push(solo, third.id, { complementary: "Surgery" }), /Surgery/, "a Skill the character doesn't have");
  assert.equal(S.normalizeRules({}).compDv, 15);
  const fresh = await SocialOps.post(id, { text: "fit check, again" });
  const post2 = fresh;
  rolls(9, { critFail: true });
  dice.next = [3];
  game.time.worldTime = 86400 * 21;
  const res = await SocialOps.push(solo, post2.id);
  assert.equal(res.tier, "");
  assert.equal(SocialOps.state.accounts[id].followers, 0, "nobody to lose yet");
  assert.match(cards()[0].content, /ratioed/);
  assert.equal(cards()[0].rolls[0].formula, "1d10", "a ratio costs what a Noticed Patch gains: 1d10 × 10");
});

test("an alt's push doesn't say who is behind it: the roll goes to its owner and the GM, the card is signed with the handle", async () => {
  await reset();
  const a = character("Quiet One", [["Rockerboy", 4]]);
  await account(a, "quiet_one");
  const alt = await account(a, "ghost_in_watson");
  assert.equal(SocialOps.state.accounts[alt].alt, true);
  const post = await SocialOps.post(alt, { text: "you didn't hear this from me" });
  rolls(18);
  dice.next = [2];
  await SocialOps.push(a, post.id);
  const [roll, card] = chat.slice(-3);
  assert.ok(!JSON.stringify(card.flags).includes(a.uuid), "nor does its data");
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
  rolls(30);
  dice.next = [5, 3];
  const res = await SocialOps.push(a, post.id);
  assert.deepEqual(res, { ok: true, tier: "breaks", followers: 50000, eb: 150 });
  assert.equal(CPR.wealth(a), 250);
  const [pub, card] = chat.filter((m) => m.flags?.[M]?.[SOCIAL_PUSH]);
  assert.doesNotMatch(pub.content, /data-nah-social="rep"/);
  assert.equal(await SocialOps.grantReputation(pub), null, "everyone's card gives nothing");
  assert.match(card.content, /data-nah-social="rep"/);
  assert.deepEqual(pub.rolls.map((r) => r.formula), ["1d10", "1d6"]);
  const s = SocialOps.state;
  assert.equal(s.drafts.length, 1, "held on the News Desk");
  assert.match(s.drafts[0].headline, /everyone is sharing/);
  assert.equal(s.drafts[0].source, "viral");
  assert.equal(s.posts.length, 1);
  // the button: on the GM's own card only, the GM's to press, and only once
  card.author = { isGM: false };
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
  const controls = { tokens: { tools: {} } };
  callHook("getSceneControlButtons", controls);
  assert.ok(controls.tokens.tools.neonPatchwork);
  assert.deepEqual([...missingKeys].filter((k) => k.includes("Social")), []);
});

test("the GM's push: an NPC account with no character rolls 1d10 + a base the GM names, and earns followers only", async () => {
  await reset();
  const npc = await SocialOps.createNpc({ handle: "N54_News", name: "N54", followers: 12_000 });
  await SocialOps.topic("Riots");
  const post = await SocialOps.post(npc.id, { text: "Live from Watson", image: "worlds/nc/riot.png", topic: SocialOps.state.topics[0].id });
  dice.next = [7, 3, 4];  // the push's d10, then the followers' d10 and the tips' d6
  const res = await SocialOps.pushNpc(post.id, 11);
  // 7 + 11 + followers 2 (past 1,000 and 10,000) + topic 2 + picture 1 = 23: trending... and one short of viral
  assert.deepEqual(res, { ok: true, tier: "trending", followers: 1500, eb: 0 });
  const [roll, card] = chat.slice(-3);
  assert.match(roll.content, /@N54_News<\/b> pushes a Patch: 1d10 \(7\) \+ Bonus 11 \+ Followers \+2 \+ Trending topic \+2 \+ Picture \+1 = <b>23<\/b>/);
  assert.equal(roll.rolls[0].formula, "1d10");
  assert.deepEqual(card.speaker, { alias: "@N54_News" });
  assert.doesNotMatch(card.content, /data-nah-social="rep"/);
  const s = SocialOps.state;
  assert.equal(s.accounts[npc.id].followers, 13_500);
  assert.equal(s.accounts[npc.id].pushes, 0, "an NPC's pushes aren't counted by the week");
  const again = await SocialOps.post(npc.id, { text: "More at eleven" });
  dice.next = [10, 2, 6];
  const top = await SocialOps.pushNpc(again.id, 20);
  assert.deepEqual(top, { ok: true, tier: "breaks", followers: 20000, eb: 0 }, "no wallet to tip");
  assert.doesNotMatch(chat.filter((m) => m.flags?.[M]?.[SOCIAL_PUSH]?.post === again.id).map((m) => m.content).join(), /data-nah-social="rep"/, "and no Reputation to give");
  assert.equal(SocialOps.state.drafts.length, 1, "it still makes the City Wire");
  await assert.rejects(SocialOps.pushNpc(again.id, 20), /already been pushed/);
  // a character's Patch isn't pushed this way, and a player can't do either
  const a = character("Kerry", [["Rockerboy", 6]]);
  const mine = await SocialOps.post(await account(a, "kerry"), { text: "hi" });
  await assert.rejects(SocialOps.pushNpc(mine.id, 10), /Only the character who posted/);
  const third = await SocialOps.post(npc.id, { text: "weather" });
  asUser(false);
  try {
    await assert.rejects(SocialOps.pushNpc(third.id, 10));
    assert.throws(() => SocialOps.setTraction(third.id, "viral"));
    await assert.rejects(withGM(() => SocialOps._ask({ op: "push", post: third.id, actor: "", total: 30, critFail: false })), "a player's own request for an NPC's Patch is refused");
  } finally {
    asUser(true);
  }
});

test("the GM sets a Patch's traction by hand: the tier's rewards, no roll, and the day's push is kept", async () => {
  await reset();
  const a = character("Star", [["Rockerboy", 8]], { eb: 100 });
  const id = await account(a, "star");
  const post = await SocialOps.post(id, { text: "I saw what Arasaka did" });
  dice.next = [4, 2];
  const res = await SocialOps.setTraction(post.id, "viral");
  assert.deepEqual(res, { ok: true, tier: "viral", followers: 20000, eb: 100 });
  assert.equal(CPR.wealth(a), 200);
  const s = SocialOps.state;
  assert.deepEqual(s.posts[0].pushed, { total: 24, tier: "viral", followers: 20000, eb: 100 });
  assert.equal(SocialOps.pushesLeft(s.accounts[id]), 2, "the character's pushes for the week are untouched (a Rank 8 Rocker has two)");
  const card = cards()[1];
  assert.match(card.content, /data-nah-social="rep"/, "the GM's Reputation button, as for a roll that high");
  assert.match(card.content, /data-nah-social-gm[^>]*>GM: traction set by hand, with no roll\./);
  await assert.rejects(SocialOps.setTraction(post.id, "breaks"), /already been pushed/);
  const flop = await SocialOps.post(id, { text: "anyone?" });
  assert.deepEqual(await SocialOps.setTraction(flop.id, ""), { ok: true, tier: "", followers: 0, eb: 0 }, "sunk");
});

test("the window: the GM sees Push it and Set traction on every Patch; a player only Push it on their own", async () => {
  await reset();
  const a = character("Kerry", [["Rockerboy", 6]]);
  const id = await account(a, "kerry");
  const npc = await SocialOps.createNpc({ handle: "N54_News" });
  await SocialOps.post(id, { text: "mine" });
  await SocialOps.post(npc.id, { text: "theirs" });
  const app = new SocialApp();
  const posts = async () => Object.fromEntries((await app._prepareContext()).posts.map((p) => [p.text, p]));
  let p = await posts();
  assert.equal(app.uiState.account, null, "the GM starts as a reader, with no account picked");
  assert.deepEqual([p.mine.canPush, p.mine.canSet, p.theirs.canPush, p.theirs.canSet, p.theirs.pushOff], [true, true, true, true, false]);
  const html = render("social.hbs", await app._prepareContext());
  assert.equal((html.match(/data-action="socialPush"/g) ?? []).length, 2);
  assert.equal((html.match(/data-action="socialTraction"/g) ?? []).length, 2);
  asUser(false);
  try {
    a.isOwner = true;
    p = await posts();
    assert.deepEqual([p.mine.canPush, !!p.mine.canSet, p.theirs.canPush, !!p.theirs.canSet], [true, false, false, false]);
  } finally {
    asUser(true);
  }
});

test("a Media on Patchwork: Credibility's Rank, evidence as Publishing counts it, and the City Wire at Viral", async () => {
  await reset();
  const media = character("Lyra", [["Media", 4]]);
  const solo = character("Vex", [["Solo", 5]]);
  assert.equal(SocialOps.pushKit(media).media, true);
  assert.equal(SocialOps.pushKit(solo).media, false);
  const id = await account(media, "lyra");
  const post = await SocialOps.post(id, { text: "The ledger. Every page." });
  rolls(null);
  await SocialOps.push(media, post.id, { evidence: 2 });
  assert.deepEqual(rolled[0].mods, [{ value: 4, source: "Credibility" }, { value: 3, source: "Evidence in the Patch" }], "more than four pieces: +1 and +2");
  rolls(null);
  await SocialOps.push(media, post.id, { evidence: 1 });
  assert.deepEqual(rolled[0].mods, [{ value: 4, source: "Credibility" }, { value: 1, source: "Evidence in the Patch" }]);
  // only a Media's Patch carries evidence
  const other = await SocialOps.post(await account(solo, "vex"), { text: "trust me" });
  rolls(null);
  await SocialOps.push(solo, other.id, { evidence: 2 });
  assert.deepEqual(rolled[0].mods, []);
  // Viral, not yet breaking the Data Pool: a Media's is already a story for the City Wire
  assert.equal(S.pushReward("viral", { d10: 1, d6: 1, media: true }).news, true);
  assert.equal(S.pushReward("viral", { d10: 1, d6: 1 }).news, false);
  assert.equal(S.pushReward("trending", { d10: 1, media: true }).news, false);
  rolls(25);
  dice.next = [2, 1];
  const res = await SocialOps.push(media, post.id, { evidence: 2 });
  assert.equal(res.tier, "viral");
  assert.equal(SocialOps.state.drafts.length, 1, "held on the News Desk");
  rolls(25);
  dice.next = [2, 1];
  await SocialOps.push(solo, other.id);
  assert.equal(SocialOps.state.drafts.length, 1, "anyone else's viral Patch isn't news until it breaks the Data Pool");
});

test("a Media publishes a story: 1d10 against Believability, raised by evidence and by the Patch's traction, once", async () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(S.believability), [2, 2, 3, 3, 4, 4, 5, 5, 6, 7]);
  assert.equal(S.publishTarget({ rank: 4 }), 3);
  assert.equal(S.publishTarget({ rank: 4, evidence: 1, tier: "trending" }), 5);
  assert.equal(S.publishTarget({ rank: 4, evidence: 2, tier: "breaks" }), 8);
  assert.equal(S.publishTarget({ rank: 4, tier: "noticed" }), 3, "noticed isn't enough to matter");
  assert.deepEqual([1, 4, 6, 8, 9, 10].map(S.credBand), ["r1", "r3", "r5", "r7", "r9", "r10"]);
  await reset();
  const media = character("Lyra", [["Media", 6]]);
  const solo = character("Vex", [["Solo", 5]]);
  const id = await account(media, "lyra");
  const post = await SocialOps.post(id, { text: "The ledger. Every page." });
  await SocialOps.setTraction(post.id, "trending");
  chat.length = 0;
  dice.next = [6];
  const res = await SocialOps.publish(media, post.id, { evidence: 1 });
  assert.deepEqual(res, { ok: true, believed: true, roll: 6, target: 6 }, "Believability 4, +1 evidence, +1 trending: 6 in 10");
  assert.deepEqual(SocialOps.state.posts[0].published, { roll: 6, target: 6, believed: true });
  const [card, gm] = cards();
  assert.match(card.content, /it's believed<\/b>: 6 against 6 in 10\. Audience: citywide columns and feeds\./);
  assert.doesNotMatch(card.content, /GM:/);
  assert.match(gm.content, /data-nah-social-gm[^>]*>GM: Believability 4, Evidence in the Patch \+1, Trending \+1, so 6 in 10\. What it can change: citywide change; local laws\./);
  assert.equal(card.rolls[0].formula, "1d10", "the GM's client rolls it: no LUCK");
  await assert.rejects(SocialOps.publish(media, post.id), /already been published/);
  // not believed, with nothing behind it
  const thin = await SocialOps.post(id, { text: "trust me" });
  dice.next = [5];
  const no = await SocialOps.publish(media, thin.id);
  assert.deepEqual(no, { ok: true, believed: false, roll: 5, target: 4 });
  assert.match(cards()[0].content, /nobody buys it/);
  assert.doesNotMatch(cards()[1].content, /What it can change/);
  // only a Media, and only their own
  const other = await SocialOps.post(await account(solo, "vex"), { text: "scoop" });
  await assert.rejects(SocialOps.publish(solo, other.id), /Only a Media/);
  await assert.rejects(SocialOps.publish(media, other.id), /Only the character who posted/);
  // the window: Publish on a Media's Patch, a badge once it's done
  const app = new SocialApp();
  const posts = Object.fromEntries((await app._prepareContext()).posts.map((p) => [p.text, p]));
  assert.equal(posts.scoop.canPublish, false);
  assert.equal(posts["The ledger. Every page."].canPublish, false, "already published");
  assert.deepEqual(posts["The ledger. Every page."].published, { key: "believed", label: "Believed", roll: 6, target: 6 });
  const fresh = await SocialOps.post(id, { text: "part two" });
  const html = render("social.hbs", await app._prepareContext());
  assert.equal((html.match(/data-action="socialPublish"/g) ?? []).length, 1, fresh.id);
  assert.match(html, /nah-social-pub is-believed/);
});
