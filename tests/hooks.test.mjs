/** The Foundry hooks Neon At Home registers: encumbered MOVE, and the carry limit on the sheet. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeActor, asUser, dialogs, callHook, asGM } from "./helpers/foundry.mjs";

const M = "cpr-neon-at-home";
const { Settings } = await import("../scripts/settings.js");
const { RulesConfig } = await import("../scripts/apps/rules-config.js");
Settings.register(RulesConfig);
await import("../scripts/main.js");

const rifle = (id, equipped) => ({ _id: id, name: `Rifle ${id}`, type: "weapon", system: { equipped, weaponType: "assaultRifle", handsReq: 2, installedItems: { list: [] } } });

test("encumbrance halves MOVE (rounded down, at least 1) or makes it 1", () => {
  const actor = { system: { stats: { move: { value: 7 } } } };
  callHook("applyActiveEffect", actor, { key: "system.stats.move.value", value: `${M}.half` });
  assert.equal(actor.system.stats.move.value, 3);
  actor.system.stats.move.value = 9;
  callHook("applyActiveEffect", actor, { key: "system.stats.move.value", value: `${M}.one` });
  assert.equal(actor.system.stats.move.value, 1);
  // other modules' custom changes are left alone
  callHook("applyActiveEffect", actor, { key: "system.stats.move.value", value: "someone-else" });
  assert.equal(actor.system.stats.move.value, 1);
});

test("the sheet's equip toggle can't carry past the slots; checked writes and the GM's override go through", async () => {
  asUser(false);
  // Unarmored: 10 slots. Three carried rifles = 9; a fourth would be 12.
  const actor = makeActor({ name: "Mule", type: "character", system: { stats: { body: { value: 6 } } } },
    [rifle("a", "carried"), rifle("b", "carried"), rifle("c", "carried"), rifle("d", "owned")]);
  const item = actor.items.get("d");
  dialogs.shown.length = 0;
  dialogs.next = "ok";
  assert.equal(callHook("preUpdateItem", item, { system: { equipped: "carried" } }, {}, game.user.id), false);
  assert.equal(dialogs.shown.length, 1);
  assert.equal(callHook("preUpdateItem", item, { system: { equipped: "carried" } }, { [M]: { checked: true } }, game.user.id), true);
  assert.equal(callHook("preUpdateItem", actor.items.get("a"), { system: { equipped: "owned" } }, {}, game.user.id), true, "putting things down is fine");
  // someone else's update is their client's business
  assert.equal(callHook("preUpdateItem", item, { system: { equipped: "carried" } }, {}, "someone"), true);
  await asGM(() => game.settings.set(M, "enforceCarry", "warn"));
  assert.equal(callHook("preUpdateItem", item, { system: { equipped: "carried" } }, {}, game.user.id), true);
  asUser(true);
  await game.settings.set(M, "enforceCarry", "block");
});

test("things arriving past the carry slots are warned about once per burst, and only if they take slots", async (t) => {
  asUser(true);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const gear = (id) => ({ _id: id, name: `Gear ${id}`, type: "gear", system: { equipped: "carried", amount: 1 } });
  const chrome = (id) => ({ _id: id, name: `Chrome ${id}`, type: "cyberware", system: { installedItems: { list: [] } } });
  // Unarmored, full: three carried rifles and one gear = 10 of 10.
  const full = () => makeActor({ name: "Mule", type: "character", system: { installedItems: { list: [] }, stats: { body: { value: 6 } } } },
    [rifle("a", "carried"), rifle("b", "carried"), rifle("c", "carried"), gear("d")]);
  const arrive = async (actor, list, options = {}) => {
    const made = await actor.createEmbeddedDocuments("Item", list);
    for (const item of made) callHook("createItem", item, options, game.user.id);
    return made;
  };
  const shown = () => {
    t.mock.timers.tick(500);
    return dialogs.shown.splice(0).map((d) => d.content);
  };
  dialogs.shown.length = 0;

  let actor = full();
  await arrive(actor, [gear("e")]);
  let said = shown();
  assert.equal(said.length, 1);
  assert.match(said[0], /<b>Gear e<\/b> has been added, and Mule is now at <b>11<\/b> of 10/);

  // already over: what takes no slots says nothing, what does is still warned about
  await arrive(actor, [{ name: "Brawling", type: "skill", system: {} }, { name: "Broken Ribs", type: "criticalInjury", system: {} }, rifle("f", "owned")]);
  assert.equal(shown().length, 0);
  await arrive(actor, [gear("g")]);
  assert.equal(shown().length, 1);

  // a burst is one pop-up with the count
  actor = full();
  await arrive(actor, [gear("e"), gear("f"), gear("g")]);
  said = shown();
  assert.equal(said.length, 1);
  assert.match(said[0], /<b>3 items<\/b> have been added \(the last one: <b>Gear g<\/b>\), and Mule is now at <b>13<\/b> of 10/);

  // a Full Body Conversion: created loose, installed by a later update
  actor = full();
  const made = await arrive(actor, Array.from({ length: 28 }, (_, i) => chrome(`c${i}`)));
  t.mock.timers.tick(400);
  actor.system.installedItems.list = made.map((i) => i.id);
  callHook("updateActor", actor, { system: { installedItems: { list: actor.system.installedItems.list } } }, {}, game.user.id);
  assert.equal(shown().length, 0);

  // checked writes, and someone else's, aren't this client's to warn about
  const [extra] = await arrive(actor, [gear("h")], { [M]: { checked: true } });
  callHook("createItem", extra, {}, "someone");
  assert.equal(shown().length, 0);
});

test("an effect carrying the encumbrance change gets CPR's change flags as it's created", () => {
  const effect = {
    name: "Encumbered (CLT)",
    changes: [{ key: "bonuses.allActions", value: "-1" }, { key: "system.stats.move.value", mode: 0, value: `${M}.half` }],
    statuses: new Set(["cltEnc"]),
    flags: {},
    updateSource(u) {
      for (const [k, v] of Object.entries(u)) foundry.utils.setProperty(this, k, v);
    }
  };
  callHook("preCreateActiveEffect", effect, {}, {}, game.user.id);
  assert.deepEqual(effect.flags["cyberpunk-red-core"].changes.cats, { 0: "skill", 1: "stat" });
  const other = { name: "Blessed", changes: [{ key: "bonuses.stealth", value: "1" }], statuses: new Set(), flags: {}, updateSource() { throw new Error("should not touch"); } };
  callHook("preCreateActiveEffect", other, {}, {}, game.user.id);
});

test("with Neon Combat Manager, Encumbered and Overloaded are registered as Neon Conditions", () => {
  const defs = [];
  callHook("cpr-neon-combat-manager.registerConditions", { register: (def) => defs.push(def) });
  assert.deepEqual(defs.map((d) => d.id), ["neonhome-encumbered", "neonhome-overloaded"], "the same ids as the token-HUD statuses");
  assert.deepEqual(defs.map((d) => game.i18n.localize(d.name)), ["Encumbered", "Overloaded"]);
  assert.ok(defs.every((d) => game.i18n.has(d.hint)));
  assert.deepEqual(defs.map((d) => d.img), [`modules/${M}/assets/encumbered.svg`, `modules/${M}/assets/overloaded.svg`]);
  assert.deepEqual(defs[1].changes, [{ key: "system.stats.move.value", mode: 0, value: `${M}.one`, priority: 100 }], "the CUSTOM MOVE change");
});

test("the character sheet won't roll offline cyberware", async () => {
  asUser(false);
  const actor = makeActor({ name: "Chrome", type: "character", system: { installedItems: { list: ["arm"] } } }, [
    { _id: "arm", name: "Cyberarm", type: "cyberware", system: { type: "cyberArm", isFoundational: true, installedItems: { list: ["gun"], slots: 4 } }, flags: { [M]: { item: { condition: "destroyed" } } } },
    { _id: "gun", name: "Popup Gun", type: "cyberware", system: { type: "cyberArm", installedItems: { list: [] } } },
    rifle("rifle", "equipped")
  ]);
  const root = { dataset: {}, addEventListener(type, fn, capture) { this.click = fn; this.capture = capture; } };
  callHook("renderActorSheetV2", { document: actor }, root);
  assert.equal(root.capture, true, "caught before the sheet's own handler");
  const click = (itemId) => {
    const roll = { dataset: { itemId, rollType: "attack" } };
    roll.closest = () => roll;
    const ev = { target: { closest: () => roll }, preventDefault() { this.stopped = true; }, stopImmediatePropagation() { this.stopped = true; } };
    root.click(ev);
    return !!ev.stopped;
  };
  const warned = [];
  const warn = ui.notifications.warn;
  ui.notifications.warn = (m) => warned.push(m);
  try {
    assert.equal(click("gun"), true, "the gun in a broken arm is offline too");
    assert.match(warned[0], /Popup Gun is Destroyed/);
    assert.equal(click("rifle"), false, "other weapons roll as usual");
    actor.items.get("arm").flags[M].item.condition = "";
    assert.equal(click("gun"), false, "and the gun rolls again once the arm is fixed");
  } finally {
    ui.notifications.warn = warn;
  }
});
