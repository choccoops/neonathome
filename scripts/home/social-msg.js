import { MODULE_ID } from "../constants.js";

export const NC_MESSENGER = "night-city-messenger";

const warn = (what, err) => console.warn(`${MODULE_ID} | Patchwork: ${what}`, err ?? "");

/**
 * Patchwork's side of Night City Messenger, through its public API (api.v2) only. Every call is
 * safe without the Messenger: it answers null, false or "" and Patchwork carries on.
 *
 * What it does: a feed (and Patchwork itself) is a contact in the GM's directory, so its mail has
 * a sender; a story lands in a subscriber's Agent; two friends get each other's contact card (and
 * with it the number); a profile opens the Messenger's composer.
 */
export const SocialMsg = {
  /** The Messenger's api.v2, or null when it isn't running. */
  get api() {
    try {
      const mod = game.modules.get(NC_MESSENGER);
      const api = mod?.active ? mod.api?.v2 : null;
      return api && typeof api === "object" ? api : null;
    } catch {
      return null;
    }
  },

  get active() {
    return !!this.api;
  },

  /**
   * A directory contact for a sender or a person (GM): the one with this id, else the one tied to
   * the actor, else one of that name, else a new one.
   * @param {string} id - the contact id kept from last time
   * @param {object} data - { name, email?, role?, portrait?, actorId? }
   * @returns {Promise<string>} the contact id, or ""
   */
  async contact(id, data = {}) {
    const api = this.api;
    if (!api?.directory || !game.user.isGM) return "";
    try {
      const list = await api.directory.list();
      const all = list?.ok && Array.isArray(list.data) ? list.data : [];
      const found = all.find((c) => id && c.id === id)
        ?? (data.actorId ? all.find((c) => c.actorId === data.actorId) : null)
        ?? (!data.actorId && data.email ? all.find((c) => c.email === data.email) : null);
      if (found) return found.id;
      const made = await api.directory.add({ ...data });
      if (!made?.ok) warn(`no contact for ${data.name}: ${made?.error ?? "?"}`);
      return made?.ok ? made.data?.contactId ?? "" : "";
    } catch (err) {
      warn("the directory didn't answer", err);
      return "";
    }
  },

  /** Mail from a directory contact to a character (GM). Returns the message id, or null. */
  async mail({ contactId, toActorId, subject, body, urgent = false } = {}) {
    const api = this.api;
    if (!api?.messages || !game.user.isGM || !contactId || !toActorId) return null;
    try {
      const res = await api.messages.send({ fromContactId: contactId, toActorId, subject, body, priority: urgent ? "urgent" : "normal" });
      if (!res?.ok) warn(`mail not delivered: ${res?.error ?? "?"}`);
      return res?.ok ? res.data?.messageId ?? null : null;
    } catch (err) {
      warn("mail failed", err);
      return null;
    }
  },

  /** Put a directory contact's card in a character's own contact list (GM), as when someone gives you their number. */
  async give(contactId, actor) {
    const api = this.api;
    if (!api?.directory || !game.user.isGM || !contactId || !actor) return false;
    try {
      return !!(await api.directory.pushToPlayer(contactId, actor.id))?.ok;
    } catch (err) {
      warn("sharing a contact failed", err);
      return false;
    }
  },

  /** A character's Messenger number, "" without one. (An unversioned Messenger helper, so guarded.) */
  number(actor) {
    try {
      if (!this.active || !actor) return "";
      const n = globalThis.game?.nightcity?.messenger?.getNumber?.(actor.id);
      return typeof n === "string" || typeof n === "number" ? String(n) : "";
    } catch {
      return "";
    }
  },

  /** Whether this client's scene is a dead zone (no signal, so no posting). */
  async deadZone() {
    const api = this.api;
    if (!api?.networks?.status) return false;
    try {
      const res = await api.networks.status();
      return !!(res?.ok && res.data?.deadZone);
    } catch {
      return false;
    }
  },

  /** Open the Messenger's composer from one character to another. */
  async compose(from, to) {
    const api = this.api;
    if (!api?.open?.composer || !to) return false;
    try {
      return !!(await api.open.composer({ toActorId: to.id, fromActorId: from?.id ?? undefined }))?.ok;
    } catch (err) {
      warn("the composer didn't open", err);
      return false;
    }
  },

  /**
   * An "Open in Patchwork" button under the mail Patchwork sent (every client, once the
   * Messenger's API is ready).
   * @param {function(string): string|null} postOf - the post a message id carries
   * @param {function(string): void} open - show that post
   * @param {string} label
   */
  async buttons(postOf, open, label) {
    const api = this.api;
    if (!api?.messages?.addActions) return false;
    try {
      const res = await api.messages.addActions((message) => {
        const postId = postOf(message?.id);
        return postId ? [{ label, icon: "fa-solid fa-seedling", primary: true, run: () => open(postId) }] : null;
      }, { id: `${MODULE_ID}.patchwork` });
      return !!res?.ok;
    } catch (err) {
      warn("no buttons under the mail", err);
      return false;
    }
  }
};
