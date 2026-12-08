import { MODULE_ID } from "../constants.js";
import { HomeSocket } from "../socket.js";
import { HomeOps, RuleBlock } from "./ops.js";
import { DiveOps, PORTALS_FLAG, DIVE_FLAG } from "./dive-ops.js";
import { floorOf, normalizeArch, newPasskey } from "../data/netarch.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const esc = (s) => Handlebars.escapeExpression(String(s ?? ""));
const now = () => Number(game.time?.worldTime) || 0;
const rid = () => foundry.utils.randomID(8);

/**
 * Portals beyond Inscribe (Chapter 10, Data Fortresses: "Portals are how it's done" and "The
 * relay"): the GM's own portals, cut on any floor of an architecture and kept on its item; a
 * passkey handed on to a crewmate after an Inscribe; and a runner closing the portal they came in
 * through behind them. A runner's client writes neither another character nor an architecture: it
 * asks the GM's, over the module's socket, as a Data Cache does (cache-ops.js).
 */
export const PortalOps = {
  init() {
    HomeSocket.register("divePortal", (payload, user) => this._gm(payload, user));
  },

  /* ---------------------------------------- */
  /*  The GM's portals                        */
  /* ---------------------------------------- */

  /** The GM's portals on an architecture: [{ id, floor, passkey, label, close, at }]. */
  list(archUuid) {
    const arch = DiveOps.arch(fromUuidSync(archUuid));
    return arch && arch.kind !== "board" ? arch.portals : [];
  },

  /**
   * GM: cut a portal on a floor of an architecture. Its passkey: the one given (upper case), else a
   * fresh one; never one already open into this architecture.
   * @param {object} opts - { floor: its key, passkey, label, close: a runner who comes in through it may close it }
   * @returns {Promise<object>} the portal
   */
  async cut(archUuid, { floor = "", passkey = "", label = "", close = false } = {}) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    const item = await fromUuid(archUuid);
    const arch = DiveOps.arch(item);
    if (!arch || arch.kind === "board") throw new RuleBlock(L("NEONHOME.Dive.NoArch"));
    const at = floorOf(arch, String(floor ?? "")) ?? floorOf(arch, arch.virus);
    if (!at) throw new RuleBlock(L("NEONHOME.Dive.Portal.noFloor"));
    const open = DiveOps.portals(arch.uuid).map((x) => x.passkey);
    const typed = String(passkey ?? "").trim().toUpperCase().slice(0, 24);
    if (typed && open.includes(typed)) throw new RuleBlock(L("NEONHOME.Dive.Portal.taken", { passkey: typed }));
    const portal = { id: rid(), floor: at.key, passkey: typed || newPasskey(open), label: String(label ?? "").trim().slice(0, 120), close: !!close, at: now() };
    // a key cut again is open again
    await DiveOps._write(item, normalizeArch({ ...arch, portals: [...arch.portals, portal], closed: arch.closed.filter((c) => c.passkey !== portal.passkey) }));
    return portal;
  },

  /** GM: let a runner who came in through one of the GM's portals close it behind them, or not. */
  async setClosable(archUuid, id, on = true) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    const item = await fromUuid(archUuid);
    const arch = DiveOps.arch(item);
    if (!arch?.portals.some((p) => p.id === id)) throw new RuleBlock(L("NEONHOME.Error.NotFound"));
    await DiveOps._write(item, normalizeArch({ ...arch, portals: arch.portals.map((p) => (p.id === id ? { ...p, close: !!on } : p)) }));
  },

  /** GM: close a portal of theirs (any portal: DiveOps.closePortal). */
  async close(archUuid, id) {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    const p = this.list(archUuid).find((x) => x.id === id);
    if (!p) throw new RuleBlock(L("NEONHOME.Error.NotFound"));
    return DiveOps.closePortal(p.passkey, archUuid);
  },

  /* ---------------------------------------- */
  /*  The relay                               */
  /* ---------------------------------------- */

  /** The crewmates a passkey can go to: the other player characters. */
  crew(actor) {
    return (game.actors?.filter?.((a) => a.type === "character" && a.id !== actor?.id && a.hasPlayerOwner !== false) ?? []).sort((a, b) => a.name.localeCompare(b.name));
  },

  /** The portals a runner has Inscribed, still open. */
  mine(actor) {
    const list = actor?.getFlag?.(MODULE_ID, PORTALS_FLAG);
    return (Array.isArray(list) ? list : []).filter((x) => x?.passkey);
  },

  /**
   * Give the passkey to a crewmate: it's whispered to that character's players and the GM, and kept
   * with the architecture's address among the ones they know, so their Jack In opens the portal.
   * One of the runner's own Inscribed portals.
   */
  async give(actor, passkey, target) {
    const key = String(passkey ?? "").trim().toUpperCase();
    if (!this.mine(actor).some((x) => x.passkey === key)) throw new RuleBlock(L("NEONHOME.Dive.Relay.notYours"));
    const to = typeof target === "string" ? game.actors?.get?.(target) ?? fromUuidSync(target) : target;
    if (!to || to.type !== "character" || to.id === actor.id) throw new RuleBlock(L("NEONHOME.Dive.Relay.noOne"));
    return this._ask({ op: "give", actor: actor.uuid, passkey: key, target: to.uuid });
  },

  /**
   * Close the portal they came in through behind them: theirs or anyone's they held the passkey
   * to; one of the GM's only where the GM lets runners. A closed portal opens for nobody.
   */
  async closeBehind(actor) {
    const dive = DiveOps.dive(actor);
    if (!dive) throw new RuleBlock(L("NEONHOME.Dive.NotIn", { name: actor.name }));
    const portal = this.behind(actor, dive);
    if (!portal) throw new RuleBlock(L(dive.came && !dive.came.closed ? "NEONHOME.Dive.Portal.gone" : "NEONHOME.Dive.Portal.noneBehind"));
    if (!this.closable(portal)) throw new RuleBlock(L(`NEONHOME.Dive.Portal.cant.${portal.gm ? "gm" : "board"}`));
    return this._ask({ op: "close", actor: actor.uuid });
  },

  /** The portal a runner came in through, if it's still open. */
  behind(actor, dive = DiveOps.dive(actor)) {
    if (!dive?.came || dive.came.closed) return null;
    return DiveOps.portals(dive.came.arch).find((x) => x.passkey === dive.came.passkey) ?? null;
  },

  /** May a runner who came in through it close it: a character's, yes; the GM's, when the GM says so; a key sold on a board, no. */
  closable(portal) {
    return !!portal && (portal.gm ? !!portal.close : !!portal.owner);
  },

  _ask(payload) {
    return game.user.isGM ? this._gm(payload, game.user) : HomeSocket.request("divePortal", payload);
  },

  /** The GM's client: check it again, then write. */
  async _gm({ op, actor: actorUuid, ...rest } = {}, user = null) {
    const actor = actorUuid ? await fromUuid(actorUuid) : null;
    if (!actor || (user && !user.isGM && !actor.testUserPermission?.(user, "OWNER"))) throw new RuleBlock(L("NEONHOME.Error.NotFound"));
    switch (op) {
      case "give": return this._give(actor, rest);
      case "close": return this._close(actor);
      default: throw new Error(`Unknown portal operation: ${op}`);
    }
  },

  async _give(actor, { passkey, target }) {
    const own = this.mine(actor).find((x) => x.passkey === passkey);
    if (!own) throw new RuleBlock(L("NEONHOME.Dive.Relay.notYours"));
    const to = await fromUuid(target);
    if (!to || to.type !== "character" || to.id === actor.id) throw new RuleBlock(L("NEONHOME.Dive.Relay.noOne"));
    const arch = DiveOps.arch(fromUuidSync(own.arch));
    const name = arch?.name || own.archName || "?";
    const floor = arch ? floorOf(arch, own.floor)?.depth ?? "?" : "?";
    await DiveOps.addAddress(to, own.arch, { passkey: own.passkey, from: L("NEONHOME.Dive.Relay.from", { name: actor.name }), name });
    await ChatMessage.create({
      content: HomeOps._card("fa-solid fa-key", L("NEONHOME.Dive.Relay.given", { from: esc(actor.name), to: esc(to.name), arch: esc(name), floor, passkey: esc(own.passkey) })),
      speaker: ChatMessage.getSpeaker({ actor }), whisper: DiveOps._private(to)
    });
    return { ok: true, target: to.name, arch: own.arch, passkey: own.passkey };
  },

  async _close(actor) {
    const dive = DiveOps.dive(actor);
    const portal = dive ? this.behind(actor, dive) : null;
    if (!portal) throw new RuleBlock(L("NEONHOME.Dive.Portal.noneBehind"));
    if (!this.closable(portal)) throw new RuleBlock(L(`NEONHOME.Dive.Portal.cant.${portal.gm ? "gm" : "board"}`));
    await DiveOps._closeKey(portal.passkey, { by: actor.name, arch: portal.arch });
    await actor.update({ [`flags.${MODULE_ID}.${DIVE_FLAG}.came.closed`]: true });
    const arch = DiveOps.arch(fromUuidSync(portal.arch));
    await DiveOps._card(actor, L("NEONHOME.Dive.Portal.closedBehind", { name: esc(actor.name), arch: esc(arch?.name ?? portal.archName ?? "?"), floor: arch ? floorOf(arch, portal.floor)?.depth ?? "?" : "?" }), "fa-solid fa-door-closed");
    return { ok: true };
  }
};
