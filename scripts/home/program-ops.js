import { CPR } from "../cpr.js";
import { MODULE_ID } from "../constants.js";
import { HomeSocket } from "../socket.js";
import { RuleBlock } from "./rule-block.js";
import { CacheOps, NC_MESSENGER } from "./cache-ops.js";
import { programSpec, programPrice, messengerEntry, takesTrigger, PART3_REF } from "../data/quicknet.js";
import { makerJob } from "../data/downtime.js";
import { fabricationNeeds } from "../data/materials.js";
import { RANK_MAKER } from "../data/drugs.js";
import { normalizeRules } from "../data/heat.js";
import { Settings } from "../settings.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const esc = (s) => Handlebars.escapeExpression(String(s ?? ""));

/** Item flag: a shard carrying a program the module wrote. */
export const PROGRAM_FLAG = "shardProgram";

/**
 * Shard programs (Core Rules, Chapter 10, Part 3 "Programs & Malware"), written by a Netrunner the
 * way any Program is made (Chapter 04, "Rank 5+, building"): Fabricate at the Maker DV and time for
 * its price, the halfway check TECH + Electronics/Security Tech. The finished program is a shard in
 * the maker's gear; with Night City Messenger running, the GM's client makes it one of its data
 * shards with the program as its entry. The maker's roll is the DV it carries.
 */
export const ProgramOps = {
  init() {
    HomeSocket.register("programShard", (payload, user) => this._gmMessenger(payload, user));
  },

  /**
   * The project a program is (for ProjectOps.start): the program picked, checked, at its price.
   * @param {object} p - { program: key, trigger, action, at, holds, carries, admin, lasting, disguise, cover; custom: name, text, runs, category }
   */
  project(actor, p) {
    const spec = programSpec(p.program, p);
    if (!spec) throw new RuleBlock(L("NEONHOME.ShardProgram.Pick"));
    const price = programPrice(spec);
    const job = makerJob(price);
    return {
      kind: "fabricate",
      label: L("NEONHOME.ShardProgram.Label", { name: spec.name }),
      img: "icons/svg/circuit.svg",
      skill: RANK_MAKER.net.skill,
      stat: RANK_MAKER.net.stat,
      ability: "",
      dv: job.dv,
      minutes: job.minutes,
      data: { program: spec, need: fabricationNeeds(price), domain: "net" }
    };
  },

  /** The heat a "running hot" trigger fires at: the tracker's line. */
  get heatAt() {
    return normalizeRules({ hot: Settings.get("heatHot") }).hot;
  },

  /** What the shard says, in its description (and the Messenger entry's body). */
  describe(spec, total, maker) {
    const p = (label, value) => `<p><b>${esc(label)}:</b> ${esc(value)}</p>`;
    const dv = Number(total) > 0 ? Math.round(Number(total)) : null;
    let out = `<p><strong>${esc(spec.name)}</strong> &middot; ${esc(L(`NEONHOME.ShardProgram.Kind.${spec.kind}`))}</p><p>${esc(spec.line)}</p>`;
    out += p(L("NEONHOME.ShardProgram.RunsOn"), L(`NEONHOME.ShardProgram.Runs.${spec.customRuns ? `custom.${spec.customRuns}` : spec.runs}`));
    if (spec.trigger) out += p(L("NEONHOME.ShardProgram.Trigger"), L(`NEONHOME.ShardProgram.TriggerKind.${spec.trigger}`) + (spec.action ? ` (${L(`NEONHOME.ShardProgram.Action.${spec.action}`)})` : "") + (spec.at ? ` (${spec.at})` : "") + (spec.trigger === "hot" ? ` (${this.heatAt})` : ""));
    if (spec.holds) out += p(L("NEONHOME.ShardProgram.Holds"), L(`NEONHOME.ShardProgram.Hold.${spec.holds}`));
    if (spec.carries) out += p(L("NEONHOME.ShardProgram.Carries"), L(`NEONHOME.ShardProgram.Carry.${spec.carries}`));
    if (spec.admin || spec.lasting) out += p(L("NEONHOME.ShardProgram.Built"), [spec.admin && L("NEONHOME.ShardProgram.Admin"), spec.lasting && L("NEONHOME.ShardProgram.Lasting")].filter(Boolean).join(", "));
    if (spec.disguise) out += p(L("NEONHOME.ShardProgram.Disguise"), L("NEONHOME.ShardProgram.DisguiseAs", { cover: spec.cover, as: L(`NEONHOME.ShardProgram.Cover.${spec.disguise}`) }));
    out += p(L("NEONHOME.ShardProgram.MakerRoll"), dv ? L("NEONHOME.ShardProgram.MakerRollIs", { n: dv }) : L("NEONHOME.ShardProgram.MakerRollNone"));
    out += `<p><em>${esc(L("NEONHOME.ShardProgram.Rules", { ref: PART3_REF }))}</em></p>`;
    if (maker) out += p(L("NEONHOME.ShardProgram.Maker"), maker);
    return out;
  },

  /**
   * The finished program: a shard in the maker's gear (always a gear item with the program written
   * in its description and the module's flag), made one of Night City Messenger's data shards by
   * the GM's client when the Messenger runs.
   * @returns {Promise<Item|null>}
   */
  async makeShard(actor, spec, total = null) {
    const date = CacheOps.date(actor);
    const dv = Number(total) > 0 ? Math.round(Number(total)) : null;
    const data = {
      name: L("NEONHOME.ShardProgram.ItemName", { name: spec.name }),
      type: "gear",
      img: "icons/svg/circuit.svg",
      system: { description: { value: this.describe(spec, dv, actor.name) }, price: { market: programPrice(spec) }, amount: 1, equipped: "owned", concealable: { concealable: true, isConcealed: false } },
      flags: { [MODULE_ID]: { [PROGRAM_FLAG]: { ...spec, total: dv, maker: actor.name, made: date, messenger: false } } }
    };
    const item = await CPR.give(actor, data, { [MODULE_ID]: { checked: true } });
    if (!item || !game.modules.get(NC_MESSENGER)?.active) return item;
    try {
      const payload = { item: item.uuid };
      if (game.user.isGM) await this._gmMessenger(payload, game.user);
      else await HomeSocket.request("programShard", payload);
    } catch (err) {
      console.warn(`${MODULE_ID} | the program shard is made, but Night City Messenger didn't take it (it stays a plain item)`, err);
      ui.notifications.warn(L("NEONHOME.ShardProgram.NotInMessenger", { item: item.name }));
    }
    return item;
  },

  /** The GM's client: make the maker's shard a Messenger data shard, with the program as its entry. */
  async _gmMessenger({ item: uuid } = {}, user = null) {
    const item = await Promise.resolve(fromUuid(uuid)).catch(() => null);
    const spec = item?.flags?.[MODULE_ID]?.[PROGRAM_FLAG];
    if (!item || !spec) throw new RuleBlock(L("NEONHOME.Error.NotFound"));
    if (user && !user.isGM && !item.parent?.testUserPermission?.(user, "OWNER")) throw new RuleBlock(L("NEONHOME.Error.NotFound"));
    if (spec.messenger) return true;
    const entry = messengerEntry(spec, { total: spec.total, heatAt: this.heatAt });
    if (!entry) return false;
    const ok = await CacheOps._toMessenger(item, {
      subject: entry.subject,
      body: item.system?.description?.value ?? "",
      from: spec.maker ?? "",
      source: L("NEONHOME.ShardProgram.Source", { name: spec.maker ?? "" }),
      date: spec.made ?? "",
      contentType: entry.contentType,
      contentData: entry.contentData
    });
    if (ok) await item.update({ [`flags.${MODULE_ID}.${PROGRAM_FLAG}.messenger`]: true });
    return ok;
  },

  takesTrigger
};
