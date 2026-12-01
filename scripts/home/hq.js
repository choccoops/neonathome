import { MODULE_ID, NEON_HUB_ID } from "../constants.js";

/**
 * What a crew Headquarters gives a character (Chapter 13). Neon Hub keeps the Headquarters; this
 * only asks it, and never writes. Without Neon Hub, or for a character in no crew's active
 * Headquarters, there's nothing: every answer is "no".
 *
 * Neon Hub's API, as used here:
 *  - api.hq.maker(actor) → { medtech, netrunner }: an upgraded Medbay / Server Room in one of their
 *    Headquarters. An older Neon Hub without it: read from api.listHQs() (crew, status,
 *    improvements.medbay / serverRoom { owned, upgrades }).
 *  - api.hq.deepDive(actor) → null, or the Server Room's Deep Dive Suite: { hq: { id, name }, tier,
 *    bath: { range, safeMinutes, slots, decks, special, setupMinutes, freeIce }, chairs: null |
 *    { bays, rangeBonus, safeMultiplier, stacksWithLink }, cradle: null | { range, safeMinutes,
 *    slots, decks, special, interface } }. An older Neon Hub has no Suite.
 */
export const HQ = {
  get api() {
    const mod = game.modules.get(NEON_HUB_ID);
    return mod?.active ? mod.api ?? null : null;
  },

  /** The active Headquarters a character is crew of (an older Neon Hub's own list), or null. */
  of(actor) {
    if (!actor) return null;
    try {
      const list = typeof this.api?.listHQs === "function" ? this.api.listHQs() : null;
      if (!Array.isArray(list)) return null;
      return list.find((hq) => (hq?.status ?? "active") === "active" && Array.isArray(hq.crew) && hq.crew.includes(actor.uuid)) ?? null;
    } catch (err) {
      console.warn(`${MODULE_ID} | couldn't read the Headquarters from Neon Hub`, err);
      return null;
    }
  },

  /** The upgraded rooms that let a Role do Maker work: { medbay, serverRoom }. */
  rooms(actor) {
    if (!actor) return { medbay: false, serverRoom: false };
    try {
      if (typeof this.api?.hq?.maker === "function") {
        const r = this.api.hq.maker(actor) ?? {};
        return { medbay: !!r.medtech, serverRoom: !!r.netrunner };
      }
    } catch (err) {
      console.warn(`${MODULE_ID} | couldn't ask Neon Hub about the Headquarters' rooms`, err);
      return { medbay: false, serverRoom: false };
    }
    const imps = this.of(actor)?.improvements ?? {};
    const up = (k) => !!imps[k]?.owned && (Number(imps[k].upgrades) || 0) >= 1;
    return { medbay: up("medbay"), serverRoom: up("serverRoom") };
  },

  /** Is the Medbay ("medbay") or Server Room ("serverRoom") of the character's Headquarters upgraded? */
  upgraded(actor, key) {
    return !!this.rooms(actor)[key];
  },

  /** The Deep Dive Suite of the character's Headquarters (see above), or null. */
  deepDive(actor) {
    if (!actor) return null;
    try {
      const s = typeof this.api?.hq?.deepDive === "function" ? this.api.hq.deepDive(actor) : null;
      return s && typeof s === "object" && Number(s.tier) >= 1 ? s : null;
    } catch (err) {
      console.warn(`${MODULE_ID} | couldn't ask Neon Hub about the Deep Dive Suite`, err);
      return null;
    }
  }
};
