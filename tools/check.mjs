// Pre-release checks (`npm run check`, also run by the release workflows):
// every script parses, every JSON file is valid, and every NEONHOME.* key the
// code and templates use exists in lang/en.json.
import { execFileSync } from "node:child_process";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { looseListeners } from "./stoppable.mjs";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
let failed = 0;
const fail = (msg) => {
  failed++;
  console.error(`✗ ${msg}`);
};

async function files(dir, ext) {
  const out = [];
  for (const e of await readdir(path.join(root, dir), { withFileTypes: true, recursive: true })) {
    if (e.isFile() && e.name.endsWith(ext)) out.push(path.join(e.parentPath ?? e.path, e.name));
  }
  return out;
}

// Scripts parse
const scripts = await files("scripts", ".js");
for (const file of scripts) {
  try {
    execFileSync(process.execPath, ["--check", file], { stdio: "pipe" });
  } catch (err) {
    fail(`${path.relative(root, file)}: ${err.stderr?.toString().trim()}`);
  }
}

// JSON is valid
const json = [path.join(root, "module.json"), ...(await files("lang", ".json")), ...(await files("packs/_source", ".json"))];
for (const file of json) {
  try {
    JSON.parse(await readFile(file, "utf8"));
  } catch (err) {
    fail(`${path.relative(root, file)}: ${err.message}`);
  }
}

// Localization keys used are defined (keys built at runtime end in "." and are skipped)
const flat = (obj, prefix = "") => Object.entries(obj).flatMap(([k, v]) => (v && typeof v === "object" ? flat(v, `${prefix}${k}.`) : [`${prefix}${k}`]));
const defined = new Set(flat(JSON.parse(await readFile(path.join(root, "lang", "en.json"), "utf8"))));
const used = new Set();
for (const file of [...scripts, ...(await files("templates", ".hbs"))]) {
  for (const m of (await readFile(file, "utf8")).matchAll(/NEONHOME\.[A-Za-z0-9_.]*[A-Za-z0-9_]/g)) used.add(m[0]);
}
for (const key of used) {
  const isPrefix = [...defined].some((d) => d.startsWith(`${key}.`));
  if (!defined.has(key) && !isPrefix) fail(`lang/en.json is missing ${key}`);
}

// Nothing from before Foundry v13 and Cyberpunk RED 0.93: these fail without an error there
const GONE = [
  [/["'`]renderChatMessage["'`]/, "use renderChatMessageHTML"],
  [/["'`]render(Actor|Item)Sheet["'`]/, "use render(Actor|Item)SheetV2"],
  [/get(Actor|Item)SheetHeaderButtons/, "use getHeaderControls(Actor|Item)SheetV2"],
  [/html\??\.\[0\]|html\[0\]/, "hooks pass elements, not jQuery"],
  [/flags\.cprInstallTree/, "use scripts/data/install-tree.js"],
  [/\bsystem\.source\b/, "system.sources is a list"],
  [/release\.generation|\bV12\b/, "Foundry v13 only"],
  [/getFlag\((MMUTON_WEIGHT_ID|VEHICLES_ID|OLD_ID|["'`]mmutons|["'`]cpr-neon-vehicles)/, "getFlag throws when that module is off: read flags"]
];
for (const file of scripts) {
  if (file.endsWith("install-tree.js")) continue; // it reads the old place on purpose
  const src = await readFile(file, "utf8");
  for (const [re, why] of GONE) if (re.test(src)) fail(`${path.relative(root, file)}: ${re.source}: ${why}`);
}
// A listener that returns false by accident cancels what the hook is about, for everyone after it
for (const file of scripts) {
  for (const { line, hook } of looseListeners(await readFile(file, "utf8"))) {
    fail(`${path.relative(root, file)}:${line}: a ${hook} listener returns its expression, and false cancels: give it a { body } (or a stoppable-ok comment)`);
  }
}
// Vehicle data: only the source file knows whose flags it's in.
for (const file of scripts.filter((f) => !f.endsWith(path.join("scripts", "vehicle-source.js")))) {
  if (/mmutons-cyberpunk-red-vas|cpr-neon-vehicles/.test(await readFile(file, "utf8"))) fail(`${path.relative(root, file)}: names a vehicle sheet module (ask scripts/vehicle-source.js)`);
}
for (const file of json) {
  if (!file.includes(`${path.sep}_source${path.sep}`)) continue;
  const doc = JSON.parse(await readFile(file, "utf8"));
  if (doc.system?.source || doc.flags?.cprInstallTree || doc.results?.some((r) => "text" in r)) fail(`${path.relative(root, file)}: old item or table data (npm run build:tables, tools/migrate-packs-v13.mjs)`);
}

console.log(`${scripts.length} scripts, ${json.length} JSON files, ${used.size} localization keys checked`);
if (failed) {
  console.error(`${failed} problem(s)`);
  process.exit(1);
}
