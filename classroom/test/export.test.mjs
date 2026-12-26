import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { questionsCsv, flashcardsTsv, worksheetHtml, standaloneGameHtml, knowledgeJson, slug } from "../app/lib/export.js";
import { generateOffline } from "../app/lib/offline-generator.js";
import { normalizePack } from "../app/lib/lesson-pack.js";

const pack = generateOffline(fs.readFileSync(new URL("../app/samples/equivalent-fractions.md", import.meta.url), "utf8"));

test("CSV quotes cells and neutralises formulas", () => {
  const p = normalizePack({ questions: [{ question: '=HYPERLINK("x")', choices: ["a, b", 'say "hi"', "-1", "+2"], answer: 1, explanation: "line\nbreak" }] });
  const csv = questionsCsv(p);
  assert.ok(csv.startsWith("\uFEFFQuestion,Option 1"));
  const row = csv.split("\r\n")[1];
  assert.ok(row.startsWith(`"'=HYPERLINK(""x"")"`), row);
  assert.ok(row.includes('"a, b"') && row.includes('"say ""hi"""') && row.includes("'-1") && row.includes("'+2"));
  assert.ok(csv.includes(',2,"line\nbreak"'));
});

test("flashcards are one tab-separated line per term", () => {
  const lines = flashcardsTsv(pack).trim().split("\n");
  assert.equal(lines.length, pack.terms.length);
  assert.ok(lines.every((l) => l.split("\t").length === 2));
});

test("worksheet answer key matches the questions", () => {
  const html = worksheetHtml(pack);
  assert.ok(html.includes("Answer key"));
  const key = html.match(/<b>Choose the best answer:<\/b> ([^<]+)/)[1].split(", ");
  key.forEach((entry, i) => {
    const letter = entry.split("\u00a0").length > 1 ? entry.split("\u00a0")[1] : entry.split("&nbsp;")[1];
    assert.equal(letter, "ABCD"[pack.questions[i].answer]);
  });
  // Match key: the letter next to each term points at its own definition.
  const rows = [...html.matchAll(/<tr><td class="w">(\d+)\. ([^<]+)<\/td><td class="blank">____<\/td><td>([A-H])\. ([^<]+)<\/td><\/tr>/g)];
  const defsByLetter = Object.fromEntries(rows.map((r) => [r[3], r[4]]));
  const matchKey = html.match(/<b>Match:<\/b> ([^<]+)/)[1].split(", ").map((e) => e.split("&nbsp;"));
  for (const [n, letter] of matchKey) {
    const term = rows[Number(n) - 1][2];
    const t = pack.terms.find((x) => x.term === term);
    assert.equal(defsByLetter[letter], t.definition.replace(/&/g, "&amp;"));
  }
});

test("worksheet escapes lesson text", () => {
  const p = normalizePack({ title: "<script>alert(1)</script>", terms: [{ term: "<b>", definition: "x & y" }, { term: "a", definition: "bb" }, { term: "c", definition: "dd" }] });
  const html = worksheetHtml(p);
  assert.ok(!html.includes("<script>alert"));
  assert.ok(html.includes("&lt;script&gt;"));
});

test("standalone game embeds the pack safely", () => {
  const p = normalizePack({ ...pack, title: "</script><script>alert(1)</script>" });
  const html = standaloneGameHtml(p, { gamesJs: "window.ClassGames={};", playCss: ".x{}" });
  assert.equal(html.match(/<\/script>/g).length, 2, "only our two script tags close");
  assert.ok(html.includes("\\u003c/script>"));
  assert.ok(html.includes("const PACK = "));
});

test("knowledge.json and slug", () => {
  assert.equal(JSON.parse(knowledgeJson(pack)).rules.length, pack.facts.length);
  assert.equal(slug("Équivalent fractions: Year 4!"), "equivalent-fractions-year-4");
  assert.equal(slug(""), "lesson");
});
