/**
 * What a NET Architecture costs to build (Item Compendium, Chapter 06, "Building an Architecture",
 * CORE p.211; the Black ICE prices from the same chapter's Black ICE table), and a Data Fortress
 * (Core Rules, Chapter 10, "Data Fortresses": every architecture in one costs ten times what it
 * would alone, the whole price). Pure: no Foundry calls.
 *
 * Only the book's prices are here. A part the book gives no price for (a Data Cache, a Password or
 * File at a DV off the table, an architecture under 3 floors or over 18) is reported as unpriced
 * and left out of the sum, never guessed at.
 */
import { int } from "./util.js";
import { floorOf, deepest } from "./netarch.js";

/** Architecture Size: by floors, the most Demons it runs, and what it costs. Under 3 or over 18: no price. */
export const SIZE_COST = [
  { min: 3, max: 6, demons: 2, eb: 1000 },
  { min: 7, max: 12, demons: 3, eb: 5000 },
  { min: 13, max: 18, demons: null, eb: 10000 }
];

/** Passwords, Files and Control Nodes, by DV (the one table prices all three). */
export const DV_COST = { 6: 500, 8: 1000, 10: 5000, 12: 10000 };

/** Black ICE, each. */
export const ICE_COST = {
  asp: 100, giant: 1000, hellhound: 500, kraken: 1000, liche: 500, raven: 50, scorpion: 100, skunk: 500, wisp: 50,
  dragon: 1000, killer: 500, sabertooth: 1000
};

/** Demons, each. */
export const DEMON_COST = { imp: 1000, efreet: 5000, balron: 10000 };

/** In a Data Fortress every architecture costs this many times its price alone, everything in it. */
export const FORTRESS_TIMES = 10;

/** The floors an architecture is sized by: how deep it goes (the book rolls 3d6 of them; a branch makes it no deeper). */
export const sizeFloors = (arch) => floorOf(arch, arch.virus)?.depth ?? deepest(arch);

/** The Architecture Size row for so many floors (null: the book has none). */
export const sizeRow = (floors) => SIZE_COST.find((r) => floors >= r.min && floors <= r.max) ?? null;

/**
 * What an architecture costs, part by part.
 * @param {object} arch - a normalized architecture
 * @returns {{lines: {part: string, key: string|number, count: number, each: number|null, eb: number|null}[], total: number, unpriced: number}}
 *   part: size (key: its floors), password, file, node (key: the DV, "" when none), cache, ice (key: its id), demon (key: its type).
 *   each/eb null: no price in the book, left out of the total; unpriced: how many such parts.
 */
export function archCost(arch) {
  const lines = [];
  const add = (part, key, each) => {
    const line = lines.find((l) => l.part === part && l.key === key);
    if (line) line.count += 1;
    else lines.push({ part, key, count: 1, each });
  };
  const floors = sizeFloors(arch);
  add("size", floors, sizeRow(floors)?.eb ?? null);
  for (const f of arch.floors ?? []) {
    if (f.kind === "password" || f.kind === "file" || f.kind === "node") add(f.kind, f.dv ?? "", DV_COST[f.dv] ?? null);
    else if (f.kind === "cache") add("cache", "", null);
    else if (f.kind === "ice") for (const id of f.ice ?? []) add("ice", id, ICE_COST[id] ?? null);
  }
  if (arch.demon?.type) add("demon", arch.demon.type, DEMON_COST[arch.demon.type] ?? null);
  for (const l of lines) l.eb = l.each === null ? null : l.each * l.count;
  return {
    lines,
    total: lines.reduce((n, l) => n + (l.eb ?? 0), 0),
    unpriced: lines.filter((l) => l.eb === null).reduce((n, l) => n + l.count, 0)
  };
}

/**
 * What a Data Fortress costs: each architecture's price alone, times ten, and the sum.
 * @param {object[]} archs - the normalized architectures in it
 * @returns {{members: {uuid: string, alone: number, eb: number, unpriced: number}[], total: number, unpriced: number}}
 */
export function fortressCost(archs) {
  const members = archs.map((a) => {
    const c = archCost(a);
    return { uuid: a.uuid, alone: c.total, eb: c.total * FORTRESS_TIMES, unpriced: c.unpriced };
  });
  return { members, total: members.reduce((n, m) => n + m.eb, 0), unpriced: members.reduce((n, m) => n + int(m.unpriced), 0) };
}
