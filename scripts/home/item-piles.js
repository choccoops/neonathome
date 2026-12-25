import { MODULE_ID, SYSTEM_ID, ITEM_PILES_ID } from "../constants.js";

/** Modules that register Cyberpunk RED with Item Piles themselves: theirs stands. */
const OTHERS = ["cpr-item-piles-integration"];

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
    ITEM_SIMILARITIES: ["name", "type"],
    CURRENCIES: [{
      type: "attribute",
      name: "CPR.characterSheet.rightPane.eurobucks.eurobucks",
      img: "icons/svg/coins.svg",
      abbreviation: "{#}eb",
      data: { path: "system.wealth.value" },
      primary: true,
      exchangeRate: 1
    }],
    CURRENCY_DECIMAL_DIGITS: 0.01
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
