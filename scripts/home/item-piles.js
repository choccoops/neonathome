import { MODULE_ID, SYSTEM_ID, ITEM_PILES_ID, NEON_HUB_ID, FULL_BORG_ID } from "../constants.js";
import { getInstallTree, emptyInstalled } from "../data/install-tree.js";
import { HomeOps } from "./ops.js";

/** Modules that register Cyberpunk RED with Item Piles themselves: theirs stands. */
const OTHERS = ["cpr-item-piles-integration"];

/**
 * The version of these settings, kept in this module's hidden "pilesRegistration" world setting. 1 is
 * every release up to 1.35.6 (which didn't write it down). Raise it, and add what changed to CHANGED,
 * to move worlds that still have the old values; Item Piles' own VERSION below would overwrite them all.
 */
export const REGISTRATION = 2;

/**
 * What two items must share for Item Piles to put them on one stack. It compares the value at each
 * path, and takes two objects as different however alike: a styled piece of clothing never stacks.
 * Nothing here may tell two stacks of ammo or of a drug apart: with a character's sheet open, Cyberpunk
 * RED stacks those by name whatever Item Piles decides, and Item Piles fails on what it gets back.
 */
const SIMILARITIES = [
  "name",
  "type",
  // something installed in it (its first slot)
  "system.installedItems.list.0",
  ...["condition", "hidden", "emp", "malfunction"].map((k) => `flags.${MODULE_ID}.item.${k}`),
  ...["datashard", "shardProgram", "blueprint", "art", "iconic", "makerUpgrade", "rebuildTier", "materials"].map((k) => `flags.${MODULE_ID}.${k}`),
  ...["fashion.style", "fashion.faction", "lifestyle", "corpPerk", "diveRig", "cyberchair"].map((k) => `flags.${NEON_HUB_ID}.${k}`),
  `flags.${FULL_BORG_ID}.fbcPackage`,
  "flags.night-city-style-over-all.styleData",
  "flags.night-city-messenger"
];

/** Every item type without an amount in Cyberpunk RED: each one is its own. */
const UNSTACKABLE = ["armor", "criticalInjury", "cyberdeck", "cyberware", "itemUpgrade", "netarch", "program", "role", "skill", "vehicle", "weapon"];

/** The settings that changed since registration 1: Item Piles' key, its API's setter, what we wrote before, what we write now. */
const CHANGED = [
  { key: "currencyDecimalDigits", set: "setCurrencyDecimalDigits", was: [0.01], now: 1 },
  { key: "itemSimilarities", set: "setItemSimilarities", was: [["name", "type"]], now: SIMILARITIES },
  { key: "unstackableItemTypes", set: "setUnstackableItemTypes", was: [[]], now: UNSTACKABLE }
];

/** Types Cyberpunk RED stacks by name on an open sheet unless one of the two has upgrades. */
const UPGRADABLE_STACKS = ["clothing", "gear"];

/**
 * Item Piles runs this on the data of every item it's about to add somewhere. It never brings what's
 * installed in an item, so the copy goes without: its slots would hold ids of things that stayed
 * behind. (An item from a compendium still has its contents packed with it, and keeps them.)
 */
export function transformItem(data) {
  if (!data?.system) return data;
  const list = data.system.installedItems?.list;
  if (list?.length) {
    const tree = getInstallTree(data);
    const packed = tree?.length && list.every((id) => tree.some((i) => i._id === id));
    if (!packed) {
      emptyInstalled(data);
      // the rounds go back to the ammo they came from
      if (Number(data.system.magazine?.value) > 0) data.system.magazine.value = 0;
    }
  }
  // Not stored: it has Cyberpunk RED make the new item Item Piles asked for, not stack it by name.
  if (UPGRADABLE_STACKS.includes(data.type)) data.system.installedUpgrades = [MODULE_ID];
  return data;
}

/**
 * What Item Piles needs to know of Cyberpunk RED. It shipped these settings up to 3.1.6; its Foundry
 * v13 releases ship none for any system and leave them to other modules.
 */
export function pilesIntegration() {
  return {
    // Item Piles 3.1.6's own version: a world that already has its settings (and the GM's edits to
    // them) keeps them, since Item Piles writes defaults only for a newer version. Raise it to
    // write these over what a world has.
    VERSION: "1.0.3",
    ACTOR_CLASS_TYPE: "character",
    ITEM_CLASS_LOOT_TYPE: "gear",
    ITEM_QUANTITY_ATTRIBUTE: "system.amount",
    ITEM_PRICE_ATTRIBUTE: "system.price.market",
    ITEM_FILTERS: [
      { path: "type", filters: "role,skill,criticalInjury" },
      // every character-type actor is made with core cyberware, which isn't loot and would keep a pile
      // from ever being empty. (system.isInstalled is no use here: it isn't stored, and Item Piles
      // tests an item's stored data.)
      { path: "system.core", filters: "true" }
    ],
    ITEM_SIMILARITIES: [...SIMILARITIES],
    UNSTACKABLE_ITEM_TYPES: [...UNSTACKABLE],
    ITEM_TRANSFORMER: transformItem,
    CURRENCIES: [{
      type: "attribute",
      name: "CPR.characterSheet.rightPane.eurobucks.eurobucks",
      img: "icons/svg/coins.svg",
      abbreviation: "{#}eb",
      data: { path: "system.wealth.value" },
      primary: true,
      exchangeRate: 1
    }],
    // whole eurobucks
    CURRENCY_DECIMAL_DIGITS: 1
  };
}

const setting = (key) => {
  try {
    return game.settings.get(ITEM_PILES_ID, key);
  } catch {
    return undefined;
  }
};

/**
 * Register Cyberpunk RED with Item Piles, on its "item-piles-ready" hook: it checks the system's
 * settings half a second after that, and writes these into a world that has none. Every client
 * registers, as Item Piles reads the integration on each.
 * @returns {boolean} whether it was registered
 */
export function registerItemPiles() {
  if (game.system.id !== SYSTEM_ID || OTHERS.some((id) => game.modules.get(id)?.active)) return false;
  const api = game.itempiles?.API;
  if (typeof api?.addSystemIntegration !== "function") return false;
  // set up by hand, with no integration: left alone
  const version = String(setting("systemVersion") ?? "").trim();
  if (!version && setting("actorClassType") && setting("itemQuantityAttribute")) return false;
  try {
    api.addSystemIntegration(pilesIntegration());
    return true;
  } catch (err) {
    console.warn(`${MODULE_ID} | Item Piles didn't take Cyberpunk RED's settings`, err);
    return false;
  }
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const unset = (v) => v === undefined || v === null || v === "" || v === 0 || (Array.isArray(v) && !v.length);

/**
 * Lead GM, once Item Piles has its settings: bring a world registered by an older release up to date.
 * Only what still has our old value (or none) is changed; what the GM edited stays, and is named in
 * one console note. Done once per REGISTRATION.
 * @returns {Promise<string[]|null>} the keys left alone, or null when there was nothing to do
 */
export async function migratePiles() {
  if (!HomeOps.isLeadGM || (Number(game.settings.get(MODULE_ID, "pilesRegistration")) || 0) >= REGISTRATION) return null;
  // Item Piles hasn't written its settings yet: next time
  const version = String(setting("systemVersion") ?? "").trim();
  if (!version || version === "0.0.0") return null;
  const api = game.itempiles?.API;
  const kept = [];
  try {
    for (const { key, set, was, now } of CHANGED) {
      const current = setting(key);
      if (same(current, now)) continue;
      if (unset(current) || was.some((old) => same(current, old))) await api[set](structuredClone(now));
      else kept.push(key);
    }
    await game.settings.set(MODULE_ID, "pilesRegistration", REGISTRATION);
  } catch (err) {
    console.warn(`${MODULE_ID} | Item Piles' settings for Cyberpunk RED couldn't be brought up to date`, err);
    return null;
  }
  if (kept.length) console.info(`${MODULE_ID} | Item Piles settings edited in this world were left as they are: ${kept.join(", ")}. Neon At Home's own values are in its README, "Item Piles and trading".`);
  return kept;
}
