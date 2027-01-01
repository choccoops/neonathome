/**
 * Writing flags that hold objects. Foundry merges an object flag into the one that's there, so a key
 * left out of the new one stays; and it splits every key with a dot in it (a uuid, "Dr. Wu's Form").
 */
import { MODULE_ID } from "./constants.js";

const isPlain = (v) => !!v && typeof v === "object" && !Array.isArray(v);

/** The new value, with a removal for each key the old one has and it doesn't. */
export function replacing(old, next) {
  if (!isPlain(old) || !isPlain(next)) return next;
  const out = {};
  for (const [k, v] of Object.entries(next)) if (v !== undefined) out[k] = replacing(old[k], v);
  for (const k of Object.keys(old)) if (!(k in out)) out[`-=${k}`] = null;
  return out;
}

/** Set one of Neon At Home's flags to exactly this. */
export const setFlagWhole = (doc, key, value) => doc.setFlag(MODULE_ID, key, replacing(doc.getFlag(MODULE_ID, key), value));

/** A key for something kept by uuid or name in a flag. */
export const flagKey = (key) => String(key ?? "").replaceAll(".", "~");
