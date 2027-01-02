import { MODULE_ID, CHECKED, SYSTEM_ID } from "./constants.js";
import { Compat } from "./compat.js";
import { roleKey } from "./data/ip.js";
import { getInstallTree, setInstallTree, emptyInstalled } from "./data/install-tree.js";
import { normalizeItemFlag } from "./data/item-flag.js";

/** Operation options for writes Neon At Home has already checked against the carry rules. */
const checked = (extra = {}) => ({ ...extra, [MODULE_ID]: { [CHECKED]: true } });

const { getProperty, hasProperty, deepClone } = foundry.utils;

const EQUIPPABLE = ["armor", "clothing", "cyberdeck", "drug", "gear", "weapon"];
const STACKABLE = ["ammo", "clothing", "drug", "gear"];

/** Neon At Home's flags that make a piece of gear itself, not one more of its name. */
const OWN_FLAGS = ["datashard", "shardProgram", "blueprint", "art", "iconic", "makerUpgrade", "rebuildTier"];

/** What tells one piece of gear from another of the same name: what's written on it, and its condition. */
function marks(data) {
  const ours = data.flags?.[MODULE_ID] ?? {};
  const { condition, hidden, emp, malfunction } = normalizeItemFlag(ours.item);
  return JSON.stringify([condition, hidden, emp, malfunction, ...OWN_FLAGS.map((k) => ours[k] ?? null), data.flags?.["night-city-messenger"] ?? null]);
}

/**
 * The Cyberpunk RED - CORE behaviour Neon At Home relies on, verified against the v0.93.2 source and 0.93.3 as installed:
 * equip states, armor tracking, installing upgrades, moving items between actors with their
 * installed items, and the Humanity ledger. Each checks before use so a system update that renames
 * something degrades instead of throwing.
 */
/** Role keys that are earned through Standing, not bought (a Ganger was the Lawman). */
const EARNED_KEYS = ["exec", "lawman", "ganger"];

export const CPR = {
  EQUIPPABLE,

  isEquippable(item) {
    return EQUIPPABLE.includes(item?.type);
  },

  isStackable(item) {
    return STACKABLE.includes(item?.type) || item?.type === "ammo";
  },

  /** Is the item installed in another item or in the actor (cyberware, attachments, loaded ammo)? */
  isInstalled(item) {
    try {
      return !!item?.system?.isInstalled;
    } catch {
      return false;
    }
  },

  /** Armor's tracking slot: "body", "head" or "shield". */
  armorLocation(item) {
    const s = item.system ?? {};
    if (s.isShield) return "shield";
    if (s.isHeadLocation && !s.isBodyLocation) return "head";
    return "body";
  },

  /**
   * Change an item's equip state the way the CPR character sheet does: auto-track armor when it's
   * equipped, untrack it when it comes off, and carry installed items along.
   */
  async setEquipped(actor, item, state) {
    if (!this.isEquippable(item) || item.system.equipped === state) return;
    if (item.type === "armor" && typeof actor.updateTrackedArmor === "function") {
      const loc = this.armorLocation(item);
      if (state === "equipped") await actor.updateTrackedArmor(loc, item.id);
      else if (item.system.equipped === "equipped" && getProperty(actor, `system.externalData.currentArmor${loc[0].toUpperCase()}${loc.slice(1)}.id`) === item.id) {
        await actor.updateTrackedArmor(loc);
      }
    }
    const updates = [{ _id: item.id, "system.equipped": state }];
    if (typeof item.recursiveGetAllInstalledItems === "function" && item.system.installedItems?.list?.length) {
      for (const inner of item.recursiveGetAllInstalledItems()) {
        if (this.isEquippable(inner)) updates.push({ _id: inner.id, "system.equipped": state });
      }
    }
    await actor.updateEmbeddedDocuments("Item", updates, checked());
  },

  /** Hands an actor has free (CPR counts equipped weapons' hands against 2 + bonuses). */
  canHold(actor, weapon) {
    if (typeof actor.canHoldWeapon !== "function") return true;
    try {
      return actor.canHoldWeapon(weapon);
    } catch {
      return true;
    }
  },

  /** Install items into a container item through CPR (it checks types and slots). */
  async install(container, items) {
    if (typeof container.installItems !== "function") throw new Error("This item can't take upgrades.");
    return container.installItems(items);
  },

  async uninstall(container, items) {
    if (typeof container.uninstallItems !== "function") throw new Error("This item can't take upgrades.");
    return container.uninstallItems(items, { recursive: false, unloadAmmo: true });
  },

  /**
   * Move an item (and everything installed in it) from one actor to another, as CPR does when an
   * item is dragged between sheets. Stacks can be split by amount.
   * @returns {Promise<Item|null>} the created item
   */
  async transfer(item, target, { amount = null, equipped = null } = {}) {
    const source = item.parent;
    if (!source || source === target) return null;
    if (this.isInstalled(item)) throw new Error(game.i18n.format("NEONHOME.Error.Installed", { name: item.name }));
    if (item.system?.core) throw new Error(game.i18n.format("NEONHOME.Error.Core", { name: item.name }));

    const data = item.toObject();
    delete data._id;
    const total = Number(item.system.amount ?? 1);
    const qty = amount === null ? total : Math.max(1, Math.min(total, Math.floor(amount)));
    const split = this.isStackable(item) && hasProperty(data, "system.amount") && qty < total;
    if (hasProperty(data, "system.amount")) data.system.amount = qty;
    if (this.isEquippable(item) && equipped) data.system.equipped = equipped;
    const tree = item.system.installedItems?.list?.length && typeof item.createInstalledObjectData === "function";
    if (tree && !split) {
      setInstallTree(data, item.createInstalledObjectData());
    } else {
      emptyInstalled(data);
    }
    // Untrack worn armor before it leaves.
    if (item.type === "armor" && item.system.equipped === "equipped") await this.setEquipped(source, item, "owned");

    // createInstalled: CPR's own default, which passing options would otherwise drop.
    const created = await this.give(target, data, checked());
    if (split) {
      await item.update({ "system.amount": total - qty });
      return created;
    }
    await this.removeWithInstalled(item);
    return created;
  },

  /**
   * Put an item on an actor, as CPR does. CPR adds gear to a stack with the same type and name (in a
   * container always, on a character while their sheet is open) whatever else is different about it: a
   * damaged piece, a blueprint or a datashard is kept apart here.
   * @returns {Promise<Item|null>} the item, or the stack it went onto
   */
  async give(target, data, context = {}) {
    const stack = this.isStackable(data) ? target.items.find((i) => i.type === data.type && i.name === data.name) : null;
    const apart = stack && marks(stack) !== marks(data);
    // createInstalled: CPR's own default, which passing options would otherwise drop.
    const [made] = (await target.createEmbeddedDocuments("Item", [data], { createInstalled: true, ...context, ...(apart ? { CPRsplitStack: true } : {}) })) ?? [];
    // (for a stack CPR gives back its id, not the item)
    return target.items.get(made?.id) ?? made ?? null;
  },

  /**
   * A copy of an item (from the sidebar, a compendium or a sheet) to give a character, with what's
   * installed in it: RED makes those from the install tree, and stops with an error on an id it
   * can't find, so contents that can't be found are left out.
   */
  copyData(item) {
    const data = item.toObject();
    const list = data.system?.installedItems?.list ?? [];
    if (!list.length) return data;
    const tree = getInstallTree(data);
    if (tree?.length) return setInstallTree(data, tree);
    const from = item.parent?.items ?? game.items;
    if (typeof item.createInstalledObjectData === "function" && list.every((id) => from?.get?.(id))) return setInstallTree(data, item.createInstalledObjectData());
    return emptyInstalled(data);
  },

  /**
   * Delete an item from its actor with what's installed in it, as CPR does when an item leaves for
   * another actor: loaded ammo stacks stay (their rounds went with the weapon's magazine count).
   */
  async removeWithInstalled(item) {
    const source = item.parent;
    if (!source) return;
    const deleteIds = [item.id];
    if (item.system?.installedItems?.list?.length && typeof item.recursiveGetAllInstalledItems === "function") {
      for (const inner of item.recursiveGetAllInstalledItems()) {
        if (inner.type !== "ammo" || Number(inner.system.amount) === 0) deleteIds.push(inner.id);
      }
    }
    await source.deleteEmbeddedDocuments("Item", deleteIds, { unloadAmmo: false, deleteInstalled: true });
  },

  /* ---------------------------------------- */
  /*  Roles and wealth                        */
  /* ---------------------------------------- */

  /** A character's Roles with their Role Ability Ranks: { tech: 4, medtech: 2 } (by role item name; a Rocker or Rockerboy is "rockerboy"). */
  roles(actor) {
    const out = {};
    // Ganger and Exec are earned: Neon Hub's Street Cred holds the Role and its Rank (the Standing with
    // the faction joined). With that tracker running, an old Exec or Lawman Role item on the sheet doesn't count.
    const earned = this.earnedRole(actor);
    const tracked = !!this.credApi();
    for (const r of actor?.items ?? []) {
      if (r.type !== "role") continue;
      const key = roleKey(r.name);
      if (tracked && EARNED_KEYS.includes(key)) continue;
      out[key] = Math.max(out[key] ?? 0, Number(r.system?.rank) || 0);
    }
    if (earned) {
      out[earned.role] = earned.rank;
      if (earned.role === "ganger") out.lawman = earned.rank; // the key older tables use for Backup
    }
    return out;
  },

  /** Neon Hub's Street Cred API when it tracks earned Roles (1.38.0 and later), else null. */
  credApi() {
    const hub = globalThis.game?.modules?.get?.("cpr-neon-hub");
    const api = hub?.active ? hub.api?.cred : null;
    return typeof api?.earnedRole === "function" ? api : null;
  },

  /** The Ganger or Exec Role a character has earned: { role: "ganger"|"exec", rank, faction } or null. */
  earnedRole(actor) {
    try {
      const e = this.credApi()?.earnedRole(actor);
      return e && Number(e.rank) > 0 ? { role: e.role, rank: Number(e.rank), faction: e.faction ?? null } : null;
    } catch {
      return null;
    }
  },

  /** The rank of a role's sub-ability (Fabrication Expertise, Surgery Skill...), 0 without it. */
  abilityRank(actor, name) {
    const want = String(name).toLowerCase();
    let rank = 0;
    for (const r of actor?.items ?? []) {
      if (r.type !== "role") continue;
      for (const a of r.system?.abilities ?? []) if (String(a?.name ?? "").toLowerCase() === want) rank = Math.max(rank, Number(a.rank) || 0);
    }
    return rank;
  },

  /** A character's eurobucks. */
  wealth(actor) {
    return Number(getProperty(actor, "system.wealth.value")) || 0;
  },

  /** Add or take eurobucks, recorded in Cyberpunk RED's wealth ledger. */
  async changeWealth(actor, delta, reason) {
    const d = Math.round(Number(delta) || 0);
    if (!d || !hasProperty(actor, "system.wealth.value")) return 0;
    const next = this.wealth(actor) + d;
    const update = { "system.wealth.value": next };
    const ledger = this.wealthLedger(actor, d, next, `${reason} - ${game.user.name}`);
    if (ledger) update["system.wealth.transactions"] = ledger;
    await actor.update(update);
    return d;
  },

  /** The wealth ledger with one more line, for the update that changes the eurobucks. Null for an actor without one. */
  wealthLedger(actor, delta, total, reason) {
    const ledger = getProperty(actor, "system.wealth.transactions");
    if (!Array.isArray(ledger)) return null;
    const key = delta > 0 ? "CPR.ledger.increaseSentence" : "CPR.ledger.decreaseSentence";
    const sentence = game.i18n.has(key)
      ? game.i18n.format(key, { property: "wealth", amount: Math.abs(delta), total })
      : `wealth ${delta > 0 ? "increased" : "decreased"} by ${Math.abs(delta)} to ${total}`;
    return [...deepClone(ledger), [sentence, reason]];
  },

  /* ---------------------------------------- */
  /*  Creating actors                         */
  /* ---------------------------------------- */

  /**
   * Cyberpunk RED's container, mook, demon and Black ICE actors don't return the new actor from
   * Actor.create (character actors do). Modules that make actors and then use them, like Item Piles
   * building its default pile actor (a container in Cyberpunk RED), break on that. Each of those
   * create() calls is wrapped to hand back the actor it made.
   */
  fixActorCreate() {
    const Doc = CONFIG.Actor?.documentClass;
    if (!Doc) return;
    for (const type of ["container", "mook", "demon", "blackIce"]) {
      // The class of an actor of that type: one in the world, or a throwaway (never saved) one.
      let cls = game.actors?.find?.((a) => a.type === type)?.constructor ?? null;
      if (!cls) {
        try {
          cls = new Doc({ name: "Neon At Home", type })?.constructor ?? null;
        } catch (err) {
          console.warn(`${MODULE_ID} | couldn't reach Cyberpunk RED's ${type} actor class`, err);
          continue;
        }
      }
      // Only Cyberpunk RED's own Actor classes, which override create themselves.
      if (!cls || cls.documentName !== "Actor" || !Object.prototype.hasOwnProperty.call(cls, "create") || cls.create[`${MODULE_ID}Returns`]) continue;
      const original = cls.create;
      const fixed = async function (data, options) {
        let made = null;
        const watch = Hooks.on("createActor", (doc, opts, userId) => {
          if (!made && userId === game.user.id && doc.type === data?.type && doc.name === data?.name) made = doc;
        });
        try {
          return (await original.call(this, data, options)) ?? made;
        } finally {
          Hooks.off("createActor", watch);
        }
      };
      fixed[`${MODULE_ID}Returns`] = true;
      cls.create = fixed;
    }
  },

  /* ---------------------------------------- */
  /*  Skill checks                            */
  /* ---------------------------------------- */

  /** A character's skill item by name (ignoring case, spaces and slashes), or null. */
  skill(actor, skillName) {
    const slug = (n) => String(n ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const want = slug(skillName);
    return actor?.items?.find((i) => i.type === "skill" && slug(i.name) === want) ?? null;
  },

  /**
   * After a Cyberpunk RED roll is made: the dice on screen, the LUCK it used, and its card.
   *
   * The card goes inside Neon At Home's own message, so the roll isn't attached to that message:
   * attached, Foundry would show other players a "privately rolled some dice" stand-in for each
   * whispered card, and Cyberpunk RED would put an apply-damage button on ours. Instead Dice So
   * Nice is handed the dice here, as Cyberpunk RED did for its own rolls until 0.92.
   * @param {object} opts - { item: the item it was rolled with, secret: only this user and the GMs see the dice }
   * @returns {Promise<string>} the card's HTML
   */
  async _finishRoll(actor, roll, { item = null, secret = false } = {}) {
    await this._showDice(roll, secret);
    // Consume LUCK as the character sheet does.
    const luck = Number(roll.luck) || 0;
    if (luck > 0) {
      const have = Number(getProperty(actor, "system.stats.luck.value")) || 0;
      await actor.update({ "system.stats.luck.value": Math.max(0, have - luck) });
    }
    if (!roll.rollCard) return "";
    // What Cyberpunk RED's RenderRollCard gives its card: the actor (names on the modifiers' lines) and the dice.
    roll.entityData = { actor: actor.id, token: null, tokens: [], item: item?.id ?? null };
    roll.actor = actor;
    roll.criticalCard = typeof roll.wasCritical === "function" ? roll.wasCritical() : false;
    roll.diceHTML = typeof roll.render === "function" ? await roll.render() : "";
    return Compat.renderTemplate(roll.rollCard, roll);
  },

  /** Show a roll's dice with Dice So Nice, when it's on, to whoever the roll mode allows. */
  async _showDice(roll, secret = false) {
    if (typeof game.dice3d?.showForRoll !== "function") return;
    const mode = game.settings.get("core", "rollMode");
    const gms = () => game.users.filter((u) => u.isGM).map((u) => u.id);
    const whisper = mode === "selfroll" ? [game.user.id]
      : secret || mode === "gmroll" ? [...new Set([...gms(), game.user.id])]
        : mode === "blindroll" ? gms() : null;
    try {
      await game.dice3d.showForRoll(roll, game.user, true, whisper, mode === "blindroll");
    } catch (err) {
      console.warn(`${MODULE_ID} | Dice So Nice couldn't show a roll`, err);
    }
  },

  /**
   * Roll a skill check through Cyberpunk RED's own roll: its roll dialog (unless Ctrl-clicked,
   * per the system's setting), LUCK, situational modifiers, critical dice, and its roll card.
   * Without the skill it's the skill's STAT alone.
   * @param {object} [opts] - { event: the click, for the dialog; stat: when the skill is missing;
   *   mods: extra bonuses [{ value, source }]; secret: its dice are for this user and the GMs only }
   * @returns {Promise<{total: number, html: string, critFail: boolean, critSuccess: boolean}|null>}
   *   null when the dialog was cancelled
   */
  async skillCheck(actor, skillName, { event = null, stat = "tech", mods = [], flat = "", secret = false } = {}) {
    const skill = flat ? null : this.skill(actor, skillName);
    let roll = null;
    if (skill && typeof skill.createRoll === "function") roll = skill.createRoll("skill", actor);
    else if (typeof actor.createRoll === "function") roll = actor.createRoll("stat", stat);
    // A straight roll (`flat` is its title): the system's STAT roll with the STAT taken out, so it is 1d10 and the
    // bonuses given, on the system's card, still with LUCK and whatever the sheet applies to every Action (wounds).
    if (roll && flat) {
      roll.statValue = 0;
      roll.statName = flat;
      roll.rollTitle = flat;
    }
    if (!roll) throw new Error(game.i18n.format("NEONHOME.Error.NoSkill", { skill: skillName }));
    // Extra bonuses (a Tech's Expertise, a Role Ability rank), shown in the roll dialog like any modifier.
    const extra = mods.filter((m) => Number(m?.value));
    if (extra.length && typeof roll.addMod === "function") roll.addMod(extra.map((m) => ({ value: Number(m.value), source: String(m.source ?? "") })));
    const ev = event ?? { type: "click", ctrlKey: false, metaKey: false };
    if (typeof roll.handleRollDialog === "function") {
      const go = await roll.handleRollDialog(ev, actor, skill);
      if (!go) return null;
    }
    if (skill && typeof skill.confirmRoll === "function") roll = await skill.confirmRoll(roll);
    await roll.roll();
    const html = await this._finishRoll(actor, roll, { item: skill, secret });
    return {
      total: Number(roll.resultTotal) || 0,
      html,
      critFail: typeof roll.wasCritFail === "function" ? roll.wasCritFail() : false,
      critSuccess: typeof roll.wasCritSuccess === "function" ? roll.wasCritSuccess() : false,
      skill: skill?.name ?? skillName
    };
  },

  /** The deck a character runs (Cyberpunk RED's equipped cyberdeck) and their netrunning Role. */
  netrunning(actor) {
    const deck = typeof actor?.getEquippedCyberdeck === "function" ? actor.getEquippedCyberdeck() ?? null
      : actor?.items?.find?.((i) => i.type === "cyberdeck" && i.system?.equipped === "equipped") ?? null;
    const roles = actor?.items?.filter?.((i) => i.type === "role") ?? [];
    const role = roles.find((r) => r.id === actor?.system?.roleInfo?.activeNetRole) ?? roles.find((r) => /netrunner/i.test(r.name)) ?? null;
    return { deck, role, rank: Number(role?.system?.rank) || 0 };
  },

  /**
   * An Interface Check, or a Program's ATK/DEF/damage, through Cyberpunk RED's own netrunning roll
   * (the deck's roll: Interface, the Rezzed Programs' bonuses, wound penalties, its dialog and LUCK,
   * its roll card). Without a deck or a netrunning Role, a plain Interface + 1d10.
   * @param {object} opts - { ability: backdoor|cloak|control|eyedee|pathfinder|slide|virus|zap|speed|defense
   *   (any other is a plain Interface Check, named by title), program (an item) with executionType
   *   atk|def|damage, event, mods: [{ value, source }] }
   * @returns {Promise<{total, html, critFail, critSuccess}|null>} null when cancelled
   */
  async netCheck(actor, { ability = null, program = null, executionType = "atk", event = null, mods = [], title = "" } = {}) {
    const { deck, role, rank } = this.netrunning(actor);
    let roll = null;
    if (deck && role && typeof deck.createRoll === "function") {
      roll = program
        ? deck.createRoll("cyberdeckProgram", actor, { programId: program.id, executionType, netRoleItem: role })
        : deck.createRoll("interfaceAbility", actor, { interfaceAbility: ability, cyberdeck: deck, netRoleItem: role });
    }
    if (!roll) {
      // a plain roll: Interface + 1d10 (or a program's damage)
      const formula = program && executionType === "damage" ? program.system?.damage?.blackIce || program.system?.damage?.standard || "1d6" : "1d10";
      const extra = (program && executionType !== "damage" ? Number(program.system?.[executionType]) || 0 : 0) + mods.reduce((n, m) => n + (Number(m.value) || 0), 0);
      const r = await new Roll(formula).evaluate();
      const total = (executionType === "damage" ? 0 : rank) + extra + r.total;
      return { total, html: "", critFail: formula === "1d10" && r.total === 1, critSuccess: formula === "1d10" && r.total === 10, roll: r };
    }
    // an Interface Check Cyberpunk RED has no name for (Inscribe): ours
    if (title) roll.rollTitle = title;
    const extra = mods.filter((m) => Number(m?.value));
    if (extra.length && typeof roll.addMod === "function") roll.addMod(extra.map((m) => ({ value: Number(m.value), source: String(m.source ?? "") })));
    if (typeof roll.handleRollDialog === "function") {
      const go = await roll.handleRollDialog(event ?? { type: "click", ctrlKey: false, metaKey: false }, actor, deck);
      if (!go) return null;
    }
    await roll.roll();
    const html = await this._finishRoll(actor, roll, { item: deck });
    return {
      total: Number(roll.resultTotal) || 0,
      html,
      critFail: typeof roll.wasCritFail === "function" ? roll.wasCritFail() : false,
      critSuccess: typeof roll.wasCritSuccess === "function" ? roll.wasCritSuccess() : false,
      // the second d10 a natural 1 took off or a natural 10 added, always positive (Cyberpunk RED
      // gives a fumble's as a negative number; 0 with no critical)
      critRoll: Math.abs(Number(roll.criticalRoll) || 0)
    };
  },

  /* ---------------------------------------- */
  /*  Body                                    */
  /* ---------------------------------------- */

  hp(actor) {
    const hp = getProperty(actor, "system.derivedStats.hp") ?? {};
    return { value: Number(hp.value) || 0, max: Number(hp.max) || 0 };
  },

  humanity(actor) {
    const h = getProperty(actor, "system.derivedStats.humanity") ?? {};
    return { value: Number(h.value) || 0, max: Number(h.max) || 0 };
  },

  emp(actor) {
    const e = getProperty(actor, "system.stats.emp") ?? {};
    return { value: Number(e.value) || 0, max: Number(e.max ?? e.value) || 0 };
  },

  /**
   * Change Humanity, record it in the CPR Humanity ledger, then let CPR re-sync EMP.
   * @param {number} delta - positive restores (up to maximum), negative takes away
   */
  async changeHumanity(actor, delta, reason) {
    if (!hasProperty(actor, "system.derivedStats.humanity.value")) return 0;
    const { value, max } = this.humanity(actor);
    const next = delta > 0 ? Math.min(max, value + delta) : value + delta;
    const applied = next - value;
    if (!applied) return 0;
    const update = { "system.derivedStats.humanity.value": next };
    const ledger = getProperty(actor, "system.derivedStats.humanity.transactions");
    if (Array.isArray(ledger)) {
      const key = applied > 0 ? "CPR.ledger.increaseSentence" : "CPR.ledger.decreaseSentence";
      const sentence = game.i18n.has(key)
        ? game.i18n.format(key, { property: "humanity", amount: Math.abs(applied), total: next })
        : `humanity ${applied > 0 ? "increased" : "decreased"} by ${Math.abs(applied)} to ${next}`;
      update["system.derivedStats.humanity.transactions"] = [...deepClone(ledger), [sentence, `${reason} - ${game.user.name}`]];
    }
    await actor.update(update, { [MODULE_ID]: { humanity: true } });
    if (typeof actor.setMaxHumanity === "function") {
      try {
        await actor.setMaxHumanity();
      } catch (err) {
        console.warn(`${MODULE_ID} | setMaxHumanity failed for ${actor.name}`, err);
      }
    }
    return applied;
  },

  /**
   * CPR's bookkeeping for an effect's changes, which its character sheet reads for every effect
   * and crashes without: flags["cyberpunk-red-core"].changes.cats, a category per change.
   * Keeps any categories already there and fills in the rest (stats for system.stats.*, else skill).
   */
  effectFlags(changes, existing = {}) {
    const cats = { ...(existing?.cats ?? {}) };
    (changes ?? []).forEach((c, i) => {
      cats[i] ??= String(c?.key ?? "").startsWith("system.stats.") ? "stat" : "skill";
    });
    return { ...(existing ?? {}), cats };
  },

  /** Does this effect (document or data) have changes but not CPR's bookkeeping for them? */
  needsEffectFlags(effect) {
    const changes = effect?.changes ?? [];
    if (!changes.length) return false;
    const cats = effect?.flags?.[SYSTEM_ID]?.changes?.cats ?? null;
    return !cats || changes.some((c, i) => cats[i] === undefined);
  },

  /** LUCK value and max. */
  luck(actor) {
    const l = getProperty(actor, "system.stats.luck") ?? {};
    return { value: Number(l.value) || 0, max: Number(l.max ?? l.value) || 0 };
  },

  /** Is this a CPR container actor (shop, loot box, stash)? */
  isContainerActor(actor) {
    return actor?.type === "container";
  }
};
