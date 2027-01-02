import { MODULE_ID, SYSTEM_ID, TEMPLATE_PATH, CHECKED, NEON_HUB_ID, NCM_ID } from "./constants.js";
import { Compat } from "./compat.js";
import { HomeSocket } from "./socket.js";
import { Settings } from "./settings.js";
import { CPR } from "./cpr.js";
import { HomeStore, docFrom } from "./home/store.js";
import { HomeOps } from "./home/ops.js";
import { RuleBlock } from "./home/rule-block.js";
import { HomeApp } from "./apps/home-app.js";
import { BiomonitorApp } from "./apps/biomonitor-app.js";
import { PerksApp } from "./apps/perks-app.js";
import { Perks } from "./apps/perks.js";
import { SpendIPApp } from "./apps/spend-ip-app.js";
import { SpendIP } from "./apps/spend-ip.js";
import { IPOps } from "./home/ip-ops.js";
import { Deck } from "./apps/deck.js";
import { Dive } from "./apps/dive.js";
import { DiveApp } from "./apps/dive-app.js";
import { DiveOps, DIVE_FLAG, WATCH_HIT, WATCH_DAMAGE, WATCH_STRIKE } from "./home/dive-ops.js";
import { HeldOps } from "./home/held-ops.js";
import { HELD_FLAG } from "./data/held.js";
import { BoardOps, BOARD_HIT, BOARD_DAMAGE } from "./home/board-ops.js";
import { CacheOps } from "./home/cache-ops.js";
import { PortalOps } from "./home/portal-ops.js";
import { generate as generateArch } from "./data/netarch.js";
import { MakerOps, makerDomains } from "./home/maker-ops.js";
import { LifeOps } from "./home/life-ops.js";
import { DeckOps } from "./home/deck-ops.js";
import { PerkOps, PERK_EFFECT } from "./home/perk-ops.js";
import { registerFeature, features } from "./apps/features.js";
import { Loadout } from "./apps/loadout.js";
import { Bay } from "./apps/bay.js";
import { Biomonitor } from "./apps/biomonitor.js";
import { Bench } from "./apps/bench.js";
import { Maintenance } from "./apps/maintenance.js";
import { DowntimeTab } from "./apps/downtime.js";
import { DowntimeOps } from "./home/downtime-ops.js";
import { PatientOps } from "./home/patient-ops.js";
import { ProjectOps } from "./home/project-ops.js";
import { SalvageOps } from "./home/salvage-ops.js";
import { MaintOps } from "./home/maint-ops.js";
import { Downtime } from "./home/downtime.js";
import { ItemConfig } from "./apps/item-config.js";
import { RulesConfig } from "./apps/rules-config.js";
import { isVehicleActor } from "./data/vehicles.js";
import { psycheState } from "./data/syndromes.js";
import { encumberedMove } from "./data/weight.js";
import { REBUILDS } from "./data/rebuilds.js";
import { RelicOps } from "./home/relic-ops.js";
import { RELIC_FLAG } from "./data/relic.js";
import { UrgeOps } from "./home/urge-ops.js";
import { URGE_FLAG } from "./data/urge.js";
import { SocialApp } from "./apps/social-app.js";
import { SocialOps, SOCIAL_PUSH } from "./home/social-ops.js";
import { SocialNews } from "./home/social-news.js";
import { SocialMsg, NC_MESSENGER } from "./home/social-msg.js";
import { HeatApp } from "./apps/heat-app.js";
import { HeatOps } from "./home/heat-ops.js";
import { MessengerBridge } from "./home/messenger-ops.js";
import { ProgramOps } from "./home/program-ops.js";
import { registerItemPiles, migratePiles } from "./home/item-piles.js";
import { PilesOps } from "./home/piles-ops.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const esc = (s) => Handlebars.escapeExpression(String(s ?? ""));

registerFeature(Loadout);
registerFeature(Bay);
registerFeature(Biomonitor);
registerFeature(Bench);
registerFeature(Maintenance);
registerFeature(DowntimeTab);
registerFeature(Perks);
registerFeature(SpendIP);
registerFeature(Deck);
registerFeature(Dive);

// Item Piles makes its pile actors with Actor.create; see CPR.fixActorCreate.
Hooks.once("ready", () => CPR.fixActorCreate());
// Item Piles knows nothing of Cyberpunk RED by itself on Foundry v13.
Hooks.once("item-piles-ready", () => {
  if (!registerItemPiles()) return;
  // (after Item Piles has written its own settings into a new world)
  setTimeout(() => migratePiles(), 3000)?.unref?.();
});
PilesOps.hooks({ grew: (actor, item, before) => queueArrivalCheck(actor, item, before) });

// With Neon Combat Manager, Encumbered and Overloaded are Neon Conditions too (the same status
// ids): in its Condition Lab and token HUD, and applied through it (see HomeOps.syncEncumbrance).
Hooks.on(`${NCM_ID}.registerConditions`, (conditions) => {
  for (const level of ["half", "one"]) conditions.register(HomeOps.encumbranceCondition(level));
});

// Neon Combat Manager applies the Melee Rebuilds and the Ricochet Compensator on every attack
// (its Neon Arsenal); the Weaponbench shows what each does and picks the tier (data/rebuilds.js).
Hooks.on(`${NCM_ID}.registerRebuilds`, (arsenal) => {
  for (const def of REBUILDS) arsenal.registerRebuild(def);
});

Hooks.once("init", () => {
  Settings.register(RulesConfig);

  // Encumbered and Overloaded as status effects: on the token, in the token HUD, and (registered
  // before Condition Lab & Triggler reads the list at ready) among CLT's core effects.
  CONFIG.statusEffects.push(HomeOps.encumbranceStatus("half"), HomeOps.encumbranceStatus("one"));

  game.modules.get(MODULE_ID).api = {
    /** Open the home suite on this client (an Actor or uuid; default: your own character). tab: loadout, deck, bay, bench, maintenance, downtime (biomonitor opens its own window). */
    open: (actor = null, tab = null) => (tab === "biomonitor" ? BiomonitorApp.open(actor) : HomeApp.open(actor, { tab })),
    /** Open the Biomonitor on this client (an Actor or uuid; default: your own character). */
    biomonitor: (actor = null) => BiomonitorApp.open(actor),
    /**
     * What an actor carries against its limit, by Neon At Home's weight rules: { current, max, status: "ok"|"heavy"|"over" }.
     * For a vehicle, its cargo (Neon Vehicles' sheet shows it). Null when the weight rules are off.
     */
    weight(actor = null) {
      const doc = typeof actor === "string" ? docFrom(actor) : actor;
      if (!doc?.items || !Settings.weight.enabled) return null;
      const { current, max, status } = isVehicleActor(doc) ? HomeStore.cargoOf(doc) : HomeOps.measure(doc).weight;
      return { current, max, status };
    },
    /** A character's rig: the deck they run, how it connects, its slots and what's slotted (see home/deck-ops.js). */
    rig: (actor) => DeckOps.rig(actor),
    /** Bring a character's Cybersuite up to date: a deck to hold if they have none, and its built-in quickhacks as Programs in it. */
    syncSuite: (actor) => DeckOps.syncSuite(actor),
    /** Slot a Program, quickhack or Hardware item into the character's running deck. */
    slotIntoDeck: (actor, itemId) => DeckOps.slot(actor, itemId),
    /** Open the Deep Dive for a character on this client (an Actor or uuid; default: your own character). */
    deepDive: (actor = null) => DiveApp.open(actor),
    /** A character's Deep Dive (null when they aren't under): where they are, what they've found, their Turn. */
    dive: (actor) => DiveOps.dive(actor),
    /** GM: roll a NET Architecture by the book's tables ({ difficulty, name, demon }); save: true makes the item. */
    generateArch: (opts = {}, { save = false } = {}) => (save ? DiveOps.create(opts) : generateArch(opts)),
    /** The rigs a character can dive from: their own, their Headquarters' Deep Dive Suite, a tub of ice (the GM: any). */
    diveRigs: (actor) => DiveOps.rigs(actor),
    /**
     * Jack a character in to a NET Architecture (its uuid): { rig: one of diveRigs() by id, or a kind
     * (iceBath, chromeSurfer, the old "chair", cradle...), band: null on site or 0-5 remote, live: run
     * alongside a fight (no downtime spent), passkey: through a portal, quiet }.
     */
    jackIn: (actor, archUuid, opts = {}) => DiveOps.jackIn(actor, archUuid, opts),
    /** Jack a character out ({ unsafe: true }: every Rezzed Black ICE they've met hits on the way out). */
    jackOut: (actor, opts = {}) => DiveOps.jackOut(actor, opts),
    /** GM: run a dive live (3-second Rounds alongside a fight: the rig's safe time, no downtime), or back on Dive Time. */
    diveLive: (actor, on = true) => DiveOps.setLive(actor, on),
    /** Track another runner who's online (Pathfinder against their Cloak); tracks(actor) lists the ones that stand. */
    track: (actor, target) => DiveOps.track(actor, target?.id ?? target),
    tracks: (actor) => DiveOps.tracks(actor),
    /** Inscribe a portal on the runner's floor ({ dv }: the GM's DV); portals(archUuid) lists an architecture's; GM: closePortal(passkey, archUuid?) (only into that architecture, when given). */
    inscribe: (actor, opts = {}) => DiveOps.inscribe(actor, opts),
    portals: (archUuid) => DiveOps.portals(archUuid),
    closePortal: (passkey, archUuid = null) => DiveOps.closePortal(passkey, archUuid),
    /**
     * The GM's own portals, kept on an architecture: gmPortals(archUuid) lists them; GM:
     * cutPortal(archUuid, { floor, passkey ("": a fresh one), label, close: a runner who comes in
     * through it may close it }), closeGmPortal(archUuid, id), gmPortalClosable(archUuid, id, on).
     * The relay: givePasskey(actor, passkey, crewmate) hands one of the runner's Inscribed passkeys
     * on; closeBehind(actor) closes the portal they came in through.
     */
    gmPortals: (archUuid) => PortalOps.list(archUuid),
    cutPortal: (archUuid, opts = {}) => PortalOps.cut(archUuid, opts),
    closeGmPortal: (archUuid, id) => PortalOps.close(archUuid, id),
    gmPortalClosable: (archUuid, id, on = true) => PortalOps.setClosable(archUuid, id, on),
    givePasskey: (actor, passkey, target) => PortalOps.give(actor, passkey, target?.id ?? target),
    closeBehind: (actor) => PortalOps.closeBehind(actor),
    /** Go down into the next architecture of a Data Fortress, from the bottom floor ({ quiet }). */
    descend: (actor, archUuid, opts = {}) => DiveOps.descend(actor, archUuid, opts),
    /**
     * The addresses a character knows ([{ arch, name, passkey, from, at }]): what lets them dive a
     * private architecture, or a Bulletin Board that isn't public, from afar. addAddress(actor,
     * archUuid, { passkey, from }) gives one, removeAddress takes it back; findBoard looks for a
     * board on the open NET (Pathfinder against how well known it is).
     */
    addresses: (actor) => DiveOps.addresses(actor),
    addAddress: (actor, archUuid, opts = {}) => DiveOps.addAddress(actor, archUuid, opts),
    removeAddress: (actor, archUuid) => DiveOps.removeAddress(actor, archUuid),
    findBoard: (actor, archUuid, opts = {}) => DiveOps.find(actor, archUuid, opts),
    /**
     * Bulletin Boards. GM: createBoard(name) makes one (a NET Architecture item). A runner jacked
     * into one: boardPost(actor, text), boardTake(actor, offerId), boardAttack(actor, "actor:<id>" or
     * "npc:<id>", { program }). GM: boardModerate(item, postId, "pin" | "hide" | "delete").
     */
    createBoard: (name = "") => DiveOps.create({ name }, BoardOps.blank(name)),
    boardPost: (actor, text) => BoardOps.post(actor, text),
    boardTake: (actor, offerId) => BoardOps.take(actor, offerId),
    boardAttack: (actor, target, opts = {}) => BoardOps.attack(actor, target, opts),
    boardModerate: (item, postId, what) => BoardOps.moderate(item, postId, what),
    /**
     * Fighting Watchers. A runner: attackWatcher(actor, "w:<id>" | "o:<top's uuid>", { program })
     * Zaps (no program) or runs a Rezzed Anti-Personnel Attacker at a Watcher they know of. GM:
     * watcherActs(actor, key, "search" | "zap" | "program", { program: a NET_PROGRAMS key });
     * hurtWatcher(item or uuid, key, { n, effect }); reviveWatcher(item or uuid, key).
     */
    attackWatcher: (actor, key, opts = {}) => DiveOps.attackWatcher(actor, key, opts),
    watcherActs: (actor, key, what = "zap", opts = {}) => DiveOps.watcherActs(actor, key, what, opts),
    hurtWatcher: (home, key, opts = {}) => DiveOps.hurtWatcher(home, key, opts),
    reviveWatcher: (home, key) => DiveOps.reviveWatcher(home, key),
    /**
     * Data Caches. openCache(actor): what the cracked cache a runner stands on holds (the Eye-Dee
     * does this itself). GM: resetCaches(item) fills an architecture's caches again; makeDatashard(
     * actor, { name, what, worth, source }) puts a datashard in a character's gear (Night City
     * Messenger's, when it's running); paydataTable() is the RollTable a cache rolls on.
     */
    openCache: (actor) => CacheOps.open(actor),
    resetCaches: (item) => DiveOps.resetCaches(item),
    makeDatashard: (actor, data = {}) => CacheOps.makeShard(actor, data),
    paydataTable: () => CacheOps.table(),
    /**
     * Control Nodes kept after Jacking Out (a Virus that landed keeps the nodes its runner holds
     * where it reaches). nodeHolder(archUuid, floor) reads, synchronously, who holds a floor now:
     * { actorId, via: "dive" | "virus", dv } or null (dv: the Virus total a take-back has to beat;
     * null for a live dive). heldNodes(actor?) lists the record. GM: takeBackNodes({ arch, floor } |
     * { arch } | { fortress: topUuid }, { by: a Watcher's key, force: no roll }). The hook
     * "cpr-neon-at-home.heldChanged" ({ arch }) fires on every client when an architecture's record changes.
     */
    nodeHolder: (archUuid, floor) => HeldOps.holder(archUuid, floor),
    heldNodes: (actor = null) => HeldOps.list(actor),
    takeBackNodes: (scope = {}, opts = {}) => HeldOps.takeBack(scope, opts),
    /**
     * Make a dose of a street drug, poison or pharmaceutical (Cooking Your Own): a Fabrication project
     * for the item (its uuid, or the id of one the character holds; a recipe item from the old
     * synthesis rules stands for the drug it made). opts: { domain: "chem"|"tech", now }.
     */
    cookDrug: (actor, item, opts = {}) => ProjectOps.start(actor, "fabricate", { item: actor.items.get(item)?.uuid ?? item, ...(opts && typeof opts === "object" ? opts : {}) }, { minutes: opts?.now ?? "all" }),
    /** What Maker work a character can do, and as what: tech, ripperdoc, cryo, chem (a Medtech's drugs), net (a Netrunner's decks, Hardware and Programs). */
    makerDomains: (actor, kind = null) => makerDomains(actor, kind),
    /** A Medtech gives a patient a dose of Immunosuppressant they carry: { ok, gained }. */
    immunosuppress: (medtech, patient) => DowntimeOps._dose(medtech, { patient: patient?.id ?? patient }),
    /** A Ripperdoc (4+) blueprints a real piece of cyberware they have, to fabricate it from. */
    blueprintCyberware: (actor, itemId) => MakerOps.blueprintPiece(actor, itemId),
    /** Open a character's Perk Tree on this client (an Actor or uuid; default: your own character). */
    perkTree: (actor = null) => PerksApp.open(actor),
    /** A character's perks: { owned: [{ id, uid, stat, pick, free }], awards, points: { total, spent, available } }. */
    perks: (actor) => ({ ...PerkOps.record(actor), points: PerkOps.points(actor) }),
    /**
     * Buy a perk for a character by id (GM: { force, free } skip the requirements / the points). Dark Urge takes
     * { pick: { kind: "drug", drug: "Boost" } } or { kind: "habit", habit: "gambling", drug: "Boost" }; School of One
     * { pick: { kind: "form", form: "Gutter Waltz", moves: [{ name, text }, ...] } } or { kind: "move", form: "Martial Arts (Karate)", moves }.
     * Without a pick, they ask.
     */
    buyPerk: (actor, id, opts = {}) => PerkOps.buy(actor, id, opts),
    /**
     * Dark Urge: urge.state(actor) is null without the perk, else { on, itched, fed, dosed, unfed, due, kind, habit, drug, dv, bonus, ... }.
     * urge.week(actor, { giveIn }): end the week (Humanity Loss if it was on and unfed) and roll the new week's itch, or give in;
     * urge.feed(actor): they fed it (a drug: a dose, the week's first with its bonus); urge.impulse(actor): a habit's 1d10 over EMP.
     */
    urge: {
      state: (actor) => UrgeOps.state(actor),
      week: (actor, opts = {}) => guarded(() => UrgeOps.week(actor, opts)),
      feed: (actor) => guarded(() => UrgeOps.feed(actor)),
      impulse: (actor, opts = {}) => guarded(() => UrgeOps.impulse(actor, opts)),
      set: (actor, pick = null) => guarded(() => PerkOps.setUrge(actor, pick))
    },
    /** GM: award (or with a negative number, take back) Perk Points. */
    awardPerkPoints: (actor, n, reason = "") => PerkOps.award(actor, n, reason),
    /** Open Spend IP for a character on this client (an Actor or uuid; default: the selected token's, else your own character). */
    spendIp: (actor = null) => SpendIPApp.open(actor ?? selectedCharacter()),
    /** A character's IP read-outs: { ip, spent, level, rank, bought, best, experts, cats, special, threat, band }. */
    ipSummary: (actor) => IPOps.summary(actor),
    /** Spend IP on Skill or Role item ids (one level each), no questions asked: { lines, total }. */
    upgradeIp: (actor, itemIds) => IPOps.upgrade(actor, itemIds),
    /** Refund one level of each Skill or Role item id: { lines, total }. */
    refundIp: (actor, itemIds) => IPOps.refund(actor, itemIds),
    /** Add a Role at Rank 1 for 60 IP (exec, fixer, lawman, media, medtech, netrunner, nomad, rockerboy (the Rocker), solo, tech). */
    addRole: (actor, key) => IPOps.addRole(actor, key),
    /** GM: grant (+1) or take back (-1) a Rank in a Role as a reward or consequence, at no IP. grantRoleRank(actor, "medtech", 1) */
    grantRoleRank: (actor, key, delta = 1) => IPOps.grantRank(actor, key, delta),
    /** Add a Skill at Level 0: { family: language|science|localExpert|martialArt|playInstrument, specialty } or { name, category, stat, difficulty }. */
    addSkill: (actor, spec) => IPOps.addSkill(actor, spec),
    /** GM: open each listed user's own home suite (default: every connected player). */
    show: (tab = null, userIds = null) => HomeSocket.emit("openHome", { tab }, userIds ?? game.users.filter((u) => u.active && !u.isGM).map((u) => u.id)),
    /** Carry slots and weight for a character: { carry, weight }. */
    measure: (actor) => HomeOps.measure(actor),
    /** A character's home: { stash, bayOverride, name, vehicles }. */
    home: (actor) => HomeStore.home(actor),
    /** The character's home stash actor (creating it if needed, via the GM). */
    stash: (actor) => HomeOps.ensureStash(actor),
    /** Vehicle bays: { slots, source, homeName }. */
    bays: (actor) => HomeStore.bay(actor),
    /** Biomonitor: the character's Empathy tier, Syndromes, Catharsis and Inspiration. */
    psyche: (actor) => psycheState(HomeStore.psyche(actor), CPR.humanity(actor).value),
    /**
     * A Relic Biochip (2.0): relic.state(actor) is null without the chip installed, else { awake, stab, points, scale, emp, at }.
     * relic.chance(actor, { emp }): the dying bearer's 1d100, waking it on 10 or less; relic.wake(actor, { emp }): the engram
     * wakes whatever the dice say (STAB 10); relic.week(actor, { restful }): a week's 2d6 (4d6 below 5);
     * relic.moment(actor): the GM's 1d6 at a dramatic moment (STAB 8 or lower); relic.sleep(actor): GM, forget it woke.
     */
    relic: {
      state: (actor) => RelicOps.state(actor),
      wake: (actor, opts = {}) => guarded(() => RelicOps.wake(actor, opts)),
      chance: (actor, opts = {}) => guarded(() => RelicOps.chance(actor, opts)),
      week: (actor, opts = {}) => guarded(() => RelicOps.week(actor, opts)),
      moment: (actor) => guarded(() => RelicOps.moment(actor)),
      sleep: (actor) => guarded(() => RelicOps.sleep(actor))
    },
    /** GM: give a character Inspiration. */
    awardInspiration: (actor, n = 1) => guarded(() => {
      if (!game.user.isGM) throw new RuleBlock(L("NEONHOME.Cyber.GMOnly"));
      return HomeOps.updatePsyche(actor, (p) => {
        p.inspiration = Math.max(0, (Number(p.inspiration) || 0) + n);
      });
    }),
    /** GM: give Inspiration to the selected tokens' characters (or the Actors given), announced in chat. */
    giveInspiration: (actors = null, n = 1) => guarded(() => HomeOps.giveInspiration(actors ?? selectedCharacters(), n)),
    /** Add a sub-feature tab to the suite (see scripts/apps/features.js). */
    registerFeature,
    features: () => features().map((f) => f.id),
    /** Maintenance: a character's gear, what it needs and where it stands (see data/maintenance.js). */
    maintenance: (actor) => MaintOps.list(actor),
    /** Roll a malfunction for an item (optionally on a given table). */
    malfunction: (actor, itemId, table = null) => MaintOps.malfunction(actor, itemId, { table }),
    /** GM: set an item's condition: "", "damaged", "destroyed" or "dbr". */
    setCondition: (actor, itemId, condition, opts = {}) => HomeOps.setCondition(actor, itemId, condition, opts),
    /** A character's maintenance month: { scheme, n, label, next, calendar } (Neon Hub's Rent Day, or the GM's counter). */
    maintenanceCycle: (actor) => MaintOps.cycleFor(actor),
    /** GM: start the next maintenance month (or week) when the GM keeps them (not Neon Hub's Rent Day). */
    newMaintenanceCycle: () => MaintOps.newCycle(),
    /** Downtime: { active, source, label, total, spent, left } for a character (Neon Hub's call, or the GM's switch). */
    downtime: (actor) => (actor ? Downtime.state(actor) : Downtime.current()),
    /** Do a downtime action for a character (see scripts/home/downtime-ops.js); Maker work starts a project. */
    downtimeAction: (actor, id, params = {}) => {
      if (["fabricate", "upgrade", "invent"].includes(id)) return ProjectOps.start(actor, id, params, { minutes: params.now ?? "all" });
      if (id === "salvage") return SalvageOps.trip(actor, params);
      if (id === "strip") return SalvageOps.strip(actor, params.picks, params.tier, params.count);
      if (["train", "source", "art", "market", "bodysculpt"].includes(id)) return LifeOps[id](actor, params);
      return DowntimeOps.perform(actor, id, params);
    },
    /** A character's projects under way (Maker work, repairs): { id, kind, label, dv, minutes, done, check }. */
    projects: (actor) => ProjectOps.list(actor),
    /** Put downtime into a project: "check" (to the halfway check), "all", or minutes. */
    workOnProject: (actor, id, minutes = "all") => ProjectOps.work(actor, id, minutes),
    /** A week of salvaging: { location, category ("any" or a category) }. The era: salvageEra(). */
    salvage: (actor, params = {}) => SalvageOps.trip(actor, params),
    /** The era the salvage tables are for: "2045" or "2070". */
    salvageEra: () => SalvageOps.era(),
    /** What a character's salvaging trips found, still to pick out: { id, category, worth, spent }. */
    hauls: (actor) => SalvageOps.hauls(actor),
    /** Take Tech Materials of a tier out of a haul. */
    haulMaterials: (actor, haulId, tier, count = 1) => SalvageOps.takeMaterials(actor, haulId, tier, count),
    /** Take an item (a uuid) out of a haul, Destroyed. */
    haulItem: (actor, haulId, uuid) => SalvageOps.takeItem(actor, haulId, uuid),
    /** A Tech strips gear for Tech Materials: picks { itemId: how many }, the tier, how many units. */
    stripForParts: (actor, picks, tier, count = 1) => SalvageOps.strip(actor, picks, tier, count),
    /** Drop an item where the character stands (an Item Piles pile when it's on). */
    drop: (actor, itemId) => MaintOps.dropItem(actor, actor.items.get(itemId)),
    /** Open Neon At Home's settings for an item (GM). */
    configureItem: (item) => ItemConfig.open(item),
    /** Open Patchwork, the city's social feed, on this client (posting as that character's account when given one). */
    patchwork: (actor = null, options = {}) => SocialApp.open({ ...options, actor }),
    /**
     * Patchwork, for macros and other modules. Rules that stop a call become warnings.
     * state(): the whole record (accounts, posts, feeds, subs, topics, friends, drafts); rules(): the GM's numbers.
     * show(userIds?, { view, post }) (GM): open it on players' screens.
     * createAccount(actor, { handle, bio, avatar }), createNpc({ handle, name, followers, contact }) (GM).
     * post(accountId, { text, image, topic, faction }), reply(accountId, postId, text), push(actor, postId): the traction roll.
     * saveFeed({ id?, name, blurb, img, price, dv }) (GM), subscribe(actor, feedId), unsubscribe(actor, feedId).
     * news({ feed, headline, text, image, breaking, byline }) (GM): publish a story now.
     * report(source, { headline, text, image }) (GM): a story as the module writes them, held on the News Desk unless
     *   the GM publishes those straight away; `source` is one of the switches in the Rules ("gig", "chase", "viral"...).
     * topic(name) / topic("", id) (GM): add or drop a trending topic. friend(fromAccountId, toAccountId).
     */
    social: {
      state: () => SocialOps.state,
      rules: () => SocialOps.rules,
      show: (userIds = null, options = {}) => HomeSocket.emit("openPatchwork", options, userIds ?? game.users.filter((u) => u.active && !u.isGM).map((u) => u.id)),
      createAccount: (actor, data) => guarded(() => SocialOps.createAccount(actor, data)),
      createNpc: (data) => guarded(() => SocialOps.createNpc(data)),
      post: (accountId, data) => guarded(() => SocialOps.post(accountId, data)),
      reply: (accountId, postId, text) => guarded(() => SocialOps.reply(accountId, postId, text)),
      push: (actor, postId, options) => guarded(() => SocialOps.push(actor, postId, options)),
      publish: (actor, postId, options) => guarded(() => SocialOps.publish(actor, postId, options)),
      pushNpc: (postId, base) => guarded(() => SocialOps.pushNpc(postId, base)),
      setTraction: (postId, tier) => guarded(() => SocialOps.setTraction(postId, tier)),
      saveFeed: (data) => guarded(() => SocialOps.saveFeed(data)),
      subscribe: (actor, feedId, options) => guarded(() => SocialOps.subscribe(actor, feedId, options)),
      unsubscribe: (actor, feedId) => guarded(() => SocialOps.unsubscribe(actor, feedId)),
      news: (story) => guarded(() => SocialOps.news(story)),
      report: (source, story) => SocialOps.report(source, story),
      topic: (name, removeId = "") => guarded(() => SocialOps.topic(name, removeId)),
      friend: (fromId, toId) => guarded(() => SocialOps.friend(fromId, toId))
    },
    /**
     * Trace & Heat (quick netrunning), for macros and other modules. GM calls; rules that stop a call become warnings.
     * open(): the GM's tracker. add(actor, { owner, severity: minor|major|hostile | amount, what, job }), set(actor, ownerId, n),
     * wipe(actor, ownerId, job), rename(ownerId, name), merge(fromId, intoId), bands(actor): [{ owner, name, band }],
     * state(): the whole record. countdown(actor, { title, minutes, hidden }), clearCountdown(actor).
     * terminal({ name, org, grade: street|standard|corporate|black, username, password, tty }): a Night City Messenger terminal at that lock.
     */
    heat: {
      open: (options = {}) => HeatApp.open(options),
      state: () => HeatOps.state,
      bands: (actor) => HeatOps.bands(actor),
      add: (actor, o) => guarded(() => HeatOps.add(actor, o)),
      set: (actor, ownerId, n) => guarded(() => HeatOps.set(actor, ownerId, n)),
      wipe: (actor, ownerId, job) => guarded(() => HeatOps.wipe(actor, ownerId, job)),
      rename: (ownerId, name) => guarded(() => HeatOps.rename(ownerId, name)),
      merge: (fromId, intoId) => guarded(() => HeatOps.merge(fromId, intoId)),
      countdown: (actor, o) => guarded(() => MessengerBridge.countdown(actor, o)),
      clearCountdown: (actor) => guarded(() => MessengerBridge.clearCountdown(actor)),
      terminal: (o) => guarded(() => MessengerBridge.createTerminal(o))
    },
    apps: { HomeApp, ItemConfig, RulesConfig, DiveApp, SocialApp, HeatApp }
  };

  Compat.loadTemplates([`${TEMPLATE_PATH}/shell.hbs`, ...features().map((f) => f.template)]);
});

Hooks.once("ready", () => {
  // Templates of features registered after init (by other modules) still need loading.
  Compat.loadTemplates(features().map((f) => f.template));
  HomeSocket.init();
  HomeOps.init();
  PatientOps.init();
  PilesOps.init();
  BoardOps.init();
  CacheOps.init();
  HeldOps.init();
  PortalOps.init();
  ProgramOps.init();
  SocialOps.init();
  SocialNews.init();
  // (only the GM opens windows on someone else's screen)
  HomeSocket.on("openPatchwork", ({ view, post }, sender) => sender?.isGM && SocialApp.open({ view, post }));
  HomeSocket.on("openHome", ({ tab }, sender) => sender?.isGM && (tab === "biomonitor" ? BiomonitorApp.open() : HomeApp.open(null, { tab })));
  if (game.user.isGM && game.system.id !== SYSTEM_ID) ui.notifications.warn(L("NEONHOME.Error.WrongSystem", { system: game.system.title }));
});

/* ------------------------------------------ */
/*  Keep the window and the armor effect current */
/* ------------------------------------------ */

Hooks.on(`${MODULE_ID}.rulesChanged`, () => HomeApp.refresh());

const pending = new Map();
/** Re-sync the armor-fit and encumbrance effects once a burst of changes settles. */
function queueEffectSync(actor) {
  if (!actor || actor.type !== "character" || !actor.isOwner) return;
  clearTimeout(pending.get(actor.id));
  pending.set(actor.id, setTimeout(async () => {
    pending.delete(actor.id);
    try {
      await HomeOps.syncLoadoutEffect(actor);
      await HomeOps.syncEncumbrance(actor);
    } catch (err) {
      console.warn(`${MODULE_ID} | effect sync failed for ${actor.name}`, err);
    }
  }, 250));
}

const limbsPending = new Map();
/**
 * The lead GM keeps offline cyberlimbs' Dismembered injuries in step with the cyberware, whoever
 * changed it (a player uninstalling an EMP'd arm takes its injury with it).
 */
function queueLimbSync(actor) {
  if (!actor || actor.type !== "character" || !HomeOps.isLeadGM) return;
  clearTimeout(limbsPending.get(actor.id));
  limbsPending.set(actor.id, setTimeout(async () => {
    limbsPending.delete(actor.id);
    try {
      await HomeOps.syncCyberLimbs(actor);
    } catch (err) {
      console.warn(`${MODULE_ID} | cyberlimb sync failed for ${actor.name}`, err);
    }
  }, 300));
}

/** Whoever changed a character's chrome or deck keeps their Cybersuite's deck and built-in quickhacks in step. */
const suitePending = new Map();
function queueSuiteSync(actor) {
  if (!actor?.isOwner || Settings.get("deckTab") === false) return;
  clearTimeout(suitePending.get(actor.id));
  suitePending.set(actor.id, setTimeout(async () => {
    suitePending.delete(actor.id);
    try {
      await DeckOps.syncSuite(actor);
    } catch (err) {
      console.warn(`${MODULE_ID} | Cybersuite sync failed for ${actor.name}`, err);
    }
  }, 300));
}
Hooks.on("updateActor", (actor, changes, options, userId) => {
  if (userId === game.user.id && changes?.system?.installedItems) queueSuiteSync(actor);
});

const onItem = (item, userId) => {
  HomeApp.refreshFor(item);
  if (!(item.parent instanceof Actor)) return;
  if (userId === game.user.id) queueEffectSync(item.parent);
  if (item.type === "cyberware" || item.getFlag?.(MODULE_ID, "cyberLimb")) queueLimbSync(item.parent);
  if (userId === game.user.id && (item.type === "cyberware" || item.type === "cyberdeck")) queueSuiteSync(item.parent);
};
Hooks.on("createItem", (item, options, userId) => onItem(item, userId));
Hooks.on("updateItem", (item, changes, options, userId) => onItem(item, userId));
Hooks.on("deleteItem", (item, options, userId) => onItem(item, userId));

// The GM brings everyone up to date when the rules change, and once at the start.
const syncAll = () => {
  if (!HomeOps.isLeadGM) return;
  for (const actor of game.actors) {
    if (actor.type !== "character") continue;
    queueEffectSync(actor);
    queueLimbSync(actor);
    queueSuiteSync(actor);
  }
};
Hooks.on(`${MODULE_ID}.rulesChanged`, syncAll);
Hooks.once("ready", async () => {
  if (HomeOps.isLeadGM) {
    try {
      await HomeOps.repairEffects();
    } catch (err) {
      console.warn(`${MODULE_ID} | effect repair failed`, err);
    }
  }
  syncAll();
});

/**
 * Safety net: an effect carrying Neon At Home's MOVE change (or its statuses), however it's made
 * (token HUD, Condition Lab, a macro), gets CPR's bookkeeping so the character sheet can read it.
 */
Hooks.on("preCreateActiveEffect", (effect, data, options, userId) => {
  if (userId !== game.user.id) return;
  if (!HomeOps._carriesOurChange(effect) || !CPR.needsEffectFlags(effect)) return;
  effect.updateSource({ [`flags.${SYSTEM_ID}.changes`]: CPR.effectFlags(effect.changes, effect.flags?.[SYSTEM_ID]?.changes) });
});

/**
 * Encumbrance on MOVE (an ActiveEffect change in CUSTOM mode whose value names the level). It runs
 * after other effects (priority 100), so cyberlegs and the like count before it's halved.
 */
Hooks.on("applyActiveEffect", (actor, change) => {
  if (change.key !== "system.stats.move.value") return;
  const level = { [`${MODULE_ID}.half`]: "half", [`${MODULE_ID}.one`]: "one" }[change.value];
  if (!level) return;
  const move = Number(foundry.utils.getProperty(actor, change.key)) || 0;
  foundry.utils.setProperty(actor, change.key, encumberedMove(move, level));
});

/**
 * Carry slots are a hard limit everywhere, including the Cyberpunk RED sheet's equip toggle: a
 * change that would carry something past them is stopped with the pop-up (the GM can go ahead).
 * Neon At Home's own writes are checked before they're made and marked so.
 */
Hooks.on("preUpdateItem", (item, changes, options, userId) => {
  if (options?.[MODULE_ID]?.[CHECKED] || userId !== game.user.id) return;
  const actor = item.parent;
  if (!(actor instanceof Actor) || actor.type !== "character") return;
  const equipped = foundry.utils.getProperty(changes, "system.equipped");
  if (equipped === undefined || equipped === item.system.equipped || equipped === "owned") return;
  // A lost arm or hand: not enough hands left to hold it (the GM can equip it anyway).
  if (equipped === "equipped") {
    const check = HomeOps.holdCheck(actor, item);
    if (check) {
      HomeOps.holdPopup(actor, item, check).then((override) => {
        if (override) item.update(changes, { ...options, [MODULE_ID]: { [CHECKED]: true } });
      });
      return false;
    }
  }
  // Destroyed (or EMP'd) armor can't be worn until it works again.
  if (equipped === "equipped" && item.type === "armor" && !game.user.isGM) {
    const state = HomeOps.offlineState(actor, item.id);
    if (state) {
      ui.notifications.warn(L(`NEONHOME.Condition.Blocked.${state}`, { item: item.name }));
      return false;
    }
  }
  const mode = Settings.get("enforceCarry");
  if (mode === "off") return;
  const change = item.toObject();
  change._id = item.id;
  foundry.utils.setProperty(change, "system.equipped", equipped);
  const { worse, after } = HomeOps.carryCheck(actor, change);
  if (!worse) return;
  if (mode === "warn") {
    ui.notifications.warn(L("NEONHOME.Loadout.OverSlots", { used: after.carry.used, capacity: after.carry.capacity }));
    return;
  }
  HomeOps.carryPopup(actor, { name: item.name, id: item.id }, after).then((override) => {
    if (override) item.update(changes, { ...options, [MODULE_ID]: { [CHECKED]: true } });
  });
  return false;
});

const arrivals = new Map();
/**
 * Things arriving on a character (bought, looted, dropped on the sheet) aren't refused, but warned
 * about: once per burst, when it settles. Cyberware is created loose and installed by a later update
 * (a Full Body Conversion brings dozens), so any change to the character meanwhile restarts the wait.
 */
function queueArrivalCheck(actor, item = null, before = null) {
  const waiting = arrivals.get(actor.uuid);
  if (!item && !waiting) return;
  clearTimeout(waiting?.timer);
  const ids = [...(waiting?.ids ?? []), ...(item && before === null ? [item.id] : [])];
  // a stack that took in more of the same: how many it had
  const grown = new Map(waiting?.grown ?? []);
  if (item && before !== null && !grown.has(item.id)) grown.set(item.id, before);
  const timer = setTimeout(() => {
    arrivals.delete(actor.uuid);
    const { worse, after, items } = HomeOps.arrivedCheck(actor, ids, grown);
    if (!worse) return;
    const last = items.at(-1);
    HomeOps.carryPopup(actor, { name: last.name, id: last.id }, after, { arriving: true, count: items.length });
  }, 500);
  arrivals.set(actor.uuid, { ids, grown, timer });
}
Hooks.on("createItem", (item, options, userId) => {
  if (options?.[MODULE_ID]?.[CHECKED] || userId !== game.user.id) return;
  const actor = item.parent;
  if (!(actor instanceof Actor) || actor.type !== "character" || Settings.get("enforceCarry") === "off") return;
  queueArrivalCheck(actor, item);
});
Hooks.on("updateItem", (item) => {
  if (item.parent instanceof Actor) queueArrivalCheck(item.parent);
});
Hooks.on("updateActor", (actor) => queueArrivalCheck(actor));

/**
 * A Relic 2.0 that has woken: no Humanity Loss, and EMP stays what its bearer started with. The numbers are put
 * back inside the update itself (the update still goes through), and the bearer's players are told.
 */
Hooks.on("preUpdateActor", (actor, changes, options) => {
  if (actor.type !== "character") return;
  let held = false;
  try {
    held = RelicOps.guard(actor, changes, options);
  } catch (err) {
    console.warn(`${MODULE_ID} | Relic guard failed for ${actor.name}`, err);
  }
  if (held) {
    ChatMessage.create({
      content: HomeOps._card("fa-solid fa-memory", L("NEONHOME.Relic.NoLoss", { name: esc(actor.name) })),
      whisper: HomeOps._owners(actor),
      speaker: ChatMessage.getSpeaker({ actor })
    }).catch((err) => console.warn(`${MODULE_ID} | Relic card failed`, err));
  }
});

/** Humanity before an update, passed along to every client with the update. */
Hooks.on("preUpdateActor", (actor, changes, options) => {
  if (actor.type !== "character" || options?.[MODULE_ID]?.humanity) return;
  if (!foundry.utils.hasProperty(changes, "system.derivedStats.humanity.value")) return;
  options[MODULE_ID] = { ...(options[MODULE_ID] ?? {}), before: CPR.humanity(actor).value };
});

Hooks.on("updateActor", (actor, changes, options) => {
  HomeApp.refreshFor(actor);
  if (foundry.utils.hasProperty(changes, "system.installedItems")) queueLimbSync(actor);
  const before = options?.[MODULE_ID]?.before;
  if (before === undefined || options[MODULE_ID]?.humanity || !HomeOps.isLeadGM) return;
  HomeOps.onHumanityChanged(actor, before).catch((err) => console.warn(`${MODULE_ID} | Humanity follow-up failed for ${actor.name}`, err));
});

/* ------------------------------------------ */
/*  Offline cyberware doesn't work            */
/* ------------------------------------------ */

/**
 * Cyberpunk RED has no hook before a roll, so the sheet's roll buttons are caught first (capture
 * phase): rolling with gear that doesn't work (EMP'd, Destroyed, Destroyed Beyond Repair, or
 * installed in something that is) is stopped.
 */
function guardOfflineRolls(sheet, element) {
  const actor = sheet.actor ?? sheet.document;
  // the window element outlives its renders, so once is enough
  if (actor?.type !== "character" || element.dataset.nahOffline) return;
  element.dataset.nahOffline = "1";
  element.addEventListener("click", (ev) => {
    const roll = ev.target?.closest?.(".rollable, [data-action='roll'], [data-roll-type]");
    const id = roll?.closest("[data-item-id]")?.dataset.itemId ?? roll?.dataset.itemId;
    const item = id ? actor.items.get(id) : null;
    if (!item || item.type === "skill") return;
    const state = HomeOps.offlineState(actor, id);
    if (!state) return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    ui.notifications.warn(L(`NEONHOME.Condition.Blocked.${state}`, { item: item.name }));
  }, true);
}
Hooks.on("renderActorSheetV2", (sheet, element) => guardOfflineRolls(sheet, element));

/* ------------------------------------------ */
/*  Breaking Your Stuff                       */
/* ------------------------------------------ */

/**
 * Natural 1s with poorly maintained gear. Every roll Cyberpunk RED makes with an item (attacks,
 * cyberdeck actions, item macros) goes through the item's confirmRoll before it's rolled, so the
 * roll is watched from there.
 */
Hooks.once("ready", () => {
  let proto = CONFIG.Item?.documentClass?.prototype;
  while (proto && !Object.prototype.hasOwnProperty.call(proto, "confirmRoll")) proto = Object.getPrototypeOf(proto);
  if (!proto || proto.confirmRoll?.[`${MODULE_ID}Watched`]) return;
  const original = proto.confirmRoll;
  const watched = async function (cprRoll, ...rest) {
    const out = await original.call(this, cprRoll, ...rest);
    const item = this;
    if (out && typeof out.roll === "function" && item?.type !== "skill") {
      const roll = out.roll;
      out.roll = async function (...args) {
        const result = await roll.apply(this, args);
        MaintOps.onItemRoll(item, this).catch((err) => console.warn(`${MODULE_ID} | fumble check failed`, err));
        return result;
      };
    }
    return out;
  };
  watched[`${MODULE_ID}Watched`] = true;
  proto.confirmRoll = watched;
});

/** A lost arm or hand drops what it held; an item picked up from a pile gets its attachments back. */
Hooks.on("createItem", (item, options, userId) => {
  const actor = item.parent;
  if (!(actor instanceof Actor)) return;
  if (item.type === "criticalInjury" && HomeOps.isLeadGM) {
    MaintOps.onInjury(actor, item).catch((err) => console.warn(`${MODULE_ID} | dropping held items failed`, err));
  }
  if (userId === game.user.id && (item.getFlag(MODULE_ID, "dropTree") || item.getFlag(MODULE_ID, "dropped"))) {
    MaintOps.restoreDropped(item).catch((err) => console.warn(`${MODULE_ID} | restoring ${item.name}'s attachments failed`, err));
  }
});

// A pile Neon At Home made goes once what was dropped in it is picked up.
Hooks.on("deleteItem", (item) => {
  if (!HomeOps.isLeadGM || !item.parent?.isToken) return;
  MaintOps.clearPile(item.parent).catch((err) => console.warn(`${MODULE_ID} | clearing an empty pile failed`, err));
});

let expiry = null;
Hooks.on("updateWorldTime", () => {
  if (!HomeOps.isLeadGM) return;
  clearTimeout(expiry);
  expiry = setTimeout(() => {
    MaintOps.expireMalfunctions().catch((err) => console.warn(`${MODULE_ID} | malfunction expiry failed`, err));
    DiveOps.expire().catch((err) => console.warn(`${MODULE_ID} | Black ICE effect expiry failed`, err));
    DowntimeOps.expireDoses().catch((err) => console.warn(`${MODULE_ID} | Immunosuppressant expiry failed`, err));
  }, 500);
});

/**
 * Neon Hub's Rent Day starts a new maintenance month for the characters living by that calendar
 * (or its month counter, without calendars). Every client keeps track of where Neon Hub's months
 * stand; when one moves on, the lead GM posts who has gear to maintain.
 */
let rentWatch = null;
const watchRent = () => {
  clearTimeout(rentWatch);
  rentWatch = setTimeout(() => {
    MaintOps.onHubChange().catch((err) => console.warn(`${MODULE_ID} | following Neon Hub's Rent Day failed`, err));
    // Everyone's Maintenance tab shows the new month and the days to Rent Day.
    if (HomeApp.instance?.tab === "maintenance") HomeApp.refresh();
  }, 750);
};
Hooks.on(`${NEON_HUB_ID}.calendarChanged`, watchRent);
Hooks.on(`${NEON_HUB_ID}.lifestyleChanged`, watchRent);
// Neon Hub's lifestyle era sets the salvage tables (unless the GM picked an era)
Hooks.on(`${NEON_HUB_ID}.lifestyleEraChanged`, () => HomeApp.refresh());
// a Headquarters bought a room or a Deep Dive Suite tier: the Maker panels and the rigs on offer change
Hooks.on(`${NEON_HUB_ID}.hqChanged`, () => {
  HomeApp.refresh();
  if (DiveApp.instance?.rendered) DiveApp.instance.render();
});
Hooks.once("ready", () => MaintOps.primeRent());

/**
 * Downtime starts (a Neon Hub call, or the GM's switch): the players taking part get a card to open
 * their home, where the stash, the workbench and the garage are.
 */
async function announceDowntime(label, actors) {
  const owners = [...new Set(actors.flatMap((a) => HomeOps._owners(a)))];
  const names = actors.map((a) => esc(a.name)).join(", ");
  await ChatMessage.create({
    content: HomeOps._card("fa-solid fa-mug-hot", `${L("NEONHOME.Downtime.Started", { label: esc(label || L("NEONHOME.Downtime.Title")), names })}`
      + `<p class="nah-card-actions"><button type="button" data-nah-home="downtime"><i class="fa-solid fa-house-chimney-window"></i> ${esc(L("NEONHOME.Downtime.GoHome"))}</button></p>`),
    speaker: { alias: L("NEONHOME.Title") },
    whisper: owners,
    flags: { [MODULE_ID]: { homeCard: true } }
  });
}
// Neon Combat Manager changed a security device (switched, reprogrammed, taken): the Deep Dive shows it.
Hooks.on(`${NCM_ID}.fxChanged`, () => HomeApp.refresh());
Hooks.on(`${NEON_HUB_ID}.downtimeStarted`, (call) => {
  if (!HomeOps.isLeadGM) return;
  const actors = (call?.participants ?? []).map((uuid) => fromUuidSync(uuid)).filter((a) => a?.type === "character");
  if (actors.length) announceDowntime(call.label, actors).catch((err) => console.warn(`${MODULE_ID} | downtime card failed`, err));
});
Hooks.on(`${MODULE_ID}.downtimeSwitched`, (on) => {
  if (!on || !HomeOps.isLeadGM) return;
  const actors = MaintOps.players();
  if (actors.length) announceDowntime("", actors).catch((err) => console.warn(`${MODULE_ID} | downtime card failed`, err));
});
for (const hook of [`${NEON_HUB_ID}.downtimeChanged`, `${NEON_HUB_ID}.downtimeStarted`, `${NEON_HUB_ID}.downtimeCompleted`, `${NEON_HUB_ID}.downtimeCancelled`, `${NEON_HUB_ID}.downtimeSpent`, `${NEON_HUB_ID}.downtimeRefunded`]) {
  Hooks.on(hook, () => HomeApp.refresh());
}

/** The "open your home" button on downtime cards. */
function bindHomeCard(message, html) {
  if (!message.getFlag?.(MODULE_ID, "homeCard") || html.dataset.nahHome) return;
  html.dataset.nahHome = "1";
  for (const button of html.querySelectorAll("[data-nah-home]")) {
    button.addEventListener("click", (ev) => {
      ev.preventDefault();
      HomeApp.open(null, { tab: button.dataset.nahHome });
    });
  }
}
Hooks.on("renderChatMessageHTML", bindHomeCard);

/** The GM's buttons on a Relic's weekly card: roll the week as it was, or as a restful one. */
function bindRelicCard(message, html) {
  if (html.dataset.nahRelic) return;
  const buttons = html.querySelectorAll("[data-nah-relic]");
  if (!buttons.length) return;
  html.dataset.nahRelic = "1";
  for (const button of buttons) {
    if (!game.user.isGM || message.getFlag?.(MODULE_ID, "relicDone")) {
      button.disabled = true;
      continue;
    }
    button.addEventListener("click", (ev) => {
      ev.preventDefault();
      for (const b of buttons) b.disabled = true;
      HomeOps.run(async () => {
        const actor = await fromUuid(button.dataset.actor);
        if (!actor) return null;
        await message.setFlag?.(MODULE_ID, "relicDone", true);
        return RelicOps.week(actor, { restful: button.dataset.nahRelic === "restful" });
      });
    });
  }
}
Hooks.on("renderChatMessageHTML", bindRelicCard);

// A week on the calendar (or the clock) with an engram awake: the lead GM is asked to roll it.
let relicWatch = null;
const watchRelic = () => {
  if (!HomeOps.isLeadGM) return;
  clearTimeout(relicWatch);
  relicWatch = setTimeout(() => RelicOps.weeksCheck().catch((err) => console.warn(`${MODULE_ID} | Relic weeks failed`, err)), 900);
};
Hooks.on(`${NEON_HUB_ID}.calendarChanged`, watchRelic);
Hooks.on("updateWorldTime", watchRelic);
Hooks.once("ready", watchRelic);
Hooks.on("updateActor", (actor, changes) => {
  if (foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.${RELIC_FLAG}`)) watchRelic();
});
// A stash follows its character to whoever plays them.
Hooks.on("updateActor", (actor, changes) => {
  if (changes.ownership) HomeOps.syncStashOwners(actor).catch((err) => console.warn(`${MODULE_ID} | ${actor.name}'s stash kept its old owners`, err));
});
Hooks.once("ready", async () => {
  if (!HomeOps.isLeadGM) return;
  for (const a of game.actors.filter((x) => x.type === "character")) await HomeOps.syncStashOwners(a).catch((err) => console.warn(`${MODULE_ID} | ${a.name}'s stash kept its old owners`, err));
});
/** The buttons on a Dark Urge's weekly card: roll the itch, or give in. They work until that week is settled. */
function bindUrgeCard(message, html) {
  const buttons = html.querySelectorAll("[data-nah-urge]");
  if (!buttons.length || html.dataset.nahUrge) return;
  html.dataset.nahUrge = "1";
  for (const button of buttons) {
    const actor = fromUuidSync(button.dataset.actor);
    const mark = Number(button.dataset.mark);
    if (!actor?.isOwner || UrgeOps.state(actor)?.at?.day !== mark) {
      button.disabled = true;
      continue;
    }
    button.addEventListener("click", async (ev) => {
      ev.preventDefault();
      for (const b of buttons) b.disabled = true;
      await HomeOps.run(() => UrgeOps.week(actor, { giveIn: button.dataset.nahUrge === "giveIn", mark, event: ev }));
      // the roll was cancelled, or the week's still open: the card still works
      const open = UrgeOps.state(actor)?.at?.day === mark;
      for (const b of buttons) b.disabled = !open;
    });
  }
}
Hooks.on("renderChatMessageHTML", bindUrgeCard);

// A week on the calendar (or the clock) for a Dark Urge: the lead GM's client posts the card. Checked again
// when one is settled, for whoever has more than one week behind them.
let urgeWatch = null;
const watchUrge = () => {
  if (!HomeOps.isLeadGM) return;
  clearTimeout(urgeWatch);
  urgeWatch = setTimeout(() => UrgeOps.weeksCheck().catch((err) => console.warn(`${MODULE_ID} | Dark Urge weeks failed`, err)), 900);
};
Hooks.on(`${NEON_HUB_ID}.calendarChanged`, watchUrge);
Hooks.on("updateWorldTime", watchUrge);
Hooks.once("ready", watchUrge);
Hooks.on("updateActor", (actor, changes) => {
  if (foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.${URGE_FLAG}`)) watchUrge();
});
// The chip comes out, or goes in: what Stability took from the body follows.
for (const hook of ["updateItem", "deleteItem"]) {
  Hooks.on(hook, (item, a, b, userId) => {
    const user = hook === "deleteItem" ? b : userId;
    if (user !== game.user.id || item.type !== "cyberware" || !(item.parent instanceof Actor) || !item.parent.getFlag?.(MODULE_ID, "relic")) return;
    RelicOps.syncEffect(item.parent).catch((err) => console.warn(`${MODULE_ID} | Relic effect failed`, err));
  });
}

/** A fight on a Bulletin Board: the attacker's damage button on a hit, the GM's on the damage rolled. */
function bindBoardCard(message, html) {
  const hit = message.getFlag?.(MODULE_ID, BOARD_HIT);
  const dmg = message.getFlag?.(MODULE_ID, BOARD_DAMAGE);
  if ((!hit && !dmg) || html.dataset.nahBoard) return;
  html.dataset.nahBoard = "1";
  for (const button of html.querySelectorAll("[data-nah-board]")) {
    const mine = button.dataset.nahBoard === "damage" ? !!hit && !hit.done && (game.user.isGM || !!fromUuidSync(hit.attacker)?.isOwner) : !!dmg && !dmg.done && game.user.isGM;
    if (!mine) {
      button.disabled = true;
      continue;
    }
    button.addEventListener("click", (ev) => {
      ev.preventDefault();
      button.disabled = true;
      HomeOps.run(() => (button.dataset.nahBoard === "damage" ? BoardOps.damage(message) : BoardOps.apply(message)));
    });
  }
}
Hooks.on("renderChatMessageHTML", bindBoardCard);

/**
 * A fight with a Watcher: the runner's damage button on their hit, the GM's on damage rolled (or
 * an Effect) on a Watcher, and the GM's on a Watcher's Attacker that hit a runner.
 */
function bindWatchCard(message, html) {
  const hit = message.getFlag?.(MODULE_ID, WATCH_HIT);
  const dmg = message.getFlag?.(MODULE_ID, WATCH_DAMAGE);
  const strike = message.getFlag?.(MODULE_ID, WATCH_STRIKE);
  if ((!hit && !dmg && !strike) || html.dataset.nahWatch) return;
  html.dataset.nahWatch = "1";
  for (const button of html.querySelectorAll("[data-nah-watch]")) {
    const what = button.dataset.nahWatch;
    const mine = what === "damage" ? !!hit && !hit.done && (game.user.isGM || !!fromUuidSync(hit.attacker)?.isOwner)
      : what === "apply" ? !!dmg && !dmg.done && game.user.isGM
        : !!strike && !strike.done && game.user.isGM;
    if (!mine) {
      button.disabled = true;
      continue;
    }
    button.addEventListener("click", (ev) => {
      ev.preventDefault();
      button.disabled = true;
      HomeOps.run(() => (what === "damage" ? DiveOps.damageWatcher(message) : what === "apply" ? DiveOps.applyToWatcher(message) : DiveOps.applyStrike(message)));
    });
  }
}
Hooks.on("renderChatMessageHTML", bindWatchCard);

/** The GM's buttons on malfunction cards. */
function bindMalfunctionCard(message, html) {
  const data = message.getFlag?.(MODULE_ID, "malfunction");
  if (!data || html.dataset.nahMalf) return;
  html.dataset.nahMalf = "1";
  for (const button of html.querySelectorAll("[data-nah-malf]")) {
    if (!game.user.isGM || data.done) {
      button.disabled = true;
      if (!game.user.isGM) button.hidden = true;
      continue;
    }
    button.addEventListener("click", (ev) => {
      ev.preventDefault();
      button.disabled = true;
      HomeOps.run(() => MaintOps.cardAction(message));
    });
  }
}
Hooks.on("renderChatMessageHTML", bindMalfunctionCard);

/* ------------------------------------------ */
/*  Entry points                              */
/* ------------------------------------------ */

/** The character of the token the user has selected, when they can manage it (as the Spend IP macro picks). */
const selectedCharacter = () => {
  const actor = globalThis.canvas?.tokens?.controlled?.[0]?.actor;
  return actor?.type === "character" && HomeStore.canManage(actor) ? actor.baseActor ?? actor : null;
};
const selectedCharacters = () => (globalThis.canvas?.tokens?.controlled ?? []).map((t) => t.actor).filter((a) => a?.type === "character").map((a) => a.baseActor ?? a);
/** Run an API call; a rule that stops it becomes a warning instead of an error in the console. */
const guarded = async (fn) => {
  try {
    return await fn();
  } catch (err) {
    if (!(err instanceof RuleBlock)) throw err;
    ui.notifications.warn(err.message);
    return null;
  }
};
const homeForActor = (actor) => actor?.type === "character" && !isVehicleActor(actor) && HomeStore.canManage(actor);
const configForItem = (item) => game.user.isGM && !["skill", "role", "criticalInjury", "netarch"].includes(item?.type);

/**
 * The character sheet's header buttons, by the "Character sheet buttons" setting: none (the
 * default: each window is a macro in the Macros compendium instead), Home only, or all of them.
 */
function sheetButtons(actor) {
  const mode = Settings.get("sheetButtons") ?? "none";
  if (mode === "none") return [];
  const list = [{ key: "Open", label: "NEONHOME.Short", icon: "fa-solid fa-house-chimney-window", open: () => HomeApp.open(actor) }];
  if (mode === "home") return list;
  list.push({ key: "Bio", label: "NEONHOME.Bio.Short", icon: "fa-solid fa-heart-pulse", open: () => BiomonitorApp.open(actor) });
  if (Settings.get("perks") !== false) list.push({ key: "Perks", label: "NEONHOME.Perks.Short", icon: "fa-solid fa-diagram-project", open: () => PerksApp.open(actor) });
  if (Settings.get("spendIp") !== false) list.push({ key: "Ip", label: "NEONHOME.IP.Short", icon: "fa-solid fa-angles-up", open: () => SpendIPApp.open(actor) });
  return list;
}

// In the sheet's header menu (the three dots), in the order listed.
Hooks.on("getHeaderControlsActorSheetV2", (sheet, controls) => {
  if (!homeForActor(sheet.document)) return;
  controls.unshift(...sheetButtons(sheet.document).map((b) => ({ label: b.label, icon: b.icon, action: `neonHome${b.key}`, onClick: b.open })));
});
Hooks.on("getHeaderControlsItemSheetV2", (sheet, controls) => {
  if (!configForItem(sheet.document)) return;
  controls.unshift({ label: "NEONHOME.Short", icon: "fa-solid fa-house-chimney-window", action: "neonHomeConfig", onClick: () => ItemConfig.open(sheet.document) });
});

Hooks.on("renderActorDirectory", (app, html) => {
  if (!HomeStore.characters().length) return;
  const actions = html.querySelector(".header-actions");
  if (!actions || actions.querySelector(".neon-home-open")) return;
  const button = (cls, icon, label, open) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = cls;
    btn.innerHTML = `<i class="${icon}"></i> ${esc(L(label))}`;
    btn.addEventListener("click", (ev) => {
      ev.preventDefault();
      open();
    });
    actions.appendChild(btn);
  };
  button("neon-home-open", "fa-solid fa-house-chimney-window", "NEONHOME.Short", () => HomeApp.open());
  button("neon-home-bio", "fa-solid fa-heart-pulse", "NEONHOME.Bio.Short", () => BiomonitorApp.open());
  if (Settings.get("perks") !== false) button("neon-home-perks", "fa-solid fa-diagram-project", "NEONHOME.Perks.Short", () => PerksApp.open());
  if (Settings.get("spendIp") !== false) button("neon-home-ip", "fa-solid fa-angles-up", "NEONHOME.IP.Short", () => SpendIPApp.open(selectedCharacter()));
  if (Settings.get("deckTab") !== false && game.user.isGM) button("neon-home-dive", "fa-solid fa-network-wired", "NEONHOME.Dive.Short", () => DiveApp.open());
  if (SocialOps.on) button("neon-home-patchwork", "fa-solid fa-seedling", "NEONHOME.Social.Short", () => SocialApp.open());
  if (HeatOps.on && game.user.isGM) button("neon-home-heat", "fa-solid fa-fire", "NEONHOME.Heat.Short", () => HeatApp.open());
});

/** A home button in the left toolbar's Token Controls. */
Hooks.on("getSceneControlButtons", (controls) => {
  const tool = { name: "neonHome", title: "NEONHOME.Title", icon: "fa-solid fa-house-chimney-window", button: true, visible: true };
  const patchworkTool = { name: "neonPatchwork", title: "NEONHOME.Social.Title", icon: "fa-solid fa-seedling", button: true, visible: true };
  const token = controls.tokens;
  if (!token) return;
  token.tools.neonHome = { ...tool, order: Object.keys(token.tools).length, onChange: () => HomeApp.open() };
  if (SocialOps.on) token.tools.neonPatchwork = { ...patchworkTool, order: Object.keys(token.tools).length, onChange: () => SocialApp.open() };
});

// With no scene on the canvas Foundry ignores tool clicks.
Hooks.on("renderSceneControls", (app, html) => {
  if (canvas?.ready) return;
  for (const [name, open] of [["neonHome", () => HomeApp.open()], ["neonPatchwork", () => SocialApp.open()]]) {
    const button = html.querySelector(`[data-tool="${name}"]`);
    if (!button || button.dataset.neonHome) continue;
    button.dataset.neonHome = "1";
    button.addEventListener("click", (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      open();
    });
  }
});

/* ------------------------------------------ */
/*  Patchwork                                 */
/* ------------------------------------------ */

Hooks.on(`${MODULE_ID}.socialChanged`, () => {
  SocialApp.refresh();
  if (!SocialOps.on) SocialApp.instance?.close();
});

/* ------------------------------------------ */
/*  Trace & Heat, and Night City Messenger    */
/* ------------------------------------------ */

// the GM's tracker and a character's bands (on the Cyberdeck tab) follow the record
Hooks.on(`${MODULE_ID}.heatChanged`, () => {
  HeatApp.refresh();
  if (!HeatOps.on) HeatApp.instance?.close();
  HomeApp.refresh();
});
// the trace feed (the GM's client) and the terminals' heat command (everyone's), once the Messenger's API is up
Hooks.once(`${NC_MESSENGER}.apiReady`, () => MessengerBridge.start());
Hooks.once("ready", () => MessengerBridge.start());

// Night City Messenger: an "Open in Patchwork" button under the mail Patchwork sent.
const patchworkMail = () => SocialMsg.buttons((messageId) => SocialOps.state.mail[messageId] ?? null, (post) => SocialApp.open({ post }), L("NEONHOME.Social.Mail.Open"));
Hooks.once(`${NC_MESSENGER}.apiReady`, () => patchworkMail());
Hooks.once("ready", () => patchworkMail());

/**
 * A pushed Patch is two messages. Everyone's has Patchwork's notice to the poster ("Your Patch is
 * trending"), shown to their players only; the roll against the DVs and, for a Patch that went
 * viral, the "+1 Reputation" button are whispered to the GM. (Before 1.35.4 it was one message,
 * with the GM's part taken out here: those cards still work.)
 */
function bindSocialCard(message, html) {
  const flag = message.getFlag?.(MODULE_ID, SOCIAL_PUSH);
  if (!flag || html.dataset.nahSocial) return;
  const ours = !!message.author?.isGM;
  html.dataset.nahSocial = "1";
  const mine = !game.user.isGM && !!fromUuidSync(flag.actor ?? SocialOps.state.accounts[flag.account]?.actor ?? "")?.isOwner;
  if (!mine) for (const el of html.querySelectorAll("[data-nah-social-you]")) el.remove();
  if (!game.user.isGM || !ours) for (const el of html.querySelectorAll("[data-nah-social-gm]")) el.remove();
  for (const button of html.querySelectorAll("[data-nah-social]")) {
    if (!game.user.isGM || !ours) {
      button.remove();
      continue;
    }
    if (flag.given) {
      button.disabled = true;
      continue;
    }
    button.addEventListener("click", (ev) => {
      ev.preventDefault();
      button.disabled = true;
      HomeOps.run(() => SocialOps.grantReputation(message));
    });
  }
}
Hooks.on("renderChatMessageHTML", bindSocialCard);

/* ------------------------------------------ */
/*  Perks                                     */
/* ------------------------------------------ */

/**
 * Each owned perk is an Active Effect on the character: kept in step when what it depends on
 * changes (STATs and HP for capped boosts; Skills, Roles, Lifestyle and gear for requirements),
 * by one client per character (an active player who owns them, else the GM).
 */
const PERK_ITEMS = ["skill", "role", "cyberware", "weapon", "armor", "gear"];
Hooks.on("updateActor", (actor, changes) => {
  if (Settings.get("perks") === false || actor.type !== "character") return;
  const touched = foundry.utils.hasProperty(changes, "system.stats") || foundry.utils.hasProperty(changes, "system.derivedStats.hp")
    || foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.perks`) || foundry.utils.hasProperty(changes, "system.lifestyle");
  if (touched) PerkOps.later(actor);
});
for (const hook of ["createItem", "updateItem", "deleteItem"]) {
  Hooks.on(hook, (item) => {
    if (Settings.get("perks") === false || !PERK_ITEMS.includes(item.type)) return;
    const actor = item.parent;
    if (actor instanceof Actor && actor.type === "character" && PerkOps.record(actor).owned.length) PerkOps.later(actor);
  });
}
// A perk switched back on from the sheet while a requirement isn't met goes back off; the Perk
// Tree shows a perk switched on or off from the sheet.
Hooks.on("updateActiveEffect", (effect, changes) => {
  if (Settings.get("perks") === false || !effect.getFlag?.(MODULE_ID, PERK_EFFECT)) return;
  const actor = effect.parent;
  if (!(actor instanceof Actor)) return;
  PerksApp._refreshFor(actor);
  if (changes.disabled === false) PerkOps.later(actor);
});
for (const hook of ["createActiveEffect", "deleteActiveEffect"]) {
  Hooks.on(hook, (effect) => {
    if (effect.getFlag?.(MODULE_ID, PERK_EFFECT) && effect.parent instanceof Actor) PerksApp._refreshFor(effect.parent);
  });
}
Hooks.on(`${NEON_HUB_ID}.lifestyleChanged`, () => {
  if (Settings.get("perks") === false) return;
  for (const a of game.actors.filter((x) => x.type === "character" && PerkOps.record(x).owned.length)) PerkOps.later(a);
});
Hooks.once("ready", () => {
  if (Settings.get("perks") === false) return;
  for (const a of game.actors.filter((x) => x.type === "character" && PerkOps.record(x).owned.length)) PerkOps.later(a);
});

/* ------------------------------------------ */
/*  Deep Dive                                 */
/* ------------------------------------------ */

// The GM's Architect shows every runner under: it follows them all, and the architectures.
Hooks.on("updateActor", (actor, changes) => {
  if (!foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.${DIVE_FLAG}`) && !foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.-=${DIVE_FLAG}`)) return;
  if (DiveApp.instance?.rendered && DiveApp.instance.actor?.id !== actor.id) DiveApp.instance.render();
});
for (const hook of ["createItem", "updateItem", "deleteItem"]) {
  Hooks.on(hook, (item) => {
    if (item.type === "netarch" && !item.parent && DiveApp.instance?.rendered) DiveApp.instance.render();
  });
}
// The Control Nodes kept on an architecture changed (kept at a Jack Out, taken over, taken back): said to everyone, Neon Combat Manager too.
Hooks.on("updateItem", (item, changes) => {
  if (item.type !== "netarch" || item.parent) return;
  if (foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.${HELD_FLAG}`) || foundry.utils.hasProperty(changes, `flags.${MODULE_ID}.-=${HELD_FLAG}`)) Hooks.callAll(`${MODULE_ID}.heldChanged`, { arch: item.uuid });
});

// In combat, a diving netrunner's Turn comes round: their NET Actions back (and Burnout past the rig's safe
// time). These are the fight's 3-second Rounds: each counts as a Dive Round of safe time, and costs no downtime.
Hooks.on("updateCombat", (combat, changes) => {
  if (!HomeOps.isLeadGM || !("turn" in changes || "round" in changes)) return;
  const actor = combat.combatant?.actor;
  if (!actor || !DiveOps.dive(actor)) return;
  DiveOps.newTurn(actor, { live: true }).catch((err) => console.warn(`${MODULE_ID} | a new NET Turn for ${actor.name} failed`, err));
});

/* ------------------------------------------ */
/*  Maximum Humanity (2070)                   */
/* ------------------------------------------ */

// 2070's corrections to Maximum Humanity follow the chrome installed and the lifestyle
const maxHumPending = new Map();
const queueMaxHumanity = (actor) => {
  // one client per character, as for perks: two writing it at once would each add a line to the ledger
  if (!(actor instanceof Actor) || actor.type !== "character" || !actor.isOwner || !PerkOps.leads(actor)) return;
  clearTimeout(maxHumPending.get(actor.id));
  maxHumPending.set(actor.id, setTimeout(() => {
    maxHumPending.delete(actor.id);
    LifeOps.syncMaxHumanity(actor).catch((err) => console.warn(`${MODULE_ID} | Maximum Humanity sync failed for ${actor.name}`, err));
  }, 400));
};
for (const hook of ["createItem", "updateItem", "deleteItem"]) {
  Hooks.on(hook, (item) => {
    // An Operating System or Enhancement going in or out changes its piece too (it can count as Borgware).
    if (item.type === "cyberware" || (item.type === "itemUpgrade" && item.system?.type === "cyberware") || item.flags?.[NEON_HUB_ID]?.lifestyle) queueMaxHumanity(item.parent);
  });
}
Hooks.on(`${NEON_HUB_ID}.lifestyleChanged`, () => {
  for (const a of game.actors.filter((x) => x.type === "character")) queueMaxHumanity(a);
});
