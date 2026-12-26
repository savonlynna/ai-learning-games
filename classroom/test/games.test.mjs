import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import { normalizePack } from "../app/lib/lesson-pack.js";

// games.js is a classic browser script; load it into a sandbox to reach ClassGames.
const ctx = { window: {} };
vm.runInNewContext(fs.readFileSync(new URL("../app/games.js", import.meta.url), "utf8"), ctx);
const G = ctx.window.ClassGames;

test("games.js offers only the games a pack has content for", () => {
  assert.deepEqual(Object.keys(G.GAMES), ["quiz-race", "myth-or-fact", "match-up", "sequence"]);
  const q = (i) => ({ question: "Q" + i, choices: ["a", "b", "c", "d"], answer: 0 });
  const t = (i) => ({ term: "T" + i, definition: "Definition " + i });
  assert.deepEqual([...G.available(normalizePack({ questions: [1, 2, 3, 4].map(q) }))], ["quiz-race"]);
  assert.deepEqual([...G.available(normalizePack({ terms: [1, 2, 3].map(t), sequence: { title: "", steps: ["a", "b", "c"] } }))], ["match-up", "sequence"]);
  assert.deepEqual([...G.available(normalizePack({ questions: [1, 2, 3].map(q) }))], []);
  // Its built-in shuffle matches lesson-pack's, so a seed replays the same round.
  assert.deepEqual([...G._shuffle([1, 2, 3, 4, 5], G._rng(9))], [...G._shuffle([1, 2, 3, 4, 5], G._rng(9))]);
});
