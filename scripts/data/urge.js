/**
 * Dark Urge (Cyberpunk: The Unification Era, Chapter 17): a street drug or a habit that has to be fed.
 * Each week an itch roll against the drug's Secondary DV; failed or given in to, the urge is on, and a
 * week that ends with it on and unfed costs Humanity. Pure: the numbers. The rolls and cards are in
 * home/urge-ops.js.
 */
import { int } from "./util.js";
import { STREET_DRUGS, MIXED_DRUGS } from "./drugs.js";

/** Actor flag: where the week stands. */
export const URGE_FLAG = "urge";
const WEEK = 7;

/** What the first dose each week does for someone with the perk, by drug. */
export const FIRST_DOSE = {
  "Blue Glass": "No flash-outs in combat.",
  Boost: "INT +3 instead of +2.",
  Smash: "+3 instead of +2 to its Skills.",
  Synthcoke: "No paranoia, and +2 to Initiative.",
  "White Lace": "No Humanity Loss from the dose, unless the urge is on.",
  "Red Lace": "No Humanity Loss from the dose, unless the urge is on."
};
export const FIRST_DOSE_OTHER = "Its Primary Effect lasts twice as long, or the GM picks something of that size.";
export const firstDoseOf = (drug) => FIRST_DOSE[drug] ?? FIRST_DOSE_OTHER;

/**
 * The drugs an urge can be for: every street and mixed drug but Immunoblockers, Brainfog and Dark Mirror. Chapter 08 heads both
 * tables' last column "Secondary (addiction)", so none of them can be ruled out from the data.
 */
export const URGE_DRUGS = [...STREET_DRUGS, ...MIXED_DRUGS]
  .filter(([name]) => !/immunoblocker|brainfog|dark mirror/i.test(name))
  .map(([name, , lasts, primary, dv]) => ({ name, lasts, primary, dv }));

export const urgeDrug = (name) => URGE_DRUGS.find((d) => d.name.toLowerCase() === String(name ?? "").toLowerCase()) ?? null;

/** The itch's DV: the drug's Secondary DV, or null until a drug is picked. */
export const urgeDv = (pick) => urgeDrug(pick?.drug)?.dv ?? null;

const day = (raw) => (raw && raw.day !== null && Number.isFinite(Number(raw.day)) ? { cal: String(raw.cal ?? "world"), day: Math.floor(Number(raw.day)) } : null);

/**
 * The week as kept: itched (this week's itch is settled), on (the urge is on), fed, dosed (the first
 * dose is used), unfed (weeks in a row that ended unfed), at (the day the week began), acted (the last
 * day they acted before deciding).
 */
export function normalizeUrge(raw) {
  return { itched: !!raw?.itched, on: !!raw?.on, fed: !!raw?.fed, dosed: !!raw?.dosed, unfed: int(raw?.unfed), at: day(raw?.at), acted: day(raw?.acted) };
}

/** Whole weeks gone by since this one began, on the same calendar. */
export function urgeWeeksDue(urge, today) {
  if (!urge?.at || !today || urge.at.cal !== today.cal) return 0;
  return Math.max(0, Math.floor((Number(today.day) - urge.at.day) / WEEK));
}

/** What the week costs if it ends now: { unfed: the run it makes, dice: the d6 of Humanity Loss }. */
export function closeWeek(urge) {
  // a week whose itch was never rolled neither adds to the run nor ends it
  if (!urge.itched) return { unfed: urge.unfed, dice: 0 };
  if (!urge.on || urge.fed) return { unfed: 0, dice: 0 };
  return { unfed: urge.unfed + 1, dice: urge.unfed ? 2 : 1 };
}

/**
 * End the week and begin the next, with its itch rolled (total against dv) or given in to.
 * @returns {{ urge: object, passed: boolean, dice: number }} dice: the d6 the week that ended costs
 */
export function openWeek(urge, { total = null, dv, giveIn = false, today }) {
  const { unfed, dice } = closeWeek(urge);
  const passed = !giveIn && Number(total) >= dv;
  const at = urgeWeeksDue(urge, today) > 0 ? { cal: urge.at.cal, day: urge.at.day + WEEK } : today;
  return { urge: { ...urge, itched: true, on: !passed, fed: false, dosed: false, unfed: passed ? 0 : unfed, at }, passed, dice };
}

/** The urge fed: the run ends. dose: with a dose of their drug (first: it's this week's first). */
export function feedUrge(urge, { dose = false } = {}) {
  return { urge: { ...urge, fed: true, unfed: 0, dosed: urge.dosed || dose }, first: dose && !urge.dosed };
}

/** Do they act on it before they've decided to: 1d10 over their current EMP. */
export const actsFirst = (roll, emp) => Number(roll) > Number(emp);
