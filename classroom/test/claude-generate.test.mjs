import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { generateWithClaude, GenerateError, SYSTEM_PROMPT } from "../app/lib/claude-generate.js";
import { PACK_SCHEMA } from "../app/lib/lesson-pack.js";

const LESSON = fs.readFileSync(new URL("../app/samples/photosynthesis.md", import.meta.url), "utf8");
const GOOD = {
  title: "Photosynthesis", subject: "Science", level: "Grade 6", goal: "Explain how plants make food.",
  objectives: ["Name the products"],
  terms: [{ term: "Chlorophyll", definition: "Green pigment that captures light" }, { term: "Stomata", definition: "Pores in leaves" }, { term: "Glucose", definition: "Sugar made by plants" }],
  facts: [1, 2, 3].map((i) => ({ statement: "S" + i, misconception: "M" + i, explanation: "E" + i, source: "Q" + i })),
  questions: [1, 2, 3, 4, 5].map((i) => ({ question: "Q" + i, choices: ["a", "b", "c", "d"], answer: i % 4, explanation: "x", fact: -1 })),
  sequence: { title: "", steps: [] },
};
const fakeClient = (reply) => {
  const calls = [];
  return { calls, messages: { create: async (req) => { calls.push(req); if (reply instanceof Error) throw reply; return reply; } } };
};
const ok = (obj, extra = {}) => ({ model: "claude-haiku-5-5", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(obj) }], usage: { input_tokens: 1, output_tokens: 2 }, ...extra });

test("sends the lesson with the pack schema and returns a normalized pack", async () => {
  const client = fakeClient(ok(GOOD));
  const { pack, check } = await generateWithClaude(client, LESSON);
  const req = client.calls[0];
  assert.equal(req.model, "claude-haiku-5-5");
  assert.equal(req.system, SYSTEM_PROMPT);
  assert.deepEqual(req.output_config, { format: { type: "json_schema", schema: PACK_SCHEMA } });
  assert.ok(req.messages[0].content.includes("<lesson>") && req.messages[0].content.includes("chlorophyll"));
  assert.equal("temperature" in req, false);
  assert.equal(pack.generator, "claude");
  assert.equal(pack.model, "claude-haiku-5-5");
  assert.deepEqual(check.games, ["quiz-race", "myth-or-fact", "match-up"]);
});

test("drops questions without exactly 4 choices", async () => {
  const bad = structuredClone(GOOD);
  bad.questions.push({ question: "Q6", choices: ["a", "b"], answer: 0, explanation: "", fact: -1 });
  const { pack } = await generateWithClaude(fakeClient(ok(bad)), LESSON);
  assert.equal(pack.questions.length, 5);
});

test("rejects short and over-long lessons before calling the API", async () => {
  const client = fakeClient(ok(GOOD));
  await assert.rejects(generateWithClaude(client, "too short"), (e) => e instanceof GenerateError && e.status === 422);
  await assert.rejects(generateWithClaude(client, "x".repeat(30_000)), (e) => e.status === 413);
  assert.equal(client.calls.length, 0);
});

test("handles refusal, truncation, bad JSON and empty packs", async () => {
  await assert.rejects(generateWithClaude(fakeClient(ok(GOOD, { stop_reason: "refusal" })), LESSON), /declined/);
  await assert.rejects(generateWithClaude(fakeClient(ok(GOOD, { stop_reason: "max_tokens" })), LESSON), /too much/);
  await assert.rejects(generateWithClaude(fakeClient({ ...ok(GOOD), content: [{ type: "text", text: "{oops" }] }), LESSON), /not valid JSON/);
  await assert.rejects(generateWithClaude(fakeClient(ok({ ...GOOD, terms: [], facts: [], questions: [] })), LESSON), /enough material/);
});

test("maps SDK errors to friendly messages", async () => {
  class APIError extends Error { constructor(status, m) { super(m); this.status = status; } }
  class AuthenticationError extends APIError {}
  class RateLimitError extends APIError {}
  class APIConnectionError extends Error {}
  const Anthropic = { APIError, AuthenticationError, RateLimitError, APIConnectionError };
  await assert.rejects(generateWithClaude(fakeClient(new AuthenticationError(401, "x")), LESSON, { Anthropic }), (e) => e.status === 401 && /rejected/.test(e.message));
  await assert.rejects(generateWithClaude(fakeClient(new RateLimitError(429, "x")), LESSON, { Anthropic }), (e) => e.status === 429);
  await assert.rejects(generateWithClaude(fakeClient(new APIConnectionError("x")), LESSON, { Anthropic }), (e) => e.status === 503);
});
