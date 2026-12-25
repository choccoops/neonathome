// Bring the hand-kept pack sources (packs/_source/armor-upgrades and carry-gear) to Cyberpunk RED
// 0.93's item data, as the system's own migrations do for a world's items:
//  - system.source { book, page } becomes the system.sources list;
//  - the blank cool and Wardrobe & Style modifiers go (deprecated: clothing uses Active Effects);
//  - _stats names the versions the data is for.
// Ids stay as they are, so links and world copies keep pointing at them. Safe to run again.
// The other packs are written by the gen-*.mjs tools.
import { readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { CORE_VERSION, SYSTEM_VERSION } from "./versions.mjs";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");

export function migrateItem(doc) {
  const s = doc.system;
  if (!s) return doc; // a folder
  if (s.source) {
    const { book = "", page = 0 } = s.source;
    s.sources ??= [];
    if (book && !s.sources.some((x) => x.book === book && x.page === page)) s.sources.push({ book, page });
    delete s.source;
  }
  for (const key of ["cool", "Wardrobe & Style"]) if (s.modifiers?.[key] && !s.modifiers[key].value) delete s.modifiers[key];
  doc._stats = { ...doc._stats, systemId: "cyberpunk-red-core", systemVersion: SYSTEM_VERSION, coreVersion: CORE_VERSION };
  return doc;
}

if (path.resolve(process.argv[1] ?? "") === path.resolve(new URL(import.meta.url).pathname)) {
  let changed = 0;
  for (const pack of ["armor-upgrades", "carry-gear"]) {
    const dir = path.join(root, "packs", "_source", pack);
    for (const file of (await readdir(dir)).filter((f) => f.endsWith(".json"))) {
      const before = await readFile(path.join(dir, file), "utf8");
      const after = `${JSON.stringify(migrateItem(JSON.parse(before)), null, 2)}\n`;
      if (after === before) continue;
      await writeFile(path.join(dir, file), after);
      changed++;
    }
  }
  console.log(`${changed} pack sources updated`);
}
