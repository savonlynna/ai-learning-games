// Exports a teacher can hand on: one-file HTML game, printable worksheet,
// CSV / Quizlet files, and Game-Anything's knowledge.json.

import { toKnowledgeMap, rng, shuffle } from "./lesson-pack.js";

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function slug(s) {
  return (
    String(s || "lesson")
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/[\s_]+/g, "-")
      .slice(0, 50) || "lesson"
  );
}

const csvCell = (v) => {
  const s = String(v ?? "");
  // Neutralise spreadsheet formulas (CSV injection) and quote when needed.
  const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** Multiple-choice questions as CSV: question, 4 options, correct option number, explanation. */
export function questionsCsv(pack) {
  const rows = [["Question", "Option 1", "Option 2", "Option 3", "Option 4", "Correct option", "Explanation"]];
  for (const q of pack.questions) {
    const c = q.choices.slice(0, 4);
    while (c.length < 4) c.push("");
    rows.push([q.question, ...c, q.answer + 1, q.explanation]);
  }
  return "\uFEFF" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** Terms as tab-separated "term<TAB>definition" lines, the format Quizlet and Anki import. */
export function flashcardsTsv(pack) {
  const clean = (s) => String(s).replace(/[\t\r\n]+/g, " ");
  return pack.terms.map((t) => `${clean(t.term)}\t${clean(t.definition)}`).join("\n") + "\n";
}

export function knowledgeJson(pack) {
  return JSON.stringify(toKnowledgeMap(pack), null, 2) + "\n";
}

export function packJson(pack) {
  return JSON.stringify(pack, null, 2) + "\n";
}

/** A printable worksheet (print to PDF from the browser), with an answer key on the last page. */
export function worksheetHtml(pack, { seed = 3 } = {}) {
  const rand = rng(seed);
  const letters = "ABCD";
  const qs = pack.questions.slice(0, 10);
  const terms = pack.terms.slice(0, 8);
  const defs = shuffle(terms, rand);
  const tf = shuffle(pack.facts, rand)
    .slice(0, 6)
    .map((f) => ({ f, isFact: rand() < 0.5 }));
  const steps = pack.sequence.steps;
  const stepOrder = steps.length >= 3 ? shuffle(steps.map((_, i) => i), rand) : [];
  let n = 0;
  const section = (title, body) => `<section><h2>${++n}. ${esc(title)}</h2>${body}</section>`;

  const parts = [];
  if (qs.length)
    parts.push(
      section(
        "Choose the best answer",
        `<ol class="mcq">${qs
          .map(
            (q) =>
              `<li><p>${esc(q.question)}</p><ul>${q.choices.map((c, i) => `<li><span class="box">${letters[i]}</span> ${esc(c)}</li>`).join("")}</ul></li>`,
          )
          .join("")}</ol>`,
      ),
    );
  if (terms.length >= 3)
    parts.push(
      section(
        "Match each word to its meaning",
        `<table class="match"><tbody>${terms
          .map(
            (t, i) =>
              `<tr><td class="w">${i + 1}. ${esc(t.term)}</td><td class="blank">____</td><td>${letters.concat("EFGH")[i]}. ${esc(defs[i].definition)}</td></tr>`,
          )
          .join("")}</tbody></table>`,
      ),
    );
  if (tf.length)
    parts.push(
      section(
        "Myth or fact? Circle one",
        `<ol class="tf">${tf
          .map(({ f, isFact }) => `<li><span>${esc(isFact ? f.statement : f.misconception)}</span><b>Myth / Fact</b></li>`)
          .join("")}</ol>`,
      ),
    );
  if (stepOrder.length)
    parts.push(
      section(
        `${pack.sequence.title || "Put the steps in order"}: number them 1 to ${steps.length}`,
        `<ul class="seq">${stepOrder.map((i) => `<li><span class="box"></span> ${esc(steps[i])}</li>`).join("")}</ul>`,
      ),
    );

  const key = [];
  if (qs.length) key.push(`<p><b>Choose the best answer:</b> ${qs.map((q, i) => `${i + 1}&nbsp;${letters[q.answer]}`).join(", ")}</p>`);
  if (terms.length >= 3)
    key.push(
      `<p><b>Match:</b> ${terms.map((t, i) => `${i + 1}&nbsp;${"ABCDEFGH"[defs.findIndex((d) => d.term === t.term)]}`).join(", ")}</p>`,
    );
  if (tf.length) key.push(`<p><b>Myth or fact:</b> ${tf.map(({ isFact }, i) => `${i + 1}&nbsp;${isFact ? "Fact" : "Myth"}`).join(", ")}</p>`);
  if (stepOrder.length) key.push(`<p><b>Order:</b> ${stepOrder.map((i) => i + 1).join(", ")} (top to bottom)</p>`);

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(pack.title)} worksheet</title>
<style>
  @page { margin: 16mm; }
  body { font: 11.5pt/1.45 "Segoe UI", system-ui, sans-serif; color: #1d2a24; max-width: 720px; margin: 2rem auto; padding: 0 1rem; }
  header { display: flex; justify-content: space-between; align-items: end; border-bottom: 2px solid #1d2a24; padding-bottom: .5rem; margin-bottom: 1.2rem; }
  h1 { font-size: 20pt; margin: 0; letter-spacing: -.01em; }
  .meta { font-size: 10pt; color: #4b5a52; }
  .name { margin: 0 0 1.2rem; font-size: 10.5pt; }
  h2 { font-size: 12.5pt; margin: 1.4rem 0 .5rem; }
  ol, ul { padding-left: 1.3rem; }
  .mcq > li { margin-bottom: .7rem; break-inside: avoid; }
  .mcq p { margin: 0 0 .25rem; font-weight: 600; }
  .mcq ul { list-style: none; padding: 0; display: grid; grid-template-columns: 1fr 1fr; gap: .15rem 1rem; }
  .box { display: inline-block; min-width: 1.2em; height: 1.2em; border: 1.2px solid #1d2a24; border-radius: 3px; text-align: center; font-size: 9pt; line-height: 1.2em; margin-right: .3rem; }
  table.match { border-collapse: collapse; width: 100%; } .match td { padding: .3rem .4rem; vertical-align: top; } .match .w { font-weight: 600; white-space: nowrap; } .match .blank { color: #8a948e; }
  .tf li { margin: .35rem 0; display: flex; justify-content: space-between; gap: 1rem; } .tf b { white-space: nowrap; font-weight: 500; color: #4b5a52; }
  .seq { list-style: none; padding: 0; } .seq li { margin: .35rem 0; } .seq .box { min-width: 1.6em; height: 1.6em; }
  .key { break-before: page; border-top: 2px dashed #8a948e; margin-top: 2rem; padding-top: 1rem; font-size: 10.5pt; }
  footer { margin-top: 2rem; font-size: 8.5pt; color: #8a948e; }
  @media print { body { margin: 0; } .noprint { display: none; } }
</style></head><body>
<p class="noprint">Press Ctrl+P (or Cmd+P) to print or save as PDF.</p>
<header><div><h1>${esc(pack.title)}</h1><div class="meta">${esc([pack.subject, pack.level].filter(Boolean).join(", "))}</div></div></header>
<p class="name">Name: ______________________ &nbsp; Date: __________</p>
${parts.join("\n")}
<section class="key"><h2>Answer key</h2>${key.join("")}</section>
<footer>Made with Lesson Arcade by svlynna.</footer>
</body></html>`;
}

/**
 * One self-contained HTML file with every playable game for this lesson.
 * Works offline from a USB stick, a shared drive or an LMS file upload.
 */
export function standaloneGameHtml(pack, { gamesJs, playCss }) {
  // "</script" inside JSON would end the script tag early.
  const data = JSON.stringify(pack).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(pack.title)}: classroom games</title>
<style>
html, body { margin: 0; height: 100%; }
body { background: #f5f7f2; color: #1d2a24; font: 18px/1.45 "Segoe UI", system-ui, sans-serif; }
#menu { max-width: 960px; margin: 0 auto; padding: 2.5rem 1.5rem; }
#menu h1 { font: 800 2.2rem/1.1 "Segoe UI Variable Display", "Segoe UI", system-ui, sans-serif; letter-spacing: -.02em; margin: 0 0 .3rem; }
#menu .sub { margin: 0 0 2rem; color: #4b5a52; }
#menu .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 1rem; }
#menu button { text-align: left; font: inherit; color: #fff; border: 0; border-radius: 14px; padding: 1.1rem 1.2rem 1.3rem; cursor: pointer; min-height: 9rem; }
#menu button b { display: block; font-size: 1.25rem; margin-bottom: .35rem; }
#menu button span { font-size: .9rem; opacity: .92; }
#menu button:focus-visible { outline: 3px solid #1d2a24; outline-offset: 3px; }
.g-quiz-race { background: #3354d1; } .g-myth-or-fact { background: #c8336e; } .g-match-up { background: #11897a; } .g-sequence { background: #8a6400; }
#menu footer { margin-top: 2.5rem; font-size: .8rem; color: #6b7a72; }
#stage { min-height: 100%; }
${playCss}
</style></head><body>
<div id="menu"></div><div id="stage" hidden></div>
<script>${gamesJs.replace(/<\/script/gi, "<\\/script")}</script>
<script>
const PACK = ${data};
const menu = document.getElementById("menu"), stage = document.getElementById("stage");
let stop = null;
function showMenu() {
  if (stop) stop();
  stage.hidden = true; menu.hidden = false;
  const ids = ClassGames.available(PACK);
  menu.innerHTML = "";
  const h1 = document.createElement("h1"); h1.textContent = PACK.title;
  const sub = document.createElement("p"); sub.className = "sub"; sub.textContent = "Pick a game. Works offline, nothing to install.";
  const grid = document.createElement("div"); grid.className = "grid";
  for (const id of ids) {
    const b = document.createElement("button"); b.className = "g-" + id; b.type = "button";
    const t = document.createElement("b"); t.textContent = ClassGames.GAMES[id].name;
    const s = document.createElement("span"); s.textContent = ClassGames.GAMES[id].blurb;
    b.append(t, s); b.onclick = () => play(id); grid.append(b);
  }
  const foot = document.createElement("footer"); foot.textContent = "Made with Lesson Arcade by svlynna.";
  menu.append(h1, sub, grid, foot);
  grid.querySelector("button")?.focus();
}
function play(id) {
  menu.hidden = true; stage.hidden = false;
  stop = ClassGames.mount(stage, id, PACK, { onQuit: showMenu });
}
showMenu();
</script>
</body></html>`;
}
