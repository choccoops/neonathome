/**
 * A Relic Biochip (2.0) in a living head (Item Compendium (2070), Iconics). It does nothing until the day its
 * bearer would have died; they wake with the engram in their head, and from then on:
 *   - EMP is Stability (STAB), which starts at 10; Empathy Checks go by the EMP they started the game with;
 *   - no Humanity Loss from anything, and no cyberpsychosis;
 *   - every week STAB drops by 2d6, 4d6 once it has been below 5; a restful week (the GM's call) rolls 1d6 less;
 *   - it never comes back, and the Stability Chart says what each step down brings.
 * A Relic 1.0 only shows its engram to its bearer: nothing to keep track of.
 *
 * Pure: the numbers. The rolls, the cards and the character's flag are in home/relic-ops.js.
 */
export const RELIC = /^relic biochip \(?2\.0\)?/i;
export const RELIC_FLAG = "relic";
export const STAB_START = 10;
/**
 * What the weekly dice come off. "stab": straight off STAB, as the entry reads (a few weeks to live). "track": off a
 * track of 100, ten to a point of STAB, the way Humanity stands behind EMP (a few months).
 */
export const SCALES = { stab: 1, track: 10 };
/** Maximum HP lost for good, by the STAB reached. */
export const HP_ROWS = { 5: 5, 3: 5 };
/** From this STAB down the GM can call for 1d6 more at a dramatic moment. */
export const MOMENT_STAB = 8;
/** From this STAB down, a 6 on such a die puts the engram in charge for an hour. */
export const TAKEOVER_STAB = 5;
export const WEEK = 7;

const int = (v, d = 0) => (Number.isFinite(Number(v)) ? Math.floor(Number(v)) : d);

/** A character's Relic record as kept: { awake, points, scale, emp, at: { cal, day } | null }. */
export function normalizeRelic(raw) {
  const scale = int(raw?.scale, 1) === SCALES.track ? SCALES.track : SCALES.stab;
  const top = STAB_START * scale;
  const at = raw?.at && Number.isFinite(Number(raw.at.day)) ? { cal: String(raw.at.cal ?? "world"), day: int(raw.at.day) } : null;
  return { awake: !!raw?.awake, points: Math.max(0, Math.min(top, int(raw?.points, top))), scale, emp: Math.max(0, int(raw?.emp)), at };
}

/** STAB, 0 to 10. */
export const stabOf = (relic) => Math.max(0, Math.min(STAB_START, Math.floor((Number(relic?.points) || 0) / (Number(relic?.scale) || 1))));

/** The d6 a week costs: 2, or 4 below STAB 5; one less for a restful week. */
export const weekDice = (stab, restful = false) => Math.max(0, (Number(stab) < 5 ? 4 : 2) - (restful ? 1 : 0));

/** The chart's rows reached going down from one STAB to another, highest first (waking reaches row 10). */
export function rowsReached(before, after) {
  const out = [];
  for (let n = Math.min(STAB_START, int(before) - 1); n >= Math.max(0, int(after)); n--) out.push(n);
  return out;
}

/** Maximum HP gone at this STAB. */
export const hpLost = (stab) => Object.entries(HP_ROWS).reduce((n, [row, hp]) => n + (Number(stab) <= Number(row) ? hp : 0), 0);

/**
 * Stability going down by what was rolled, pure.
 * @returns {{ relic: object, before: number, after: number, lost: number, rows: number[] }}
 */
export function loseStability(relic, amount) {
  const r = normalizeRelic(relic);
  const before = stabOf(r);
  const lost = Math.min(r.points, Math.max(0, int(amount)));
  const next = { ...r, points: r.points - lost };
  const after = stabOf(next);
  return { relic: next, before, after, lost, rows: rowsReached(before, after) };
}

/** Whole weeks gone by since the last one counted, on the same calendar. */
export function weeksDue(relic, today) {
  if (!relic?.awake || !relic.at || !today || relic.at.cal !== today.cal) return 0;
  return Math.max(0, Math.floor((Number(today.day) - relic.at.day) / WEEK));
}
