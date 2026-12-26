// The Game-Anything simulations offered in the Simulations tab: school
// subjects, English locale available, self-contained game/ folders.
import fs from "node:fs";
import path from "node:path";

export const SIMS = [
  { id: "circuits", subject: "Physics" },
  { id: "reaction", subject: "Chemistry" },
  { id: "ecology", subject: "Biology" },
  { id: "genetics", subject: "Biology" },
  { id: "weather", subject: "Geography" },
  { id: "harmony", subject: "Music" },
  { id: "sorter", subject: "Computer science" },
];

/** Build the sims.json catalogue from each game's ga.json. */
export function simCatalogue(gamesDir) {
  return SIMS.map(({ id, subject }) => {
    const ga = JSON.parse(fs.readFileSync(path.join(gamesDir, id, "ga.json"), "utf8"));
    const title = typeof ga.title === "string" ? ga.title : ga.title?.en || id;
    const cover = "cover" + path.extname(coverPath(gamesDir, id));
    return { id, subject, title, domain: ga.domain ? ga.domain[0].toUpperCase() + ga.domain.slice(1) : "", minutes: ga.minutes || null, entry: ga.entry || "game/index.html", cover };
  });
}

/** English store cover, or the key art for games that have no cover yet. */
export function coverPath(gamesDir, id) {
  const store = path.join(gamesDir, id, "store");
  const found = ["cover-16x9.en.webp", "hub-cover.en.webp", "keyart-16x9.png"].find((f) => fs.existsSync(path.join(store, f)));
  return found ? path.join(store, found) : null;
}
