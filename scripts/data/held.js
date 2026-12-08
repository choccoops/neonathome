/**
 * Control Nodes kept after Jacking Out (2070 Core Rules, Chapter 10, Data Fortresses: Control
 * Nodes and Viruses; the user's ruling). The nodes a runner holds are theirs until they Jack Out,
 * unless a Virus of theirs has landed in an architecture's root node (its bottom-most Control Node,
 * see netarch.js rootNode) while they hold it: then the Control Nodes they hold in that architecture
 * stay theirs after they leave, and when that architecture is a fortress's root architecture (its
 * deepest, fortressTree's root), the ones they hold in every architecture of the fortress. Only nodes
 * they hold are kept. Whatever the Virus rolled is the number to beat to take one back (a tie
 * fails), whether it's the sysadmins or another runner. Pure: no Foundry in here.
 *
 * The record, on each NET Architecture item (a flag, an array so a write replaces it whole):
 *   [{ floor, actor (id), name, since (world seconds), dv (the Virus's total), scope: "arch" |
 *   "fortress", root (the uuid of the architecture the Virus was left in) }], one holder a floor.
 *
 * On a dive, each Virus that landed: virusHolds [{ arch (where it was left), reach: [uuids], total, scope }].
 */
import { floorOf, fortress, fortressRoots, fortressTree } from "./netarch.js";

/** Item flag on a NET Architecture: who holds which of its Control Nodes after Jacking Out. */
export const HELD_FLAG = "held";
export const HELD_SCOPES = ["arch", "fortress"];

const num = (v) => Math.max(0, Math.floor(Number(v) || 0));

/** The record as stored: one entry a floor (the last given wins), on a floor that's still there when keys are given. */
export function normalizeHeld(raw, keys = null) {
  const out = new Map();
  for (const e of Array.isArray(raw) ? raw : []) {
    if (!e || typeof e !== "object" || !e.floor || !e.actor) continue;
    const floor = String(e.floor);
    if (keys && !keys.includes(floor)) continue;
    out.set(floor, {
      floor,
      actor: String(e.actor),
      name: String(e.name ?? "").slice(0, 80),
      since: Number(e.since) || 0,
      dv: num(e.dv),
      scope: HELD_SCOPES.includes(e.scope) ? e.scope : "arch",
      root: String(e.root ?? "")
    });
  }
  return [...out.values()];
}

/** The Viruses that have landed on a dive, as stored. */
export function normalizeVirusHolds(raw) {
  const out = new Map();
  for (const v of Array.isArray(raw) ? raw : []) {
    if (!v || typeof v !== "object" || !v.arch) continue;
    const reach = [...new Set((Array.isArray(v.reach) ? v.reach : [v.arch]).map(String).filter(Boolean))];
    out.set(String(v.arch), { arch: String(v.arch), reach: reach.length ? reach : [String(v.arch)], total: num(v.total), scope: v.scope === "fortress" ? "fortress" : "arch" });
  }
  return [...out.values()];
}

/** Does a roll take a held node back: it has to beat the Virus's total (a tie fails). */
export const beatsVirus = (total, dv) => Number(total) > Number(dv);

/**
 * The fortresses whose root architecture this is (their tops). Empty: it's in none, or isn't
 * the deepest of it.
 */
export function rootOf(arch, all) {
  if (!arch || arch.below?.length) return [];
  const list = all.some((a) => a.uuid === arch.uuid) ? all : [...all, arch];
  const get = (u) => list.find((a) => a.uuid === u) ?? null;
  return fortressRoots(arch.uuid, list).filter((top) => fortressTree(top, get).root.includes(arch.uuid));
}

/**
 * What a Virus left in this architecture's root node keeps: the architecture alone, or, in a
 * fortress's root architecture, every architecture of that fortress.
 * @returns {{ reach: string[], scope: "arch"|"fortress" }}
 */
export function virusReach(arch, all) {
  const tops = rootOf(arch, all);
  if (!tops.length) return { reach: [arch.uuid], scope: "arch" };
  const get = (u) => (all.some((a) => a.uuid === arch.uuid) ? all : [...all, arch]).find((a) => a.uuid === u) ?? null;
  return { reach: [...new Set(tops.flatMap((t) => fortress(t, get).archs))], scope: "fortress" };
}

/** The Control Nodes a level of a dive holds (floor keys taken; only node floors when the layout is known). */
export function controlledNodes(arch, floors) {
  return Object.entries(floors ?? {}).filter(([k, st]) => st?.controlled && (!arch || floorOf(arch, k)?.kind === "node")).map(([k]) => k);
}

/**
 * What a runner keeps as they Jack Out: in every architecture a Virus of theirs that landed
 * reaches, the Control Nodes they hold there now. Nothing they didn't hold, and nothing at all
 * without a Virus. Where two Viruses reach the same architecture, the higher total stands.
 * @param {{ arch: string, floors: object }[]} levels - each architecture the dive went through and its floor state
 * @param {object[]} holds - normalizeVirusHolds
 * @param {(uuid: string) => object|null} [get] - an architecture's layout (to know its node floors)
 * @returns {{ arch: string, keys: string[], dv: number, scope: "arch"|"fortress", root: string }[]}
 */
export function keptAtJackOut(levels, holds, get = () => null) {
  const out = new Map();
  for (const v of normalizeVirusHolds(holds)) {
    for (const uuid of v.reach) {
      const level = (levels ?? []).find((l) => l?.arch === uuid);
      const keys = level ? controlledNodes(get(uuid), level.floors) : [];
      if (!keys.length) continue;
      const had = out.get(uuid);
      if (had && had.dv >= v.total) continue;
      out.set(uuid, { arch: uuid, keys, dv: v.total, scope: v.scope, root: v.arch });
    }
  }
  return [...out.values()];
}

/** The record with these floors held by a runner (a floor someone else held is theirs now; one they already held keeps its date). */
export function applyHold(held, keys, { actor, name = "", since = 0, dv = 0, scope = "arch", root = "" }) {
  const list = normalizeHeld(held);
  const out = list.filter((e) => !keys.includes(e.floor));
  for (const floor of keys) {
    const had = list.find((e) => e.floor === floor);
    out.push({ floor, actor: String(actor), name: String(name), since: had?.actor === actor ? had.since : since, dv, scope, root });
  }
  return normalizeHeld(out);
}

/** The record with these floors let go (null: all of them). Returns what's left and what went. */
export function releaseHold(held, keys = null) {
  const list = normalizeHeld(held);
  const gone = list.filter((e) => keys === null || keys.includes(e.floor));
  return { next: list.filter((e) => !gone.includes(e)), gone };
}

/** Who holds a floor in the record (its entry), or null. */
export const holderOf = (held, floor) => normalizeHeld(held).find((e) => e.floor === String(floor)) ?? null;

/** The floors a runner holds in the record. */
export const heldBy = (held, actor) => normalizeHeld(held).filter((e) => e.actor === actor).map((e) => e.floor);

/** What a runner taking a held node in a dive has to beat: the node's own DV or the Virus's total, the higher. */
export const takeOverDv = (nodeDv, entry) => Math.max(Number(nodeDv) || 0, entry ? Number(entry.dv) || 0 : 0);
