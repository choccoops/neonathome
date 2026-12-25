// Write the Mixed Drugs compendium sources (packs/_source/drug-lab) from scripts/data/drugs.js:
// the Mixed Drugs of the Core Rules, Chapter 08, as drug items at their ready-made price. (The pack
// keeps its old id; the synthesis tools and recipes it once held went with the Maker rules.)
// Run with `npm run build:packs`.
import { mkdir, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { MIXED_DRUGS, mixedDrugItem } from "../scripts/data/drugs.js";
import { CORE_VERSION, SYSTEM_VERSION } from "./versions.mjs";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const dest = path.join(root, "packs", "_source", "drug-lab");
const MODULE_ID = "cpr-neon-at-home";
const id = (s) => createHash("sha256").update(s).digest("base64").replace(/[^A-Za-z0-9]/g, "").slice(0, 16);
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const stats = { systemId: "cyberpunk-red-core", systemVersion: SYSTEM_VERSION, coreVersion: CORE_VERSION };

await rm(dest, { recursive: true, force: true });
await mkdir(dest, { recursive: true });

// the same folder and item ids as before, so links to the drugs in worlds still resolve
const folder = id("drug-lab-folder-drugs");
await writeFile(path.join(dest, `folder_drugs_${folder}.json`), `${JSON.stringify({ _id: folder, _key: `!folders!${folder}`, name: "Mixed Drugs", type: "Item", folder: null, sorting: "a", sort: 100, color: "#39ff88", flags: {} }, null, 2)}\n`);

let sort = 0;
for (const row of MIXED_DRUGS) {
  const data = mixedDrugItem(row, MODULE_ID);
  const key = slug(row[0]);
  const _id = id(`drug-lab-drugs-${key}`);
  const doc = { ...data, _id, _key: `!items!${_id}`, folder, sort: (sort += 100), effects: [], ownership: { default: 0 }, _stats: stats };
  await writeFile(path.join(dest, `${data.type}_${key}_${_id}.json`), `${JSON.stringify(doc, null, 2)}\n`);
}
console.log(`wrote ${MIXED_DRUGS.length} Mixed Drugs`);
