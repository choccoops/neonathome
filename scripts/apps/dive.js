import { MODULE_ID, TEMPLATE_PATH, NCM_ID } from "../constants.js";
import { Settings } from "../settings.js";
import { CPR } from "../cpr.js";
import { Compat } from "../compat.js";
import { formatMinutes } from "../home/downtime.js";
import { DiveOps } from "../home/dive-ops.js";
import { BoardOps } from "../home/board-ops.js";
import { CacheOps } from "../home/cache-ops.js";
import { PortalOps } from "../home/portal-ops.js";
import { HeldOps } from "../home/held-ops.js";
import {
  BLACK_ICE, ICE_IDS, DEMONS, RIGS, BANDS, DIVE_ROUND_MINUTES, fortress, DIFFICULTIES, DIFFICULTY_KEYS, FLOOR_KINDS, below, floorOf, deepest, generate,
  cacheDv, FIND_DV, FIND_KEYS, OFFER_KINDS, floorKey, FORTRESS, FORTRESS_SHAPES, fortressRoots, fortressTree, watchersOf, rootNode,
  NET_PROGRAMS, NET_PROGRAM_KEYS
} from "../data/netarch.js";
import { archCost, fortressCost, FORTRESS_TIMES } from "../data/netcost.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));

/** The security a Control Node floor runs, from Neon Combat Manager (none without it, or before its 1.59). */
function devicesOn(archUuid, key, actor) {
  try {
    const list = game.modules.get(NCM_ID)?.active ? game.modules.get(NCM_ID).api?.security?.devicesOn?.(archUuid, key, actor) : null;
    return Array.isArray(list) ? list : [];
  } catch (err) {
    console.warn(`${MODULE_ID} | couldn't read the security on a Control Node`, err);
    return [];
  }
}

const NC_MESSENGER = "night-city-messenger";

/** What can go on a File floor: Night City Messenger's data shards among the world's items (any item, where there are none). */
function shardChoices(current = "") {
  const all = game.items?.contents ?? [];
  const shards = all.filter((i) => i.flags?.[NC_MESSENGER]?.isDataShard);
  const list = (shards.length ? shards : all.filter((i) => !["netarch", "skill", "role", "criticalInjury"].includes(i.type))).sort((a, b) => a.name.localeCompare(b.name));
  const out = [{ uuid: "", name: "—", selected: !current }, ...list.map((i) => ({ uuid: i.uuid, name: i.name, selected: i.uuid === current }))];
  if (current && !out.some((o) => o.selected)) out.push({ uuid: current, name: "?", selected: true });
  return out;
}

/** The security cameras a runner can look through, from Neon Combat Manager (none without it, or before its 1.58). */
function feedsOf(actor) {
  try {
    const list = game.modules.get(NCM_ID)?.active ? game.modules.get(NCM_ID).api?.security?.feeds?.(actor) : null;
    return Array.isArray(list) ? list.map((f) => ({ scene: f.scene, tile: f.tile, name: f.name, sceneName: f.sceneName })) : [];
  } catch (err) {
    console.warn(`${MODULE_ID} | couldn't read the security feeds`, err);
    return [];
  }
}

/** A rig to pick from: what it is, how far it reaches, how long it's safe, and how long to set up. */
function rigOption(r, selected) {
  const safe = r.rounds === null ? L("NEONHOME.Dive.Indefinite") : L("NEONHOME.Dive.SafeRounds", { n: r.rounds });
  return {
    key: r.id,
    label: L("NEONHOME.Dive.RigLine", { name: r.name, range: r.range, safe, setup: formatMinutes(r.setup) }) + (RIGS[r.key]?.mobile ? ` · ${L("NEONHOME.Dive.RigMobileShort")}` : ""),
    group: L(`NEONHOME.Dive.RigSource.${r.source}`),
    selected: r.id === selected,
    tip: L(`NEONHOME.Dive.Special.${r.key}`)
  };
}

const KIND_ICON = { password: "fa-solid fa-lock", file: "fa-solid fa-file-code", node: "fa-solid fa-tower-broadcast", cache: "fa-solid fa-box-archive", ice: "fa-solid fa-skull", empty: "fa-solid fa-square" };
const OFFER_ICON = { address: "fa-solid fa-location-dot", passkey: "fa-solid fa-key", rumor: "fa-solid fa-comment-dots", file: "fa-solid fa-sd-card" };

/** The item at a uuid, if this client can read it now (a world item; a compendium's only once it's been loaded). */
function itemAt(uuid) {
  if (!uuid) return null;
  try {
    return fromUuidSync(uuid) ?? null;
  } catch {
    return null;
  }
}

/**
 * A Bulletin Board as its screen shows it: the theme, the message board (pinned first, then the
 * newest; hidden posts only to the GM), who's here, and what's on offer. `actor`: the runner
 * looking (null: the GM in the Architect).
 */
function boardView(arch, actor, gm) {
  const b = arch.board;
  const me = actor?.uuid ?? "";
  const posts = b.posts.filter((p) => gm || !p.hidden).map((p, n) => ({ ...p, n, mine: !!me && p.actor === me }))
    .sort((x, y) => Number(y.pinned) - Number(x.pinned) || y.n - x.n);
  return {
    uuid: arch.uuid,
    name: arch.name,
    theme: b.theme,
    access: L(`NEONHOME.Dive.Board.Access.${b.access}`),
    dv: FIND_DV[b.access],
    band: L("NEONHOME.Dive.BandShort", { n: b.band }),
    locked: !!b.passkey,
    posts,
    here: BoardOps.present(arch.uuid).map((a) => ({ id: a.id, name: BoardOps.handle(a), img: a.img, me: a.id === actor?.id })),
    regulars: b.regulars.map((n) => ({ id: n.id, name: n.name, line: n.line })),
    offers: b.offers.map((o) => {
      const had = !!me && o.taken.some((t) => t.actor === me);
      return {
        id: o.id, kind: o.kind, icon: OFFER_ICON[o.kind], kindLabel: L(`NEONHOME.Dive.Board.Offer.${o.kind}`),
        label: o.label || L(`NEONHOME.Dive.Board.Offer.${o.kind}`),
        price: o.price ? `${o.price}eb` : L("NEONHOME.Dive.Board.Free"),
        had,
        // what a rumor says is theirs once they've taken it
        text: had || gm ? o.text : "",
        canTake: !!actor && !had,
        takers: gm ? o.taken.map((t) => t.name).join(", ") : ""
      };
    })
  };
}

/** A board's own fields and lists, as the Architect edits them. */
function boardEdit(arch, items) {
  const b = arch.board;
  const archChoices = (cur) => [{ uuid: "", name: "—", selected: !cur }, ...items.filter((i) => i.uuid !== arch.uuid).map((i) => ({ uuid: i.uuid, name: i.name, selected: i.uuid === cur }))];
  // the GM's portals, in every architecture: one can be what a passkey offer sells
  const gmPortals = items.flatMap((i) => {
    const a = i.uuid === arch.uuid ? null : DiveOps.arch(i);
    return a && a.kind !== "board" ? a.portals.map((p) => ({ id: p.id, label: L("NEONHOME.Dive.Portal.Choice", { arch: a.name, floor: floorOf(a, p.floor)?.depth ?? "?", label: p.label || p.passkey }) })) : [];
  });
  const portalChoices = (cur) => {
    const out = [{ id: "", label: "—", selected: !cur }, ...gmPortals.map((p) => ({ ...p, selected: p.id === cur }))];
    if (cur && !gmPortals.some((p) => p.id === cur)) out.push({ id: cur, label: L("NEONHOME.Dive.Portal.ChoiceGone"), selected: true });
    return out;
  };
  const offerRow = (o) => ({
    id: o.id, label: o.label, text: o.text, price: o.price || "", passkey: o.passkey, floor: o.floor,
    kinds: OFFER_KINDS.map((k) => ({ key: k, label: L(`NEONHOME.Dive.Board.Offer.${k}`), selected: k === o.kind })),
    archs: archChoices(o.arch), shards: shardChoices(o.shard), taken: o.taken.map((t) => t.name).join(", "),
    portals: portalChoices(o.portal ?? "")
  });
  return {
    theme: b.theme,
    passkey: b.passkey,
    accesses: FIND_KEYS.map((k) => ({ key: k, label: `${L(`NEONHOME.Dive.Board.Access.${k}`)} (DV${FIND_DV[k]})`, selected: k === b.access })),
    bands: BANDS.map((n) => ({ value: n, label: L(`NEONHOME.Dive.Band.${n}`), selected: n === b.band })),
    regulars: [...b.regulars, { id: "", name: "", line: "", iface: 4 }],
    offers: [...b.offers.map(offerRow), offerRow({ id: "", kind: "rumor", label: "", text: "", price: 0, arch: "", passkey: "", floor: "", shard: "", portal: "", taken: [] })],
    hasPortals: gmPortals.length > 0
  };
}

/** The portals open into an architecture, for the GM: whose, where, the key, and for the GM's own the runners' switch. */
function portalRows(arch) {
  return DiveOps.portals(arch.uuid).filter((x) => floorOf(arch, x.floor)).map((x) => {
    const f = floorOf(arch, x.floor);
    return {
      passkey: x.passkey, id: x.id ?? "", gm: !!x.gm, close: !!x.close,
      floor: `${f.depth}${f.branch.toUpperCase()}`,
      who: x.gm ? (x.label || L("NEONHOME.Dive.Portal.gmBy")) : x.owner ? L("NEONHOME.Dive.Portal.byRunner", { name: x.by }) : L("NEONHOME.Dive.Portal.byBoard", { board: x.by })
    };
  });
}

/** Where a runner is in a Data Fortress, said for the HUD ("" when it's in none). */
function placeText(p) {
  if (!p) return "";
  return p.floor === null ? L("NEONHOME.Dive.Fortress.PlaceDoor", { n: p.arch, of: p.archs }) : L("NEONHOME.Dive.Fortress.Place", { n: p.arch, of: p.archs, floor: p.floor, floors: p.floors });
}

/** One floor as the map shows it: to the runner, only what they've seen or mapped; to the GM, everything. */
function floorView(f, { dive, gm, here, runners = [], arch, actor = null }) {
  const seen = gm || dive?.seen.includes(f.key);
  const mapped = !seen && dive?.mapped.includes(f.key);
  const st = dive?.floors?.[f.key] ?? {};
  const ice = (st.ice ?? f.ice.map((id) => ({ id, rez: BLACK_ICE[id].rez, derezzed: false, active: false }))).map((i, n) => ({
    n, name: BLACK_ICE[i.id].name, rez: i.rez, max: BLACK_ICE[i.id].rez, pct: Math.round((i.rez / BLACK_ICE[i.id].rez) * 100), derezzed: i.derezzed, active: i.active
  }));
  // a Control Node: the security it runs (Neon Combat Manager). The GM and whoever holds it see what; a runner who has only found it, how many.
  const linked = f.kind === "node" && (seen || mapped) ? devicesOn(arch.uuid, f.key, actor) : [];
  const knows = gm || !!st.controlled;
  // a File: its data shard, named once it's been Eye-Dee'd
  const file = f.kind === "file" && (gm || st.eyed) ? DiveOps.fileOf(f) : null;
  // a Data Cache: sealed, cracked, or emptied (by anyone: that's kept on the architecture)
  const opened = f.kind === "cache" && (!!arch.opened?.[f.key] || !!st.taken);
  const placed = f.kind === "cache" && gm ? itemAt(f.shard) : null;
  const cache = f.kind === "cache" && seen ? {
    dv: cacheDv(arch, f), opened, cracked: !!st.eyed, canTake: !!st.eyed && !opened,
    what: gm || st.taken ? arch.opened?.[f.key]?.what ?? "" : "", by: gm ? arch.opened?.[f.key]?.by ?? "" : "",
    placed: placed ? placed.name : ""
  } : null;
  const done = opened || (f.kind === "password" && st.breached) || (f.kind === "file" && st.eyed) || (f.kind === "node" && st.controlled) || (f.kind === "ice" && (st.passed || (st.ice ?? []).length && st.ice.every((i) => i.derezzed)));
  return {
    key: f.key,
    from: f.from ?? "",
    branch: f.branch.toUpperCase(),
    depth: f.depth,
    kind: seen || mapped ? f.kind : "unknown",
    icon: seen || mapped ? (opened && seen ? "fa-solid fa-box-open" : KIND_ICON[f.kind]) : "fa-solid fa-question",
    label: seen ? (f.label || L(`NEONHOME.Dive.Kind.${f.kind}`)) : mapped ? L(`NEONHOME.Dive.Kind.${f.kind}`) : L("NEONHOME.Dive.Unknown"),
    dv: cache ? cache.dv : seen && f.dv !== null && f.kind !== "ice" ? f.dv : null,
    cache,
    ice: seen && f.kind === "ice" ? ice : [],
    done,
    here: here === f.key,
    virus: gm && arch.virus === f.key,
    // the GM: its root node (the bottom-most Control Node: a Virus there, held, keeps the runner's nodes), and who holds it after Jacking Out
    rootNode: gm && rootNode(arch)?.key === f.key,
    heldBy: gm && f.kind === "node" ? (HeldOps.rows(arch).find((r) => r.floor === f.key)?.who ?? "") : "",
    access: gm && f.access,
    demon: gm && arch.demon?.at === f.key,
    // the GM: the Watchers who sit on this floor (an off-duty one in brackets)
    watchers: gm ? (arch.watchers ?? []).filter((w) => w.at === f.key).map((w) => `${w.name}${w.sysadmin ? ` (${L("NEONHOME.Dive.Watch.SysadminCol")})` : ""}${w.duty ? "" : ` [${L("NEONHOME.Dive.Watch.OffDutyTag")}]`}`).join(", ") : "",
    runners,
    note: gm ? f.note : "",
    devices: knows ? linked : [],
    deviceCount: knows ? 0 : linked.length,
    controlled: !!st.controlled,
    file: file ? { name: file.name, img: file.img, taken: !!st.taken, canTake: !!st.eyed && !st.taken } : null
  };
}

/** The map: floors laid out by branch (columns) and depth (rows); a runner sees what they've found and the doors right below them. */
function mapOf(arch, dive, gm, runnersAt = {}, actor = null) {
  const visible = arch.floors.filter((f) => gm || dive?.seen.includes(f.key) || dive?.mapped.includes(f.key) || below(arch, dive?.at ?? null).some((b) => b.key === f.key));
  const branches = [...new Set(visible.map((f) => f.branch))].sort();
  const rows = deepest({ floors: visible });
  return {
    columns: branches.length,
    rows: Array.from({ length: rows }, (_, i) => ({
      depth: i + 1,
      cells: branches.map((b) => {
        const f = visible.find((x) => x.branch === b && x.depth === i + 1);
        return f ? floorView(f, { dive, gm, here: dive?.at, runners: runnersAt[f.key] ?? [], arch, actor }) : null;
      })
    }))
  };
}

/** eb, as the book writes it: "10,000eb". */
const eb = (n) => `${Number(n || 0).toLocaleString("en-US")}eb`;

/** What an architecture costs, said line by line for the GM (a part nobody can price is named, not summed). */
function costView(arch) {
  const c = archCost(arch);
  const what = (l) => {
    switch (l.part) {
      case "size": return L("NEONHOME.Dive.Cost.size", { floors: l.key });
      case "ice": return BLACK_ICE[l.key]?.name ?? l.key;
      case "demon": return DEMONS[l.key]?.name ?? l.key;
      default: return l.key === "" ? L(`NEONHOME.Dive.Kind.${l.part}`) : `${L(`NEONHOME.Dive.Kind.${l.part}`)} DV${l.key}`;
    }
  };
  return {
    total: eb(c.total),
    times: eb(c.total * FORTRESS_TIMES),
    unpriced: c.unpriced,
    lines: c.lines.map((l) => ({ what: what(l), count: l.count, unit: l.each === null ? "" : eb(l.each), sum: l.eb === null ? "" : eb(l.eb), priced: l.eb !== null }))
  };
}

/**
 * The Data Fortresses an architecture is part of, as the GM's fortress view draws them: a tree
 * from each top, rows of architectures joined by their links, the totals against the limits, the
 * root, and the cost (each architecture ten times its price alone). One that's in none is shown
 * on its own, as the top of a fortress still to build.
 */
function fortressViews(arch, items, archOf) {
  const all = Object.values(archOf).filter(Boolean);
  const get = (u) => archOf[u] ?? DiveOps.arch(itemAt(u));
  const tops = fortressRoots(arch.uuid, all);
  const choices = items.filter((i) => archOf[i.uuid] && archOf[i.uuid].kind !== "board");
  return (tops.length ? tops : [arch]).map((top) => {
    const tree = fortressTree(top, get);
    const cost = fortressCost(tree.nodes.map((n) => n.arch));
    const name = (u) => get(u)?.name ?? "?";
    const nodes = tree.nodes.map((n) => {
      const c = cost.members.find((m) => m.uuid === n.uuid);
      return {
        uuid: n.uuid,
        title: n.arch.name,
        span: L("NEONHOME.Dive.Fortress.Span", { from: n.start + 1, to: n.end }),
        own: L("NEONHOME.Dive.Fortress.Own", { n: n.own }),
        difficulty: L(`NEONHOME.Dive.Difficulty.${n.arch.difficulty}`),
        dv: DIFFICULTIES[n.arch.difficulty].dv,
        demon: n.arch.demon ? DEMONS[n.arch.demon.type].name : "",
        // its Watchers on duty, and its sysadmin
        watchers: (n.arch.watchers ?? []).filter((w) => w.duty).length ? L("NEONHOME.Dive.Watch.NodeWatchers", { n: n.arch.watchers.filter((w) => w.duty).length }) : "",
        sysadmin: (n.arch.watchers ?? []).find((w) => w.sysadmin)?.name ?? "",
        isRoot: n.root,
        isTop: n.uuid === tree.top,
        current: n.uuid === arch.uuid,
        alone: eb(c.alone),
        times: eb(c.eb),
        unpriced: c.unpriced,
        from: n.parents.join(" "),
        parents: n.parents.map((u) => ({ uuid: u, label: L("NEONHOME.Dive.Fortress.UnlinkFrom", { arch: name(u) }) })),
        missing: n.missing.map((u) => ({ uuid: u })),
        attach: choices.filter((i) => i.uuid !== n.uuid && !n.below.includes(i.uuid)).map((i) => ({ uuid: i.uuid, label: i.name }))
      };
    });
    const at = (u) => nodes.find((x) => x.uuid === u);
    return {
      top: tree.top,
      lone: tree.nodes.length < 2,
      rows: tree.rows.map((r) => ({ cols: r.length, nodes: r.map((n) => at(n.uuid)) })),
      archs: tree.archs, maxArchs: FORTRESS.max, floors: tree.floors, maxFloors: FORTRESS.floors,
      overArchs: tree.archs > FORTRESS.max, overFloors: tree.floors > FORTRESS.floors,
      problem: tree.error ? L(`NEONHOME.Dive.Fortress.${tree.error}`, { n: tree.archs, floors: tree.floors }) : "",
      rootNames: tree.root.map(name).join(", "),
      // the overseer, on the top: a Watcher in every architecture of it
      overseer: tree.nodes.length > 1 && top.overseer ? { name: top.overseer.name, iface: top.overseer.iface, duty: top.overseer.duty } : null,
      // the Control Nodes kept after Jack Out across it, and the overseer who'd roll to take them back
      held: tree.nodes.length > 1 ? HeldOps.fortressRows(top, get) : [],
      heldRoller: tree.nodes.length > 1 ? HeldOps.overseer(top)?.name ?? "" : "",
      total: eb(cost.total),
      unpriced: cost.unpriced
    };
  });
}

/**
 * An architecture's Watchers as the Architect edits them (a blank row to add one), and its
 * overseer: editable on the top of a Data Fortress, said (with whose it is) on a member below.
 */
function watchEdit(arch, archOf) {
  const all = Object.values(archOf).filter(Boolean);
  const floors = (cur) => arch.floors.map((f) => ({ key: f.key, label: `${f.depth}${f.branch.toUpperCase()} · ${f.label || L(`NEONHOME.Dive.Kind.${f.kind}`)}${f.key === arch.virus ? ` · ${L("NEONHOME.Dive.Watch.BottomFloor")}` : ""}`, selected: f.key === cur }));
  // the Programs it runs, from those a Watcher can (Item Compendium, Programs); the actor it can be played from
  const programs = (cur = []) => NET_PROGRAM_KEYS.map((k) => ({ key: k, label: `${NET_PROGRAMS[k].name} (${L(`NEONHOME.Dive.Watch.Cls.${NET_PROGRAMS[k].cls}`)})`, selected: cur.includes(k) }));
  const people = (game.actors?.filter?.((a) => ["character", "mook"].includes(a.type)) ?? []).sort((a, b) => a.name.localeCompare(b.name));
  const actors = (cur = "") => [{ uuid: "", name: L("NEONHOME.Dive.Watch.NoActor"), selected: !cur }, ...people.map((a) => ({ uuid: a.uuid, name: a.name, selected: a.uuid === cur }))];
  // how it's faring: its HP now (an actor-linked one's from its actor), out of the NET, and the button to bring it back
  const state = (w, key, kind) => {
    const b = DiveOps._body({ ...w, key, kind });
    return { key, hpNow: b.hp.value, hpMax: b.hp.max, out: b.out, linkedName: b.linkedName, home: arch.uuid };
  };
  const row = (w) => ({ id: w.id, name: w.name, iface: w.iface, cloak: w.cloak, pathfinder: w.pathfinder, duty: w.duty, sysadmin: w.sysadmin, floors: floors(w.at ?? arch.virus), hp: w.hp?.max ?? 20, programs: programs(w.programs), actors: actors(w.actor), ...(w.id ? state(w, `w:${w.id}`, "watcher") : {}) });
  const top = fortressRoots(arch.uuid, all).some((t) => t.uuid === arch.uuid);
  const others = watchersOf(arch, all, { offDuty: true, out: true }).filter((w) => w.kind === "overseer" && w.top !== arch.uuid);
  const o = arch.overseer;
  return {
    rows: [...arch.watchers.map(row), { ...row({ id: "", name: "", iface: 4, cloak: 0, pathfinder: 0, duty: true, sysadmin: false, at: arch.virus, hp: { max: 20 }, programs: [], actor: "" }), isNew: true }],
    noSysadmin: !arch.watchers.some((w) => w.sysadmin),
    isTop: top,
    overseer: o ? { ...o, hp: o.hp.max, programs: programs(o.programs), actors: actors(o.actor), ...state(o, `o:${arch.uuid}`, "overseer") }
      : { name: "", iface: 6, cloak: 0, pathfinder: 0, duty: true, hp: 30, programs: programs(), actors: actors() },
    from: others.map((x) => L("NEONHOME.Dive.Watch.OverseerFrom", { fortress: x.topName, name: x.name }))
  };
}

export const Dive = {
  id: "dive",
  // its own window (DiveApp), not a tab of the home
  standalone: true,
  icon: "fa-solid fa-network-wired",
  label: "NEONHOME.Dive.Title",
  template: `${TEMPLATE_PATH}/dive.hbs`,
  available: () => Settings.get("deckTab") !== false,

  async prepare(app, actor) {
    const gm = game.user.isGM;
    const ui = (app.uiState.dive ??= { mode: "run", arch: null, target: 0, draft: null });
    if (!gm) ui.mode = "run";
    const items = DiveOps.architectures();
    const dive = DiveOps.dive(actor);
    const rigs = DiveOps.rigs(actor);
    if (!rigs.some((r) => r.id === ui.rig)) ui.rig = (rigs.find((r) => r.key === "chromeSurfer") ?? rigs[0])?.id ?? null;
    // where a runner can go: the architectures they can see, and the ones they hold an address for
    const addresses = DiveOps.addresses(actor);
    const archOf = Object.fromEntries(items.map((i) => [i.uuid, DiveOps.arch(i)]));
    const tagOf = (uuid) => {
      const a = archOf[uuid];
      const door = a ? DiveOps.door(a) : null;
      const known = addresses.find((x) => x.arch === uuid);
      const tags = [
        a?.kind === "board" ? L("NEONHOME.Dive.Board.Tag") : "",
        // under a fortress's top, or a portal the only way in: an address doesn't come into it
        door ? L(`NEONHOME.Dive.Door.tag.${door.why}`) : known ? L("NEONHOME.Dive.Address.tag") : a && DiveOps.needsAddress(a) ? L("NEONHOME.Dive.Address.private") : "",
        known?.passkey ? L("NEONHOME.Dive.Address.keyTag") : ""
      ].filter(Boolean);
      return tags.length ? ` (${tags.join(", ")})` : "";
    };
    const base = {
      gm,
      mode: ui.mode,
      architect: ui.mode === "architect",
      actorName: actor.name,
      archs: [
        ...items.map((i) => ({ uuid: i.uuid, id: i.id, name: i.name, selected: ui.arch === i.uuid, board: archOf[i.uuid]?.kind === "board", tag: tagOf(i.uuid) })),
        ...addresses.filter((x) => !archOf[x.arch]).map((x) => ({ uuid: x.arch, id: "", name: x.name || "?", selected: ui.arch === x.arch, board: false, tag: ` (${[L("NEONHOME.Dive.Address.tag"), x.passkey ? L("NEONHOME.Dive.Address.keyTag") : ""].filter(Boolean).join(", ")})` }))
      ],
      addresses: addresses.map((x) => ({ arch: x.arch, name: x.name || archOf[x.arch]?.name || "?", from: x.from, passkey: x.passkey })),
      canFind: items.some((i) => archOf[i.uuid]?.kind === "board"),
      rigs: rigs.map((r) => rigOption(r, ui.rig)),
      bands: [{ value: "", label: L("NEONHOME.Dive.Band.site"), selected: (ui.band ?? "") === "" }, ...BANDS.map((b) => ({ value: String(b), label: L(`NEONHOME.Dive.Band.${b}`), selected: String(ui.band) === String(b) }))],
      difficulties: DIFFICULTY_KEYS.map((k) => ({ key: k, label: `${L(`NEONHOME.Dive.Difficulty.${k}`)} (DV${DIFFICULTIES[k].dv})`, selected: (ui.difficulty ?? "standard") === k })),
      demons: [{ key: "", label: L("NEONHOME.Dive.NoDemon") }, ...Object.entries(DEMONS).map(([k, d]) => ({ key: k, label: d.name, selected: ui.demon === k }))]
    };

    // ---------------- the GM's architect ----------------
    if (ui.mode === "architect") {
      const item = items.find((i) => i.uuid === ui.arch) ?? null;
      const arch = item ? DiveOps.arch(item) : null;
      // who's diving it now
      const runnersAt = {};
      const runners = [];
      for (const a of game.actors.filter((x) => x.type === "character")) {
        const d = DiveOps.dive(a);
        if (!d || !arch || d.arch !== arch.uuid) continue;
        const f = floorOf(arch, d.at);
        runners.push({ id: a.id, name: a.name, img: a.img, at: f ? `${f.depth}${f.branch.toUpperCase()}` : "", stealth: L(`NEONHOME.Dive.Stealth.${d.stealth}`) });
        if (d.at) (runnersAt[d.at] ??= []).push({ name: a.name, img: a.img });
      }
      return {
        dive: {
          ...base,
          arch: arch ? {
            uuid: arch.uuid, name: arch.name, difficulty: L(`NEONHOME.Dive.Difficulty.${arch.difficulty}`), dv: DIFFICULTIES[arch.difficulty].dv,
            demon: arch.demon ? DEMONS[arch.demon.type].name : "", depth: deepest(arch), floors: arch.floors.length,
            branches: new Set(arch.floors.map((f) => f.branch)).size,
            // a Data Fortress: what's chained under it
            fortress: arch.below.length ? (() => {
              const f = fortress(arch, (u) => DiveOps.arch(fromUuidSync(u)));
              return L("NEONHOME.Dive.Fortress.Shape", { n: f.archs.length, floors: f.floors });
            })() : ""
          } : null,
          isBoard: arch?.kind === "board",
          board: arch?.kind === "board" ? boardView(arch, null, true) : null,
          boardEdit: arch?.kind === "board" ? boardEdit(arch, items) : null,
          isPrivate: !!arch?.private,
          // how a runner gets in: a lower architecture of a fortress, or one only a portal reaches
          portalOnly: !!arch?.portalOnly,
          door: arch && arch.kind !== "board" ? (() => {
            const d = DiveOps.door(arch);
            return d?.why === "fortress" ? L("NEONHOME.Dive.Door.privateHint", { top: d.tops.map((t) => t.name).join(" / ") || "?" }) : "";
          })() : "",
          // the portals open into it (the GM's own, the runners', keys sold on a board), and the GM's knife
          portals: arch && arch.kind !== "board" ? portalRows(arch) : [],
          portalFloors: arch && arch.kind !== "board" ? arch.floors.map((f) => ({ key: f.key, label: `${f.depth}${f.branch.toUpperCase()} · ${f.label || L(`NEONHOME.Dive.Kind.${f.kind}`)}${f.key === arch.virus ? ` · ${L("NEONHOME.Dive.Portal.bottom")}` : ""}`, selected: f.key === arch.virus })) : [],
          closedKeys: arch && arch.kind !== "board" ? arch.closed.map((c) => c.passkey).join(", ") : "",
          // who holds its address, to give or take back
          knowers: arch ? game.actors.filter((x) => x.type === "character" && x.hasPlayerOwner !== false).map((x) => ({ id: x.id, name: x.name, has: DiveOps.addresses(x).some((k) => k.arch === arch.uuid) })) : [],
          // the Data Caches emptied so far
          opened: arch ? Object.entries(arch.opened).map(([key, o]) => ({ key, floor: `${floorOf(arch, key)?.depth ?? "?"}${(floorOf(arch, key)?.branch ?? "").toUpperCase()}`, by: o.by, what: o.what })) : [],
          // the Data Fortress view, the cost, and the fortress generator's picks
          fortView: !!arch && arch.kind !== "board" && ui.view === "fortress",
          fortresses: arch && arch.kind !== "board" && ui.view === "fortress" ? fortressViews(arch, items, archOf) : [],
          cost: arch && arch.kind !== "board" ? costView(arch) : null,
          // its Watchers and sysadmin, and the fortress's overseer
          watch: arch && arch.kind !== "board" ? watchEdit(arch, archOf) : null,
          // the Control Nodes kept after Jack Out here, and who'd roll to take them back
          held: arch && arch.kind !== "board" ? (() => {
            const rollers = HeldOps.rollers(arch);
            return { rows: HeldOps.rows(arch), rollers, sysadmin: HeldOps.sysadmin(arch), root: rootNode(arch) ? `${rootNode(arch).depth}${rootNode(arch).branch.toUpperCase()}` : "" };
          })() : null,
          fortCounts: [2, 3, 4, 5, 6].map((n) => ({ value: n, selected: n === (Number(ui.fortCount) || 3) })),
          fortShapes: FORTRESS_SHAPES.map((k) => ({ key: k, label: L(`NEONHOME.Dive.Fortress.Shapes.${k}`), selected: k === (ui.fortShape ?? "chain") })),
          belows: arch ? items.filter((i) => i.uuid !== arch.uuid && archOf[i.uuid]?.kind !== "board").map((i) => ({ uuid: i.uuid, name: i.name, selected: arch.below.includes(i.uuid) })) : [],
          map: arch && arch.kind !== "board" ? mapOf(arch, null, true, runnersAt) : null,
          rows: arch ? arch.floors.map((f) => ({
            key: f.key, branch: f.branch.toUpperCase(), depth: f.depth, dv: f.dv ?? "", ice: f.ice.join(", "), label: f.label, note: f.note,
            // a File's data shard; a Data Cache's, in place of the Paydata roll (and its DV, blank: the architecture's)
            isFile: f.kind === "file" || f.kind === "cache", isCache: f.kind === "cache", dvHint: f.kind === "cache" ? DIFFICULTIES[arch.difficulty].dv : "",
            shards: shardChoices(f.shard), access: f.access,
            kinds: FLOOR_KINDS.map((k) => ({ key: k, label: L(`NEONHOME.Dive.Kind.${k}`), selected: k === f.kind }))
          })) : [],
          iceList: ICE_IDS.join(", "),
          runners
        }
      };
    }

    // ---------------- the runner ----------------
    const { deck, rank } = CPR.netrunning(actor);
    // the Control Nodes still theirs from a dive before (kept by a Virus), and the security on each
    const held = HeldOps.mine(actor, devicesOn);
    if (!dive) return { dive: { ...base, out: true, hasDeck: !!deck, iface: rank, held } };
    const arch = await DiveOps._arch(dive).catch(() => null);
    if (!arch) return { dive: { ...base, out: true, lost: true, hasDeck: !!deck, iface: rank } };
    const here = floorOf(arch, dive.at);
    const st = here ? dive.floors[here.key] ?? {} : {};
    const hereView = here ? floorView(here, { dive, gm, here: dive.at, arch, actor }) : null;
    const programs = DiveOps.programs(actor).map((p) => {
      const rez = p.system?.rez ?? {};
      const max = Number(rez.max) || Number(rez.value) || 0;
      return {
        id: p.id, name: p.name, img: p.img, rezzed: !!p.system?.isRezzed, cls: L(`CPR.global.programClass.${{ antipersonnelattacker: "antiPersonnelAttacker", antiprogramattacker: "antiProgramAttacker" }[p.system?.class] ?? p.system?.class ?? "booster"}`),
        atk: Number(p.system?.atk) || 0, def: Number(p.system?.def) || 0, rez: Number(rez.value) || 0, max, pct: max ? Math.round(((Number(rez.value) || 0) / max) * 100) : 0,
        canAttack: !!p.system?.isRezzed && (Number(p.system?.atk) > 0 || /attacker|blackice/.test(p.system?.class ?? ""))
      };
    });
    const targets = [
      ...(hereView?.ice ?? []).filter((i) => !i.derezzed).map((i) => ({ value: String(i.n), label: i.name, selected: String(ui.target) === String(i.n) })),
      ...(dive.demon && !dive.demon.derezzed ? [{ value: "demon", label: DEMONS[arch.demon.type].name, selected: ui.target === "demon" }] : [])
    ];
    const hp = CPR.hp(actor);
    const clock = DiveOps.clock(actor, dive);
    const gear = DiveOps.gear(actor);
    const special = RIGS[dive.rig.kind] ?? {};
    const mine = DiveOps.portals(arch.uuid);
    const crew = PortalOps.crew(actor).map((a) => ({ id: a.id, name: a.name }));
    const behind = PortalOps.behind(actor, dive);
    const deeper = await DiveOps.deeper(actor);
    const downs = below(arch, dive.at).map((f) => ({ key: f.key, label: dive.seen.includes(f.key) || dive.mapped.includes(f.key) ? `${L("NEONHOME.Dive.Floor", { n: f.depth })} ${f.branch.toUpperCase()} · ${L(`NEONHOME.Dive.Kind.${f.kind}`)}` : `${L("NEONHOME.Dive.Floor", { n: f.depth })} ${f.branch.toUpperCase()}` }));
    const blocked = here ? DiveOps.blocks(dive, here) : false;
    const onBoard = arch.kind === "board";
    const boardTargets = onBoard ? (await BoardOps.targets(actor)).map((t) => ({ ...t, selected: ui.boardTarget === t.value })) : [];
    // Watchers: what the runner knows of them (only those met), and for the GM every one here
    const watchAll = onBoard ? [] : DiveOps._watchers(dive, arch, { offDuty: true, out: true });
    const knownHere = onBoard ? null : DiveOps._knownIn(dive, arch);
    const nameOf = (w) => {
      const live = watchAll.find((x) => x.key === w.key);
      return DiveOps._watcherName(live ?? { ...w, sysadmin: false });
    };
    const seenKeys = dive.seenBy.map((w) => w.key);
    const watchView = onBoard ? null : {
      reach: dive.stealth === "seen" ? L(`NEONHOME.Dive.Watch.Reach.${knownHere ? "fortress" : "arch"}`) : "",
      reachHint: knownHere ? L("NEONHOME.Dive.Watch.ReachHint.fortress", { who: knownHere.by, fortress: knownHere.name }) : L("NEONHOME.Dive.Watch.ReachHint.arch"),
      fortress: !!knownHere,
      seenBy: dive.seenBy.map(nameOf).join(", "),
      passed: dive.met.filter((k) => !seenKeys.includes(k)).map((k) => watchAll.find((x) => x.key === k)).filter(Boolean).map(nameOf).join(", ")
    };
    const gmWatchers = gm ? watchAll.filter((w) => w.kind !== "demon").map((w) => ({
      key: w.key,
      name: DiveOps._watcherName(w),
      where: w.at ? L("NEONHOME.Dive.Watch.FloorAt", { floor: `${floorOf(arch, w.at)?.depth ?? "?"}${(floorOf(arch, w.at)?.branch ?? "").toUpperCase()}` }) : L("NEONHOME.Dive.Watch.Everywhere"),
      stats: `${L("NEONHOME.Deck.Interface")} ${w.iface} · ${L("NEONHOME.Dive.Watch.CloakCol")}${w.cloak} · ${L("NEONHOME.Dive.Watch.PathfinderCol")}${w.pathfinder}`,
      duty: w.duty,
      seen: seenKeys.includes(w.key),
      passed: dive.met.includes(w.key) && !seenKeys.includes(w.key),
      searched: dive.turn.searched.includes(w.key),
      // its body, how it's faring, and its NET Actions this Turn (see DiveOps.watcherBudget)
      hp: `${w.hp.value}/${w.hp.max}`,
      out: w.out,
      home: w.home,
      linked: w.linkedName,
      programs: w.programs.map((k) => NET_PROGRAMS[k].name).join(", "),
      budget: (() => {
        const b = DiveOps.watcherBudget(dive, w);
        return L("NEONHOME.Dive.Watch.Budget", { used: b.used, total: b.total });
      })(),
      attacks: w.kit.attackers.map((k) => ({ key: k, name: NET_PROGRAMS[k].name, ran: DiveOps.watcherBudget(dive, w).ran.includes(k) }))
    })) : [];
    // the Watchers the runner knows of here (met, seen by, face to face; none they haven't), where
    // each sits, whether it's out, and what they can do to it: on their floor (the overseer: any),
    // a Zap, or a Rezzed Anti-Personnel Attacker of theirs
    const hitters = DiveOps.programs(actor).filter((p) => p.system?.isRezzed && /antipersonnel/i.test(p.system?.class ?? "")).map((p) => ({ id: p.id, name: p.name }));
    const knownWatchers = watchAll.filter((w) => w.kind !== "demon" && w.duty && DiveOps._knows(dive, w)).map((w) => {
      const near = !w.at || w.at === dive.at;
      return {
        key: w.key,
        name: DiveOps._watcherName(w),
        where: w.at ? L("NEONHOME.Dive.Watch.FloorAt", { floor: `${floorOf(arch, w.at)?.depth ?? "?"}${(floorOf(arch, w.at)?.branch ?? "").toUpperCase()}` }) : L("NEONHOME.Dive.Watch.Everywhere"),
        out: w.out,
        can: near && !w.out,
        attacks: near && !w.out ? hitters : [],
        why: w.out ? "" : near ? "" : L("NEONHOME.Dive.Watch.NotNear")
      };
    });
    const deeperKnown = deeper.map((a) => DiveOps._knownIn(dive, a));
    return {
      dive: {
        ...base,
        out: false,
        // a Bulletin Board: its own screen in place of the floors
        onBoard,
        board: onBoard ? boardView(arch, actor, gm) : null,
        boardTargets,
        name: arch.name,
        difficulty: arch.kind === "board" ? L("NEONHOME.Dive.Board.Tag") : L(`NEONHOME.Dive.Difficulty.${arch.difficulty}`),
        iface: DiveOps.iface(actor, dive),
        ifaceFull: rank,
        pips: Array.from({ length: Math.max(dive.turn.total, dive.turn.used) }, (_, i) => ({ used: i < dive.turn.used })),
        left: Math.max(0, dive.turn.total - dive.turn.used),
        stealth: dive.stealth,
        stealthLabel: L(`NEONHOME.Dive.Stealth.${dive.stealth}`),
        rig: dive.rig.kind ? dive.rig.name : L("NEONHOME.Dive.NoRigShort"),
        rigSpecial: dive.rig.kind ? L(`NEONHOME.Dive.Special.${dive.rig.kind}`) : "",
        rigStats: dive.rig.kind ? L("NEONHOME.Dive.RigStats", { range: dive.rig.range, slots: special.slots ?? 0, decks: special.decks ?? 1 }) + (special.mobile ? ` · ${L("NEONHOME.Dive.RigMobile")}` : "") : "",
        // Dive Time: the Round, the Rounds of safe time and of downtime left, and the last of each
        round: dive.round,
        safe: special.noBurnout || clock.safe === null ? L("NEONHOME.Dive.Indefinite") : clock.burning ? L("NEONHOME.Dive.BurningOut") : clock.lastSafe ? L("NEONHOME.Dive.LastSafeShort") : L("NEONHOME.Dive.SafeLeft", { n: clock.safe }),
        safeTime: clock.safe === null || clock.burning ? "" : formatMinutes(clock.safe * DIVE_ROUND_MINUTES),
        burning: clock.burning && !special.noBurnout,
        lastSafe: clock.lastSafe,
        live: dive.live,
        timed: clock.timed,
        downtime: dive.live ? L("NEONHOME.Dive.DowntimeLive") : clock.timed ? L("NEONHOME.Dive.SafeLeft", { n: clock.downtime }) : L("NEONHOME.Dive.DowntimeUntimed"),
        lastDowntime: clock.lastDowntime,
        // The Wider NET
        band: dive.band === null ? L("NEONHOME.Dive.Band.site") : L("NEONHOME.Dive.BandShort", { n: dive.band }),
        remote: dive.band !== null,
        pullNote: dive.band ? L("NEONHOME.Dive.PullHud", { pull: dive.pull, noise: dive.band }) : "",
        gear: ["link", "pro", "uplink", "hydra", "hyperfocus", "biolock", "biomon"].filter((k) => gear[k] && !(k === "link" && gear.pro) && !(k === "pro" && gear.uplink)).map((k) => L(`NEONHOME.Dive.Gear.${k}`)),
        ghost: dive.ghost,
        // a Data Fortress: how deep in, and the ways on down
        fortress: placeText(DiveOps.place(dive, arch)),
        deeper: deeper.map((a) => ({ uuid: a.uuid, label: L("NEONHOME.Dive.Fortress.Down", { arch: a.name }) })),
        // the overseer already knows them below: no Quiet Jack In is offered, and the screen says why
        deeperQuiet: deeperKnown.some((k) => !k),
        downKnown: deeperKnown.find(Boolean) ? L("NEONHOME.Dive.Watch.DownKnown", { who: deeperKnown.find(Boolean).by, fortress: deeperKnown.find(Boolean).name }) : "",
        watch: watchView,
        gmWatchers,
        knownWatchers,
        ascend: !here && dive.above.length ? L("NEONHOME.Dive.Fortress.Up", { arch: dive.above.at(-1).name }) : "",
        // portals: the runner's own into this place, and someone else's to read
        portals: mine.filter((x) => x.owner === actor.id).map((x) => ({ passkey: x.passkey, text: L("NEONHOME.Dive.PortalLine", { arch: arch.name, floor: floorOf(arch, x.floor)?.depth ?? "?", passkey: x.passkey }) })),
        // the relay: a passkey of theirs handed on, and the portal they came in through closed behind them
        crew,
        behind: dive.came && !dive.came.closed ? {
          floor: (() => {
            const a = dive.came.arch === arch.uuid ? arch : DiveOps.arch(fromUuidSync(dive.came.arch)) ?? [...dive.above, ...dive.visited].find((l) => l.arch === dive.came.arch)?.layout;
            return a ? floorOf(a, dive.came.floor)?.depth ?? "?" : "?";
          })(),
          open: !!behind,
          can: PortalOps.closable(behind),
          why: !behind ? L("NEONHOME.Dive.Portal.gone") : PortalOps.closable(behind) ? "" : L(`NEONHOME.Dive.Portal.cant.${behind.gm ? "gm" : "board"}`)
        } : null,
        closedBehind: !!dive.came?.closed,
        canInscribe: !!here && (gm || here.access || here.key === arch.virus),
        canReadPortal: mine.some((x) => x.owner !== actor.id && floorOf(arch, x.floor) && (special.wayfinder || x.floor === dive.at)),
        trackable: DiveOps.trackable(actor).map((a) => ({ id: a.id, name: a.name })),
        tracks: DiveOps.tracks(actor).map((t) => ({ name: t.name, kept: t.until === null })),
        spareDecks: special.deckSwitch || gm ? DiveOps.spareDecks(actor).map((i) => ({ id: i.id, label: L("NEONHOME.Dive.SwitchDeck", { deck: i.name }) })) : [],
        hp: hp.value, hpMax: hp.max, hpPct: hp.max ? Math.round((hp.value / hp.max) * 100) : 0,
        cloak: dive.cloak,
        virus: dive.virus,
        locked: dive.turn.locked,
        map: mapOf(arch, dive, false, {}, actor),
        here: hereView,
        atTop: !here,
        downs: blocked ? [] : downs,
        blocked: blocked ? L("NEONHOME.Dive.Blocked", { what: L(`NEONHOME.Dive.Kind.${here.kind}`) }) : "",
        up: here?.from ?? (here ? "" : null),
        canUp: !!here,
        can: {
          breach: here?.kind === "password" && !st.breached,
          eyedee: (here?.kind === "file" && !st.eyed) || (here?.kind === "cache" && !st.eyed && !hereView?.cache?.opened),
          control: here?.kind === "node" && !st.controlled,
          operate: here?.kind === "node" && !!st.controlled,
          slide: here?.kind === "ice" && (st.ice ?? []).some((i) => i.active && !i.derezzed) && !dive.turn.slid,
          virus: here?.key === arch.virus || (!!here && here.key === rootNode(arch)?.key && !!st.controlled),
          zap: targets.length > 0
        },
        targets,
        // standing in the root node: the Virus here also keeps their Control Nodes
        virusKeeps: !!here && here.key === rootNode(arch)?.key,
        programs,
        // the cameras the runner holds (Neon Combat Manager's security): a feed each
        feeds: feedsOf(actor),
        demon: dive.demon ? { name: DEMONS[arch.demon.type].name, rez: dive.demon.rez, max: DEMONS[arch.demon.type].rez, derezzed: dive.demon.derezzed } : null,
        log: [...dive.log].reverse().map((l) => l.text)
      }
    };
  },

  actions: {
    diveMode(event, target) {
      (this.uiState.dive ??= {}).mode = target.dataset.mode;
      this.render();
    },
    diveArch(event, target) {
      (this.uiState.dive ??= {}).arch = target.closest("[data-arch]")?.dataset.arch ?? null;
      this.render();
    },
    diveJackIn(event, target) {
      const ui = (this.uiState.dive ??= {});
      const root = target.closest(".nah-dive");
      const arch = root?.querySelector("[name=diveArch]")?.value ?? ui.arch;
      const rig = root?.querySelector("[name=diveRig]")?.value ?? ui.rig;
      const quiet = !!root?.querySelector("[name=diveQuiet]")?.checked;
      const live = !!root?.querySelector("[name=diveLive]")?.checked;
      const band = root?.querySelector("[name=diveBand]")?.value ?? "";
      const passkey = root?.querySelector("[name=divePasskey]")?.value ?? "";
      return this.act(() => DiveOps.jackIn(this.actor, arch, { rig, quiet, live, band: band === "" ? null : Number(band), passkey, event }));
    },
    diveMove(event, target) {
      return this.act(() => DiveOps.move(this.actor, target.dataset.key, { event }));
    },
    diveAct(event, target) {
      const ui = (this.uiState.dive ??= {});
      const root = target.closest(".nah-dive");
      const act = target.dataset.act;
      const tgt = root?.querySelector("[name=diveTarget]")?.value ?? ui.target;
      const text = root?.querySelector("[name=diveText]")?.value ?? "";
      const dv = root?.querySelector("[name=diveDv]")?.value ?? null;
      return this.act(() => DiveOps.act(this.actor, act, { event, target: tgt === "demon" ? "demon" : Number(tgt), text, dv, dir: target.dataset.dir ?? "up" }));
    },
    diveInscribe(event, target) {
      const dv = target.closest(".nah-dive")?.querySelector("[name=diveInscribeDv]")?.value ?? null;
      return this.act(() => (target.dataset.read === "1" ? DiveOps.readPortal(this.actor, { dv, event }) : DiveOps.inscribe(this.actor, { dv, event })));
    },
    // the relay: one of the runner's passkeys handed to a crewmate, and the portal they came in through closed behind them
    diveGive(event, target) {
      const row = target.closest("[data-passkey]");
      const to = row?.querySelector("[name=diveGiveTo]")?.value;
      return this.act(async () => {
        const res = await PortalOps.give(this.actor, row?.dataset.passkey, to);
        if (res?.ok) ui.notifications?.info?.(L("NEONHOME.Dive.Relay.sent", { name: res.target }));
      });
    },
    diveCloseBehind() {
      return this.act(async () => {
        const ok = await Compat.DialogV2.confirm({
          window: { title: L("NEONHOME.Dive.Portal.CloseBehind"), icon: "fa-solid fa-door-closed" },
          content: `<p>${L("NEONHOME.Dive.Portal.CloseBehindAsk")}</p>`,
          classes: ["neon-home-dialog"],
          rejectClose: false
        });
        if (ok) await PortalOps.closeBehind(this.actor);
      });
    },
    // the GM's portals: cut one, let runners close it or not, close any portal open into the architecture
    diveGmPortalCut(event, target) {
      const ui = (this.uiState.dive ??= {});
      const box = target.closest("[data-portal-cut]");
      const val = (n) => box?.querySelector(`[name=${n}]`)?.value ?? "";
      return this.act(async () => {
        const p = await PortalOps.cut(ui.arch, { floor: val("portalFloor"), passkey: val("portalKey"), label: val("portalLabel"), close: !!box?.querySelector("[name=portalClose]")?.checked });
        if (p) ui.flash = "saved";
      });
    },
    diveGmPortalSwitch(event, target) {
      const ui = (this.uiState.dive ??= {});
      return this.act(() => PortalOps.setClosable(ui.arch, target.dataset.id, target.dataset.on === "1"));
    },
    diveGmPortalClose(event, target) {
      const key = target.dataset.passkey;
      return this.act(async () => {
        const ok = await Compat.DialogV2.confirm({
          window: { title: L("NEONHOME.Dive.Portal.Close"), icon: "fa-solid fa-door-closed" },
          content: `<p>${L("NEONHOME.Dive.Portal.CloseAsk", { passkey: key })}</p>`,
          classes: ["neon-home-dialog"],
          rejectClose: false
        });
        if (ok) await DiveOps.closePortal(key, (this.uiState.dive ?? {}).arch ?? null);
      });
    },
    // the GM: the sysadmins take back Control Nodes kept after Jack Out (a Watcher's roll, or the override)
    diveHeldBack(event, target) {
      const ui = (this.uiState.dive ??= {});
      const box = target.closest("[data-held]");
      const by = box?.querySelector("[name=heldBy]")?.value ?? "";
      const scope = target.dataset.fortress ? { fortress: target.dataset.fortress } : { arch: target.dataset.arch || ui.arch, floor: target.dataset.floor || null };
      return this.act(() => HeldOps.takeBack(scope, { by, force: target.dataset.force === "1" }));
    },
    diveTrack(event, target) {
      const id = target.closest(".nah-dive")?.querySelector("[name=diveTrack]")?.value;
      return this.act(() => DiveOps.track(this.actor, id, { event }));
    },
    diveDescend(event, target) {
      const quiet = !!target.closest(".nah-dive")?.querySelector("[name=diveDownQuiet]")?.checked;
      return this.act(() => DiveOps.descend(this.actor, target.dataset.arch, { quiet, event }));
    },
    diveAscend() {
      return this.act(() => DiveOps.ascend(this.actor));
    },
    diveLive(event, target) {
      return this.act(() => DiveOps.setLive(this.actor, target.dataset.on === "1"));
    },
    diveSwitchDeck(event, target) {
      return this.act(() => DiveOps.switchDeck(this.actor, target.dataset.deck));
    },
    diveRez(event, target) {
      const id = target.closest("[data-program]")?.dataset.program;
      return this.act(() => DiveOps.rez(this.actor, id, target.dataset.on === "1"));
    },
    diveAttack(event, target) {
      const id = target.closest("[data-program]")?.dataset.program;
      // on a Bulletin Board: at whoever's picked there
      const foe = target.closest(".nah-dive")?.querySelector("[name=boardTarget]");
      if (foe) return this.act(() => BoardOps.attack(this.actor, foe.value, { program: id, event }));
      const tgt = target.closest(".nah-dive")?.querySelector("[name=diveTarget]")?.value ?? "0";
      return this.act(() => DiveOps.attack(this.actor, id, tgt === "demon" ? "demon" : Number(tgt), { event }));
    },
    diveTurn() {
      return this.act(() => DiveOps.newTurn(this.actor));
    },
    diveOut(event, target) {
      const unsafe = target.dataset.unsafe === "1";
      return this.act(async () => {
        const ok = await Compat.DialogV2.confirm({
          window: { title: L("NEONHOME.Dive.JackOut"), icon: "fa-solid fa-plug-circle-xmark" },
          content: `<p>${L(`NEONHOME.Dive.Ask.${unsafe ? "unsafe" : "safe"}`)}</p>`,
          classes: ["neon-home-dialog"],
          rejectClose: false
        });
        if (ok) await DiveOps.jackOut(this.actor, { unsafe });
      });
    },
    diveIce(event, target) {
      const key = target.dataset.key;
      const n = Number(target.dataset.n);
      return this.act(() => DiveOps.iceAttacks(this.actor, key, n));
    },
    diveDemon(event, target) {
      return this.act(() => DiveOps.demonActs(this.actor, target.dataset.what));
    },
    // the GM: one of the Watchers here (an architecture's own, or the fortress's overseer) searches or Zaps
    diveWatcher(event, target) {
      return this.act(() => DiveOps.watcherActs(this.actor, target.closest("[data-watcher]")?.dataset.watcher, target.dataset.what, { program: target.dataset.program ?? null }));
    },
    // the runner: a Zap, or a Rezzed Anti-Personnel Attacker, at a Watcher they know of
    diveWatcherHit(event, target) {
      return this.act(() => DiveOps.attackWatcher(this.actor, target.closest("[data-watcher]")?.dataset.watcher, { program: target.dataset.program || null, event }));
    },
    // the GM: a Watcher out of the NET brought back (from the runner's screen or the Architect)
    diveWatcherRevive(event, target) {
      const ui = (this.uiState.dive ??= {});
      return this.act(() => DiveOps.reviveWatcher(target.dataset.home || ui.arch, target.dataset.watcher || target.closest("[data-watcher]")?.dataset.watcher));
    },
    // the GM's Architect: the architecture's Watchers, and the overseer on a fortress's top
    diveWatchersSave(event, target) {
      const ui = (this.uiState.dive ??= {});
      const box = target.closest("[data-watch-edit]");
      return this.act(async () => {
        const item = await fromUuid(ui.arch);
        if (!item || !box) return;
        const val = (el, n) => el?.querySelector(`[name=${n}]`)?.value ?? "";
        const on = (el, n) => !!el?.querySelector(`[name=${n}]`)?.checked;
        // the body: HP, the Programs it runs (a multiple choice), the actor it's played from; a field not there keeps what it had
        const body = (el) => {
          const hp = el?.querySelector("[name=hp]");
          const progs = el?.querySelector("[name=programs]");
          const actor = el?.querySelector("[name=actor]");
          return {
            hp: hp && hp.value !== "" ? { max: Number(hp.value) || 1 } : undefined,
            programs: progs ? (progs.selectedOptions ? [...progs.selectedOptions].map((x) => x.value) : String(progs.value ?? "").split(",")).map((x) => x.trim()).filter(Boolean) : undefined,
            actor: actor ? String(actor.value ?? "") : undefined
          };
        };
        // a name, or the linked actor's
        const named = (el) => val(el, "name").trim() || (val(el, "actor") ? fromUuidSync(val(el, "actor"))?.name ?? "" : "");
        const admin = box.querySelector("[name=watchSysadmin]:checked")?.value ?? "";
        const watchers = [...box.querySelectorAll("[data-watch-row]")].filter((row) => !on(row, "remove") && named(row)).map((row) => {
          const id = row.dataset.watchRow || foundry.utils.randomID(8);
          return {
            id, name: named(row), iface: Number(val(row, "iface")) || 0, cloak: Number(val(row, "cloak")) || 0, pathfinder: Number(val(row, "pathfinder")) || 0,
            at: val(row, "at"), duty: on(row, "duty"), sysadmin: admin !== "" && admin === (row.dataset.watchRow || "new"), ...body(row)
          };
        });
        const o = box.querySelector("[data-overseer]");
        const overseer = o ? { id: o.dataset.overseer || foundry.utils.randomID(8), name: named(o), iface: Number(val(o, "iface")) || 0, cloak: Number(val(o, "cloak")) || 0, pathfinder: Number(val(o, "pathfinder")) || 0, duty: on(o, "duty"), ...body(o) } : undefined;
        await DiveOps.setWatchers(item, { watchers, overseer });
        ui.flash = "saved";
      });
    },
    // the GM's architect
    diveGenerate(event, target) {
      const root = target.closest(".nah-dive");
      const ui = (this.uiState.dive ??= {});
      ui.difficulty = root?.querySelector("[name=archDifficulty]")?.value ?? "standard";
      ui.demon = root?.querySelector("[name=archDemon]")?.value ?? "";
      const name = root?.querySelector("[name=archName]")?.value ?? "";
      return this.act(async () => {
        const item = await DiveOps.create({ difficulty: ui.difficulty, demon: ui.demon, name });
        if (item) ui.arch = item.uuid;
      });
    },
    // the GM's Data Fortress tools: the view, links, taking one apart, and rolling one
    diveFortView(event, target) {
      const ui = (this.uiState.dive ??= {});
      ui.view = target.dataset.view ?? (ui.view === "fortress" ? "floors" : "fortress");
      this.render();
    },
    diveFortOpen(event, target) {
      const ui = (this.uiState.dive ??= {});
      ui.arch = target.closest("[data-arch]")?.dataset.arch ?? ui.arch;
      ui.view = "floors";
      this.render();
    },
    diveFortLink(event, target) {
      const node = target.closest("[data-arch]");
      const child = node?.querySelector("[name=fortAttach]")?.value;
      return this.act(async () => {
        if (!child) return;
        await DiveOps.link(node.dataset.arch, child);
      });
    },
    diveFortUnlink(event, target) {
      return this.act(() => DiveOps.unlink(target.dataset.parent, target.dataset.child));
    },
    diveFortDissolve(event, target) {
      const top = target.dataset.top;
      return this.act(async () => {
        const ok = await Compat.DialogV2.confirm({
          window: { title: L("NEONHOME.Dive.Fortress.Dissolve"), icon: "fa-solid fa-link-slash" },
          content: `<p>${L("NEONHOME.Dive.Fortress.DissolveAsk")}</p>`,
          classes: ["neon-home-dialog"],
          rejectClose: false
        });
        if (ok) await DiveOps.dissolve(top);
      });
    },
    diveFortBuild(event, target) {
      const root = target.closest(".nah-dive");
      const ui = (this.uiState.dive ??= {});
      const val = (n) => root?.querySelector(`[name=${n}]`)?.value ?? "";
      ui.fortCount = Number(val("fortCount")) || 3;
      ui.fortShape = val("fortShape") || "chain";
      ui.fortDifficulty = val("fortDifficulty") || "standard";
      ui.fortDemon = val("fortDemon");
      return this.act(async () => {
        const item = await DiveOps.buildFortress({ count: ui.fortCount, shape: ui.fortShape, difficulty: ui.fortDifficulty, demon: ui.fortDemon, name: val("fortName") });
        if (item) {
          ui.arch = item.uuid;
          ui.view = "fortress";
        }
      });
    },
    diveRegen() {
      const ui = (this.uiState.dive ??= {});
      return this.act(async () => {
        const item = await fromUuid(ui.arch);
        const arch = DiveOps.arch(item);
        if (!item || !arch || arch.kind === "board") return;
        const fresh = generate({ difficulty: arch.difficulty, name: arch.name, demon: arch.demon?.type ?? "" });
        // what it is beyond its floors stays: its address, its links, how it's reached, the GM's portals (those whose floor is still there)
        // and its Watchers (on the new bottom floor, when theirs is gone) and its overseer
        await DiveOps.save(item, { ...fresh, private: arch.private, below: arch.below, portalOnly: arch.portalOnly, portals: arch.portals, closed: arch.closed, watchers: arch.watchers, overseer: arch.overseer });
      });
    },
    diveSave(event, target) {
      const ui = (this.uiState.dive ??= {});
      const root = target.closest(".nah-dive");
      return this.act(async () => {
        const item = await fromUuid(ui.arch);
        const arch = DiveOps.arch(item);
        if (!item || !arch) return;
        const floors = arch.floors.map((f) => {
          const row = root.querySelector(`[data-floor-row="${f.key}"]`);
          if (!row) return f;
          const val = (n) => row.querySelector(`[name=${n}]`)?.value ?? "";
          const ice = val("ice").split(/[,\s]+/).map((x) => x.trim().toLowerCase()).filter((x) => BLACK_ICE[x]);
          const kind = val("kind") || f.kind;
          return { ...f, kind, dv: val("dv") === "" ? null : Number(val("dv")), ice, label: val("label"), note: val("note"), shard: kind === "file" || kind === "cache" ? (row.querySelector("[name=shard]") ? val("shard") : f.shard) : "", access: row.querySelector("[name=access]") ? !!row.querySelector("[name=access]").checked : f.access };
        });
        // a Data Fortress: the architectures chained under this one
        const pick = root.querySelector("[name=archBelow]");
        const belowNow = pick ? [...pick.selectedOptions].map((o) => o.value).filter(Boolean) : arch.below;
        const priv = root.querySelector("[name=archPrivate]");
        const only = root.querySelector("[name=archPortalOnly]");
        await DiveOps.save(item, { ...arch, floors, below: belowNow, private: priv ? !!priv.checked : arch.private, portalOnly: only ? !!only.checked : arch.portalOnly });
        ui.flash = "saved";
      });
    },
    // a Bulletin Board, or a Data Cache adrift (an architecture of one floor), to fill in
    diveNewBoard(event, target) {
      const ui = (this.uiState.dive ??= {});
      const name = target.closest(".nah-dive")?.querySelector("[name=archName]")?.value || L("NEONHOME.Dive.Board.NewName");
      return this.act(async () => {
        const item = await DiveOps.create({ name }, BoardOps.blank(name));
        if (item) ui.arch = item.uuid;
      });
    },
    diveNewCache(event, target) {
      const ui = (this.uiState.dive ??= {});
      const root = target.closest(".nah-dive");
      const name = root?.querySelector("[name=archName]")?.value || L("NEONHOME.Dive.Cache.NewName");
      const difficulty = root?.querySelector("[name=archDifficulty]")?.value ?? "standard";
      return this.act(async () => {
        const item = await DiveOps.create({ name }, { name, difficulty, floors: [{ key: floorKey("a", 1), branch: "a", depth: 1, from: null, kind: "cache", dv: null, ice: [] }] });
        if (item) ui.arch = item.uuid;
      });
    },
    // the GM: a board's own fields, its regulars and what's on offer (a row with no name is dropped)
    diveBoardSave(event, target) {
      const ui = (this.uiState.dive ??= {});
      const root = target.closest(".nah-dive");
      return this.act(async () => {
        const item = await fromUuid(ui.arch);
        const arch = DiveOps.arch(item);
        if (!item || arch?.kind !== "board") return;
        const val = (el, n) => el?.querySelector(`[name=${n}]`)?.value ?? "";
        const gone = (row) => !!row.querySelector("[name=remove]")?.checked;
        const regulars = [...root.querySelectorAll("[data-regular-row]")].filter((row) => !gone(row) && val(row, "name").trim())
          .map((row) => ({ id: row.dataset.regularRow || foundry.utils.randomID(8), name: val(row, "name"), line: val(row, "line"), iface: Number(val(row, "iface")) || 0 }));
        const offers = [...root.querySelectorAll("[data-offer-row]")].filter((row) => !gone(row) && (val(row, "label").trim() || val(row, "text").trim() || val(row, "arch") || val(row, "shard")))
          .map((row) => {
            // one of the GM's portals: a passkey offer for its architecture, its key the portal's
            const portal = val(row, "portal");
            const into = portal ? DiveOps.architectures().find((i) => DiveOps.arch(i)?.portals?.some((p) => p.id === portal)) : null;
            return {
            id: row.dataset.offerRow || foundry.utils.randomID(8), kind: portal ? "passkey" : val(row, "kind"), label: val(row, "label"), text: val(row, "text"), price: Number(val(row, "price")) || 0,
            arch: into?.uuid ?? val(row, "arch"), passkey: portal ? "" : val(row, "passkey"), floor: portal ? "" : val(row, "floor"), shard: val(row, "shard"), portal,
            // who has taken it stays with it
            taken: arch.board.offers.find((o) => o.id === row.dataset.offerRow)?.taken ?? []
            };
          });
        const board = { ...arch.board, theme: val(root, "boardTheme"), access: val(root, "boardAccess"), band: Number(val(root, "boardBand")) || 0, passkey: val(root, "boardPasskey"), regulars, offers };
        await DiveOps.save(item, { ...arch, board });
        ui.flash = "saved";
      });
    },
    // a post: a runner's on the board they're on, the GM's (in the Architect) as the board itself
    diveBoardPost(event, target) {
      const ui = (this.uiState.dive ??= {});
      const root = target.closest(".nah-dive");
      const text = root?.querySelector("[name=boardPost]")?.value ?? "";
      const by = root?.querySelector("[name=boardPostBy]")?.value ?? "";
      return this.act(async () => {
        if (ui.mode === "architect") await BoardOps.gmPost(await fromUuid(ui.arch), text, by);
        else await BoardOps.post(this.actor, text);
      });
    },
    diveBoardMod(event, target) {
      const board = target.closest("[data-board]")?.dataset.board;
      const post = target.closest("[data-post]")?.dataset.post;
      return this.act(async () => BoardOps.moderate(await fromUuid(board), post, target.dataset.what));
    },
    diveBoardTake(event, target) {
      return this.act(() => BoardOps.take(this.actor, target.closest("[data-offer]")?.dataset.offer));
    },
    diveBoardZap(event, target) {
      const tgt = target.closest(".nah-dive")?.querySelector("[name=boardTarget]")?.value;
      return this.act(() => BoardOps.attack(this.actor, tgt, { event }));
    },
    // what a cracked Data Cache holds (if it couldn't be made when it was cracked)
    diveCacheOpen() {
      return this.act(() => CacheOps.open(this.actor));
    },
    diveCacheReset() {
      const ui = (this.uiState.dive ??= {});
      return this.act(async () => DiveOps.resetCaches(await fromUuid(ui.arch)));
    },
    // the GM: give a character this architecture's address, or take it back
    diveAddress(event, target) {
      const ui = (this.uiState.dive ??= {});
      const who = game.actors.get(target.dataset.actor);
      return this.act(async () => {
        if (!game.user.isGM || !who) return;
        if (target.dataset.on === "1") await DiveOps.addAddress(who, ui.arch, { from: L("NEONHOME.Dive.Address.fromGM") });
        else await DiveOps.removeAddress(who, ui.arch);
      });
    },
    // looking for a Bulletin Board on the open NET with no address: Pathfinder
    diveFind(event, target) {
      const ui = (this.uiState.dive ??= {});
      const arch = target.closest(".nah-dive")?.querySelector("[name=diveArch]")?.value ?? ui.arch;
      return this.act(() => DiveOps.find(this.actor, arch, { event }));
    },
    // take the file on this floor (its data shard) into the runner's gear
    diveDownload() {
      return this.act(() => DiveOps.download(this.actor));
    },
    // the GM: a new data shard to put on a File floor (Night City Messenger's, when it's running), opened to be written
    diveNewShard() {
      return this.act(async () => {
        const item = await Item.create({ name: L("NEONHOME.Dive.NewShardName"), type: "gear", img: "icons/svg/item-bag.svg" });
        if (!item) return;
        try {
          await game.nightcity?.messenger?.convertToDataShard?.(item, {});
        } catch (err) {
          console.warn(`${MODULE_ID} | Night City Messenger didn't make the item a data shard`, err);
        }
        item.sheet?.render(true);
      });
    },
    // look through a camera held from a Control Node (Neon Combat Manager takes this client to its scene and back)
    diveFeed(event, target) {
      const security = game.modules.get(NCM_ID)?.api?.security;
      return this.act(async () => {
        await security?.watch?.(target.dataset.scene, target.dataset.tile);
      });
    },
    // switch or reprogram a device held from a Control Node (Neon Combat Manager 1.60+)
    diveDevice(event, target) {
      const security = game.modules.get(NCM_ID)?.api?.security;
      return this.act(async () => {
        await security?.operate?.(this.actor, target.dataset.scene, target.dataset.tile, target.dataset.what);
      });
    },
    diveSend(event, target) {
      const ui = (this.uiState.dive ??= {});
      const root = target.closest(".nah-dive");
      const rig = root?.querySelector("[name=diveRig]")?.value ?? ui.rig;
      return this.act(() => DiveOps.jackIn(this.actor, ui.arch, { rig }));
    }
  },

  onRender(app, root) {
    const ui = (app.uiState.dive ??= {});
    // remember the picks between redraws
    for (const [name, key] of [["diveTarget", "target"], ["diveRig", "rig"], ["diveArch", "arch"], ["diveBand", "band"], ["boardTarget", "boardTarget"]]) {
      const el = root.querySelector(`[name=${name}]`);
      el?.addEventListener("change", () => (ui[key] = el.value));
    }
    // the Architect: an item dropped on a File's or a Data Cache's row, or on an offer, is the datashard it holds
    for (const row of root.querySelectorAll("[data-floor-row], [data-offer-row]")) {
      const pick = row.querySelector("select[name=shard]");
      if (!pick) continue;
      row.addEventListener("dragover", (ev) => ev.preventDefault());
      row.addEventListener("drop", (ev) => {
        let data = null;
        try {
          data = JSON.parse(ev.dataTransfer?.getData("text/plain") ?? "null");
        } catch {
          data = null;
        }
        if (data?.type !== "Item" || !data.uuid) return;
        ev.preventDefault();
        ev.stopPropagation();
        if (![...pick.options].some((o) => o.value === data.uuid)) pick.add(new Option(fromUuidSync(data.uuid)?.name ?? data.uuid, data.uuid));
        pick.value = data.uuid;
      });
    }
    // the links between floors: down the branch, and out to each branch from the floor it hangs from
    for (const grid of root.querySelectorAll(".nah-dive-map")) {
      const svg = grid.querySelector("svg.nah-dive-links");
      if (!svg) continue;
      const box = grid.getBoundingClientRect();
      // screen pixels to the map's own (an interface scale or zoom shrinks the one, not the other)
      const k = grid.offsetWidth ? box.width / grid.offsetWidth : 1;
      const out = [];
      // a floor hangs from one; an architecture of a fortress from every one it's under
      const links = [...grid.querySelectorAll("[data-from]")].flatMap((cell) => cell.dataset.from.split(" ").filter(Boolean).map((key) => [cell, key]));
      for (const [cell, key] of links) {
        const from = grid.querySelector(`[data-floor="${key}"]`);
        if (!from) continue;
        const a = from.getBoundingClientRect();
        const b = cell.getBoundingClientRect();
        const x1 = (a.left + a.width / 2 - box.left) / k;
        const y1 = (a.bottom - box.top) / k;
        const x2 = (b.left + b.width / 2 - box.left) / k;
        const y2 = (b.top - box.top) / k;
        const lit = from.classList.contains("is-done") || from.classList.contains("is-here");
        out.push(`<path class="${lit ? "lit" : ""}" d="M${x1},${y1} C${x1},${(y1 + y2) / 2} ${x2},${(y1 + y2) / 2} ${x2},${y2}"/>`);
      }
      svg.setAttribute("viewBox", `0 0 ${grid.offsetWidth} ${grid.offsetHeight}`);
      svg.innerHTML = out.join("");
    }
    root.querySelector(".nah-dive-here")?.scrollIntoView?.({ block: "center", inline: "nearest" });
  }
};
