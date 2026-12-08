/**
 * What a NET Architecture costs to build (Item Compendium, Chapter 06, "Building an Architecture",
 * CORE p.211; the Black ICE prices from the same chapter's Black ICE table), and a Data Fortress
 * (Core Rules, Chapter 10, "Data Fortresses": every architecture in one costs ten times what it
 * would alone, the whole price). Pure: no Foundry calls.
 *
 * What the book's tables don't list is priced the way they price the rest (the user's ruling,
 * 2026-12-07): a Data Cache as a File of its DV; a DV between two rows as the row above it, under
 * DV6 as DV6, over DV12 as DV12; a floor with no DV at the architecture's own; under 3 floors as
 * the smallest size; over 18 as sizes stacked (18 floors, then the size of what's left). Only a
 * part nobody knows (a Black ICE or Demon that isn't in the book) is unpriced and left out.
 */
import { int } from "./util.js";
import { floorOf, deepest, cacheDv } from "./netarch.js";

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

/** The Architecture Size row for so many floors (under 3: the smallest; null over 18, where sizes stack). */
export const sizeRow = (floors) => SIZE_COST.find((r) => floors <= r.max) ?? null;

/** What so many floors cost: the size's price, and past 18 floors a size of 18 for each 18 and the size of what's left. */
export function sizeCost(floors) {
  const top = SIZE_COST.at(-1);
  const n = Math.max(1, int(floors));
  const whole = Math.floor(n / top.max);
  const rest = n % top.max;
  return whole * top.eb + (rest ? sizeRow(rest).eb : 0);
}

/** What a Password, File, Control Node or Data Cache of this DV costs: its row, or the next row up (DV12's past the table). */
export function dvCost(dv) {
  const rows = Object.keys(DV_COST).map(Number).sort((a, b) => a - b);
  return DV_COST[rows.find((r) => Number(dv) <= r) ?? rows.at(-1)];
}

/**
 * What an architecture costs, part by part.
 * @param {object} arch - a normalized architecture
 * @returns {{lines: {part: string, key: string|number, count: number, each: number|null, eb: number|null}[], total: number, unpriced: number}}
 *   part: size (key: its floors), password, file, node, cache (key: the DV, the architecture's own when the floor has none), ice (key: its id), demon (key: its type).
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
  add("size", floors, sizeCost(floors));
  for (const f of arch.floors ?? []) {
    if (f.kind === "password" || f.kind === "file" || f.kind === "node" || f.kind === "cache") {
      const dv = cacheDv(arch, f);
      add(f.kind, dv, dvCost(dv));
    }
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
