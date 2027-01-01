import { MODULE_ID } from "../constants.js";
import { CPR } from "../cpr.js";
import { HomeSocket } from "../socket.js";
import { HomeOps, RuleBlock } from "./ops.js";
import { DiveOps } from "./dive-ops.js";
import { CacheOps } from "./cache-ops.js";
import { normalizeArch, normalizeBoard, FIND_DV } from "../data/netarch.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const esc = (s) => Handlebars.escapeExpression(String(s ?? ""));
const now = () => Number(game.time?.worldTime) || 0;
const shown = (r) => (r?.result && String(r.result) !== String(r.total) ? `${r.total} (${esc(r.result)})` : r?.total ?? "—");
const newId = () => foundry.utils.randomID(8);

/** ChatMessage flags: a hit landed on a Bulletin Board (its damage still to roll), and damage rolled (the GM's to apply). */
export const BOARD_HIT = "boardHit";
export const BOARD_DAMAGE = "boardDamage";

/**
 * Bulletin Boards (The Wider NET): an architecture run for runners, with no floors to go down. A
 * runner jacked into one is still on a dive (their rig's safe time, their downtime, the range
 * band), but what they see is the board: its theme, its message board, who's here, and what's on
 * offer. The board is kept on its NET Architecture item, which is the GM's: a runner's post, and
 * what they take, are written by the GM's client.
 */
export const BoardOps = {
  init() {
    HomeSocket.register("diveBoard", (payload, user) => this._gm(payload, user));
  },

  /** A new board's layout, for DiveOps.create. */
  blank(name = "") {
    return { kind: "board", name, floors: [], board: normalizeBoard({}) };
  },

  /** The board a runner is jacked into: { dive, arch, board }, or null. */
  async at(actor) {
    const dive = DiveOps.dive(actor);
    if (!dive) return null;
    const arch = await DiveOps._arch(dive).catch(() => null);
    return arch?.kind === "board" ? { dive, arch, board: arch.board } : null;
  },

  /** The runners jacked into a board right now. */
  present(archUuid) {
    return game.actors?.filter?.((a) => a.type === "character" && DiveOps.dive(a)?.arch === archUuid) ?? [];
  },

  /** What a runner goes by on a board: their handle (Cyberpunk RED's alias), else their name. */
  handle(actor) {
    return String(actor?.system?.information?.alias || actor?.name || "?").trim();
  },

  /** The Pathfinder DV to find a board from the open NET. */
  findDv(board) {
    return FIND_DV[board?.access] ?? FIND_DV.public;
  },

  /** Ask the GM's client (or do it here, as the GM). */
  _ask(payload) {
    return game.user.isGM ? this._gm(payload, game.user) : HomeSocket.request("diveBoard", payload);
  },

  /* ---------------------------------------- */
  /*  What a runner does                      */
  /* ---------------------------------------- */

  /** Post to the board they're on. It costs no NET Action. */
  async post(actor, text) {
    const here = await this.at(actor);
    if (!here) throw new RuleBlock(L("NEONHOME.Dive.Board.NotOn"));
    const body = String(text ?? "").trim();
    if (!body) throw new RuleBlock(L("NEONHOME.Dive.Board.NoText"));
    return this._ask({ op: "post", arch: here.dive.arch, actor: actor.uuid, text: body });
  },

  /** Take something that's on offer: an address, a passkey, a rumor, a file (its price in eb comes off them). */
  async take(actor, offerId) {
    const here = await this.at(actor);
    if (!here) throw new RuleBlock(L("NEONHOME.Dive.Board.NotOn"));
    return this._ask({ op: "take", arch: here.dive.arch, actor: actor.uuid, offer: offerId });
  },

  /* ---------------------------------------- */
  /*  The GM's client                         */
  /* ---------------------------------------- */

  async _gm({ op, arch: archUuid, actor: actorUuid = null, ...rest } = {}, user = null) {
    const item = await Promise.resolve(fromUuid(archUuid)).catch(() => null);
    const arch = DiveOps.arch(item);
    if (arch?.kind !== "board") throw new RuleBlock(L("NEONHOME.Dive.Board.NotOn"));
    const actor = actorUuid ? await fromUuid(actorUuid) : null;
    const gm = !!user?.isGM;
    // a runner's own doing: theirs, and they're on this board now
    if (!gm) {
      if (!actor || !actor.testUserPermission?.(user, "OWNER") || DiveOps.dive(actor)?.arch !== archUuid) throw new RuleBlock(L("NEONHOME.Dive.Board.NotOn"));
    }
    const board = normalizeBoard(arch.board);
    const write = () => DiveOps._write(item, normalizeArch({ ...arch, board }));
    switch (op) {
      case "post": {
        const text = String(rest.text ?? "").trim().slice(0, 2000);
        if (!text) throw new RuleBlock(L("NEONHOME.Dive.Board.NoText"));
        const post = { id: newId(), by: actor ? this.handle(actor) : String(rest.by || L("NEONHOME.Dive.Board.Sysop")), actor: actor?.uuid ?? "", text, at: now(), pinned: false, hidden: false, gm: !actor };
        board.posts.push(post);
        await write();
        return { ok: true, id: post.id };
      }
      case "take":
        return this._take({ item, arch, board, actor, offerId: rest.offer, write });
      default:
        throw new Error(`Unknown board operation: ${op}`);
    }
  },

  async _take({ arch, board, actor, offerId, write }) {
    const offer = board.offers.find((o) => o.id === offerId);
    if (!offer || !actor) throw new RuleBlock(L("NEONHOME.Error.NotFound"));
    if (offer.taken.some((t) => t.actor === actor.uuid)) throw new RuleBlock(L("NEONHOME.Dive.Board.Had", { what: offer.label }));
    if (offer.price > 0 && CPR.wealth(actor) < offer.price) throw new RuleBlock(L("NEONHOME.Dive.Board.CantPay", { name: actor.name, eb: `${offer.price}eb` }));
    const from = L("NEONHOME.Dive.Board.FromBoard", { board: arch.name });
    const label = offer.label || L(`NEONHOME.Dive.Board.Offer.${offer.kind}`);
    const target = offer.arch ? DiveOps.arch(fromUuidSync(offer.arch)) : null;
    // what it holds, told to the runner alone
    let secret = "";
    switch (offer.kind) {
      case "address":
        if (!target) throw new RuleBlock(L("NEONHOME.Dive.Board.Stale", { what: label }));
        await DiveOps.addAddress(actor, target.uuid, { from, name: target.name });
        secret = L("NEONHOME.Dive.Board.Got.address", { arch: esc(target.name) });
        break;
      case "passkey": {
        // one of the GM's portals on the architecture: its key, while it's open
        let key = offer.passkey;
        if (offer.portal) {
          const gp = target?.portals?.find((p) => p.id === offer.portal);
          if (!gp) throw new RuleBlock(L("NEONHOME.Dive.Board.Stale", { what: label }));
          key = gp.passkey;
        }
        if (target) await DiveOps.addAddress(actor, target.uuid, { passkey: key, from, name: target.name });
        secret = L("NEONHOME.Dive.Board.Got.passkey", { arch: esc(target?.name ?? label), passkey: esc(key) });
        break;
      }
      case "file": {
        const source = offer.shard ? await Promise.resolve(fromUuid(offer.shard)).catch(() => null) : null;
        if (source?.documentName === "Item") {
          const data = CPR.copyData(source);
          for (const k of ["_id", "folder", "sort", "ownership"]) delete data[k];
          await CPR.give(actor, data);
          secret = L("NEONHOME.Dive.Board.Got.file", { file: esc(source.name) });
        } else {
          const made = await CacheOps.makeShard(actor, { name: label, what: offer.text, worth: offer.price || null, source: from, from: arch.name });
          secret = L("NEONHOME.Dive.Board.Got.file", { file: esc(made?.name ?? label) });
        }
        break;
      }
      default:
        secret = L("NEONHOME.Dive.Board.Got.rumor", { text: esc(offer.text) });
    }
    if (offer.price > 0) await CPR.changeWealth(actor, -offer.price, L("NEONHOME.Dive.Board.Ledger", { what: label, board: arch.name }));
    offer.taken.push({ actor: actor.uuid, name: actor.name, at: now() });
    await write();
    await DiveOps._card(actor, L(`NEONHOME.Dive.Board.Took.${offer.price > 0 ? "paid" : "free"}`, { name: esc(actor.name), what: esc(label), board: esc(arch.name), eb: `${offer.price}eb` }), "fa-solid fa-hand-holding");
    await ChatMessage.create({ content: HomeOps._card("fa-solid fa-user-secret", secret), speaker: ChatMessage.getSpeaker({ actor }), whisper: DiveOps._private(actor) });
    return { ok: true, kind: offer.kind };
  },

  /* ---------------------------------------- */
  /*  The GM's moderation                     */
  /* ---------------------------------------- */

  /** GM: change a board in place. `fn` gets the board to alter. */
  async _edit(item, fn) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    const arch = DiveOps.arch(item);
    if (arch?.kind !== "board") throw new RuleBlock(L("NEONHOME.Dive.Board.NotOn"));
    const board = normalizeBoard(arch.board);
    fn(board);
    await DiveOps._write(item, normalizeArch({ ...arch, board }));
    return board;
  },

  /** GM: post as the board itself (or under any name). */
  async gmPost(item, text, by = "") {
    return this._gm({ op: "post", arch: item.uuid, text, by }, game.user);
  },

  /** GM: pin, hide or delete a post. @param {"pin"|"hide"|"delete"} what */
  async moderate(item, postId, what) {
    return this._edit(item, (board) => {
      const post = board.posts.find((p) => p.id === postId);
      if (!post) return;
      if (what === "pin") post.pinned = !post.pinned;
      else if (what === "hide") post.hidden = !post.hidden;
      else if (what === "delete") board.posts = board.posts.filter((p) => p.id !== postId);
    });
  },

  /* ---------------------------------------- */
  /*  Nothing stops a fight                   */
  /* ---------------------------------------- */

  /** Who a runner could go for: the other runners on the board, and its regulars. */
  async targets(actor) {
    const here = await this.at(actor);
    if (!here) return [];
    return [
      ...this.present(here.dive.arch).filter((a) => a.id !== actor.id).map((a) => ({ value: `actor:${a.id}`, label: this.handle(a) })),
      ...here.board.regulars.map((n) => ({ value: `npc:${n.id}`, label: n.name }))
    ];
  },

  /**
   * Go for someone on the board: a Zap, or a Rezzed Attacker. A NET Action. The attacker's roll
   * (Interface + 1d10, or Interface + the Program's ATK + 1d10) against the other's Interface +
   * 1d10, both shown. A hit puts a card up with its damage to roll; the GM applies it. No more of
   * a fight than that is run here.
   * @param {string} target - "actor:<id>" or "npc:<regular's id>"
   * @param {object} [opts] - { program: a Rezzed Program's id (none: Zap), event }
   */
  async attack(actor, target, { program = null, event = null } = {}) {
    const here = await this.at(actor);
    if (!here) throw new RuleBlock(L("NEONHOME.Dive.Board.NotOn"));
    const { dive, board } = here;
    const [kind, id] = String(target ?? "").split(":");
    const foe = kind === "actor" ? this.present(dive.arch).find((a) => a.id === id && a.id !== actor.id) : null;
    const npc = kind === "npc" ? board.regulars.find((n) => n.id === id) : null;
    if (!foe && !npc) throw new RuleBlock(L("NEONHOME.Dive.Need.target"));
    const p = program ? actor.items.get(program) : null;
    if (program && !p?.system?.isRezzed) throw new RuleBlock(L("NEONHOME.Dive.NotRezzed", { program: p?.name ?? "" }));
    DiveOps._spend(dive, 1);
    const me = await DiveOps._roll(actor, dive, p ? { program: p, executionType: "atk", event } : { ability: "zap", event });
    if (!me) return null;
    const theirName = foe ? this.handle(foe) : npc.name;
    const theirIface = foe ? DiveOps.iface(foe, DiveOps.dive(foe)) : npc.iface;
    const them = await new Roll(`1d10 + ${theirIface}`).evaluate();
    const ok = me.total > them.total;
    const what = p ? p.name : DiveOps._ability("zap");
    const formula = p ? String(p.system?.damage?.standard || "1d6") : "1d6";
    if (p && /attacker/.test(p.system?.class ?? "")) await p.update({ "system.isRezzed": false });
    const verdict = L(`NEONHOME.Dive.Board.Fight.${ok ? "hit" : "miss"}`, { name: esc(this.handle(actor)), target: esc(theirName), what: esc(what) });
    DiveOps._log(dive, verdict);
    await DiveOps._save(actor, dive);
    const check = DiveOps._check(what, me.total, L("NEONHOME.Dive.Check.their", { who: esc(theirName), total: shown(them) }), ok);
    const button = ok ? `<p class="nah-card-actions"><button type="button" data-nah-board="damage"><i class="fa-solid fa-burst"></i> ${esc(L("NEONHOME.Dive.Board.Fight.RollDamage", { formula }))}</button></p>` : "";
    await ChatMessage.create({
      content: `${me.html ?? ""}${HomeOps._card("fa-solid fa-bolt", check + verdict)}${button}`,
      speaker: ChatMessage.getSpeaker({ actor }), rolls: [them],
      flags: ok ? { [MODULE_ID]: { [BOARD_HIT]: { attacker: actor.uuid, target: foe?.uuid ?? "", targetName: theirName, program: p?.id ?? "", what, formula, done: false } } } : {}
    });
    return { ok, total: me.total, against: them.total };
  },

  /** The attacker rolls a hit's damage (a Program's as Cyberpunk RED's damage card; a Zap's 1d6 in chat). */
  async damage(message) {
    const hit = message?.getFlag?.(MODULE_ID, BOARD_HIT);
    if (!hit || hit.done) return null;
    const actor = await fromUuid(hit.attacker);
    if (!actor || !(game.user.isGM || actor.isOwner)) throw new RuleBlock(L("NEONHOME.Dive.Board.Fight.NotYours"));
    HomeOps.ownCard(message);
    const p = hit.program ? actor.items.get(hit.program) : null;
    let n = 0;
    let html = "";
    const rolls = [];
    const viaSystem = p ? await CPR.netCheck(actor, { program: p, executionType: "damage", event: { ctrlKey: true } }).catch(() => null) : null;
    if (viaSystem) {
      n = viaSystem.total;
      html = viaSystem.html || "";
      if (viaSystem.roll) rolls.push(viaSystem.roll);
    } else {
      const r = await new Roll(hit.formula || "1d6").evaluate();
      n = r.total;
      rolls.push(r);
    }
    await message.setFlag(MODULE_ID, BOARD_HIT, { ...hit, done: true });
    const text = L("NEONHOME.Dive.Board.Fight.Damage", { name: esc(this.handle(actor)), target: esc(hit.targetName), what: esc(hit.what), n: rolls[0] && !html ? shown(rolls[0]) : n });
    const button = `<p class="nah-card-actions"><button type="button" data-nah-board="apply"><i class="fa-solid fa-heart-crack"></i> ${esc(L("NEONHOME.Dive.Board.Fight.Apply", { n, target: hit.targetName }))}</button></p>`;
    await ChatMessage.create({
      content: `${html}${HomeOps._card("fa-solid fa-burst", text)}${button}`,
      speaker: ChatMessage.getSpeaker({ actor }), rolls,
      flags: { [MODULE_ID]: { [BOARD_DAMAGE]: { target: hit.target, targetName: hit.targetName, n, done: false } } }
    });
    return { n };
  },

  /** GM: apply rolled damage to the runner it hit: straight to HP, a Rezzed Armor taking 4 off. A regular's is the GM's to track. */
  async apply(message) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    const dmg = message?.getFlag?.(MODULE_ID, BOARD_DAMAGE);
    if (!dmg || dmg.done) return null;
    const target = dmg.target ? await fromUuid(dmg.target) : null;
    await message.setFlag(MODULE_ID, BOARD_DAMAGE, { ...dmg, done: true });
    if (!target) {
      await ChatMessage.create({ content: HomeOps._card("fa-solid fa-heart-crack", L("NEONHOME.Dive.Board.Fight.AppliedNpc", { target: esc(dmg.targetName), n: dmg.n })) });
      return { n: dmg.n };
    }
    const armor = DiveOps.programs(target).some((p) => p.system?.isRezzed && /^armor$/i.test(p.name));
    const n = Math.max(0, dmg.n - (armor ? 4 : 0));
    const hp = CPR.hp(target);
    const left = Math.max(0, hp.value - n);
    await target.update({ "system.derivedStats.hp.value": left });
    await DiveOps._card(target, L(`NEONHOME.Dive.Board.Fight.Applied${armor ? "Armor" : ""}`, { target: esc(this.handle(target)), n, hp: left }), "fa-solid fa-heart-crack");
    return { n, hp: left };
  }
};
