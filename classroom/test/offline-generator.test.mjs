import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { generateOffline, parseLesson, findTerms, findSequence, fixArticles } from "../app/lib/offline-generator.js";
import { validatePack } from "../app/lib/lesson-pack.js";

const sample = (f) => fs.readFileSync(new URL(`../app/samples/${f}`, import.meta.url), "utf8");

for (const f of ["photosynthesis.md", "equivalent-fractions.md", "persuasive-writing.md"]) {
  test(`${f}: every game is playable and content is sane`, () => {
    const p = generateOffline(sample(f));
    const v = validatePack(p);
    assert.deepEqual(v.games, ["quiz-race", "myth-or-fact", "match-up", "sequence"]);
    assert.deepEqual(v.problems, []);
    assert.equal(p.generator, "offline");
    assert.ok(p.level, "level detected");
    for (const t of p.terms) assert.ok(!t.definition.toLowerCase().includes(t.term.toLowerCase()), t.term);
    for (const fact of p.facts) {
      assert.notEqual(fact.statement, fact.misconception);
      assert.doesNotMatch(fact.statement, /^(Describe|Explain|Name|Recognise|Find|Use|Simplify)\b/, "objectives are not facts");
      assert.doesNotMatch(fact.misconception, /\b[Aa] [aeiou]|\b[Aa]n [^aeiouAEIOU\s]/, "articles agree");
    }
    for (const q of p.questions) {
      assert.equal(q.choices.length, 4);
      assert.equal(new Set(q.choices).size, 4);
      assert.ok(q.answer >= 0 && q.answer < 4);
    }
    // Same text, same pack.
    assert.deepEqual(generateOffline(sample(f)), p);
  });
}

test("photosynthesis: terms, steps and objectives come from the text", () => {
  const p = generateOffline(sample("photosynthesis.md"));
  assert.equal(p.subject, "Science");
  assert.equal(p.level, "Grade 6");
  assert.deepEqual(p.terms.map((t) => t.term).slice(0, 3), ["Photosynthesis", "Chlorophyll", "Stomata"]);
  assert.equal(p.sequence.title, "The steps of photosynthesis");
  assert.equal(p.sequence.steps[0], "Roots take in water from the soil.");
  assert.equal(p.objectives.length, 3);
});

test("findTerms understands glossary lines and 'is called'", () => {
  const blocks = parseLesson("- Erosion: the wearing away of rock by wind and water\n\nThe layer of gases around Earth is called the atmosphere.");
  const terms = findTerms(blocks);
  assert.deepEqual(terms.map((t) => t.term), ["Erosion", "Atmosphere"]);
  assert.equal(terms[1].definition, "The layer of gases around Earth");
});

test("findSequence falls back to First/Next/Finally sentences", () => {
  const seq = findSequence(parseLesson("First, heat the water. Next, add the salt. Then stir until it dissolves. Finally, leave it to cool."));
  assert.equal(seq.steps.length, 4);
  assert.equal(seq.steps[0], "Heat the water.");
  assert.deepEqual(findSequence(parseLesson("No steps here at all.")).steps, []);
});

test("fixArticles", () => {
  assert.equal(fixArticles("A emotive word and an statistic."), "An emotive word and a statistic.");
  assert.equal(fixArticles("an apple"), "an apple");
});

test("thin text gives a pack with no playable games", () => {
  assert.equal(validatePack(generateOffline("Hello there. This is short.")).ok, false);
});
