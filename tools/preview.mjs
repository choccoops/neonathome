// Render each tab of the home suite (and the config windows) to static HTML with the test
// character, for checking the look in a browser without Foundry: `npm run preview`, then serve
// the repository folder (e.g. `python3 -m http.server`) and open preview/index.html.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { loadTemplates, render } from "../tests/helpers/foundry.mjs";
import { buildFixture } from "../tests/helpers/fixture.mjs";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const out = path.join(root, "preview");
const { Settings } = await import("../scripts/settings.js");
const { RulesConfig } = await import("../scripts/apps/rules-config.js");
Settings.register(RulesConfig);
await import("../scripts/main.js");
const { HomeApp } = await import("../scripts/apps/home-app.js");
const { BiomonitorApp } = await import("../scripts/apps/biomonitor-app.js");
const { ItemConfig } = await import("../scripts/apps/item-config.js");
loadTemplates();
const { actor } = buildFixture();

// Foundry's own icons aren't here: stand-ins so the page isn't full of broken images.
const art = (html) => html
  .replace(/src="icons\/svg\/mystery-man\.svg"/g, 'src="../tools/preview-portrait.svg"')
  .replace(/src="icons\/[^"]*"/g, 'src="../tools/preview-item.svg"');

const page = (title, body, { width = 1220, height = 840, cls = "" } = {}) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.2/css/all.min.css">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Signika:wght@400;600&display=swap">
<link rel="stylesheet" href="../styles/neon-home.css">
<style>
  body { margin: 0; padding: 20px; background: #1b1b22; font-family: Signika, sans-serif; }
  .application { width: ${width}px; height: ${height}px; display: flex; flex-direction: column; }
  .window-header { display: flex; align-items: center; gap: 8px; padding: 6px 10px; font-size: 13px; }
  .window-header h1 { margin: 0; font-size: 13px; font-weight: 400; flex: 1; }
  .window-content { flex: 1; min-height: 0; display: flex; flex-direction: column; }
  .window-content > * { flex: 1; min-height: 0; }
  nav.preview { margin-bottom: 12px; font: 13px Signika, sans-serif; } nav.preview a { color: #05d9e8; margin-right: 12px; }
</style></head><body>
<nav class="preview"><a href="loadout.html">Loadout</a><a href="bay.html">Vehicle Bay</a><a href="biomonitor.html">Biomonitor</a><a href="cyberware.html">Cyberware</a><a href="bench.html">Weaponbench</a><a href="maintenance.html">Maintenance</a><a href="maintenance-rent.html">Maintenance (Rent Day)</a><a href="downtime.html">Downtime</a><a href="downtime-fab.html">Downtime: Fabricate</a><a href="downtime-projects.html">Downtime: Projects</a><a href="downtime-salvage.html">Downtime: Salvage</a><a href="downtime-strip.html">Downtime: Strip</a><a href="downtime-synth.html">Downtime: Cook</a><a href="downtime-drug-invent.html">Downtime: Drug invention</a><a href="item-config.html">Item config</a><a href="blueprint-config.html">Blueprint config</a><a href="deck.html">Cyberdeck</a><a href="perks.html">Perk Tree</a><a href="perks-general.html">Perks: General</a><a href="perks-urge.html">Perks: Dark Urge</a><a href="perks-school.html">Perks: School of One</a><a href="perks-role.html">Perks: Role</a><a href="dive.html">Deep Dive</a><a href="dive-architect.html">Dive: Architect</a><a href="dive-defenders.html">Dive: Watchers (runner)</a><a href="dive-defenders-gm.html">Dive: Watchers (GM)</a><a href="dive-defenders-architect.html">Dive: Watchers (Architect)</a><a href="dive-fortress.html">Dive: Fortress (GM)</a><a href="dive-fortress-run.html">Dive: In a fortress</a><a href="dive-board.html">Dive: Bulletin Board</a><a href="dive-board-architect.html">Dive: Board (GM)</a><a href="spend-ip.html">Spend IP</a><a href="rules.html">Rules</a><a href="patchwork.html">Patchwork</a><a href="patchwork-feeds.html">Patchwork: Screamsheets</a><a href="patchwork-people.html">Patchwork: People</a><a href="patchwork-profile.html">Patchwork: Profile</a><a href="patchwork-desk.html">Patchwork: News Desk</a><a href="patchwork-rules.html">Patchwork: Rules</a><a href="heat.html">Trace &amp; Heat</a><a href="heat-owners.html">Heat: Owners</a><a href="heat-terminals.html">Heat: Terminals</a><a href="downtime-program.html">Downtime: Write a program</a></nav>
<div class="application neon-home ${cls}"><header class="window-header"><i class="window-icon fa-solid fa-house-chimney-window"></i><h1>${title}</h1><i class="fa-solid fa-xmark"></i></header>
<section class="window-content">${art(body)}</section></div>
<script>
  // Fit the window to the browser so the whole thing shows in one screenshot.
  const fit = () => { document.body.style.zoom = Math.min(1, innerWidth / (${width} + 40)); };
  addEventListener("resize", fit); fit();
</script></body></html>`;

await mkdir(out, { recursive: true });
const app = new HomeApp();
app.actorId = actor.id;
app.uiState.maint = { selected: "rifle0000000000a" };
const bio = new BiomonitorApp();
bio.actorId = actor.id;
await writeFile(path.join(out, "biomonitor.html"), page(`Biomonitor: ${actor.name}`, render("shell.hbs", await bio._prepareContext())));
for (const tab of ["loadout", "bay", "bench", "maintenance"]) {
  app.tab = tab;
  await writeFile(path.join(out, `${tab}.html`), page(`Neon At Home: ${actor.name}`, render("shell.hbs", await app._prepareContext())));
}
// Maintenance following a Neon Hub calendar's Rent Day
game.modules.set("cpr-neon-hub", {
  active: true,
  api: {
    lifestyleBill: async () => ({ billing: { mode: "calendar", calendar: { id: "nc", name: "Night City" }, period: 2045 * 12 + 10, label: "November 2045", next: { days: 12, today: false } } })
  }
});
app.tab = "maintenance";
await writeFile(path.join(out, "maintenance-rent.html"), page(`Neon At Home: ${actor.name}`, render("shell.hbs", await app._prepareContext())));
game.modules.delete("cpr-neon-hub");
bio.uiState.bio = { view: "cyber" };
await writeFile(path.join(out, "cyberware.html"), page(`Biomonitor: ${actor.name}`, render("shell.hbs", await bio._prepareContext())));
bio.uiState.bio = { view: "vitals" };

// Downtime: Vex as a Tech and Medtech, in a Neon Hub downtime with 4 days 6 hours left of a week
await actor.createEmbeddedDocuments("Item", [
  { name: "Tech", type: "role", system: { rank: 4, abilities: [{ name: "Field Expertise", rank: 1 }, { name: "Fabrication Expertise", rank: 2 }, { name: "Upgrade Expertise", rank: 1 }] } },
  { name: "Medtech", type: "role", system: { rank: 2, abilities: [{ name: "Medical Tech Skill", rank: 2 }, { name: "Surgery Skill", rank: 2 }] } }
]);
actor.system.wealth = { value: 2400, transactions: [] };
const call = { id: "c", label: "After the Arasaka job", total: 10080, status: "open", participants: [actor.uuid] };
const log = [{ label: "Hustle (Tech)", minutes: 0, source: "x" }, { label: "Maintenance: Tsunami Arms Helix", minutes: 60, source: "cpr-neon-at-home" }, { label: "Rest and recover", minutes: 2820, source: "cpr-neon-at-home" }];
game.modules.set("cpr-neon-hub", { active: true, api: { downtime: {
  current: () => call, balance: () => ({ total: 10080, spent: 3960, left: 6120, taking: true }), log: () => log, spend: async () => null, open: () => null
} } });
app.tab = "downtime";
app.uiState.downtime = { action: "hustle", params: { hustle: { role: "tech" } } };
await writeFile(path.join(out, "downtime.html"), page(`Neon At Home: ${actor.name}`, render("shell.hbs", await app._prepareContext())));
actor.flags["cpr-neon-at-home"].projects = [{ id: "p0", kind: "fabricate", label: "Fabricate Militech Avenger", skill: "Weaponstech", dv: 21, minutes: 10080, done: 5040 }];
app.uiState.downtime = { action: "fabricate", params: { fabricate: { item: "x", itemInfo: { name: "Militech Avenger", img: "../tools/preview-item.svg", price: 500, skill: "Weaponstech", category: "Expensive" } } } };
await writeFile(path.join(out, "downtime-fab.html"), page(`Neon At Home: ${actor.name}`, render("shell.hbs", await app._prepareContext())));
actor.flags["cpr-neon-at-home"].projects = [
  { id: "p1", kind: "fabricate", label: "Fabricate Militech Avenger", img: "../tools/preview-item.svg", skill: "Weaponstech", ability: "Fabrication Expertise", dv: 21, minutes: 10080, done: 5040, check: null, restarts: 1, materials: 100, data: {} },
  { id: "p2", kind: "upgrade", label: "Upgrade Tsunami Arms Helix: One more option/attachment/program slot", img: "../tools/preview-item.svg", skill: "Weaponstech", ability: "Upgrade Expertise", dv: 21, minutes: 10080, done: 7200, check: "passed", restarts: 0, materials: 500, data: {} }
];
app.uiState.downtime = { action: "projects", params: {} };
await writeFile(path.join(out, "downtime-projects.html"), page(`Neon At Home: ${actor.name}`, render("shell.hbs", await app._prepareContext())));
// Salvage in 2070's Badlands, with a haul half picked out
await game.settings.set("cpr-neon-at-home", "salvageEra", "2070");
actor.flags["cpr-neon-at-home"].hauls = [{ id: "h1", era: "2070", location: "badlands", category: "weapons", worth: 500, spent: 100, taken: [{ name: "Heavy Pistol", eb: 100 }] }];
app.uiState.downtime = { action: "salvage", params: { salvage: { location: "badlands" } } };
await writeFile(path.join(out, "downtime-salvage.html"), page(`Neon At Home: ${actor.name}`, render("shell.hbs", await app._prepareContext())));
// Strip for parts: two items picked toward a Premium unit
const picks = Object.fromEntries((await import("../scripts/home/salvage-ops.js")).SalvageOps.strippable(actor).slice(0, 2).map((s) => [s.item.id, 1]));
app.uiState.downtime = { action: "strip", params: { strip: { tier: "premium", picks } } };
await writeFile(path.join(out, "downtime-strip.html"), page(`Neon At Home: ${actor.name}`, render("shell.hbs", await app._prepareContext())));
game.modules.delete("cpr-neon-hub");
// The Cyberdeck: Vex as a Netrunner with a Segotari Hexmage Cybersuite and a Standard deck
{
  const net = await import("../scripts/data/netrun.js");
  const { DeckOps } = await import("../scripts/home/deck-ops.js");
  const M = "cpr-neon-at-home";
  const qh = (n) => net.quickhackItem(net.QUICKHACK_BY_NAME.get(n.toLowerCase()), M);
  const suite = { ...net.cybersuiteItem(net.CYBERSUITES.find((c) => c.name === "Segotari Hexmage"), M) };
  const deck = net.deckItem(net.DECKS.find((d) => d.name === "Cyberdeck (Standard)"), M);
  deck.system.equipped = "equipped";
  const made = await actor.createEmbeddedDocuments("Item", [
    { name: "Netrunner", type: "role", system: { rank: 5, abilities: [] } }, suite, deck,
    net.deckItem(net.DECKS.find((d) => d.name === "Zetatech Parraline 6000"), M), net.deckItem(net.DECKS.find((d) => d.name === "Raven Microcyb Hummingbird"), M),
    qh("System Reset"), qh("Short Circuit"), qh("Overheat"), qh("Ping"), qh("Scannerz"), qh("Synapse Burnout"), qh("Weapon Glitch"), qh("Memory Wipe"),
    net.hardwareItem(net.HARDWARE.find((h) => h.name === "Orbital Air Sigbooster"), M), net.hardwareItem(net.HARDWARE.find((h) => h.name === "Raven Heat Sink"), M), net.hardwareItem(net.HARDWARE.find((h) => h.name === "Zetatech Ghost Protocol"), M),
    { name: "Eraser", type: "program", system: { class: "booster", size: 1, description: { value: "<p>+2 to Cloak while Rezzed.</p>" } } }
  ]);
  const byName = (n) => made.find((i) => i.name === n);
  actor.system.installedItems.list.push(byName("Segotari Hexmage").id);
  for (const n of ["System Reset", "Short Circuit", "Overheat", "Ping", "Orbital Air Sigbooster"]) await DeckOps.slot(actor, byName(n).id);
  app.tab = "deck";
  app.uiState.deck = { tab: "quickhacks", focus: byName("System Reset").id };
  await writeFile(path.join(out, "deck.html"), page(`Neon At Home: ${actor.name}`, render("shell.hbs", await app._prepareContext())));
}
// The Perk Tree: Vex with a few perks, on the Body branch, Good Shape in focus
{
  const { PerksApp } = await import("../scripts/apps/perks-app.js");
  const { PerkOps } = await import("../scripts/home/perk-ops.js");
  actor.system.stats.body = { value: 8, max: 8 };
  await PerkOps.award(actor, 4, "Big moment");
  await PerkOps.award(actor, 4, "Training");
  await PerkOps.buy(actor, "decentShape", { force: true });
  await PerkOps.buy(actor, "darkUrge", { pick: { kind: "habit", habit: "Gambling with rent money", drug: "Boost" } });
  await PerkOps.buy(actor, "schoolOfOne", { force: true, pick: { kind: "form", form: "Gutter Waltz", moves: [{ name: "Curb Step", text: "You moved 4m or more this Turn. DV15: one free Brawling attack." }, { name: "", text: "" }] } });
  await (await import("../scripts/home/urge-ops.js")).UrgeOps.week(actor, { giveIn: true });
  const perks = new PerksApp();
  perks.actorId = actor.id;
  // the window's own script draws the tree's links and plays the unlock; a stand-in for the preview
  const demo = `<script>
    const draw = () => document.querySelectorAll(".nah-perk-group").forEach((g) => {
      const svg = g.querySelector("svg"); const box = g.getBoundingClientRect(); const z = parseFloat(document.body.style.zoom) || 1; let out = "";
      g.querySelectorAll("[data-from]").forEach((c) => c.dataset.from.split(" ").forEach((id) => {
        const p = g.querySelector('[data-perk="' + id + '"]'); if (!p) return;
        const a = p.getBoundingClientRect(), b = c.getBoundingClientRect();
        const x1 = (a.right - box.left) / z, y1 = (a.top + a.height / 2 - box.top) / z, x2 = (b.left - box.left) / z, y2 = (b.top + b.height / 2 - box.top) / z, m = (x1 + x2) / 2;
        out += '<path class="' + (["on","off","dormant"].includes(p.dataset.state) ? "lit" : "") + '" d="M' + x1 + "," + y1 + " C" + m + "," + y1 + " " + m + "," + y2 + " " + x2 + "," + y2 + '"/>';
      }));
      svg.setAttribute("viewBox", "0 0 " + box.width / z + " " + box.height / z); svg.innerHTML = out;
    });
    addEventListener("load", draw);
    document.addEventListener("click", (ev) => { const c = ev.target.closest(".nah-perk-card"); if (!c) return;
      c.classList.remove("is-unlocking"); void c.offsetWidth; c.classList.add("is-unlocking");
      for (let i = 0; i < 12; i++) { const s = document.createElement("span"); s.className = "nah-perk-spark"; s.style.setProperty("--a", i * 30 + "deg"); c.appendChild(s); }
      document.querySelector(".nah-perk-points").classList.remove("is-ticking"); void c.offsetWidth; document.querySelector(".nah-perk-points").classList.add("is-ticking"); });
  </script>`;
  for (const [file, branch, focus] of [["perks.html", "body", "goodShape"], ["perks-role.html", "role", "limitBreaker"], ["perks-general.html", "general", "godComplex"], ["perks-urge.html", "general", "darkUrge"], ["perks-school.html", "dex", "schoolOfOne"]]) {
    perks.uiState.perks = { branch, focus };
    await writeFile(path.join(out, file), page(`Perk Tree: ${actor.name}`, render("shell.hbs", await perks._prepareContext()), { width: 1240, height: 860 }).replace("</body>", `${demo}</body>`));
  }
}
// The Deep Dive: Vex three floors down a Standard architecture, and the GM's Architect over it
{
  const { DiveApp } = await import("../scripts/apps/dive-app.js");
  const { DiveOps } = await import("../scripts/home/dive-ops.js");
  const { dice } = await import("../tests/helpers/foundry.mjs");
  const layout = {
    name: "Biotechnica Sub-net 7", difficulty: "standard", demon: { type: "imp", at: "a5" },
    floors: [
      { key: "a1", branch: "a", depth: 1, from: null, kind: "password", dv: 6, ice: [] },
      { key: "a2", branch: "a", depth: 2, from: "a1", kind: "ice", dv: null, ice: ["wisp"] },
      { key: "a3", branch: "a", depth: 3, from: "a2", kind: "file", dv: 8, ice: [], label: "Payroll" },
      { key: "a4", branch: "a", depth: 4, from: "a3", kind: "ice", dv: null, ice: ["hellhound", "killer"] },
      { key: "a5", branch: "a", depth: 5, from: "a4", kind: "node", dv: 8, ice: [], label: "Lab cameras", note: "The Imp sits here" },
      { key: "a6", branch: "a", depth: 6, from: "a5", kind: "password", dv: 8, ice: [] },
      { key: "a7", branch: "a", depth: 7, from: "a6", kind: "file", dv: 8, ice: [], label: "Project Ambrosia" },
      { key: "b4", branch: "b", depth: 4, from: "a3", kind: "file", dv: 8, ice: [], label: "Shipping manifests" },
      { key: "b5", branch: "b", depth: 5, from: "b4", kind: "node", dv: 8, ice: [], label: "Loading-bay doors" },
      { key: "c4", branch: "c", depth: 4, from: "a3", kind: "cache", dv: null, ice: [], label: "Dead runner's stash" }
    ],
    virus: "a7",
    // Watchers besides the Imp: the sysadmin camps on the bottom floor, a second one off duty
    watchers: [{ id: "rook", name: "Rook", iface: 5, cloak: 1, pathfinder: 2, sysadmin: true }, { id: "gull", name: "Gull", iface: 3, at: "b5", duty: false }]
  };
  game.user = game.users[0];
  const item = await DiveOps.create({}, layout);
  await DiveOps.jackIn(actor, item.uuid, { rig: "chair" });
  await DiveOps.move(actor, "a1");
  dice.next = [7];
  await DiveOps.act(actor, "breach");
  dice.next = [9, 2];
  await DiveOps.move(actor, "a2");
  dice.next = [8, 1, 6];
  await DiveOps.act(actor, "zap", { target: 0 });
  await DiveOps.newTurn(actor);
  dice.next = [9, 3];
  await DiveOps.act(actor, "slide", { dir: "down" });
  dice.next = [8];
  await DiveOps.act(actor, "pathfinder");
  const dive = new DiveApp();
  dive.actorId = actor.id;
  const links = `<script>
    const draw = () => document.querySelectorAll(".nah-dive-map").forEach((g) => {
      const svg = g.querySelector("svg"); const box = g.getBoundingClientRect(); const z = g.offsetWidth ? box.width / g.offsetWidth : 1; let out = "";
      g.querySelectorAll("[data-from]").forEach((c) => c.dataset.from.split(" ").forEach((key) => { const f = g.querySelector('[data-floor="' + key + '"]'); if (!f) return;
        const a = f.getBoundingClientRect(), b = c.getBoundingClientRect();
        const x1 = (a.left + a.width / 2 - box.left) / z, y1 = (a.bottom - box.top) / z, x2 = (b.left + b.width / 2 - box.left) / z, y2 = (b.top - box.top) / z, m = (y1 + y2) / 2;
        out += '<path class="' + (f.classList.contains("is-done") || f.classList.contains("is-here") ? "lit" : "") + '" d="M' + x1 + "," + y1 + " C" + x1 + "," + m + " " + x2 + "," + m + " " + x2 + "," + y2 + '"/>'; }));
      svg.setAttribute("viewBox", "0 0 " + g.offsetWidth + " " + g.offsetHeight); svg.innerHTML = out; });
    addEventListener("load", draw);
  </script>`;
  // the runner's own view (a player: only what they've found)
  game.user = game.users[1];
  dive.uiState.dive = { mode: "run" };
  await writeFile(path.join(out, "dive.html"), page(`Deep Dive: ${actor.name}`, render("shell.hbs", await dive._prepareContext()), { width: 1280, height: 880 }).replace("</body>", `${links}</body>`));
  game.user = game.users[0];
  // the GM's portals on it: one of theirs a runner may close behind them, one only the GM closes
  const { PortalOps } = await import("../scripts/home/portal-ops.js");
  await PortalOps.cut(item.uuid, { floor: "a7", label: "Ambrosia back door", close: true });
  await PortalOps.cut(item.uuid, { floor: "b5", passkey: "DOCK05", label: "Loading bay" });
  dive.uiState.dive = { mode: "architect", arch: item.uuid };
  await writeFile(path.join(out, "dive-architect.html"), page(`Deep Dive: ${actor.name}`, render("shell.hbs", await dive._prepareContext()), { width: 1280, height: 880 }).replace("</body>", `${links}</body>`));
  await DiveOps.jackOut(actor);
  // the defender's side: Vex face to face with a sysadmin who runs Programs, the overseer out of the NET
  {
    const relay = await DiveOps.create({}, {
      name: "Militech Relay 3", difficulty: "standard", demon: null, virus: "a3",
      floors: [1, 2, 3].map((n) => ({ key: `a${n}`, branch: "a", depth: n, from: n > 1 ? `a${n - 1}` : null, kind: n === 2 ? "node" : "empty", dv: n === 2 ? 8 : null, ice: [], label: n === 2 ? "Gate turrets" : "" })),
      watchers: [
        { id: "kat", name: "Katsu", iface: 6, pathfinder: 1, at: "a1", sysadmin: true, hp: { max: 25 }, programs: ["hellbolt", "vrizzbolt", "armor", "seeYa"] },
        { id: "ume", name: "Ume", iface: 4, at: "a3", programs: ["sword", "shield"] },
        { id: "sho", name: "Sho", iface: 3, at: "a1", hp: { value: 0, max: 20 }, out: true }
      ]
    });
    const hb = (await actor.createEmbeddedDocuments("Item", [{ name: "Hellbolt", type: "program", system: { class: "antipersonnelattacker", atk: 2, def: 0, isRezzed: true, rez: { value: 0, max: 0 } } }]))[0];
    const deck = actor.items.find((i) => i.type === "cyberdeck");
    if (deck?.system?.installedItems?.list) deck.system.installedItems.list.push(hb.id);
    await DiveOps.jackIn(actor, relay.uuid, { rig: "chair" });
    await DiveOps.move(actor, "a1");
    dice.next = [8, 7];
    await DiveOps.attackWatcher(actor, "w:kat");
    dice.next = [4];
    const { chat } = await import("../tests/helpers/foundry.mjs");
    await DiveOps.damageWatcher(chat.at(-1));
    await DiveOps.applyToWatcher(chat.at(-1));
    dice.next = [15, 3];
    await DiveOps.watcherActs(actor, "w:kat", "program", { program: "hellbolt" });
    game.user = game.users[1];
    dive.uiState.dive = { mode: "run" };
    await writeFile(path.join(out, "dive-defenders.html"), page(`Deep Dive: ${actor.name}`, render("shell.hbs", await dive._prepareContext()), { width: 1280, height: 880 }).replace("</body>", `${links}</body>`));
    game.user = game.users[0];
    await writeFile(path.join(out, "dive-defenders-gm.html"), page(`Deep Dive: ${actor.name}`, render("shell.hbs", await dive._prepareContext()), { width: 1280, height: 880 }).replace("</body>", `${links}</body>`));
    dive.uiState.dive = { mode: "architect", arch: relay.uuid };
    await writeFile(path.join(out, "dive-defenders-architect.html"), page(`Deep Dive: ${actor.name}`, render("shell.hbs", await dive._prepareContext()), { width: 1280, height: 1000 }).replace("</body>", `${links}</body>`));
    await DiveOps.jackOut(actor);
    await actor.deleteEmbeddedDocuments("Item", [hb.id]);
  }
  // a Data Fortress rolled by the GM's "Build a fortress" (a branch that joins again), in its view
  {
    let t = 2045;
    const die = (sides) => {
      t = (t * 1103515245 + 12345) % 2147483648;
      return 1 + (t % sides);
    };
    const top = await DiveOps.buildFortress({ count: 5, shape: "rejoin", difficulty: "uncommon", demon: "efreet", name: "Arasaka Vault" }, die);
    // its overseer on the top, and a sysadmin in the second row
    await DiveOps.setWatchers(top, { overseer: { name: "Saburo-9", iface: 8, cloak: 2, pathfinder: 3 } });
    const second = fromUuidSync(DiveOps.arch(top).below[0]);
    await DiveOps.setWatchers(second, { watchers: [{ name: "Tanaka", iface: 6, pathfinder: 2, sysadmin: true }] });
    dive.uiState.dive = { mode: "architect", arch: top.uuid, view: "fortress" };
    await writeFile(path.join(out, "dive-fortress.html"), page(`Deep Dive: ${actor.name}`, render("shell.hbs", await dive._prepareContext()), { width: 1280, height: 1000 }).replace("</body>", `${links}</body>`));
    // the relay: Vex in through a GM's portal on a lower architecture's bottom floor (the HUD's place in the
    // fortress, closing it behind her), then a portal of her own Inscribed there, to hand to a crewmate
    const { PortalOps } = await import("../scripts/home/portal-ops.js");
    const { makeActor } = await import("../tests/helpers/foundry.mjs");
    Object.assign(makeActor({ name: "Nix", type: "character", system: {} }), { hasPlayerOwner: true });
    Object.assign(makeActor({ name: "Rook", type: "character", system: {} }), { hasPlayerOwner: true });
    const tree = DiveOps.arch(top);
    const third = DiveOps.arch(fromUuidSync(DiveOps.arch(fromUuidSync(tree.below[0])).below[0]));
    const gp = await PortalOps.cut(third.uuid, { floor: third.virus, label: "Vault service hatch", close: true });
    game.user = game.users[1];
    // quietly: past the Efreet, but the overseer sees her (she's known in the whole fortress)
    dice.next = [6, 2, 11];
    await DiveOps.jackIn(actor, third.uuid, { rig: "tub", band: 1, passkey: gp.passkey, quiet: true });
    dice.next = [9];
    await DiveOps.inscribe(actor);
    dive.uiState.dive = { mode: "run" };
    await writeFile(path.join(out, "dive-fortress-run.html"), page(`Deep Dive: ${actor.name}`, render("shell.hbs", await dive._prepareContext()), { width: 1280, height: 880 }).replace("</body>", `${links}</body>`));
    game.user = game.users[0];
    await DiveOps.jackOut(actor);
  }
  // a Bulletin Board: the GM's Architect over it, and Vex jacked into it
  const { BoardOps } = await import("../scripts/home/board-ops.js");
  const board = await DiveOps.create({ name: "The Afterlife BBS" }, BoardOps.blank("The Afterlife BBS"));
  await DiveOps.save(board, { ...DiveOps.arch(board), board: {
    theme: "A bar that never closes, rendered in red neon and cigarette smoke", access: "wellKnown", band: 1,
    regulars: [{ name: "Rache's ghost", line: "Sells nothing, knows everything", iface: 7 }, { name: "Spider", line: "Buys addresses, no questions", iface: 5 }],
    offers: [
      { kind: "address", label: "Biotechnica Sub-net 7", arch: item.uuid, price: 200 },
      { kind: "rumor", label: "Word on Arasaka", text: "They're hiring runners again, through a Fixer in Japantown.", price: 50 },
      { kind: "file", label: "Client list", text: "Forty names and what they owe.", price: 500 },
      { kind: "passkey", label: "Back door, floor 7", arch: item.uuid, passkey: "K7QX2M" }
    ]
  } });
  await BoardOps.gmPost(board, "House rules: there are none. Tip your sysop.");
  await DiveOps.jackIn(actor, board.uuid, { rig: "chair" });
  await BoardOps.post(actor, "Anyone seen Lattice? She owes me a deck.");
  await BoardOps.moderate(board, DiveOps.arch(board).board.posts[0].id, "pin");
  await BoardOps.take(actor, DiveOps.arch(board).board.offers[1].id);
  dive.uiState.dive = { mode: "architect", arch: board.uuid };
  await writeFile(path.join(out, "dive-board-architect.html"), page(`Deep Dive: ${actor.name}`, render("shell.hbs", await dive._prepareContext()), { width: 1280, height: 880 }));
  game.user = game.users[1];
  dive.uiState.dive = { mode: "run" };
  await writeFile(path.join(out, "dive-board.html"), page(`Deep Dive: ${actor.name}`, render("shell.hbs", await dive._prepareContext()), { width: 1280, height: 880 }));
  game.user = game.users[0];
  await DiveOps.jackOut(actor);
}
// Cooking Your Own: Vex as a Medtech too (Medicine 5), a dose of Stardust dropped into Fabricate
{
  const drugs = await import("../scripts/data/drugs.js");
  const M = "cpr-neon-at-home";
  const [, dust] = await actor.createEmbeddedDocuments("Item", [
    { name: "Medtech", type: "role", system: { rank: 5, abilities: [{ name: "Medical Tech Skill", rank: 4 }, { name: "Surgery", rank: 0 }] } },
    drugs.mixedDrugItem(drugs.MIXED_DRUGS.find((r) => r[0] === "Stardust"), M)
  ]);
  app.tab = "downtime";
  game.user = game.users[0];
  app.uiState.downtime = { action: "fabricate", params: { fabricate: { domain: "chem", item: dust.uuid, itemInfo: { name: dust.name, img: dust.img, price: 500, skill: drugs.DOSE_SKILL, stat: drugs.DOSE_STAT, dose: true, type: "drug", id: dust.id, held: true } } } };
  await writeFile(path.join(out, "downtime-synth.html"), page(`Neon At Home: ${actor.name}`, render("shell.hbs", await app._prepareContext())));
  app.uiState.downtime = { action: "invent", params: { invent: { domain: "chem", name: "Steadyhand" } } };
  await writeFile(path.join(out, "downtime-drug-invent.html"), page(`Neon At Home: ${actor.name}`, render("shell.hbs", await app._prepareContext())));
}
// Spend IP: a Solo / Medtech with a spread of skills, a few picked, Control folded away
{
  const { SpendIPApp } = await import("../scripts/apps/spend-ip-app.js");
  const { SpendIP } = await import("../scripts/apps/spend-ip.js");
  const { makeActor } = await import("../tests/helpers/foundry.mjs");
  const S = (name, level, category, difficulty = "typical") => ({ name, type: "skill", system: { level, category, difficulty, stat: "int" } });
  const ipActor = makeActor({ name: "Kestrel", type: "character", system: { stats: { int: { value: 7 } }, improvementPoints: { value: 240, transactions: [] } } }, [
    S("Concentration", 2, "awarenessSkills"), S("Perception", 6, "awarenessSkills"), S("Athletics", 4, "bodySkills"), S("Stealth", 5, "bodySkills"),
    S("Drive Land Vehicle", 3, "controlSkills"), S("Education", 2, "educationSkills"), S("Language (Streetslang)", 4, "educationSkills"),
    S("Local Expert (Watson)", 3, "educationSkills"), { ...S("Language (Spanish)", 0, "educationSkills"), flags: { "cpr-neon-at-home": { customSkill: true } } },
    S("Brawling", 5, "fightingSkills"), S("Evasion", 7, "fightingSkills"), S("Martial Arts (Karate)", 2, "fightingSkills", "difficult"),
    S("Handgun", 10, "rangedweaponSkills"), S("Shoulder Arms", 6, "rangedweaponSkills"), S("Autofire", 3, "rangedweaponSkills", "difficult"),
    S("Human Perception", 2, "socialSkills"), S("Streetwise", 4, "socialSkills"), S("First Aid", 4, "techniqueSkills"), S("Paramedic", 2, "techniqueSkills", "difficult"),
    { name: "Solo", type: "role", system: { rank: 5, mainRoleAbility: "Combat Awareness", abilities: [] } },
    { name: "Medtech", type: "role", system: { rank: 2, mainRoleAbility: "Medicine", abilities: [] } }
  ]);
  const win = new SpendIPApp();
  win.actorId = ipActor.id;
  const pick = (n) => ipActor.items.find((i) => i.name === n).id;
  win.uiState.ip = { sel: [pick("Stealth"), pick("Martial Arts (Karate)")], collapsed: ["controlSkills"], search: "" };
  // the window's own listeners (picking, folding, searching), run on the static page
  const src = SpendIP.onRender.toString();
  const live = `<script>
    const L = (k, d) => k + (d ? " " + JSON.stringify(d) : ""); const ui = { notifications: { info: console.log, warn: console.log } };
    const onRender = ({ ${src} }).onRender;
    onRender({ uiState: ${JSON.stringify({ ip: win.uiState.ip })} }, document.querySelector(".nah-feature"));
  </script>`;
  await writeFile(path.join(out, "spend-ip.html"), page(`Spend IP: ${ipActor.name}`, render("shell.hbs", await win._prepareContext()), { width: 1080, height: 880 }).replace("</body>", `${live}</body>`));
}
const cfg = new ItemConfig(actor.items.get("ammoBag00000000a"));
await writeFile(path.join(out, "item-config.html"), page("Neon At Home: Ammo bag", render("item-config.hbs", await cfg._prepareContext()), { width: 560, height: 760, cls: "nah-config" }));
const [bp] = await actor.createEmbeddedDocuments("Item", [{ name: "Blueprint: Whisper Can", type: "gear", img: "icons/svg/book.svg", system: { price: { market: 2000 } }, flags: { "cpr-neon-at-home": { blueprint: { name: "Whisper Can", category: "veryExpensive", value: 2000, skill: "Weaponstech", inventor: "Vex", makes: { name: "Whisper Can Suppressor", type: "itemUpgrade", img: "icons/svg/item-bag.svg" } } } } }]);
await writeFile(path.join(out, "blueprint-config.html"), page("Neon At Home: Blueprint: Whisper Can", render("item-config.hbs", await new ItemConfig(bp)._prepareContext()), { width: 560, height: 760, cls: "nah-config" }));
const rules = new RulesConfig();
await writeFile(path.join(out, "rules.html"), page("Carry & Weight Rules", render("rules-config.hbs", await rules._prepareContext()), { width: 720, height: 760, cls: "nah-config" }));
// Patchwork: its own window, with a few accounts, Patches, a feed and a story on the News Desk
{
  const { SocialOps } = await import("../scripts/home/social-ops.js");
  const { SocialApp } = await import("../scripts/apps/social-app.js");
  const { CPR } = await import("../scripts/cpr.js");
  const { makeActor, dice } = await import("../tests/helpers/foundry.mjs");
  const who = (name, role) => Object.assign(makeActor({ name, type: "character", system: { stats: { cool: { value: 7 } }, reputation: { value: 6 }, wealth: { value: 900, transactions: [] } } }, [{ name: role, type: "role", system: { rank: 6, abilities: [] } }]), { hasPlayerOwner: true });
  CPR.skillCheck = async () => ({ total: 22, html: "", critFail: false, critSuccess: false });
  const rocker = who("Kerry Vance", "Rockerboy");
  const media = who("Lyra Okoye", "Media");
  const k = (await SocialOps.createAccount(rocker, { handle: "kerry_vance", bio: "Chrome, noise, no apologies. New single out now." })).id;
  await SocialOps.createAccount(rocker, { handle: "nobody_2070" });
  const l = (await SocialOps.createAccount(media, { handle: "lyra.reports", bio: "I ask. They hang up." })).id;
  await SocialOps.createNpc({ handle: "N54_News", name: "Network 54", followers: 2400000, bio: "All the news that fits the feed." });
  await SocialOps.topic("WatsonBlackout");
  const topic = SocialOps.state.topics[0].id;
  const feed = (await SocialOps.saveFeed({ name: "Insider Trading Today", blurb: "Who's buying, who's selling, who's about to be bought.", dv: 15 })).id;
  await SocialOps.subscribe(media, feed);
  await SocialOps.news({ feed, headline: "Petrochem slides on CHOOH2 rumor", text: "Three sources say the Badlands refinery is offline. The fourth stopped answering.", byline: "Markets desk" });
  await SocialOps.news({ headline: "Watson goes dark", text: "Power and the CitiNet are down across Watson. No word on when either comes back.", breaking: true });
  const first = await SocialOps.post(l, { text: "Six blocks of Watson dark and Night Corp says 'scheduled maintenance'. Scheduled by who?", topic });
  await SocialOps.reply(k, first.id, "playing a candlelight set at the Totentanz then");
  await SocialOps.like(k, first.id);
  const second = await SocialOps.post(k, { text: "Rooftop show tonight. Bring your own generator.", image: "icons/svg/mystery-man.svg".replace(".svg", ".png"), topic });
  dice.next = [6, 4];
  await SocialOps.push(rocker, second.id);
  await SocialOps.post(k, { text: "Soundcheck. If you can hear this from Heywood, we're doing it right." });
  await SocialOps.friend(k, l);
  await SocialOps.report("chase", { headline: "High-speed chase tears through Night City", text: "Traffic cams caught vehicles trading paint and worse. Expect closures while the wrecks are cleared." });
  const social = new SocialApp();
  social.uiState.account = k;
  for (const [view, file] of [["timeline", "patchwork"], ["feeds", "patchwork-feeds"], ["people", "patchwork-people"], ["desk", "patchwork-desk"], ["rules", "patchwork-rules"]]) {
    social.uiState.view = view;
    await writeFile(path.join(out, `${file}.html`), page("Patchwork", render("social.hbs", await social._prepareContext()), { width: 980, height: 820, cls: "nah-social" }));
  }
  social.uiState.view = "people";
  social.uiState.profile = k;
  await writeFile(path.join(out, "patchwork-profile.html"), page("Patchwork", render("social.hbs", await social._prepareContext()), { width: 980, height: 820, cls: "nah-social" }));
}
// Trace & Heat: the GM's tracker with two runners hot with a few owners, a countdown running, and Night City Messenger present
{
  const { HeatOps } = await import("../scripts/home/heat-ops.js");
  const { MessengerBridge } = await import("../scripts/home/messenger-ops.js");
  const { HeatApp } = await import("../scripts/apps/heat-app.js");
  const { makeActor } = await import("../tests/helpers/foundry.mjs");
  game.user = game.users[0];
  const runner = (name) => makeActor({ name, type: "character", system: { stats: {} } }, [{ name: "Netrunner", type: "role", system: { rank: 5, abilities: [] } }]);
  const spider = runner("Spider Murphy");
  const lattice = runner("Lattice");
  game.modules.set("night-city-messenger", { active: true, api: { v2: { hud: { countdown: async () => ({ ok: true }) } }, eventBus: { on: () => () => {} } } });
  MessengerBridge.listen();
  await HeatOps.add(spider, { owner: "Arasaka", severity: "hostile", what: "Tripped Hellhound on the lobby terminal", job: "arasaka-lobby", jobLabel: "Arasaka lobby, tonight" });
  await HeatOps.add(spider, { owner: "Arasaka", severity: "major", what: "exfil on Payroll ledger", job: "arasaka-lobby", jobLabel: "Arasaka lobby, tonight", row: "r1", source: "messenger" });
  await HeatOps.add(spider, { owner: "Biotechnica", severity: "minor", what: "crack on Lab door", job: "lab" });
  await HeatOps.add(spider, { owner: "", severity: "minor", what: "Scanner on an unmarked shard" });
  await HeatOps.add(lattice, { owner: "Militech", amount: 110, what: "Set by the GM" });
  await MessengerBridge.countdown(spider, { title: "Arasaka response team", minutes: 20, hidden: true });
  const heatApp = new HeatApp();
  heatApp.uiState.actor = spider.uuid;
  for (const [view, file] of [["chars", "heat"], ["owners", "heat-owners"], ["terminals", "heat-terminals"]]) {
    heatApp.uiState.view = view;
    await writeFile(path.join(out, `${file}.html`), page("Trace & Heat", render("heat.hbs", await heatApp._prepareContext()), { width: 940, height: 760, cls: "nah-heat" }));
  }
  // and the same runner at the bench, writing a Logic Bomb
  app.actorId = spider.id;
  app.tab = "downtime";
  app.uiState.downtime = { action: "program", params: { program: { program: "logicBomb", trigger: "action", action: "exfil", holds: "deployICE", disguise: "dossier", cover: "Q3 bonuses.pdf" } } };
  await writeFile(path.join(out, "downtime-program.html"), page(`Neon At Home: ${spider.name}`, render("shell.hbs", await app._prepareContext())));
  app.actorId = actor.id;
  game.modules.delete("night-city-messenger");
  MessengerBridge._sub = null;
}
await writeFile(path.join(out, "index.html"), page("Neon At Home previews", "<p style='padding:20px'>Pick a page above.</p>", { height: 200 }));
console.log(`previews written to ${path.relative(root, out)}/`);
