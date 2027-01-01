import { MODULE_ID } from "../constants.js";
import { HomeSocket } from "../socket.js";
import { HomeOps, RuleBlock } from "./ops.js";
import { Compat } from "../compat.js";
import { DiveOps } from "./dive-ops.js";
import { floorOf, fortress, watchersOf } from "../data/netarch.js";
import { HELD_FLAG, normalizeHeld, keptAtJackOut, applyHold, releaseHold, holderOf, heldBy, beatsVirus, rootOf } from "../data/held.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const esc = (s) => Handlebars.escapeExpression(String(s ?? ""));
const now = () => Number(game.time?.worldTime) || 0;
/** A floor as cards and lists say it: "3A". */
const place = (f) => (f ? `${f.depth}${f.branch.toUpperCase()}` : "?");
/** A floor key as given ("a5", "A5", "5a"): the architecture's own ("a5"). */
const keyOf = (v) => {
  const t = String(v ?? "").trim().toLowerCase();
  const m = t.match(/^(\d{1,2})([a-h])$/);
  return m ? `${m[2]}${Number(m[1])}` : t;
};

/**
 * Control Nodes held after Jacking Out (2070 Core Rules, Chapter 10, Data Fortresses; the user's
 * ruling, see data/held.js). The record is kept on each NET Architecture item, written by the GM's
 * client: a runner's client asks over the socket (as a Data Cache's shard is made). A runner whose
 * Virus landed keeps, at Jack Out, the Control Nodes they hold in every architecture it reaches.
 * The Virus's total is what has to be beaten to take one back: by a Watcher's roll when the GM says
 * the sysadmins act (or the GM's override), or by another runner's Control in a dive.
 */
export const HeldOps = {
  init() {
    HomeSocket.register("diveHeld", (payload, user) => this._gm(payload, user));
  },

  /* ---------------------------------------- */
  /*  Reading                                 */
  /* ---------------------------------------- */

  /** A NET Architecture item by uuid, if this client has it. */
  _item(uuid) {
    try {
      const item = uuid ? fromUuidSync(uuid) : null;
      return item?.type === "netarch" ? item : null;
    } catch {
      return null;
    }
  },

  /** The record on an architecture's item: [{ floor, actor, name, since, dv, scope, root }], floors still there only. */
  record(item) {
    const arch = item ? DiveOps.arch(item) : null;
    return arch ? normalizeHeld(item.getFlag?.(MODULE_ID, HELD_FLAG), arch.floors.map((f) => f.key)) : [];
  },

  /**
   * Who holds a floor of an architecture now (synchronous: for Neon Combat Manager): the record
   * first (it decides between runners), else a runner under who has taken it this dive. dv: the
   * Virus total to beat to take it back (null for a live dive's hold).
   * @returns {{ actorId: string, via: "dive"|"virus", dv: number|null }|null}
   */
  holder(archUuid, floor) {
    const key = keyOf(floor);
    if (!archUuid || !key) return null;
    const e = holderOf(this.record(this._item(archUuid)), key);
    if (e) return { actorId: e.actor, via: "virus", dv: e.dv };
    for (const a of game.actors?.filter?.((x) => x.type === "character") ?? []) {
      const d = DiveOps.dive(a);
      if (!d) continue;
      if ([d, ...d.above, ...d.visited].some((l) => l.arch === archUuid && l.floors?.[key]?.controlled)) return { actorId: a.id, via: "dive", dv: null };
    }
    return null;
  },

  /**
   * Every Control Node held in the record, across the world (or one character's):
   * [{ arch, archName, floor, place, label, actorId, name, via: "virus", dv, scope, root, since }].
   */
  list(actor = null) {
    const id = actor?.id ?? actor ?? null;
    const out = [];
    for (const item of game.items?.filter?.((i) => i.type === "netarch") ?? []) {
      const arch = DiveOps.arch(item);
      for (const e of this.record(item)) {
        if (id && e.actor !== id) continue;
        const f = floorOf(arch, e.floor);
        out.push({ arch: item.uuid, archName: arch.name, floor: e.floor, place: place(f), label: f?.label || "", actorId: e.actor, name: game.actors?.get?.(e.actor)?.name ?? e.name, via: "virus", dv: e.dv, scope: e.scope, root: e.root, since: e.since });
      }
    }
    return out;
  },

  /** The on-duty sysadmin of an architecture, or "" (a prompt for the GM, nothing more). */
  sysadmin(arch) {
    return (arch?.watchers ?? []).find((w) => w.sysadmin && w.duty && !w.out)?.name ?? "";
  },

  /** How long ago, said short ("2d 3h"). */
  ago(since) {
    const m = Math.max(0, Math.floor((now() - (Number(since) || 0)) / 60));
    const d = Math.floor(m / 1440);
    const h = Math.floor((m % 1440) / 60);
    return [d ? `${d}d` : "", h ? `${h}h` : "", !d && !h ? `${m % 60}m` : ""].filter(Boolean).join(" ");
  },

  /* ---------------------------------------- */
  /*  Jacking Out, and diving back in         */
  /* ---------------------------------------- */

  /** What a dive would keep at Jack Out, read on this client (nothing: no Virus of theirs has landed, or they hold no node it reaches). */
  plan(dive, all) {
    const levels = [dive, ...dive.above, ...dive.visited].map((l) => ({ arch: l.arch, floors: l.floors }));
    const get = (u) => all.find((a) => a.uuid === u) ?? [dive, ...dive.above, ...dive.visited].find((l) => l.arch === u)?.layout ?? null;
    return keptAtJackOut(levels, dive.virusHolds, get);
  },

  /** Every architecture a dive can know of: the world's, and its own copies. */
  async _all(dive) {
    const here = await DiveOps._arch(dive).catch(() => null);
    return here ? DiveOps._fortressArchs(dive, here) : DiveOps._allArchs();
  },

  /**
   * A runner Jacks Out (before their dive is gone): what they keep is written to the record by the
   * GM's client. Returns what was kept ([{ arch, name, scope, dv, places, fortress }]), or null.
   */
  async keep(actor, dive) {
    if (!actor || !dive?.virusHolds?.length) return null;
    if (!this.plan(dive, await this._all(dive)).length) return null;
    const payload = { what: "keep", actor: actor.uuid };
    return game.user.isGM ? this._gm(payload, game.user) : HomeSocket.request("diveHeld", payload);
  },

  /** Can what a dive would keep be recorded now (nothing to keep, or a GM's on to do it)? */
  async canKeep(actor, dive) {
    if (game.user.isGM || Compat.activeGM || !dive?.virusHolds?.length) return true;
    return !this.plan(dive, await this._all(dive)).length;
  },

  /** The record's entry for a floor when someone other than this runner holds it (null: nobody else does). */
  heldByOther(actor, archUuid, floor) {
    const e = holderOf(this.record(this._item(archUuid)), keyOf(floor));
    return e && e.actor !== actor?.id ? e : null;
  },

  /**
   * A runner beat the held node's Virus total with Control in a dive: it's no longer the old
   * holder's (it's theirs live; they keep it past Jacking Out only by a Virus of their own).
   * Returns the former holder's name.
   */
  async takeOver(actor, archUuid, floor) {
    if (!this.heldByOther(actor, archUuid, floor)) return null;
    const payload = { what: "takeover", actor: actor.uuid, arch: archUuid, floor };
    return game.user.isGM ? this._gm(payload, game.user) : HomeSocket.request("diveHeld", payload);
  },

  /**
   * Jacking in again (or going down into it): the Control Nodes the runner holds in this
   * architecture start taken. Changes the dive; returns the floors ("3A").
   */
  restore(actor, dive, arch) {
    const keys = heldBy(this.record(this._item(arch?.uuid)), actor.id).filter((k) => floorOf(arch, k)?.kind === "node");
    for (const k of keys) {
      (dive.floors[k] ??= {}).controlled = true;
      if (!dive.mapped.includes(k) && !dive.seen.includes(k)) dive.mapped.push(k);
    }
    return keys.map((k) => place(floorOf(arch, k)));
  },

  /** What's said on the Jack Out card of what was kept. */
  keptText(actor, kept) {
    if (!kept?.length) return "";
    return kept.map((k) => `<p>${L(`NEONHOME.Dive.Held.kept.${k.scope === "fortress" ? "fortress" : "arch"}`, {
      name: esc(actor.name), arch: esc(k.name), floors: k.places.join(", "), dv: k.dv, fortress: esc(k.fortress || k.name)
    })}</p>`).join("");
  },

  /* ---------------------------------------- */
  /*  The sysadmins take them back (GM)       */
  /* ---------------------------------------- */

  /**
   * Who can roll to take an architecture's held nodes back: its Watchers on duty (the sysadmin
   * first) and the overseer of each fortress it's in. [{ key, name, iface, kind, sysadmin }]
   */
  rollers(arch) {
    if (!arch || arch.kind === "board") return [];
    // one out of the NET (an actor-linked one with no HP left too) rolls for nothing; an actor-linked one's Interface is its actor's
    const list = watchersOf(arch, DiveOps._allArchs()).filter((w) => w.kind !== "demon").map((w) => DiveOps._body(w)).filter((w) => !w.out);
    return list.sort((a, b) => Number(b.sysadmin) - Number(a.sysadmin)).map((w) => ({ key: w.key, name: DiveOps._watcherName(w), iface: w.iface, kind: w.kind, sysadmin: !!w.sysadmin }));
  },

  /** The overseer on duty of a fortress (from its top), as a roller, or null. */
  overseer(top) {
    const o = top?.overseer ? DiveOps._body({ ...top.overseer, key: `o:${top.uuid}`, kind: "overseer" }) : null;
    return o && o.duty && !o.out ? { key: `o:${top.uuid}`, name: DiveOps._watcherName({ ...o, kind: "overseer" }), iface: o.iface, kind: "overseer", sysadmin: false } : null;
  },

  /**
   * GM: the sysadmins take back one node ({ arch, floor }), an architecture's ({ arch }), or a whole
   * fortress's ({ fortress: its top's uuid }). Unless forced, a Watcher rolls Interface + 1d10 per
   * architecture against each hold's Virus total and has to beat it: the one picked (`by`, a key of
   * rollers()), else the architecture's sysadmin, else the first on duty; for a fortress, its
   * overseer. `force`: the GM's override, no roll. Each former holder's players and the GM are told,
   * and a runner under in one of those architectures loses the node in their dive too.
   * @returns {Promise<{ taken: number, kept: number }>}
   */
  async takeBack({ arch = null, floor = null, fortress: top = null } = {}, { by = "", force = false } = {}) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    let uuids = arch ? [arch] : [];
    let topArch = null;
    if (top) {
      topArch = DiveOps.arch(this._item(top));
      if (!topArch) throw new RuleBlock(L("NEONHOME.Dive.NoArch"));
      uuids = fortress(topArch, (u) => DiveOps.arch(this._item(u))).archs;
    }
    const keys = floor && !top ? [keyOf(floor)] : null;
    // who rolls, checked before anything's taken
    const plan = [];
    for (const uuid of uuids) {
      const item = this._item(uuid);
      const a = item ? DiveOps.arch(item) : null;
      const held = a ? this.record(item).filter((e) => !keys || keys.includes(e.floor)) : [];
      if (!held.length) continue;
      let who = null;
      if (!force) {
        who = topArch ? this.overseer(topArch) : (this.rollers(a).find((w) => w.key === by) ?? (by ? null : this.rollers(a)[0] ?? null));
        if (!who) throw new RuleBlock(L(`NEONHOME.Dive.Held.${topArch ? "noOverseer" : "noRoller"}`, { arch: a.name }));
      }
      plan.push({ item, a, held, who });
    }
    const lost = new Map();
    let taken = 0;
    let kept = 0;
    for (const { item, a, held, who } of plan) {
      let total = null;
      const rolls = [];
      if (who) {
        const r = await new Roll(`1d10 + ${who.iface}`).evaluate();
        rolls.push(r);
        total = r.total;
      }
      const gone = held.filter((e) => total === null || beatsVirus(total, e.dv));
      const stay = held.filter((e) => !gone.includes(e));
      if (gone.length) await this._write(item, releaseHold(this.record(item), gone.map((e) => e.floor)).next);
      taken += gone.length;
      kept += stay.length;
      for (const e of gone) {
        if (!lost.has(e.actor)) lost.set(e.actor, { name: e.name, items: [] });
        lost.get(e.actor).items.push({ arch: a.uuid, archName: a.name, floor: e.floor, place: place(floorOf(a, e.floor)) });
      }
      // the roll, or the override, on a card for the GM and every holder concerned
      const line = (e) => `${esc(game.actors?.get?.(e.actor)?.name ?? e.name)} (${place(floorOf(a, e.floor))}, ${L("NEONHOME.Dive.Held.VirusDv", { dv: e.dv })})`;
      const text = who
        ? L("NEONHOME.Dive.Held.rolled", { who: esc(who.name), total: total ?? 0, arch: esc(a.name) })
          + (gone.length ? ` ${L("NEONHOME.Dive.Held.rollTook", { list: gone.map(line).join(", ") })}` : "")
          + (stay.length ? ` ${L("NEONHOME.Dive.Held.rollKept", { list: stay.map(line).join(", ") })}` : "")
        : L("NEONHOME.Dive.Held.forced", { arch: esc(a.name), list: gone.map(line).join(", ") });
      const to = new Set(game.users.filter((u) => u.isGM).map((u) => u.id));
      for (const e of held) {
        const h = game.actors?.get?.(e.actor);
        if (h) for (const id of DiveOps._private(h)) to.add(id);
      }
      const check = who ? DiveOps._check(who.name, total, L("NEONHOME.Dive.Held.VirusDv", { dv: Math.min(...held.map((e) => e.dv)) }), gone.length > 0) : "";
      await ChatMessage.create({ content: HomeOps._card("fa-solid fa-user-shield", check + text), speaker: { alias: who?.name ?? L("NEONHOME.Dive.Held.Sysadmins") }, rolls, whisper: [...to] });
    }
    for (const [id, l] of lost) {
      const actor = game.actors?.get?.(id) ?? null;
      if (actor) await this._unhold(actor, l.items);
      const list = [...new Set(l.items.map((x) => x.archName))].map((name) => `${esc(name)} (${l.items.filter((x) => x.archName === name).map((x) => x.place).join(", ")})`).join("; ");
      await ChatMessage.create({
        content: HomeOps._card("fa-solid fa-user-shield", L("NEONHOME.Dive.Held.takenBack", { name: esc(actor?.name ?? l.name), n: l.items.length, list })),
        speaker: { alias: L("NEONHOME.Dive.Held.Sysadmins") },
        whisper: actor ? DiveOps._private(actor) : game.users.filter((u) => u.isGM).map((u) => u.id)
      });
    }
    return { taken, kept };
  },

  /** A runner under in an architecture whose nodes were taken back: not theirs in the dive either. */
  async _unhold(actor, items) {
    const dive = DiveOps.dive(actor);
    if (!dive) return;
    let changed = false;
    for (const l of [dive, ...dive.above, ...dive.visited]) {
      for (const x of items) {
        if (l.arch === x.arch && l.floors?.[x.floor]?.controlled) {
          l.floors[x.floor].controlled = false;
          changed = true;
        }
      }
    }
    if (changed) await DiveOps._save(actor, dive);
  },

  /* ---------------------------------------- */
  /*  The GM's client                         */
  /* ---------------------------------------- */

  /** Write an architecture's record (the GM's client). */
  async _write(item, list) {
    await item.update({ [`flags.${MODULE_ID}.${HELD_FLAG}`]: normalizeHeld(list) });
  },

  /** A runner's request, checked again on the GM's client against their dive as it stands. */
  async _gm(payload = {}, user = null) {
    const actor = await fromUuid(payload.actor);
    if (!actor || (user && !user.isGM && !actor.testUserPermission?.(user, "OWNER"))) throw new RuleBlock(L("NEONHOME.Error.NotFound"));
    const dive = DiveOps.dive(actor);
    if (!dive) throw new RuleBlock(L("NEONHOME.Dive.NotIn", { name: actor.name }));
    if (payload.what === "keep") return this._keep(actor, dive);
    if (payload.what === "takeover") return this._takeOver(actor, dive, payload.arch, keyOf(payload.floor));
    throw new RuleBlock(L("NEONHOME.Error.NotFound"));
  },

  async _keep(actor, dive) {
    const all = await this._all(dive);
    const out = [];
    for (const p of this.plan(dive, all)) {
      const item = this._item(p.arch);
      if (!item) continue;
      const arch = DiveOps.arch(item);
      const before = this.record(item);
      await this._write(item, applyHold(before, p.keys, { actor: actor.id, name: actor.name, since: now(), dv: p.dv, scope: p.scope, root: p.root }));
      // someone else's hold on one of these is over: they're told
      for (const e of before.filter((x) => p.keys.includes(x.floor) && x.actor !== actor.id)) await this._lostTo(e, actor, arch);
      const root = all.find((a) => a.uuid === p.root);
      const tops = p.scope === "fortress" && root ? rootOf(root, all).map((t) => t.name) : [];
      out.push({ arch: p.arch, name: arch.name, scope: p.scope, dv: p.dv, places: p.keys.map((k) => place(floorOf(arch, k))), fortress: tops.join(" / ") });
    }
    return out;
  },

  async _takeOver(actor, dive, archUuid, key) {
    const live = [dive, ...dive.above, ...dive.visited].some((l) => l.arch === archUuid && l.floors?.[key]?.controlled);
    const item = this._item(archUuid);
    if (!live || !item) throw new RuleBlock(L("NEONHOME.Dive.Need.controlled"));
    const { next, gone } = releaseHold(this.record(item), [key]);
    const e = gone[0];
    if (!e || e.actor === actor.id) return null;
    await this._write(item, next);
    await this._lostTo(e, actor, DiveOps.arch(item));
    return { from: game.actors?.get?.(e.actor)?.name ?? e.name };
  },

  /** A held node taken over by another runner: its former holder's players and the GM are told. */
  async _lostTo(e, by, arch) {
    const was = game.actors?.get?.(e.actor) ?? null;
    await ChatMessage.create({
      content: HomeOps._card("fa-solid fa-tower-broadcast", L("NEONHOME.Dive.Held.lostTo", { name: esc(was?.name ?? e.name), by: esc(by.name), arch: esc(arch?.name ?? ""), floor: place(floorOf(arch, e.floor)) })),
      speaker: { alias: arch?.name ?? "" },
      whisper: was ? DiveOps._private(was) : game.users.filter((u) => u.isGM).map((u) => u.id)
    });
  },

  /* ---------------------------------------- */
  /*  For the screens                         */
  /* ---------------------------------------- */

  /** The GM's rows for one architecture: who holds which node, how, since when. */
  rows(arch) {
    const item = this._item(arch?.uuid);
    return this.record(item).map((e) => {
      const f = floorOf(arch, e.floor);
      return { arch: arch.uuid, archName: arch.name, floor: e.floor, place: place(f), label: f?.label || "", who: game.actors?.get?.(e.actor)?.name ?? e.name, dv: e.dv, via: L(`NEONHOME.Dive.Held.Via.${e.scope}`), ago: this.ago(e.since) };
    });
  },

  /** For the GM's fortress view: every node held across a fortress (from its top). */
  fortressRows(top, get) {
    const members = fortress(top, get).archs;
    return members.flatMap((u) => {
      const a = get(u);
      return a ? this.rows(a) : [];
    });
  },

  /** The runner's list before jacking in: what they still hold, by architecture, and the devices on each node (Neon Combat Manager's). */
  mine(actor, devicesOn = () => []) {
    const by = new Map();
    for (const r of this.list(actor)) {
      if (!by.has(r.arch)) by.set(r.arch, { arch: r.arch, name: r.archName, nodes: [] });
      by.get(r.arch).nodes.push({ floor: r.floor, place: r.place, label: r.label, dv: r.dv, via: L(`NEONHOME.Dive.Held.Via.${r.scope}`), ago: this.ago(r.since), devices: devicesOn(r.arch, r.floor, actor) });
    }
    return [...by.values()];
  }
};
