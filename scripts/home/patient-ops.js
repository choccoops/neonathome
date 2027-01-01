import { MODULE_ID } from "../constants.js";
import { HomeSocket } from "../socket.js";
import { Compat } from "../compat.js";
import { CPR } from "../cpr.js";
import { HomeOps, RuleBlock } from "./ops.js";
import { Downtime } from "./downtime.js";
import { DowntimeOps, IMMUNO_FLAG } from "./downtime-ops.js";
import { MIN, IMMUNO, THERAPY, treatments } from "../data/downtime.js";
import { BODYSCULPT } from "../data/living.js";

const L = (k, d) => (d ? game.i18n.format(k, d) : game.i18n.localize(k));
const esc = (s) => Handlebars.escapeExpression(String(s ?? ""));

/** The user query (Foundry's own) the GM's client asks a patient's player with. */
export const ASK_QUERY = `${MODULE_ID}.patient`;
/** How long they have to answer, and how long a yes lasts (a repair's: until it's done). */
const ASK_MS = 90_000;
const YES_MS = 15 * 60_000;

/** What can be done to someone else's character or gear. */
const KINDS = ["treat", "therapy", "dose", "sculpt", "repair", "repairArmor", "repairVehicle"];

/**
 * A Medtech's (or a mechanic's) work on a character, or the owner of something repaired. A user who
 * owns the patient does it at once. For anyone else's character the GM's client asks that character's
 * player, or the GM when they aren't on, before anything is spent; what it does then is worked out
 * there from the work itself, never taken from the request.
 *
 * A job is { doctor, patient (uuids), kind, detail (an injury or item id, a THERAPY or BODYSCULPT key) }.
 */
export const PatientOps = {
  /** GM side: what's been agreed to, by whom and for what -> when the yes runs out. */
  _agreed: new Map(),
  /** GM side: the questions still open. */
  _asking: new Map(),

  init() {
    // (these wait on a person, so they don't hold up everyone else's requests)
    HomeSocket.register("patientAsk", (payload, user) => this._gmAsk(payload, user), { queued: false });
    HomeSocket.register("patientApply", (payload, user) => this._gmApply(payload, user), { queued: false });
    CONFIG.queries[ASK_QUERY] = (data) => this._dialog(data);
  },

  /* ---------------------------------------- */
  /*  The doctor's client                     */
  /* ---------------------------------------- */

  /** Before time, eb or a dose is spent: may this be done? Throws a RuleBlock when it may not. */
  async agree(doctor, patient, kind, detail = "") {
    if (!doctor.isOwner) throw new RuleBlock(L("NEONHOME.Error.NoPermission"));
    if (patient.isOwner) return;
    HomeSocket.requireGM();
    ui.notifications.info(L("NEONHOME.Patient.Asking", { patient: patient.name }));
    await HomeSocket.request("patientAsk", { doctor: doctor.uuid, patient: patient.uuid, kind, detail });
  },

  /**
   * Do it. total: what the doctor rolled, for the work that has a Check.
   * @returns {Promise<object>} { ok, n: Humanity moved, rolled, roll: a Roll's data, spentDose }
   */
  async apply(doctor, patient, kind, detail = "", { total = null } = {}) {
    if (patient.isOwner) return this._do({ doctor, patient, kind, detail, total });
    return HomeSocket.request("patientApply", { doctor: doctor.uuid, patient: patient.uuid, kind, detail, total });
  },

  /* ---------------------------------------- */
  /*  The GM's client                         */
  /* ---------------------------------------- */

  /** The documents a request names, if its sender owns the doctor. */
  async _job({ doctor: doctorUuid, patient: patientUuid, kind, detail = "", total = null }, user) {
    const doctor = await fromUuid(doctorUuid);
    const patient = await fromUuid(patientUuid);
    if (!doctor || patient?.documentName !== "Actor") throw new Error(L("NEONHOME.Error.NotFound"));
    if (!doctor.testUserPermission(user, "OWNER")) throw new RuleBlock(L("NEONHOME.Error.NoPermission"));
    if (!KINDS.includes(kind)) throw new Error("Not allowed");
    return { doctor, patient, kind, detail: String(detail ?? ""), total };
  },

  async _gmAsk(payload, user) {
    const job = await this._job(payload, user);
    this._check(job);
    await this._consent(job, user, { keep: true });
    return true;
  },

  async _gmApply(payload, user) {
    const job = await this._job(payload, user);
    this._check(job);
    await this._consent(job, user);
    return HomeSocket.serial(() => this._do(job));
  },

  /** Agreed to already (once used, it's gone unless keep), or asked now. Throws when it's a no. */
  async _consent(job, user, { keep = false } = {}) {
    if (job.patient.testUserPermission(user, "OWNER")) return;
    const key = [user.id, job.doctor.uuid, job.patient.uuid, job.kind, job.detail].join("|");
    const agreed = () => (this._agreed.get(key) ?? 0) > Date.now();
    if (!agreed()) {
      // the same question twice at once is one question, and its yes is good for one job
      if (!this._asking.has(key)) {
        this._asking.set(key, this._ask(job).then((answer) => {
          if (answer === "yes") this._agreed.set(key, job.kind.startsWith("repair") ? Infinity : Date.now() + YES_MS);
          return answer;
        }).finally(() => this._asking.delete(key)));
      }
      const answer = await this._asking.get(key);
      if (!agreed()) throw new RuleBlock(L(answer === "no" ? "NEONHOME.Patient.Refused" : "NEONHOME.Patient.NoAnswer", { patient: job.patient.name }));
    }
    if (!keep) this._agreed.delete(key);
  },

  /** The patient's player who's asked: one who plays them first. Null: the GM answers. */
  decider(patient) {
    const list = game.users.filter((u) => u.active && !u.isGM && patient.testUserPermission(u, "OWNER"));
    return list.find((u) => u.character?.uuid === patient.uuid) ?? list.sort((a, b) => a.id.localeCompare(b.id))[0] ?? null;
  },

  /** @returns {Promise<"yes"|"no"|"late">} */
  async _ask(job) {
    const data = { doctor: job.doctor.name, patient: job.patient.name, kind: job.kind, what: this._what(job) };
    const player = this.decider(job.patient);
    if (!player) return this._dialog(data);
    try {
      return await player.query(ASK_QUERY, data, { timeout: ASK_MS + 5000 });
    } catch (err) {
      console.warn(`${MODULE_ID} | ${player.name} couldn't be asked about ${job.patient.name}`, err);
      return "late";
    }
  },

  /** What the question names: the injury, the item, the therapy. */
  _what({ patient, kind, detail }) {
    if (kind === "therapy") return L(`NEONHOME.Downtime.Therapy.${detail}`);
    if (kind === "sculpt") return L(`NEONHOME.Patient.Sculpt.${detail}`);
    if (kind === "repairVehicle") return patient.name;
    return patient.items?.get(detail)?.name ?? "";
  },

  /** The question, on whoever's screen it is. Closing it is a no; no answer in time closes it. */
  async _dialog({ doctor, patient, kind, what }) {
    if (!KINDS.includes(kind)) return "no";
    let late = false;
    let timer = null;
    const answer = await Compat.DialogV2.wait({
      window: { title: L("NEONHOME.Patient.Title", { patient: String(patient ?? "") }), icon: "fa-solid fa-user-doctor" },
      content: `<p>${L(`NEONHOME.Patient.Ask.${kind}`, { doctor: esc(doctor), patient: esc(patient), what: esc(what) })}</p><p class="hint">${L("NEONHOME.Patient.Hint", { n: ASK_MS / 1000 })}</p>`,
      buttons: [
        { action: "yes", label: L("NEONHOME.Patient.Yes"), icon: "fa-solid fa-check" },
        { action: "no", label: L("NEONHOME.Patient.No"), icon: "fa-solid fa-xmark", default: true }
      ],
      classes: ["neon-home-dialog"],
      rejectClose: false,
      render: (event, dialog) => {
        timer ??= setTimeout(() => {
          late = true;
          dialog.close();
        }, ASK_MS);
      }
    });
    clearTimeout(timer);
    return answer === "yes" ? "yes" : late ? "late" : "no";
  },

  /* ---------------------------------------- */
  /*  The work                                */
  /* ---------------------------------------- */

  /** The rules of it, on the client that does it: who can, and to whom. */
  _check({ doctor, patient, kind, detail }) {
    const self = doctor.uuid === patient.uuid;
    const surgery = () => {
      if (!CPR.abilityRank(doctor, "Surgery Skill")) throw new RuleBlock(L("NEONHOME.Downtime.NeedsSurgery", { name: doctor.name }));
    };
    switch (kind) {
      case "treat": {
        const hurt = patient.items.get(detail);
        if (hurt?.type !== "criticalInjury") throw new RuleBlock(L("NEONHOME.Error.NotFound"));
        if (self && hurt.system?.treatment?.type !== "quickFix") throw new RuleBlock(L("NEONHOME.Downtime.NotYourself"));
        if (!this._options(doctor, hurt).length) throw new RuleBlock(L("NEONHOME.Downtime.NoTreatment", { injury: hurt.name }));
        return;
      }
      case "therapy":
        DowntimeOps._requireRole(doctor, "medtech");
        if (!Object.hasOwn(THERAPY, detail)) throw new RuleBlock(L("NEONHOME.Downtime.PickPatient"));
        if (self) throw new RuleBlock(L("NEONHOME.Downtime.NotYourself"));
        // a week for the patient too (p.230): they have to be in this downtime with the week left
        Downtime.require(patient, MIN.week);
        return;
      case "dose":
        DowntimeOps._requireRole(doctor, "medtech");
        if (!DowntimeOps._doseOf(doctor)) throw new RuleBlock(L("NEONHOME.Immuno.NoDose", { name: doctor.name }));
        if (DowntimeOps.immuno(patient)) throw new RuleBlock(L("NEONHOME.Immuno.TooSoon", { patient: patient.name }));
        if (DowntimeOps._onBlockers(patient)) throw new RuleBlock(L("NEONHOME.Immuno.Blockers", { patient: patient.name }));
        return;
      case "sculpt":
        DowntimeOps._requireRole(doctor, "medtech");
        if (!Object.hasOwn(BODYSCULPT, detail)) throw new Error("Not allowed");
        if (self) throw new RuleBlock(L("NEONHOME.Sculpt.NotYourself"));
        surgery();
        return;
      case "repairVehicle":
        return;
      default:
        if (!patient.items.get(detail)) throw new RuleBlock(L("NEONHOME.Error.NotFound"));
    }
  },

  /** The ways this doctor could treat an injury. */
  _options(doctor, hurt) {
    const can = !!CPR.abilityRank(doctor, "Surgery Skill");
    return treatments(hurt, { cyber: !!hurt.getFlag(MODULE_ID, "cybertech") }).filter((o) => !o.ability || can);
  },

  async _do(job) {
    this._check(job);
    const { doctor, patient, kind, detail } = job;
    const total = Number(job.total) || 0;
    const humanity = async (formula, sign, reason) => {
      const roll = await new Roll(formula).evaluate();
      const n = await CPR.changeHumanity(patient, sign * Math.max(0, Math.floor(Number(roll.total) || 0)), reason);
      return { n: Math.abs(n), rolled: roll.total, roll: roll.toJSON?.() ?? null };
    };
    switch (kind) {
      case "treat": {
        const ok = this._options(doctor, patient.items.get(detail)).some((o) => total >= o.dv);
        if (ok) await patient.deleteEmbeddedDocuments("Item", [detail]);
        return { ok };
      }
      case "therapy": {
        const t = THERAPY[detail];
        const label = L("NEONHOME.Downtime.TherapyLabel", { therapy: L(`NEONHOME.Downtime.Therapy.${detail}`), patient: patient.name });
        await Downtime.spend(patient, MIN.week, { label, data: { action: "therapy", doctor: doctor.uuid } });
        if (total >= t.dv) return { ok: true, n: 0, ...(t.heal ? await humanity(t.heal, 1, label) : {}) };
        // a failed Check spends the Immunosuppressant's bonus
        const raw = DowntimeOps.immuno(patient)?.bonus ? patient.getFlag(MODULE_ID, IMMUNO_FLAG) : null;
        if (raw) await patient.setFlag(MODULE_ID, IMMUNO_FLAG, { ...raw, spent: true });
        return { ok: false, n: 0, spentDose: !!raw };
      }
      case "dose": {
        const dose = DowntimeOps._doseOf(doctor);
        const left = (Number(dose.system?.amount) || 0) - 1;
        if (left > 0) await dose.update({ "system.amount": left });
        else await doctor.deleteEmbeddedDocuments("Item", [dose.id]);
        const got = await humanity(IMMUNO.humanity, 1, L(`NEONHOME.Downtime.Drug.${IMMUNO.key}`));
        const at = Number(game.time?.worldTime) || 0;
        await patient.setFlag(MODULE_ID, IMMUNO_FLAG, { at, until: at + IMMUNO.minutes * 60, gained: got.n });
        return { ok: true, ...got };
      }
      case "sculpt": {
        const b = BODYSCULPT[detail];
        if (total < b.dv) return { ok: false, n: 0 };
        const label = L(`NEONHOME.Sculpt.Label.${detail}`, { patient: patient.name });
        return { ok: true, n: 0, ...(b.hl ? await humanity(b.hl, -1, label) : {}) };
      }
      case "repair":
        await HomeOps._patchFlag(patient.items.get(detail), { condition: "", hidden: false, cause: "", malfunction: null });
        await HomeOps.syncOfflineEffects(patient);
        return { ok: true };
      case "repairArmor": {
        const it = patient.items.get(detail);
        const s = it.system ?? {};
        const update = {};
        if (s.bodyLocation) update["system.bodyLocation.ablation"] = 0;
        if (s.headLocation) update["system.headLocation.ablation"] = 0;
        if (s.shieldHitPoints) update["system.shieldHitPoints.value"] = Number(s.shieldHitPoints.max) || 0;
        await it.update(update);
        return { ok: true };
      }
      case "repairVehicle": {
        const max = Number(patient.system?.derivedStats?.hp?.max) || 0;
        if (max) await patient.update({ "system.derivedStats.hp.value": max });
        return { ok: true };
      }
    }
    return { ok: false };
  }
};
