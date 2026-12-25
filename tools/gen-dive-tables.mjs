// Write the Deep Dive Tables compendium sources (packs/_source/dive-tables) from
// scripts/data/netarch.js and lang/en.json: the Paydata table a cracked Data Cache rolls on.
// A GM can import the table and edit it (a world copy is rolled first), or point the
// "Paydata table" setting at a table of their own.
// Run with `npm run build:tables` (the release workflow runs it before building the packs).
import { mkdir, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { readFileSync } from "node:fs";
import { PAYDATA } from "../scripts/data/netarch.js";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const dest = path.join(root, "packs", "_source", "dive-tables");
const MODULE_ID = "cpr-neon-at-home";
const lang = JSON.parse(readFileSync(path.join(root, "lang", "en.json"), "utf8")).NEONHOME.Dive;

/** A stable 16-character id from a string. */
const id = (s) => createHash("sha256").update(s).digest("base64").replace(/[^A-Za-z0-9]/g, "").slice(0, 16);

await rm(dest, { recursive: true, force: true });
await mkdir(dest, { recursive: true });
const tableId = id("dive-paydata");
const results = PAYDATA.map((row, i) => {
  const rid = id(`dive-paydata-${row.key}`);
  const words = lang.Paydata[row.key];
  const worth = row.worth === null ? lang.Paydata.WorthUnknownRow : lang.Paydata.WorthRow.replace("{eb}", row.worth.toLocaleString("en-US"));
  return {
    _id: rid,
    _key: `!tables.results!${tableId}.${rid}`,
    type: "text",
    description: `<strong>${words.name}</strong>. ${words.what} ${worth}`,
    img: "icons/svg/item-bag.svg",
    range: [i + 1, i + 1],
    weight: 1,
    drawn: false,
    flags: { [MODULE_ID]: { paydata: row.key, worth: row.worth } }
  };
});
const doc = {
  _id: tableId,
  _key: `!tables!${tableId}`,
  name: lang.Paydata.TableName,
  img: "icons/svg/item-bag.svg",
  description: `<p>${lang.Paydata.TableNote}</p>`,
  results,
  formula: "1d6",
  replacement: true,
  displayRoll: true,
  folder: null,
  sort: 100,
  ownership: { default: 0 },
  flags: { [MODULE_ID]: { paydata: true } }
};
await writeFile(path.join(dest, `paydata_${tableId}.json`), `${JSON.stringify(doc, null, 2)}\n`);
console.log("wrote the Paydata table");
