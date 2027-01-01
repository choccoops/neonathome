import { MODULE_ID, TEMPLATE_PATH } from "../constants.js";
import { flagKey } from "../flags.js";
import { CPR } from "../cpr.js";
import { Settings } from "../settings.js";
import { MaintOps } from "../home/maint-ops.js";
import { HomeStore } from "../home/store.js";
import { Downtime, formatMinutes } from "../home/downtime.js";
import { DowntimeOps, workSkill } from "../home/downtime-ops.js";
import { ProjectOps, fabricationOf } from "../home/project-ops.js";
import { SalvageOps } from "../home/salvage-ops.js";
import { stage, meter, needed, remaining } from "../data/projects.js";
import { Compat } from "../compat.js";
import { KINDS, PRICE_CATEGORIES, priceCategory, flattenList, isMaintainable, armorRepair, vehicleRepair, shopLabor } from "../data/maintenance.js";
import {
  MIN, HUSTLES, HUSTLE_PAY, INTERESTING_CHANCE, HEAT, PACE, pacedMinutes, makerJob, UPGRADES, INVENT_CATEGORIES, inventPrice,
  PHARMA, pharmaJob, IMMUNO, THERAPY, RUMORS, believability, TREATMENT_MINUTES, treatments,
  NIGHT_MARKET_RANK
} from "../data/downtime.js";
import { SALVAGE_MINUTES, CATEGORIES, worthTable, locationsOf, locationOf, haulLeft, WHO_TURNS_UP } from "../data/salvage.js";
import { TIERS, TIER_NAMES, tierEb, fabricationNeeds, upgradeNeeds, stripPlan, unitsFor, stripMinutes, STRIP_FREE, STRIP_MINUTES } from "../data/materials.js";
import { TRAINING, PERKS, isFounder } from "../data/perks.js";
import { PerkOps } from "../home/perk-ops.js";
import { DnD } from "./home-app.js";
import { MakerOps, makerDomains, roomExpertise } from "../home/maker-ops.js";
import { MEDTECH_MAKER, RANK_MAKER, DOSE_SKILL, PHARMA_ABILITY, isCryoGear, isDose, isNetGear } from "../data/drugs.js";
import { LifeOps } from "../home/life-ops.js";
import { SHARD_PROGRAMS, PROGRAM_KINDS, CUSTOM_CATEGORIES, CUSTOM_RUNS, TRIGGERS, TRIGGER_ACTIONS, BOMB_HOLDS, WORM_CARRIES, DISGUISES, programSpec, programPrice, takesTrigger } from "../data/quicknet.js";
import { NC_MESSENGER } from "../home/cache-ops.js";
import {
  TEACHERS, crewTeacher, trainingWeek, levelCost, ACADEMIC, NCU, SOURCING_DV, SOURCE_CATEGORIES, SOURCERS, canReach, sourceable, reachable, ART, ART_SKILLS, artJob,
  BODYSCULPT, BODYSCULPT_MINUTES, REST_PLACES, restDay, MARKET_FIND, MARKET_CATEGORIES
} from "../data/living.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const eb = (n) => `${Number(n || 0).toLocaleString()}eb`;

/** Downtime actions by who can take them. */
const ACTIONS = {
  anyone: [
    { id: "hustle", icon: "fa-solid fa-sack-dollar", time: MIN.week },
    { id: "rest", icon: "fa-solid fa-bed", time: MIN.day },
    { id: "treat", icon: "fa-solid fa-kit-medical", time: TREATMENT_MINUTES },
    { id: "salvage", icon: "fa-solid fa-dumpster", time: SALVAGE_MINUTES },
    { id: "train", icon: "fa-solid fa-graduation-cap", time: MIN.week },
    { id: "perkTraining", icon: "fa-solid fa-dumbbell", time: MIN.week },
    { id: "art", icon: "fa-solid fa-palette" },
    { id: "market", icon: "fa-solid fa-store", time: MIN.day },
    { id: "source", icon: "fa-solid fa-truck-ramp-box", time: MIN.week },
    { id: "workshop", icon: "fa-solid fa-screwdriver-wrench" },
    { id: "projects", icon: "fa-solid fa-diagram-project" }
  ],
  tech: [
    { id: "fabricate", icon: "fa-solid fa-industry" },
    { id: "upgrade", icon: "fa-solid fa-microchip" },
    { id: "invent", icon: "fa-solid fa-lightbulb" },
    { id: "strip", icon: "fa-solid fa-gears" }
  ],
  medtech: [
    { id: "pharma", icon: "fa-solid fa-syringe", time: MIN.hour },
    { id: "dose", icon: "fa-solid fa-shield-virus" },
    { id: "therapy", icon: "fa-solid fa-couch", time: MIN.week },
    { id: "bodysculpt", icon: "fa-solid fa-user-pen", time: BODYSCULPT_MINUTES }
  ],
  // a Netrunner's building (decks, Hardware and Programs) is Maker work: its panels are added below,
  // with shard programs (Chapter 10, Part 3), written the same way (PROGRAM_ACTION)
  netrunner: [],
  media: [
    { id: "rumor", icon: "fa-solid fa-user-secret" },
    { id: "story", icon: "fa-solid fa-newspaper" }
  ],
  fixer: [{ id: "nightMarket", icon: "fa-solid fa-store", time: MIN.day }]
};

/** Writing a shard program: a Netrunner who can build. */
const PROGRAM_ACTION = { id: "program", icon: "fa-solid fa-sd-card" };

/** The actions that start a project. */
const MAKER = ["fabricate", "upgrade", "invent"];

/** The Expertise a Tech's Maker check adds, by kind. */
const EXPERTISE = { fabricate: ["Fabrication Expertise", "fabrication"], upgrade: ["Upgrade Expertise", "upgrade"], invent: ["Invention Expertise", "invention"] };

/**
 * A time picker: a slider, and days, hours and minutes to type, for any amount from nothing up to
 * `max` minutes (the downtime left, or what the work still needs, whichever is less).
 * @param {boolean} byLeft - the downtime left is what sets the max
 */
function timePick(max, value, name = "", byLeft = false) {
  const m = Math.max(0, Math.floor(max));
  const v = Math.max(0, Math.floor(Number(value) || 0));
  return {
    name, max: m, value: v, label: formatMinutes(v), maxText: formatMinutes(m),
    d: Math.floor(v / MIN.day), h: Math.floor((v % MIN.day) / MIN.hour), m: v % MIN.hour,
    maxLabel: L(`NEONHOME.Project.UpTo.${byLeft ? "left" : "needs"}`, { max: formatMinutes(m) }),
    over: v > m,
    empty: v <= 0,
    stop: v > m || v <= 0
  };
}

/** A project for the Projects panel: its meter, where it stands, and the time buttons. */
function projectRow(p, state, picked) {
  const st = stage(p);
  const m = meter(p);
  const left = state.active && state.source === "hub" ? state.left : null;
  const steps = [];
  if (st === "build") steps.push({ minutes: "check", label: L("NEONHOME.Project.ToCheck", { time: formatMinutes(needed(p)) }) });
  if (st === "build" || st === "finish") steps.push({ minutes: "all", label: L("NEONHOME.Project.AllOfIt", { time: formatMinutes(remaining(p)) }) });
  // all the time's in, and whoever owns what was repaired hasn't said yes (or couldn't be asked)
  if (st === "done") steps.push({ minutes: "all", label: L("NEONHOME.Project.Finish") });
  for (const [n, key] of [[MIN.hour, "hour"], [MIN.day, "day"], [MIN.week, "week"]]) if (n < needed(p)) steps.push({ minutes: n, label: L(`NEONHOME.Project.One.${key}`) });
  return {
    id: p.id,
    label: p.label,
    img: p.img,
    icon: ProjectOps.icon(p.kind),
    kind: L(`NEONHOME.Project.Kind.${p.kind}`),
    dv: p.dv,
    skill: p.skill,
    done: formatMinutes(p.done),
    total: formatMinutes(p.minutes),
    pct: m.pct,
    half: m.half,
    stage: st,
    stageLabel: L(`NEONHOME.Project.Stage.${st}`, { left: formatMinutes(p.minutes - p.done) }),
    restarts: p.restarts,
    checkDue: st === "check",
    help: !!p.data?.help,
    canHelp: st === "build" || st === "check",
    passed: p.check === "passed",
    steps: left === 0 && st !== "done" ? [] : steps,
    noTime: left === 0 && st !== "done",
    // any amount: up to all it still needs, or the downtime left
    pick: left === 0 || st === "check" || st === "done" ? null : timePick(Math.min(remaining(p), left ?? Infinity), picked ?? Math.min(needed(p), left ?? Infinity), "", left !== null && left < remaining(p))
  };
}

/** The skills a rumor can be chased with (STAT + skill). */
const RUMOR_SKILLS = ["Library Search", "Conversation", "Interrogation", "Human Perception", "Streetwise"];

const opt = (list, selected, label) => list.map((v) => ({ value: v, label: label(v), selected: String(v) === String(selected) }));
const field = (name, label, props) => ({ name, label: L(label), ...props });

/** Characters this user can see the injuries of (for treatment and therapy). */
function patients(actor, { self = true } = {}) {
  const list = game.actors.filter((a) => a.type === "character" && a.testUserPermission(game.user, "OBSERVER") && !game.itempiles?.API?.isValidItemPile?.(a));
  return list.filter((a) => self || a !== actor).sort((a, b) => (a === actor ? -1 : b === actor ? 1 : a.name.localeCompare(b.name)));
}

/** An action's panel: its choices (fields), what it takes (facts), and whether it can go now. */
function panel(actor, id, p, { roles, state }) {
  const facts = [];
  const fields = [];
  let blocked = "";
  let time = null;
  let table = null;
  // Maker work is a project: its time can be spread over several downtimes
  let spread = false;
  // how much of the project's time goes in now: all, to the check, none, or any amount
  // Hurrying (−4) or Rushing (−8) a Maker job takes a category's less time (Chapter 02)
  const pacePick = (minutes) => {
    const pace = PACE[p.pace] ? p.pace : "normal";
    fields.push(field("pace", "NEONHOME.Maker.Field.pace", { select: true, options: opt(Object.keys(PACE), pace, (k) => L(`NEONHOME.Maker.Pace.${k}`)) }));
    if (pace !== "normal") fact("NEONHOME.Maker.Fact.pace", L("NEONHOME.Maker.PaceFact", { time: formatMinutes(pacedMinutes(minutes, pace)), n: PACE[pace].penalty }));
    return pacedMinutes(minutes, pace);
  };
  const startNow = (total) => {
    fields.push(field("now", "NEONHOME.Downtime.Field.now", { select: true, options: opt(["all", "check", "custom", "none"], p.now ?? "all", (v) => L(`NEONHOME.Project.Now.${v}`)) }));
    if (p.now !== "custom") return;
    const left = state.active && state.source === "hub" ? state.left : Infinity;
    const pick = timePick(Math.min(total, left), p.nowMinutes ?? Math.min(Math.ceil(total / 2), left), "nowMinutes", left < total);
    fields.push(field("nowMinutes", "NEONHOME.Downtime.Field.nowMinutes", { pick }));
    // only as much as there is (and something)
    if (pick.over) blocked ||= L("NEONHOME.Project.TooMuch", { max: formatMinutes(pick.max) });
    else if (pick.empty) blocked ||= L("NEONHOME.Project.PickSome");
  };
  const fact = (label, value) => facts.push({ label: L(label), value });
  // Maker work is paid for in Tech Materials (items), not eb
  const materials = (need) => {
    const line = SalvageOps.needLine(actor, need);
    fact("NEONHOME.Downtime.Fact.materials", L("NEONHOME.Materials.Have", { materials: line.text, have: line.have }));
    if (!line.ok) blocked ||= L("NEONHOME.Materials.Short", { name: actor.name, materials: line.text });
  };
  let strip = null;
  let blueprintPiece = null;
  let whoTurnsUp = false;
  let enroll = false;
  let topOff = null;
  // Maker work as a Tech, a Medtech's Specialty at 4+ (The Medtech as Maker), a Medtech cooking or a Netrunner building
  const domainPick = (kind) => {
    const list = makerDomains(actor, kind);
    const d = list.includes(p.domain) ? p.domain : list[0] ?? "tech";
    if (list.length > 1) fields.push(field("domain", "NEONHOME.Medtech.Field.domain", { select: true, options: opt(list, d, (k) => L(`NEONHOME.Medtech.Domain.${k}`)) }));
    return d;
  };
  const makerRoll = (d, kind, skill, stat = "tech") => {
    // a Medtech cooking, a Netrunner building: no Expertise but what an upgraded Headquarters room adds
    if (RANK_MAKER[d]) {
      const room = roomExpertise(actor, d);
      return L("NEONHOME.Maker.RankRoll", { stat: RANK_MAKER[d].stat.toUpperCase(), skill: RANK_MAKER[d].skill, extra: room ? ` + ${room.source} ${room.value}` : "" });
    }
    if (d === "tech" || !MEDTECH_MAKER[d]) {
      const [ability, key] = EXPERTISE[kind];
      return L("NEONHOME.Downtime.MakerRoll", { stat: stat.toUpperCase(), skill, rank: CPR.abilityRank(actor, ability), expertise: L(`NEONHOME.Downtime.Expertise.${key}`) });
    }
    // a Medtech's Specialty: the skill alone (Ripperdoc: TECH + Cybertech), plus what an upgraded Medbay adds
    const m = MEDTECH_MAKER[d];
    const bay = roomExpertise(actor, d);
    const extra = bay ? ` + ${bay.source} ${bay.value}` : "";
    return m.skill === "Medical Tech"
      ? L("NEONHOME.Medtech.MakerRollMT", { rank: CPR.abilityRank(actor, "Medical Tech Skill"), extra })
      : L("NEONHOME.Medtech.MakerRoll", { skill: m.skill, extra });
  };
  switch (id) {
    case "hustle": {
      const keys = Object.keys(roles).filter((r) => HUSTLES[r]);
      const role = keys.includes(p.role) ? p.role : keys[0];
      if (!role) {
        blocked = L("NEONHOME.Downtime.NoRole", { name: actor.name });
        break;
      }
      if (keys.length > 1) fields.push(field("role", "NEONHOME.Downtime.Field.role", { select: true, options: opt(keys, role, (r) => L(`NEONHOME.Downtime.Role.${r}`)) }));
      time = MIN.week;
      const rank = roles[role];
      const band = rank >= 8 ? 2 : rank >= 5 ? 1 : 0;
      fact("NEONHOME.Downtime.Fact.roll", L("NEONHOME.Downtime.HustleRoll", { role: L(`NEONHOME.Downtime.Role.${role}`), rank }));
      table = HUSTLES[role].map(([text, letter], i) => ({ n: i + 1, text: `${text} (${letter})`, eb: eb(HUSTLE_PAY[letter][band]) }));
      fact("NEONHOME.Downtime.Fact.note", L("NEONHOME.Downtime.InterestingNote", { z: INTERESTING_CHANCE.Z, l: INTERESTING_CHANCE.L, m: INTERESTING_CHANCE.M, h: INTERESTING_CHANCE.H }));
      break;
    }
    case "rest": {
      const days = Math.max(1, Math.floor(Number(p.days) || 1));
      const place = REST_PLACES[p.place] ? p.place : "home";
      fields.push(field("days", "NEONHOME.Downtime.Field.days", { number: true, value: days, min: 1, max: 60 }));
      fields.push(field("place", "NEONHOME.Rest.Field.place", { select: true, options: opt(Object.keys(REST_PLACES), place, (k) => L(`NEONHOME.Rest.Place.${k}`)) }));
      time = days * MIN.day;
      const plan = LifeOps.plan(actor);
      const day = restDay(place, plan, { antibodies: DowntimeOps._antibodies(actor) });
      const body = (Number(foundry.utils.getProperty(actor, "system.stats.body.value")) || 0) * day.rate;
      const hp = CPR.hp(actor);
      fact("NEONHOME.Downtime.Fact.heals", L("NEONHOME.Downtime.HealsHp", { n: Math.min(hp.max - hp.value, body * days), body }));
      if (day.rate > 1) fact("NEONHOME.Downtime.Fact.note", L("NEONHOME.Rest.Double"));
      if (place !== "home") fact("NEONHOME.Downtime.Fact.materials", day.eb ? L("NEONHOME.Rest.Cost", { each: eb(day.eb), total: eb(day.eb * days) }) : L("NEONHOME.Rest.Covered", { plan: L(`NEONHOME.Plan.Name.${plan}`) }));
      if (day.eb * days > CPR.wealth(actor)) blocked = L("NEONHOME.Downtime.NoEb", { name: actor.name, eb: eb(day.eb * days) });
      break;
    }
    case "treat": {
      // Nobody can do a Treatment on themselves; a Quick Fix, yes (p.222). The few injuries a Quick
      // Fix cures for good are the only ones a character can see to on themselves.
      const quickFix = (i) => i.type === "criticalInjury" && i.system?.treatment?.type === "quickFix";
      const selfOk = actor.items.some(quickFix);
      const list = patients(actor, { self: selfOk });
      const who = list.find((a) => a.id === p.patient) ?? list.find((a) => a !== actor) ?? list[0];
      if (!who) {
        blocked = L("NEONHOME.Downtime.PickPatient");
        break;
      }
      fields.push(field("patient", "NEONHOME.Downtime.Field.patient", { select: true, options: list.map((a) => ({ value: a.id, label: a === actor ? L("NEONHOME.Downtime.YourselfQuickFix", { name: a.name }) : a.name, selected: a === who })) }));
      const injuries = who.items.filter((i) => i.type === "criticalInjury" && (who !== actor || quickFix(i)));
      const hurt = injuries.find((i) => i.id === p.injury) ?? injuries[0];
      if (!hurt) {
        blocked = L("NEONHOME.Downtime.NoInjuries", { name: who.name });
        break;
      }
      fields.push(field("injury", "NEONHOME.Downtime.Field.injury", { select: true, options: injuries.map((i) => ({ value: i.id, label: i.name, selected: i === hurt })) }));
      const opts = treatments(hurt, { cyber: !!hurt.getFlag(MODULE_ID, "cybertech") });
      const o = Math.min(opts.length - 1, Math.max(0, Math.floor(Number(p.option) || 0)));
      if (!opts.length) {
        blocked = L("NEONHOME.Downtime.NoTreatment", { injury: hurt.name });
        break;
      }
      fields.push(field("option", "NEONHOME.Downtime.Field.treatment", { select: true, options: opts.map((t, i) => ({ value: i, label: `${t.skill} DV${t.dv}`, selected: i === o })) }));
      const quick = hurt.system?.treatment?.type === "quickFix";
      time = quick ? 1 : TREATMENT_MINUTES;
      fact("NEONHOME.Downtime.Fact.dv", `DV${opts[o].dv}`);
      if (who === actor && !quick) blocked = L("NEONHOME.Downtime.NotYourself");
      if (opts[o].ability && !CPR.abilityRank(actor, "Surgery Skill")) blocked = L("NEONHOME.Downtime.NeedsSurgery", { name: actor.name });
      break;
    }
    case "workshop":
      return { workshop: true, facts, fields, time: null, blocked };
    case "projects":
      return { projects: true, facts, fields, time: null, blocked };
    case "fabricate": {
      const d = domainPick("fabricate");
      fields.push(field("item", "NEONHOME.Downtime.Field.item", { drop: true, value: p.itemInfo ?? null }));
      if (d === "ripperdoc") fact("NEONHOME.Downtime.Fact.note", L("NEONHOME.Medtech.RipperdocFab"));
      if (d === "cryo") fact("NEONHOME.Downtime.Fact.note", L("NEONHOME.Medtech.CryoFab"));
      if (d === "chem") fact("NEONHOME.Downtime.Fact.note", L("NEONHOME.Maker.ChemFab"));
      if (d === "net") fact("NEONHOME.Downtime.Fact.note", L("NEONHOME.Maker.NetFab"));
      if (!p.itemInfo) {
        blocked = L("NEONHOME.Downtime.DropItem");
        break;
      }
      if (d === "ripperdoc") {
        if (p.itemInfo.type !== "cyberware") blocked = L("NEONHOME.Medtech.OnlyCyberware");
        else if (!p.itemInfo.blueprint) {
          blocked = L("NEONHOME.Medtech.NeedBlueprint");
          // a real piece in hand: blueprint it first
          if (p.itemInfo.held) blueprintPiece = p.itemInfo.id;
        }
      }
      if (d === "cryo" && !isCryoGear(p.itemInfo)) blocked = L("NEONHOME.Medtech.OnlyCryo");
      if (d === "chem" && !p.itemInfo.dose) blocked = L("NEONHOME.Maker.OnlyDoses");
      if (d === "net" && !p.itemInfo.net) blocked = L("NEONHOME.Maker.OnlyNet");
      const job = makerJob(p.itemInfo.price);
      job.minutes = pacePick(job.minutes);
      time = job.minutes;
      if (p.itemInfo.blueprint) {
        fact("NEONHOME.Blueprint.Fact", L(`NEONHOME.Blueprint.${p.itemInfo.linked ? "Linked" : "Plain"}`, { blueprint: p.itemInfo.blueprint }));
        if (!p.itemInfo.held) blocked ||= L("NEONHOME.Blueprint.NotHeld", { name: actor.name, blueprint: p.itemInfo.blueprint });
      }
      spread = true;
      startNow(job.minutes);
      fact("NEONHOME.Downtime.Fact.dv", `DV${job.dv}`);
      materials(fabricationNeeds(p.itemInfo.price));
      fact("NEONHOME.Downtime.Fact.roll", makerRoll(d, "fabricate", p.itemInfo.skill, p.itemInfo.stat));
      break;
    }
    case "upgrade": {
      const d = domainPick("upgrade");
      // a Tech upgrades gear (not chrome); a Ripperdoc, cyberware; Cryosystem, cryo gear
      const fits = (i) => (d === "ripperdoc" ? i.type === "cyberware" : d === "cryo" ? isCryoGear(i) : d === "chem" ? isDose(i) : d === "net" ? isNetGear(i) : (isMaintainable(i) && i.type !== "cyberware") || isDose(i));
      const items = actor.items.filter((i) => fits(i) && !i.getFlag(MODULE_ID, "makerUpgrade")).sort((a, b) => a.name.localeCompare(b.name));
      const item = items.find((i) => i.id === p.item) ?? items[0];
      if (!item) {
        blocked = L("NEONHOME.Downtime.PickItem");
        break;
      }
      // a dose takes a dose's upgrade; anything else, the Tech's list
      const dose = isDose(item);
      const ups = Object.keys(UPGRADES).filter((u) => !!UPGRADES[u].dose === dose);
      const up = ups.includes(p.upgrade) ? p.upgrade : ups.includes("quality") ? "quality" : ups[0];
      p.upgrade = up;
      fields.push(field("item", "NEONHOME.Downtime.Field.item", { select: true, options: items.map((i) => ({ value: i.id, label: i.name, selected: i === item })) }));
      fields.push(field("upgrade", "NEONHOME.Downtime.Field.upgrade", { select: true, options: opt(ups, up, (u) => L(`NEONHOME.Downtime.Upgrade.${u}`)) }));
      const vehicle = item.type === "vehicle";
      const price = Number(item.system?.price?.market) || 0;
      const job = makerJob(price, { vehicle });
      // an invented upgrade (TUp): its heat sets the DV, and its kit is Cost #2
      if (up === "invented") {
        const heat = HEAT[p.heat] ? p.heat : "mild";
        fields.push(field("heat", "NEONHOME.Maker.Field.heat", { select: true, options: opt(Object.keys(HEAT), heat, (h) => `${L(`NEONHOME.Maker.Heat.${h}`)} (${eb(HEAT[h].eb)}, DV${HEAT[h].dv})`) }));
        fields.push(field("kit", "NEONHOME.Maker.Field.kit", { select: true, options: opt(["0", "1"], p.kit ? "1" : "0", (v) => L(v === "1" ? "NEONHOME.Maker.HaveKit" : "NEONHOME.Maker.BuyKit")) }));
        job.dv = HEAT[heat].dv;
        const kitEb = p.kit === "1" || p.kit === true ? 0 : HEAT[heat].eb;
        fact("NEONHOME.Maker.Fact.kit", kitEb ? eb(kitEb) : L("NEONHOME.Maker.HaveKit"));
        if (kitEb > CPR.wealth(actor)) blocked ||= L("NEONHOME.Downtime.NoEb", { name: actor.name, eb: eb(kitEb) });
      }
      job.minutes = pacePick(job.minutes);
      time = job.minutes;
      spread = true;
      startNow(job.minutes);
      fact("NEONHOME.Downtime.Fact.dv", `DV${job.dv}`);
      materials(upgradeNeeds(price, { vehicle }));
      fact("NEONHOME.Downtime.Fact.roll", makerRoll(d, "upgrade", dose ? DOSE_SKILL : workSkill(item.toObject()), dose ? "int" : "tech"));
      if (!UPGRADES[up].apply) fact("NEONHOME.Downtime.Fact.note", L("NEONHOME.Downtime.UpgradeNoted"));
      break;
    }
    case "invent": {
      // the planned value the GM gave sets the category (and a Super Luxury invention's months)
      const price = inventPrice(p.category, p.value);
      const cat = price.category;
      const d = domainPick("invent");
      // a Tech can work a new drug or poison out too, with Science (Chemistry)
      const skills = [...new Set([...Object.values(KINDS).map((k) => k.skill), DOSE_SKILL])];
      const skill = RANK_MAKER[d] ? RANK_MAKER[d].skill : d !== "tech" && MEDTECH_MAKER[d] ? MEDTECH_MAKER[d].skill : skills.includes(p.skill) ? p.skill : "Basic Tech";
      fields.push(field("name", "NEONHOME.Downtime.Field.inventionName", { text: true, value: p.name ?? "" }));
      fields.push(field("text", "NEONHOME.Downtime.Field.invention", { textarea: true, value: p.text ?? "" }));
      fields.push(field("category", "NEONHOME.Downtime.Field.category", { select: true, options: opt(INVENT_CATEGORIES, cat, (c) => L(`NEONHOME.Maint.Price.${c}`)) }));
      fields.push(field("value", "NEONHOME.Downtime.Field.inventValue", { number: true, value: Math.floor(Number(p.value) || 0) || "", min: 0, max: 10000000, hint: L("NEONHOME.Downtime.InventValueHint") }));
      if (d === "tech") fields.push(field("skill", "NEONHOME.Downtime.Field.skill", { select: true, options: opt(skills, skill, (s) => s) }));
      const job = makerJob(price.value);
      job.minutes = pacePick(job.minutes);
      if (!price.ok) blocked = L("NEONHOME.Downtime.InventTooCheap");
      fact("NEONHOME.Downtime.Fact.value", `${eb(price.value)} (${L(`NEONHOME.Maint.Price.${cat}`)})`);
      if (cat === "superLuxury") fact("NEONHOME.Downtime.Fact.time", L("NEONHOME.Downtime.SuperLuxuryTime", { n: Math.max(1, Math.ceil(price.value / 10000)) }));
      time = job.minutes;
      spread = true;
      startNow(job.minutes);
      fact("NEONHOME.Downtime.Fact.dv", `DV${job.dv}`);
      fact("NEONHOME.Downtime.Fact.roll", makerRoll(d, "invent", skill, skill === DOSE_SKILL ? "int" : "tech"));
      fact("NEONHOME.Downtime.Fact.note", L(d === "chem" ? "NEONHOME.Maker.ChemInvent" : d === "net" ? "NEONHOME.Maker.NetInvent" : d === "ripperdoc" ? "NEONHOME.Medtech.RipperdocInvent" : d === "cryo" ? "NEONHOME.Medtech.CryoInvent" : "NEONHOME.Downtime.InventNote"));
      fact("NEONHOME.Downtime.Fact.makes", L("NEONHOME.Downtime.MakesBlueprint"));
      break;
    }
    case "program": {
      // a shard program: the Netrunner's building (Chapter 04), priced by its kind (Chapter 10, Part 3)
      const key = SHARD_PROGRAMS.some((x) => x.key === p.program) ? p.program : SHARD_PROGRAMS[0].key;
      p.program = key;
      fields.push(field("program", "NEONHOME.ShardProgram.Field.program", {
        select: true,
        options: SHARD_PROGRAMS.map((x) => ({ value: x.key, label: `${L(`NEONHOME.ShardProgram.Kind.${x.kind}`)}: ${x.name}${x.custom ? "" : ` (${eb(PROGRAM_KINDS[x.kind].eb)})`}`, selected: x.key === key }))
      }));
      const def = SHARD_PROGRAMS.find((x) => x.key === key);
      if (def.custom) {
        fields.push(field("name", "NEONHOME.ShardProgram.Field.name", { text: true, value: p.name ?? "" }));
        fields.push(field("runs", "NEONHOME.ShardProgram.Field.runs", { select: true, options: opt(CUSTOM_RUNS, CUSTOM_RUNS.includes(p.runs) ? p.runs : "machine", (k) => L(`NEONHOME.ShardProgram.Runs.custom.${k}`)) }));
        fields.push(field("category", "NEONHOME.ShardProgram.Field.category", { select: true, options: opt(CUSTOM_CATEGORIES, CUSTOM_CATEGORIES.includes(p.category) ? p.category : "expensive", (c) => `${L(`NEONHOME.Maint.Price.${c}`)} (${eb(PRICE_CATEGORIES.find((x) => x.key === c)?.eb)})`), hint: L("NEONHOME.ShardProgram.CategoryHint") }));
        fields.push(field("text", "NEONHOME.ShardProgram.Field.text", { textarea: true, value: p.text ?? "" }));
      }
      const spec = programSpec(key, p);
      if (takesTrigger(spec)) {
        fields.push(field("trigger", "NEONHOME.ShardProgram.Field.trigger", { select: true, options: opt(Object.keys(TRIGGERS), spec.trigger, (k) => L(`NEONHOME.ShardProgram.TriggerKind.${k}`)) }));
        if (spec.trigger === "action") fields.push(field("action", "NEONHOME.ShardProgram.Field.action", { select: true, options: opt(TRIGGER_ACTIONS, spec.action, (k) => L(`NEONHOME.ShardProgram.Action.${k}`)) }));
        if (spec.trigger === "date") fields.push(field("at", "NEONHOME.ShardProgram.Field.at", { text: true, value: p.at ?? "", hint: L("NEONHOME.ShardProgram.AtHint") }));
      }
      if (spec.holds) fields.push(field("holds", "NEONHOME.ShardProgram.Field.holds", { select: true, options: opt(BOMB_HOLDS, spec.holds, (k) => L(`NEONHOME.ShardProgram.Hold.${k}`)) }));
      if (key === "worm") fields.push(field("carries", "NEONHOME.ShardProgram.Field.carries", { select: true, options: opt(WORM_CARRIES, spec.carries, (k) => L(`NEONHOME.ShardProgram.Carry.${k || "none"}`)) }));
      if ("admin" in spec) {
        fields.push(field("admin", "NEONHOME.ShardProgram.Field.admin", { select: true, options: opt(["0", "1"], spec.admin ? "1" : "0", (v) => L(v === "1" ? "NEONHOME.ShardProgram.Admin" : "NEONHOME.ShardProgram.NotAdmin")) }));
        fields.push(field("lasting", "NEONHOME.ShardProgram.Field.lasting", { select: true, options: opt(["0", "1"], spec.lasting ? "1" : "0", (v) => L(v === "1" ? "NEONHOME.ShardProgram.Lasting" : "NEONHOME.ShardProgram.ADay")) }));
      }
      const node = def.msg.node || (def.custom && spec.customRuns === "node");
      if (!node) {
        fields.push(field("disguise", "NEONHOME.ShardProgram.Field.disguise", { select: true, options: opt(DISGUISES, DISGUISES.includes(p.disguise) ? p.disguise : "", (k) => L(`NEONHOME.ShardProgram.Cover.${k || "none"}`)) }));
        if (spec.disguise) fields.push(field("cover", "NEONHOME.ShardProgram.Field.cover", { text: true, value: p.cover ?? "" }));
      }
      const price = programPrice(spec);
      const job = makerJob(price);
      job.minutes = pacePick(job.minutes);
      time = job.minutes;
      spread = true;
      startNow(job.minutes);
      fact("NEONHOME.ShardProgram.Fact.what", spec.line);
      fact("NEONHOME.ShardProgram.Fact.kind", `${L(`NEONHOME.ShardProgram.Kind.${spec.kind}`)} · ${L(`NEONHOME.Maint.Price.${spec.category}`)} (${eb(price)})`);
      fact("NEONHOME.ShardProgram.RunsOn", L(`NEONHOME.ShardProgram.Runs.${spec.customRuns ? `custom.${spec.customRuns}` : spec.runs}`));
      fact("NEONHOME.Downtime.Fact.dv", `DV${job.dv}`);
      materials(fabricationNeeds(price));
      fact("NEONHOME.Downtime.Fact.roll", makerRoll("net", "fabricate", RANK_MAKER.net.skill, RANK_MAKER.net.stat));
      fact("NEONHOME.Downtime.Fact.note", L("NEONHOME.ShardProgram.RollIsDV"));
      fact("NEONHOME.Downtime.Fact.makes", L(game.modules.get(NC_MESSENGER)?.active ? "NEONHOME.ShardProgram.MakesMessenger" : "NEONHOME.ShardProgram.MakesPlain"));
      if (!makerDomains(actor, "fabricate").includes("net")) blocked ||= L("NEONHOME.Maker.NeedInterface", { name: actor.name });
      break;
    }
    case "salvage": {
      const era = SalvageOps.era();
      const places = locationsOf(era);
      const loc = places.includes(p.location) ? p.location : places[0];
      const cat = CATEGORIES.includes(p.category) ? p.category : "any";
      const specific = cat !== "any";
      fields.push(field("location", "NEONHOME.Salvage.Field.location", { select: true, options: places.map((k) => ({ value: k, label: SalvageOps.placeName(era, k), selected: k === loc })) }));
      fields.push(field("category", "NEONHOME.Salvage.Field.category", { select: true, options: opt(["any", ...CATEGORIES], cat, (c) => (c === "any" ? L("NEONHOME.Salvage.Any") : SalvageOps.categoryName(c))) }));
      time = SALVAGE_MINUTES;
      fact("NEONHOME.Salvage.Fact.era", L(`NEONHOME.Salvage.Era.${era}`));
      fact("NEONHOME.Salvage.Fact.place", L(`NEONHOME.Salvage.About.${era}.${loc}`));
      fact("NEONHOME.Downtime.Fact.roll", L("NEONHOME.Salvage.Roll"));
      if (!specific) fact("NEONHOME.Salvage.Fact.finds", locationOf(era, loc).categories.map((c, i) => `${i + 1} ${SalvageOps.categoryName(c)}`).join(" · "));
      fact("NEONHOME.Salvage.Fact.fumble", L("NEONHOME.Salvage.FumbleNote"));
      // a crew salvages together: each rolls, one Perils roll and one Who Turns Up for all
      const mates = game.actors.filter((a) => a.type === "character" && a !== actor && a.isOwner && Downtime.isActive(a)).sort((a, b) => a.name.localeCompare(b.name));
      if (mates.length) {
        const crew = Array.isArray(p.crew) ? p.crew : [];
        fields.push(field("crew", "NEONHOME.Salvage.Field.crew", { checks: true, options: mates.map((a) => ({ value: a.id, label: a.name, checked: crew.includes(a.id) })), hint: L("NEONHOME.Salvage.CrewHint") }));
      }
      whoTurnsUp = game.user.isGM && !!WHO_TURNS_UP[era]?.[loc];
      table = worthTable(era).filter((w) => (specific ? w.specific : w.any) !== null).map((w) => ({ n: `DV${specific ? w.specific : w.any}`, text: L("NEONHOME.Salvage.WorthRow"), eb: eb(w.eb) }));
      break;
    }
    case "strip": {
      const tier = TIERS.includes(p.tier) ? p.tier : "costly";
      const count = Math.min(99, Math.max(1, Math.floor(Number(p.count) || 1)));
      fields.push(field("tier", "NEONHOME.Strip.Field.tier", { select: true, options: opt(TIERS, tier, (t) => `${TIER_NAMES[t]} (${eb(tierEb(t))})`) }));
      fields.push(field("count", "NEONHOME.Strip.Field.count", { number: true, value: count, min: 1, max: 99 }));
      const picks = p.picks ?? {};
      const list = SalvageOps.strippable(actor);
      const qty = (s) => Math.min(s.amount, Math.max(1, Math.floor(Number(picks[s.item.id]) || 1)));
      const plan = stripPlan(list.filter((s) => picks[s.item.id]).map((s) => ({ value: s.value, qty: qty(s) })), tier, count);
      strip = list.map((s) => ({ id: s.item.id, name: s.item.name, img: s.item.img, value: eb(s.value), multi: s.amount > 1, amount: s.amount, picked: !!picks[s.item.id], qty: qty(s) }));
      fact("NEONHOME.Strip.Fact.parts", eb(plan.total));
      fact("NEONHOME.Strip.Fact.need", `${eb(plan.need)} (${count} × ${TIER_NAMES[tier]})`);
      if (plan.ok && plan.waste) fact("NEONHOME.Strip.Fact.waste", eb(plan.waste));
      // a few items are free; a batch takes downtime
      const units = SalvageOps.stripUnits(list.filter((s) => picks[s.item.id]).map((s) => ({ item: s.item, qty: qty(s) })));
      const minutes = stripMinutes(units);
      if (minutes) time = minutes;
      fact("NEONHOME.Strip.Fact.time", minutes ? L("NEONHOME.Strip.TimeBatch", { time: formatMinutes(minutes), n: units, free: STRIP_FREE, each: formatMinutes(STRIP_MINUTES) }) : L("NEONHOME.Strip.TimeFree", { free: STRIP_FREE }));
      if (!list.length) blocked = L("NEONHOME.Strip.Nothing", { name: actor.name });
      else if (!plan.ok) blocked = plan.total ? L("NEONHOME.Strip.Short", { have: eb(plan.total), need: eb(plan.need), materials: `${count} × ${TIER_NAMES[tier]} Tech Materials` }) : L("NEONHOME.Strip.PickSome");
      break;
    }
    case "perkTraining": {
      const level = TRAINING[p.level] ? p.level : "intense";
      const t = TRAINING[level];
      fields.push(field("level", "NEONHOME.Downtime.Field.training", { select: true, options: opt(Object.keys(TRAINING), level, (k) => L(`NEONHOME.Downtime.Training.${k}`)) }));
      const owned = PerkOps.record(actor).owned.map((o) => o.id);
      const aims = PERKS.filter((x) => x.repeat || !owned.includes(x.id)).sort((a, b) => a.name.localeCompare(b.name));
      fields.push(field("aim", "NEONHOME.Downtime.Field.aim", { select: true, options: [{ value: "", label: "—", selected: !p.aim }, ...aims.map((x) => ({ value: x.id, label: x.name, selected: x.id === p.aim }))] }));
      time = MIN.week;
      fact("NEONHOME.Downtime.Fact.materials", eb(t.eb));
      fact("NEONHOME.Downtime.Fact.roll", L("NEONHOME.Downtime.TrainingRoll", { dice: t.dice }));
      if (CPR.wealth(actor) < t.eb) blocked = L("NEONHOME.Downtime.NoEb", { name: actor.name, eb: eb(t.eb) });
      break;
    }
    case "train": {
      const skills = actor.items.filter((i) => i.type === "skill").sort((a, b) => a.name.localeCompare(b.name));
      const skill = skills.find((i) => i.id === p.skill) ?? skills[0];
      if (!skill) {
        blocked = L("NEONHOME.Train.PickSkill");
        break;
      }
      const lvl = Number(skill.system?.level) || 0;
      const double = skill.system?.difficulty === "difficult";
      const academic = ACADEMIC.includes(skill.system?.category);
      const teacher = TEACHERS[p.teacher] ? p.teacher : "street";
      fields.push(field("skill", "NEONHOME.Train.Field.skill", { select: true, options: skills.map((i) => ({ value: i.id, label: `${i.name} ${Number(i.system?.level) || 0}${i.system?.difficulty === "difficult" ? " (×2)" : ""}`, selected: i === skill })) }));
      fields.push(field("teacher", "NEONHOME.Train.Field.teacher", { select: true, options: opt(Object.keys(TEACHERS), teacher, (k) => L(`NEONHOME.Train.Teacher.${k}`)) }));
      let t = TEACHERS[teacher];
      if (teacher === "crewmate") {
        const mates = game.actors.filter((a) => a.type === "character" && a !== actor && a.isOwner && (Number(CPR.skill(a, skill.name)?.system?.level) || 0) >= 6);
        const mate = mates.find((a) => a.id === p.crewmate) ?? mates[0];
        if (!mate) {
          blocked = L("NEONHOME.Train.NoCrewmate", { skill: skill.name });
          break;
        }
        fields.push(field("crewmate", "NEONHOME.Train.Field.crewmate", { select: true, options: mates.map((a) => ({ value: a.id, label: `${a.name} (${CPR.skill(a, skill.name)?.system?.level})`, selected: a === mate })) }));
        t = crewTeacher(CPR.skill(mate, skill.name)?.system?.level);
        p.crewmate = mate.id;
      }
      fields.push(field("chip", "NEONHOME.Train.Field.chip", { select: true, options: opt(["0", "1"], p.chip ? "1" : "0", (v) => L(v === "1" ? "NEONHOME.Train.Chip" : "NEONHOME.Train.NoChip")) }));
      fields.push(field("push", "NEONHOME.Train.Field.push", { select: true, options: opt(["0", "1"], p.push ? "1" : "0", (v) => L(v === "1" ? "NEONHOME.Train.PushIt" : "NEONHOME.Train.NoPush")) }));
      const hasElementary = PerkOps.record(actor).owned.some((o) => o.id === "elementary");
      if (hasElementary && academic) fields.push(field("focus", "NEONHOME.Train.Field.focus", { select: true, options: opt(["0", "1"], p.focus ? "1" : "0", (v) => L(v === "1" ? "NEONHOME.Train.Focus" : "NEONHOME.Train.NoFocus")) }));
      const chip = p.chip === "1" || p.chip === true;
      const week = trainingWeek(t, { level: lvl, double, academic, chip, elementary: hasElementary && academic && (p.focus === "1" || p.focus === true), founder: isFounder(PerkOps.record(actor), skill) });
      const banked = LifeOps.progress(actor)[flagKey(skill.name)] ?? 0;
      const ncu = LifeOps.ncu(actor);
      time = t.side ? null : MIN.week;
      fact("NEONHOME.Train.Fact.progress", L("NEONHOME.Train.Progress", { have: banked, need: lvl < 10 ? levelCost(lvl + 1, double) : "—", level: lvl + 1 }));
      fact("NEONHOME.Train.Fact.week", week.ok ? L("NEONHOME.Train.Week", { n: week.progress }) : "—");
      const fee = teacher === "ncu" ? (ncu.weeks % NCU.termWeeks === 0 ? t.term : 0) : t.eb;
      fact("NEONHOME.Downtime.Fact.materials", teacher === "ncu" ? L("NEONHOME.Train.Term", { eb: eb(t.term), weeks: ncu.weeks % NCU.termWeeks, due: eb(fee) }) : fee ? eb(fee) : L("NEONHOME.Train.Free"));
      fact("NEONHOME.Train.Fact.max", String(t.max));
      if (t.side) fact("NEONHOME.Downtime.Fact.note", L("NEONHOME.Train.SideNote"));
      if (t.bd) fact("NEONHOME.Downtime.Fact.note", L("NEONHOME.Train.BdNote"));
      if (p.push === "1" || p.push === true) fact("NEONHOME.Train.Fact.push", L("NEONHOME.Train.PushNote"));
      if (!week.ok) blocked = L(`NEONHOME.Train.Why.${week.why}`, { skill: skill.name, max: t.max });
      else if (teacher === "ncu" && !ncu.enrolled) {
        blocked = L("NEONHOME.Train.NotEnrolled");
        enroll = true;
      } else if (fee > CPR.wealth(actor)) blocked = L("NEONHOME.Downtime.NoEb", { name: actor.name, eb: eb(fee) });
      if (lvl < 10) {
        const gap = Math.max(0, levelCost(lvl + 1, double) - banked);
        const ip = Number(foundry.utils.getProperty(actor, "system.improvementPoints.value")) || 0;
        topOff = { skill: skill.id, n: gap, ip, short: gap > ip };
      }
      break;
    }
    case "source": {
      const can = LifeOps.sourcers(actor);
      if (!can.length) {
        blocked = L("NEONHOME.Source.NoRole", { name: actor.name });
        break;
      }
      const who = can.find((c) => c.role === p.role) ?? can[0];
      if (can.length > 1) fields.push(field("role", "NEONHOME.Downtime.Field.role", { select: true, options: can.map((c) => ({ value: c.role, label: L(`NEONHOME.Downtime.Role.${c.role}`), selected: c === who })) }));
      fields.push(field("item", "NEONHOME.Source.Field.item", { drop: true, value: p.itemInfo ?? null }));
      time = MIN.week;
      const s = SOURCERS[who.role];
      // only the categories the Role ever reaches (a Netrunner's stop at Expensive)
      fact("NEONHOME.Source.Fact.reach", reachable(who.role).map((c) => `${L(`NEONHOME.Maint.Price.${c}`)} ${s.reach[SOURCE_CATEGORIES.indexOf(c)]}`).join(" · "));
      fact("NEONHOME.Source.Fact.price", L(s.mult > 1 ? (s.check ? "NEONHOME.Source.Double" : "NEONHOME.Source.DoubleNoCheck") : "NEONHOME.Source.Market"));
      if (s.goods) fact("NEONHOME.Downtime.Fact.note", L(`NEONHOME.Source.Goods.${who.role}`));
      fact("NEONHOME.Downtime.Fact.note", L("NEONHOME.Source.KnowIt"));
      if (!p.itemInfo) {
        blocked = L("NEONHOME.Downtime.DropItem");
        break;
      }
      const cat = PRICE_CATEGORIES[Math.max(0, priceCategory(p.itemInfo.price))].key;
      if (s.check && SOURCING_DV[cat]) fact("NEONHOME.Downtime.Fact.dv", `DV${SOURCING_DV[cat]}`);
      fact("NEONHOME.Source.Fact.cost", eb(p.itemInfo.price * s.mult));
      if (!SOURCING_DV[cat]) blocked = L("NEONHOME.Source.OffTheShelf", { item: p.itemInfo.name });
      else if (!canReach(who.role, who.rank, cat)) blocked = L("NEONHOME.Source.OutOfReach", { name: actor.name, item: p.itemInfo.name, category: L(`NEONHOME.Maint.Price.${cat}`) });
      else if (!sourceable(who.role, { type: p.itemInfo.type, system: { type: p.itemInfo.upgradeFor } })) blocked = L(`NEONHOME.Source.Goods.${who.role}`);
      else if (p.itemInfo.price * s.mult > CPR.wealth(actor)) blocked = L("NEONHOME.Downtime.NoEb", { name: actor.name, eb: eb(p.itemInfo.price * s.mult) });
      break;
    }
    case "art": {
      const quality = ART[p.quality] ? p.quality : "premium";
      const skill = ART_SKILLS.includes(p.skill) ? p.skill : ART_SKILLS[0];
      fields.push(field("title", "NEONHOME.Art.Field.title", { text: true, value: p.title ?? "" }));
      fields.push(field("skill", "NEONHOME.Downtime.Field.skill", { select: true, options: opt(ART_SKILLS, skill, (s) => s) }));
      fields.push(field("quality", "NEONHOME.Art.Field.quality", { select: true, options: opt(Object.keys(ART), quality, (q) => `${L(`NEONHOME.Maint.Price.${q}`)} (DV${ART[q].dv})`) }));
      if (quality === "superLuxury") fields.push(field("value", "NEONHOME.Art.Field.value", { number: true, value: Math.floor(Number(p.value) || 10000), min: 10000, max: 1000000 }));
      const job = artJob(quality, p.value);
      time = job.minutes;
      fact("NEONHOME.Downtime.Fact.dv", `DV${job.dv}`);
      fact("NEONHOME.Downtime.Fact.materials", eb(job.eb));
      fact("NEONHOME.Art.Fact.humanity", L("NEONHOME.Art.PerMonth", { n: job.humanity }));
      fact("NEONHOME.Downtime.Fact.note", L("NEONHOME.Art.Note"));
      if (job.eb > CPR.wealth(actor)) blocked = L("NEONHOME.Downtime.NoEb", { name: actor.name, eb: eb(job.eb) });
      break;
    }
    case "market": {
      const skill = MARKET_FIND[p.skill] ? p.skill : "Streetwise";
      fields.push(field("skill", "NEONHOME.Downtime.Field.skill", { select: true, options: opt(Object.keys(MARKET_FIND), skill, (s) => `${s} (DV${MARKET_FIND[s]})`) }));
      time = MIN.day;
      fact("NEONHOME.Downtime.Fact.dv", `DV${MARKET_FIND[skill]}`);
      fact("NEONHOME.Downtime.Fact.note", L("NEONHOME.Market.Note"));
      break;
    }
    case "bodysculpt": {
      const list = patients(actor, { self: false });
      const who = list.find((a) => a.id === p.patient) ?? list[0];
      const kind = BODYSCULPT[p.kind] ? p.kind : "standard";
      if (!who) {
        blocked = L("NEONHOME.Downtime.PickPatient");
        break;
      }
      fields.push(field("patient", "NEONHOME.Downtime.Field.patient", { select: true, options: list.map((a) => ({ value: a.id, label: a.name, selected: a === who })) }));
      fields.push(field("kind", "NEONHOME.Sculpt.Field.kind", { select: true, options: opt(Object.keys(BODYSCULPT), kind, (k) => L(`NEONHOME.Sculpt.Kind.${k}`)) }));
      fields.push(field("look", "NEONHOME.Sculpt.Field.look", { text: true, value: p.look ?? "" }));
      time = BODYSCULPT_MINUTES;
      fact("NEONHOME.Downtime.Fact.dv", `DV${BODYSCULPT[kind].dv}`);
      fact("NEONHOME.Downtime.Fact.materials", eb(BODYSCULPT[kind].materials));
      fact("NEONHOME.Downtime.Fact.roll", L("NEONHOME.Sculpt.Roll", { rank: CPR.abilityRank(actor, "Surgery Skill") }));
      if (BODYSCULPT[kind].hl) fact("NEONHOME.Downtime.Fact.humanity", L("NEONHOME.Sculpt.Hl", { patient: who.name }));
      fact("NEONHOME.Downtime.Fact.note", L("NEONHOME.Sculpt.Note"));
      if (!CPR.abilityRank(actor, "Surgery Skill")) blocked = L("NEONHOME.Downtime.NeedsSurgery", { name: actor.name });
      else if (BODYSCULPT[kind].materials > CPR.wealth(actor)) blocked = L("NEONHOME.Downtime.NoEb", { name: actor.name, eb: eb(BODYSCULPT[kind].materials) });
      break;
    }
    case "pharma": {
      const drug = PHARMA[p.drug] ? p.drug : "speedheal";
      fields.push(field("drug", "NEONHOME.Downtime.Field.drug", { select: true, options: opt(Object.keys(PHARMA), drug, (d) => L(`NEONHOME.Downtime.Drug.${d}`)) }));
      time = MIN.hour;
      const skill = CPR.abilityRank(actor, "Medical Tech Skill");
      const job = pharmaJob(drug, skill);
      fact("NEONHOME.Downtime.Fact.dv", `DV${job.dv}`);
      fact("NEONHOME.Downtime.Fact.materials", eb(job.materials));
      fact("NEONHOME.Downtime.Fact.makes", L("NEONHOME.Downtime.Doses", { n: job.doses }));
      fact("NEONHOME.Downtime.Fact.effect", PHARMA[drug]);
      fact("NEONHOME.Downtime.Fact.note", L("NEONHOME.Downtime.PharmaPoints", { n: CPR.abilityRank(actor, PHARMA_ABILITY) }));
      if (CPR.abilityRank(actor, PHARMA_ABILITY) < job.points) blocked = L("NEONHOME.Downtime.NeedsPharma", { name: actor.name });
      else if (!skill) blocked = L("NEONHOME.Downtime.NeedsMedTech", { name: actor.name });
      else if ((roles.medtech ?? 0) < job.medicine) blocked = L("NEONHOME.Downtime.NeedsMedicine", { name: actor.name, n: job.medicine });
      else if (job.materials > CPR.wealth(actor)) blocked = L("NEONHOME.Downtime.NoEb", { name: actor.name, eb: eb(job.materials) });
      break;
    }
    case "dose": {
      // an Immunosuppressant given to a patient: an Action, no downtime
      const list = patients(actor);
      const who = list.find((a) => a.id === p.patient) ?? list[0];
      if (!who) {
        blocked = L("NEONHOME.Downtime.PickPatient");
        break;
      }
      fields.push(field("patient", "NEONHOME.Downtime.Field.patient", { select: true, options: list.map((a) => ({ value: a.id, label: a.name, selected: a === who })) }));
      p.patient = who.id;
      const name = L(`NEONHOME.Downtime.Drug.${IMMUNO.key}`);
      const have = actor.items.filter((i) => i.type === "drug" && i.name.toLowerCase() === name.toLowerCase()).reduce((n, i) => n + (Number(i.system?.amount) || 0), 0);
      const hum = CPR.humanity(who);
      fact("NEONHOME.Immuno.Fact.doses", String(have));
      fact("NEONHOME.Downtime.Fact.humanity", `${hum.value}/${hum.max}`);
      fact("NEONHOME.Downtime.Fact.effect", PHARMA[IMMUNO.key]);
      const on = DowntimeOps.immuno(who);
      if (!have) blocked = L("NEONHOME.Immuno.NoDose", { name: actor.name });
      else if (on) blocked = L("NEONHOME.Immuno.TooSoon", { patient: who.name });
      else if (DowntimeOps._onBlockers(who)) blocked = L("NEONHOME.Immuno.Blockers", { patient: who.name });
      break;
    }
    case "therapy": {
      const list = patients(actor, { self: false });
      const who = list.find((a) => a.id === p.patient) ?? list[0];
      const kind = THERAPY[p.therapy] ? p.therapy : "standard";
      if (!who) {
        blocked = L("NEONHOME.Downtime.PickPatient");
        break;
      }
      fields.push(field("patient", "NEONHOME.Downtime.Field.patient", { select: true, options: list.map((a) => ({ value: a.id, label: a.name, selected: a === who })) }));
      fields.push(field("therapy", "NEONHOME.Downtime.Field.therapy", { select: true, options: opt(Object.keys(THERAPY), kind, (t) => L(`NEONHOME.Downtime.Therapy.${t}`)) }));
      time = MIN.week;
      fact("NEONHOME.Downtime.Fact.dv", `DV${THERAPY[kind].dv}`);
      fact("NEONHOME.Downtime.Fact.materials", eb(THERAPY[kind].materials));
      fact("NEONHOME.Downtime.Fact.effect", L(`NEONHOME.Downtime.TherapyEffect.${kind}`));
      const hum = CPR.humanity(who);
      if (THERAPY[kind].heal) fact("NEONHOME.Downtime.Fact.humanity", `${hum.value}/${hum.max}`);
      if (DowntimeOps.immuno(who)?.bonus) fact("NEONHOME.Downtime.Fact.roll", L("NEONHOME.Immuno.TherapyBonus", { patient: who.name, n: IMMUNO.therapy }));
      fact("NEONHOME.Downtime.Fact.note", L("NEONHOME.Downtime.TherapyBoth", { patient: who.name }));
      break;
    }
    case "rumor": {
      const depth = RUMORS[p.depth] ? p.depth : "typical";
      const skill = RUMOR_SKILLS.includes(p.skill) ? p.skill : RUMOR_SKILLS[0];
      const hours = Math.max(1, Math.floor(Number(p.hours) || 24));
      fields.push(field("depth", "NEONHOME.Downtime.Field.depth", { select: true, options: opt(Object.keys(RUMORS), depth, (d) => `${L(`NEONHOME.Downtime.Rumor.${d}`)} (DV${RUMORS[d]})`) }));
      fields.push(field("skill", "NEONHOME.Downtime.Field.skill", { select: true, options: opt(RUMOR_SKILLS, skill, (s) => s) }));
      fields.push(field("hours", "NEONHOME.Downtime.Field.hours", { number: true, value: hours, min: 1, max: 720, hint: L("NEONHOME.Downtime.TimeYours") }));
      time = hours * MIN.hour;
      fact("NEONHOME.Downtime.Fact.dv", `DV${RUMORS[depth]}`);
      break;
    }
    case "story": {
      const evidence = Math.max(0, Math.floor(Number(p.evidence) || 0));
      const hours = Math.max(1, Math.floor(Number(p.hours) || 24));
      fields.push(field("title", "NEONHOME.Downtime.Field.title", { text: true, value: p.title ?? "" }));
      fields.push(field("evidence", "NEONHOME.Downtime.Field.evidence", { number: true, value: evidence, min: 0, max: 20 }));
      fields.push(field("hours", "NEONHOME.Downtime.Field.hours", { number: true, value: hours, min: 1, max: 720, hint: L("NEONHOME.Downtime.TimeYours") }));
      time = hours * MIN.hour;
      fact("NEONHOME.Downtime.Fact.chance", L("NEONHOME.Downtime.Chance", { n: believability(roles.media ?? 0, evidence) }));
      break;
    }
    case "nightMarket": {
      time = MIN.day;
      const pick = MARKET_CATEGORIES.includes(p.pick) ? p.pick : "";
      fields.push(field("pick", "NEONHOME.Market.Field.pick", { select: true, options: [{ value: "", label: L("NEONHOME.Market.RollBoth"), selected: !pick }, ...MARKET_CATEGORIES.map((c) => ({ value: c, label: L(`NEONHOME.Market.Category.${c}`), selected: c === pick }))] }));
      const rank = roles.fixer ?? 0;
      fact("NEONHOME.Downtime.Fact.rank", L("NEONHOME.Downtime.OperatorRank", { n: rank }));
      if (rank < NIGHT_MARKET_RANK) blocked = L("NEONHOME.Downtime.NightMarketRank", { name: actor.name });
      break;
    }
  }
  if (spread) fact("NEONHOME.Downtime.Fact.project", L("NEONHOME.Project.HowItGoes"));
  else if (time !== null && state.source === "hub" && state.active && time > state.left) blocked ||= L("NEONHOME.Downtime.NotEnough", { name: actor.name, need: formatMinutes(time), left: formatMinutes(state.left) });
  // a Maker panel starts new work: what's already under way of the kind is carried on in Projects
  const underway = MAKER.includes(id) || id === "program"
    ? ProjectOps.list(actor).filter((x) => (id === "program" ? !!x.data?.program : x.kind === id && !x.data?.program)).map((x) => ({ label: x.label, pct: meter(x).pct, stage: L(`NEONHOME.Project.Stage.${stage(x)}`, { left: formatMinutes(x.minutes - x.done) }) }))
    : [];
  // nothing to roll: just the time spent
  return { underway, fields, facts, time, blocked, table, maker: spread, strip, stripping: id === "strip", noRoll: id === "rest" || id === "nightMarket" || id === "dose" || (id === "source" && !SOURCERS[(LifeOps.sourcers(actor).find((c) => c.role === p.role) ?? LifeOps.sourcers(actor)[0])?.role]?.check), blueprintPiece, whoTurnsUp, enroll, topOff };
}

export const DowntimeTab = {
  id: "downtime",
  icon: "fa-solid fa-mug-hot",
  label: "NEONHOME.Downtime.Title",
  template: `${TEMPLATE_PATH}/downtime.hbs`,
  available: () => Settings.get("downtimeTab") !== false,

  async prepare(app, actor) {
    const isGM = game.user.isGM;
    const ui = (app.uiState.downtime ??= { action: "hustle", params: {} });
    const state = Downtime.state(actor);
    const call = Downtime.current();
    const roles = CPR.roles(actor);
    // a Medtech (a Specialty at 4+, or cooking) and a Netrunner (building) do Maker work of their own:
    // a Tech's panels, under the first of those Roles they have (a Tech has them already)
    const otherMaker = roles.tech === undefined ? ACTIONS.tech.filter((a) => MAKER.includes(a.id) && makerDomains(actor, a.id).length) : [];
    const makerUnder = ["medtech", "netrunner"].find((r) => roles[r] !== undefined);
    const groups = Object.entries(ACTIONS)
      .filter(([key]) => key === "anyone" || roles[key] !== undefined)
      .map(([key, actions]) => ({
        key,
        label: key === "anyone" ? L("NEONHOME.Downtime.Anyone") : L(`NEONHOME.Downtime.Role.${key}`),
        actions: [...actions, ...(key === makerUnder ? otherMaker : []), ...(key === "netrunner" && makerDomains(actor, "fabricate").includes("net") ? [PROGRAM_ACTION] : [])].filter((a) => a.id !== "perkTraining" || Settings.get("perks") !== false).map((a) => ({ ...a, label: L(`NEONHOME.Downtime.Action.${a.id}`), timeLabel: a.time ? formatMinutes(a.time) : "", selected: a.id === ui.action }))
      }))
      .filter((g) => g.actions.length);
    const projects = ProjectOps.list(actor);
    for (const g of groups) for (const a of g.actions) if (a.id === "projects" && projects.length) a.timeLabel = String(projects.length);
    if (!groups.some((g) => g.actions.some((a) => a.selected))) ui.action = "hustle";
    for (const g of groups) for (const a of g.actions) a.selected = a.id === ui.action;
    const params = (ui.params[ui.action] ??= {});
    const sel = panel(actor, ui.action, params, { roles, state });
    // downtime actions spend the character's downtime: they need to be in it (the GM too)
    const can = state.active;
    ui.can = can;
    // the workshop: what needs maintaining or repairing
    let workshop = null;
    if (sel.workshop) {
      // the character's gear, then what's in their home stash
      const stored = await MaintOps.stashList(actor);
      const flat = [
        ...flattenList(await MaintOps.list(actor)).map((e) => ({ ...e, holder: actor })),
        ...flattenList(stored?.list ?? []).map((e) => ({ ...e, holder: stored.stash, stash: true }))
      ];
      workshop = {
        due: flat.filter((e) => e.status === "due" && e.condition !== "destroyed" && e.condition !== "dbr").map((e) => ({ id: e.id, name: e.name, img: e.img, dv: e.dv, time: formatMinutes(e.minutes), skill: e.skill, stash: !!e.stash })),
        broken: flat.filter((e) => e.condition === "destroyed").map((e) => {
          const under = ProjectOps.repairOf(actor, e.holder, e.id);
          const price = Number(e.holder.items.get(e.id)?.system?.price?.market) || 0;
          return { id: e.id, name: e.name, img: e.img, dv: e.repair.dv, time: formatMinutes(e.repair.minutes), skill: e.skill, pct: under ? meter(under).pct : null, stash: !!e.stash, labor: eb(shopLabor(price)) };
        }),
        // armor that's lost SP waits for a repair back to full (2070)
        ablated: [actor, ...(stored?.stash ? [stored.stash] : [])].flatMap((holder) => holder.items.filter((i) => armorRepair(i)).map((i) => {
          const job = armorRepair(i);
          const under = ProjectOps.repairOf(actor, holder, i.id, { armor: true });
          const s = i.system ?? {};
          const sp = [s.bodyLocation?.sp ? `${Math.max(0, s.bodyLocation.sp - (s.bodyLocation.ablation || 0))}/${s.bodyLocation.sp}` : "", s.headLocation?.sp ? `${Math.max(0, s.headLocation.sp - (s.headLocation.ablation || 0))}/${s.headLocation.sp}` : ""].filter(Boolean).join(" · ");
          return { id: i.id, name: i.name, img: i.img, sp, dv: job.dv, time: formatMinutes(job.minutes), labor: eb(job.labor), pct: under ? meter(under).pct : null, stash: holder !== actor };
        })),
        // vehicles below full SDP
        vehicles: HomeStore.vehicles(actor).filter((v) => v.kind === "actor" && v.doc?.isOwner).map((v) => {
          const hp = v.doc.system?.derivedStats?.hp ?? {};
          const job = vehicleRepair(hp.value, hp.max);
          if (!job) return null;
          const under = ProjectOps.vehicleRepairOf(actor, v.doc);
          return { uuid: v.doc.uuid, name: v.name, img: v.img, sdp: `${hp.value}/${hp.max}`, state: L(`NEONHOME.Workshop.Vehicle.${job.state}`), dv: job.dv, time: formatMinutes(job.minutes), labor: eb(job.labor), pct: under ? meter(under).pct : null };
        }).filter(Boolean)
      };
    }
    // salvage waiting to be picked out (any time: the trip's already made)
    let hauls = null;
    if (ui.action === "salvage") {
      hauls = SalvageOps.hauls(actor).map((h) => {
        const left = haulLeft(h);
        return {
          id: h.id,
          title: L("NEONHOME.Salvage.HaulTitle", { category: SalvageOps.categoryName(h.category), place: SalvageOps.placeName(h.era, h.location), era: h.era }),
          worth: eb(h.worth),
          left: eb(left),
          pct: h.worth ? Math.round((left / h.worth) * 100) : 0,
          taken: h.taken.map((t) => t.name).join(", "),
          tiers: TIERS.filter((t) => unitsFor(left, t) >= 1).map((t) => ({ tier: t, label: `${TIER_NAMES[t]} (${eb(tierEb(t))})` })),
          category: SalvageOps.categoryName(h.category)
        };
      });
    }
    // projects under way: the meter, the halfway mark, and what can be done next
    const projectRows = sel.projects ? projects.map((pr) => projectRow(pr, state, ui.picks?.[pr.id])) : null;
    const others = Object.keys(roles).filter((r) => !ACTIONS[r]).map((r) => L(`NEONHOME.Downtime.Role.${r}`));
    return {
      dt: {
        isGM,
        hub: !!Downtime.hub,
        call: call ? { label: call.label || L("NEONHOME.Downtime.Title"), total: call.total ? formatMinutes(call.total) : "" } : null,
        state: {
          active: state.active,
          timed: state.left !== null && state.source === "hub",
          left: state.left !== null ? formatMinutes(state.left) : "",
          spent: formatMinutes(state.spent),
          pct: state.total ? Math.round((state.spent / state.total) * 100) : 0
        },
        notTaking: !!call && !state.active,
        manualOn: Settings.get("downtimeOn") === true,
        can,
        groups,
        roleNote: others.length ? L("NEONHOME.Downtime.HustleOnly", { roles: others.join(", ") }) : "",
        selected: {
          id: ui.action,
          label: L(`NEONHOME.Downtime.Action.${ui.action}`),
          blurb: L(`NEONHOME.Downtime.Blurb.${ui.action}`),
          timeLabel: sel.time ? formatMinutes(sel.time) : "",
          ...sel,
          workshop,
          projects: projectRows,
          hauls,
          canDo: can && !sel.blocked && !sel.workshop && !sel.projects
        },
        log: Downtime.log(actor).map((e) => ({ label: e.label, time: formatMinutes(e.minutes), ours: e.source === MODULE_ID }))
      }
    };
  },

  actions: {
    dtSelect(event, target) {
      const ui = (this.uiState.downtime ??= { action: "hustle", params: {} });
      ui.action = target.closest("[data-dt]")?.dataset.dt ?? ui.action;
      this.render();
    },
    dtPerform(event, target) {
      const ui = this.uiState.downtime;
      // the button does its own panel's action, never another one's (a stale click after a redraw)
      const id = target?.dataset.dtPerform ?? ui.action;
      if (id !== ui.action) return this.render();
      const params = { ...(ui.params[id] ?? {}) };
      if (MAKER.includes(id) || id === "program") {
        return this.act(async () => {
          const now = params.now === "none" ? 0 : params.now === "custom" ? Math.max(0, Math.floor(Number(params.nowMinutes) || 0)) : params.now ?? "all";
          // a shard program is a Netrunner's Fabricate
          const started = id === "program"
            ? await ProjectOps.start(this.actor, "fabricate", { ...params, program: params.program ?? SHARD_PROGRAMS[0].key, domain: "net" }, { minutes: now, event })
            : await ProjectOps.start(this.actor, id, params, { minutes: now, event });
          if (started) {
            ui.params[id] = {};
            ui.action = "projects";
          }
        });
      }
      if (id === "salvage") return this.act(() => SalvageOps.trip(this.actor, params, { event }));
      if (id === "train") return this.act(() => LifeOps.train(this.actor, { ...params, chip: params.chip === "1", push: params.push === "1", focus: params.focus === "1" }, { event }));
      if (id === "source") return this.act(() => LifeOps.source(this.actor, params, { event }));
      if (id === "art") return this.act(() => LifeOps.art(this.actor, params, { event }));
      if (id === "market") return this.act(() => LifeOps.market(this.actor, params, { event }));
      if (id === "bodysculpt") return this.act(() => LifeOps.bodysculpt(this.actor, params, { event }));
      if (id === "nightMarket") {
        return this.act(async () => {
          const res = await DowntimeOps.perform(this.actor, id, params, { event });
          if (res?.ok) await LifeOps._stock(this.actor, params.pick || null);
        });
      }
      if (id === "strip") {
        return this.act(async () => {
          const res = await SalvageOps.strip(this.actor, params.picks, params.tier ?? "costly", params.count ?? 1);
          if (res) ui.params.strip = { tier: params.tier, count: params.count };
        });
      }
      return this.act(() => DowntimeOps.perform(this.actor, id, params, { event }));
    },
    dtWork(event, target) {
      const el = target.closest("[data-item-id]");
      const id = el?.dataset.itemId;
      const mode = target.dataset.mode;
      const holder = el?.dataset.holder === "stash" ? HomeStore.stash(this.actor) ?? this.actor : this.actor;
      if (mode === "repair") return this.act(() => ProjectOps.repair(this.actor, holder, id, { event }));
      if (mode === "armor") return this.act(() => ProjectOps.repairArmor(this.actor, holder, id, { event }));
      if (mode === "shopItem" || mode === "shopArmor") return this.act(() => ProjectOps.shop(this.actor, { owner: holder, item: id, what: mode === "shopArmor" ? "armor" : "item" }));
      if (mode === "vehicle" || mode === "shopVehicle") {
        const vehicle = fromUuidSync(target.closest("[data-vehicle]")?.dataset.vehicle);
        if (!vehicle) return;
        return this.act(() => (mode === "vehicle" ? ProjectOps.repairVehicle(this.actor, vehicle, { event }) : ProjectOps.shop(this.actor, { vehicle, what: "vehicle" })));
      }
      return this.act(() => MaintOps.check(holder, id, { mode, mechanic: this.actor, event }));
    },
    dtProjWork(event, target) {
      const row = target.closest("[data-project]");
      const id = row?.dataset.project;
      // the slider's amount, or a step button's
      const m = target.dataset.minutes === "pick" ? row.querySelector(".nah-timepick")?.dataset.value : target.dataset.minutes;
      if (target.dataset.minutes === "pick" && this.uiState.downtime?.picks) delete this.uiState.downtime.picks[id];
      return this.act(() => ProjectOps.work(this.actor, id, m === "check" || m === "all" ? m : Number(m), { event }));
    },
    dtProjHelp(event, target) {
      const id = target.closest("[data-project]")?.dataset.project;
      return this.act(() => ProjectOps.setHelp(this.actor, id, target.dataset.on === "1"));
    },
    dtProjRoll(event, target) {
      const id = target.closest("[data-project]")?.dataset.project;
      return this.act(() => ProjectOps.roll(this.actor, id, { event }));
    },
    dtProjAbandon(event, target) {
      const id = target.closest("[data-project]")?.dataset.project;
      return this.act(async () => {
        const ok = await Compat.DialogV2.confirm({
          window: { title: L("NEONHOME.Project.Abandon"), icon: "fa-solid fa-trash" },
          content: `<p>${L("NEONHOME.Project.AbandonAsk")}</p>`,
          classes: ["neon-home-dialog"],
          rejectClose: false
        });
        if (ok) await ProjectOps.abandon(this.actor, id);
      });
    },
    dtHaulTier(event, target) {
      const id = target.closest("[data-haul]")?.dataset.haul;
      return this.act(() => SalvageOps.takeMaterials(this.actor, id, target.dataset.tier, 1));
    },
    dtHaulLeave(event, target) {
      const id = target.closest("[data-haul]")?.dataset.haul;
      return this.act(async () => {
        const ok = await Compat.DialogV2.confirm({
          window: { title: L("NEONHOME.Salvage.Leave"), icon: "fa-solid fa-dumpster" },
          content: `<p>${L("NEONHOME.Salvage.LeaveAsk")}</p>`,
          classes: ["neon-home-dialog"],
          rejectClose: false
        });
        if (ok) await SalvageOps.leave(this.actor, id);
      });
    },
    dtEnroll(event, target) {
      return this.act(() => LifeOps.enroll(this.actor, { donate: target.dataset.donate === "1" }, { event }));
    },
    dtTopOff(event, target) {
      return this.act(() => LifeOps.topOff(this.actor, target.dataset.skill));
    },
    dtWhoTurnsUp() {
      const p = this.uiState.downtime?.params?.salvage ?? {};
      const crew = (p.crew ?? []).map((id) => game.actors.get(id)).filter(Boolean);
      return this.act(() => SalvageOps.whoTurnsUp([this.actor, ...crew], p.location));
    },
    dtBlueprintPiece(event, target) {
      const ui = this.uiState.downtime;
      const id = target.dataset.item;
      return this.act(async () => {
        const bp = await MakerOps.blueprintPiece(this.actor, id);
        // fabricate from the new blueprint
        if (bp) {
          const params = (ui.params.fabricate ??= {});
          params.item = bp.uuid;
          params.itemInfo = { ...params.itemInfo, blueprint: bp.name, linked: true, held: true };
        }
      });
    },
    dtOpenHub() {
      Downtime.open();
    },
    dtSwitch(event, target) {
      return this.act(() => Downtime.setOn(target.dataset.on === "1"));
    }
  },

  onRender(app, root) {
    const ui = (app.uiState.downtime ??= { action: "hustle", params: {} });
    const params = () => (ui.params[ui.action] ??= {});
    for (const el of root.querySelectorAll("[data-dt-field]")) {
      const name = el.dataset.dtField;
      // a time picker's slider is kept as it moves (below), without redrawing the panel
      if (el.type === "range") continue;
      // text keeps its focus: stored as typed; choices re-work the panel
      if (el.tagName === "TEXTAREA" || el.type === "text") {
        el.addEventListener("input", () => (params()[name] = el.value));
      } else {
        el.addEventListener("change", () => {
          params()[name] = el.value;
          app.render();
        });
      }
    }
    // Time pickers: the slider and the typed days/hours/minutes move together. A project's pick is
    // kept across renders; its Put in button only takes something up to the max.
    for (const tp of root.querySelectorAll(".nah-timepick")) {
      const range = tp.querySelector("[data-tp-range]");
      const boxes = [...tp.querySelectorAll("[data-tp-unit]")];
      const msg = tp.querySelector("[data-tp-msg]");
      const max = Number(tp.dataset.max) || 0;
      const confirm = tp.closest("[data-project]")?.querySelector("[data-tp-confirm]");
      const show = (total) => {
        const over = total > max;
        tp.dataset.value = String(total);
        tp.classList.toggle("is-over", over);
        msg.textContent = over ? L("NEONHOME.Project.TooMuch", { max: formatMinutes(max) }) : `${formatMinutes(total)} · ${tp.dataset.maxLabel}`;
        if (confirm) confirm.disabled = !ui.can || over || total <= 0;
        const pid = tp.closest("[data-project]")?.dataset.project;
        if (pid) (ui.picks ??= {})[pid] = total;
      };
      const typed = () => boxes.reduce((n, b) => n + Math.max(0, Math.floor(Number(b.value) || 0)) * Number(b.dataset.tpUnit), 0);
      range.addEventListener("input", () => {
        const v = Number(range.value);
        boxes[0].value = Math.floor(v / MIN.day);
        boxes[1].value = Math.floor((v % MIN.day) / MIN.hour);
        boxes[2].value = v % MIN.hour;
        show(v);
      });
      for (const b of boxes) {
        b.addEventListener("input", () => {
          const total = typed();
          range.value = String(Math.min(max, total));
          show(total);
        });
      }
      // starting a project: the amount goes into its choices, and the panel says if it's too much
      if (tp.dataset.field) {
        const save = () => {
          params()[tp.dataset.field] = Number(tp.dataset.value) || 0;
          app.render();
        };
        range.addEventListener("change", save);
        for (const b of boxes) b.addEventListener("change", save);
      }
      show(Number(tp.dataset.value) || 0);
    }
    // a list of ticks (the salvage crew)
    for (const el of root.querySelectorAll("[data-dt-check]")) {
      el.addEventListener("change", () => {
        const name = el.dataset.dtCheck;
        const list = new Set(Array.isArray(params()[name]) ? params()[name] : []);
        if (el.checked) list.add(el.value);
        else list.delete(el.value);
        params()[name] = [...list];
        app.render();
      });
    }
    // Strip for parts: tick items, and how many of a stack
    const picks = () => (params().picks ??= {});
    for (const el of root.querySelectorAll("[data-strip-pick]")) {
      el.addEventListener("change", () => {
        const id = el.dataset.stripPick;
        if (el.checked) picks()[id] = Number(root.querySelector(`[data-strip-qty="${id}"]`)?.value) || 1;
        else delete picks()[id];
        app.render();
      });
    }
    for (const el of root.querySelectorAll("[data-strip-qty]")) {
      el.addEventListener("change", () => {
        const id = el.dataset.stripQty;
        if (!(id in picks())) return;
        picks()[id] = Math.max(1, Number(el.value) || 1);
        app.render();
      });
    }
    // Fabrication: drop the item to make; a haul: drop what was found (from the sidebar or a compendium)
    DnD.targets(root, async (data, target) => {
      if (data?.type !== "Item" || !data.uuid) return;
      if (target?.dataset.drop === "haul") {
        const id = target.closest("[data-haul]")?.dataset.haul;
        return app.act(() => SalvageOps.takeItem(app.actor, id, data.uuid));
      }
      const item = await fromUuid(data.uuid);
      if (!item) return;
      // an item to copy, or a blueprint (what the GM linked to it, at the invention's value)
      const made = fabricationOf(item.toObject());
      params().item = data.uuid;
      params().itemInfo = {
        name: made.data.name, img: made.data.img || item.img, price: made.price, skill: made.skill, stat: made.stat, dose: made.dose,
        net: isNetGear(made.data) || (!!made.blueprint && made.skill === RANK_MAKER.net.skill),
        category: L(`NEONHOME.Maint.Price.${PRICE_CATEGORIES[Math.max(0, priceCategory(made.price))].key}`),
        blueprint: made.blueprint, linked: made.linked, held: item.parent === app.actor, type: made.data.type, id: item.id,
        // what an item upgrade fits (a Netrunner sources deck Hardware, a Nomad vehicle upgrades)
        upgradeFor: made.data.type === "itemUpgrade" ? String(made.data.system?.type ?? "") : ""
      };
      app.render();
    });
  }
};
