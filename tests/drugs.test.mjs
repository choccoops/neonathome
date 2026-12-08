/** Cooking Your Own, the Medtech as Maker and the Netrunner's building (Core Rules, Chapters 04 and 08): the rules as data, and doing them against mock documents. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeActor, chat, loadTemplates, render, missingKeys } from "./helpers/foundry.mjs";

const M = "cpr-neon-at-home";
const { Settings } = await import("../scripts/settings.js");
const { RulesConfig } = await import("../scripts/apps/rules-config.js");
Settings.register(RulesConfig);
await import("../scripts/main.js");
const { CPR } = await import("../scripts/cpr.js");
const { ProjectOps } = await import("../scripts/home/project-ops.js");
const { MakerOps, makerDomains } = await import("../scripts/home/maker-ops.js");
const { DowntimeTab } = await import("../scripts/apps/downtime.js");
const drugs = await import("../scripts/data/drugs.js");
const { materialsItemData } = await import("../scripts/data/materials.js");
loadTemplates();
await game.settings.set(M, "downtimeOn", true);

/** CPR's skill roll comes out at `total`; records what was rolled. */
const rolled = [];
function rolls(total) {
  CPR.skillCheck = async (actor, skill, opts = {}) => {
    rolled.push({ actor: actor.name, skill, mods: (opts.mods ?? []).map((m) => m.value), stat: opts.stat });
    return total === null ? null : { total, html: "<roll>", critFail: false, critSuccess: false };
  };
}

const medtech = (abilities) => ["Medtech", 4, Object.entries(abilities).map(([name, rank]) => ({ name, rank }))];
function character(name, roles = [], extra = []) {
  return makeActor({
    name, type: "character",
    system: { stats: { body: { value: 6 } }, derivedStats: { hp: { value: 40, max: 40 } }, wealth: { value: 1000, transactions: [] }, installedItems: { list: [] } }
  }, [...roles.map(([role, rank, abilities = []], i) => ({ _id: `role${i}`, name: role, type: "role", system: { rank, abilities } })), ...extra]);
}
const mats = (tier, amount, id = `mat${tier}`) => {
  const m = materialsItemData(tier, M);
  return { ...m, _id: id, system: { ...m.system, amount } };
};
const drugItem = (name, eb, id) => ({ _id: id, name, type: "drug", system: { price: { market: eb }, amount: 1 } });
/** Neon Hub's Headquarters, as its API lists them. */
function withHQ(hq, fn) {
  game.modules.set("cpr-neon-hub", { active: true, api: { listHQs: () => [hq] } });
  return Promise.resolve().then(fn).finally(() => game.modules.delete("cpr-neon-hub"));
}
const room = (owned, upgrades = 0, extra = {}) => ({ owned, upgrades, ...extra });

/* ------------------------------------------ */
/*  Rules                                     */
/* ------------------------------------------ */

test("the Mixed Drugs: a price each, no tiers or recipes; what counts as a dose", () => {
  assert.equal(drugs.MIXED_DRUGS.length, 14);
  for (const row of drugs.MIXED_DRUGS) assert.ok(typeof row[1] === "number" && row[1] > 0, row[0]);
  const item = drugs.mixedDrugItem(drugs.MIXED_DRUGS.find((r) => r[0] === "Jitterbug"), M);
  assert.equal(item.system.price.market, 1000);
  assert.ok(!/recipe/i.test(item.system.description.value));
  assert.ok(drugs.isDose({ type: "drug", name: "Smash" }) && drugs.isDose({ type: "gear", name: "Vial of Biotoxin" }) && !drugs.isDose({ type: "gear", name: "Agent" }));
  assert.ok(drugs.isNetGear({ type: "program" }) && drugs.isNetGear({ type: "itemUpgrade", system: { type: "cyberdeck" } }) && !drugs.isNetGear({ type: "itemUpgrade", system: { type: "weapon" } }));
  for (const gone of ["SYNTH", "synthTools", "DRUG_LAB", "recipeItem", "BOOK_DRUGS"]) assert.equal(drugs[gone], undefined, `${gone} went with Street Drug Synthesis`);
});

test("who makes what: Specialties at 4 points; cooking at 4 points in Pharmaceuticals; building at Interface 5; an upgraded room at any Rank", async () => {
  assert.deepEqual(makerDomains(character("Doc", [medtech({ Surgery: 3, "Medical Tech (Pharmaceuticals)": 4 })])), ["chem"], "4 points in Pharmaceuticals: cooking");
  assert.deepEqual(makerDomains(character("Doc", [medtech({ Surgery: 3, "Medical Tech (Pharmaceuticals)": 3 })])), [], "3 isn't enough");
  assert.deepEqual(makerDomains(character("Doc", [medtech({ Surgery: 4, "Medical Tech (Cryosystem Operation)": 4 })])), ["ripperdoc", "cryo"]);
  assert.deepEqual(makerDomains(character("Doc", [["Medtech", 9, []]])), [], "the Medicine Rank alone opens nothing");
  assert.deepEqual(makerDomains(character("Run", [["Netrunner", 4, []]])), []);
  assert.deepEqual(makerDomains(character("Run", [["Netrunner", 5, []]])), ["net"]);
  assert.deepEqual(makerDomains(character("Fixit", [["Tech", 4, []]])), ["tech"]);
  const low = character("Intern", [["Medtech", 2, []], ["Netrunner", 1, []]]);
  await withHQ({ status: "active", crew: [low.uuid], improvements: { medbay: room(true, 1), serverRoom: room(true, 0) } }, () => {
    assert.deepEqual(makerDomains(low), ["chem"], "the upgraded Medbay; the Server Room isn't upgraded");
  });
  await withHQ({ status: "lost", crew: [low.uuid], improvements: { medbay: room(true, 1), serverRoom: room(true, 1) } }, () => {
    assert.deepEqual(makerDomains(low), [], "a Headquarters they've lost gives nothing");
  });
});

/* ------------------------------------------ */
/*  Cooking                                   */
/* ------------------------------------------ */

test("cooking a dose: a Fabrication project, INT + Science (Chemistry), no Expertise, materials a category lower, a failure caught halfway", async () => {
  // Stardust is 500eb (Expensive): DV21, a week, Premium materials
  const doc = character("Mags", [["Medtech", 5, [{ name: "Medical Tech Skill", rank: 4 }, { name: "Medical Tech (Pharmaceuticals)", rank: 4 }]]], [drugItem("Stardust", 500, "dust"), mats("premium", 1), { _id: "gun", name: "Pistol", type: "weapon", system: { price: { market: 100 } } }]);
  rolled.length = 0;
  rolls(12);
  let res = await ProjectOps.start(doc, "fabricate", { item: doc.items.get("dust").uuid }, { minutes: "all" });
  let p = ProjectOps.get(doc, res.id);
  assert.deepEqual([p.dv, p.minutes, p.skill, p.stat, p.ability, p.data.domain], [21, 10080, "Science (Chemistry)", "int", "", "chem"]);
  assert.deepEqual([rolled[0].skill, rolled[0].stat, rolled[0].mods], ["Science (Chemistry)", "int", []], "nothing added");
  assert.equal(p.done, 0, "caught halfway: it starts over");
  assert.equal(p.restarts, 1);
  assert.equal(doc.items.get("matpremium"), undefined, "the materials went in at the start, and aren't asked for again");
  rolls(25);
  res = await ProjectOps.work(doc, p.id, "all");
  assert.equal(ProjectOps.get(doc, p.id), null, "done");
  assert.equal(doc.items.filter((i) => i.name === "Stardust").length, 2, "one job, one dose");
  // not a weapon; and below 4 points in Pharmaceuticals there's no cooking without the Medbay
  await assert.rejects(ProjectOps.start(doc, "fabricate", { item: doc.items.get("gun").uuid }), /drugs, poisons and pharmaceuticals only/);
  const low = character("Intern", [["Medtech", 3, [{ name: "Medical Tech Skill", rank: 4 }]]], [drugItem("Smash", 10, "smash"), mats("cheap", 1)]);
  await assert.rejects(ProjectOps.start(low, "fabricate", { item: low.items.get("smash").uuid }), /4 points in a Specialty/);
  // in a Headquarters with an upgraded Medbay: any Rank, and Medical Tech as Expertise
  await withHQ({ status: "active", crew: [low.uuid], improvements: { medbay: room(true, 1), serverRoom: room(false) } }, async () => {
    rolled.length = 0;
    rolls(9);
    const r = await ProjectOps.start(low, "fabricate", { item: low.items.get("smash").uuid }, { minutes: "all" });
    assert.equal(ProjectOps.get(low, r.id), null, "DV9, an hour");
    assert.deepEqual(rolled[0].mods, [4], "the Medical Tech Skill");
    assert.equal(low.items.find((i) => i.name === "Smash" && i.id !== "smash")?.type, "drug");
  });
});

test("a Tech fabricates a dose with the same roll, plus Fabrication Expertise; an old recipe item stands for its drug", async () => {
  const lite = drugs.mixedDrugItem(drugs.MIXED_DRUGS[0], M);
  const tech = character("Wrench", [["Tech", 4, [{ name: "Fabrication Expertise", rank: 3 }]]], [
    drugItem("Black Lace", 50, "lace"),
    // as the old Drug Lab pack made them
    { _id: "rec", name: "Recipe: Lite-Smash", type: "gear", system: { price: { market: 50 }, amount: 1 }, flags: { [M]: { recipe: { name: "Lite-Smash", tier: "simple", cost: 20, makes: lite } } } },
    { _id: "pot", name: "Metal Pot", type: "gear", system: { amount: 1 }, flags: { [M]: { drugTool: "simple" } } },
    mats("everyday", 1), mats("cheap", 1)
  ]);
  rolled.length = 0;
  rolls(30);
  let res = await ProjectOps.start(tech, "fabricate", { item: tech.items.get("lace").uuid }, { minutes: "all" });
  assert.equal(ProjectOps.get(tech, res.id), null);
  assert.deepEqual([rolled[0].skill, rolled[0].stat, rolled[0].mods], ["Science (Chemistry)", "int", [3]]);
  res = await ProjectOps.start(tech, "fabricate", { item: tech.items.get("rec").uuid }, { minutes: "all" });
  assert.equal(ProjectOps.get(tech, res.id), null);
  const made = tech.items.find((i) => i.type === "drug" && i.name === "Lite-Smash");
  assert.ok(made && !made.getFlag(M, "recipe"), "the drug, not another recipe");
});

test("a Netrunner builds decks, Hardware and Programs: TECH + Electronics/Security Tech; the Server Room adds Interface", async () => {
  const run = character("Lattice", [["Netrunner", 5, []]], [
    { _id: "prog", name: "Sword", type: "program", system: { price: { market: 100 } } },
    { _id: "gun", name: "Pistol", type: "weapon", system: { price: { market: 100 } } },
    mats("costly", 2)
  ]);
  rolled.length = 0;
  rolls(30);
  const res = await ProjectOps.start(run, "fabricate", { item: run.items.get("prog").uuid }, { minutes: "all" });
  assert.equal(ProjectOps.get(run, res.id), null);
  assert.deepEqual([rolled[0].skill, rolled[0].stat, rolled[0].mods], ["Electronics/Security Tech", "tech", []]);
  assert.equal(run.items.filter((i) => i.name === "Sword").length, 2);
  await assert.rejects(ProjectOps.start(run, "fabricate", { item: run.items.get("gun").uuid }), /cyberdecks, deck Hardware and Programs only/);
  await assert.rejects(ProjectOps.start(character("Kid", [["Netrunner", 3, []]]), "invent", { text: "x" }), /Interface Rank 5/);
  await withHQ({ status: "active", crew: [run.uuid], improvements: { medbay: room(false), serverRoom: room(true, 1) } }, async () => {
    rolled.length = 0;
    await ProjectOps.start(run, "fabricate", { item: run.items.get("prog").uuid }, { minutes: "all" });
    assert.deepEqual(rolled[0].mods, [5], "Interface Rank as Expertise");
  });
});

test("worlds from the old rules: a drug invention under way ends as a blueprint, never a crash", async () => {
  const doc = character("Viktor", [medtech({ "Medical Tech (Pharmaceuticals)": 4, "Medical Tech Skill": 5 })]);
  // a project as Neon At Home 1.14 stored it: domain "pharma", with a recipe tier
  await doc.setFlag(M, "projects", [{ id: "old1", kind: "invent", label: "Inventing Steadyhand", skill: "Medical Tech", ability: "", dv: 21, minutes: 10080, done: 0, check: null, restarts: 0, materials: 0, data: { text: "Calms the shakes", category: "expensive", value: 500, name: "Steadyhand", domain: "pharma", tier: "complex", doseCost: 300, pharma: true } }]);
  rolled.length = 0;
  rolls(30);
  const res = await ProjectOps.work(doc, "old1", "all");
  assert.equal(res.done, true);
  assert.equal(rolled[0].skill, "__Medical Tech Skill");
  const bp = doc.items.find((i) => i.getFlag(M, "blueprint"));
  assert.equal(bp.getFlag(M, "blueprint").name, "Steadyhand");
  assert.equal(doc.items.find((i) => i.getFlag(M, "recipe")), undefined);
});

test("Ripperdoc 4+: cyberware from a blueprint of a real piece, TECH + Cybertech and nothing else", async () => {
  const mats = materialsItemData("premium", M);
  const doc = character("Ripper", [medtech({ Surgery: 4 })], [
    { _id: "eye", name: "Cybereye", type: "cyberware", system: { price: { market: 500 } } },
    { _id: "gun", name: "Pistol", type: "weapon", system: { price: { market: 100 } } },
    { ...mats, _id: "mat", system: { ...mats.system, amount: 2 } }
  ]);
  const eye = doc.items.get("eye");
  await assert.rejects(ProjectOps.start(doc, "fabricate", { item: eye.uuid }), /blueprint/);
  await assert.rejects(ProjectOps.start(doc, "fabricate", { item: doc.items.get("gun").uuid }), /cyberware only/);
  const bp = await MakerOps.blueprintPiece(doc, "eye");
  assert.equal(bp.getFlag(M, "blueprint").makes.name, "Cybereye");
  rolled.length = 0;
  rolls(30);
  const res = await ProjectOps.start(doc, "fabricate", { item: bp.uuid }, { minutes: "all" });
  assert.equal(ProjectOps.get(doc, res.id), null, "finished");
  assert.equal(rolled[0].skill, "Cybertech");
  assert.deepEqual(rolled[0].mods, [], "no Specialty points on the plain roll");
  assert.equal(drugs.MEDTECH_MAKER.ripperdoc.rank, undefined);
  assert.equal(doc.items.filter((i) => i.name === "Cybereye").length, 2, "a second Cybereye");
  // a Tech can't blueprint that way
  await assert.rejects(MakerOps.blueprintPiece(character("Fixit", [["Tech", 4, []]], [{ _id: "eye", name: "Cybereye", type: "cyberware", system: {} }]), "eye"), /Ripperdoc/);
});

/* ------------------------------------------ */
/*  The Downtime tab                          */
/* ------------------------------------------ */

test("the Downtime tab: no cooking panel; a Medtech's and a Netrunner's Maker panels, and what they roll", async () => {
  const doc = character("Panel", [["Medtech", 5, [{ name: "Medical Tech Skill", rank: 4 }, { name: "Surgery", rank: 4 }, { name: "Medical Tech (Pharmaceuticals)", rank: 4 }]]], [drugItem("Stardust", 500, "dust"), mats("premium", 1)]);
  const app = { uiState: { downtime: { action: "synth", params: {} } } };
  let ctx = await DowntimeTab.prepare(app, doc);
  assert.equal(app.uiState.downtime.action, "hustle", "the old cooking panel is gone: back to the first");
  assert.ok(!ctx.dt.groups.some((g) => g.actions.some((a) => a.id === "synth")));
  const med = ctx.dt.groups.find((g) => g.key === "medtech").actions.map((a) => a.id);
  assert.ok(["fabricate", "upgrade", "invent", "dose"].every((k) => med.includes(k)), "Maker panels for the Medtech");
  const dust = doc.items.get("dust");
  app.uiState.downtime = { action: "fabricate", params: { fabricate: { domain: "chem", item: dust.uuid, itemInfo: { name: "Stardust", price: 500, skill: "Science (Chemistry)", stat: "int", dose: true, type: "drug", id: "dust", held: true } } } };
  ctx = await DowntimeTab.prepare(app, doc);
  assert.equal(ctx.dt.selected.blocked, "");
  assert.ok(ctx.dt.selected.fields.some((f) => f.name === "domain"), "Ripperdoc or cooking");
  assert.ok(ctx.dt.selected.facts.some((f) => f.value === "INT + Science (Chemistry) + 1d10"), "nothing added");
  assert.ok(ctx.dt.selected.facts.some((f) => f.value === "DV21"));
  let html = render("downtime.hbs", ctx);
  assert.ok(html.includes("Stardust"));
  // a Netrunner at Interface 5: the Maker panels under their own Role
  const run = character("Lattice", [["Netrunner", 5, []]]);
  ctx = await DowntimeTab.prepare({ uiState: { downtime: { action: "invent", params: {} } } }, run);
  assert.deepEqual(ctx.dt.groups.find((g) => g.key === "netrunner").actions.map((a) => a.id), ["fabricate", "upgrade", "invent", "program"]);
  assert.ok(ctx.dt.selected.facts.some((f) => f.value === "TECH + Electronics/Security Tech + 1d10"));
  render("downtime.hbs", ctx);
  // and one below it has no empty group
  ctx = await DowntimeTab.prepare({ uiState: { downtime: { action: "hustle", params: {} } } }, character("Kid", [["Netrunner", 3, []]]));
  assert.equal(ctx.dt.groups.find((g) => g.key === "netrunner"), undefined);
  assert.deepEqual([...missingKeys].filter((k) => /NEONHOME\.(Drug|Medtech|Maker|Immuno)/.test(k)), []);
});

test("an upgraded Medbay: Surgery Skill for a Ripperdoc's cyberware, Medical Tech for cryo gear", async () => {
  const { roomExpertise } = await import("../scripts/home/maker-ops.js");
  const doc = character("Mags", [["Medtech", 6, [{ name: "Surgery", rank: 4 }, { name: "Surgery Skill", rank: 8 }, { name: "Medical Tech Skill", rank: 3 }]]]);
  assert.equal(roomExpertise(doc, "ripperdoc"), null, "no Headquarters");
  await withHQ({ status: "active", crew: [doc.uuid], improvements: { medbay: room(true, 1), serverRoom: room(false) } }, () => {
    assert.deepEqual(roomExpertise(doc, "ripperdoc"), { value: 8, source: "Surgery Skill (Medbay)" }, "the Surgery Skill, plainly added");
    assert.equal(roomExpertise(doc, "cryo").value, 3);
  });
  await withHQ({ status: "active", crew: [doc.uuid], improvements: { medbay: room(true, 0), serverRoom: room(false) } }, () => {
    assert.equal(roomExpertise(doc, "cryo"), null, "the Medbay isn't upgraded");
  });
});

test("a Ripperdoc's roll: TECH + Cybertech + 1d10; the Surgery Skill only from an upgraded Medbay", async () => {
  const mk = () => character("Stitch", [["Medtech", 6, [{ name: "Surgery", rank: 4 }, { name: "Surgery Skill", rank: 8 }]]], [
    { _id: "eye", name: "Cybereye", type: "cyberware", system: { price: { market: 500 } } },
    mats("premium", 4)
  ]);
  const fact = async (doc) => {
    const app = { uiState: { downtime: { action: "invent", params: { invent: { domain: "ripperdoc" } } } } };
    const ctx = await DowntimeTab.prepare(app, doc);
    render("downtime.hbs", ctx);
    return ctx.dt.selected.facts.map((f) => f.value).find((v) => /Cybertech/.test(String(v)));
  };
  const plain = mk();
  assert.equal(await fact(plain), "TECH + Cybertech + 1d10");
  const bp = await MakerOps.blueprintPiece(plain, "eye");
  rolled.length = 0;
  rolls(30);
  await ProjectOps.start(plain, "fabricate", { item: bp.uuid }, { minutes: "all" });
  assert.deepEqual([rolled[0].skill, rolled[0].mods], ["Cybertech", []]);
  // in a Headquarters with an upgraded Medbay: + the Surgery Skill (4 points: 8)
  const housed = mk();
  await withHQ({ status: "active", crew: [housed.uuid], improvements: { medbay: room(true, 1) } }, async () => {
    assert.equal(await fact(housed), "TECH + Cybertech + Surgery Skill (Medbay) 8 + 1d10");
    const bp2 = await MakerOps.blueprintPiece(housed, "eye");
    rolled.length = 0;
    await ProjectOps.start(housed, "fabricate", { item: bp2.uuid }, { minutes: "all" });
    assert.deepEqual(rolled[0].mods, [8]);
  });
  // a project begun under the old rule (it stored the Specialty as its ability) adds no points either
  const old = mk();
  const bp3 = await MakerOps.blueprintPiece(old, "eye");
  rolls(null);
  const res = await ProjectOps.start(old, "fabricate", { item: bp3.uuid }, { minutes: "check" });
  const p = ProjectOps.get(old, res.id);
  await ProjectOps._put(old, { ...p, ability: "Surgery" });
  rolled.length = 0;
  rolls(30);
  await ProjectOps.roll(old, res.id);
  assert.deepEqual(rolled[0].mods, []);
});

/* ------------------------------------------ */
/*  The 2070 downtime pass                    */
/* ------------------------------------------ */

test("Cryosystem invents and fabricates cryo gear but doesn't upgrade it; a Ripperdoc does all three (the Medtech Maker table)", async () => {
  assert.deepEqual(drugs.MEDTECH_MAKER.cryo.kinds, ["fabricate", "invent"]);
  assert.deepEqual(drugs.MEDTECH_MAKER.ripperdoc.kinds, ["fabricate", "upgrade", "invent"]);
  const frost = character("Frost", [medtech({ "Medical Tech (Cryosystem Operation)": 4, "Medical Tech Skill": 4 })], [{ _id: "pump", name: "Cryopump", type: "gear", system: { price: { market: 500 } } }]);
  assert.deepEqual(makerDomains(frost, "fabricate"), ["cryo"]);
  assert.deepEqual(makerDomains(frost, "upgrade"), []);
  await assert.rejects(ProjectOps.start(frost, "upgrade", { item: "pump", upgrade: "slot" }), /doesn't upgrade it/);
  // the Downtime tab offers Fabricate and Invent, no Upgrade
  const ctx = await DowntimeTab.prepare({ uiState: { downtime: { action: "hustle", params: {} } } }, frost);
  const med = ctx.dt.groups.find((g) => g.key === "medtech").actions.map((a) => a.id);
  assert.ok(med.includes("fabricate") && med.includes("invent") && !med.includes("upgrade"));
  // a Ripperdoc at 4 still upgrades cyberware
  assert.deepEqual(makerDomains(character("Stitch", [medtech({ Surgery: 4 })]), "upgrade"), ["ripperdoc"]);
});

test("Mixing Drugs and Poisoning Minds: 4 points in Pharmaceuticals, not a Medicine Rank; the Medbay's cook at any points, with Medical Tech added", async () => {
  // Medicine 9, but only 3 of it in Pharmaceuticals: no cooking, and no other Specialty at 4 either
  const surgeon = character("Vik", [["Medtech", 9, [{ name: "Surgery", rank: 3 }, { name: "Medical Tech (Cryosystem Operation)", rank: 3 }, { name: "Medical Tech (Pharmaceuticals)", rank: 3 }, { name: "Medical Tech Skill", rank: 6 }]]], [drugItem("Smash", 10, "smash"), mats("cheap", 1)]);
  assert.ok(!makerDomains(surgeon).includes("chem"));
  await assert.rejects(ProjectOps.start(surgeon, "fabricate", { item: surgeon.items.get("smash").uuid }), /4 points/);
  // the same Medtech in a crew's upgraded Medbay: INT + Science (Chemistry) + Medical Tech 4
  await withHQ({ status: "active", crew: [surgeon.uuid], improvements: { medbay: room(true, 1) } }, async () => {
    const ctx = await DowntimeTab.prepare({ uiState: { downtime: { action: "invent", params: { invent: { domain: "chem" } } } } }, surgeon);
    assert.ok(ctx.dt.selected.facts.some((f) => f.value === "INT + Science (Chemistry) + Medical Tech (Medbay) 6 + 1d10"));
    rolled.length = 0;
    rolls(9);
    await ProjectOps.start(surgeon, "fabricate", { item: surgeon.items.get("smash").uuid, domain: "chem" }, { minutes: "all" });
    assert.deepEqual([rolled[0].skill, rolled[0].stat, rolled[0].mods], ["Science (Chemistry)", "int", [6]]);
  });
  // a Medbay that isn't upgraded opens nothing
  await withHQ({ status: "active", crew: [surgeon.uuid], improvements: { medbay: room(true, 0) } }, () => {
    assert.ok(!makerDomains(surgeon).includes("chem"));
  });
  // without Neon Hub at all, the 4 points still open it
  const cook = character("Mags", [medtech({ "Medical Tech (Pharmaceuticals)": 4 })]);
  assert.equal(game.modules.get("cpr-neon-hub"), undefined);
  assert.deepEqual(makerDomains(cook), ["chem"]);
  assert.equal(drugs.RANK_MAKER.chem.ability, drugs.PHARMA_ABILITY);
  // the Fabricate blurb says so, not the old Medicine Rank
  const blurb = game.i18n.localize("NEONHOME.Downtime.Blurb.fabricate");
  assert.ok(!/Medicine 5/.test(blurb) && /4 points in Pharmaceuticals/.test(blurb));
});

test("the pharmaceuticals panel: blocked without a point in Pharmaceuticals, open with one", async () => {
  const frost = character("Frost", [medtech({ "Medical Tech (Cryosystem Operation)": 3, "Medical Tech Skill": 3 })]);
  const app = { uiState: { downtime: { action: "pharma", params: {} } } };
  let ctx = await DowntimeTab.prepare(app, frost);
  assert.match(ctx.dt.selected.blocked, /no points in Medical Tech \(Pharmaceuticals\)/);
  render("downtime.hbs", ctx);
  const nurse = character("Nurse", [medtech({ "Medical Tech (Pharmaceuticals)": 1, "Medical Tech Skill": 1 })]);
  ctx = await DowntimeTab.prepare({ uiState: { downtime: { action: "pharma", params: {} } } }, nurse);
  assert.equal(ctx.dt.selected.blocked, "");
  assert.ok(ctx.dt.selected.facts.some((f) => /Points in Pharmaceuticals: 1/.test(f.value)));
  assert.deepEqual([...missingKeys].filter((k) => /NEONHOME\.(Downtime|Medtech|Source)/.test(k)), []);
});
