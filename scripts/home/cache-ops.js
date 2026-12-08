import { MODULE_ID, NEON_HUB_ID } from "../constants.js";
import { Settings } from "../settings.js";
import { HomeSocket } from "../socket.js";
import { HomeOps, RuleBlock } from "./ops.js";
import { DiveOps, DIVE_FLAG } from "./dive-ops.js";
import { PAYDATA, paydataFor, floorOf, normalizeArch } from "../data/netarch.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const esc = (s) => Handlebars.escapeExpression(String(s ?? ""));
const now = () => Number(game.time?.worldTime) || 0;
const plain = (s) => String(s ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

/** Night City Messenger (christinophrappuccino): its module id, and the compendium of this module's Deep Dive tables. */
export const NC_MESSENGER = "night-city-messenger";
export const DIVE_TABLES_PACK = `${MODULE_ID}.dive-tables`;
/** RollTable flag: the module's Paydata table (the compendium's, or a world copy of it). */
export const PAYDATA_FLAG = "paydata";

/**
 * Data Caches (The Wider NET; a floor of an architecture): cracked with Eye-Dee, a cache gives up
 * the datashard the GM put in it, or one rolled on the Paydata table, once. What a cache has given
 * up is kept on its architecture (not on the dive), so the next runner finds it open; the GM
 * resets it. The item is the GM's to write, and so is the shard (Night City Messenger makes a data
 * shard on the GM's client only): the runner's client asks the GM's.
 */
export const CacheOps = {
  init() {
    HomeSocket.register("diveCache", (payload, user) => this._gmOpen(payload, user));
  },

  /* ---------------------------------------- */
  /*  The Paydata table                       */
  /* ---------------------------------------- */

  /**
   * The RollTable a cache rolls on: the one the world setting names, else a world table that is a
   * copy of the module's, else the module's own in its compendium. Null when none can be read (the
   * roll is then made on the same six rows, kept in the module).
   */
  async table() {
    const pick = String(Settings.get("paydataTable") ?? "").trim();
    if (pick) {
      const t = await Promise.resolve(fromUuid(pick)).catch(() => null) ?? game.tables?.get?.(pick) ?? game.tables?.getName?.(pick) ?? null;
      if (t?.results) return t;
      console.warn(`${MODULE_ID} | the Paydata table set in the settings (${pick}) isn't a RollTable here: the module's own is rolled`);
    }
    const world = game.tables?.find?.((t) => t.getFlag?.(MODULE_ID, PAYDATA_FLAG)) ?? null;
    if (world) return world;
    try {
      const docs = await game.packs?.get?.(DIVE_TABLES_PACK)?.getDocuments?.();
      return docs?.find?.((t) => t.getFlag?.(MODULE_ID, PAYDATA_FLAG)) ?? docs?.[0] ?? null;
    } catch (err) {
      console.warn(`${MODULE_ID} | couldn't read the Paydata table from the compendium`, err);
      return null;
    }
  },

  /** A Paydata row of the module's own, as a result: its name, what it is, what it's worth. */
  _row(key) {
    const row = PAYDATA.find((p) => p.key === key) ?? PAYDATA[0];
    return { key: row.key, name: L(`NEONHOME.Dive.Paydata.${row.key}.name`), what: L(`NEONHOME.Dive.Paydata.${row.key}.what`), worth: row.worth };
  },

  /**
   * What a table's result says, as it's written now (the GM may have reworded the module's rows, or
   * be using a table of their own): the name is what's in bold, else its first sentence; a figure
   * in eb is its worth; the rest is what it is. A row of the module's that says nothing of one of
   * those keeps the module's.
   */
  _read(result) {
    const key = result?.flags?.[MODULE_ID]?.[PAYDATA_FLAG];
    const own = PAYDATA.some((p) => p.key === key) ? this._row(key) : null;
    // v13 keeps a result's wording in name + description; v12 in text
    const html = String(result?.description || result?.text || "");
    const bold = /<(strong|b)>(.*?)<\/\1>/i.exec(html);
    const title = plain(result?.name) || (bold ? plain(bold[2]) : "");
    let body = plain(bold ? html.replace(bold[0], "") : html).replace(/^[\s.:]+/, "");
    const eb = /(\d[\d,.]*)\s*eb\b/i.exec(body) ?? /(\d[\d,.]*)\s*eb\b/i.exec(title);
    const worth = eb ? Number(eb[1].replace(/[^\d]/g, "")) || null : null;
    // the sentence that only prices it isn't part of what it is
    body = body.split(/(?<=[.!?])\s+/).filter((sentence) => !(eb && sentence.includes(eb[0]) && /^(worth|valued?)\b/i.test(sentence))).join(" ").trim();
    const name = (title || body.split(/[.:(]/)[0].trim()).slice(0, 80);
    const what = title ? body : body.slice(name.length).replace(/^[\s.:]+/, "");
    return {
      key: own?.key ?? "",
      name: name || own?.name || L("NEONHOME.Dive.Paydata.unknown"),
      what: what || own?.what || "",
      worth: worth ?? own?.worth ?? null
    };
  },

  /**
   * Roll the Paydata table in chat, the die shown: the table's own draw (its chat card carries the
   * roll); with no table to read, 1d6 on the module's rows.
   * @returns {Promise<{name, what, worth, key, roll: number}>}
   */
  async rollPaydata(actor) {
    const table = await this.table();
    const speaker = ChatMessage.getSpeaker({ actor });
    if (table && typeof table.draw === "function") {
      try {
        const drawn = await table.draw({ displayChat: true, rollMode: "publicroll", messageData: { speaker } });
        const result = drawn?.results?.[0];
        if (result) return { ...this._read(result), roll: drawn.roll?.total ?? null, table: table.name };
      } catch (err) {
        console.warn(`${MODULE_ID} | the Paydata table couldn't be drawn from: rolled on the module's rows`, err);
      }
    }
    const roll = await new Roll("1d6").evaluate();
    const row = this._row(paydataFor(roll.total).key);
    await roll.toMessage({ speaker, flavor: L("NEONHOME.Dive.Paydata.flavor", { name: row.name }) });
    return { ...row, roll: roll.total, table: "" };
  },

  /* ---------------------------------------- */
  /*  Datashards                              */
  /* ---------------------------------------- */

  /** Today, as a shard is stamped: the day on the runner's Neon Hub calendar, else the real one. */
  date(actor) {
    try {
      const hub = game.modules.get(NEON_HUB_ID);
      const list = (hub?.active ? hub.api?.listCalendars?.() : null) ?? [];
      if (list.length) {
        const owners = game.users?.filter?.((u) => !u.isGM && actor?.testUserPermission?.(u, "OWNER"))?.map?.((u) => u.id) ?? [];
        const c = list.find((x) => (x.players ?? []).some((p) => owners.includes(p))) ?? list[0];
        if (c?.year) return `${c.year}-${String(c.month).padStart(2, "0")}-${String(c.day).padStart(2, "0")}`;
      }
    } catch {
      // the real date will do
    }
    return new Date().toISOString().slice(0, 10);
  },

  /**
   * GM: a datashard in a character's gear. Always a gear item with what it holds written in its
   * description (and its rough worth as its price); with Night City Messenger running it is made
   * one of its data shards too, with the same text as the shard's one entry.
   * @param {object} o - { name, what, worth: eb or null, source: where it came from, date, from: who signs the entry, paydata: its key }
   * @returns {Promise<Item|null>}
   */
  async makeShard(actor, { name, what = "", worth = null, source = "", date = null, from = "", paydata = "", arch = "", floor = "" } = {}) {
    const day = date ?? this.date(actor);
    const price = worth === null || worth === undefined ? L("NEONHOME.Dive.Shard.WorthUnknown") : L("NEONHOME.Dive.Shard.WorthEb", { eb: Number(worth).toLocaleString("en-US") });
    const body = `<p><strong>${esc(name)}</strong></p>`
      + (what ? `<p>${esc(what)}</p>` : "")
      + `<p>${esc(L("NEONHOME.Dive.Shard.Worth"))}: ${esc(price)}</p>`
      + (source ? `<p>${esc(L("NEONHOME.Dive.Shard.Source"))}: ${esc(source)}</p>` : "")
      + `<p>${esc(L("NEONHOME.Dive.Shard.Date"))}: ${esc(day)}</p>`;
    const title = L("NEONHOME.Dive.Shard.Name", { name });
    const data = {
      name: title,
      type: "gear",
      img: "icons/svg/item-bag.svg",
      system: { description: { value: body }, price: { market: Number(worth) || 0 } },
      flags: { [MODULE_ID]: { datashard: { paydata: String(paydata || ""), name: String(name), worth: worth ?? null, arch: String(arch), floor: String(floor), source: String(source), date: day } } }
    };
    const item = (await actor.createEmbeddedDocuments("Item", [data]))?.[0] ?? null;
    if (item) await this._toMessenger(item, { subject: name, body, from: from || source, source, date: day });
    return item;
  },

  /**
   * Night City Messenger, when it's running: the item becomes one of its data shards (its own
   * convertToDataShard, which files a linked journal and sets its flags), and the text goes in as
   * the shard's entry (its api v2's shards.addEntry, or the older addShardMessage); a program
   * written at the bench goes in with its content type and data (see home/program-ops.js). Without the
   * module, or if it refuses, the item stays the plain gear it is, with its text in its description.
   */
  async _toMessenger(item, { subject, body, from = "", source = "", date = "", contentType = "", contentData = null } = {}) {
    const mod = game.modules.get(NC_MESSENGER);
    if (!mod?.active) return false;
    try {
      const nc = game.nightcity;
      const convert = nc?.messenger?.convertToDataShard;
      if (typeof convert !== "function") return false;
      const made = await convert(item, { metadata: { creator: from || "Unknown", location: source, timestamp: date } });
      if (made?.success === false) return false;
      const entry = { from: from || "UNKNOWN", subject, body };
      // a program: the content its own Workshop would write, as a file (a program has no sender)
      if (contentType && contentData) Object.assign(entry, { contentType, contentData, file: { filename: subject, owner: from } });
      if (typeof mod.api?.v2?.shards?.addEntry === "function") {
        const res = await mod.api.v2.shards.addEntry(item.uuid, entry);
        if (res && res.ok === false) {
          console.warn(`${MODULE_ID} | Night City Messenger didn't write the shard's entry: ${res.error ?? res.code ?? "?"}`);
          return false;
        }
      }
      else if (typeof nc.messenger.addShardMessage === "function") await nc.messenger.addShardMessage(item, entry);
      return true;
    } catch (err) {
      console.warn(`${MODULE_ID} | the datashard is made, but Night City Messenger didn't take it as one of its own`, err);
      return false;
    }
  },

  /* ---------------------------------------- */
  /*  Opening a cache                         */
  /* ---------------------------------------- */

  /** The Data Cache a runner stands on, cracked and with something still in it; null otherwise. */
  ready(actor, dive, arch) {
    const here = floorOf(arch, dive?.at);
    if (here?.kind !== "cache" || !dive.floors?.[here.key]?.eyed || dive.floors[here.key].taken || arch.opened?.[here.key]) return null;
    return here;
  },

  /**
   * Take what a cracked Data Cache holds: the GM's client makes the shard and marks the cache
   * empty. It costs no NET Action (the Eye-Dee did).
   */
  async open(actor) {
    const dive = DiveOps.dive(actor);
    if (!dive) throw new RuleBlock(L("NEONHOME.Dive.NotIn", { name: actor.name }));
    const arch = await DiveOps._arch(dive);
    const here = floorOf(arch, dive.at);
    if (here?.kind !== "cache" || !dive.floors?.[here.key]?.eyed) throw new RuleBlock(L("NEONHOME.Dive.Need.cracked"));
    if (dive.floors[here.key].taken || arch.opened?.[here.key]) throw new RuleBlock(L("NEONHOME.Dive.Need.cacheFull"));
    const payload = { actor: actor.uuid, arch: dive.arch, floor: here.key };
    return game.user.isGM ? this._gmOpen(payload, game.user) : HomeSocket.request("diveCache", payload);
  },

  /** The GM's client: check it again, make the shard, empty the cache. */
  async _gmOpen({ actor: actorUuid, arch: archUuid, floor: key } = {}, user = null) {
    const actor = await fromUuid(actorUuid);
    if (!actor || (user && !user.isGM && !actor.testUserPermission?.(user, "OWNER"))) throw new RuleBlock(L("NEONHOME.Error.NotFound"));
    const dive = DiveOps.dive(actor);
    const item = await Promise.resolve(fromUuid(archUuid)).catch(() => null);
    const arch = DiveOps.arch(item);
    const here = arch ? floorOf(arch, key) : null;
    if (!dive || dive.arch !== archUuid || dive.at !== key || here?.kind !== "cache" || !dive.floors?.[key]?.eyed) throw new RuleBlock(L("NEONHOME.Dive.Need.cracked"));
    if (arch.opened?.[key] || dive.floors[key].taken) throw new RuleBlock(L("NEONHOME.Dive.Need.cacheFull"));
    const cacheName = here.label || L("NEONHOME.Dive.Kind.cache");
    const source = L("NEONHOME.Dive.Shard.From", { arch: arch.name, floor: `${here.depth}${here.branch.toUpperCase()}`, cache: cacheName });
    // what the GM put in it, or the Paydata table
    const placed = here.shard ? await Promise.resolve(fromUuid(here.shard)).catch(() => null) : null;
    let got;
    let verdict;
    if (placed?.documentName === "Item") {
      const data = placed.toObject();
      for (const k of ["_id", "folder", "sort", "ownership"]) delete data[k];
      got = (await actor.createEmbeddedDocuments("Item", [data]))?.[0] ?? null;
      verdict = L("NEONHOME.Dive.Cache.placed", { name: esc(actor.name), cache: esc(cacheName), shard: esc(placed.name) });
    } else {
      const pay = await this.rollPaydata(actor);
      got = await this.makeShard(actor, { name: pay.name, what: pay.what, worth: pay.worth, source, from: arch.name, paydata: pay.key, arch: arch.uuid, floor: key });
      const worth = pay.worth === null ? L("NEONHOME.Dive.Shard.WorthUnknown") : L("NEONHOME.Dive.Shard.WorthEb", { eb: Number(pay.worth).toLocaleString("en-US") });
      verdict = L("NEONHOME.Dive.Cache.rolled", { name: esc(actor.name), cache: esc(cacheName), shard: esc(pay.name), worth: esc(worth), roll: pay.roll ?? "—" });
    }
    if (!got) throw new RuleBlock(L("NEONHOME.Dive.Need.shard"));
    // the cache is empty for everyone, until the GM resets it
    const next = normalizeArch({ ...arch, opened: { ...arch.opened, [key]: { by: actor.name, at: now(), what: got.name } } });
    await DiveOps._write(item, next);
    await actor.update({ [`flags.${MODULE_ID}.${DIVE_FLAG}.floors.${key}.taken`]: true });
    await DiveOps._card(actor, verdict, "fa-solid fa-box-open");
    return { ok: true, name: got.name, id: got.id };
  }
};
