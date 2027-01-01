/**
 * Cooking Your Own and the Medtech as Maker (Cyberpunk: The Unification Era, Core Rules, Chapter 04
 * "The Medtech as Maker", "Mixing Drugs and Poisoning Minds" and the Netrunner's building; Chapter
 * 08 "Cooking Your Own"). Street drugs, poisons and pharmaceuticals are Maker work with Science
 * (Chemistry): no recipes, no kits. Pure: no Foundry calls.
 */

/* ------------------------------------------ */
/*  The Medtech as Maker                      */
/* ------------------------------------------ */

/** Points a Specialty needs before its Maker work opens up. */
export const MEDTECH_MAKER_POINTS = 4;

/**
 * At 4 points in a Specialty a Medtech uses the Maker rules for that Specialty's work: the role
 * ability holding its points, the skill the check is made with, and what it can make.
 * ability: Cyberpunk RED's Medtech ability name; skill: a skill, or "Medical Tech" (TECH + the
 * Medical Tech Skill). The Specialty's points open the work and add nothing to the roll: a
 * Ripperdoc's is TECH + Cybertech + 1d10 and no more (the user's ruling), until a Headquarters'
 * upgraded Medbay adds the Surgery Skill. A Ripperdoc repairs, upgrades, invents and fabricates
 * cyberware; Cryosystem only invents and fabricates (the Medtech Maker table). The table's
 * Pharmaceuticals row (INT + Science (Chemistry)) is RANK_MAKER.chem below, as a Medbay opens it
 * at any number of points.
 */
export const MEDTECH_MAKER = {
  ripperdoc: { ability: "Surgery", skill: "Cybertech", kinds: ["fabricate", "upgrade", "invent"] },
  cryo: { ability: "Medical Tech (Cryosystem Operation)", skill: "Medical Tech", kinds: ["fabricate", "invent"] }
};

/** The Medtech ability whose points unlock the pharmaceuticals, one each (Chapter 04). */
export const PHARMA_ABILITY = "Medical Tech (Pharmaceuticals)";

/** Cryotank and Cryopump gear (what a Cryosystem Medtech makes): by name. */
export const isCryoGear = (item) => /cryo/i.test(String(item?.name ?? ""));

/* ------------------------------------------ */
/*  Makers by Role Rank                       */
/* ------------------------------------------ */

/**
 * Maker work a Role does from a Rank, as if a Tech (the Maker DVs, times and materials), with no
 * Expertise of their own; a crew Headquarters' upgraded room adds one, and lets a lower Rank work
 * there too (Chapter 13).
 *  - chem: a Medtech with 4 points in Pharmaceuticals makes street drugs, poisons and pharmaceuticals with INT +
 *    Science (Chemistry); an upgraded Medbay adds their Medical Tech Skill.
 *  - net: a Netrunner from Interface 5 makes cyberdecks, deck Hardware and Programs with TECH +
 *    Electronics/Security Tech; an upgraded Server Room adds their Interface Rank.
 * role: the Role's key; room: the Headquarters Improvement; expertise: the Role Ability whose Rank
 * the room adds ("" for the Role's own Rank).
 */
export const RANK_MAKER = {
  // Like the other Medtech Specialties: 4 points in Pharmaceuticals, not a Medicine Rank.
  chem: { role: "medtech", ability: PHARMA_ABILITY, points: MEDTECH_MAKER_POINTS, skill: "Science (Chemistry)", stat: "int", room: "medbay", expertise: "Medical Tech Skill", kinds: ["fabricate", "upgrade", "invent"] },
  net: { role: "netrunner", rank: 5, skill: "Electronics/Security Tech", stat: "tech", room: "serverRoom", expertise: "", kinds: ["fabricate", "upgrade", "invent"] }
};

/** The skill and STAT a dose is made with, whoever makes it (a Tech Fabricates one with it too). */
export const DOSE_SKILL = "Science (Chemistry)";
export const DOSE_STAT = "int";

/**
 * A dose: a street drug, a pharmaceutical, or a poison (Cyberpunk RED's drug items; poisons and
 * biotoxins by name, as gear or ammunition).
 * @param {{type?: string, name?: string}} item
 */
export const isDose = (item) => item?.type === "drug" || /poison|biotoxin|\btoxin\b|venom/i.test(String(item?.name ?? ""));

/** What a Netrunner builds: a cyberdeck, a Program (quickhacks included), or deck Hardware. */
export const isNetGear = (item) => item?.type === "cyberdeck" || item?.type === "program" || (item?.type === "itemUpgrade" && item?.system?.type === "cyberdeck");

/**
 * Which rank-makers a character can work as: at the Rank (a Netrunner's Interface) or the points in
 * its Specialty (a Medtech's Pharmaceuticals), or regardless in a Headquarters whose room is upgraded.
 * @param {object} roles - { medtech: 6, netrunner: 3 } (CPR.roles)
 * @param {object} rooms - { medbay: true, serverRoom: false }: the upgraded rooms of their Headquarters
 * @param {string} [kind] - fabricate, upgrade or invent
 * @param {object} [points] - { chem: 4 }: the points held in a maker's Specialty, where it goes by points
 */
export function rankMakers(roles = {}, rooms = {}, kind = null, points = {}) {
  const open = (k, m) => (m.points ? (Number(points[k]) || 0) >= m.points : roles[m.role] >= m.rank);
  return Object.entries(RANK_MAKER)
    .filter(([k, m]) => roles[m.role] !== undefined && (!kind || m.kinds.includes(kind)) && (open(k, m) || !!rooms[m.room]))
    .map(([k]) => k);
}

/* ------------------------------------------ */
/*  Street drugs                              */
/* ------------------------------------------ */

/** The street drugs (Chapter 08): [name, eb a dose, lasts, primary, secondary DV, secondary], as MIXED_DRUGS. */
export const STREET_DRUGS = [
  ["Black Lace", 50, "24 hours", "2d6 HL (returned if you resist). Ignore Seriously Wounded.", 17, "HL kept. REF −2 unless dosed."],
  ["Blue Glass", 20, "4 hours", "Random \"flash-outs\": lose your Action that Turn.", 15, "Flash out about once an hour; dosing now stops flash-outs."],
  ["Boost", 50, "24 hours", "INT +2 (can exceed 8).", 17, "INT −2."],
  ["Smash", 10, "4 hours", "+2 Dance, Contortionist, Conversation, Human Perception, Persuasion, Acting.", 15, "−2 to those Skills; cravings."],
  ["Synthcoke", 20, "4 hours", "REF +1 (can exceed 8). Paranoia.", 15, "REF −2 unless dosed; cravings."],
  ["White Lace", 20, "12 hours", "1d6 HL (returned if resisted). Ignore Seriously Wounded (non-Black Lace users); Lace addicts lose their penalties.", 15, "HL kept; addicted to Black Lace."],
  ["Red Lace", 110, "24 hours", "Non-addicts 1d6 HL. Melee crits on 5s and 6s. Black Lace addicts lose the REF penalty.", 17, "DEX −2 unless dosed."],
  ["Immunoblockers", 100, "1 month", "Restore 2d6 Humanity (up to your therapy maximum).", 21, "Gains lost; −2 for 20 Rounds; 4d6 HL unless you take 2 more doses as an Action."]
];

/* ------------------------------------------ */
/*  The Mixed Drugs                           */
/* ------------------------------------------ */

/**
 * The Mixed Drugs (Chapter 08): [name, eb a dose ready-made, lasts, primary, secondary DV,
 * secondary]. The price sets the Maker DV, time and materials.
 */
export const MIXED_DRUGS = [
  ["Lite-Smash", 20, "2 hours", "+1 Dance, Contortionist, Conversation, Human Perception, Persuasion, Acting.", 11, "As Smash."],
  ["Smokestack", 10, "10 minutes", "+1 COOL.", 13, "COOL −1; cravings."],
  ["WakeUP!", 20, "1 hour", "Ignore a Rough Night; extra working hours a day by lifestyle.", 9, "−1 to all actions; cravings."],
  ["Fishnet", 50, "1 hour", "1d6 HL (returned if you resist). Ignore Seriously Wounded.", 15, "HL kept. REF −2 unless dosed."],
  ["The Juice", 100, "3 seconds", "The most addictive thing there is. Even if you resist, you think about it for a day.", 17, "1 HL every day without it. Nothing else has taste."],
  ["Stardust", 500, "4 hours", "+2 COOL and Charismatic Impact.", 17, "−1 to both; −2 before any scheduled performance unless dosed."],
  ["Suitup", 500, "2 hours", "No Medium armor penalties; Heavy armor penalties are −2.", 15, "−2 REF, DEX and MOVE in any armor unless dosed (stacks)."],
  ["Evil Tina", 500, "24 hours", "In a braindance within the hour: +4 to Checks there, and you know it's a BD. Otherwise a lucid coma: face your demons for 2d6 Humanity, or dodge them for 1d6 HL.", 15, "Trapped in the dream until DV20 Concentration (one try an hour); then addicted."],
  ["DumDum", 500, "12 hours", "Happy and fuzzy. Another player co-controls you, a bit goofier than usual. You won't walk into harm.", 13, "You sometimes mimic the people around you."],
  ["Bee-Happy (BH-5)", 500, "24 hours", "Calm and positive. 7 Humanity armor: subtract it from any HL except new chrome; each HL that gets through ablates it by 1.", 15, "All HL doubled (chrome included) unless dosed. Nightmares."],
  ["Brainfog", 1000, "1 minute", "Erases memory: 1 dose the last hour, 2 a day, 3 a week, 4 a month, 5 a year, 6+ five years. −1 to everything. Memory returns when it wears off.", 13, "The memories are gone for good. Therapy can bring some back."],
  ["Time-2-Battle (T2B)", 500, "10 minutes", "Combat looks like a turn-based game: you see everyone's HP, and can trade your Move Action for a second, different Action.", 15, "Game UI floods reality: −2 COOL and WILL; DV15 Concentration when it glitches or 1d6 HL."],
  ["Jitterbug", 1000, "1 hour", "+4 Melee, Evasion and Dance; −1 COOL, Stealth and Ranged. No rushing penalties. Running gives attackers −2 to hit you. You can't end a Turn without moving; restrained, you take 1d6 HL.", 17, "Move Action or Action each Turn unless dosed. The world runs too fast or too slow."],
  ["Dark Mirror", 1500, "24 hours", "You become someone else: a new character with the same gear, chrome, EMP, BODY, REF, WILL and DEX; MOVE, COOL and LUCK and Skills can swap.", 12, "You flip between selves when you sleep; remembering takes DV15 Concentration. Three straight weeks of Addiction Therapy cures it."]
];

const P = (s) => `<p>${s}</p>`;

/** A mixed drug as a Cyberpunk RED drug item. */
export function mixedDrugItem(row, moduleId) {
  const [name, eb, lasts, primary, dv, secondary] = row;
  return {
    name,
    type: "drug",
    img: "icons/svg/pill.svg",
    system: {
      description: { value: P(`<b>Mixed drug.</b> Lasts ${lasts}.`) + P(`<b>Primary:</b> ${primary}`) + P(`<b>Secondary (DV${dv}):</b> ${secondary}`) },
      price: { market: eb },
      amount: 1,
      equipped: "owned",
      concealable: { concealable: true, isConcealed: false }
    },
    flags: { [moduleId]: { drug: { dv, lasts } } }
  };
}
