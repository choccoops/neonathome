/**
 * Just enough of Foundry VTT and Cyberpunk RED - CORE to run Neon At Home's window code and render
 * its templates in Node: documents are plain objects with the methods the module calls.
 * Import this before any module script.
 */
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import Handlebars from "handlebars";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..", "..");
const MODULE_ID = "cpr-neon-at-home";
const lang = JSON.parse(readFileSync(path.join(root, "lang", "en.json"), "utf8"));
const lookup = (key) => key.split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), lang);
/** Core and system keys aren't in this module's file: show something readable for them. */
const fallback = (key) => {
  const last = key.split(".").at(-1);
  return key.startsWith("TYPES.") || key.startsWith("CPR.") ? last.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase()) : key;
};
const localize = (key) => (typeof lookup(key) === "string" ? lookup(key) : fallback(key));
const format = (key, data = {}) => localize(key).replace(/{(\w+)}/g, (m, p) => (p in data ? String(data[p]) : m));
export const missingKeys = new Set();
const track = (key) => {
  if (key.startsWith("NEONHOME.") && typeof lookup(key) !== "string") missingKeys.add(key);
  return key;
};

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const getProperty = (obj, p) => p.split(".").reduce((o, k) => (o === null || o === undefined ? undefined : o[k]), obj);
const setProperty = (obj, p, v) => {
  const keys = p.split(".");
  let o = obj;
  for (const k of keys.slice(0, -1)) o = o[k] ??= {};
  o[keys.at(-1)] = v;
};

const isPlain = (v) => !!v && typeof v === "object" && !Array.isArray(v) && [Object.prototype, null].includes(Object.getPrototypeOf(v));
/** As Foundry v13's expandObject: every key with a dot in it is split, however deep it is, in arrays too. */
const expand = (v) => {
  if (Array.isArray(v)) return v.map(expand);
  if (!isPlain(v)) return v;
  const out = {};
  for (const [k, x] of Object.entries(v)) setProperty(out, k, expand(x));
  return out;
};
/** As Foundry v13's applySpecialKeys: what's left of an object that goes in whole. */
const settle = (v) => {
  if (Array.isArray(v)) return v.map(settle);
  if (!isPlain(v)) return v;
  const out = {};
  for (const [k, x] of Object.entries(v)) if (!k.startsWith("-=")) out[k.startsWith("==") ? k.slice(2) : k] = settle(x);
  return out;
};
const merge = (target, changes) => {
  for (const [k, v] of Object.entries(changes)) {
    if (k.startsWith("-=")) {
      if (v !== null) throw new Error("Removing a key using the -= deletion syntax requires the value of that deletion key to be null");
      delete target[k.slice(2)];
    } else if (k.startsWith("==")) target[k.slice(2)] = settle(v);
    else if (isPlain(v) && target[k] && typeof target[k] === "object" && !Array.isArray(target[k])) merge(target[k], v);
    else target[k] = settle(v);
  }
  return target;
};
/**
 * As Document#update in Foundry v13: objects are merged into what's there (a key left out of the new
 * one stays), arrays and everything else replaced, "-=key": null removes and "==key" replaces whole.
 */
export const applyUpdate = (doc, changes) => {
  // a flag read before an update isn't changed by it: the document's flags are made anew
  if (doc.flags) doc.flags = clone(doc.flags);
  return merge(doc, expand(clone(changes)));
};

let idCounter = 0;
export const randomID = () => `id${String(++idCounter).padStart(14, "0")}`;

class Collection extends Map {
  get size() {
    return super.size;
  }
  get contents() {
    return [...this.values()];
  }
  filter(fn) {
    return this.contents.filter(fn);
  }
  find(fn) {
    return this.contents.find(fn);
  }
  map(fn) {
    return this.contents.map(fn);
  }
  some(fn) {
    return this.contents.some(fn);
  }
  [Symbol.iterator]() {
    return this.values();
  }
}

/** Dialogs: tests set the button the "user" clicks; every dialog shown is recorded. */
export const dialogs = {
  next: null,
  shown: [],
  answer(options) {
    this.shown.push(options);
    const a = this.next;
    this.next = null;
    return a;
  }
};

/**
 * Who may write what, as Foundry v13's server has it: a GM anything; a player the documents they own
 * (an item or effect goes by its actor), the messages they wrote, and no world setting or world document.
 */
const LEVELS = { NONE: 0, LIMITED: 1, OBSERVER: 2, OWNER: 3 };
const deny = (action, doc) => {
  throw new Error(`User ${game.user.name} lacks permission to ${action} ${doc.documentName ?? "document"} [${doc.id ?? ""}]`);
};
const mayWrite = (doc, action = "update") => {
  if (!game.user.isGM && !doc.isOwner) deny(action, doc);
};
const gmOnly = (action, documentName) => {
  if (!game.user.isGM) deny(action, { documentName });
};
function permissions(doc) {
  doc.testUserPermission = (user, level = "OWNER") => {
    if (user?.isGM) return true;
    if (doc.parent) return doc.parent.testUserPermission(user, level);
    return (doc.ownership?.[user?.id] ?? doc.ownership?.default ?? 0) >= (LEVELS[level] ?? level);
  };
  let set = null; // (a test may say so outright)
  Object.defineProperty(doc, "isOwner", {
    configurable: true,
    enumerable: false,
    get: () => set ?? doc.testUserPermission(game.user, "OWNER"),
    set: (v) => (set = v)
  });
}

/** uuid -> document */
export const registry = new Map();
const settingsStore = new Map();
const settingScope = new Map();

globalThis.Handlebars = Handlebars;
globalThis.CONST = { ACTIVE_EFFECT_MODES: { CUSTOM: 0, MULTIPLY: 1, ADD: 2, OVERRIDE: 5 } };
globalThis.ui = { notifications: { info() {}, warn() {}, error() {} } };
/** Hooks: registered handlers are kept so tests can call them. */
export const hooks = new Map();
/** Hooks.once handlers, kept apart: callHook doesn't run them. */
export const onceHooks = new Map();
let hookId = 0;
globalThis.Hooks = {
  on(name, fn) {
    if (!hooks.has(name)) hooks.set(name, []);
    fn.hookId = ++hookId;
    hooks.get(name).push(fn);
    return fn.hookId;
  },
  off(name, id) {
    const list = hooks.get(name) ?? [];
    const i = list.findIndex((fn) => fn === id || fn.hookId === id);
    if (i >= 0) list.splice(i, 1);
  },
  once(name, fn) {
    if (!onceHooks.has(name)) onceHooks.set(name, []);
    onceHooks.get(name).push(fn);
  },
  callAll() {}
};
/** Call every handler for a hook; returns false if any did (as Foundry's Hooks.call does). */
export function callHook(name, ...args) {
  let result = true;
  for (const fn of hooks.get(name) ?? []) if (fn(...args) === false) result = false;
  return result;
}
globalThis.Actor = class Actor {};
/** World items (NET Architectures): Item.create puts one in game.items. */
globalThis.Item = {
  async create(data) {
    gmOnly("create", "Item");
    const item = { effects: [], flags: {}, img: "icons/svg/item-bag.svg", ...clone(data) };
    item._id ??= randomID();
    item.id = item._id;
    item.documentName = "Item";
    item.parent = null;
    item.uuid = `Item.${item.id}`;
    item.visible = true;
    item.system ??= {};
    flagMethods(item);
    item.update = async (changes) => (mayWrite(item), applyUpdate(item, changes));
    item.toObject = () => clone({ _id: item._id, name: item.name, type: item.type, img: item.img, system: item.system, flags: item.flags });
    registry.set(item.uuid, item);
    game.items.set(item.id, item);
    return item;
  }
};
globalThis.fromUuidSync = (uuid) => registry.get(uuid) ?? null;
globalThis.fromUuid = async (uuid) => registry.get(uuid) ?? null;
/** Chat messages created, newest last (tests read and clear it). */
export const chat = [];
globalThis.ChatMessage = {
  create: async (data) => {
    const msg = { ...data, flags: data.flags ?? {} };
    msg.getFlag = (scope, key) => msg.flags?.[scope]?.[key];
    // its author and the GMs are the ones who may change it
    msg.documentName = "ChatMessage";
    msg.author = msg.user = game.user;
    Object.defineProperty(msg, "isOwner", { configurable: true, get: () => game.user.isGM || msg.author === game.user });
    msg.setFlag = async (scope, key, value) => (mayWrite(msg), applyUpdate(msg, { flags: { [scope]: { [key]: value } } }));
    chat.push(msg);
    return msg;
  },
  getSpeaker: () => ({}),
  applyRollMode: (data, mode) => {
    data.rollMode = mode;
    return data;
  }
};
/** Dice: Roll results come from dice.next (then 1). */
export const dice = { next: [] };
globalThis.Roll = class Roll {
  constructor(formula) {
    this.formula = formula;
  }

  async evaluate() {
    this.total = dice.next.length ? dice.next.shift() : 1;
    return this;
  }

  /** The roll in chat, dice and all. */
  async toMessage(data = {}) {
    return ChatMessage.create({ ...data, rolls: [this] });
  }
};

/**
 * Foundry v13's ApplicationV2, as far as subclasses can trip over it: these are getters with no
 * setter, so a subclass assigning to one (this.state = ...) throws, as it does in Foundry.
 */
class ApplicationV2 {
  #state = 0;
  #element = null;
  constructor(options = {}) {
    this.options = options;
  }
  get element() { return this.#element; }
  get form() { return null; }
  get id() { return this.options.id; }
  get minimized() { return false; }
  get rendered() { return this.#state === 2; }
  get state() { return this.#state; }
  get classList() { return new Set(); }
  get hasFrame() { return true; }
  get title() { return ""; }
  render() {
    return this;
  }
}
globalThis.foundry = {
  utils: {
    getProperty,
    setProperty,
    hasProperty: (o, p) => getProperty(o, p) !== undefined,
    deepClone: clone,
    duplicate: clone,
    randomID,
    expandObject: (flat) => {
      const out = {};
      for (const [k, v] of Object.entries(flat)) setProperty(out, k, v);
      return out;
    },
    mergeObject: (a, b) => {
      const out = clone(a) ?? {};
      for (const [k, v] of Object.entries(b ?? {})) out[k] = v && typeof v === "object" && !Array.isArray(v) && typeof out[k] === "object" ? { ...out[k], ...v } : v;
      // keep functions (actions) that JSON cloning dropped
      for (const [k, v] of Object.entries(a ?? {})) if (typeof v === "object" && v) for (const [kk, vv] of Object.entries(v)) if (typeof vv === "function") out[k][kk] = vv;
      return out;
    }
  },
  applications: {
    api: { ApplicationV2, HandlebarsApplicationMixin: (Base) => class extends Base {}, DialogV2: { wait: async (o) => dialogs.answer(o), prompt: async (o) => dialogs.answer(o), confirm: async (o) => dialogs.answer(o) } },
    ux: {},
    handlebars: {}
  }
};

globalThis.CONFIG ??= {};
CONFIG.queries ??= {};
const users = [{ id: "gm", name: "GM", isGM: true, active: true }, { id: "p1", name: "Player", isGM: false, active: true }];
globalThis.game = {
  release: { generation: 13 },
  system: { id: "cyberpunk-red-core", title: "Cyberpunk RED - CORE" },
  i18n: {
    lang: "en",
    localize: (k) => localize(track(k)),
    format: (k, d) => format(track(k), d),
    has: (k) => typeof lookup(k) === "string"
  },
  user: users[0],
  users: Object.assign(users, { activeGM: users[0], get: (id) => users.find((u) => u.id === id) }),
  time: { worldTime: 0 },
  modules: new Map([[MODULE_ID, { active: true }]]),
  actors: new Collection(),
  items: new Collection(),
  settings: {
    register(scope, key, data) {
      settingScope.set(key, data.scope);
      if (!settingsStore.has(key)) settingsStore.set(key, clone(data.default));
    },
    registerMenu() {},
    get(scope, key) {
      if (scope === "core" && key === "rollMode") return "publicroll";
      if (!settingsStore.has(key)) throw new Error(`Setting not registered: ${scope}.${key}`);
      return settingsStore.get(key);
    },
    async set(scope, key, value) {
      if (settingScope.get(key) === "world") gmOnly("update", `Setting ${key}`);
      settingsStore.set(key, value);
    }
  }
};

/* ------------------------------------------ */
/*  Documents                                 */
/* ------------------------------------------ */

/** As Foundry v13's Document#getFlag: a scope that isn't core, world, the system or an active module throws. */
function checkScope(scope) {
  if (["core", "world", game.system.id].includes(scope) || game.modules.get(scope)?.active) return;
  throw new Error(`Flag scope "${scope}" is not valid or not currently active`);
}

function flagMethods(doc) {
  doc.getFlag = (scope, key) => {
    checkScope(scope);
    return doc.flags?.[scope]?.[key];
  };
  doc.setFlag = async (scope, key, value) => {
    checkScope(scope);
    mayWrite(doc);
    return applyUpdate(doc, { flags: { [scope]: { [key]: value } } });
  };
  doc.unsetFlag = async (scope, key) => {
    mayWrite(doc);
    delete doc.flags?.[scope]?.[key];
  };
  permissions(doc);
}

/** Where CPR 0.93 keeps (and only looks for) what's installed in an item on the move. */
const treeOf = (item) => item.flags?.[game.system.id]?.cprInstallTree;

export function makeItem(actor, data) {
  const item = { effects: [], flags: {}, img: "icons/svg/item-bag.svg", ...clone(data) };
  item._id ??= randomID();
  item.id = item._id;
  item.documentName = "Item";
  item.parent = actor;
  item.uuid = `${actor.uuid}.Item.${item.id}`;
  item.system ??= {};
  flagMethods(item);
  Object.defineProperty(item.system, "isInstalled", {
    enumerable: false,
    // As CPR's InstallableSchema: in the actor's own list (cyberware in the body) or in another item.
    get: () => !!actor.system?.installedItems?.list?.includes(item.id) || actor.items.some((i) => i.system?.installedItems?.list?.includes(item.id))
  });
  item.toObject = () => {
    const out = clone({ _id: item._id, name: item.name, type: item.type, img: item.img, system: item.system, flags: item.flags, effects: [...item.effects.values()].map(({ getFlag, ...e }) => e) });
    return out;
  };
  item.sheet = { render() {} };
  // Effects on the item, as a collection of documents.
  const effects = new Collection();
  for (const e of item.effects ?? []) {
    const doc = { disabled: false, flags: {}, ...clone(e) };
    doc.id = doc._id ??= randomID();
    doc.getFlag = (scope, key) => {
    checkScope(scope);
    return doc.flags?.[scope]?.[key];
  };
    effects.set(doc.id, doc);
  }
  item.effects = effects;
  item.updateEmbeddedDocuments = async (type, updates) => {
    mayWrite(item);
    for (const u of updates) {
      const { _id, ...changes } = u;
      applyUpdate(item.effects.get(_id), changes);
    }
  };
  item.update = async (changes) => (mayWrite(item), applyUpdate(item, changes));
  // CPR's container mixin, as far as Neon At Home uses it.
  const installed = () => (item.system.installedItems?.list ?? []).map((id) => actor.items.get(id)).filter(Boolean);
  item.availableInstallSlots = () => (item.system.installedItems?.slots ?? 0) - installed().reduce((n, i) => n + (i.system.size ?? 1), 0);
  item.installItems = async (list) => {
    const ii = item.system.installedItems;
    if (!ii?.allowed && ii?.allowed !== undefined) return false;
    const size = list.reduce((n, i) => n + (i.system.size ?? 1), 0);
    if (size > item.availableInstallSlots()) return false;
    for (const i of list) if (!ii.list.includes(i.id)) ii.list.push(i.id);
    return true;
  };
  item.uninstallItems = async (list) => {
    const ids = list.map((i) => i.id);
    item.system.installedItems.list = item.system.installedItems.list.filter((id) => !ids.includes(id));
  };
  item.recursiveGetAllInstalledItems = () => installed().flatMap((i) => [i, ...(i.system.installedItems ? i.recursiveGetAllInstalledItems() : [])]);
  // CPR brings loaded ammo along as an empty stack (the rounds stay in the magazine). Every level's
  // contents are in the system's own flag scope, and nothing installed gives undefined.
  item.createInstalledObjectData = () => {
    const tree = installed().map((i) => {
      const o = i.toObject();
      if (o.type === "ammo") o.system.amount = 0;
      const inner = i.createInstalledObjectData();
      if (inner) setProperty(o, `flags.${game.system.id}.cprInstallTree`, inner);
      return o;
    });
    return tree.length ? tree : undefined;
  };
  // CPR 0.93.2: from the install tree, else from the world's items, stopping on an id that isn't one.
  item.createInstalledItemsOnActor = async (imported = false) => {
    const list = imported ? treeOf(item) : item.system.installedItems.list.map((id) => game.items.get(id).toObject());
    const inner = list.length ? await actor.createEmbeddedDocuments("Item", clone(list), { createInstalled: false }) : [];
    for (const i of inner) if (i.system?.installedItems?.list?.length) await i.createInstalledItemsOnActor(!!treeOf(i));
    if (treeOf(item)) delete item.flags[game.system.id].cprInstallTree;
    item.system.installedItems.list = inner.map((i) => i.id);
  };
  registry.set(item.uuid, item);
  return item;
}

/** Players' view: a non-GM user (tests flip this). */
export function asUser(isGM) {
  game.user = isGM ? users[0] : users[1];
}

/** Do something as the GM (what a test sets up), then go back to who it was. */
export async function asGM(fn) {
  const me = game.user;
  game.user = users[0];
  try {
    return await fn();
  } finally {
    game.user = me;
  }
}

/** With a GM on: a player's request runs its handler as the GM's client would, for the player who sent it. */
export async function withGM(fn) {
  const { HomeSocket } = await import("../../scripts/socket.js");
  const real = HomeSocket.request;
  HomeSocket.request = async (op, payload) => {
    const sender = game.user;
    return asGM(() => HomeSocket.run(op, JSON.parse(JSON.stringify(payload)), sender));
  };
  try {
    return await fn();
  } finally {
    HomeSocket.request = real;
  }
}

export function makeActor(data, items = []) {
  const actor = Object.assign(Object.create(globalThis.Actor.prototype), { flags: {}, img: "icons/svg/mystery-man.svg", system: {}, ...clone(data) });
  actor._id ??= randomID();
  actor.id = actor._id;
  actor.documentName = "Actor";
  actor.uuid = `Actor.${actor.id}`;
  actor.items = new Collection();
  actor.effects = new Collection();
  // the player's, unless a test says whose it is
  actor.ownership ??= { default: 0, p1: 3 };
  actor.apps = {}; // the open windows it's shown in
  flagMethods(actor);
  actor.sheet = { render() {} };
  for (const d of items) {
    const item = makeItem(actor, d);
    actor.items.set(item.id, item);
  }
  actor.update = async (changes) => (mayWrite(actor), applyUpdate(actor, changes));
  actor.updateTrackedArmor = async (loc, id = null) => {
    const key = `currentArmor${loc[0].toUpperCase()}${loc.slice(1)}`;
    setProperty(actor, `system.externalData.${key}.id`, id ?? "");
  };
  actor.canHoldWeapon = () => true;
  // As CPR 0.93.2's CPRActor#createEmbeddedDocuments: its own default options go once any are passed.
  actor.createEmbeddedDocuments = async (type, list, context = { createInstalled: true }) => {
    mayWrite(actor);
    if (type === "ActiveEffect") {
      return list.map((data) => {
        const e = { ...clone(data), id: randomID() };
        e.getFlag = (scope, key) => {
          checkScope(scope);
          return e.flags?.[scope]?.[key];
        };
        e.update = async (c) => (mayWrite(actor), applyUpdate(e, c));
        e.delete = async () => (mayWrite(actor), actor.effects.delete(e.id));
        actor.effects.set(e.id, e);
        return e;
      });
    }
    const created = [];
    // Gear goes onto a stack of the same type and name, whatever its flags: in a container always, on a
    // character while their sheet is open. What comes back for it is its id, not the item.
    const stacked = [];
    const stacks = (actor.type === "container" || Object.keys(actor.apps).length) && !context.CPRsplitStack;
    for (const data of list.filter((i) => !i.system?.core)) {
      const onto = stacks && ["ammo", "clothing", "drug", "gear"].includes(data.type) ? actor.items.find((i) => i.type === data.type && i.name === data.name) : null;
      if (onto) {
        onto.system.amount = (parseInt(onto.system.amount, 10) || 1) + (parseInt(data.system?.amount, 10) || 1);
        stacked.push({ id: onto.id, system: {} });
        continue;
      }
      const { _id, ...rest } = data;
      const item = makeItem(actor, rest);
      actor.items.set(item.id, item);
      created.push(item);
    }
    const handled = new Set();
    if (context.createInstalled) {
      for (const item of created) {
        if (!item.system?.installedItems?.list?.length) continue;
        handled.add(item.id);
        await item.createInstalledItemsOnActor(!!treeOf(item));
      }
    }
    // weapons, armor and clothing get copies of the upgrades their list names, options or not
    for (const item of created) {
      const ids = item.system?.installedItems?.list ?? [];
      if (handled.has(item.id) || !["weapon", "armor", "clothing"].includes(item.type) || !ids.length) continue;
      const sources = treeOf(item)?.length ? treeOf(item) : ids.map((id) => game.items.get(id) ?? actor.items.get(id)).filter(Boolean).map((i) => i.toObject());
      if (!sources.length) continue;
      const copies = await actor.createEmbeddedDocuments("Item", clone(sources), { keepId: false });
      item.system.installedItems.list = copies.map((i) => i.id);
    }
    return created.concat(stacked);
  };
  actor.deleteEmbeddedDocuments = async (type, ids) => {
    mayWrite(actor, "delete");
    if (type === "ActiveEffect") {
      for (const id of ids) actor.effects.delete(id);
      return;
    }
    for (const id of ids) actor.items.delete(id);
    // as CPR: cyberware installed in the body is uninstalled first
    if (actor.system?.installedItems?.list) actor.system.installedItems.list = actor.system.installedItems.list.filter((x) => !ids.includes(x));
    for (const i of actor.items) if (i.system.installedItems?.list) i.system.installedItems.list = i.system.installedItems.list.filter((x) => !ids.includes(x));
  };
  // CPR actors are containers too: cyberware installed in the body
  actor.uninstallItems = async (list) => {
    const ids = list.map((i) => i.id);
    if (actor.system?.installedItems?.list) actor.system.installedItems.list = actor.system.installedItems.list.filter((id) => !ids.includes(id));
  };
  actor.updateEmbeddedDocuments = async (type, updates) => {
    mayWrite(actor);
    const docs = type === "ActiveEffect" ? actor.effects : actor.items;
    for (const u of updates) {
      const { _id, ...changes } = u;
      applyUpdate(docs.get(_id), changes);
    }
  };
  registry.set(actor.uuid, actor);
  game.actors.set(actor.id, actor);
  return actor;
}

/* ------------------------------------------ */
/*  Templates                                 */
/* ------------------------------------------ */

export function loadTemplates() {
  const dir = path.join(root, "templates");
  for (const file of readdirSync(dir)) {
    if (!file.endsWith(".hbs")) continue;
    Handlebars.registerPartial(`modules/${MODULE_ID}/templates/${file}`, readFileSync(path.join(dir, file), "utf8"));
  }
  Handlebars.registerHelper("localize", (key, options) => {
    track(key);
    const hash = options?.hash ?? {};
    return Object.keys(hash).length ? format(key, hash) : localize(key);
  });
  Handlebars.registerHelper("checked", (v) => (v ? "checked" : ""));
  Handlebars.registerHelper("eq", (a, b) => a === b);
}

export function render(file, context) {
  const src = readFileSync(path.join(root, "templates", file), "utf8");
  return Handlebars.compile(src, { strict: false })(context);
}
