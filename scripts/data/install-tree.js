/**
 * Cyberpunk RED's install tree: the data of everything installed in an item, carried in a flag while
 * the item moves. RED 0.93 keeps it at flags["cyberpunk-red-core"].cprInstallTree and reads only that;
 * up to 0.92 it was flags.cprInstallTree, which data saved in an older world can still hold.
 * Pure: no Foundry calls.
 */
import { SYSTEM_ID } from "../constants.js";

const KEY = "cprInstallTree";

/** The install tree on item data (or an item), from either place, or null. */
export function getInstallTree(data) {
  return data?.flags?.[SYSTEM_ID]?.[KEY] ?? data?.flags?.[KEY] ?? null;
}

/** Put a tree on item data where RED 0.93 reads it (every level of it), or with no tree, take any off. */
export function setInstallTree(data, tree) {
  data.flags ??= {};
  delete data.flags[KEY];
  if (tree?.length) (data.flags[SYSTEM_ID] ??= {})[KEY] = currentTree(tree);
  else if (data.flags[SYSTEM_ID]) delete data.flags[SYSTEM_ID][KEY];
  return data;
}

/** A tree with every nested tree where RED 0.93 reads it (a new array; the item data is updated in place). */
export function currentTree(tree) {
  return Array.from(tree ?? [], (inner) => setInstallTree(inner, getInstallTree(inner)));
}

/**
 * Item data for a new item with nothing in it. The source's list names items where it came from: RED
 * 0.93 would copy upgrades it finds under those ids onto the new item, unpaid for.
 */
export function emptyInstalled(data) {
  setInstallTree(data, null);
  if (data.system?.installedItems) {
    data.system.installedItems.list = [];
    data.system.installedItems.usedSlots = 0;
  }
  return data;
}
