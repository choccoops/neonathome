import { MODULE_ID } from "../constants.js";
import { CPR } from "../cpr.js";
import { HomeOps, RuleBlock } from "./ops.js";
import { HQ } from "./hq.js";
import { PRICE_CATEGORIES, priceCategory } from "../data/maintenance.js";
import { MEDTECH_MAKER, MEDTECH_MAKER_POINTS, RANK_MAKER, rankMakers } from "../data/drugs.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const esc = (s) => Handlebars.escapeExpression(String(s ?? ""));

/**
 * Who can do Maker work of a kind, and as what: "tech" (a Tech's Maker), a Medtech's Specialty at
 * 4 points or more (ripperdoc, cryo: The Medtech as Maker), "chem" (a Medtech with 4 points in Pharmaceuticals, or any
 * Medtech in a Headquarters with an upgraded Medbay: drugs, poisons and pharmaceuticals) or "net"
 * (a Netrunner at Interface 5, or any in a Headquarters with an upgraded Server Room: decks,
 * Hardware and Programs). Chapter 04.
 * @param {string} [kind] - fabricate, upgrade or invent (default: any)
 * @returns {string[]}
 */
export function makerDomains(actor, kind = null) {
  const roles = CPR.roles(actor);
  const out = [];
  if (roles.tech !== undefined) out.push("tech");
  if (roles.medtech !== undefined) {
    for (const [k, m] of Object.entries(MEDTECH_MAKER)) {
      if ((!kind || m.kinds.includes(kind)) && CPR.abilityRank(actor, m.ability) >= MEDTECH_MAKER_POINTS) out.push(k);
    }
  }
  out.push(...rankMakers(roles, HQ.rooms(actor), kind, { chem: CPR.abilityRank(actor, RANK_MAKER.chem.ability) }));
  return out;
}

/** What an upgraded Medbay adds to a Ripperdoc's and a Cryosystem Medtech's Maker work (Chapter 13). */
export const MEDBAY_EXPERTISE = {
  ripperdoc: { ability: "Surgery Skill", inPlaceOf: "Surgery" },
  cryo: { ability: "Medical Tech Skill" }
};

/**
 * The Expertise a Headquarters' upgraded room adds to a Role's Maker work there: a Medtech's
 * Medical Tech Skill (Medbay), a Netrunner's Interface Rank (Server Room). Null without the room.
 * @returns {{value: number, source: string}|null}
 */
export function roomExpertise(actor, domain) {
  // The Medbay does the same for the other two Medtech Specialties: a Ripperdoc's whole Surgery Skill
  // on cyberware (4 points: 8 added; `replaces` names the Specialty points it stands in for, so they
  // aren't added as well), and the Medical Tech Skill on cryo gear.
  const med = MEDBAY_EXPERTISE[domain];
  if (med) {
    if (!HQ.upgraded(actor, "medbay")) return null;
    const value = CPR.abilityRank(actor, med.ability);
    if (!(value > 0) || (med.inPlaceOf && value <= CPR.abilityRank(actor, med.inPlaceOf))) return null;
    return { value, source: L(`NEONHOME.Maker.Room.${domain}`), ...(med.inPlaceOf ? { replaces: med.inPlaceOf } : {}) };
  }
  const m = RANK_MAKER[domain];
  if (!m || !HQ.upgraded(actor, m.room)) return null;
  const value = m.expertise ? CPR.abilityRank(actor, m.expertise) : CPR.roles(actor)[m.role] ?? 0;
  return value ? { value, source: L(`NEONHOME.Maker.Room.${domain}`) } : null;
}

/** The Medtech as Maker's own work: a Ripperdoc blueprinting a real piece of cyberware. */
export const MakerOps = {
  /**
   * A Ripperdoc (4+) blueprints a real piece of cyberware they've sourced, before fabricating it: a
   * blueprint of it (the piece is the item it makes).
   */
  async blueprintPiece(actor, itemId) {
    if (!makerDomains(actor, "fabricate").includes("ripperdoc")) throw new RuleBlock(L("NEONHOME.Medtech.NeedRipperdoc", { name: actor.name }));
    const piece = actor.items.get(itemId);
    if (!piece || piece.type !== "cyberware" || piece.getFlag(MODULE_ID, "blueprint")) throw new RuleBlock(L("NEONHOME.Medtech.NeedPiece"));
    const makes = piece.toObject();
    for (const k of ["_id", "folder", "sort", "ownership", "_stats"]) delete makes[k];
    if (makes.system?.equipped) makes.system.equipped = "owned";
    if (makes.system && "isInstalled" in makes.system) makes.system.isInstalled = false;
    const value = Number(piece.system?.price?.market) || 0;
    const category = PRICE_CATEGORIES[Math.max(0, priceCategory(value))].key;
    const data = {
      name: L("NEONHOME.Blueprint.Name", { name: piece.name }),
      type: "gear",
      img: "icons/svg/book.svg",
      system: {
        description: { value: `<p>${esc(L("NEONHOME.Medtech.BlueprintOf", { item: piece.name, name: actor.name }))}</p>` },
        price: { market: value },
        amount: 1,
        equipped: "owned",
        concealable: { concealable: true, isConcealed: false }
      },
      flags: { [MODULE_ID]: { blueprint: { name: piece.name, category, value, text: "", skill: "Cybertech", inventor: actor.name, makes } } }
    };
    const [bp] = await actor.createEmbeddedDocuments("Item", [data], { [MODULE_ID]: { checked: true } });
    await ChatMessage.create({ content: HomeOps._card("fa-solid fa-scroll", L("NEONHOME.Medtech.Blueprinted", { name: esc(actor.name), item: esc(piece.name) })), speaker: ChatMessage.getSpeaker({ actor }) });
    return bp;
  }
};
