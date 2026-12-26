import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createServer, safeJoin } from "../server/server.mjs";

const LESSON = fs.readFileSync(new URL("../app/samples/photosynthesis.md", import.meta.url), "utf8");
const PACK = {
  title: "P", subject: "", level: "", goal: "", objectives: [],
  terms: [], facts: [],
  questions: [1, 2, 3, 4].map((i) => ({ question: "Q" + i, choices: ["a", "b", "c", "d"], answer: 0, explanation: "", fact: -1 })),
  sequence: { title: "", steps: [] },
};
let off, live, base, liveBase, calls = 0;

const listen = (srv) => new Promise((r) => srv.listen(0, "127.0.0.1", () => r(`http://127.0.0.1:${srv.address().port}`)));
before(async () => {
  off = createServer();
  base = await listen(off);
  const client = { messages: { create: async () => { calls++; return { model: "claude-haiku-5-5", stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(PACK) }] }; } } };
  live = createServer({ client, perHour: 2 });
  liveBase = await listen(live);
});
after(() => { off.close(); live.close(); });

test("serves the studio and its modules", async () => {
  const r = await fetch(base + "/");
  assert.equal(r.status, 200);
  assert.match(await r.text(), /Lesson Arcade/);
  assert.equal((await fetch(base + "/lib/lesson-pack.js")).headers.get("content-type"), "text/javascript; charset=utf-8");
  assert.equal((await fetch(base + "/samples/photosynthesis.md")).status, 200);
});

test("sims catalogue, covers and game files", async () => {
  const sims = await (await fetch(base + "/sims/sims.json")).json();
  assert.ok(sims.length >= 6);
  const circuits = sims.find((s) => s.id === "circuits");
  assert.equal(circuits.title, "Light the Town");
  const cover = await fetch(base + "/sims/circuits/cover.webp");
  assert.equal(cover.headers.get("content-type"), "image/webp");
  const genetics = sims.find((s) => s.id === "genetics");
  assert.equal(genetics.cover, "cover.png", "falls back to key art");
  assert.equal((await fetch(base + "/sims/genetics/cover.png")).headers.get("content-type"), "image/png");
  assert.equal((await fetch(base + "/sims/genetics/cover.webp")).status, 404);
  assert.equal((await fetch(base + "/sims/circuits/game/index.html")).status, 200);
  assert.equal((await fetch(base + "/sims/circuits/ga.json")).status, 404, "only game/ is exposed");
  assert.equal((await fetch(base + "/sims/bridge/game/index.html")).status, 404, "only listed sims");
});

test("refuses path traversal", async () => {
  for (const p of ["/..%2f..%2fpackage.json", "/%2e%2e/%2e%2e/LICENSE", "/sims/circuits/game/..%2f..%2f..%2fREADME.md"]) {
    const r = await fetch(base + p);
    assert.ok([400, 404].includes(r.status), p + " → " + r.status);
  }
  const root = path.resolve("/srv/app");
  assert.equal(safeJoin(root, "/../etc/passwd"), path.join(root, "etc", "passwd"));
  assert.equal(safeJoin(root, "/%E0%A4%A"), null);
});

test("live generation: off without a key, on with one, rate-limited", async () => {
  assert.deepEqual(await (await fetch(base + "/api/info")).json(), { live: false, model: "claude-haiku-5-5" });
  const r = await fetch(base + "/api/generate", { method: "POST", body: JSON.stringify({ lesson: LESSON }) });
  assert.equal(r.status, 503);

  assert.equal((await (await fetch(liveBase + "/api/info")).json()).live, true);
  const post = (body) => fetch(liveBase + "/api/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body });
  const good = await post(JSON.stringify({ lesson: LESSON }));
  assert.equal(good.status, 200);
  assert.equal((await good.json()).pack.questions.length, 4);
  assert.equal((await post("not json")).status, 400);
  assert.equal((await post(JSON.stringify({ lesson: LESSON }))).status, 429, "third call in the hour");
  assert.equal(calls, 1);
});
