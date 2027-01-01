import { MODULE_ID, SOCKET_NAME } from "./constants.js";
import { Compat } from "./compat.js";
import { RuleBlock } from "./home/rule-block.js";

/**
 * Request/response channel to the active GM, plus broadcast events.
 * GM-side handlers run one at a time so two players can't move the same item twice.
 */
export class HomeSocket {
  static #pending = new Map();
  static #handlers = new Map();
  static #events = new Map();
  static #queue = Promise.resolve();

  static init() {
    // who sent it is the second argument, from the server: what a message says about its sender proves nothing
    game.socket.on(SOCKET_NAME, (msg, userId) => this.#onMessage(msg, userId));
    // the GM who was asked left: say so now, not when the wait runs out
    Hooks.on("userConnected", (user, connected) => {
      if (!connected) this.#gone(user.id);
    });
  }

  /**
   * @param {object} [opts] - queued: false for a handler that waits on someone's answer (everyone
   *   else's requests would wait with it); what it changes goes through serial()
   */
  static register(op, handler, { queued = true } = {}) {
    this.#handlers.set(op, { handler, queued });
  }

  /** Run something in turn with the requests. */
  static serial(fn) {
    const job = this.#queue.then(fn);
    this.#queue = job.catch(() => null);
    return job;
  }

  static #gone(userId) {
    for (const [id, p] of this.#pending) {
      if (p.gmId !== userId) continue;
      clearTimeout(p.timer);
      this.#pending.delete(id);
      p.reject(new RuleBlock(game.i18n.localize("NEONHOME.Error.GMLeft")));
    }
  }

  /** Stop before anything's spent when what follows needs a GM and there's none. */
  static requireGM() {
    if (!game.user.isGM && !Compat.activeGM) throw new RuleBlock(game.i18n.localize("NEONHOME.Error.NoGM"));
  }

  static on(event, handler) {
    this.#events.set(event, handler);
  }

  /** Send an event to the listed users (or everyone). Runs locally too when this user is listed. */
  static emit(event, payload = {}, userIds = null) {
    const targets = Array.isArray(userIds) ? userIds : null;
    if (!targets || targets.includes(game.user.id)) this.#runEvent(event, payload, game.user);
    const others = targets ? targets.filter((id) => id !== game.user.id) : null;
    if (others && !others.length) return;
    game.socket.emit(SOCKET_NAME, { kind: "event", event, payload, userIds: others });
  }

  static async request(op, payload, { timeout = 180_000 } = {}) {
    const gm = Compat.activeGM;
    if (!gm) throw new RuleBlock(game.i18n.localize("NEONHOME.Error.NoGM"));
    if (gm.isSelf) return this.run(op, payload, game.user);
    const requestId = foundry.utils.randomID(16);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(requestId);
        reject(new Error(game.i18n.localize("NEONHOME.Error.Timeout")));
      }, timeout);
      this.#pending.set(requestId, { resolve, reject, timer, gmId: gm.id });
      game.socket.emit(SOCKET_NAME, { kind: "request", requestId, op, payload, gmId: gm.id });
    });
  }

  /** The GM's side of a request: its handler, for the user who sent it. */
  static async run(op, payload, user) {
    const entry = this.#handlers.get(op);
    if (!entry) throw new Error(`Unknown operation: ${op}`);
    return entry.queued ? this.serial(() => entry.handler(payload, user)) : entry.handler(payload, user);
  }

  static async #runEvent(event, payload, sender) {
    const handler = this.#events.get(event);
    if (!handler) return;
    try {
      await handler(payload, sender);
    } catch (err) {
      console.error(`${MODULE_ID} | event "${event}" failed`, err);
    }
  }

  static async #onMessage(msg, senderId) {
    if (!msg || typeof msg !== "object") return;
    if (msg.kind === "request") {
      if (msg.gmId !== game.user.id) return;
      const user = game.users.get(senderId);
      let reply;
      try {
        if (!user) throw new Error("Unknown user");
        reply = { ok: true, result: await this.run(msg.op, msg.payload, user) };
      } catch (err) {
        console.warn(`${MODULE_ID} | request "${msg.op}" from ${user?.name} failed:`, err);
        reply = { ok: false, error: err?.message ?? String(err), rule: err instanceof RuleBlock };
      }
      game.socket.emit(SOCKET_NAME, { kind: "response", requestId: msg.requestId, targetId: senderId, ...reply });
      return;
    }
    if (msg.kind === "response") {
      if (msg.targetId !== game.user.id) return;
      const pending = this.#pending.get(msg.requestId);
      if (!pending || pending.gmId !== senderId) return;
      clearTimeout(pending.timer);
      this.#pending.delete(msg.requestId);
      if (msg.ok) pending.resolve(msg.result);
      // (a rule that stopped it is a warning here too, not an error)
      else pending.reject(msg.rule ? new RuleBlock(msg.error) : new Error(msg.error));
      return;
    }
    if (msg.kind === "event") {
      if (Array.isArray(msg.userIds) && !msg.userIds.includes(game.user.id)) return;
      await this.#runEvent(msg.event, msg.payload, game.users.get(senderId));
    }
  }
}
