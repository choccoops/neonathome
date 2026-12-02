import { MODULE_ID, NEON_HUB_ID } from "../constants.js";
import { CPR } from "../cpr.js";
import { Settings } from "../settings.js";
import { HomeStore } from "./store.js";
import { HomeOps, RuleBlock } from "./ops.js";
import { Downtime } from "./downtime.js";
import {
  LINKS, rigRange, deckBase, deckCapacity, layout, fits, slotKind, slotSize, quickhackOf, cybersuiteOf, QUICKHACK_BY_NAME, narrativeDv,
  DECKS, deckItem, quickhackItem
} from "../data/netrun.js";
import { countsAs } from "../data/util.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const esc = (s) => Handlebars.escapeExpression(String(s ?? ""));

/** Actor flag: the netrunner's rig ({ link }: how the active deck connects). */
export const RIG_FLAG = "rig";
/** Program flag: one of a Cybersuite's built-in quickhacks, kept in the deck it holds (no slot, can't be taken out). */
export const BUILT_IN_FLAG = "builtIn";
const isBuiltIn = (i) => !!i?.flags?.[MODULE_ID]?.[BUILT_IN_FLAG];
/** A Clinic job (swapping a Cybersuite's deck): an hour (Chapter 10). */
export const CLINIC_MINUTES = 60;

/** NET Actions a Turn by Interface rank (Chapter 10, Your Rig). */
export const netActions = (rank) => (rank >= 10 ? 5 : rank >= 7 ? 4 : rank >= 4 ? 3 : 2);

const named = (re) => (i) => re.test(i.name ?? "");
/** By what it counts as: an Arasaka Neural Bridge is an Ex-Disk (its second Hardware slot is Neon Hub's, on the deck). */
const countsAsNamed = (re) => (i) => re.test(countsAs(i));

/**
 * The netrunner's quickhack suite (Cyberpunk: The Unification Era, Chapter 10): the deck they run
 * (Cyberpunk RED's equipped cyberdeck), how it connects, and the Programs, quickhacks and Hardware
 * slotted in it, Program-only and Hardware-only slots kept apart as the 2070 decks have them.
 */
export const DeckOps = {
  /** Everything about a character's rig, for the tab and the checks. */
  rig(actor) {
    const items = [...(actor?.items ?? [])];
    const decks = items.filter((i) => i.type === "cyberdeck");
    const deck = decks.find((d) => d.system?.equipped === "equipped") ?? null;
    const installed = items.filter((i) => i.type === "cyberware" && i.system?.isInstalled);
    const suiteItem = installed.find((i) => cybersuiteOf(i, MODULE_ID));
    const cybersuite = suiteItem ? cybersuiteOf(suiteItem, MODULE_ID) : null;
    const armDeck = installed.some(named(/^cyberdeck \(arm\)/i));
    const can = { suite: !!cybersuite, hand: true, arm: armDeck };
    const stored = actor?.getFlag?.(MODULE_ID, RIG_FLAG)?.link;
    const link = LINKS.includes(stored) && can[stored] ? stored : cybersuite ? "suite" : armDeck ? "arm" : "hand";
    const extras = {
      exDisks: installed.filter(countsAsNamed(/^ex-disk/i)).length,
      armUpgrades: installed.filter(named(/integrated cyberdeck upgrade/i)).length,
      coatings: installed.filter(named(/integrated bodyweight/i)).length,
      suit: items.some((i) => i.system?.equipped === "equipped" && /bodyweight suit|netsuit/i.test(i.name ?? ""))
    };
    const list = deck ? (deck.system?.installedItems?.list ?? []).map((id) => actor.items.get(id)).filter(Boolean) : [];
    // a Cybersuite's built-in quickhacks sit in the deck as Programs of their own, but take no slot
    const slotted = list.filter((i) => slotKind(i) && !isBuiltIn(i)).map((i) => ({ id: i.id, kind: slotKind(i), size: slotSize(i), item: i }));
    const cap = deck ? deckCapacity(deckBase(deck, MODULE_ID), link, extras) : null;
    // Slots Neon Hub (1.36.0 and later) adds to the deck for chrome: a Memory Boost's holds a Booster, a Cogito Lattice's Hardware.
    // It adds them on top of `cap` and notes how many on the deck; `capAll` is what the deck really has.
    const added = deck ? Math.max(0, Number(deck.flags?.[NEON_HUB_ID]?.deckSlotsAdded) || 0) : 0;
    const boosters = Math.min(added, installed.filter(named(/^memory boost/i)).length);
    const chrome = { added, program: boosters, hardware: added - boosters };
    const capAll = cap ? { ...cap, program: cap.program + chrome.program, hardware: cap.hardware + chrome.hardware, total: cap.total + added } : null;
    const hw = slotted.filter((s) => s.kind === "hardware").map((s) => s.item.name);
    return {
      deck, decks, link, can, cybersuite, suiteItem: suiteItem ?? null, extras, cap, capAll, chrome, slotted,
      layout: capAll ? layout(capAll, slotted) : null,
      range: rigRange(link, { rangeUpgrade: hw.some((n) => /range upgrade/i.test(n)), sigboosters: hw.filter((n) => /sigbooster/i.test(n)).length }),
      // a Cybersuite's quickhacks are built in: no slots, can't be removed (only while it holds the deck)
      builtIn: link === "suite" && cybersuite ? cybersuite.builtIn.map((n) => QUICKHACK_BY_NAME.get(n.toLowerCase()) ?? { name: n }) : [],
      interface: CPR.roles(actor).netrunner ?? 0,
      hummingbird: /hummingbird/i.test(deck?.name ?? "")
    };
  },

  inCombat(actor) {
    const c = game.combat;
    return !!c?.started && !!c.combatants?.some?.((x) => x.actor === actor || x.actorId === actor.id);
  },

  /** Swapping a Program or Hardware in or out takes a minute, out of combat (the GM can anyway). */
  _swapping(actor) {
    if (!game.user.isGM && this.inCombat(actor)) throw new RuleBlock(L("NEONHOME.Deck.NotInCombat"));
  },

  /** A Clinic job (a Cybersuite's deck in or out): the GM, or the player spending an hour of downtime. */
  async _clinic(actor, label) {
    if (game.user.isGM) return null;
    if (!Downtime.isActive(actor)) throw new RuleBlock(L("NEONHOME.Deck.Clinic", { name: actor.name }));
    return Downtime.spend(actor, CLINIC_MINUTES, { label, data: { action: "clinic" } });
  },

  /**
   * Keep Cyberpunk RED's slot count on the deck in step with the rig (its install checks read it),
   * noting the deck's own split the first time so slots the link adds aren't counted as its own.
   */
  async syncSlots(actor, rig = this.rig(actor)) {
    const deck = rig.deck;
    if (!deck || !actor.isOwner) return;
    if (!deck.getFlag?.(MODULE_ID, "deck")?.slots) await deck.setFlag(MODULE_ID, "deck", { ...(deck.getFlag?.(MODULE_ID, "deck") ?? {}), slots: deckBase(deck, MODULE_ID) });
    const now = Number(deck.system?.installedItems?.slots) || 0;
    const want = Math.max(rig.capAll.total, rig.slotted.reduce((n, s) => n + s.size, 0));
    if (now !== want) await deck.update({ "system.installedItems.slots": want });
  },

  /**
   * Keep a Cybersuite working as the deck it is:
   *  - by the book a Cybersuite holds a deck bought separately; with the "suiteDeck" setting on
   *    (off by default), one installed on a character with no cyberdeck at all gets a basic one
   *    to hold, running;
   *  - its built-in quickhacks are real Programs in the deck it holds (no slot, can't be taken
   *    out), so the sheet and the Action HUD can run them; they go when the suite lets go of the deck.
   * Run by whoever owns the character, after their chrome or deck changes.
   * @returns {Promise<{ deck: boolean, added: string[], removed: string[] }|null>}
   */
  async syncSuite(actor) {
    if (!actor?.isOwner || !actor.items) return null;
    if (this._suiteBusy?.has(actor.id)) return null;
    (this._suiteBusy ??= new Set()).add(actor.id);
    const out = { deck: false, added: [], removed: [] };
    try {
      let rig = this.rig(actor);
      if (rig.cybersuite && !rig.decks.length && Settings.get("suiteDeck") === true) {
        const base = deckItem(DECKS.find((d) => /standard/i.test(d.name) && d.slots.either) ?? DECKS[0], MODULE_ID);
        const data = { ...base, name: L("NEONHOME.Deck.SuiteDeck", { suite: rig.cybersuite.name }), system: { ...base.system, equipped: "equipped", price: { market: 0 } }, flags: { [MODULE_ID]: { ...base.flags[MODULE_ID], suiteDeck: true } } };
        await actor.createEmbeddedDocuments("Item", [data]);
        out.deck = true;
        rig = this.rig(actor);
      }
      const want = rig.link === "suite" && rig.deck && rig.cybersuite ? rig.cybersuite.builtIn : [];
      const low = (s) => String(s ?? "").toLowerCase().trim();
      const inDeck = new Set(rig.deck?.system?.installedItems?.list ?? []);
      const have = [...actor.items].filter((i) => i.type === "program" && isBuiltIn(i));
      // gone with the suite, or left behind in another deck
      const stale = have.filter((i) => !want.some((n) => low(n) === low(i.name)) || !inDeck.has(i.id));
      if (stale.length) {
        for (const deck of rig.decks) {
          const inside = stale.filter((i) => (deck.system?.installedItems?.list ?? []).includes(i.id));
          if (inside.length) await CPR.uninstall(deck, inside);
        }
        await actor.deleteEmbeddedDocuments("Item", stale.map((i) => i.id));
        out.removed = stale.map((i) => i.name);
      }
      const kept = have.filter((i) => !stale.includes(i));
      const missing = want.filter((n) => !kept.some((i) => low(i.name) === low(n))).map((n) => QUICKHACK_BY_NAME.get(low(n))).filter(Boolean);
      if (missing.length) {
        const made = await actor.createEmbeddedDocuments("Item", missing.map((q) => {
          const d = quickhackItem(q, MODULE_ID);
          return { ...d, system: { ...d.system, size: 0, price: { market: 0 } }, flags: { [MODULE_ID]: { ...d.flags[MODULE_ID], [BUILT_IN_FLAG]: true } } };
        }));
        const items = (made ?? []).map((m) => actor.items.get(m.id ?? m._id)).filter(Boolean);
        if (items.length) await CPR.install(this.rig(actor).deck, items);
        out.added = missing.map((q) => q.name);
      }
      if (out.deck || out.added.length || out.removed.length) await this.syncSlots(actor);
    } finally {
      this._suiteBusy.delete(actor.id);
    }
    return out;
  },

  /** Run another deck (a Meat Action), or none. Out of a Cybersuite's deck is a Clinic job. */
  async setDeck(actor, deckId) {
    const rig = this.rig(actor);
    const next = deckId ? actor.items.get(deckId) : null;
    if (deckId && next?.type !== "cyberdeck") throw new RuleBlock(L("NEONHOME.Error.NotFound"));
    if (rig.deck?.id === next?.id) return;
    if (rig.link === "suite") await this._clinic(actor, L("NEONHOME.Deck.ClinicLabel", { deck: next?.name ?? rig.deck?.name ?? "" }));
    if (rig.deck) await CPR.setEquipped(actor, rig.deck, "carried");
    if (next) await CPR.setEquipped(actor, next, "equipped");
    await this.syncSlots(actor);
    await this.syncSuite(actor);
    await ChatMessage.create({
      content: HomeOps._card("fa-solid fa-microchip", L(`NEONHOME.Deck.Card.${next ? "deck" : "noDeck"}`, { name: esc(actor.name), deck: esc(next?.name ?? "") })),
      speaker: ChatMessage.getSpeaker({ actor })
    });
  },

  /** How the deck connects. Into or out of a Cybersuite is a Clinic job. */
  async setLink(actor, link) {
    const rig = this.rig(actor);
    if (!LINKS.includes(link) || !rig.can[link]) throw new RuleBlock(L(`NEONHOME.Deck.Cant.${link}`, { name: actor.name }));
    if (rig.link === link) return;
    if (rig.deck && (link === "suite" || rig.link === "suite")) await this._clinic(actor, L("NEONHOME.Deck.ClinicLabel", { deck: rig.deck.name }));
    await actor.setFlag(MODULE_ID, RIG_FLAG, { ...(actor.getFlag(MODULE_ID, RIG_FLAG) ?? {}), link });
    await this.syncSlots(actor);
    await this.syncSuite(actor);
  },

  /**
   * Slot a Program, quickhack or Hardware into the running deck: it has to fit the slots of its
   * kind. From the home stash, it comes over first (the stash is reached in downtime).
   */
  async slot(actor, itemId, { fromUuid = null } = {}) {
    this._swapping(actor);
    let rig = this.rig(actor);
    if (!rig.deck) throw new RuleBlock(L("NEONHOME.Deck.NoDeck", { name: actor.name }));
    const from = fromUuid && fromUuid !== actor.uuid ? HomeStore.stash(actor) : null;
    let item = from ? from.items.get(itemId) : actor.items.get(itemId);
    if (!item) throw new RuleBlock(L("NEONHOME.Error.NotFound"));
    const kind = slotKind(item);
    if (!kind) throw new RuleBlock(L("NEONHOME.Deck.NotDeckGear", { item: item.name }));
    if (CPR.isInstalled(item) && item.parent === actor) throw new RuleBlock(L("NEONHOME.Deck.Already", { item: item.name }));
    if (!fits(rig.capAll, rig.slotted, { id: item.id, kind, size: slotSize(item) })) {
      throw new RuleBlock(L("NEONHOME.Deck.NoRoom", { item: item.name, kind: L(`NEONHOME.Deck.Kind.${kind}`) }));
    }
    if (from) {
      const newId = await HomeOps.transfer(actor, from.uuid, itemId, actor.uuid, { amount: 1, equipped: "owned" });
      item = actor.items.get(newId);
      if (!item) throw new RuleBlock(L("NEONHOME.Error.NotFound"));
      rig = this.rig(actor);
    }
    await this.syncSlots(actor, rig);
    const ok = await CPR.install(rig.deck, [item]);
    if (ok === false) throw new RuleBlock(L("NEONHOME.Deck.NoRoom", { item: item.name, kind: L(`NEONHOME.Deck.Kind.${kind}`) }));
    return item;
  },

  /** Take something out of the deck (and to the home stash, if asked). */
  async unslot(actor, itemId, { stow = false } = {}) {
    this._swapping(actor);
    const rig = this.rig(actor);
    const item = actor.items.get(itemId);
    if (!rig.deck || !item) return;
    if (isBuiltIn(item)) throw new RuleBlock(L("NEONHOME.Deck.BuiltInStays", { item: item.name }));
    await CPR.uninstall(rig.deck, [item]);
    if (stow) await HomeOps.stow(actor, itemId);
  },

  /** For display: what an item is, as a quickhack (or null). */
  quickhack(item) {
    return quickhackOf(item, MODULE_ID);
  },

  /**
   * A Narrative Quickhack (Chapter 10): one Interface Check against the job's DV, with the area's
   * Security or Utility Code and a watching Netrunner or Demon. No quickhack slotted needed.
   * @param {object} p - { job: simple|brief|big|lasting, code, by: security|utility, watched, what }
   */
  async narrative(actor, { job = "simple", code = null, by = "security", watched = false, what = "" } = {}) {
    const dv = narrativeDv(job, { code, by, watched });
    // a plain Interface Check: Interface + 1d10
    const roll = await new Roll(`1d10 + ${CPR.netrunning(actor).rank}`).evaluate();
    const total = Number(roll.total) || 0;
    const ok = total >= dv;
    await ChatMessage.create({
      content: HomeOps._card("fa-solid fa-wand-magic-sparkles", L(`NEONHOME.Deck.Narrative.${ok ? "ok" : "fail"}`, { name: esc(actor.name), what: esc(what || L(`NEONHOME.Deck.Narrative.Job.${job}`)), total, dv })),
      speaker: ChatMessage.getSpeaker({ actor }),
      rolls: [roll]
    });
    return { ok, total, dv };
  }
};
