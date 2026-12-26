import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { normalizePack, validatePack, toKnowledgeMap, PACK_SCHEMA, rng, shuffle } from "../app/lib/lesson-pack.js";
import { generateOffline } from "../app/lib/offline-generator.js";

const schema = JSON.parse(fs.readFileSync(new URL("../../harness/core/schemas/knowledge.schema.json", import.meta.url), "utf8"));
const sample = (f) => fs.readFileSync(new URL(`../app/samples/${f}`, import.meta.url), "utf8");

test("normalizePack drops malformed items and keeps valid ones", () => {
  const p = normalizePack({
    title: "  Cells ",
    terms: [{ term: "Cell", definition: "Smallest unit of life" }, { term: "", definition: "x" }, null],
    facts: [{ statement: "A", misconception: "B" }, { statement: "only" }],
    questions: [
      { question: "Q1", choices: ["a", "b", "c", "d"], answer: 2, fact: 0 },
      { question: "Q2", choices: ["a"], answer: 0 },
      { question: "Q3", choices: ["a", "b"], answer: 5 },
      { question: "Q4", choices: ["a", "b"], answer: 1, fact: 9 },
    ],
    sequence: { title: "S", steps: ["one", " ", "two"] },
  });
  assert.equal(p.title, "Cells");
  assert.equal(p.terms.length, 1);
  assert.equal(p.facts.length, 1);
  assert.deepEqual(p.questions.map((q) => q.question), ["Q1", "Q4"]);
  assert.equal(p.questions[1].fact, -1, "out-of-range fact index becomes -1");
  assert.deepEqual(p.sequence.steps, ["one", "two"]);
  assert.equal(normalizePack(null).title, "Untitled lesson");
});

test("validatePack reports playable games and problems", () => {
  const p = normalizePack({
    terms: [{ term: "Atom", definition: "An atom is tiny" }, { term: "Ion", definition: "Charged particle" }, { term: "Bond", definition: "Link between atoms" }],
    questions: [{ question: "Q", choices: ["a", "A", "b", "c"], answer: 0 }],
  });
  const v = validatePack(p);
  assert.deepEqual(v.games, ["match-up"]);
  assert.ok(v.ok);
  assert.ok(v.problems.some((s) => s.includes("duplicate choices")));
  assert.ok(v.problems.some((s) => s.includes('"Atom" gives the term away')));
  assert.equal(validatePack(normalizePack({})).ok, false);
});

test("PACK_SCHEMA is a strict structured-output schema", () => {
  const walk = (s) => {
    if (s.type === "object") {
      assert.equal(s.additionalProperties, false);
      assert.deepEqual([...s.required].sort(), Object.keys(s.properties).sort());
      Object.values(s.properties).forEach(walk);
    }
    if (s.type === "array") walk(s.items);
  };
  walk(PACK_SCHEMA);
});

test("toKnowledgeMap matches Game-Anything's knowledge.schema.json", () => {
  const pack = generateOffline(sample("photosynthesis.md"));
  const map = toKnowledgeMap(pack);
  for (const k of schema.required) assert.ok(k in map, `missing ${k}`);
  assert.equal(map.version, schema.properties.version.const);
  const rule = schema.properties.rules.items;
  assert.ok(map.rules.length >= 1);
  for (const r of map.rules) {
    for (const k of rule.required) assert.ok(k in r, `rule missing ${k}`);
    assert.match(r.id, new RegExp(rule.properties.id.pattern));
    assert.ok(rule.properties.kind.enum.includes(r.kind));
    assert.ok(rule.properties.boundary.enum.includes(r.boundary));
    assert.ok(r.source, "needs source (or sourceId+section)");
    for (const k of Object.keys(r)) assert.ok(k in rule.properties, `unknown rule field ${k}`);
  }
});

test("rng and shuffle are deterministic per seed", () => {
  const a = shuffle([1, 2, 3, 4, 5, 6], rng(42));
  const b = shuffle([1, 2, 3, 4, 5, 6], rng(42));
  assert.deepEqual(a, b);
  assert.deepEqual([...a].sort(), [1, 2, 3, 4, 5, 6]);
});
