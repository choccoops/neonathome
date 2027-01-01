import { MODULE_ID, NEON_HUB_ID } from "../constants.js";
import { HomeSocket } from "../socket.js";
import { Compat } from "../compat.js";
import { Settings } from "../settings.js";
import { CPR } from "../cpr.js";
import { RuleBlock } from "./rule-block.js";
import { SocialMsg } from "./social-msg.js";
import {
  WIRE, LIMITS, TIERS, PUSH_SKILLS, EVIDENCE, believability, credBand, publishTarget, normalizeSocial, normalizeRules, normalizePost, cleanHandle, handleKey, cleanImage,
  accountsOf, friendship, clock, pushMods, tierFor, pushReward, pushDice, pushLimit, reads
} from "../data/social.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const esc = (s) => Handlebars.escapeExpression(String(s ?? ""));
const newId = () => foundry.utils.randomID(10);
const now = () => Number(game.time?.worldTime) || 0;

export const SOCIAL_PUSH = "socialPush";
export const ICON = "fa-solid fa-seedling";
/** What a modifier typed into Cyberpunk RED's roll window may add before a player's total is refused. */
const TYPED_MOD = 10;

/**
 * Patchwork: accounts, Patches, traction, Screamsheet feeds, news and friends.
 *
 * The whole thing is one world record (the "social" setting) that only the GM's client writes: a
 * player's action is a request to the GM, who checks it again (whose character, whose account)
 * before changing anything. So Patchwork needs a GM online, like the rest of the module's shared
 * places.
 */
export const SocialOps = {
  _chain: Promise.resolve(),
  _month: null,

  init() {
    HomeSocket.register("social", (payload, user) => this._gm(payload, user));
  },

  /** Whether Patchwork is switched on in this world. */
  get on() {
    return Settings.get("patchwork") !== false;
  },

  get state() {
    return normalizeSocial(Settings.get("social"), L("NEONHOME.Social.Wire"));
  },

  get rules() {
    return normalizeRules(Settings.get("socialRules"));
  },

  /** The in-game date (Neon Hub's calendar), or null without one. */
  today() {
    try {
      const hub = game.modules.get(NEON_HUB_ID);
      const cal = hub?.active ? hub.api?.listCalendars?.()?.[0] : null;
      return cal ? { year: cal.year, month: cal.month, day: cal.day } : null;
    } catch {
      return null;
    }
  },

  clock() {
    return clock(this.today(), now());
  },

  /** The accounts this user may post as: their characters' (a GM: every account). */
  mine(state = this.state) {
    const all = Object.values(state.accounts);
    if (game.user.isGM) return all;
    const owned = new Set(game.actors.filter((a) => a.isOwner).map((a) => a.uuid));
    return all.filter((a) => a.actor && owned.has(a.actor));
  },

  /** How many pushes an account has left this week. */
  pushesLeft(account, rules = this.rules) {
    if (!account) return 0;
    const used = account.pushWeek === this.clock().week ? account.pushes : 0;
    return Math.max(0, this.pushLimit(account, rules) - used);
  },

  /** An account's pushes a week: a Rocker's Charismatic Impact adds to the rule's. */
  pushLimit(account, rules = this.rules, actor = undefined) {
    const who = actor === undefined ? (account?.actor ? fromUuidSync(account.actor) : null) : actor;
    return pushLimit(who ? CPR.roles(who).rockerboy ?? -1 : -1, rules);
  },

  /** Neon Hub's factions a Patch can tag: [{ id, name }]. */
  factions() {
    try {
      const list = CPR.credApi()?.factions?.() ?? [];
      return list.filter((f) => game.user.isGM || !f.hidden).map((f) => ({ id: f.id, name: f.name }));
    } catch {
      return [];
    }
  },

  _standing(actor, factionId) {
    if (!factionId) return null;
    try {
      const v = CPR.credApi()?.standing?.(actor, factionId);
      return Number.isFinite(Number(v)) ? Number(v) : null;
    } catch {
      return null;
    }
  },

  /**
   * What a character brings to a push, which is a straight 1d10 plus bonuses: a Rocker's Charismatic Impact or a
   * Media's Credibility (the Rank, the higher with both). Skills add nothing by themselves: one relevant Skill can
   * be rolled first as a Complementary Check (see push()).
   * `media`: the character is a Media, whose Patch can carry evidence.
   * @returns {{ role: {label: string, rank: number, rocker: boolean}|null, media: boolean }}
   */
  pushKit(actor) {
    const roles = CPR.roles(actor);
    const rocker = roles.rockerboy ?? -1;
    const media = roles.media ?? -1;
    const role = rocker < 0 && media < 0 ? null
      : rocker >= media ? { label: "Charismatic Impact", rank: rocker, rocker: true } : { label: "Credibility", rank: media, rocker: false };
    return { role, media: media >= 0 };
  },

  /**
   * The Skills a character could roll as a push's Complementary Check: every Skill they have a level in, the usual
   * ones for a Patch first. Which one is relevant and sensible is the table's call.
   * @returns {{ name: string, level: number, usual: boolean }[]}
   */
  complementarySkills(actor) {
    const out = [];
    for (const item of actor?.items ?? []) {
      const level = Number(item.system?.level) || 0;
      if (item.type === "skill" && level > 0) out.push({ name: item.name, level, usual: PUSH_SKILLS.includes(item.name) });
    }
    return out.sort((a, b) => Number(b.usual) - Number(a.usual) || a.name.localeCompare(b.name));
  },

  /** The bonuses a character's push of a Patch gets: [{ key, value }]. */
  modsFor(actor, account, post, state = this.state, rules = this.rules) {
    return pushMods({
      reputation: Number(foundry.utils.getProperty(actor, "system.reputation.value")) || 0,
      followers: account.followers,
      topic: !!post.topic && state.topics.some((t) => t.id === post.topic),
      image: !!post.image,
      standing: this._standing(actor, post.faction),
      // the fans a Rocker has made share it
      fans: (CPR.roles(actor).rockerboy ?? -1) >= 0 ? account.fans : 0
    }, rules);
  },

  /* ---------------------------------------- */
  /*  What a user does                         */
  /* ---------------------------------------- */

  /** Only the lead GM's client writes the record, so two GMs can't overwrite each other. */
  _ask(payload) {
    return game.user.isGM && Compat.activeGM?.id === game.user.id ? this._gm(payload, game.user) : HomeSocket.request("social", payload);
  },

  /**
   * The system's roll card, posted by whoever rolled (their own message, as every roll in the
   * module is). An alt's roll goes to its owners and the GM only: the card names the character.
   */
  async _rollCard(actor, html, { secret = false } = {}) {
    if (!html) return null;
    const data = { content: html, speaker: ChatMessage.getSpeaker({ actor }) };
    if (secret) data.whisper = this._whisperTo(actor);
    else if (typeof ChatMessage.applyRollMode === "function") ChatMessage.applyRollMode(data, game.settings.get("core", "rollMode"));
    return ChatMessage.create(data);
  },

  async _signal() {
    if (!game.user.isGM && this.rules.deadZone && await SocialMsg.deadZone()) throw new RuleBlock(L("NEONHOME.Social.Error.DeadZone"));
  },

  createAccount(actor, { handle, bio = "", avatar = "", alt = false } = {}) {
    if (!cleanHandle(handle)) throw new RuleBlock(L("NEONHOME.Social.Error.NoHandle"));
    return this._ask({ op: "account", actor: actor?.uuid ?? "", handle, bio, avatar, alt });
  },

  /** An NPC's account (GM): no character needed; `contact` ties it to a Messenger directory contact. */
  createNpc({ handle, name = "", bio = "", avatar = "", followers = 0, actor = null, contact = "" } = {}) {
    return this._ask({ op: "account", npc: true, actor: actor?.uuid ?? "", handle, name, bio, avatar, followers, contact });
  },

  editAccount(accountId, changes = {}) {
    return this._ask({ op: "accountEdit", account: accountId, changes });
  },

  deleteAccount(accountId) {
    return this._ask({ op: "accountDelete", account: accountId });
  },

  async post(accountId, { text = "", image = "", topic = "", faction = "" } = {}) {
    const body = String(text ?? "").trim();
    if (!body && !cleanImage(image)) throw new RuleBlock(L(image ? "NEONHOME.Social.Error.BadImage" : "NEONHOME.Social.Error.NoText"));
    if (image && !cleanImage(image)) throw new RuleBlock(L("NEONHOME.Social.Error.BadImage"));
    await this._signal();
    return this._ask({ op: "post", account: accountId, text: body, image, topic, faction });
  },

  async reply(accountId, postId, text) {
    const body = String(text ?? "").trim();
    if (!body) throw new RuleBlock(L("NEONHOME.Social.Error.NoText"));
    await this._signal();
    return this._ask({ op: "reply", account: accountId, post: postId, text: body });
  },

  like(accountId, postId) {
    return this._ask({ op: "like", account: accountId, post: postId });
  },

  remove(postId, replyId = "") {
    return this._ask({ op: "remove", post: postId, reply: replyId });
  },

  /**
   * Push a Patch: a straight 1d10 plus the bonuses, on the system's roll card. Once per Patch.
   * `complementary`: a Skill's name to roll first as a Complementary Check (+1 at the Rules' DV), or true for one
   * already made; left out, none.
   * `evidence`: a Media's proof in the Patch: 0 none, 1 one verifiable piece (+1), 2 more than four (+3).
   * @returns {Promise<object|null>} { tier, followers, eb } or null when the roll was cancelled
   */
  async push(actor, postId, { event = null, complementary = "", evidence = 0 } = {}) {
    const state = this.state;
    const rules = this.rules;
    const post = state.posts.find((p) => p.id === postId && p.kind === "patch");
    const account = state.accounts[post?.account];
    if (!post || !account || !actor || account.actor !== actor.uuid) throw new RuleBlock(L("NEONHOME.Social.Error.NotYours"));
    if (post.pushed) throw new RuleBlock(L("NEONHOME.Social.Error.Pushed"));
    if (!account.npc && !this.pushesLeft(account, rules)) throw new RuleBlock(L("NEONHOME.Social.Error.NoPush", { n: this.pushLimit(account, rules, actor) }));
    await this._signal();
    const kit = this.pushKit(actor);
    const mods = this.modsFor(actor, account, post, state, rules).map((m) => ({ value: m.value, source: L(`NEONHOME.Social.Mod.${m.key}`) }));
    // A Complementary Check (Core Rules, Chapter 02): a relevant Skill rolled first, +1 on a good roll. `true`: one
    // already made, by a crewmate or at the table. It doesn't stack, and a failed one only costs the bonus.
    let help = complementary === true;
    if (!help && complementary && rules.compDv > 0) {
      const item = CPR.skill(actor, complementary);
      if (!item) throw new RuleBlock(game.i18n.format("NEONHOME.Error.NoSkill", { skill: complementary }));
      const first = await CPR.skillCheck(actor, item.name, { event, stat: String(item.system?.stat ?? "cool"), secret: account.alt });
      if (!first) return null;
      await this._rollCard(actor, first.html, { secret: account.alt });
      help = first.total >= rules.compDv;
      await ChatMessage.create({
        content: this._card(L(help ? "NEONHOME.Social.Push.CompYes" : "NEONHOME.Social.Push.CompNo", { skill: esc(item.name), total: first.total, dv: rules.compDv })),
        speaker: account.alt ? { alias: `@${account.handle}` } : ChatMessage.getSpeaker({ actor }),
        ...(account.alt ? { whisper: this._whisperTo(actor) } : {})
      });
    }
    if (help) mods.unshift({ value: 1, source: L("NEONHOME.Social.Mod.complementary") });
    // a Media's evidence in the Patch, as Publishing counts it (0 none, 1 one piece, 2 more than four)
    const proof = kit.media ? EVIDENCE[Math.floor(Number(evidence) || 0)] ?? 0 : 0;
    if (proof) mods.unshift({ value: proof, source: L("NEONHOME.Social.Mod.evidence") });
    if (kit.role?.rank) mods.unshift({ value: kit.role.rank, source: kit.role.label });
    const res = await CPR.skillCheck(actor, "__Patchwork", { event, stat: "cool", flat: L("NEONHOME.Social.PushRoll"), mods, secret: account.alt });
    if (!res) return null;
    await this._rollCard(actor, res.html, { secret: account.alt });
    return this._ask({ op: "push", post: postId, actor: actor.uuid, total: res.total, critFail: !!res.critFail });
  },

  /**
   * A Media publishes a Patch as a story (Core Rules, Chapter 04, Publishing): 1d10, rolled by the GM's client with no
   * LUCK, believed when it doesn't beat their Believability plus the story's evidence and its Patch's traction.
   * Once per Patch: the same story can't be published again.
   * `evidence`: 0 none, 1 one verifiable piece (+1), 2 more than four (+3).
   */
  async publish(actor, postId, { evidence = 0 } = {}) {
    const state = this.state;
    const post = state.posts.find((p) => p.id === postId && p.kind === "patch");
    const account = state.accounts[post?.account];
    if (!post || !account || !actor || account.actor !== actor.uuid) throw new RuleBlock(L("NEONHOME.Social.Error.NotYours"));
    if ((CPR.roles(actor).media ?? -1) < 1) throw new RuleBlock(L("NEONHOME.Social.Error.NotMedia"));
    if (post.published) throw new RuleBlock(L("NEONHOME.Social.Error.Published"));
    await this._signal();
    return this._ask({ op: "publish", post: postId, actor: actor.uuid, evidence: Math.floor(Number(evidence) || 0) });
  },

  /**
   * GM: push the Patch of an NPC account with no character behind it. There is no sheet to roll from, so the GM
   * gives the NPC's own bonus (a Role Ability's Rank, +1 for a Complementary Check) and it is 1d10 + that + the Patch's bonuses.
   */
  async pushNpc(postId, base = 0) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Error.NoPermission"));
    const state = this.state;
    const rules = this.rules;
    const post = state.posts.find((p) => p.id === postId && p.kind === "patch");
    const account = state.accounts[post?.account];
    if (!post || !account || account.actor) throw new RuleBlock(L("NEONHOME.Social.Error.NotYours"));
    if (post.pushed) throw new RuleBlock(L("NEONHOME.Social.Error.Pushed"));
    const mods = pushMods({ followers: account.followers, topic: !!post.topic && state.topics.some((t) => t.id === post.topic), image: !!post.image }, rules);
    const b = Math.max(0, Math.floor(Number(base) || 0));
    const roll = await new Roll("1d10").evaluate();
    const d10 = Number(roll.total) || 0;
    const total = d10 + b + mods.reduce((n, m) => n + m.value, 0);
    const parts = [`1d10 (${d10})`, `${L("NEONHOME.Social.Push.Base")} ${b}`, ...mods.map((m) => `${L(`NEONHOME.Social.Mod.${m.key}`)} +${m.value}`)];
    await ChatMessage.create({
      content: this._card(L("NEONHOME.Social.Push.NpcRoll", { handle: esc(account.handle), parts: esc(parts.join(" + ")), total })),
      speaker: { alias: `@${account.handle}` },
      rolls: [roll]
    });
    return this._ask({ op: "push", post: postId, actor: "", total, critFail: d10 === 1 });
  },

  /** GM: rule how far a Patch travels, with no roll: a TIERS key, or "" to sink it. Any Patch, once. */
  setTraction(postId, tier = "") {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Error.NoPermission"));
    const post = this.state.posts.find((p) => p.id === postId && p.kind === "patch");
    const account = this.state.accounts[post?.account];
    if (!post || !account) throw new RuleBlock(L("NEONHOME.Social.Error.NotYours"));
    const t = TIERS.includes(tier) ? tier : "";
    return this._ask({ op: "push", post: postId, actor: account.actor ?? "", total: t ? this.rules.dv[t] : 0, critFail: false, fiat: true });
  },

  /** Subscribe a character to a Screamsheet feed: the first month is paid now. A feed with a DV is a Library Search first. */
  async subscribe(actor, feedId, { event = null } = {}) {
    const state = this.state;
    const feed = state.feeds[feedId];
    if (!feed || feedId === WIRE) throw new RuleBlock(L("NEONHOME.Social.Error.NoFeed"));
    if (state.subs[actor.uuid]?.[feedId]) return { ok: true, already: true };
    if (feed.price > CPR.wealth(actor)) throw new RuleBlock(L("NEONHOME.Social.Error.NoEb", { eb: feed.price, feed: feed.name }));
    let roll = null;
    if (feed.dv > 0) {
      roll = await CPR.skillCheck(actor, "Library Search", { event, stat: "int" });
      if (!roll) return null;
      await this._rollCard(actor, roll.html);
    }
    return this._ask({ op: "subscribe", actor: actor.uuid, feed: feedId, total: roll?.total ?? null });
  },

  unsubscribe(actor, feedId) {
    return this._ask({ op: "unsubscribe", actor: actor.uuid, feed: feedId });
  },

  friend(fromId, toId) {
    return this._ask({ op: "friend", from: fromId, to: toId });
  },

  unfriend(fromId, toId) {
    return this._ask({ op: "unfriend", from: fromId, to: toId });
  },

  /* GM */

  saveFeed(data = {}) {
    return this._ask({ op: "feed", feed: data });
  },

  deleteFeed(feedId) {
    return this._ask({ op: "feedDelete", feed: feedId });
  },

  /** Publish a news story (GM): { feed, headline, text, image, breaking, byline }. */
  news(story = {}) {
    return this._ask({ op: "news", story });
  },

  draft(postId, how, changes = null) {
    return this._ask({ op: "draft", post: postId, how, changes });
  },

  moderate(postId, how) {
    return this._ask({ op: "moderate", post: postId, how });
  },

  topic(name, removeId = "") {
    return this._ask({ op: "topic", name, remove: removeId });
  },

  saveRules(rules) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    return game.settings.set(MODULE_ID, "socialRules", normalizeRules(rules));
  },

  /* ---------------------------------------- */
  /*  The GM's client                          */
  /* ---------------------------------------- */

  /** One change at a time: read the record, change it, write it back. */
  _edit(fn) {
    const job = this._chain.then(async () => {
      const state = this.state;
      const result = await fn(state);
      if (result !== false) await game.settings.set(MODULE_ID, "social", normalizeSocial(state, L("NEONHOME.Social.Wire")));
      return result;
    });
    this._chain = job.catch(() => null);
    return job;
  },

  async _owns(user, account) {
    if (user?.isGM) return true;
    if (!account?.actor || account.npc) return false;
    const actor = await Promise.resolve(fromUuid(account.actor)).catch(() => null);
    return !!actor?.testUserPermission?.(user, "OWNER");
  },

  async _actorOf(account) {
    return account?.actor ? Promise.resolve(fromUuid(account.actor)).catch(() => null) : null;
  },

  _card(html, icon = ICON) {
    return `<div class="neon-home-chat nah-social-card"><header><i class="${icon}"></i> ${L("NEONHOME.Social.Title")}</header><p>${html}</p></div>`;
  },

  _whisperTo(actor) {
    return game.users.filter((u) => u.isGM || actor?.testUserPermission?.(u, "OWNER")).map((u) => u.id);
  },

  async _gm({ op, ...rest } = {}, user = null) {
    if (!this.on) throw new RuleBlock(L("NEONHOME.Social.Error.Off"));
    const gm = !!user?.isGM;
    const rules = this.rules;
    const denied = () => new RuleBlock(L("NEONHOME.Error.NoPermission"));
    const gmOnly = () => {
      if (!gm) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    };
    // a picture that can't be shown is refused, not silently dropped
    const picture = (v) => {
      const src = String(v ?? "").trim();
      if (src && !cleanImage(src)) throw new RuleBlock(L("NEONHOME.Social.Error.BadImage"));
      return src;
    };
    return this._edit(async (state) => {
      const acct = async (id) => {
        const account = state.accounts[id];
        if (!account || !(await this._owns(user, account))) throw denied();
        return account;
      };
      switch (op) {
        case "account": {
          const handle = cleanHandle(rest.handle);
          if (!handle) throw new RuleBlock(L("NEONHOME.Social.Error.NoHandle"));
          if (Object.values(state.accounts).some((a) => handleKey(a.handle) === handleKey(handle))) throw new RuleBlock(L("NEONHOME.Social.Error.Taken", { handle }));
          const actor = rest.actor ? await Promise.resolve(fromUuid(rest.actor)).catch(() => null) : null;
          const npc = !!rest.npc;
          if (npc) gmOnly();
          else {
            if (!actor || (!gm && !actor.testUserPermission?.(user, "OWNER"))) throw denied();
            const have = accountsOf(state, actor.uuid);
            if (have.length >= rules.maxAccounts) throw new RuleBlock(L("NEONHOME.Social.Error.TooMany", { n: rules.maxAccounts }));
            // the first is the one with their name on it; the rest are alts
            rest.alt = have.length > 0;
          }
          const account = {
            id: newId(), handle, actor: actor?.uuid ?? "", name: npc ? String(rest.name ?? "") : "", bio: rest.bio, avatar: picture(rest.avatar),
            followers: npc ? rest.followers : 0, alt: !npc && !!rest.alt, npc, contact: npc ? String(rest.contact ?? "") : "", created: now()
          };
          state.accounts[account.id] = account;
          return { ok: true, id: account.id };
        }
        case "accountEdit": {
          const account = await acct(rest.account);
          const c = rest.changes ?? {};
          if (c.handle !== undefined && handleKey(c.handle) !== handleKey(account.handle)) {
            const handle = cleanHandle(c.handle);
            if (!handle) throw new RuleBlock(L("NEONHOME.Social.Error.NoHandle"));
            if (Object.values(state.accounts).some((a) => a.id !== account.id && handleKey(a.handle) === handleKey(handle))) throw new RuleBlock(L("NEONHOME.Social.Error.Taken", { handle }));
            account.handle = handle;
          }
          if (c.bio !== undefined) account.bio = String(c.bio);
          if (c.avatar !== undefined) account.avatar = picture(c.avatar);
          if (gm) {
            if (c.followers !== undefined) account.followers = c.followers;
            if (c.fans !== undefined) account.fans = c.fans;
            if (c.name !== undefined) account.name = String(c.name);
            if (c.contact !== undefined) account.contact = String(c.contact);
          }
          return { ok: true };
        }
        case "accountDelete": {
          const account = await acct(rest.account);
          delete state.accounts[account.id];
          return { ok: true };
        }
        case "post": {
          const account = await acct(rest.account);
          const post = normalizePost({
            id: newId(), kind: "patch", account: account.id, text: rest.text, image: rest.image, at: now(), date: this.today(),
            topic: state.topics.some((t) => t.id === rest.topic) ? rest.topic : "", faction: rest.faction
          });
          if (!post) throw new RuleBlock(L("NEONHOME.Social.Error.NoText"));
          state.posts.push(post);
          return { ok: true, id: post.id };
        }
        case "reply": {
          const account = await acct(rest.account);
          const post = state.posts.find((p) => p.id === rest.post && !p.hidden);
          const text = String(rest.text ?? "").trim().slice(0, LIMITS.text);
          if (!post || !text) throw new RuleBlock(L("NEONHOME.Social.Error.NoText"));
          if (post.kind === "news" && !gm && !reads(state, account.actor, post.feed)) throw denied();
          post.replies.push({ id: newId(), account: account.id, text, at: now() });
          // the first answer from someone else tells the poster
          const author = state.accounts[post.account];
          if (author && author.actor && author.actor !== account.actor && post.replies.length === 1) {
            await this._notify(state, rules, author, post.id, L("NEONHOME.Social.Mail.ReplySubject", { handle: account.handle }), text);
          }
          return { ok: true };
        }
        case "like": {
          const account = await acct(rest.account);
          const post = state.posts.find((p) => p.id === rest.post && (gm || !p.hidden));
          if (!post) return false;
          if (post.kind === "news" && !gm && !reads(state, account.actor, post.feed)) throw denied();
          post.likes = post.likes.includes(account.id) ? post.likes.filter((id) => id !== account.id) : [...post.likes, account.id];
          return { ok: true, liked: post.likes.includes(account.id) };
        }
        case "remove": {
          const post = state.posts.find((p) => p.id === rest.post);
          if (!post) return false;
          if (rest.reply) {
            const reply = post.replies.find((x) => x.id === rest.reply);
            if (!reply || !(await this._owns(user, state.accounts[reply.account]))) throw denied();
            post.replies = post.replies.filter((x) => x.id !== reply.id);
            return { ok: true };
          }
          if (post.kind === "news" ? !gm : !(await this._owns(user, state.accounts[post.account]))) throw denied();
          state.posts = state.posts.filter((p) => p.id !== post.id);
          return { ok: true };
        }
        case "push":
          return this._push(state, rules, rest, user);
        case "publish":
          return this._believe(state, rules, rest, user);
        case "subscribe":
          return this._subscribe(state, rules, rest, user);
        case "unsubscribe": {
          const actor = await Promise.resolve(fromUuid(rest.actor)).catch(() => null);
          if (!actor || (!gm && !actor.testUserPermission?.(user, "OWNER"))) throw denied();
          if (!state.subs[actor.uuid]?.[rest.feed]) return false;
          delete state.subs[actor.uuid][rest.feed];
          return { ok: true };
        }
        case "friend":
          return this._friend(state, rules, rest, user);
        case "unfriend": {
          await acct(rest.from);
          const f = friendship(state, rest.from, rest.to);
          if (!f) return false;
          state.friends = state.friends.filter((x) => x !== f);
          return { ok: true };
        }
        case "feed": {
          gmOnly();
          const data = rest.feed ?? {};
          if (data.img !== undefined) data.img = picture(data.img);
          const id = data.id && state.feeds[data.id] ? data.id : newId();
          const before = state.feeds[id] ?? {};
          state.feeds[id] = { ...before, ...data, id, price: id === WIRE ? 0 : data.price ?? before.price ?? rules.feedPrice };
          return { ok: true, id };
        }
        case "feedDelete": {
          gmOnly();
          if (rest.feed === WIRE || !state.feeds[rest.feed]) return false;
          delete state.feeds[rest.feed];
          state.posts = state.posts.filter((p) => p.feed !== rest.feed);
          state.drafts = state.drafts.filter((p) => p.feed !== rest.feed);
          return { ok: true };
        }
        case "news": {
          gmOnly();
          const post = await this._publish(state, rules, { ...rest.story, source: "gm" });
          if (!post) throw new RuleBlock(L("NEONHOME.Social.Error.NoText"));
          return { ok: true, id: post.id };
        }
        case "draft": {
          gmOnly();
          const draft = state.drafts.find((p) => p.id === rest.post);
          if (!draft) return false;
          state.drafts = state.drafts.filter((p) => p !== draft);
          if (rest.how !== "publish") return { ok: true };
          const post = await this._publish(state, rules, { ...draft, ...(rest.changes ?? {}), id: draft.id });
          return { ok: true, id: post?.id ?? null };
        }
        case "moderate": {
          gmOnly();
          const post = state.posts.find((p) => p.id === rest.post);
          if (!post) return false;
          if (rest.how === "delete") state.posts = state.posts.filter((p) => p !== post);
          else if (rest.how === "pin") post.pinned = !post.pinned;
          else if (rest.how === "hide") post.hidden = !post.hidden;
          else return false;
          return { ok: true };
        }
        case "topic": {
          gmOnly();
          if (rest.remove) {
            state.topics = state.topics.filter((t) => t.id !== rest.remove);
            return { ok: true };
          }
          const name = String(rest.name ?? "").trim();
          if (!name) return false;
          const id = newId();
          state.topics.push({ id, name });
          return { ok: true, id };
        }
        default:
          throw new Error(`Unknown Patchwork operation: ${op}`);
      }
    });
  },

  /* ---------------------------------------- */
  /*  Traction                                 */
  /* ---------------------------------------- */

  async _push(state, rules, { post: postId, actor: actorUuid, total, critFail, fiat = false }, user) {
    const post = state.posts.find((p) => p.id === postId && p.kind === "patch");
    const account = state.accounts[post?.account];
    // no character: an NPC account the GM pushes by hand (pushNpc), or a Patch the GM rules on (setTraction)
    const actor = actorUuid ? await Promise.resolve(fromUuid(actorUuid)).catch(() => null) : null;
    if (!post || !account || (actor ? account.actor !== actor.uuid : !!account.actor)) throw new RuleBlock(L("NEONHOME.Social.Error.NotYours"));
    if (!user?.isGM && (fiat || !actor || !actor.testUserPermission?.(user, "OWNER"))) throw new RuleBlock(L("NEONHOME.Error.NoPermission"));
    if (post.pushed) throw new RuleBlock(L("NEONHOME.Social.Error.Pushed"));
    const week = this.clock().week;
    const used = account.pushWeek === week ? account.pushes : 0;
    // the week's pushes are a character's: an NPC's Patch and the GM's own ruling don't count against them
    const counted = !fiat && !account.npc;
    const limit = this.pushLimit(account, rules, actor);
    if (counted && used >= limit) throw new RuleBlock(L("NEONHOME.Social.Error.NoPush", { n: limit }));

    const sum = Math.floor(Number(total) || 0);
    if (!user?.isGM) {
      const mods = this.modsFor(actor, account, post, state, rules).reduce((n, m) => n + m.value, 0);
      this._possible(actor, sum, (this.pushKit(actor).role?.rank ?? 0) + mods + Math.max(...EVIDENCE) + 1);
    }
    const tier = tierFor(sum, rules);
    const need = pushDice(tier, { critFail: !!critFail }, rules);
    const rolls = [];
    const dice = { d10: 0, d6: 0, critFail: !!critFail, rocker: !!actor && (CPR.roles(actor).rockerboy ?? -1) >= 0, media: !!actor && (CPR.roles(actor).media ?? -1) >= 0 };
    for (const die of ["d10", "d6"]) {
      if (!need[die]) continue;
      const roll = await new Roll(`1${die}`).evaluate();
      rolls.push(roll);
      dice[die] = Number(roll.total) || 0;
    }
    const reward = pushReward(tier, dice, rules);
    if (!actor) Object.assign(reward, { eb: 0, reputation: false });  // nobody's wallet or Reputation to pay
    account.followers = Math.max(0, account.followers + reward.followers);
    account.fans += reward.fans;
    if (counted) {
      account.pushWeek = week;
      account.pushes = used + 1;
    }
    post.pushed = { total: sum, tier, followers: reward.followers, eb: reward.eb };

    const lines = [L(`NEONHOME.Social.Push.${tier || (reward.followers < 0 ? "ratio" : "sink")}`, { handle: esc(account.handle), total: sum })];
    if (reward.followers) lines.push(L(reward.followers > 0 ? "NEONHOME.Social.Push.Gain" : "NEONHOME.Social.Push.Loss", { n: Math.abs(reward.followers).toLocaleString("en-US"), total: account.followers.toLocaleString("en-US") }));
    if (reward.eb) lines.push(L("NEONHOME.Social.Push.Eb", { eb: reward.eb }));
    if (reward.fans) lines.push(L(reward.fans > 1 ? "NEONHOME.Social.Push.Crowd" : "NEONHOME.Social.Push.Fans"));
    const button = reward.reputation ? `<button type="button" data-nah-social="rep"><i class="fa-solid fa-star"></i> ${esc(L("NEONHOME.Social.Push.Rep"))}</button>` : "";
    // Two messages: everyone's, with Patchwork's notice to the poster (main.js shows it to their players only),
    // and the GM's whisper with the roll against the DVs and the Reputation button.
    const next = TIERS[TIERS.indexOf(tier) + 1] ?? null;
    const you = `<p class="nah-social-you" data-nah-social-you><i class="fa-solid fa-bell"></i> ${L(`NEONHOME.Social.Notice.${tier || (reward.followers < 0 ? "ratio" : "sink")}`)}</p>`;
    const forGm = `${esc(fiat ? L("NEONHOME.Social.Push.GmSet")
      : next
      ? L("NEONHOME.Social.Push.GmNext", { total: sum, tier: L(`NEONHOME.Social.Tier.${next}`), dv: rules.dv[next] })
      : L("NEONHOME.Social.Push.GmTop", { total: sum }))}${button ? ` ${button}` : ""}`;
    // an alt's card is signed with the handle, never the character behind it
    const data = {
      content: this._card(`${lines.join("<br>")}</p>${you}<p class="nah-none">`),
      speaker: account.alt || !actor ? { alias: `@${account.handle}` } : ChatMessage.getSpeaker({ actor }),
      rolls,
      flags: { [MODULE_ID]: { [SOCIAL_PUSH]: { account: account.id, post: post.id, tier } } }
    };
    await ChatMessage.create(data);
    await this._toGm(account, forGm, { [SOCIAL_PUSH]: { actor: actor?.uuid ?? "", post: post.id, tier, rep: reward.reputation, given: false } });

    if (post.faction && actor) {
      const standing = this._standing(actor, post.faction);
      if (standing !== null && standing <= -rules.factionAt && tier) {
        await ChatMessage.create({ content: this._card(L("NEONHOME.Social.Push.Hostile", { handle: esc(account.handle), faction: esc(this._factionName(post.faction)) }), "fa-solid fa-triangle-exclamation"), whisper: game.users.filter((u) => u.isGM).map((u) => u.id) });
      }
    }
    // paid last: nothing after this can fail and leave the Patch unpushed with the tips kept
    if (reward.news) {
      await this._story(state, rules, "viral", {
        headline: L("NEONHOME.Social.News.viral.Headline", { handle: account.handle }),
        text: L("NEONHOME.Social.News.viral.Text", { handle: account.handle, text: post.text.slice(0, 200) }),
        image: post.image
      });
    }
    if (reward.eb && actor) await CPR.changeWealth(actor, reward.eb, L("NEONHOME.Social.Tips"));
    return { ok: true, tier, followers: reward.followers, eb: reward.eb };
  },

  /** The Publishing roll (the news desk's own _publish is the one that puts a story on a feed). */
  async _believe(state, rules, { post: postId, actor: actorUuid, evidence: proof = 0 }, user) {
    // none, one piece or more than four: nothing else in a request counts
    const evidence = Object.hasOwn(EVIDENCE, Math.floor(Number(proof) || 0)) ? Math.floor(Number(proof) || 0) : 0;
    const post = state.posts.find((p) => p.id === postId && p.kind === "patch");
    const account = state.accounts[post?.account];
    const actor = actorUuid ? await Promise.resolve(fromUuid(actorUuid)).catch(() => null) : null;
    if (!post || !account || !actor || account.actor !== actor.uuid) throw new RuleBlock(L("NEONHOME.Social.Error.NotYours"));
    if (!user?.isGM && !actor.testUserPermission?.(user, "OWNER")) throw new RuleBlock(L("NEONHOME.Error.NoPermission"));
    const rank = CPR.roles(actor).media ?? -1;
    if (rank < 1) throw new RuleBlock(L("NEONHOME.Social.Error.NotMedia"));
    if (post.published) throw new RuleBlock(L("NEONHOME.Social.Error.Published"));
    const tier = post.pushed?.tier ?? "";
    const target = publishTarget({ rank, evidence, tier });
    const roll = await new Roll("1d10").evaluate();
    const d10 = Number(roll.total) || 0;
    const believed = d10 <= target;
    post.published = { roll: d10, target, believed };
    const band = credBand(rank);
    const parts = [`${L("NEONHOME.Social.Publish.Believability")} ${believability(rank)}`];
    if (EVIDENCE[evidence]) parts.push(`${L("NEONHOME.Social.Mod.evidence")} +${EVIDENCE[evidence]}`);
    if (target > believability(rank) + (EVIDENCE[evidence] ?? 0)) parts.push(`${L(`NEONHOME.Social.Tier.${tier}`)} +${tier === "trending" ? 1 : 2}`);
    const line = L(believed ? "NEONHOME.Social.Publish.Believed" : "NEONHOME.Social.Publish.Doubted", {
      handle: esc(account.handle), roll: d10, target, audience: esc(L(`NEONHOME.Social.Publish.Audience.${band}`)) });
    // the GM's part: how the number was reached and, for a story that's believed, what the book says it can change
    const forGm = `${esc(L("NEONHOME.Social.Publish.Gm", { parts: parts.join(", "), target }))}${
      believed ? ` ${esc(L("NEONHOME.Social.Publish.ImpactLine", { impact: L(`NEONHOME.Social.Publish.Impact.${band}`) }))}` : ""}`;
    await ChatMessage.create({
      content: this._card(line, "fa-solid fa-newspaper"),
      speaker: account.alt ? { alias: `@${account.handle}` } : ChatMessage.getSpeaker({ actor }),
      rolls: [roll]
    });
    await this._toGm(account, forGm, {}, "fa-solid fa-newspaper");
    return { ok: true, believed, roll: d10, target };
  },

  /** The GM's own line on a card, whispered to them. No dice in it: a whisper with dice is announced to everyone. */
  _toGm(account, html, flags = {}, icon = ICON) {
    return ChatMessage.create({
      content: this._card(`<b>@${esc(account.handle)}</b></p><p class="nah-social-gm" data-nah-social-gm>${html}`, icon),
      whisper: game.users.filter((u) => u.isGM).map((u) => u.id),
      speaker: { alias: L("NEONHOME.Social.Title") },
      flags: { [MODULE_ID]: flags }
    });
  },

  /**
   * A player's roll is made on their client, so the GM's only has their word for it: one higher than
   * they could have rolled is refused. Two 10s, what the character adds, all their LUCK, and room for
   * the modifier Cyberpunk RED's roll window lets anyone type in.
   */
  _possible(actor, total, bonus) {
    const luck = Number(foundry.utils.getProperty(actor, "system.stats.luck.max")) || Number(foundry.utils.getProperty(actor, "system.stats.luck.value")) || 0;
    if (total > 20 + bonus + luck + TYPED_MOD) throw new RuleBlock(L("NEONHOME.Social.Error.TooHigh", { total, name: actor.name }));
  },

  _factionName(id) {
    try {
      return CPR.credApi()?.factions?.().find((f) => f.id === id)?.name ?? id;
    } catch {
      return id;
    }
  },

  /** +1 Reputation for a Patch that went viral (GM, from the card's button). Once per card. */
  async grantReputation(message) {
    const flag = message?.getFlag?.(MODULE_ID, SOCIAL_PUSH);
    // only a card the GM's client made: a player's own message can carry the same flag
    if (!game.user.isGM || !flag?.rep || flag.given || !(message.author ?? message.user)?.isGM) return null;
    const actor = await Promise.resolve(fromUuid(flag.actor)).catch(() => null);
    if (!actor) return null;
    const reason = L("NEONHOME.Social.Push.RepReason");
    const hub = CPR.credApi();
    if (typeof hub?.adjustReputation === "function") await hub.adjustReputation(actor, 1, reason);
    else {
      const value = Number(foundry.utils.getProperty(actor, "system.reputation.value")) || 0;
      await actor.update({ "system.reputation.value": Math.min(10, value + 1) });
    }
    await message.setFlag(MODULE_ID, SOCIAL_PUSH, { ...flag, given: true });
    await ChatMessage.create({ content: this._card(L("NEONHOME.Social.Push.RepGiven", { name: esc(actor.name) }), "fa-solid fa-star"), speaker: ChatMessage.getSpeaker({ actor }) });
    return true;
  },

  /* ---------------------------------------- */
  /*  Feeds                                    */
  /* ---------------------------------------- */

  async _subscribe(state, rules, { actor: actorUuid, feed: feedId, total }, user) {
    const actor = await Promise.resolve(fromUuid(actorUuid)).catch(() => null);
    const feed = state.feeds[feedId];
    if (!actor || (!user?.isGM && !actor.testUserPermission?.(user, "OWNER"))) throw new RuleBlock(L("NEONHOME.Error.NoPermission"));
    if (!feed || feedId === WIRE) throw new RuleBlock(L("NEONHOME.Social.Error.NoFeed"));
    if (state.subs[actor.uuid]?.[feedId]) return { ok: true, already: true };
    if (feed.dv > 0 && !user?.isGM) {
      const skill = CPR.skill(actor, "Library Search");
      this._possible(actor, Number(total) || 0, (Number(foundry.utils.getProperty(actor, "system.stats.int.value")) || 0) + (Number(skill?.system?.level) || 0));
      const ok = Number(total) >= feed.dv;
      await ChatMessage.create({
        content: `${this._card(`${esc(L("NEONHOME.Maint.VsDV", { total: Number(total) || 0, dv: feed.dv }))}<br>${L(ok ? "NEONHOME.Social.Feed.Found" : "NEONHOME.Social.Feed.NotFound", { name: esc(actor.name), feed: esc(feed.name) })}`, "fa-solid fa-newspaper")}`,
        speaker: ChatMessage.getSpeaker({ actor })
      });
      if (!ok) return { ok: false, found: false };
    }
    if (feed.price > 0) {
      if (CPR.wealth(actor) < feed.price) throw new RuleBlock(L("NEONHOME.Social.Error.NoEb", { eb: feed.price, feed: feed.name }));
      await CPR.changeWealth(actor, -feed.price, L("NEONHOME.Social.Feed.Reason", { feed: feed.name }));
    }
    (state.subs[actor.uuid] ??= {})[feedId] = { paid: this.clock().month };
    return { ok: true, paid: feed.price };
  },

  /**
   * A new month: every paid subscription is charged again, and one a character can't pay lapses
   * (they're told). Only the lead GM's client does this.
   */
  renew() {
    const month = this.clock().month;
    if (this._month === month) return Promise.resolve(false);
    this._month = month;
    if (!this.on || !Object.keys(this.state.subs).length) return Promise.resolve(false);
    return this._edit(async (state) => {
      let changed = false;
      for (const [actorUuid, list] of Object.entries(state.subs)) {
        const actor = await Promise.resolve(fromUuid(actorUuid)).catch(() => null);
        for (const [feedId, sub] of Object.entries(list)) {
          if (sub.paid >= month) continue;
          const feed = state.feeds[feedId];
          changed = true;
          if (!actor || !feed) {
            delete list[feedId];
            continue;
          }
          if (feed.price > CPR.wealth(actor)) {
            delete list[feedId];
            await ChatMessage.create({ content: this._card(L("NEONHOME.Social.Feed.Lapsed", { name: esc(actor.name), feed: esc(feed.name), eb: feed.price }), "fa-solid fa-newspaper"), whisper: this._whisperTo(actor) });
            continue;
          }
          if (feed.price) await CPR.changeWealth(actor, -feed.price, L("NEONHOME.Social.Feed.Reason", { feed: feed.name }));
          sub.paid = month;
        }
      }
      return changed ? { ok: true } : false;
    });
  },

  /* ---------------------------------------- */
  /*  News                                     */
  /* ---------------------------------------- */

  /** Put a story on a feed and tell who reads it. Returns the post, or null when there was nothing to say. */
  async _publish(state, rules, story) {
    const feed = state.feeds[story.feed] ?? state.feeds[WIRE];
    const post = normalizePost({ ...story, id: story.id ?? newId(), kind: "news", feed: feed.id, at: now(), date: this.today(), replies: [], likes: [], pushed: null, hidden: false });
    if (!post || !(post.headline || post.text)) return null;
    state.posts.push(post);
    if (post.breaking) {
      await ChatMessage.create({ content: this._card(`<span class="nah-social-breaking">${esc(L("NEONHOME.Social.Breaking"))}</span> <b>${esc(post.headline || post.text.slice(0, 80))}</b><br><span class="nah-social-from">${esc(feed.name)}</span>`, "fa-solid fa-tower-broadcast") });
    }
    if (story.mail !== false) await this._deliver(state, rules, feed, post);
    return post;
  },

  /** A story the module wrote: straight onto the City Wire, or onto the GM's news desk first. */
  async _story(state, rules, source, story) {
    if (!rules.news[source]) return null;
    const data = { ...story, id: newId(), kind: "news", feed: WIRE, source, at: now(), date: this.today() };
    if (rules.autoPublish) return this._publish(state, rules, data);
    const draft = normalizePost(data);
    if (draft) state.drafts.push(draft);
    return draft;
  },

  /**
   * Report something that happened in the city (the lead GM's client): a story for the City Wire,
   * held on the news desk unless the GM publishes these straight away.
   * @param {string} source - a NEWS_SOURCES key (its switch decides whether anything is written)
   * @param {object} story - { headline, text, image? }
   */
  report(source, story) {
    if (!this.on || !game.user.isGM || !this.rules.news[source]) return Promise.resolve(null);
    return this._edit(async (state) => {
      const post = await this._story(state, this.rules, source, story);
      if (!post) return false;
      if (!this.rules.autoPublish) ui.notifications?.info(L("NEONHOME.Social.Desk.Waiting", { headline: esc(post.headline) }));
      return { ok: true, id: post.id };
    });
  },

  /** A published Neon Hub screamsheet, carried on a feed of its masthead's name (free: the Hub already delivers it). */
  importSheet(pageId, { masthead, stories = [] } = {}) {
    if (!this.on || !game.user.isGM || !this.rules.news.hubSheets || !pageId) return Promise.resolve(null);
    return this._edit(async (state) => {
      if (state.imported.includes(pageId)) return false;
      state.imported.push(pageId);
      const name = String(masthead ?? "").trim() || L("NEONHOME.Social.Wire");
      let feed = Object.values(state.feeds).find((f) => f.name.toLowerCase() === name.toLowerCase());
      if (!feed) {
        feed = { id: newId(), name, price: 0, dv: 0, hub: true };
        state.feeds[feed.id] = feed;
      }
      for (const s of stories) {
        await this._publish(state, this.rules, { feed: feed.id, headline: s.headline, text: s.text, image: s.image, breaking: false, source: "hub", mail: false });
      }
      return { ok: true, feed: feed.id };
    });
  },

  /** Mail a story to the characters who read its feed (a breaking story: to every player character). */
  async _deliver(state, rules, feed, post) {
    if (!rules.mail || !SocialMsg.active) return 0;
    const everyone = post.breaking;
    if (!everyone && feed.id === WIRE) return 0;
    const readers = game.actors.filter((a) => a.type === "character" && a.hasPlayerOwner && (everyone || state.subs[a.uuid]?.[feed.id]));
    if (!readers.length) return 0;
    feed.contact = await SocialMsg.contact(feed.contact, { name: feed.name, email: `${feed.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "wire"}@screamsheet.net`, portrait: feed.img || undefined });
    if (!feed.contact) return 0;
    let n = 0;
    const body = `${post.image ? `<p><img src="${esc(post.image)}" style="max-width:100%"></p>` : ""}<p>${esc(post.text).replace(/\n/g, "<br>")}</p>`;
    for (const actor of readers) {
      const id = await SocialMsg.mail({ contactId: feed.contact, toActorId: actor.id, subject: post.headline || post.text.slice(0, 60), body, urgent: post.breaking });
      if (!id) continue;
      state.mail[id] = post.id;
      n++;
    }
    return n;
  },

  /** A note from Patchwork itself to an account's character. */
  async _notify(state, rules, account, postId, subject, text) {
    if (!rules.mail || !SocialMsg.active) return false;
    const actor = await this._actorOf(account);
    if (!actor?.hasPlayerOwner) return false;
    state.contact = await SocialMsg.contact(state.contact, { name: L("NEONHOME.Social.Title"), email: "noreply@patchwork.nc" });
    const id = await SocialMsg.mail({ contactId: state.contact, toActorId: actor.id, subject, body: `<p>${esc(text).replace(/\n/g, "<br>")}</p>` });
    if (id && postId) state.mail[id] = postId;
    return !!id;
  },

  /* ---------------------------------------- */
  /*  Friends                                  */
  /* ---------------------------------------- */

  async _friend(state, rules, { from: fromId, to: toId }, user) {
    const from = state.accounts[fromId];
    const to = state.accounts[toId];
    if (!from || !to || from.id === to.id || !(await this._owns(user, from))) throw new RuleBlock(L("NEONHOME.Error.NoPermission"));
    if (from.actor && from.actor === to.actor) throw new RuleBlock(L("NEONHOME.Social.Error.Self"));
    const f = friendship(state, from.id, to.id);
    if (f?.status === "friends") return { ok: true, friends: true };
    // answering their request, or the GM's NPC saying yes at once
    const answers = f && f.a === to.id;
    if (!f && !(to.npc && user?.isGM)) {
      state.friends.push({ a: from.id, b: to.id, status: "asked", at: now() });
      await this._notify(state, rules, to, "", L("NEONHOME.Social.Mail.FriendSubject", { handle: from.handle }), L("NEONHOME.Social.Mail.FriendText", { handle: from.handle }));
      return { ok: true, friends: false };
    }
    if (f && !answers) return { ok: true, friends: false };
    if (f) f.status = "friends";
    else state.friends.push({ a: from.id, b: to.id, status: "friends", at: now() });
    const shared = await this._swap(rules, from, to);
    const whisper = new Set(game.users.filter((u) => u.isGM).map((u) => u.id));
    for (const account of [from, to]) {
      const actor = account.npc ? null : await this._actorOf(account);
      for (const id of actor ? this._whisperTo(actor) : []) whisper.add(id);
    }
    await ChatMessage.create({
      content: this._card(`${L("NEONHOME.Social.Friend.Made", { a: esc(from.handle), b: esc(to.handle) })}${shared ? `<br>${L("NEONHOME.Social.Friend.Numbers")}` : ""}`, "fa-solid fa-user-group"),
      whisper: [...whisper]
    });
    return { ok: true, friends: true, shared };
  },

  /**
   * Two friends swap numbers: each one's Messenger contact card goes into the other's contact
   * list. Not for an anonymous alt (the card would say who is behind it), and only a player's
   * character receives a card.
   */
  async _swap(rules, a, b) {
    if (!rules.shareNumbers || !SocialMsg.active || a.alt || b.alt) return 0;
    let n = 0;
    for (const [giver, taker] of [[a, b], [b, a]]) {
      const to = taker.npc ? null : await this._actorOf(taker);
      if (!to?.hasPlayerOwner) continue;
      const from = await this._actorOf(giver);
      const contact = giver.contact || (from ? await SocialMsg.contact("", { name: from.name, actorId: from.id, portrait: from.img || undefined }) : "");
      if (contact && await SocialMsg.give(contact, to)) n++;
    }
    return n;
  }
};
