import { MODULE_ID } from "../constants.js";
import { emptyInstalled } from "../data/install-tree.js";
import { CPR } from "../cpr.js";
import { HomeOps, RuleBlock } from "./ops.js";
import { MaintOps } from "./maint-ops.js";
import { PatientOps } from "./patient-ops.js";
import { Downtime, formatMinutes } from "./downtime.js";
import { DowntimeOps, workSkill } from "./downtime-ops.js";
import { PRICE_CATEGORIES, fieldExpertise, KINDS, kindOf, armorRepair, vehicleRepair, shopLabor } from "../data/maintenance.js";
import { makerJob, UPGRADES, inventPrice, HEAT, PACE, pacedMinutes } from "../data/downtime.js";
import { fabricationNeeds, upgradeNeeds, tierEb, needsLabel } from "../data/materials.js";
import { SalvageOps } from "./salvage-ops.js";
import { normalizeProject, stage, plan, needed, halfway, remaining } from "../data/projects.js";
import { MEDTECH_MAKER, MEDTECH_MAKER_POINTS, RANK_MAKER, DOSE_SKILL, DOSE_STAT, isCryoGear, isDose, isNetGear } from "../data/drugs.js";
import { makerDomains, roomExpertise } from "./maker-ops.js";
import { ProgramOps } from "./program-ops.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const esc = (s) => Handlebars.escapeExpression(String(s ?? ""));

/**
 * A finished invention's blueprint: a gear item holding the design (the player's description),
 * its price category and who invented it, priced at that category. Blueprints can be sold or handed
 * on like any gear; the GM writes up how the invention works.
 */
export function blueprintData(p, actor) {
  const cat = p.data?.category ?? "expensive";
  const price = Number(p.data?.value) || (PRICE_CATEGORIES.find((c) => c.key === cat)?.eb ?? 0);
  const title = p.data?.name || L("NEONHOME.Blueprint.Untitled");
  return {
    name: L("NEONHOME.Blueprint.Name", { name: title }),
    type: "gear",
    img: "icons/svg/book.svg",
    system: {
      description: {
        value: `<p><b>${esc(L("NEONHOME.Blueprint.Category"))}:</b> ${esc(L(`NEONHOME.Maint.Price.${cat}`))} (${price.toLocaleString()}eb)</p>`
          + `<p><b>${esc(L("NEONHOME.Blueprint.Inventor"))}:</b> ${esc(actor.name)} &middot; ${esc(p.skill)} DV${p.dv}</p>`
          + `<p>${esc(p.data?.text ?? "").replace(/\n/g, "<br>")}</p>`
          + `<p><em>${esc(L("NEONHOME.Blueprint.Note"))}</em></p>`
      },
      price: { market: price },
      amount: 1,
      equipped: "owned",
      isElectronic: false,
      concealable: { concealable: true, isConcealed: false }
    },
    flags: { [MODULE_ID]: { blueprint: { name: title, category: cat, value: price, text: p.data?.text ?? "", skill: p.skill, stat: p.stat, dv: p.dv, inventor: actor.name }, item: { category: "utility" } } }
  };
}

/**
 * What Fabrication makes from what was dropped in: the item itself, or from a blueprint, the item
 * the GM linked to it (else a plain gear item made from the design), at the blueprint's value and
 * with the skill it was invented with.
 * A dose (a street drug, poison or pharmaceutical) is made with INT + Science (Chemistry), whoever
 * makes it.
 * @param {object} source - the dropped item's data (toObject)
 * @returns {{data: object, price: number, skill: string, stat: string, dose: boolean, blueprint: string|null, linked: boolean}}
 */
export function fabricationOf(source) {
  const bp = source?.flags?.[MODULE_ID]?.blueprint;
  // a recipe item from the old Street Drug Synthesis rules: it stands for the drug it made
  const old = !bp ? source?.flags?.[MODULE_ID]?.recipe : null;
  if (old && typeof old === "object") {
    const price = Number(old.makes?.system?.price?.market) || Number(old.cost) || 0;
    const data = old.makes && typeof old.makes === "object"
      ? foundry.utils.deepClone(old.makes)
      : { name: String(old.name || source.name).replace(/^recipe:\s*/i, ""), type: "drug", img: "icons/svg/pill.svg", system: { description: { value: source.system?.description?.value ?? "" }, price: { market: price }, amount: 1, equipped: "owned" }, flags: {} };
    delete data._id;
    return { data, price, skill: DOSE_SKILL, stat: DOSE_STAT, dose: true, blueprint: null, linked: false };
  }
  if (!bp) {
    const data = foundry.utils.deepClone(source);
    delete data._id;
    const dose = isDose(data);
    return { data, price: Number(data.system?.price?.market) || 0, skill: dose ? DOSE_SKILL : workSkill(data), stat: dose ? DOSE_STAT : "tech", dose, blueprint: null, linked: false };
  }
  const price = Number(bp.value) || Number(source.system?.price?.market) || 0;
  let data;
  // a design worked out with Science (Chemistry) is a dose
  const chem = bp.skill === DOSE_SKILL;
  if (bp.makes) {
    data = foundry.utils.deepClone(bp.makes);
  } else {
    data = {
      name: bp.name || source.name,
      type: chem ? "drug" : "gear",
      img: source.img,
      system: { description: { value: source.system?.description?.value ?? "" }, price: { market: price }, amount: 1, equipped: "owned" },
      flags: {}
    };
  }
  delete data._id;
  // the made item isn't the blueprint
  if (data.flags?.[MODULE_ID]?.blueprint) delete data.flags[MODULE_ID].blueprint;
  const dose = chem || isDose(data);
  return { data, price, skill: bp.skill || (dose ? DOSE_SKILL : workSkill(data)), stat: dose ? DOSE_STAT : "tech", dose, blueprint: source.name, linked: !!bp.makes };
}

/** Actor flag: a character's projects under way. */
export const PROJECTS_FLAG = "projects";

/** Each kind's icon and the Expertise its check adds. */
const KIND = {
  fabricate: { icon: "fa-solid fa-industry", ability: "Fabrication Expertise" },
  upgrade: { icon: "fa-solid fa-microchip", ability: "Upgrade Expertise" },
  invent: { icon: "fa-solid fa-lightbulb", ability: "Invention Expertise" },
  repair: { icon: "fa-solid fa-toolbox", ability: "" }
};

/**
 * Long projects (see data/projects.js): Maker work and repairs, kept on the character who works on
 * them, with a meter filled from their downtime. Starting one buys the materials; the check comes
 * due halfway; a failure there starts it over (materials fine); a pass lets the rest of the time in;
 * a full meter finishes it.
 */
export const ProjectOps = {
  list(actor) {
    const raw = actor?.getFlag?.(MODULE_ID, PROJECTS_FLAG);
    return (Array.isArray(raw) ? raw : []).map(normalizeProject).filter((p) => p.id);
  },

  get(actor, id) {
    return this.list(actor).find((p) => p.id === id) ?? null;
  },

  async _save(actor, list) {
    await actor.setFlag(MODULE_ID, PROJECTS_FLAG, list.map(normalizeProject));
  },

  async _put(actor, project) {
    const list = this.list(actor).filter((p) => p.id !== project.id);
    await this._save(actor, [...list, project]);
  },

  async _drop(actor, id) {
    await this._save(actor, this.list(actor).filter((p) => p.id !== id));
  },

  /** A repair under way on an item (by whoever's doing it): a Destroyed item, or armor's SP. */
  repairOf(worker, owner, itemId, { armor = false } = {}) {
    return this.list(worker).find((p) => p.kind === "repair" && p.data.owner === owner.uuid && p.data.item === itemId && !!p.data.armor === armor) ?? null;
  },

  /** A vehicle's SDP repair under way. */
  vehicleRepairOf(worker, vehicle) {
    return this.list(worker).find((p) => p.kind === "repair" && p.data.vehicle === vehicle.uuid) ?? null;
  },

  /**
   * Repair armor's lost SP (or a shield's HP) back to full (2070, Chapter 12): the Item Repair
   * table at its price, Basic Tech, no materials.
   */
  async repairArmor(worker, owner, itemId, { minutes = "all", event = null } = {}) {
    Downtime.check(worker, "maintenance");
    const existing = this.repairOf(worker, owner, itemId, { armor: true });
    if (existing) return this.work(worker, existing.id, minutes, { event });
    const item = owner.items.get(itemId);
    const job = armorRepair(item);
    if (!job) return null;
    await PatientOps.agree(worker, owner, "repairArmor", itemId);
    const project = normalizeProject({
      id: foundry.utils.randomID(), kind: "repair", label: L("NEONHOME.Project.ArmorLabel", { item: item.name }), img: item.img,
      skill: "Basic Tech", dv: job.dv, minutes: job.minutes, materials: 0, data: { owner: owner.uuid, item: itemId, armor: true }
    });
    await this._put(worker, project);
    return this.work(worker, project.id, minutes, { event });
  },

  /** Repair a vehicle's lost SDP (Chapter 11): by how bad it is, with the Vehicle Tech Skill for the ride. */
  async repairVehicle(worker, vehicle, { minutes = "all", event = null } = {}) {
    Downtime.check(worker, "maintenance");
    const existing = this.vehicleRepairOf(worker, vehicle);
    if (existing) return this.work(worker, existing.id, minutes, { event });
    const hp = vehicle.system?.derivedStats?.hp ?? {};
    const job = vehicleRepair(hp.value, hp.max);
    if (!job) return null;
    await PatientOps.agree(worker, vehicle, "repairVehicle");
    const project = normalizeProject({
      id: foundry.utils.randomID(), kind: "repair", label: L("NEONHOME.Project.VehicleLabel", { item: vehicle.name }), img: vehicle.img,
      skill: KINDS[kindOf({ type: "vehicle", name: vehicle.name, flags: {}, system: {} }, MODULE_ID)]?.skill ?? "Land Vehicle Tech",
      dv: job.dv, minutes: job.minutes, materials: 0, data: { vehicle: vehicle.uuid }
    });
    await this._put(worker, project);
    return this.work(worker, project.id, minutes, { event });
  },

  /**
   * Take it to a shop (2070 shop labor): pay, and it comes back fixed. what: "item" (Destroyed),
   * "armor" (lost SP) or "vehicle" (lost SDP).
   */
  async shop(worker, { owner, item: itemId, vehicle = null, what = "item" } = {}) {
    Downtime.check(worker, "maintenance");
    let labor = 0;
    let target = null;
    let change = null;
    if (what === "vehicle") {
      target = vehicle;
      const hp = vehicle?.system?.derivedStats?.hp ?? {};
      labor = vehicleRepair(hp.value, hp.max)?.labor ?? 0;
      change = ["repairVehicle", ""];
    } else {
      const item = owner?.items?.get(itemId);
      if (!item) throw new RuleBlock(L("NEONHOME.Error.NotFound"));
      target = owner;
      labor = what === "armor" ? armorRepair(item)?.labor ?? 0 : shopLabor(Number(item.system?.price?.market) || 0);
      change = [what === "armor" ? "repairArmor" : "repair", itemId];
    }
    if (!labor || !target) return null;
    const name = what === "vehicle" ? vehicle.name : owner.items.get(itemId).name;
    DowntimeOps._canAfford(worker, labor);
    await PatientOps.agree(worker, target, ...change);
    // fixed first, paid for once it is
    await PatientOps.apply(worker, target, ...change);
    await DowntimeOps._pay(worker, labor, L("NEONHOME.Project.ShopLabel", { item: name }));
    await ChatMessage.create({ content: HomeOps._card("fa-solid fa-shop", L("NEONHOME.Project.Shopped", { name: esc(worker.name), item: esc(name), eb: `${labor.toLocaleString()}eb` })), speaker: ChatMessage.getSpeaker({ actor: worker }) });
    return { labor };
  },

  /* ---------------------------------------- */
  /*  Starting                                */
  /* ---------------------------------------- */

  /**
   * Which Maker a character works as for a kind of work: a Tech, a Medtech's Specialty at 4+
   * (ripperdoc: cyberware; cryo: cryo gear), a Medtech cooking (chem: drugs, poisons and
   * pharmaceuticals) or a Netrunner building (net: decks, Hardware and Programs). Throws when they
   * can't.
   * @returns {string} tech, ripperdoc, cryo, chem or net
   */
  domain(actor, kind, wanted = null) {
    const list = makerDomains(actor, kind);
    if (!list.length) {
      const roles = CPR.roles(actor);
      if (roles.medtech !== undefined) {
        // Cryosystem invents and fabricates cryo gear, but doesn't upgrade it (the Medtech Maker table)
        const cryo = MEDTECH_MAKER.cryo;
        if (kind && !cryo.kinds.includes(kind) && CPR.abilityRank(actor, cryo.ability) >= MEDTECH_MAKER_POINTS) throw new RuleBlock(L("NEONHOME.Medtech.CryoNoUpgrade", { name: actor.name }));
        throw new RuleBlock(L("NEONHOME.Medtech.NeedPoints", { name: actor.name }));
      }
      if (roles.netrunner !== undefined) throw new RuleBlock(L("NEONHOME.Maker.NeedInterface", { name: actor.name }));
      DowntimeOps._requireRole(actor, "tech");
    }
    return list.includes(wanted) ? wanted : list[0];
  },

  /** The skill, its STAT and the Specialty a Maker's check uses, by who's making it. */
  _makerSkill(domain, kind, fallback, stat = "tech") {
    // a Medtech cooking, a Netrunner building: their own skill, and no Expertise (a Headquarters' room adds one at the roll)
    if (RANK_MAKER[domain]) return { skill: RANK_MAKER[domain].skill, stat: RANK_MAKER[domain].stat, ability: "" };
    if (domain === "tech" || !MEDTECH_MAKER[domain]) return { skill: fallback, stat, ability: KIND[kind].ability };
    // a Medtech's Specialty: its skill and nothing else (a Ripperdoc's is TECH + Cybertech + 1d10)
    return { skill: MEDTECH_MAKER[domain].skill, ability: "" };
  },

  /**
   * Start a Maker project and put time in right away.
   * @param {string} kind - fabricate, upgrade or invent
   * @param {object} p - fabricate { item: uuid }, upgrade { item: id, upgrade }, invent { text, category, skill }; any: { domain }
   *   (a Medtech's Specialty, chem or net)
   * @param {object} [opts] - { minutes: time to put in now ("check", "all" or minutes), event }
   */
  async start(actor, kind, p = {}, { minutes = "all", event = null } = {}) {
    DowntimeOps._ready(actor);
    if (!KIND[kind] || kind === "repair") throw new Error(`Not a Maker project: ${kind}`);
    const domain = this.domain(actor, kind, p.domain);
    let project;
    switch (kind) {
      case "fabricate": {
        // a shard program (Chapter 10, Part 3): a Netrunner's building, priced by its kind
        if (p.program) {
          if (domain !== "net") throw new RuleBlock(L("NEONHOME.Maker.NeedInterface", { name: actor.name }));
          project = ProgramOps.project(actor, p);
          break;
        }
        const source = p.item ? await fromUuid(p.item) : null;
        if (!source || source.documentName !== "Item") throw new RuleBlock(L("NEONHOME.Downtime.DropItem"));
        const made = fabricationOf(source.toObject());
        // an Iconic is built only from its Iconic Blueprint
        if (!made.blueprint && source.getFlag?.(MODULE_ID, "iconic")) throw new RuleBlock(L("NEONHOME.Iconic.NeedBlueprint", { item: source.name }));
        // building from a blueprint takes having it
        if (made.blueprint && source.parent !== actor) throw new RuleBlock(L("NEONHOME.Blueprint.NotHeld", { name: actor.name, blueprint: source.name }));
        // a Ripperdoc builds implantable cyberware, from a blueprint of a real piece; Cryosystem, cryo gear
        if (domain === "ripperdoc") {
          if (made.data.type !== "cyberware") throw new RuleBlock(L("NEONHOME.Medtech.OnlyCyberware"));
          if (!made.blueprint) throw new RuleBlock(L("NEONHOME.Medtech.NeedBlueprint"));
        }
        if (domain === "cryo" && !isCryoGear(made.data)) throw new RuleBlock(L("NEONHOME.Medtech.OnlyCryo"));
        // a Medtech cooks doses; a Netrunner builds decks, Hardware and Programs (or their own designs of them)
        if (domain === "chem" && !made.dose) throw new RuleBlock(L("NEONHOME.Maker.OnlyDoses"));
        if (domain === "net" && !isNetGear(made.data) && !(made.blueprint && made.skill === RANK_MAKER.net.skill)) throw new RuleBlock(L("NEONHOME.Maker.OnlyNet"));
        const job = makerJob(made.price);
        const sk = this._makerSkill(domain, kind, made.skill, made.stat);
        project = {
          kind, label: L("NEONHOME.Downtime.FabricateLabel", { item: made.data.name }), img: made.data.img, skill: sk.skill, stat: sk.stat, ability: sk.ability, dv: job.dv, minutes: job.minutes,
          data: { item: made.data, need: fabricationNeeds(made.price), blueprint: made.blueprint, domain }
        };
        break;
      }
      case "upgrade": {
        const item = actor.items.get(p.item);
        if (!item) throw new RuleBlock(L("NEONHOME.Downtime.PickItem"));
        if (!UPGRADES[p.upgrade]) throw new RuleBlock(L("NEONHOME.Downtime.PickUpgrade"));
        if (item.getFlag(MODULE_ID, "makerUpgrade") || this.list(actor).some((x) => x.kind === "upgrade" && x.data.item === item.id)) {
          throw new RuleBlock(L("NEONHOME.Downtime.AlreadyUpgraded", { item: item.name }));
        }
        if (domain === "ripperdoc" && item.type !== "cyberware") throw new RuleBlock(L("NEONHOME.Medtech.OnlyCyberware"));
        if (domain === "cryo" && !isCryoGear(item)) throw new RuleBlock(L("NEONHOME.Medtech.OnlyCryo"));
        if (domain === "chem" && !isDose(item)) throw new RuleBlock(L("NEONHOME.Maker.OnlyDoses"));
        if (domain === "net" && !isNetGear(item)) throw new RuleBlock(L("NEONHOME.Maker.OnlyNet"));
        const vehicle = item.type === "vehicle";
        const price = Number(item.system?.price?.market) || 0;
        const job = makerJob(price, { vehicle });
        const dose = isDose(item);
        const sk = this._makerSkill(domain, kind, dose ? DOSE_SKILL : workSkill(item.toObject()), dose ? DOSE_STAT : "tech");
        // an invented upgrade (a TUp): the heat's DV, and its kit (Cost #2) on top of the materials
        const heat = p.upgrade === "invented" ? (HEAT[p.heat] ? p.heat : "mild") : null;
        project = {
          kind, label: L("NEONHOME.Downtime.UpgradeLabel", { item: item.name, upgrade: L(`NEONHOME.Downtime.Upgrade.${p.upgrade}`) }), img: item.img,
          skill: sk.skill, stat: sk.stat, ability: sk.ability, dv: heat ? HEAT[heat].dv : job.dv, minutes: job.minutes, data: { item: item.id, upgrade: p.upgrade, need: upgradeNeeds(price, { vehicle }), domain, heat, kit: p.kit === true || p.kit === "1" }
        };
        break;
      }
      case "invent": {
        const text = String(p.text ?? "").trim();
        if (!text) throw new RuleBlock(L("NEONHOME.Downtime.DescribeIt"));
        // the GM's planned value sets the category; Super Luxury takes a month per 10,000eb (p.149)
        const price = inventPrice(p.category, p.value);
        if (!price.ok) throw new RuleBlock(L("NEONHOME.Downtime.InventTooCheap"));
        const cat = price.category;
        const job = makerJob(price.value);
        const name = String(p.name ?? "").trim().slice(0, 100);
        // a Tech inventing a drug or poison works it out with Science (Chemistry) too
        const chem = p.skill === DOSE_SKILL;
        const sk = this._makerSkill(domain, kind, p.skill || "Basic Tech", chem ? DOSE_STAT : "tech");
        project = {
          kind, label: name ? L("NEONHOME.Downtime.InventNamed", { name }) : L("NEONHOME.Downtime.InventLabel"), img: "", skill: sk.skill, stat: sk.stat, ability: sk.ability,
          dv: job.dv, minutes: job.minutes, data: { text, category: cat, value: price.value, name, domain }
        };
        break;
      }
      default:
        throw new Error(`Not a Maker project: ${kind}`);
    }
    // Hurrying or Rushing: less time, a penalty on the halfway check
    const pace = PACE[p.pace] ? p.pace : "normal";
    if (pace !== "normal") project = { ...project, minutes: pacedMinutes(project.minutes, pace), data: { ...project.data, pace } };
    // a TUp's kit (Cost #2), unless the Tech already has it
    const kitEb = project.data.heat && !project.data.kit ? HEAT[project.data.heat].eb : 0;
    if (kitEb) DowntimeOps._canAfford(actor, kitEb);
    // the time asked for has to be there before the materials go in
    if (minutes !== 0) Downtime.require(actor, typeof minutes === "number" ? Math.min(Math.floor(minutes), project.minutes) : 0);
    const need = project.data.need ?? null;
    project = normalizeProject({ ...project, id: foundry.utils.randomID(), ability: project.ability ?? KIND[kind].ability, materials: need ? tierEb(need.tier) * need.count : 0 });
    // the Tech's Tech Materials go in up front (a failure leaves them unharmed for the next try)
    const sources = await SalvageOps.useMaterials(actor, need);
    project.data.sources = sources;
    if (kitEb) await DowntimeOps._pay(actor, kitEb, L("NEONHOME.Maker.KitLedger", { heat: L(`NEONHOME.Maker.Heat.${project.data.heat}`) }));
    await this._put(actor, project);
    const materials = need ? needsLabel(need) : L("NEONHOME.Project.NoMaterials");
    const from = sources.length ? `<br><small>${L("NEONHOME.Materials.From", { from: esc(sources.join("; ")) })}</small>` : "";
    await ChatMessage.create({
      content: HomeOps._card(KIND[kind].icon, L("NEONHOME.Project.Started", { name: esc(actor.name), label: esc(project.label), time: formatMinutes(project.minutes), dv: project.dv, materials: esc(materials) }) + from),
      speaker: ChatMessage.getSpeaker({ actor })
    });
    await this.work(actor, project.id, minutes, { event });
    return this.get(actor, project.id) ?? project;
  },

  /**
   * Start (or carry on) repairing a Destroyed item: the corebook's DV and time for its price
   * (p.140), worked by `worker` (the owner, or anyone with the skill).
   */
  async repair(worker, owner, itemId, { minutes = "all", event = null } = {}) {
    Downtime.check(worker, "maintenance");
    if (MaintOps.isStash(owner)) Downtime.check(worker, "stash");
    const existing = this.repairOf(worker, owner, itemId);
    if (existing) return this.work(worker, existing.id, minutes, { event });
    const item = owner.items.get(itemId);
    const e = await MaintOps.entry(owner, itemId);
    if (!item || !e) throw new RuleBlock(L("NEONHOME.Error.NotFound"));
    if (e.condition === "dbr") throw new RuleBlock(L("NEONHOME.Maint.BeyondRepair", { item: esc(item.name) }));
    if (e.condition !== "destroyed") return null;
    await PatientOps.agree(worker, owner, "repair", itemId);
    const project = normalizeProject({
      id: foundry.utils.randomID(), kind: "repair", label: L("NEONHOME.Project.RepairLabel", { item: item.name }), img: item.img,
      skill: e.skill, dv: e.repair.dv, minutes: e.repair.minutes, materials: 0, data: { owner: owner.uuid, item: itemId }
    });
    await this._put(worker, project);
    return this.work(worker, project.id, minutes, { event });
  },

  /* ---------------------------------------- */
  /*  Working on it                           */
  /* ---------------------------------------- */

  /** How much time "check", "all" or a number of minutes comes to, within the downtime left. */
  _amount(actor, p, minutes) {
    let m = minutes === "check" ? needed(p) : minutes === "all" ? remaining(p) : Math.floor(Number(minutes) || 0);
    const st = Downtime.state(actor);
    if (st.active && st.source === "hub") m = Math.min(m, st.left);
    return Math.max(0, m);
  },

  /**
   * Put time into a project from the worker's downtime: up to the halfway mark, the check there,
   * and (once it's passed) the rest. A failed check starts it over and takes no more time.
   * @param {"check"|"all"|number} minutes
   */
  async work(actor, id, minutes = "all", { event = null } = {}) {
    DowntimeOps._ready(actor);
    let p = this.get(actor, id);
    if (!p) throw new RuleBlock(L("NEONHOME.Error.NotFound"));
    if (p.kind === "repair") Downtime.check(actor, "maintenance");
    // Maker work is downtime work; a repair is when the GM keeps repairs to downtime
    const strict = p.kind !== "repair" || Downtime.gated("maintenance");
    const st = stage(p);
    if (strict && (st === "build" || st === "finish") && minutes !== 0) {
      // an amount the player picked can't be more than their downtime left ("all" and "check" take
      // what there is); and there has to be some
      const asked = typeof minutes === "number" ? Math.min(Math.floor(minutes), remaining(p)) : 0;
      Downtime.require(actor, asked);
      if (this._amount(actor, p, minutes) <= 0) throw new RuleBlock(L("NEONHOME.Project.NoTime"));
    }
    const amount = this._amount(actor, p, minutes);
    const { before, after } = plan(p, amount);
    if (before) {
      await Downtime.spend(actor, before, { label: p.label, data: { project: p.id, kind: p.kind }, strict });
      p = { ...p, done: p.done + before };
      await this._put(actor, p);
    }
    if (stage(p) === "check") {
      const res = await this.roll(actor, p.id, { event });
      if (!res?.ok) return res;
      p = this.get(actor, p.id);
    }
    if (after && stage(p) === "finish") {
      await Downtime.spend(actor, after, { label: p.label, data: { project: p.id, kind: p.kind }, strict });
      p = { ...p, done: Math.min(p.minutes, p.done + after) };
      await this._put(actor, p);
    }
    if (stage(p) === "done") return this._complete(actor, p);
    return { ok: true, project: p };
  },

  /**
   * The halfway check. Pass: the rest of the time can go in. Fail: the worker realizes they have to
   * start over; the meter empties, the materials are fine. A cancelled roll leaves it due.
   */
  async roll(actor, id, { event = null, complementary = false } = {}) {
    DowntimeOps._ready(actor);
    const p = this.get(actor, id);
    if (!p || stage(p) !== "check") return null;
    const mods = [];
    // Taking Less Time, and a crewmate's Complementary Check (+1, doesn't stack)
    if (PACE[p.data.pace]?.penalty) mods.push({ value: PACE[p.data.pace].penalty, source: L(`NEONHOME.Maker.Pace.${p.data.pace}`) });
    if (complementary || p.data.help) mods.push({ value: 1, source: L("NEONHOME.Maker.Complementary") });
    // a Headquarters' upgraded Medbay or Server Room: the Role's own Expertise for work done there
    const room = roomExpertise(actor, p.data.domain);
    // a Medtech's Specialty adds no points of its own (a project begun before that ruling still names them)
    const rank = p.ability && !MEDTECH_MAKER[p.data.domain] ? CPR.abilityRank(actor, p.ability) : 0;
    if (rank) mods.push({ value: rank, source: p.ability });
    // a repair isn't Maker work: a Tech adds Field Expertise (p.147)
    if (p.kind === "repair") {
      const fe = fieldExpertise(actor.items.map((i) => i.toObject()));
      if (fe) mods.push({ value: fe, source: L("NEONHOME.Maint.FieldExpertise") });
    }
    if (room) mods.push({ value: room.value, source: room.source });
    // a Medtech's Medical Tech is a role ability (TECH + its rank), not a skill
    const res = p.skill === "Medical Tech"
      ? await CPR.skillCheck(actor, "__Medical Tech Skill", { event, stat: "tech", mods: [{ value: CPR.abilityRank(actor, "Medical Tech Skill"), source: L("NEONHOME.Downtime.MedicalTech") }, ...mods] })
      : await CPR.skillCheck(actor, p.skill, { event, stat: p.stat, mods });
    if (!res) return null;
    const ok = res.total >= p.dv;
    // a shard program keeps the roll: it's the DV the program carries
    if (ok) await this._put(actor, { ...p, check: "passed", data: p.data?.program ? { ...p.data, total: res.total } : p.data });
    else await this._put(actor, { ...p, done: 0, check: null, restarts: p.restarts + 1 });
    await DowntimeOps._post(actor, res.html, {
      icon: KIND[p.kind].icon,
      title: p.label,
      dv: p.dv,
      total: res.total,
      ok,
      verdict: L(`NEONHOME.Project.Check.${ok ? "ok" : "fail"}`, { name: esc(actor.name), label: esc(p.label), left: formatMinutes(p.minutes - halfway(p)), lost: formatMinutes(p.done) })
    });
    return { ok, total: res.total };
  },

  /** The meter's full: make the item, apply the upgrade, write up the invention, or fix the item. */
  async _complete(actor, p) {
    // a repair to someone else's gear goes through them (or the GM) first: until it does, it stays to be finished
    if (p.kind !== "repair") await this._drop(actor, p.id);
    let verdict = "";
    switch (p.kind) {
      case "fabricate": {
        if (p.data.program) {
          const shard = await ProgramOps.makeShard(actor, p.data.program, p.data.total ?? null);
          verdict = L("NEONHOME.ShardProgram.Done", { name: esc(actor.name), program: esc(p.data.program.name), item: esc(shard?.name ?? ""), n: p.data.total ?? "?" });
          break;
        }
        const data = emptyInstalled(foundry.utils.deepClone(p.data.item ?? {}));
        if (data.system?.equipped) data.system.equipped = "owned";
        await CPR.give(actor, data, { [MODULE_ID]: { checked: true } });
        verdict = L("NEONHOME.Project.Done.fabricate", { name: esc(actor.name), item: esc(data.name) });
        if (p.data.blueprint) verdict += ` <small>${L("NEONHOME.Blueprint.From", { blueprint: esc(p.data.blueprint) })}</small>`;
        break;
      }
      case "upgrade": {
        const item = actor.items.get(p.data.item);
        if (item) await item.update({ ...DowntimeOps._upgradeChanges(item, UPGRADES[p.data.upgrade]?.apply), [`flags.${MODULE_ID}.makerUpgrade`]: p.data.upgrade });
        verdict = L(`NEONHOME.Project.Done.${UPGRADES[p.data.upgrade]?.apply ? "upgrade" : "upgradeNoted"}`, { name: esc(actor.name), item: esc(item?.name ?? "") });
        break;
      }
      case "invent": {
        // the design, as a blueprint the character keeps (and can sell or hand over); a drug invention
        // begun under the old recipe rules ends as one too
        const data = blueprintData(p, actor);
        await CPR.give(actor, data, { [MODULE_ID]: { checked: true } });
        verdict = `${L("NEONHOME.Project.Done.invent", { name: esc(actor.name), category: L(`NEONHOME.Maint.Price.${p.data.category}`), blueprint: esc(data.name) })}<br><em>${esc(p.data.text)}</em>`;
        break;
      }
      case "repair": {
        if (p.data.vehicle) {
          const vehicle = await fromUuid(p.data.vehicle);
          if (vehicle) await PatientOps.apply(actor, vehicle, "repairVehicle");
          await this._drop(actor, p.id);
          verdict = L("NEONHOME.Project.Done.repair", { name: esc(actor.name), item: esc(vehicle?.name ?? "") });
          break;
        }
        const owner = await fromUuid(p.data.owner);
        const item = owner?.items?.get(p.data.item);
        if (owner && item) await PatientOps.apply(actor, owner, p.data.armor ? "repairArmor" : "repair", item.id);
        await this._drop(actor, p.id);
        verdict = L(p.data.armor ? "NEONHOME.Project.Done.armor" : "NEONHOME.Project.Done.repair", { name: esc(actor.name), item: esc(item?.name ?? "") });
        break;
      }
    }
    await ChatMessage.create({ content: HomeOps._card(KIND[p.kind].icon, verdict), speaker: ChatMessage.getSpeaker({ actor }) });
    return { ok: true, done: true, project: { ...p, done: p.minutes } };
  },

  /** A crewmate's Complementary Check for the halfway roll: +1 on it (or take it back). */
  async setHelp(actor, id, on = true) {
    const p = this.get(actor, id);
    if (!p) return;
    await this._put(actor, { ...p, data: { ...p.data, help: !!on } });
  },

  /** Give up on a project (the time and materials already spent stay spent). */
  async abandon(actor, id) {
    const p = this.get(actor, id);
    if (!p) return;
    await this._drop(actor, id);
    await ChatMessage.create({
      content: HomeOps._card(KIND[p.kind].icon, L("NEONHOME.Project.Abandoned", { name: esc(actor.name), label: esc(p.label) })),
      speaker: ChatMessage.getSpeaker({ actor })
    });
  },

  /** For display: each kind's icon. */
  icon(kind) {
    return KIND[kind]?.icon ?? "fa-solid fa-hammer";
  }
};
