import { MODULE_ID, ITEM_PILES_ID, NEON_HUB_ID, FULL_BORG_ID, MARKET_ID, CHECKED } from "../constants.js";
import { Compat } from "../compat.js";
import { HomeSocket } from "../socket.js";
import { CPR } from "../cpr.js";
import { emptyInstalled } from "../data/install-tree.js";
import { BUILT_IN_FLAG } from "./deck-ops.js";
import { HomeOps, RuleBlock } from "./ops.js";
import { PatientOps } from "./patient-ops.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const esc = (s) => Handlebars.escapeExpression(String(s ?? ""));
const { getProperty, setProperty } = foundry.utils;

const WEALTH = "system.wealth.value";
const LEDGER = "system.wealth.transactions";
/** The user query the GM's client asks a receiving character's player with. */
export const GIVE_QUERY = `${MODULE_ID}.give`;
const ASK_MS = 90_000;
/** A trade's changes can still be on their way after Item Piles says it's complete, or has closed its window. */
const AFTER_COMPLETE_MS = 15_000;
const AFTER_CLOSE_MS = 3_000;
/** How soon after a magazine is emptied its ammo is deleted, when Cyberpunk RED does both in one go. */
const UNLOAD_MS = 5_000;
const GROWN_MS = 60_000;

/** Hub lifestyle entries that are the character's own arrangement, not a thing to hand over. */
const PERSONAL = ["housing", "lifestyle", "membership", "health", "subscription", "loan"];

/** Why an item can't be given away (a NEONHOME.Piles.Refuse key), or "". */
export function giveRefusal(item) {
  const hub = item.flags?.[NEON_HUB_ID] ?? {};
  const ours = item.flags?.[MODULE_ID] ?? {};
  const borg = item.flags?.[FULL_BORG_ID] ?? {};
  if (["role", "skill", "criticalInjury"].includes(item.type)) return "Kind";
  if (item.system?.core) return "Core";
  if (borg.fbcPackage || borg.body) return "Borg";
  if (hub.corpPerk || hub.lifestyle?.perk) return "Perk";
  if (PERSONAL.includes(hub.lifestyle?.category)) return "Home";
  if (ours[BUILT_IN_FLAG] || ours.suiteDeck || hub.builtInOf) return "BuiltIn";
  if (item.type !== "ammo" && CPR.isInstalled(item)) return "Installed";
  const inner = item.system?.installedItems?.list?.length ? item.recursiveGetAllInstalledItems?.() ?? [] : [];
  if (inner.some((i) => i && (i.flags?.[MODULE_ID]?.[BUILT_IN_FLAG] || i.flags?.[NEON_HUB_ID]?.builtInOf || i.flags?.[FULL_BORG_ID]?.body))) return "HoldsBuiltIn";
  return "";
}

/**
 * What to do with an item being given: { act: "refuse", why }, "pass" (Item Piles moves a plain stack
 * well enough), or "move" (by this module), with empty: true for ammo that leaves its stack behind at
 * 0 for the weapon it's loaded in.
 */
export function givePlan(item, quantity = 1) {
  const why = giveRefusal(item);
  if (why) return { act: "refuse", why };
  if (!CPR.isStackable(item)) return { act: "move", amount: null, empty: false };
  const total = Number(item.system?.amount ?? 1) || 0;
  const amount = Math.max(1, Math.min(total, Math.floor(Number(quantity) || 1)));
  if (item.type === "ammo" && amount >= total && CPR.isInstalled(item)) return { act: "move", amount, empty: true };
  return { act: item.system?.installedItems?.list?.length ? "move" : "pass", amount, empty: false };
}

/** A prepared change of eurobucks gets its line in the ledger, in the same update. False when there's none to add. */
export function noteWealth(actor, changes, reason) {
  if (!changes || !actor) return false;
  const flat = Object.hasOwn(changes, WEALTH);
  const next = flat ? changes[WEALTH] : getProperty(changes, WEALTH);
  if (next === undefined || next === null || Object.hasOwn(changes, LEDGER) || getProperty(changes, LEDGER) !== undefined) return false;
  const total = Number(next);
  const delta = Math.round((total - CPR.wealth(actor)) * 100) / 100;
  if (!delta) return false;
  const ledger = CPR.wealthLedger(actor, delta, total, reason);
  if (!ledger) return false;
  if (flat) changes[LEDGER] = ledger;
  else setProperty(changes, LEDGER, ledger);
  return true;
}

/**
 * What Neon At Home adds to Item Piles, through its hooks: eurobucks in the ledger, items given whole,
 * and no dead slots or lost rounds after a trade. Item Piles itself isn't changed.
 */
export const PilesOps = {
  /** The Item Piles trades this user is in, by public id. */
  trades: new Map(),
  /** Stacks about to take in more: item uuid -> { before, at }. */
  _grown: new Map(),

  init() {
    HomeSocket.register("pilesGive", (payload, user) => this._gmGive(payload, user), { queued: false });
    HomeSocket.on("pilesGiven", (payload, sender) => sender?.isGM && this._given(payload));
    CONFIG.queries[GIVE_QUERY] = (data) => this._dialog(data);
    if (game.modules.get(ITEM_PILES_ID)?.active) globalThis.document?.addEventListener?.("drop", (event) => this.onDrop(event), true);
  },

  /** @param {object} on - grew(actor, item, before): check the carry slots; a stack that took in more had before, a new item null */
  hooks({ grew }) {
    this._grew = grew;
    const on = (name, fn) => Hooks.on(`${ITEM_PILES_ID}-${name}`, (...args) => {
      // (never stops what Item Piles does)
      try {
        fn(...args);
      } catch (err) {
        console.warn(`${MODULE_ID} | ${ITEM_PILES_ID}-${name} failed`, err);
      }
    });
    const named = (key, name) => L(`NEONHOME.Piles.Ledger.${key}`, { name });
    const names = (actors) => [actors].flat().map((a) => a?.name).filter(Boolean).join(", ");
    const moved = (sources, sourceChanges, target, targetChanges) => {
      const changes = [sourceChanges].flat();
      [sources].flat().forEach((source, i) => noteWealth(source, changes[i], named("To", target?.name)));
      noteWealth(target, targetChanges, named("From", names(sources)));
    };
    const documents = (updates) => (Array.isArray(updates) ? updates.map((u) => u?.documentChanges) : updates?.documentChanges);

    for (const name of ["preTransferCurrencies", "preTransferAllCurrencies", "preTransferEverything"]) {
      on(name, (source, sourceUpdates, target, targetUpdates) => {
        moved(source, documents(sourceUpdates), target, documents(targetUpdates));
      });
    }
    for (const name of ["preTransferAttributes", "preTransferAllAttributes"]) {
      on(name, (source, sourceChanges, target, targetChanges) => {
        moved(source, sourceChanges, target, targetChanges);
      });
    }
    for (const name of ["preAddCurrencies", "preRemoveCurrencies", "preUpdateCurrencies", "preAddAttributes", "preRemoveAttributes", "preSetAttributes"]) {
      on(name, (actor, changes) => {
        noteWealth(actor, changes, L("NEONHOME.Piles.Ledger.Alone"));
      });
    }
    on("preTradeItems", (seller, sellerUpdates, buyer, buyerUpdates, userId) => {
      const who = game.users.get(userId)?.name;
      const line = (key, actor) => named(key, actor?.name) + (who ? ` - ${who}` : "");
      noteWealth(seller, sellerUpdates?.documentChanges, line("Sold", buyer));
      noteWealth(buyer, buyerUpdates?.documentChanges, line("Bought", seller));
      this._growing(buyer, buyerUpdates?.itemsToUpdate);
    });
    on("preSplitItemPileContent", (pile, pileUpdates, shares) => {
      const actors = Object.keys(shares ?? {}).map((uuid) => [fromUuidSync(uuid), shares[uuid]]);
      noteWealth(pile, pileUpdates?.documentChanges, named("To", names(actors.map(([a]) => a))));
      for (const [actor, updates] of actors) noteWealth(actor, updates?.documentChanges, named("From", pile?.name));
    });

    on("preAddItems", (target, creates, updates) => {
      this._growing(target, updates);
    });
    for (const name of ["preTransferItems", "preTransferAllItems", "preTransferEverything"]) {
      on(name, (source, sourceUpdates, target, targetUpdates) => {
        this._growing(target, targetUpdates?.itemsToUpdate);
      });
    }

    Hooks.on("item-piles-preGiveItem", (source, target, itemData) => {
      return this.onGive(source, target, itemData);
    }); // stoppable-ok: it stops Item Piles' move when this module makes its own, or refuses

    on("tradeStarted", (a, b, id) => this._started(a, b, id));
    on("tradeComplete", (instigator, left, right, id) => this._complete(id));
    Hooks.on("closeTradingApp", (app) => {
      const trade = this.trades.get(app?.publicTradeId);
      if (trade) trade.closedAt = Date.now();
    });

    // Each trader's own client writes its own character's side of a trade.
    Hooks.on("preUpdateActor", (actor, changes, options, userId) => {
      const trade = userId === game.user.id ? this.tradeOf(actor) : null;
      if (trade) noteWealth(actor, changes, `${L("NEONHOME.Piles.Ledger.Trade", { name: trade.other })} - ${game.user.name}`);
    });
    Hooks.on("preUpdateItem", (item, changes, options, userId) => {
      if (userId === game.user.id) this._amountChanging(item, changes, options);
    });
    Hooks.on("updateItem", (item, changes, options, userId) => {
      const grown = userId === game.user.id ? this._grown.get(item.uuid) : null;
      if (!grown) return;
      this._grown.delete(item.uuid);
      if (Date.now() - grown.at > GROWN_MS || !(Number(item.system?.amount) > grown.before)) return;
      if (item.parent?.type === "character" && game.settings.get(MODULE_ID, "enforceCarry") !== "off") this._grew(item.parent, item, grown.before);
    });
    Hooks.on("createItem", (item, options, userId) => {
      const trade = userId === game.user.id ? this.tradeOf(item.parent) : null;
      if (!trade) return;
      trade.made.add(item.id);
      if (trade.completedAt) this._tidySoon(trade);
    });
    Hooks.on("preDeleteItem", (item, options, userId) => {
      if (userId === game.user.id && this._keepRounds(item)) return false;
    }); // stoppable-ok: only for a traded stack whose gun was just unloaded onto it
  },

  /* ---------------------------------------- */
  /*  Trades                                  */
  /* ---------------------------------------- */

  _started(a, b, id) {
    const sides = [a, b];
    const mine = sides.find((s) => s?.user === game.user.id);
    if (!mine || !id) return;
    const other = sides.find((s) => s !== mine);
    for (const [key, trade] of this.trades) if (!this._live(trade)) this.trades.delete(key);
    this.trades.set(id, {
      id,
      actor: mine.actor,
      other: fromUuidSync(other?.actor)?.name ?? game.users.get(other?.user)?.name ?? "?",
      startedAt: Date.now(),
      completedAt: 0,
      closedAt: 0,
      made: new Set(),
      returned: new Map()
    });
  },

  _complete(id) {
    const trade = this.trades.get(id);
    if (!trade) return;
    trade.completedAt = Date.now();
    this._tidySoon(trade);
  },

  /** Open, or done moments ago. A trade called off closes its window and is over. */
  _live(trade) {
    const now = Date.now();
    if (trade.completedAt) return now - trade.completedAt < AFTER_COMPLETE_MS;
    if (trade.closedAt) return now - trade.closedAt < AFTER_CLOSE_MS;
    return Object.values(ui.windows ?? {}).some((app) => app?.publicTradeId === trade.id) || now - trade.startedAt < AFTER_CLOSE_MS;
  },

  /** The live trade this user is making with this character, or null. */
  tradeOf(actor) {
    if (!actor?.uuid) return null;
    return [...this.trades.values()].reverse().find((t) => t.actor === actor.uuid && this._live(t)) ?? null;
  },

  _tidySoon(trade) {
    clearTimeout(trade.timer);
    trade.timer = setTimeout(() => this.tidy(trade).catch((err) => console.warn(`${MODULE_ID} | tidying after a trade failed`, err)), 1500);
  },

  /** What a trade brought never points at things that stayed behind: slots holding an id that isn't here are emptied. */
  async tidy(trade) {
    const actor = fromUuidSync(trade.actor);
    const updates = [];
    for (const id of trade.made) {
      const item = actor?.items.get(id);
      const list = Array.from(item?.system?.installedItems?.list ?? []);
      const here = list.filter((i) => actor.items.get(i));
      if (here.length === list.length) continue;
      const update = { _id: id, "system.installedItems.list": here, "system.installedItems.usedSlots": here.reduce((n, i) => n + (Number(actor.items.get(i).system?.size) || 0), 0) };
      if (Number(item.system.magazine?.value) > 0 && !here.some((i) => actor.items.get(i).type === "ammo")) update["system.magazine.value"] = 0;
      updates.push(update);
    }
    trade.made.clear();
    if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
    return updates.length;
  },

  _amountChanging(item, changes, options) {
    const next = getProperty(changes, "system.amount");
    const before = Number(item.system?.amount) || 0;
    if (next === undefined || !(Number(next) > before) || options?.[MODULE_ID]?.[CHECKED]) return;
    const trade = this.tradeOf(item.parent);
    if (!trade) return;
    this._grown.set(item.uuid, { before, at: Date.now() });
    const last = trade.returned.get(item.id);
    if (item.type === "ammo" && !(last && Date.now() - last.at < UNLOAD_MS)) trade.returned.set(item.id, { before, at: Date.now() });
  },

  /**
   * A whole stack of ammo traded away while loaded: Cyberpunk RED empties the magazine onto the stack
   * and then deletes it, rounds and all. The stack stays, with the rounds from the magazine. (The gun is
   * unloaded by then.)
   */
  _keepRounds(item) {
    if (item.type !== "ammo") return false;
    const trade = this.tradeOf(item.parent);
    const back = trade?.returned.get(item.id);
    if (!back || Date.now() - back.at > UNLOAD_MS) return false;
    trade.returned.delete(item.id);
    const rounds = (Number(item.system?.amount) || 0) - back.before;
    if (!(rounds > 0)) return false;
    this._grown.delete(item.uuid);
    item.update({ "system.amount": rounds }, { [MODULE_ID]: { [CHECKED]: true } })
      .then(() => ui.notifications.info(L("NEONHOME.Piles.Unloaded", { item: item.name, n: rounds })))
      .catch((err) => console.warn(`${MODULE_ID} | the rounds left of ${item.name} weren't kept`, err));
    return true;
  },

  /** Stacks Item Piles is about to add to, so the carry-slot check can tell what they had. */
  _growing(actor, updates) {
    for (const u of updates ?? []) {
      const item = actor?.items?.get?.(u?._id);
      const before = Number(item?.system?.amount) || 0;
      if (item && Number(getProperty(u, "system.amount") ?? u["system.amount"]) > before) this._grown.set(item.uuid, { before, at: Date.now() });
    }
  },

  /**
   * Something dropped in the trade window (Item Piles has no hook for it). A player's item with no
   * amount is ignored there without a word, and what's installed in a stackable one stays behind.
   */
  onDrop(event) {
    if (game.user.isGM || !event?.target?.closest?.(".item-piles-trading-sheet")) return;
    let data = null;
    try {
      data = Compat.getDragEventData(event);
    } catch {
      return;
    }
    const item = data?.type === "Item" && data.uuid ? fromUuidSync(data.uuid) : null;
    // (Item Piles says so itself for the types it filters, and for someone else's item)
    if (!item?.parent || !this.tradeOf(item.parent) || item.system?.core || ["role", "skill", "criticalInjury"].includes(item.type)) return;
    if (!CPR.isStackable(item)) {
      const market = game.modules.get(MARKET_ID)?.active;
      ui.notifications.warn(L(market ? "NEONHOME.Piles.NotHereMarket" : "NEONHOME.Piles.NotHere", { item: item.name }));
    } else if (item.system?.installedItems?.list?.length) {
      ui.notifications.info(L("NEONHOME.Piles.GoesWithout", { item: item.name }));
    }
  },

  /* ---------------------------------------- */
  /*  Giving an item                          */
  /* ---------------------------------------- */

  /** On the giver's client: false stops Item Piles' own move. */
  onGive(source, target, itemData) {
    const id = itemData?.item?._id;
    const item = source?.items?.get?.(id) ?? (itemData?.uuid ? fromUuidSync(itemData.uuid) : null);
    if (!item?.parent || !target) return true;
    const plan = givePlan(item, itemData.quantity);
    if (plan.act === "pass") return true;
    if (plan.act === "refuse") ui.notifications.warn(L(`NEONHOME.Piles.Refuse.${plan.why}`, { item: item.name }));
    else this.give(item, target, plan.amount);
    return false;
  },

  /** Ask the GM's client to move it. */
  give(item, target, amount = null) {
    return HomeOps.run(async () => {
      HomeSocket.requireGM();
      if (!target.isOwner) ui.notifications.info(L("NEONHOME.Patient.Asking", { patient: target.name }));
      const { name } = item;
      await HomeSocket.request("pilesGive", { item: item.uuid, target: target.uuid, amount });
      ui.notifications.info(L("NEONHOME.Piles.Given", { item: name, target: target.name }));
      return true;
    });
  },

  async _gmGive({ item: itemUuid, target: targetUuid, amount = null }, user) {
    const read = async () => {
      const item = await fromUuid(itemUuid);
      const target = await fromUuid(targetUuid);
      if (item?.documentName !== "Item" || !item.parent?.items || target?.documentName !== "Actor" || item.parent === target) throw new RuleBlock(L("NEONHOME.Error.NotFound"));
      if (!item.parent.testUserPermission(user, "OWNER")) throw new RuleBlock(L("NEONHOME.Error.NoPermission"));
      const plan = givePlan(item, amount ?? 1);
      if (plan.act === "refuse") throw new RuleBlock(L(`NEONHOME.Piles.Refuse.${plan.why}`, { item: item.name }));
      return { item, target, plan };
    };
    const { item, target, plan } = await read();
    const asked = !target.testUserPermission(user, "OWNER");
    if (asked) {
      const answer = await this._ask({ source: item.parent.name, target: target.name, item: item.name, amount: plan.amount ?? 1 }, target);
      if (answer !== "yes") throw new RuleBlock(L(answer === "no" ? "NEONHOME.Piles.Refused" : "NEONHOME.Piles.NoAnswer", { target: target.name, item: item.name }));
    }
    return HomeSocket.serial(async () => {
      // (anything can have happened to it while they thought about it)
      const now = await read();
      if (now.plan.amount !== null && (Number(now.item.system?.amount ?? 1) || 0) < Math.max(now.plan.amount, Number(amount) || 0)) throw new RuleBlock(L("NEONHOME.Error.NotFound"));
      const { name } = now.item;
      const source = now.item.parent.name;
      const had = new Map(now.target.items.map((i) => [i.id, Number(i.system?.amount) || 0]));
      const made = await this._move(now.item, now.target, now.plan);
      const receiver = PatientOps.decider(target)?.id ?? game.user.id;
      HomeSocket.emit("pilesGiven", { actor: now.target.uuid, item: made?.id ?? null, before: had.get(made?.id) ?? null, name, source }, [receiver]);
      return made?.id ?? true;
    });
  },

  async _move(item, target, plan) {
    if (!plan.empty) return CPR.transfer(item, target, { amount: plan.amount, equipped: "carried" });
    // Ammo that's loaded: the stack stays at 0, and the weapon keeps its rounds and its link to it.
    const data = item.toObject();
    delete data._id;
    data.system.amount = plan.amount;
    const made = await CPR.give(target, emptyInstalled(data), { [MODULE_ID]: { [CHECKED]: true } });
    await item.update({ "system.amount": Math.max(0, (Number(item.system.amount) || 0) - plan.amount) });
    return made;
  },

  /** @returns {Promise<"yes"|"no"|"late">} */
  async _ask(data, target) {
    const player = PatientOps.decider(target);
    if (!player) return this._dialog(data);
    try {
      return await player.query(GIVE_QUERY, data, { timeout: ASK_MS + 5000 });
    } catch (err) {
      console.warn(`${MODULE_ID} | ${player.name} couldn't be asked about ${target.name}`, err);
      return "late";
    }
  },

  async _dialog({ source, target, item, amount }) {
    let late = false;
    let timer = null;
    const answer = await Compat.DialogV2.wait({
      window: { title: L("NEONHOME.Piles.Ask.Title", { target: String(target ?? "") }), icon: "fa-solid fa-hand-holding" },
      content: `<p>${L("NEONHOME.Piles.Ask.Body", { source: esc(source), target: esc(target), item: esc(item), n: Number(amount) || 1 })}</p><p class="hint">${L("NEONHOME.Patient.Hint", { n: ASK_MS / 1000 })}</p>`,
      buttons: [
        { action: "yes", label: L("NEONHOME.Piles.Ask.Yes"), icon: "fa-solid fa-check" },
        { action: "no", label: L("NEONHOME.Patient.No"), icon: "fa-solid fa-xmark", default: true }
      ],
      classes: ["neon-home-dialog"],
      rejectClose: false,
      render: (event, dialog) => {
        timer ??= setTimeout(() => {
          late = true;
          dialog.close();
        }, ASK_MS);
      }
    });
    clearTimeout(timer);
    return answer === "yes" ? "yes" : late ? "late" : "no";
  },

  /** On the receiver's client: say so, and warn when it doesn't fit. */
  _given({ actor: uuid, item: id, before = null, name, source }) {
    const actor = fromUuidSync(uuid);
    if (!actor?.isOwner) return;
    ui.notifications.info(L("NEONHOME.Piles.Received", { actor: actor.name, item: String(name ?? ""), source: String(source ?? "") }));
    const item = actor.items.get(id);
    if (item && actor.type === "character" && game.settings.get(MODULE_ID, "enforceCarry") !== "off") this._grew?.(actor, item, before);
  }
};
