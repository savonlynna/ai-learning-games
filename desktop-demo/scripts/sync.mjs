// Copy the studio (classroom/app) and the bundled simulations into renderer/.
// renderer/ is generated: edit classroom/app, not the copy.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SIMS, simCatalogue, coverPath } from "../../classroom/server/sims.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const app = path.resolve(root, "..", "classroom", "app");
const games = path.resolve(root, "..", "games");
const out = path.join(root, "renderer");

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(app, out, { recursive: true });
// lib/*.js are ES modules; main.js imports lib/claude-generate.js for live mode.
fs.writeFileSync(path.join(out, "package.json"), '{ "type": "module" }\n');
for (const { id } of SIMS) {
  fs.cpSync(path.join(games, id, "game"), path.join(out, "sims", id, "game"), { recursive: true });
  const cover = coverPath(games, id);
  if (cover) fs.copyFileSync(cover, path.join(out, "sims", id, "cover" + path.extname(cover)));
}
fs.writeFileSync(path.join(out, "sims", "sims.json"), JSON.stringify(simCatalogue(games), null, 2));
console.log(`renderer/ synced: studio + ${SIMS.length} simulations`);
