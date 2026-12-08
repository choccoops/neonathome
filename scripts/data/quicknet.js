/**
 * Quick netrunning (Cyberpunk: The Unification Era, Core Rules, Chapter 10, Part 3 "Shards,
 * Terminals & Nodes"; a house rule after Night City Messenger): the four lock grades, the shard
 * programs a Netrunner can write (Chapter 04, "Rank 5+, building"), and how each is written as a
 * Night City Messenger entry. Pure: no Foundry calls.
 */

/** Where the rules are. */
export const PART3_REF = "Core Rules, Chapter 10, Part 3";

/* ------------------------------------------ */
/*  Locks                                     */
/* ------------------------------------------ */

/**
 * The four lock grades (Quick Netrunning DVs): a Netrunner's Interface DV, and the DV for anyone
 * else's STAT + Skill roll.
 */
export const LOCKS = {
  street: { iface: 7, skill: 13 },
  standard: { iface: 9, skill: 15 },
  corporate: { iface: 12, skill: 17 },
  black: { iface: 15, skill: 21 }
};

/** The skills a lock takes from someone who isn't jacked in (the book's usual two). */
export const LOCK_SKILLS = ["Electronics/Security Tech", "Cryptography"];

/** Three misses and an account seals for an hour. */
export const LOCKOUT = { tries: 3, ms: 3_600_000 };

/**
 * A Night City Messenger terminal at a lock grade, as its terminals.create takes it (the fields of
 * the GM's terminal editor): one account behind the lock, Interface at the Interface DV and the
 * other skills at the skill DV, three tries and an hour's lockout; the organization is the
 * machine's owner (which is who a Trace on it heats you with).
 * @param {object} o - { name, org, grade, username, password, tty }
 */
export function terminalPreset({ name = "", org = "", grade = "standard", username = "", password = "", tty = true, classification = "" } = {}) {
  const lock = LOCKS[grade] ?? LOCKS.standard;
  const user = String(username || "").trim() || "user";
  const pass = String(password || "").trim();
  const dvs = { Interface: lock.iface };
  for (const s of LOCK_SKILLS) dvs[s] = lock.skill;
  return {
    name: String(name).trim(),
    config: {
      terminalName: String(name).trim(),
      mailboxStyle: tty ? "tty" : "classic",
      metadata: { owner: String(org).trim() || "Unknown", org: String(org).trim(), classification: String(classification) }
    },
    accounts: [{
      username: user,
      displayName: user,
      security: {
        requiresAuth: true,
        allowPassword: !!pass,
        password: pass,
        allowSkillCheck: true,
        authLogic: "any",
        bypassSkills: ["Interface", ...LOCK_SKILLS],
        bypassSkillDCs: dvs,
        bypassDC: lock.iface,
        maxAttempts: LOCKOUT.tries,
        lockoutDuration: LOCKOUT.ms,
        failureMode: "lockout"
      }
    }]
  };
}

/* ------------------------------------------ */
/*  Shard programs                            */
/* ------------------------------------------ */

/** What each kind costs (the user's ruling): a payload Premium, malware Expensive, a network program Very Expensive. */
export const PROGRAM_KINDS = {
  payload: { eb: 100, category: "premium" },
  malware: { eb: 500, category: "expensive" },
  network: { eb: 1000, category: "veryExpensive" }
};

/** A Custom program's Price Categories: whatever the GM gives it. */
export const CUSTOM_CATEGORIES = ["cheap", "everyday", "costly", "premium", "expensive", "veryExpensive", "luxury", "superLuxury"];
const CATEGORY_EB = { cheap: 10, everyday: 20, costly: 50, premium: 100, expensive: 500, veryExpensive: 1000, luxury: 5000, superLuxury: 10000 };

/**
 * The shard programs of Part 3's three tables, in the module's own words. kind: payload (runs once,
 * now), malware (left behind, fires on a trigger) or network (goes into a node); runs: anything,
 * terminal or node. msg: how Night City Messenger runs it: its content type and effect key (an
 * "adjudicate" effect is its GM-rules-it fallback), whether it takes a trigger, and the effect's
 * settings. A Custom program runs wherever its maker meant it to (`runs` picked at the bench).
 */
export const SHARD_PROGRAMS = [
  { key: "icebreaker", kind: "payload", runs: "anything", name: "Icebreaker", line: "Cracks open whatever is locked on the machine or shard you run it on.", msg: { type: "payload", effect: "icebreaker" } },
  { key: "skeletonKey", kind: "payload", runs: "anything", name: "Skeleton Key", line: "Lifts every lockout on the machine, its accounts and its network alike.", msg: { type: "payload", effect: "skeletonKey" } },
  { key: "scanner", kind: "payload", runs: "anything", name: "Scanner", line: "Turns up the accounts nobody listed and the files kept off the network.", msg: { type: "payload", effect: "scanner" } },
  { key: "jammer", kind: "payload", runs: "terminal", name: "Jammer", line: "Kills the machine's uplink; it stays local until someone resets it.", msg: { type: "payload", effect: "jammer" } },
  // Messenger's own Wipe and Corrupt need the files picked when the program is written, which a shard written at the bench can't know: the GM rules on them
  { key: "wipe", kind: "payload", runs: "anything", name: "Wipe", line: "Erases the files you pick; a backup can bring them back.", msg: { type: "payload", effect: "adjudicate" } },
  { key: "corrupt", kind: "payload", runs: "anything", name: "Corrupt", line: "Blacks out the documents you pick; undoing it is DV9 Interface or DV15 Cryptography.", msg: { type: "payload", effect: "adjudicate" } },
  { key: "backdoor", kind: "payload", runs: "terminal", name: "Backdoor", line: "Opens a hidden account for you; an admin one if built that way, gone after a day unless built to last.", msg: { type: "payload", effect: "forgeAccount", backdoor: true } },
  { key: "plant", kind: "malware", runs: "terminal", name: "Plant", line: "Leaves a forged file waiting for the next person who looks.", msg: { type: "malware", effect: "plant" } },
  { key: "keylogger", kind: "malware", runs: "terminal", name: "Keylogger", line: "Catches the next login on the machine and sends you the name and password.", msg: { type: "malware", effect: "keylog", trigger: true } },
  { key: "backdoorMalware", kind: "malware", runs: "terminal", name: "Backdoor (malware)", line: "The Backdoor payload, sleeping until its trigger opens the account.", msg: { type: "malware", effect: "forgeAccount", trigger: true, backdoor: true } },
  { key: "iceTrap", kind: "malware", runs: "terminal", name: "ICE Trap", line: "Arms Black ICE for the next intruder who fumbles a roll on that machine.", msg: { type: "malware", effect: "deployICE", trigger: true } },
  { key: "logicBomb", kind: "malware", runs: "terminal", name: "Logic Bomb", line: "Holds another piece of malware back until its own trigger goes off.", msg: { type: "malware", effect: "logicBomb", trigger: true, inner: true } },
  { key: "worm", kind: "network", runs: "node", name: "Worm", line: "Spreads to another node of the same network every 3 hours, up to 6, and can carry one other network program along.", msg: { type: "malware", effect: "nodeWorm", node: true, params: { every: 3, maxNodes: 6 } } },
  { key: "tap", kind: "network", runs: "node", name: "Tap", line: "Works the Tap action on every node it sits on.", msg: { type: "malware", effect: "nodeTap", node: true } },
  { key: "blackoutBomb", kind: "network", runs: "node", name: "Blackout Bomb", line: "Two hours on, every node it reached goes dark together.", msg: { type: "malware", effect: "nodeBomb", node: true, params: { delay: 2 } } },
  { key: "sniffer", kind: "network", runs: "node", name: "Sniffer", line: "Keeps the next 20 messages through the node for you to come back for.", msg: { type: "malware", effect: "nodeSniffer", node: true, params: { cap: 20 } } },
  { key: "patch", kind: "network", runs: "node", name: "Patch", line: "Scrubs every program off the node.", msg: { type: "malware", effect: "nodePatch", node: true } },
  { key: "custom", kind: "network", runs: "any", name: "Custom", line: "Whatever its maker wrote; the GM rules on it when it goes off.", custom: true, msg: { type: "payload", effect: "adjudicate" } }
];

export const PROGRAM_BY_KEY = new Map(SHARD_PROGRAMS.map((p) => [p.key, p]));

/** The book's four malware triggers, and the Messenger trigger each one is. */
export const TRIGGERS = { login: "onLogin", date: "onDate", action: "onAction", hot: "onHeat" };
/** "The next time someone does a named thing": the things Night City Messenger can wait for. */
export const TRIGGER_ACTIONS = ["unlock", "crack", "exfil", "siphon", "camera"];
/** What a Logic Bomb can hold (the malware whose effect Messenger can fire from inside one). */
export const BOMB_HOLDS = ["keylog", "forgeAccount", "deployICE"];
/** What a Worm can carry along (Messenger's own list). */
export const WORM_CARRIES = ["", "tap", "bomb", "sniffer"];
/** Where a Custom program runs: on the machine now, left behind on a trigger, or in a node. */
export const CUSTOM_RUNS = ["machine", "left", "node"];
/** The harmless files a program can be dressed as (Messenger's cover types). */
export const DISGUISES = ["", "note", "message", "eddies", "dossier"];

const clean = (s, n = 80) => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, n);

/**
 * A program as the maker picked it at the bench, checked: which program, its trigger (malware),
 * what a Logic Bomb holds or a Worm carries, a Backdoor's build, a disguise, and for a Custom
 * program its name, what it does, where it runs and its Price Category.
 * @returns {object|null} null for a program that isn't one of the book's
 */
export function programSpec(key, o = {}) {
  const def = PROGRAM_BY_KEY.get(key);
  if (!def) return null;
  const spec = { key, kind: def.kind, runs: def.runs, name: def.name, line: def.line, eb: PROGRAM_KINDS[def.kind].eb, category: PROGRAM_KINDS[def.kind].category };
  if (def.custom) {
    const category = CUSTOM_CATEGORIES.includes(o.category) ? o.category : "expensive";
    const runs = CUSTOM_RUNS.includes(o.runs) ? o.runs : "machine";
    Object.assign(spec, { category, eb: CATEGORY_EB[category], runs, name: clean(o.name) || def.name, line: clean(o.text, 400) || def.line, customRuns: runs });
  }
  if (takesTrigger(spec)) {
    spec.trigger = TRIGGERS[o.trigger] ? o.trigger : "login";
    if (spec.trigger === "action") spec.action = TRIGGER_ACTIONS.includes(o.action) ? o.action : TRIGGER_ACTIONS[0];
    if (spec.trigger === "date") spec.at = clean(o.at, 40);
  }
  if (def.msg.inner) spec.holds = BOMB_HOLDS.includes(o.holds) ? o.holds : BOMB_HOLDS[0];
  if (def.key === "worm") spec.carries = WORM_CARRIES.includes(o.carries) ? o.carries : "";
  if (def.msg.backdoor) Object.assign(spec, { admin: o.admin === true || o.admin === "1", lasting: o.lasting === true || o.lasting === "1" });
  // a network program can't wear a costume in a node; anything else can
  const disguise = DISGUISES.includes(o.disguise) ? o.disguise : "";
  if (disguise && !isNode(spec)) Object.assign(spec, { disguise, cover: clean(o.cover, 60) || "notes.txt" });
  return spec;
}

/** Whether a program waits on a trigger: the malware Messenger fires from a trigger, and a Custom program left behind. */
export function takesTrigger(spec) {
  const def = PROGRAM_BY_KEY.get(spec?.key);
  if (!def) return false;
  if (def.custom) return spec.customRuns === "left";
  return !!def.msg.trigger;
}

function isNode(spec) {
  const def = PROGRAM_BY_KEY.get(spec?.key);
  return !!def?.msg.node || (def?.custom && spec.customRuns === "node");
}

/** The price of a program, in eb. */
export const programPrice = (spec) => Number(spec?.eb) || 0;

/**
 * The Night City Messenger entry for a program, shaped as its Malware Workshop writes one (a file
 * envelope, the effect key from its program-effect catalog), with the maker's roll as the DV to
 * push it and the DV an Analyze has to beat. A Logic Bomb carries what it holds as its inner
 * effect (Messenger fires that; its Workshop can't author one).
 * @param {object} spec - from programSpec
 * @param {object} o - { total: the maker's roll (null: Messenger's defaults), heatAt: the heat a "running hot" trigger fires at }
 * @returns {{contentType: string, contentData: object, subject: string, from: string, effect: string}}
 */
export function messengerEntry(spec, { total = null, heatAt = 50 } = {}) {
  const def = PROGRAM_BY_KEY.get(spec?.key);
  if (!def) return null;
  const dv = Number(total) > 0 ? Math.round(Number(total)) : null;
  let type = def.msg.type;
  let effect = def.msg.effect;
  let node = !!def.msg.node;
  if (def.custom) {
    if (spec.customRuns === "left") type = "malware";
    if (spec.customRuns === "node") [type, effect, node] = ["malware", "nodeCustom", true];
  }
  const fileName = spec.disguise ? spec.cover : spec.name;
  const disguise = spec.disguise ? { disguised: true, disguiseType: spec.disguise } : { disguised: false };
  const common = {
    name: fileName,
    program: spec.name,
    description: spec.line,
    threat: type === "payload" ? 1 : 3,
    ...disguise,
    ...(dv ? { sniffDV: dv } : {}),
    uploadable: true,
    uploadSkill: "Interface",
    // the push is rolled against the target's DV (Core Rules, Chapter 10), which a program can't know when
    // it's written: no uploadDV here, so Messenger uses its own (9, a Standard lock) and the GM sets a harder
    // machine's on the shard. A miss is a Trace.
    uploadTraceOnFail: true
  };
  let params = { ...(def.msg.params ?? {}) };
  if (def.msg.backdoor) params = { username: "", password: "", admin: !!spec.admin, ttlHours: spec.lasting ? 0 : 24 };
  if (def.key === "worm" && spec.carries) params.carry = spec.carries;
  if (def.custom && node) params = { fireOn: "insert" };
  if (type === "payload") {
    const contentData = {
      ...common,
      effect: { type: effect, duration: 0, ...(Object.keys(params).length ? { params } : {}) },
      requirements: [],
      executeRequire: false,
      executeSkill: "Interface",
      executeDV: 9,
      traceOnFail: false,
      output: []
    };
    return { contentType: "payload", contentData, subject: fileName, from: "", effect };
  }
  const contentData = {
    ...common,
    payloadType: effect === "plant" ? "virus" : effect === "adjudicate" ? "program" : spec.name.toLowerCase(),
    sizeLabel: "",
    deployable: !node,
    honeypot: false,
    deployRequire: false,
    deploySkill: "Interface",
    deployDV: 9,
    iceActorId: null,
    deployed: false,
    deployedBy: null,
    tripped: false,
    ...(effect !== "plant" ? { uploadEffect: effect } : {})
  };
  if (def.msg.inner) params = { inner: { effectType: spec.holds, params: {} } };
  if (Object.keys(params).length && effect !== "plant") contentData.uploadParams = params;
  if (spec.trigger) contentData.uploadTrigger = trigger(spec, heatAt);
  return { contentType: "malware", contentData, subject: fileName, from: "", effect };
}

/** The trigger a piece of malware is left with, in Messenger's shape. */
export function trigger(spec, heatAt = 50) {
  const kind = TRIGGERS[spec?.trigger] ?? "onLogin";
  const t = { kind };
  if (kind === "onAction") t.action = TRIGGER_ACTIONS.includes(spec.action) ? spec.action : TRIGGER_ACTIONS[0];
  if (kind === "onHeat") t.atLeast = Number(heatAt) || 50;
  if (kind === "onDate") {
    const ms = Date.parse(spec.at || "");
    if (Number.isFinite(ms)) t.atMs = ms;
  }
  return t;
}
