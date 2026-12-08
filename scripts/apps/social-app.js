import { MODULE_ID, TEMPLATE_PATH, NEON_HUB_ID } from "../constants.js";
import { Compat } from "../compat.js";
import { HomeOps } from "../home/ops.js";
import { SocialOps, ICON } from "../home/social-ops.js";
import { CPR } from "../cpr.js";
import { SocialMsg } from "../home/social-msg.js";
import { WIRE, LIMITS, TIERS, NEWS_SOURCES, DEFAULT_RULES, accountsOf, friendship, reads, sortPosts, cleanImage } from "../data/social.js";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const esc = (s) => Handlebars.escapeExpression(String(s ?? ""));
const count = (n) => (Number(n) || 0).toLocaleString("en-US");

const VIEWS = [
  { id: "timeline", icon: "fa-solid fa-seedling" },
  { id: "feeds", icon: "fa-solid fa-newspaper" },
  { id: "people", icon: "fa-solid fa-user-group" },
  { id: "desk", icon: "fa-solid fa-tower-broadcast", gm: true },
  { id: "rules", icon: "fa-solid fa-scale-balanced", gm: true }
];
const FILTERS = ["all", "patches", "news"];

/**
 * Patchwork: the city's social feed, in a window of its own (not a tab of the home suite, and not
 * tied to one character's home). A user picks which of their accounts they are, reads the
 * timeline, posts, pushes a Patch for traction, subscribes to Screamsheet feeds and adds friends.
 * The GM also gets the News Desk and the Rules.
 */
export class SocialApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static instance = null;

  static DEFAULT_OPTIONS = {
    id: `${MODULE_ID}-patchwork`,
    classes: ["neon-home", "nah-social"],
    tag: "div",
    window: { title: "NEONHOME.Social.Title", icon: ICON, resizable: true },
    position: { width: 980, height: 820 },
    actions: {
      socialView: SocialApp.#onView,
      socialFilter: SocialApp.#onFilter,
      socialNewAccount: SocialApp.#onNewAccount,
      socialEditAccount: SocialApp.#onEditAccount,
      socialDeleteAccount: SocialApp.#onDeleteAccount,
      socialNpc: SocialApp.#onNpc,
      socialPost: SocialApp.#onPost,
      socialPickImage: SocialApp.#onPickImage,
      socialClearImage: SocialApp.#onClearImage,
      socialLike: SocialApp.#onLike,
      socialReply: SocialApp.#onReply,
      socialPush: SocialApp.#onPush,
      socialTraction: SocialApp.#onTraction,
      socialPublish: SocialApp.#onPublish,
      socialRemove: SocialApp.#onRemove,
      socialModerate: SocialApp.#onModerate,
      socialProfile: SocialApp.#onProfile,
      socialFriend: SocialApp.#onFriend,
      socialUnfriend: SocialApp.#onUnfriend,
      socialMessage: SocialApp.#onMessage,
      socialSubscribe: SocialApp.#onSubscribe,
      socialUnsubscribe: SocialApp.#onUnsubscribe,
      socialFeedEdit: SocialApp.#onFeedEdit,
      socialFeedDelete: SocialApp.#onFeedDelete,
      socialNews: SocialApp.#onNews,
      socialBreaking: SocialApp.#onBreaking,
      socialDraft: SocialApp.#onDraft,
      socialTopicAdd: SocialApp.#onTopicAdd,
      socialTopicRemove: SocialApp.#onTopicRemove,
      socialRulesSave: SocialApp.#onRulesSave,
      socialRulesReset: SocialApp.#onRulesReset,
      socialImage: SocialApp.#onImage
    }
  };

  static PARTS = {
    body: { template: `${TEMPLATE_PATH}/social.hbs`, scrollable: [".nah-social-main"] }
  };

  /** What the window remembers between renders (not `state`: ApplicationV2 owns that name). */
  uiState = { view: "timeline", filter: "all", account: null, profile: null, focus: null, busy: false, draft: { text: "", image: "", topic: "", faction: "" } };

  /**
   * Open Patchwork.
   * @param {object} [o] - { view: "timeline"|"feeds"|"people"|"desk"|"rules", post: a post id to show, actor: post as this character }
   */
  static open({ view = null, post = null, actor = null } = {}) {
    if (!SocialOps.on) {
      ui.notifications.warn(L("NEONHOME.Social.Error.Off"));
      return null;
    }
    const app = (this.instance ??= new this());
    const ui_ = app.uiState;
    if (view && VIEWS.some((v) => v.id === view && (!v.gm || game.user.isGM))) ui_.view = view;
    if (post) Object.assign(ui_, { view: "timeline", filter: "all", focus: post });
    if (actor) ui_.account = accountsOf(SocialOps.state, actor.uuid)[0]?.id ?? ui_.account;
    app.render({ force: true });
    return app;
  }

  /**
   * Someone changed Patchwork: draw again, but not under someone's fingers. While this user is
   * typing in the window, the redraw waits until they leave the field.
   */
  static refresh() {
    const app = this.instance;
    if (!app?.rendered) return;
    const active = globalThis.document?.activeElement;
    if (active && app.element?.contains(active) && active.matches?.("textarea, input[type=text]")) {
      app._stale = true;
      return;
    }
    app.render();
  }

  /** Run something that changes Patchwork, then draw again. */
  async act(fn) {
    if (this.uiState.busy) return null;
    this.uiState.busy = true;
    this.element?.classList.add("is-busy");
    try {
      return await HomeOps.run(fn);
    } finally {
      this.uiState.busy = false;
      this.element?.classList.remove("is-busy");
      if (this.rendered) this.render();
    }
  }

  /* ---------------------------------------- */
  /*  Context                                  */
  /* ---------------------------------------- */

  /** Who an account is, as this user may know it: an alt's owner is the GM's and the owner's to see. */
  static person(account, state, mine) {
    if (!account) return { handle: "?", name: "", avatar: "", own: false };
    const actor = account.actor ? fromUuidSync(account.actor) : null;
    const own = mine.has(account.id);
    const known = !account.alt || own || game.user.isGM;
    return {
      id: account.id,
      handle: account.handle,
      name: account.npc ? account.name || actor?.name || "" : known ? actor?.name ?? "" : "",
      avatar: account.avatar || (known ? actor?.img ?? "" : ""),
      alt: account.alt && known,
      npc: account.npc,
      own
    };
  }

  static dateLabel(date) {
    if (!date) return "";
    const key = `NEONHUB.Calendar.MonthShort.${date.month}`;
    const month = game.modules.get(NEON_HUB_ID)?.active && game.i18n.has(key) ? game.i18n.localize(key) : null;
    return month ? `${date.day} ${month} ${date.year}` : `${date.year}-${String(date.month).padStart(2, "0")}-${String(date.day).padStart(2, "0")}`;
  }

  async _prepareContext() {
    const state = SocialOps.state;
    const rules = SocialOps.rules;
    const ui_ = this.uiState;
    const gm = game.user.isGM;
    const mineList = SocialOps.mine(state).sort((a, b) => Number(a.npc) - Number(b.npc) || a.handle.localeCompare(b.handle));
    const mine = new Set(mineList.map((a) => a.id));
    if (!mine.has(ui_.account)) ui_.account = (gm ? null : mineList[0]?.id) ?? null;
    const me = state.accounts[ui_.account] ?? null;
    const meActor = me?.actor ? fromUuidSync(me.actor) : null;
    if (!VIEWS.some((v) => v.id === ui_.view && (!v.gm || gm))) ui_.view = "timeline";
    const view = ui_.view;
    const person = (id) => SocialApp.person(state.accounts[id], state, mine);
    const factions = SocialOps.factions();
    const factionName = (id) => factions.find((f) => f.id === id)?.name ?? "";

    const context = {
      gm,
      busy: ui_.busy,
      views: VIEWS.filter((v) => !v.gm || gm).map((v) => ({ ...v, label: L(`NEONHOME.Social.View.${v.id}`), active: v.id === view, badge: v.id === "desk" ? state.drafts.length || null : null })),
      view: { [view]: true },
      accounts: mineList.map((a) => ({ id: a.id, label: `@${a.handle}${a.npc ? ` · ${L("NEONHOME.Social.Npc")}` : a.alt ? ` · ${L("NEONHOME.Social.Alt")}` : ""}`, selected: a.id === ui_.account })),
      me: me ? { ...person(me.id), followers: count(me.followers), fans: me.fans, pushes: SocialOps.pushesLeft(me, rules) } : null,
      reader: gm && !me,
      canCreate: gm || game.actors.some((a) => a.type === "character" && a.isOwner),
      messenger: SocialMsg.active
    };

    if (view === "timeline") {
      const actorUuid = me?.actor ?? "";
      const shown = sortPosts(state.posts).filter((p) => {
        if (p.hidden && !gm) return false;
        if (ui_.filter === "patches") return p.kind === "patch";
        if (ui_.filter === "news") return p.kind === "news";
        return true;
      });
      context.filters = FILTERS.map((f) => ({ id: f, label: L(`NEONHOME.Social.Filter.${f}`), active: f === ui_.filter }));
      context.posts = shown.map((p) => {
        const news = p.kind === "news";
        const feed = news ? state.feeds[p.feed] : null;
        const locked = news && !gm && !reads(state, actorUuid, p.feed);
        const author = news ? null : person(p.account);
        const own = !news && mine.has(p.account);
        return {
          id: p.id,
          news,
          focus: p.id === ui_.focus,
          author,
          feed: feed?.name ?? "",
          feedImg: feed?.img ?? "",
          byline: p.byline,
          headline: p.headline,
          text: locked ? "" : p.text,
          image: locked ? "" : p.image,
          locked,
          lockedFeed: locked ? feed?.id : null,
          date: SocialApp.dateLabel(p.date),
          topic: state.topics.find((t) => t.id === p.topic)?.name ?? "",
          faction: factionName(p.faction),
          breaking: p.breaking,
          pinned: p.pinned,
          hidden: p.hidden,
          own,
          likes: p.likes.length,
          liked: !!me && p.likes.includes(me.id),
          canAct: !!me && !locked,
          // a player pushes their own character's Patch; the GM can push anyone's, an NPC account's included
          canPush: !news && !p.pushed && (gm ? !!state.accounts[p.account] : own && !!me && me.id === p.account && !!meActor && !me.npc),
          pushOff: !state.accounts[p.account]?.npc && SocialOps.pushesLeft(state.accounts[p.account], rules) < 1,
          canSet: gm && !news && !p.pushed && !!state.accounts[p.account],
          // a Media publishes their own Patch as a story (the GM: any Media's), once
          canPublish: !news && !p.published && SocialApp.isMedia(state.accounts[p.account]) && (gm || (own && !!me && me.id === p.account)),
          published: p.published ? { key: p.published.believed ? "believed" : "doubted", label: L(`NEONHOME.Social.Publish.${p.published.believed ? "BadgeYes" : "BadgeNo"}`), roll: p.published.roll, target: p.published.target } : null,
          pushed: p.pushed ? { tier: L(`NEONHOME.Social.Tier.${p.pushed.tier || "sink"}`), key: p.pushed.tier || "sink", total: p.pushed.total } : null,
          canRemove: news ? gm : own,
          replies: locked ? [] : p.replies.map((r) => ({ id: r.id, ...person(r.account), text: r.text, canRemove: gm || mine.has(r.account) }))
        };
      });
      const canBrowse = !!game.user.can?.("FILES_BROWSE");
      context.compose = me ? {
        ...ui_.draft,
        max: LIMITS.text,
        topics: state.topics.map((t) => ({ ...t, selected: t.id === ui_.draft.topic })),
        factions: factions.map((f) => ({ ...f, selected: f.id === ui_.draft.faction })),
        canBrowse,
        canUrl: gm || rules.urls,
        noImage: !canBrowse && !gm && !rules.urls
      } : null;
    }

    if (view === "feeds") {
      const actorUuid = meActor && !me.npc ? me.actor : "";
      context.character = actorUuid ? meActor.name : "";
      context.feeds = Object.values(state.feeds).sort((a, b) => Number(b.id === WIRE) - Number(a.id === WIRE) || a.name.localeCompare(b.name)).map((f) => ({
        ...f,
        wire: f.id === WIRE,
        priceLabel: f.price ? L("NEONHOME.Social.Feed.Price", { eb: f.price }) : L("NEONHOME.Social.Feed.Free"),
        stories: state.posts.filter((p) => p.feed === f.id).length,
        readers: Object.values(state.subs).filter((s) => s[f.id]).length,
        subscribed: !!actorUuid && !!state.subs[actorUuid]?.[f.id],
        canSubscribe: !!actorUuid && f.id !== WIRE
      }));
    }

    if (view === "people") {
      const numbers = SocialMsg.active && rules.shareNumbers;
      const row = (a) => {
        const p = person(a.id);
        const f = me && me.id !== a.id ? friendship(state, me.id, a.id) : null;
        const friends = f?.status === "friends";
        const actor = a.actor ? fromUuidSync(a.actor) : null;
        return {
          ...p,
          bio: a.bio,
          followers: count(a.followers),
          fans: a.fans,
          patches: state.posts.filter((x) => x.account === a.id && (!x.hidden || gm)).length,
          me: me?.id === a.id,
          friends,
          asked: f?.status === "asked" && f.a === me?.id,
          asksMe: f?.status === "asked" && f.b === me?.id,
          canFriend: !!me && me.id !== a.id && !(me.actor && me.actor === a.actor),
          number: friends && numbers && !a.alt && !me?.alt && actor ? SocialMsg.number(actor) : "",
          canMessage: friends && SocialMsg.active && !a.alt && !me?.alt && !!actor && !!meActor,
          canEdit: gm || p.own
        };
      };
      const all = Object.values(state.accounts).sort((a, b) => b.followers - a.followers || a.handle.localeCompare(b.handle));
      context.people = all.map(row);
      context.requests = me ? state.friends.filter((f) => f.status === "asked" && f.b === me.id).map((f) => person(f.a)) : [];
      context.numbers = numbers;
      const prof = state.accounts[ui_.profile];
      if (prof) {
        context.profile = {
          ...row(prof),
          posts: sortPosts(state.posts.filter((p) => p.account === prof.id && (!p.hidden || gm))).slice(0, 20).map((p) => ({ id: p.id, text: p.text, image: p.image, date: SocialApp.dateLabel(p.date), pushed: p.pushed ? L(`NEONHOME.Social.Tier.${p.pushed.tier || "sink"}`) : "" }))
        };
      }
    }

    if (view === "desk" && gm) {
      context.drafts = state.drafts.map((d) => ({ id: d.id, headline: d.headline, text: d.text, source: L(`NEONHOME.Social.Source.${d.source || "gm"}`) }));
      context.topics = state.topics;
      context.autoPublish = rules.autoPublish;
    }

    if (view === "rules" && gm) {
      context.rules = {
        ...rules,
        followerSteps: rules.followerSteps.join(", "),
        tiers: TIERS.map((t) => ({ key: t, label: L(`NEONHOME.Social.Tier.${t}`), dv: rules.dv[t], gain: rules.gain[t] })),
        sources: NEWS_SOURCES.map((k) => ({ key: k, label: L(`NEONHOME.Social.Source.${k}`), on: rules.news[k] }))
      };
    }
    return context;
  }

  _onRender(context, options) {
    super._onRender?.(context, options);
    const root = this.element;
    const ui_ = this.uiState;
    this._stale = false;
    if (!root.dataset.socialBlur) {
      root.dataset.socialBlur = "1";
      root.addEventListener("focusout", () => setTimeout(() => {
        if (this._stale && this.rendered && !this.uiState.busy) SocialApp.refresh();
      }, 50));
    }
    root.querySelector("[data-social-account]")?.addEventListener("change", (ev) => {
      ui_.account = ev.target.value || null;
      this.render();
    });
    // what's being typed survives a redraw (someone else posting redraws the window)
    for (const el of root.querySelectorAll("[data-social-draft]")) {
      el.addEventListener(el.tagName === "SELECT" ? "change" : "input", () => {
        ui_.draft[el.dataset.socialDraft] = el.value;
        const left = root.querySelector("[data-social-left]");
        if (left && el.dataset.socialDraft === "text") left.textContent = String(LIMITS.text - el.value.length);
      });
    }
    for (const input of root.querySelectorAll("[data-social-reply]")) {
      input.addEventListener("keydown", (ev) => {
        if (ev.key !== "Enter") return;
        ev.preventDefault();
        input.closest("[data-post]")?.querySelector('[data-action="socialReply"]')?.click();
      });
    }
    if (ui_.focus) {
      root.querySelector(`[data-post="${ui_.focus}"]`)?.scrollIntoView?.({ block: "center" });
      ui_.focus = null;
    }
  }

  get me() {
    return SocialOps.state.accounts[this.uiState.account] ?? null;
  }

  get meActor() {
    const me = this.me;
    return me?.actor ? fromUuidSync(me.actor) : null;
  }

  /* ---------------------------------------- */
  /*  Dialogs                                  */
  /* ---------------------------------------- */

  /** A small form in a dialog: resolves to { name: value } or null. */
  static async form(title, fields, { icon = ICON, ok = null, width = 440 } = {}) {
    const row = (f) => {
      const label = `<label>${esc(f.label)}</label>`;
      if (f.type === "select") return `<div class="form-group">${label}<select name="${f.name}">${f.options.map((o) => `<option value="${esc(o.value)}"${o.value === f.value ? " selected" : ""}>${esc(o.label)}</option>`).join("")}</select></div>`;
      if (f.type === "textarea") return `<div class="form-group stacked">${label}<textarea name="${f.name}" rows="${f.rows ?? 4}" maxlength="${f.max ?? 2000}">${esc(f.value ?? "")}</textarea></div>`;
      if (f.type === "checkbox") return `<div class="form-group"><label class="checkbox"><input type="checkbox" name="${f.name}"${f.value ? " checked" : ""}> ${esc(f.label)}</label></div>`;
      if (f.type === "image") return `<div class="form-group">${label}<div class="form-fields"><input type="text" name="${f.name}" value="${esc(f.value ?? "")}" placeholder="${esc(L("NEONHOME.Social.Compose.ImageHint"))}">${game.user.can?.("FILES_BROWSE") ? `<button type="button" data-pick="${f.name}" data-tooltip="${esc(L("NEONHOME.Social.Compose.Pick"))}"><i class="fa-solid fa-file-image"></i></button>` : ""}</div></div>`;
      return `<div class="form-group">${label}<input type="${f.type ?? "text"}" name="${f.name}" value="${esc(f.value ?? "")}"${f.max ? ` maxlength="${f.max}"` : ""}${f.placeholder ? ` placeholder="${esc(f.placeholder)}"` : ""}></div>${f.hint ? `<p class="nah-hint">${esc(f.hint)}</p>` : ""}`;
    };
    return Compat.DialogV2.prompt({
      window: { title, icon },
      position: { width },
      content: `<div class="nah-social-form">${fields.map(row).join("")}</div>`,
      classes: ["neon-home-dialog", "nah-social-dialog"],
      rejectClose: false,
      render: (event, arg) => {
        const root = arg instanceof HTMLElement ? arg : arg?.element ?? event?.target?.element;
        for (const button of root?.querySelectorAll?.("[data-pick]") ?? []) {
          button.addEventListener("click", () => SocialApp.pickImage((path) => {
            const input = button.closest(".form-fields")?.querySelector("input");
            if (input) input.value = path;
          }));
        }
      },
      ok: {
        label: ok ?? L("NEONHOME.Social.Save"),
        callback: (event, button) => {
          const out = {};
          for (const f of fields) {
            const el = button.form.elements.namedItem(f.name);
            out[f.name] = f.type === "checkbox" ? !!el?.checked : el?.value ?? "";
          }
          return out;
        }
      }
    });
  }

  /**
   * Foundry's own file picker, for a user allowed to browse files. Whether they can also upload
   * in it is Foundry's (and The Forge's) permission, not this module's.
   */
  static pickImage(callback, current = "") {
    if (!game.user.can?.("FILES_BROWSE")) {
      ui.notifications.warn(L("NEONHOME.Social.Error.NoBrowse"));
      return null;
    }
    const picker = new Compat.FilePicker({ type: "image", current, callback: (path) => callback(String(path ?? "")) });
    picker.render(true);
    return picker;
  }

  /* ---------------------------------------- */
  /*  Actions                                  */
  /* ---------------------------------------- */

  static #onView(event, target) {
    this.uiState.view = target.dataset.view;
    this.uiState.profile = null;
    this.render();
  }

  static #onFilter(event, target) {
    this.uiState.filter = target.dataset.filter;
    this.render();
  }

  static async #onNewAccount() {
    const chars = game.actors.filter((a) => a.type === "character" && a.isOwner && (game.user.isGM ? a.hasPlayerOwner : true));
    if (!chars.length) return ui.notifications.warn(L("NEONHOME.NoCharacter"));
    const current = this.meActor?.uuid ?? game.user.character?.uuid ?? chars[0].uuid;
    const data = await SocialApp.form(L("NEONHOME.Social.Account.New"), [
      { name: "actor", type: "select", label: L("NEONHOME.Social.Account.Character"), value: current, options: chars.map((a) => ({ value: a.uuid, label: a.name })) },
      { name: "handle", label: L("NEONHOME.Social.Account.Handle"), max: LIMITS.handle, placeholder: "@", hint: L("NEONHOME.Social.Account.HandleHint", { n: SocialOps.rules.maxAccounts }) },
      { name: "bio", type: "textarea", rows: 2, max: LIMITS.bio, label: L("NEONHOME.Social.Account.Bio") },
      { name: "avatar", type: "image", label: L("NEONHOME.Social.Account.Avatar") }
    ], { icon: "fa-solid fa-user-plus" });
    if (!data) return null;
    return this.act(async () => {
      const res = await SocialOps.createAccount(fromUuidSync(data.actor), data);
      if (res?.id) this.uiState.account = res.id;
    });
  }

  static async #onNpc() {
    const data = await SocialApp.form(L("NEONHOME.Social.Account.NewNpc"), [
      { name: "handle", label: L("NEONHOME.Social.Account.Handle"), max: LIMITS.handle, placeholder: "@" },
      { name: "name", label: L("NEONHOME.Social.Account.Name") },
      { name: "followers", type: "number", label: L("NEONHOME.Social.Followers"), value: 0 },
      { name: "bio", type: "textarea", rows: 2, max: LIMITS.bio, label: L("NEONHOME.Social.Account.Bio") },
      { name: "avatar", type: "image", label: L("NEONHOME.Social.Account.Avatar") },
      { name: "contact", label: L("NEONHOME.Social.Account.Contact"), hint: L("NEONHOME.Social.Account.ContactHint") }
    ], { icon: "fa-solid fa-user-secret" });
    if (!data) return null;
    return this.act(async () => {
      const res = await SocialOps.createNpc(data);
      if (res?.id) this.uiState.account = res.id;
    });
  }

  static async #onEditAccount(event, target) {
    const account = SocialOps.state.accounts[target.closest("[data-account]")?.dataset.account ?? this.uiState.account];
    if (!account) return null;
    const fields = [
      { name: "handle", label: L("NEONHOME.Social.Account.Handle"), value: account.handle, max: LIMITS.handle },
      { name: "bio", type: "textarea", rows: 2, max: LIMITS.bio, label: L("NEONHOME.Social.Account.Bio"), value: account.bio },
      { name: "avatar", type: "image", label: L("NEONHOME.Social.Account.Avatar"), value: account.avatar }
    ];
    if (game.user.isGM) {
      fields.push({ name: "followers", type: "number", label: L("NEONHOME.Social.Followers"), value: account.followers });
      if (account.npc) fields.push({ name: "name", label: L("NEONHOME.Social.Account.Name"), value: account.name }, { name: "contact", label: L("NEONHOME.Social.Account.Contact"), value: account.contact, hint: L("NEONHOME.Social.Account.ContactHint") });
    }
    const data = await SocialApp.form(`@${account.handle}`, fields, { icon: "fa-solid fa-user-pen" });
    return data ? this.act(() => SocialOps.editAccount(account.id, data)) : null;
  }

  static async #onDeleteAccount(event, target) {
    const account = SocialOps.state.accounts[target.closest("[data-account]")?.dataset.account];
    if (!account) return null;
    const ok = await Compat.DialogV2.confirm({
      window: { title: `@${account.handle}`, icon: "fa-solid fa-user-slash" },
      content: `<p>${esc(L("NEONHOME.Social.Account.DeleteAsk", { handle: account.handle }))}</p>`,
      classes: ["neon-home-dialog"],
      rejectClose: false
    });
    if (!ok) return null;
    this.uiState.profile = null;
    return this.act(() => SocialOps.deleteAccount(account.id));
  }

  static #onPost() {
    const draft = this.uiState.draft;
    return this.act(async () => {
      const res = await SocialOps.post(this.uiState.account, draft);
      if (res?.ok) this.uiState.draft = { text: "", image: "", topic: "", faction: "" };
    });
  }

  static #onPickImage() {
    return SocialApp.pickImage((path) => {
      if (!cleanImage(path)) return ui.notifications.warn(L("NEONHOME.Social.Error.BadImage"));
      this.uiState.draft.image = path;
      this.render();
    }, this.uiState.draft.image);
  }

  static #onClearImage() {
    this.uiState.draft.image = "";
    this.render();
  }

  static #onImage(event, target) {
    const src = target.dataset.src;
    if (!src) return;
    const Popout = Compat.ImagePopout;
    try {
      (Compat.generation >= 13 ? new Popout({ src, window: { title: L("NEONHOME.Social.Title") } }) : new Popout(src, { title: L("NEONHOME.Social.Title") })).render(true);
    } catch (err) {
      console.warn(`${MODULE_ID} | Patchwork: the picture didn't open`, err);
    }
  }

  static #onLike(event, target) {
    const postId = target.closest("[data-post]")?.dataset.post;
    return this.act(() => SocialOps.like(this.uiState.account, postId));
  }

  static #onReply(event, target) {
    const li = target.closest("[data-post]");
    const input = li?.querySelector("[data-social-reply]");
    const text = input?.value ?? "";
    if (!text.trim()) return null;
    return this.act(() => SocialOps.reply(this.uiState.account, li.dataset.post, text));
  }

  static async #onPush(event, target) {
    const postId = target.closest("[data-post]")?.dataset.post;
    if (!game.user.isGM) return SocialApp.pushAs(this, this.meActor, postId, event);
    // the GM pushes as whoever posted it: that character's own roll, or, for an NPC account with no character, a base the GM names
    const account = SocialOps.state.accounts[SocialOps.state.posts.find((p) => p.id === postId)?.account];
    const actor = account?.actor ? fromUuidSync(account.actor) : null;
    if (actor) return SocialApp.pushAs(this, actor, postId, event);
    const got = await SocialApp.form(L("NEONHOME.Social.Push.NpcTitle", { handle: account?.handle ?? "?" }),
      [{ name: "base", type: "number", label: L("NEONHOME.Social.Push.Base"), value: 4, hint: L("NEONHOME.Social.Push.BaseHint") }],
      { ok: L("NEONHOME.Social.PushIt") });
    if (!got) return null;
    return this.act(() => SocialOps.pushNpc(postId, got.base));
  }

  /** A character's push: first whether a Complementary Check goes with it (and a Media's evidence), then the roll. */
  static async pushAs(app, actor, postId, event) {
    const kit = actor ? SocialOps.pushKit(actor) : { media: false };
    const rules = SocialOps.rules;
    let complementary = "";
    let evidence = 0;
    const fields = [];
    // a Complementary Check: a relevant Skill rolled first, or one a crewmate already made
    if (actor && rules.compDv > 0) {
      fields.push({ name: "complementary", type: "select", label: L("NEONHOME.Social.Push.Comp"), value: "", hint: L("NEONHOME.Social.Push.CompHint", { dv: rules.compDv }),
        options: [{ value: "", label: L("NEONHOME.Social.Push.CompNone") }, { value: "__made", label: L("NEONHOME.Social.Push.CompMade") },
          ...SocialOps.complementarySkills(actor).map((k) => ({ value: k.name, label: `${k.name} ${k.level}` }))] });
    }
    // a Media's evidence, as Publishing counts it
    if (kit.media) {
      fields.push({ name: "evidence", type: "select", label: L("NEONHOME.Social.Push.Evidence"), value: "0", hint: L("NEONHOME.Social.Push.EvidenceHint"),
        options: [0, 1, 2].map((n) => ({ value: String(n), label: L(`NEONHOME.Social.Push.Evidence${n}`) })) });
    }
    if (fields.length) {
      const got = await SocialApp.form(L("NEONHOME.Social.PushIt"), fields, { ok: L("NEONHOME.Social.PushIt") });
      if (!got) return null;
      complementary = got.complementary === "__made" ? true : got.complementary ?? "";
      evidence = Number(got.evidence) || 0;
    }
    return app.act(() => SocialOps.push(actor, postId, { event, complementary, evidence }));
  }

  /** Whether a character with a Media's Credibility is behind an account. */
  static isMedia(account) {
    const actor = account?.actor ? fromUuidSync(account.actor) : null;
    return !!actor && (CPR.roles(actor).media ?? -1) >= 1;
  }

  /** A Media publishes a Patch as a story: what evidence it carries, then the GM's Believability roll. */
  static async #onPublish(event, target) {
    const postId = target.closest("[data-post]")?.dataset.post;
    const account = SocialOps.state.accounts[SocialOps.state.posts.find((p) => p.id === postId)?.account];
    const actor = account?.actor ? fromUuidSync(account.actor) : null;
    const got = await SocialApp.form(L("NEONHOME.Social.Publish.Title"),
      [{ name: "evidence", type: "select", label: L("NEONHOME.Social.Push.Evidence"), value: "0", hint: L("NEONHOME.Social.Publish.Hint"),
         options: [0, 1, 2].map((n) => ({ value: String(n), label: L(`NEONHOME.Social.Push.Evidence${n}`) })) }],
      { ok: L("NEONHOME.Social.Publish.Do"), icon: "fa-solid fa-newspaper" });
    if (!got) return null;
    return this.act(() => SocialOps.publish(actor, postId, { evidence: Number(got.evidence) || 0 }));
  }

  /** GM: rule how far a Patch goes, with no roll. */
  static async #onTraction(event, target) {
    const postId = target.closest("[data-post]")?.dataset.post;
    const got = await SocialApp.form(L("NEONHOME.Social.SetTraction"),
      [{ name: "tier", type: "select", label: L("NEONHOME.Social.Traction"), value: "viral",
         options: ["", ...TIERS].map((t) => ({ value: t, label: L(`NEONHOME.Social.Tier.${t || "sink"}`) })) }],
      { ok: L("NEONHOME.Social.SetTraction") });
    if (!got) return null;
    return this.act(() => SocialOps.setTraction(postId, got.tier));
  }

  static #onRemove(event, target) {
    const postId = target.closest("[data-post]")?.dataset.post;
    const replyId = target.closest("[data-reply]")?.dataset.reply ?? "";
    return this.act(() => SocialOps.remove(postId, replyId));
  }

  static #onModerate(event, target) {
    const postId = target.closest("[data-post]")?.dataset.post;
    return this.act(() => SocialOps.moderate(postId, target.dataset.how));
  }

  static #onProfile(event, target) {
    const id = target.closest("[data-account]")?.dataset.account ?? "";
    Object.assign(this.uiState, { view: "people", profile: id || null });
    this.render();
  }

  static #onFriend(event, target) {
    const id = target.closest("[data-account]")?.dataset.account;
    return this.act(() => SocialOps.friend(this.uiState.account, id));
  }

  static #onUnfriend(event, target) {
    const id = target.closest("[data-account]")?.dataset.account;
    return this.act(() => SocialOps.unfriend(this.uiState.account, id));
  }

  static async #onMessage(event, target) {
    const account = SocialOps.state.accounts[target.closest("[data-account]")?.dataset.account];
    const to = account?.actor ? fromUuidSync(account.actor) : null;
    if (!(await SocialMsg.compose(this.meActor, to))) ui.notifications.warn(L("NEONHOME.Social.Error.NoMessenger"));
  }

  static #onSubscribe(event, target) {
    const feedId = target.closest("[data-feed]")?.dataset.feed;
    return this.act(() => SocialOps.subscribe(this.meActor, feedId, { event }));
  }

  static #onUnsubscribe(event, target) {
    const feedId = target.closest("[data-feed]")?.dataset.feed;
    return this.act(() => SocialOps.unsubscribe(this.meActor, feedId));
  }

  static async #onFeedEdit(event, target) {
    const state = SocialOps.state;
    const feed = state.feeds[target.closest("[data-feed]")?.dataset.feed] ?? null;
    const wire = feed?.id === WIRE;
    const fields = [
      { name: "name", label: L("NEONHOME.Social.Feed.Name"), value: feed?.name ?? "" },
      { name: "blurb", type: "textarea", rows: 2, max: 240, label: L("NEONHOME.Social.Feed.Blurb"), value: feed?.blurb ?? "" },
      { name: "img", type: "image", label: L("NEONHOME.Social.Feed.Image"), value: feed?.img ?? "" }
    ];
    if (!wire) {
      fields.push(
        { name: "price", type: "number", label: L("NEONHOME.Social.Feed.PriceField"), value: feed?.price ?? SocialOps.rules.feedPrice },
        { name: "dv", type: "number", label: L("NEONHOME.Social.Feed.Dv"), value: feed?.dv ?? 0, hint: L("NEONHOME.Social.Feed.DvHint") }
      );
    }
    const data = await SocialApp.form(feed ? feed.name : L("NEONHOME.Social.Feed.New"), fields, { icon: "fa-solid fa-newspaper" });
    if (!data) return null;
    if (!data.name.trim()) return ui.notifications.warn(L("NEONHOME.Social.Error.NoName"));
    return this.act(() => SocialOps.saveFeed({ ...data, id: feed?.id }));
  }

  static async #onFeedDelete(event, target) {
    const feed = SocialOps.state.feeds[target.closest("[data-feed]")?.dataset.feed];
    if (!feed) return null;
    const ok = await Compat.DialogV2.confirm({
      window: { title: feed.name, icon: "fa-solid fa-trash" },
      content: `<p>${esc(L("NEONHOME.Social.Feed.DeleteAsk", { feed: feed.name }))}</p>`,
      classes: ["neon-home-dialog"],
      rejectClose: false
    });
    return ok ? this.act(() => SocialOps.deleteFeed(feed.id)) : null;
  }

  static #feedOptions() {
    return Object.values(SocialOps.state.feeds).map((f) => ({ value: f.id, label: f.name }));
  }

  static async #onNews(event, target) {
    const state = SocialOps.state;
    const draft = state.drafts.find((d) => d.id === target.closest("[data-draft]")?.dataset.draft) ?? null;
    const data = await SocialApp.form(L("NEONHOME.Social.Desk.Write"), [
      { name: "feed", type: "select", label: L("NEONHOME.Social.Desk.Feed"), value: draft?.feed ?? target.closest("[data-feed]")?.dataset.feed ?? WIRE, options: SocialApp.#feedOptions() },
      { name: "headline", label: L("NEONHOME.Social.Desk.Headline"), max: LIMITS.headline, value: draft?.headline ?? "" },
      { name: "text", type: "textarea", rows: 7, max: LIMITS.news, label: L("NEONHOME.Social.Desk.Body"), value: draft?.text ?? "" },
      { name: "byline", label: L("NEONHOME.Social.Desk.Byline"), value: draft?.byline ?? "" },
      { name: "image", type: "image", label: L("NEONHOME.Social.Desk.Image"), value: draft?.image ?? "" },
      { name: "breaking", type: "checkbox", label: L("NEONHOME.Social.Desk.Breaking") }
    ], { icon: "fa-solid fa-newspaper", ok: L("NEONHOME.Social.Desk.Publish"), width: 520 });
    if (!data) return null;
    return this.act(() => (draft ? SocialOps.draft(draft.id, "publish", data) : SocialOps.news(data)));
  }

  /** A quick story from a template: what happened, where, and who. */
  static async #onBreaking() {
    const kinds = ["riot", "raid", "blackout", "gangwar", "crash", "killing", "corp", "weather"];
    const factions = SocialOps.factions();
    const data = await SocialApp.form(L("NEONHOME.Social.Desk.Quick"), [
      { name: "kind", type: "select", label: L("NEONHOME.Social.Desk.What"), value: kinds[0], options: kinds.map((k) => ({ value: k, label: L(`NEONHOME.Social.Quick.${k}.Label`) })) },
      { name: "where", label: L("NEONHOME.Social.Desk.Where"), placeholder: L("NEONHOME.Social.News.City") },
      factions.length
        ? { name: "faction", type: "select", label: L("NEONHOME.Social.Desk.Who"), value: "", options: [{ value: "", label: "—" }, ...factions.map((f) => ({ value: f.name, label: f.name }))] }
        : { name: "faction", label: L("NEONHOME.Social.Desk.Who") },
      { name: "breaking", type: "checkbox", label: L("NEONHOME.Social.Desk.Breaking"), value: true }
    ], { icon: "fa-solid fa-tower-broadcast", ok: L("NEONHOME.Social.Desk.Publish") });
    if (!data) return null;
    const fill = { where: data.where.trim() || L("NEONHOME.Social.News.City"), who: data.faction.trim() || L("NEONHOME.Social.News.Someone") };
    return this.act(() => SocialOps.news({ feed: WIRE, headline: L(`NEONHOME.Social.Quick.${data.kind}.Headline`, fill), text: L(`NEONHOME.Social.Quick.${data.kind}.Text`, fill), breaking: data.breaking }));
  }

  static #onDraft(event, target) {
    const id = target.closest("[data-draft]")?.dataset.draft;
    return this.act(() => SocialOps.draft(id, target.dataset.how));
  }

  static #onTopicAdd() {
    const input = this.element.querySelector("[data-social-topic]");
    const name = input?.value?.trim();
    return name ? this.act(() => SocialOps.topic(name)) : null;
  }

  static #onTopicRemove(event, target) {
    return this.act(() => SocialOps.topic("", target.closest("[data-topic]")?.dataset.topic));
  }

  static #onRulesSave() {
    const form = this.element.querySelector("form[data-social-rules]");
    if (!form) return null;
    const data = foundry.utils.expandObject(new Compat.FormDataExtended(form).object);
    return this.act(async () => {
      await SocialOps.saveRules(data);
      ui.notifications.info(L("NEONHOME.Rules.Saved"));
    });
  }

  static #onRulesReset() {
    return this.act(() => SocialOps.saveRules(foundry.utils.deepClone(DEFAULT_RULES)));
  }
}
