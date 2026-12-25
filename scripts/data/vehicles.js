/**
 * Vehicles for the Vehicle Bay. Two kinds:
 *  - actor vehicles: actors on Neon Vehicles' sheet (or the older vehicle sheet module's), with crew
 *    seats, mounted weapons, mounted upgrades and installed cyberware (read by vehicle-source.js);
 *  - item vehicles: Cyberpunk RED - CORE `vehicle` items on the character (SDP, seats, speeds,
 *    vehicle upgrades installed in them).
 * Pure: no Foundry calls.
 */
import { int, idOf } from "./util.js";
import { totalUpgrade } from "./attachments.js";
import { VehicleSource } from "../vehicle-source.js";

/** A CPR vehicle item's numbers with its upgrades. */
export function itemVehicleStats(vehicle, upgrades = []) {
  const s = vehicle.system ?? {};
  const val = (base, point) => {
    const t = totalUpgrade(upgrades, point);
    return t.type === "override" ? t.value : base + t.value;
  };
  return {
    sdp: val(int(s.sdp), "sdp"),
    seats: val(int(s.seats), "seats"),
    speedCombat: val(int(s.speedCombat), "speedCombat"),
    speedNarrative: String(s.speedNarrative ?? ""),
    slots: val(int(s.installedItems?.slots), "slots"),
    used: upgrades.reduce((n, u) => n + int(u.system?.size ?? 1), 0)
  };
}

/** Is this actor a vehicle with crew seats? */
export const isVehicleActor = (actor) => VehicleSource.isVehicle(actor);

/**
 * An actor vehicle's numbers, read from the actor and its vehicle data.
 * @param {object} actor - document or plain data with items
 * @param {(uuid: string) => {name, img}|null} [resolve] - look up an occupant
 */
export function actorVehicleStats(actor, resolve = () => null) {
  const s = actor.system ?? {};
  const items = Array.from(actor.items ?? []);
  const armor = items.filter((i) => i.type === "armor" && i.system?.equipped === "equipped");
  const sp = Math.max(0, ...armor.map((a) => int(a.system?.bodyLocation?.sp) - int(a.system?.bodyLocation?.ablation)));
  const spMax = Math.max(0, ...armor.map((a) => int(a.system?.bodyLocation?.sp)));
  const weapons = items.filter((i) => i.type === "weapon");
  const mountedOn = new Map(weapons.map((w) => [w, VehicleSource.mountedSeat(w, { vehicle: actor })]));
  const seats = VehicleSource.seats(actor).map((p) => ({
    id: p.id,
    name: p.name,
    max: p.places,
    occupants: p.crew.map((uuid) => resolve(uuid) ?? { name: "?", img: "" }),
    weapons: weapons.filter((w) => mountedOn.get(w) === p.id).map((w) => ({ id: idOf(w), name: w.name, img: w.img })),
    glass: p.glass.fitted ? { value: p.glass.hp, max: p.glass.max } : null,
    canControlWeapons: p.fires
  }));
  return {
    hp: { value: int(s.derivedStats?.hp?.value, -999), max: int(s.derivedStats?.hp?.max) },
    sp,
    spMax,
    move: int(s.stats?.move?.value),
    seats,
    seatCount: seats.reduce((n, p) => n + p.max, 0),
    crew: seats.reduce((n, p) => n + p.occupants.length, 0),
    mounted: weapons.filter((w) => mountedOn.get(w)).length,
    weapons: weapons.length,
    upgrades: items
      .filter((i) => (i.type === "itemUpgrade" || i.type === "cyberware") && VehicleSource.isFitted(i, { vehicle: actor }))
      .map((i) => ({ id: idOf(i), name: i.name, img: i.img })),
    injuries: items.filter((i) => i.type === "criticalInjury").map((i) => ({ id: idOf(i), name: i.name }))
  };
}
