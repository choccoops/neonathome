import { MODULE_ID, SYSTEM_ID } from "../constants.js";
import { setFlagWhole } from "../flags.js";
import { Compat } from "../compat.js";
import { CPR } from "../cpr.js";
import { HomeOps, RuleBlock } from "./ops.js";
import { MaintOps } from "./maint-ops.js";
import { UrgeOps } from "./urge-ops.js";
import { IPOps } from "./ip-ops.js";
import { FAMILIES } from "../data/ip.js";
import { URGE_DRUGS, firstDoseOf, urgeDrug } from "../data/urge.js";
import {
  PERKS_FLAG, FOUNDED_FLAG, ADD_MOVE_LEVEL, MAX_MOVES, FORM_MOVES, PERK_BY_ID, STATS, normalizeRecord, normalizePick, pickDone, pointsPaid, points,
  checkPerk, dormant, blockers, perkChanges, isOldRecord, renamedPerk, checkSchool, formsOf, movesOf
} from "../data/perks.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const esc = (s) => Handlebars.escapeExpression(String(s ?? ""));

/** The same HTML, whichever way it's written: Foundry's server rewrites &#x27; as ' and <br> as <br /> when it stores it. */
const plain = (html) => String(html ?? "").replace(/<br\s*\/?>/g, "<br>").replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&#x3D;/g, "=").replace(/&#x60;/g, "`");
const sameText = (a, b) => plain(a) === plain(b);

export { PERKS_FLAG };
/** ActiveEffect flag: the perk an effect is (its id), and that Neon At Home switched it off. */
export const PERK_EFFECT = "perk";
export const PERK_DORMANT = "perkDormant";

/** Each branch's icon. */
export const BRANCH_ICONS = {
  general: "fa-solid fa-star", int: "fa-solid fa-brain", will: "fa-solid fa-shield-heart", cool: "fa-solid fa-glasses",
  emp: "fa-solid fa-hand-holding-heart", tech: "fa-solid fa-microchip", ref: "fa-solid fa-bolt", luck: "fa-solid fa-clover",
  body: "fa-solid fa-dumbbell", dex: "fa-solid fa-person-running", role: "fa-solid fa-id-badge", specialty: "fa-solid fa-crosshairs",
  freeCity: "fa-solid fa-city"
};

/** The CPR effect-sheet category of a change's key. */
function category(key) {
  if (key.startsWith("system.stats.")) return "stat";
  if (["bonuses.allActions", "bonuses.allActionsHands", "bonuses.allActionsSpeech"].includes(key)) return "misc";
  if (["bonuses.universalAttack", "bonuses.universalDamage", "bonuses.aimedShot", "bonuses.initiative", "bonuses.melee", "bonuses.ranged"].includes(key)) return "combat";
  // Role Ability bonuses aren't in the skill list of CPR's effect sheet: shown as a custom key
  if (["bonuses.fabricationExpertise", "bonuses.upgradeExpertise"].includes(key)) return "custom";
  return "skill";
}

/**
 * The Perk System (Chapter 17): buying perks with Perk Points, each owned perk an Active Effect on
 * the character (switched on and off from the sheet or the tree), the GM's awards, refunds and
 * confirmations, and perks switching off while a requirement isn't met.
 */
export const PerkOps = {
  record(actor) {
    return normalizeRecord(actor?.getFlag?.(MODULE_ID, PERKS_FLAG));
  },

  async _save(actor, record) {
    await setFlagWhole(actor, PERKS_FLAG, record);
  },

  /**
   * A record from before a perk became another (1.35.0: Dark Appetite is Dark Urge). It already reads as
   * the new perk (data/perks.js); here it's written that way, its effect on the sheet carried over as it
   * was (switched off stays off), and the character's players told once.
   */
  async migrate(actor) {
    for (const e of actor.effects ?? []) {
      const was = e.getFlag(MODULE_ID, PERK_EFFECT);
      const id = renamedPerk(was);
      if (!id || this.effect(actor, id)) continue;
      const name = L("NEONHOME.Perks.EffectName", { perk: PERK_BY_ID.get(id).name });
      await e.update({ name: e.name === "Perk: Dark Appetite" ? name : String(e.name).replace("Dark Appetite", PERK_BY_ID.get(id).name), [`flags.${MODULE_ID}.${PERK_EFFECT}`]: id });
    }
    const raw = actor.getFlag(MODULE_ID, PERKS_FLAG);
    if (!isOldRecord(raw)) return;
    await this._save(actor, this.record(actor));
    if (!raw.owned?.some?.((o) => o?.id === "darkAppetite")) return;
    await ChatMessage.create({
      content: HomeOps._card("fa-solid fa-diagram-project", L("NEONHOME.Urge.Migrated", { name: esc(actor.name) })),
      whisper: HomeOps._owners(actor),
      speaker: ChatMessage.getSpeaker({ actor })
    });
  },

  /** Start a character's record: the Role ranks they have now are their starting ranks. */
  async ensure(actor) {
    if (actor.isOwner) await this.migrate(actor);
    const rec = this.record(actor);
    if (rec.started) return rec;
    const next = { ...rec, started: true, baseline: { ...CPR.roles(actor), ...rec.baseline } };
    if (actor.isOwner) await this._save(actor, next);
    return next;
  },

  /** What requirements read on a character (see data/perks.js). */
  sheet(actor) {
    const stats = {};
    for (const s of STATS) stats[s] = Number(foundry.utils.getProperty(actor, `system.stats.${s}.value`)) || 0;
    const items = [...(actor?.items ?? [])];
    return {
      stats,
      empMax: CPR.emp(actor).max,
      skills: items.filter((i) => i.type === "skill").map((i) => ({ name: i.name, level: Number(i.system?.level) || 0, category: i.system?.category ?? "", type: i.system?.skillType ?? "" })),
      roles: CPR.roles(actor),
      lifestyle: MaintOps.lifestyle(actor).tier,
      weapons: items.filter((i) => i.type === "weapon").map((i) => i.system?.weaponType),
      shield: items.some((i) => i.type === "armor" && i.system?.isShield),
      cyber: items.filter((i) => i.type === "cyberware" && i.system?.isInstalled).map((i) => ({ type: i.system?.type, foundational: !!i.system?.isFoundational }))
    };
  },

  /** STATs and HP before effects: what STAT caps count from. */
  base(actor) {
    const src = actor?._source?.system ?? actor?.system ?? {};
    const stats = {};
    for (const s of STATS) stats[s] = Number(src.stats?.[s]?.value) || 0;
    const hp = foundry.utils.getProperty(actor, "system.derivedStats.hp") ?? {};
    const skills = [...(actor?.items ?? [])].filter((i) => i.type === "skill")
      .map((i) => ({ name: i.name, stat: i.system?.stat ?? "", category: i.system?.category ?? "", type: i.system?.skillType ?? "" }));
    return { stats, hp: { value: Number(hp.value) || 0, max: Number(hp.max) || 0 }, skills, roles: CPR.roles(actor) };
  },

  points(actor, record = this.record(actor)) {
    return points(record, CPR.roles(actor));
  },

  inCombat(actor) {
    const c = game.combat;
    return !!c?.started && !!c.combatants?.some?.((x) => x.actor === actor || x.actorId === actor.id);
  },

  effect(actor, id) {
    return actor.effects?.find?.((e) => e.getFlag?.(MODULE_ID, PERK_EFFECT) === id) ?? null;
  },

  /* ---------------------------------------- */
  /*  Buying                                  */
  /* ---------------------------------------- */

  /**
   * Buy a perk with Perk Points: outside combat, every requirement met, the points there (p.88).
   * The GM can grant one anyway (free: it costs no points). A "+1 to one STAT" perk asks which;
   * Dark Urge asks what for, School of One which of its two.
   * @param {object} [opts] - { stat, pick, force (GM: skip the requirements), free (GM: no points) }
   *   pick, for Dark Urge: { kind: "drug"|"habit", drug, habit }; for School of One: { kind: "form"|"move",
   *   form: the new Form's name, or the Skill name of one they have, moves: [{ name, text }] }
   */
  async buy(actor, id, { stat = null, pick = null, force = false, free = false } = {}) {
    const perk = PERK_BY_ID.get(id);
    if (!perk) throw new RuleBlock(L("NEONHOME.Error.NotFound"));
    const gm = game.user.isGM;
    if ((force || free) && !gm) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
    const record = await this.ensure(actor);
    const why = blockers(perk, this.sheet(actor), record, CPR.roles(actor), { inCombat: this.inCombat(actor) })
      .filter((b) => !(force && ["reqs", "slot", "combat", "gone"].includes(b)) && !(free && b === "points"));
    if (why.length) throw new RuleBlock(L(`NEONHOME.Perks.Block.${why[0]}`, { name: actor.name, perk: perk.name }));
    let choice = stat;
    if (perk.fx?.some((f) => f.choose) && !STATS.includes(choice)) {
      choice = await this.askStat(actor, perk);
      if (!choice) return null;
    }
    let chosen = null;
    if (perk.ask) {
      chosen = this._pick(actor, perk, pick ?? await (perk.ask === "urge" ? this.askUrge(actor) : this.askSchool(actor, { force })), { force });
      if (!chosen) return null;
      // the dialog may have stood open: buy against the record as it is now
      if (blockers(perk, this.sheet(actor), this.record(actor), CPR.roles(actor)).includes("points") && !free) throw new RuleBlock(L("NEONHOME.Perks.Block.points", { name: actor.name, perk: perk.name }));
      if (chosen.kind === "form") chosen.skill = await this._found(actor, chosen);
    }
    const fiend = record.owned.some((o) => o.id === "perkFiend") && id !== "perkFiend";
    const now = perk.ask ? this.record(actor) : record;
    const bought = { id, at: Date.now(), stat: choice, free, uid: foundry.utils.randomID(), pick: chosen };
    await this._save(actor, { ...now, owned: [...now.owned, bought] });
    if (perk.ask === "urge") await UrgeOps.begin(actor);
    if (perk.ask === "school") await this._writeMoves(actor, bought);
    await this.sync(actor);
    await ChatMessage.create({
      content: HomeOps._card("fa-solid fa-diagram-project", L(`NEONHOME.Perks.Card.bought${free ? "Free" : ""}`, {
        name: esc(actor.name), perk: esc(perk.name), cost: perk.cost, stat: choice ? L(`NEONHOME.Perks.Stat.${choice}`) : ""
      }) + (choice ? ` <small>(${L("NEONHOME.Perks.Raised", { stat: L(`NEONHOME.Perks.Stat.${choice}`) })})</small>` : "") + (chosen ? `<br>${esc(this.pickLabel(actor, id, chosen))}` : "")),
      speaker: ChatMessage.getSpeaker({ actor })
    });
    if (fiend) await this.perkFiend(actor);
    return this.record(actor);
  },

  /** Perk Fiend (p.90): each perk bought after it, flip a coin. Heads, a Perk Point; tails, 2d6 Humanity Loss. */
  async perkFiend(actor) {
    const coin = await new Roll("1d2").evaluate();
    const heads = coin.total === 1;
    let loss = 0;
    if (heads) await this.award(actor, 1, L("NEONHOME.Perks.FiendReason"), { quiet: true, gmCheck: false });
    else {
      const roll = await new Roll("2d6").evaluate();
      loss = roll.total;
      await CPR.changeHumanity(actor, -loss, L("NEONHOME.Perks.FiendReason"));
    }
    await ChatMessage.create({
      content: HomeOps._card("fa-solid fa-coins", L(`NEONHOME.Perks.Fiend.${heads ? "heads" : "tails"}`, { name: esc(actor.name), n: loss })),
      rolls: [coin],
      speaker: ChatMessage.getSpeaker({ actor })
    });
    return { heads, loss };
  },

  /** Which STAT a "+1 to one STAT" perk raises (one that isn't at its cap yet). */
  async askStat(actor, perk) {
    const fx = perk.fx.find((f) => f.choose);
    const base = this.base(actor);
    const options = STATS.filter((s) => base.stats[s] < Math.min(fx.cap, 10))
      .map((s) => `<option value="${s}">${esc(L(`NEONHOME.Perks.Stat.${s}`))} (${base.stats[s]})</option>`).join("");
    if (!options) throw new RuleBlock(L("NEONHOME.Perks.AllCapped", { cap: fx.cap }));
    return Compat.DialogV2.prompt({
      window: { title: perk.name, icon: "fa-solid fa-arrow-up" },
      content: `<p>${esc(L("NEONHOME.Perks.PickStat", { cap: fx.cap }))}</p><div class="form-group"><select name="stat">${options}</select></div>`,
      classes: ["neon-home-dialog"],
      rejectClose: false,
      ok: { label: L("NEONHOME.Perks.Unlock"), callback: (event, button) => button.form.elements.stat.value }
    });
  },

  /* ---------------------------------------- */
  /*  Dark Urge and School of One: the choice  */
  /* ---------------------------------------- */

  _skills(actor) {
    return [...(actor?.items ?? [])].filter((i) => i.type === "skill").map((i) => ({ id: i.id, name: i.name, level: Number(i.system?.level) || 0, type: i.system?.skillType ?? "" }));
  },

  /** A choice checked against the rules, ready to keep; null when its dialog was closed. */
  _pick(actor, perk, raw, { force = false } = {}) {
    if (!raw) return null;
    if (perk.ask === "urge") {
      const pick = normalizePick(perk.id, raw);
      if (!pickDone(perk.id, pick)) throw new RuleBlock(L("NEONHOME.Urge.Incomplete"));
      return pick;
    }
    const known = FAMILIES.martialArt.suggest.map((n) => `Martial Arts (${n})`);
    const { why, pick } = checkSchool(this.record(actor), raw, { skills: this._skills(actor), known, force });
    if (why) throw new RuleBlock(L(`NEONHOME.School.Why.${why}`, { form: pick.form, n: ADD_MOVE_LEVEL, max: MAX_MOVES }));
    return pick;
  },

  /** A new Form, as Cyberpunk RED keeps a Martial Arts Form: a Skill (×2) on DEX, at Level 1. Returns its id. */
  async _found(actor, pick) {
    const fam = FAMILIES.martialArt;
    const data = IPOps._skillData(pick.form, fam);
    data.system.level = 1;
    data.flags = { [MODULE_ID]: { [FOUNDED_FLAG]: true } };
    const [item] = await actor.createEmbeddedDocuments("Item", [data]);
    return item?.id ?? "";
  },

  /** The Skill an owned School of One is about. */
  _form(actor, pick) {
    return actor.items.get(pick.skill) ?? actor.items.find((i) => i.type === "skill" && i.name.toLowerCase() === pick.form.toLowerCase()) ?? null;
  },

  /** Write an owned School of One's Special Moves into its Form's description (off: take them out). The rest of it stays. */
  async _writeMoves(actor, owned, { off = false } = {}) {
    const item = owned.pick && this._form(actor, owned.pick);
    if (!item) return;
    const mark = `nah-move-${owned.uid}`;
    const have = String(item.system?.description?.value ?? "");
    const rest = have.replace(new RegExp(`<div class="nah-special-moves ${mark}">[\\s\\S]*?</div>`), "");
    const rows = owned.pick.moves.filter((m) => m.name || m.text)
      .map((m) => `<p><strong>${esc(m.name || L("NEONHOME.School.Unnamed"))}</strong> ${esc(m.text).replace(/\n+/g, "<br>")}</p>`).join("");
    const next = off || !rows ? rest : `${rest}<div class="nah-special-moves ${mark}"><p><em>${esc(L("NEONHOME.School.Moves"))}</em></p>${rows}</div>`;
    if (next !== have) await item.update({ "system.description.value": next });
  },

  /** A choice in a line: "Habit: gambling (feels like Boost, DV17)", "Founded Martial Arts (Gutter Waltz)". */
  pickLabel(actor, id, pick) {
    if (!pick) return "";
    if (id === "schoolOfOne") return L(`NEONHOME.School.Label.${pick.kind}`, { form: this._form(actor, pick)?.name ?? pick.form });
    const drug = urgeDrug(pick.drug);
    if (pick.kind === "drug") return drug ? L("NEONHOME.Urge.Label.drug", { drug: drug.name, dv: drug.dv }) : L("NEONHOME.Urge.Label.unset");
    const habit = (UrgeOps.state(actor)?.rimbo ? L("NEONHOME.Urge.Intimate") : pick.habit) || L("NEONHOME.Urge.Label.noHabit");
    return drug ? L("NEONHOME.Urge.Label.habit", { habit, drug: drug.name, dv: drug.dv }) : L("NEONHOME.Urge.Label.habitOnly", { habit });
  },

  /** Show only the fields of the kind picked: [data-for] holds the kinds a field is for. */
  _kindFields(arg, event) {
    const root = arg instanceof HTMLElement ? arg : arg?.element ?? event?.target?.element;
    const pick = root?.querySelector("[name=kind]");
    if (!pick) return;
    const sync = () => {
      for (const el of root.querySelectorAll("[data-for]")) el.hidden = el.dataset.for !== pick.value;
    };
    pick.addEventListener("change", sync);
    sync();
  },

  /** What the urge is for: a street drug, or a habit and the drug it feels like. */
  async askUrge(actor, now = null) {
    const opt = (v, label, on) => `<option value="${esc(v)}" ${on ? "selected" : ""}>${esc(label)}</option>`;
    const kind = now?.kind ?? "drug";
    const drugs = [...URGE_DRUGS].sort((a, b) => a.name.localeCompare(b.name)).map((d) => opt(d.name, L("NEONHOME.Urge.Dialog.DrugOption", d), d.name === now?.drug)).join("");
    return Compat.DialogV2.prompt({
      window: { title: PERK_BY_ID.get("darkUrge").name, icon: "fa-solid fa-hand-holding-droplet" },
      position: { width: 460 },
      content: `<div class="form-group"><label>${esc(L("NEONHOME.Urge.Dialog.Kind"))}</label><select name="kind">${["drug", "habit"].map((k) => opt(k, L(`NEONHOME.Urge.Dialog.${k}`), k === kind)).join("")}</select></div>`
        + `<div class="form-group" data-for="habit"><label>${esc(L("NEONHOME.Urge.Dialog.Habit"))}</label><input type="text" name="habit" maxlength="80" value="${esc(now?.habit ?? "")}"></div>`
        + `<div class="form-group"><label>${esc(L("NEONHOME.Urge.Dialog.Drug"))}</label><select name="drug">${drugs}</select></div>`
        + `<p class="hint">${esc(L("NEONHOME.Urge.Dialog.Hint"))}</p>`,
      classes: ["neon-home-dialog"],
      rejectClose: false,
      render: (event, arg) => this._kindFields(arg, event),
      ok: {
        label: L(now ? "NEONHOME.Perks.SaveChoice" : "NEONHOME.Perks.Unlock"),
        callback: (event, button) => Object.fromEntries(["kind", "habit", "drug"].map((n) => [n, button.form.elements[n].value]))
      }
    });
  },

  /** Fields for Special Moves, and the GM's guide to writing one. */
  _moveFields(moves, { only = null, from = 0 } = {}) {
    return moves.map((m, i) => `<fieldset ${only ? `data-for="${only}"` : ""}><legend>${esc(L("NEONHOME.School.Dialog.Move"))}</legend>`
      + `<input type="text" name="name${i + from}" maxlength="80" placeholder="${esc(L("NEONHOME.School.Dialog.MoveName"))}" aria-label="${esc(L("NEONHOME.School.Dialog.MoveName"))}" value="${esc(m.name)}">`
      + `<textarea name="text${i + from}" rows="3" maxlength="1000" placeholder="${esc(L("NEONHOME.School.Dialog.MoveText"))}" aria-label="${esc(L("NEONHOME.School.Dialog.MoveText"))}">${esc(m.text)}</textarea></fieldset>`).join("");
  },

  _moveGuide() {
    return `<details class="nah-move-guide" open><summary>${esc(L("NEONHOME.School.Guide.Title"))}</summary><ul>${["trigger", "roll", "effect", "crit"].map((k) => `<li>${L(`NEONHOME.School.Guide.${k}`)}</li>`).join("")}</ul></details>`;
  },

  _readMoves: (form, n) => Array.from({ length: n }, (_, i) => ({ name: form.elements[`name${i}`]?.value ?? "", text: form.elements[`text${i}`]?.value ?? "" })),

  /** Which of School of One's two: a new Form with two Special Moves, or a third for one they have. */
  async askSchool(actor, { force = false } = {}) {
    const record = this.record(actor);
    const forms = formsOf(this._skills(actor)).filter((s) => (force || s.level >= ADD_MOVE_LEVEL) && movesOf(record, s) < MAX_MOVES);
    const blank = Array.from({ length: FORM_MOVES }, () => ({ name: "", text: "" }));
    return Compat.DialogV2.prompt({
      window: { title: PERK_BY_ID.get("schoolOfOne").name, icon: "fa-solid fa-hand-fist" },
      position: { width: 520 },
      content: `<div class="form-group"><label>${esc(L("NEONHOME.School.Dialog.Kind"))}</label><select name="kind"><option value="form">${esc(L("NEONHOME.School.Dialog.form"))}</option>`
        + `${forms.length ? `<option value="move">${esc(L("NEONHOME.School.Dialog.move"))}</option>` : ""}</select></div>`
        + `<div class="form-group" data-for="form"><label>${esc(L("NEONHOME.School.Dialog.Name"))}</label><input type="text" name="form" maxlength="60"></div>`
        + (forms.length ? `<div class="form-group" data-for="move"><label>${esc(L("NEONHOME.School.Dialog.Form"))}</label><select name="skill">${forms.map((s) => `<option value="${esc(s.id)}">${esc(s.name)} ${s.level}</option>`).join("")}</select></div>` : "")
        + this._moveFields(blank.slice(0, 1)) + this._moveFields(blank.slice(1), { only: "form", from: 1 })
        + `<p class="hint">${esc(L("NEONHOME.School.Dialog.Later"))}</p>${this._moveGuide()}`,
      classes: ["neon-home-dialog"],
      rejectClose: false,
      render: (event, arg) => this._kindFields(arg, event),
      ok: {
        label: L("NEONHOME.Perks.Unlock"),
        callback: (event, button) => {
          const e = button.form.elements;
          return { kind: e.kind.value, form: e.kind.value === "form" ? e.form.value : "", skill: e.kind.value === "move" ? e.skill.value : "", moves: this._readMoves(button.form, FORM_MOVES) };
        }
      }
    });
  },

  _owned(actor, id, uid = null) {
    return this.record(actor).owned.find((o) => o.id === id && (!uid || o.uid === uid)) ?? null;
  },

  async _setPick(actor, owned, pick) {
    const rec = this.record(actor);
    await this._save(actor, { ...rec, owned: rec.owned.map((o) => (o.uid === owned.uid ? { ...o, pick } : o)) });
    await this.sync(actor);
  },

  /** Set what a Dark Urge is for: its player, when it isn't settled yet (it was Dark Appetite); after that, the GM. */
  async setUrge(actor, pick = null) {
    await this.ensure(actor);
    const owned = this._owned(actor, "darkUrge");
    if (!owned) throw new RuleBlock(L("NEONHOME.Urge.NoPerk", { name: actor.name }));
    if (!actor.isOwner) throw new RuleBlock(L("NEONHOME.Error.NoPermission"));
    if (pickDone("darkUrge", owned.pick)) this._gm();
    const next = this._pick(actor, PERK_BY_ID.get("darkUrge"), pick ?? await this.askUrge(actor, owned.pick));
    if (!next) return null;
    await this._setPick(actor, owned, next);
    if (!UrgeOps.state(actor).at) await UrgeOps.begin(actor);
    return next;
  },

  /** Write (or rewrite) the Special Moves of an owned School of One. */
  async setMoves(actor, uid, moves = null) {
    const owned = this._owned(actor, "schoolOfOne", uid);
    if (!owned?.pick) throw new RuleBlock(L("NEONHOME.Error.NotFound"));
    if (!actor.isOwner) throw new RuleBlock(L("NEONHOME.Error.NoPermission"));
    const next = moves ?? await Compat.DialogV2.prompt({
      window: { title: this.pickLabel(actor, "schoolOfOne", owned.pick), icon: "fa-solid fa-hand-fist" },
      position: { width: 520 },
      content: `${this._moveFields(owned.pick.moves)}${this._moveGuide()}`,
      classes: ["neon-home-dialog"],
      rejectClose: false,
      ok: { label: L("NEONHOME.Perks.SaveChoice"), callback: (event, button) => this._readMoves(button.form, owned.pick.moves.length) }
    });
    if (!next) return null;
    const pick = normalizePick("schoolOfOne", { ...owned.pick, moves: next });
    await this._setPick(actor, owned, pick);
    await this._writeMoves(actor, { ...owned, pick });
    return pick;
  },

  /* ---------------------------------------- */
  /*  On the sheet                            */
  /* ---------------------------------------- */

  /** How a sheet change reads: "+1 Interrogation", with "(situational, in the roll dialog)". */
  changeLabel(c) {
    const key = c.label ?? L(`NEONHOME.Perks.Key.${c.key.replace(/^bonuses\.|^system\.stats\.|\.value$/g, "")}`);
    return L(`NEONHOME.Perks.Fx.${c.sit ? "sit" : "on"}`, { key, value: c.value > 0 ? `+${c.value}` : c.value });
  },

  /**
   * The effect's description on the sheet: the perk's text, what it puts on the sheet (and which of
   * that waits in the roll dialog), and that the rest is played at the table. picks: the choices made
   * when it was bought (HTML).
   */
  describe(perk, changes, picks = []) {
    const lines = changes.map((c) => `<li>${esc(this.changeLabel(c))}</li>`).join("");
    const sheet = lines ? `<p><strong>${esc(L("NEONHOME.Perks.OnTheSheet"))}</strong></p><ul>${lines}</ul>` : "";
    const rest = `<p><em>${esc(L(lines ? "NEONHOME.Perks.FxRest" : "NEONHOME.Perks.FxNone"))}</em></p>`;
    return `<p>${esc(perk.text)}</p>${picks.map((p) => `<p>${p}</p>`).join("")}${sheet}${rest}`;
  },

  /** An owned perk's choices, for its effect's description. */
  _pickLines(actor, record, id) {
    return record.owned.filter((o) => o.id === id && o.pick).map(({ pick }) => {
      const label = `<strong>${esc(this.pickLabel(actor, id, pick))}</strong>`;
      if (id === "darkUrge") return pick.kind === "drug" && pick.drug ? `${label}<br>${esc(L("NEONHOME.Urge.Bonus", { bonus: firstDoseOf(pick.drug) }))}` : label;
      return [label, ...pick.moves.filter((m) => m.name || m.text).map((m) => `<em>${esc(m.name || L("NEONHOME.School.Unnamed"))}</em> ${esc(m.text)}`)].join("<br>");
    });
  },

  /** Switch an owned perk's effect on or off (as the sheet's own toggle does). */
  async toggle(actor, id, on) {
    const e = this.effect(actor, id);
    if (!e) return;
    const perk = PERK_BY_ID.get(id);
    if (on && dormant(perk, this.sheet(actor), this.record(actor))) throw new RuleBlock(L("NEONHOME.Perks.Block.dormant", { perk: perk.name }));
    await e.update({ disabled: !on });
  },

  /**
   * Keep each owned perk's Active Effect in step: made if missing (named "Perk: …", its text as
   * the description), its changes (STAT boosts recounted against their caps), switched off while
   * a requirement isn't met and back on when it is (unless the player switched it off), and the
   * effects of perks no longer owned removed.
   */
  async sync(actor) {
    if (!actor?.isOwner || actor.type !== "character") return;
    await this.migrate(actor);
    const record = this.record(actor);
    const sheet = this.sheet(actor);
    const base = this.base(actor);
    const owned = new Map(record.owned.map((o) => [o.id, o]));
    // effects of perks no longer owned, and doubles (two clients syncing at once): one per perk
    const seen = new Set();
    const stale = [];
    for (const e of actor.effects) {
      const id = e.getFlag(MODULE_ID, PERK_EFFECT);
      if (!id) continue;
      if (!owned.has(id) || seen.has(id)) stale.push(e.id);
      seen.add(id);
    }
    if (stale.length) await actor.deleteEmbeddedDocuments("ActiveEffect", stale);
    const create = [];
    for (const [id, o] of owned) {
      const perk = PERK_BY_ID.get(id);
      // Good Shape replaces Decent Shape: they don't stack
      const replaced = record.owned.some((x) => PERK_BY_ID.get(x.id)?.replaces === id);
      const changes = replaced ? [] : perkChanges(perk, o, base);
      const asleep = dormant(perk, sheet, record);
      const data = {
        changes: changes.map((c) => ({ key: c.key, mode: CONST.ACTIVE_EFFECT_MODES.ADD, value: String(c.value) })),
        cats: Object.fromEntries(changes.map((c, i) => [i, category(c.key)])),
        situational: Object.fromEntries(changes.map((c, i) => [i, { isSituational: c.sit, onByDefault: false }]))
      };
      const e = this.effect(actor, id);
      const description = this.describe(perk, changes, this._pickLines(actor, record, id));
      if (!e) {
        create.push({
          name: L("NEONHOME.Perks.EffectName", { perk: perk.name }),
          img: "icons/svg/upgrade.svg",
          description,
          disabled: asleep,
          changes: data.changes,
          flags: { [MODULE_ID]: { [PERK_EFFECT]: id, ...(asleep ? { [PERK_DORMANT]: true } : {}) }, [SYSTEM_ID]: { changes: { cats: data.cats, situational: data.situational } } }
        });
        continue;
      }
      const update = {};
      const now = JSON.stringify(e.changes.map((c) => [c.key, Number(c.value)]));
      if (now !== JSON.stringify(data.changes.map((c) => [c.key, Number(c.value)]))) {
        Object.assign(update, { changes: data.changes, [`flags.${SYSTEM_ID}.changes.cats`]: data.cats, [`flags.${SYSTEM_ID}.changes.situational`]: data.situational });
      }
      if (!sameText(e.description, description)) update.description = description;
      const ours = !!e.getFlag(MODULE_ID, PERK_DORMANT);
      if (asleep && !e.disabled) Object.assign(update, { disabled: true, [`flags.${MODULE_ID}.${PERK_DORMANT}`]: true });
      else if (!asleep && ours) Object.assign(update, { disabled: false, [`flags.${MODULE_ID}.-=${PERK_DORMANT}`]: null });
      if (Object.keys(update).length) await e.update(update);
    }
    if (create.length) await actor.createEmbeddedDocuments("ActiveEffect", create);
  },

  /** Whose client keeps a character's perk effects in step: an active player who owns them, else the GM. */
  leads(actor) {
    const owners = game.users.filter((u) => u.active && !u.isGM && actor.testUserPermission?.(u, "OWNER"));
    if (owners.length) return owners.sort((a, b) => a.id.localeCompare(b.id))[0] === game.user;
    return game.user.isGM && game.users.activeGM === game.user;
  },

  _timers: new Map(),
  /** Sync soon (several changes in a row sync once). */
  later(actor) {
    if (!actor || actor.type !== "character" || !this.leads(actor)) return;
    clearTimeout(this._timers.get(actor.id));
    this._timers.set(actor.id, setTimeout(() => {
      this._timers.delete(actor.id);
      this.sync(actor).catch((err) => console.warn(`${MODULE_ID} | perk effects for ${actor.name}`, err));
    }, 250));
  },

  /* ---------------------------------------- */
  /*  The GM                                  */
  /* ---------------------------------------- */

  _gm() {
    if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
  },

  /** Award (or take back) Perk Points: a big Lifepath moment, training, the GM's call. */
  async award(actor, n, reason = "", { quiet = false, gmCheck = true } = {}) {
    if (gmCheck) this._gm();
    const k = Math.trunc(Number(n) || 0);
    if (!k) return;
    const rec = await this.ensure(actor);
    await this._save(actor, { ...rec, awards: [...rec.awards, { n: k, reason: String(reason ?? ""), at: Date.now() }] });
    if (!quiet) {
      await ChatMessage.create({
        content: HomeOps._card("fa-solid fa-diagram-project", L(`NEONHOME.Perks.Card.${k > 0 ? "award" : "takeBack"}`, { name: esc(actor.name), n: Math.abs(k), reason: esc(reason) })),
        speaker: ChatMessage.getSpeaker({ actor })
      });
    }
  },

  /** Confirm (or unconfirm) what a perk asks to have been done in play. */
  async confirm(actor, id, on = true) {
    this._gm();
    const rec = await this.ensure(actor);
    const deeds = { ...rec.deeds };
    if (on) deeds[id] = true;
    else delete deeds[id];
    await this._save(actor, { ...rec, deeds });
  },

  /**
   * Take a perk away. refund: its points come back (the perk's text says so); gone: refunded and
   * gone for good (Good Person...); otherwise lost with its points (Doomed). A specialty can be
   * dropped for 1 Perk Point to free its slot (p.96): its points stay spent. A Form founded with School
   * of One stays on the sheet with its Special Moves: the GM deletes the Skill if it should go too.
   * @param {"refund"|"gone"|"lose"|"drop"} how
   * @param {string} [uid] - which one, for a perk bought more than once
   */
  async remove(actor, id, how = "refund", uid = null) {
    const perk = PERK_BY_ID.get(id);
    const rec = this.record(actor);
    const owned = rec.owned.find((o) => o.id === id && (!uid || o.uid === uid));
    if (!perk || !owned) return;
    if (how === "drop") {
      if (!perk.slot) return;
      if (points(rec, CPR.roles(actor)).available < 1) throw new RuleBlock(L("NEONHOME.Perks.Block.points", { name: actor.name, perk: perk.name }));
    } else this._gm();
    const cost = pointsPaid(owned);
    const next = { ...rec, owned: rec.owned.filter((o) => o !== owned) };
    if (how === "lose") next.forfeit = rec.forfeit + cost;
    if (how === "drop") next.forfeit = rec.forfeit + cost + 1;
    if (how === "gone") next.gone = [...new Set([...rec.gone, id])];
    await this._save(actor, next);
    if (perk.ask === "urge") await UrgeOps.clear(actor);
    if (owned.pick?.kind === "move") await this._writeMoves(actor, owned, { off: true });
    await this.sync(actor);
    await ChatMessage.create({
      content: HomeOps._card("fa-solid fa-diagram-project", L(`NEONHOME.Perks.Card.${how}`, { name: esc(actor.name), perk: esc(perk.name), cost })),
      speaker: ChatMessage.getSpeaker({ actor })
    });
  },

  /** Character creation open (creation-only perks) or closed. */
  async setCreation(actor, open) {
    this._gm();
    const rec = await this.ensure(actor);
    await this._save(actor, { ...rec, creation: !!open });
  },

  /** Count Role ranks raised from now on (the ranks the character has now are where they started). */
  async rebase(actor) {
    this._gm();
    const rec = await this.ensure(actor);
    await this._save(actor, { ...rec, baseline: CPR.roles(actor) });
  },

  /** The kill count (the player keeps it; the GM counts too). */
  async setKills(actor, n) {
    const rec = await this.ensure(actor);
    await this._save(actor, { ...rec, kills: Math.max(0, Math.floor(Number(n) || 0)) });
  },

  /** For display: every requirement of a perk checked against the character. */
  check(actor, id) {
    const perk = PERK_BY_ID.get(id);
    return perk ? checkPerk(perk, this.sheet(actor), this.record(actor)) : [];
  }
};
