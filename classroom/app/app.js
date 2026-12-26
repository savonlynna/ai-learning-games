// Lesson Arcade studio: Lesson → Review → Play → Share, plus Simulations.
// Runs in three places with the same code:
//   - desktop app (window.svlynnaDesktop bridge, Claude key kept in the main process)
//   - web server  (server.mjs: /api/generate uses the server's ANTHROPIC_API_KEY)
//   - static host (demo mode only)

import { normalizePack, validatePack } from "./lib/lesson-pack.js";
import { generateOffline } from "./lib/offline-generator.js";
import { esc, slug, questionsCsv, flashcardsTsv, knowledgeJson, packJson, worksheetHtml, standaloneGameHtml } from "./lib/export.js";

const G = window.ClassGames;
const desk = window.svlynnaDesktop || null;
const view = document.getElementById("view");
// DOM append() prints null as text; drop empty slots.
const put = (...nodes) => view.append(...nodes.filter((n) => n != null && n !== false));
const overlay = document.getElementById("overlay");
const stage = document.getElementById("stage");

const SAMPLES = [
  { file: "photosynthesis.md", title: "How plants make food", meta: "Science, Grade 6" },
  { file: "equivalent-fractions.md", title: "Equivalent fractions", meta: "Maths, Year 4" },
  { file: "persuasive-writing.md", title: "Persuasive writing techniques", meta: "English, Grade 7" },
];
const GAME_TAB = { questions: "var(--quiz)", facts: "var(--myth)", terms: "var(--match)", steps: "var(--seq)" };

const store = {
  get(k, d) { try { return JSON.parse(localStorage.getItem("la." + k)) ?? d; } catch { return d; } },
  set(k, v) { localStorage.setItem("la." + k, JSON.stringify(v)); },
};

const state = {
  lesson: store.get("lesson", ""),
  pack: store.get("pack", null),
  history: store.get("history", []),
  mode: store.get("mode", "demo"),
  live: { available: false, kind: desk ? "desktop" : "none", model: "", hasKey: false },
  tab: "questions",
  busy: false,
  error: "",
  stopGame: null,
};

// ---- tiny DOM helper -------------------------------------------------------
function h(tag, attrs = {}, children = []) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "style") el.style.cssText = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of [].concat(children)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

function savePack() {
  store.set("pack", state.pack);
}

// ---- backend ---------------------------------------------------------------
async function detectLive() {
  if (desk) {
    const s = await desk.keyStatus();
    state.live = { available: s.canEncrypt, kind: "desktop", model: s.model, hasKey: s.hasKey };
  } else {
    try {
      const r = await fetch("api/info");
      if (r.ok) {
        const info = await r.json();
        state.live = { available: !!info.live, kind: "server", model: info.model, hasKey: !!info.live };
      }
    } catch { /* static hosting: demo only */ }
  }
  if (state.mode === "live" && !state.live.hasKey) state.mode = "demo";
  renderMode();
}

async function generate(text) {
  if (state.mode === "demo") {
    await new Promise((r) => setTimeout(r, 350)); // let the button state show
    return generateOffline(text, { seed: text.length });
  }
  if (desk) return normalizePack((await desk.generate(text)).pack);
  const r = await fetch("api/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lesson: text }) });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(body.error || `The server returned ${r.status}.`);
  return normalizePack(body.pack);
}

// ---- router ----------------------------------------------------------------
const ROUTES = { lesson: renderLesson, review: renderReview, play: renderPlay, share: renderShare, sims: renderSims };

function route() {
  let name = location.hash.slice(1) || "lesson";
  if (!ROUTES[name]) name = "lesson";
  if (["review", "play", "share"].includes(name) && !state.pack) name = "lesson";
  closeOverlay();
  document.querySelectorAll("[data-step]").forEach((a) => {
    const on = a.dataset.step === name;
    if (a.classList.contains("sims-link")) a.toggleAttribute("aria-current", on), on && a.setAttribute("aria-current", "page");
    else on ? a.setAttribute("aria-current", "step") : a.removeAttribute("aria-current");
    if (["review", "play", "share"].includes(a.dataset.step)) a.classList.toggle("is-disabled", !state.pack);
  });
  view.innerHTML = "";
  ROUTES[name]();
  view.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", route);
const go = (name) => (location.hash === "#" + name ? route() : (location.hash = name));

// ---- 1. Lesson -------------------------------------------------------------
function renderLesson() {
  const ta = h("textarea", {
    id: "lesson-text",
    "aria-label": "Lesson text",
    placeholder: "Paste your lesson notes, a textbook section or a worksheet here.\n\nHeadings, key-word definitions and numbered steps make the best games.",
    value: state.lesson,
  });
  const count = h("span", { class: "count" });
  const btn = h("button", { class: "btn big", type: "button", onclick: run }, "Make the games");
  const err = h("p", { class: "error", role: "alert" }, state.error);
  const updateCount = () => {
    const words = (ta.value.match(/\S+/g) || []).length;
    count.textContent = words ? `${words} words` : "";
    btn.disabled = state.busy || words < 30;
  };
  ta.addEventListener("input", () => { state.lesson = ta.value; store.set("lesson", ta.value); updateCount(); });

  const paste = h("div", { class: "paste" }, [ta, h("div", { class: "row" }, [count, h("div", { class: "row" }, [
    h("label", { class: "btn ghost", tabindex: "0", onkeydown: (e) => (e.key === "Enter" || e.key === " ") && e.currentTarget.click() }, [
      "Open a file",
      h("input", { type: "file", accept: ".txt,.md,.markdown,text/plain", hidden: true, onchange: (e) => readFile(e.target.files[0]) }),
    ]),
    btn,
  ])]), err]);
  paste.addEventListener("dragover", (e) => { e.preventDefault(); paste.classList.add("is-drop"); });
  paste.addEventListener("dragleave", () => paste.classList.remove("is-drop"));
  paste.addEventListener("drop", (e) => { e.preventDefault(); paste.classList.remove("is-drop"); readFile(e.dataTransfer.files[0]); });

  async function readFile(file) {
    if (!file) return;
    if (!/\.(txt|md|markdown)$/i.test(file.name) && file.type !== "text/plain") {
      err.textContent = "Open a .txt or .md file. For Word or PDF, copy the text and paste it here.";
      return;
    }
    ta.value = await file.text();
    ta.dispatchEvent(new Event("input"));
  }

  async function run() {
    state.busy = true; state.error = ""; err.textContent = "";
    btn.disabled = true;
    btn.replaceChildren(h("span", { class: "busy", "aria-hidden": "true" }), state.mode === "live" ? "Claude is writing the games…" : "Making the games…");
    try {
      const pack = await generate(ta.value);
      const check = validatePack(pack);
      if (!check.ok) throw new Error("The lesson didn't give enough material for any game. Add key words with definitions, facts or numbered steps.");
      state.pack = pack;
      state.tab = "questions";
      savePack();
      go("review");
    } catch (e) {
      state.error = e.message || String(e);
      err.textContent = state.error;
    } finally {
      state.busy = false;
      btn.replaceChildren("Make the games");
      updateCount();
    }
  }

  const samples = h("div", { class: "samples" }, SAMPLES.map((s) =>
    h("button", { class: "sample", type: "button", onclick: async () => {
      const r = await fetch("samples/" + s.file);
      ta.value = await r.text();
      ta.dispatchEvent(new Event("input"));
      ta.focus();
    } }, [h("b", {}, s.title), h("span", {}, s.meta)])));

  put(
    h("h1", {}, "Turn today's lesson into four classroom games."),
    h("p", { class: "lede" }, "Paste the lesson. You get a quiz race, a myth-or-fact round, a word match and a sequencing game to play on the board, plus a printable worksheet."),
    h("div", { class: "lesson" }, [
      paste,
      h("aside", { class: "aside" }, [
        h("h3", {}, "No lesson to hand? Try one"),
        samples,
        h("h3", {}, "What works best"),
        h("ul", { class: "howto" }, [
          h("li", {}, "Key words written as “X is …” or “X: …”"),
          h("li", {}, "Clear factual sentences"),
          h("li", {}, "A process as a numbered list"),
          h("li", {}, state.mode === "live" ? "Live mode: Claude also writes the misconceptions students really have." : "Demo mode uses text rules. Switch to Live for questions written by Claude."),
        ]),
      ]),
    ]),
  );
  updateCount();
}

// ---- 2. Review -------------------------------------------------------------
function renderReview() {
  const p = state.pack;
  const check = validatePack(p);
  const field = (label, value, onInput, { area = false } = {}) => [
    h("label", {}, label),
    area
      ? h("textarea", { rows: 2, value, oninput: (e) => { onInput(e.target.value); savePack(); } })
      : h("input", { type: "text", value, oninput: (e) => { onInput(e.target.value); savePack(); } }),
  ];
  const del = (list, i) => h("button", { class: "del", type: "button", "aria-label": "Delete item " + (i + 1), onclick: () => { list.splice(i, 1); savePack(); renderReviewBody(); } }, "Delete");

  const tabs = [
    ["questions", "Quiz questions", p.questions.length],
    ["facts", "Myths and facts", p.facts.length],
    ["terms", "Key words", p.terms.length],
    ["steps", "Steps", p.sequence.steps.length],
  ];
  const tabBar = h("div", { class: "tabs", role: "tablist" });
  const body = h("div", { id: "tab-body", role: "tabpanel" });

  function renderTabs() {
    tabBar.replaceChildren(...tabs.map(([id, label]) => {
      const n = id === "steps" ? p.sequence.steps.length : p[id].length;
      return h("button", { role: "tab", type: "button", "aria-selected": String(state.tab === id), style: `--tab:${GAME_TAB[id]}`, onclick: () => { state.tab = id; renderTabs(); renderReviewBody(); } }, [label, h("small", {}, String(n))]);
    }));
  }

  function renderReviewBody() {
    renderTabs();
    body.innerHTML = "";
    const add = (label, fn) => h("div", { class: "row", style: "margin-top:.8rem" }, h("button", { class: "btn ghost", type: "button", onclick: () => { fn(); savePack(); renderReviewBody(); } }, label));
    let items = [];
    if (state.tab === "questions") {
      items = p.questions.map((q, i) => h("div", { class: "item" }, [
        h("span", { class: "n" }, i + 1),
        h("div", {}, [
          ...field("Question", q.question, (v) => (q.question = v), { area: true }),
          h("label", {}, "Choices (select the right one)"),
          h("div", { class: "choices" }, q.choices.map((c, k) => h("div", { class: "choice" }, [
            h("input", { type: "radio", name: "q" + i, checked: k === q.answer, "aria-label": "Correct answer", onchange: () => { q.answer = k; savePack(); } }),
            h("input", { type: "text", value: c, "aria-label": "Choice " + (k + 1), oninput: (e) => { q.choices[k] = e.target.value; savePack(); } }),
          ]))),
          ...field("Explanation shown after answering", q.explanation, (v) => (q.explanation = v), { area: true }),
        ]),
        del(p.questions, i),
      ]));
      body.append(...items, add("Add a question", () => p.questions.push({ question: "", choices: ["", "", "", ""], answer: 0, explanation: "", fact: -1 })));
    } else if (state.tab === "facts") {
      items = p.facts.map((f, i) => h("div", { class: "item" }, [
        h("span", { class: "n" }, i + 1),
        h("div", {}, [
          ...field("Fact (true, from the lesson)", f.statement, (v) => (f.statement = v), { area: true }),
          ...field("Myth (what students often believe)", f.misconception, (v) => (f.misconception = v), { area: true }),
          ...field("Why the myth is wrong", f.explanation, (v) => (f.explanation = v), { area: true }),
        ]),
        del(p.facts, i),
      ]));
      body.append(...items, add("Add a myth and fact", () => p.facts.push({ statement: "", misconception: "", explanation: "", source: "" })));
    } else if (state.tab === "terms") {
      items = p.terms.map((t, i) => h("div", { class: "item" }, [
        h("span", { class: "n" }, i + 1),
        h("div", {}, [...field("Word", t.term, (v) => (t.term = v)), ...field("Meaning", t.definition, (v) => (t.definition = v), { area: true })]),
        del(p.terms, i),
      ]));
      body.append(...items, add("Add a key word", () => p.terms.push({ term: "", definition: "" })));
    } else {
      body.append(h("div", { class: "item", style: "grid-template-columns:1fr" }, h("div", {}, field("What the steps describe", p.sequence.title, (v) => (p.sequence.title = v)))));
      items = p.sequence.steps.map((s, i) => h("div", { class: "item" }, [
        h("span", { class: "n" }, i + 1),
        h("div", {}, field("Step " + (i + 1), s, (v) => (p.sequence.steps[i] = v), { area: true })),
        del(p.sequence.steps, i),
      ]));
      if (!items.length) body.append(h("p", { class: "empty" }, "This lesson has no steps in order, so the Sequence game is off. Add steps to turn it on."));
      body.append(...items, add("Add a step", () => p.sequence.steps.push("")));
    }
  }

  const title = h("input", { class: "title", type: "text", value: p.title, "aria-label": "Lesson title", oninput: (e) => { p.title = e.target.value; savePack(); } });
  const madeBy = p.generator === "claude" ? `Written by Claude (${p.model || "live"})` : "Made offline with text rules";
  put(
    h("div", { class: "pack-head" }, [
      h("div", {}, [title, h("div", { class: "pack-meta" }, [[p.subject, p.level].filter(Boolean).join(", ") || "Lesson", h("span", { class: "badge" }, madeBy)])]),
      h("button", { class: "btn big", type: "button", onclick: () => go("play") }, "Play the games"),
    ]),
    h("p", { class: "lede", style: "margin-bottom:1.2rem" }, "Check everything before it goes on the board. Edits save as you type."),
    check.problems.length ? h("div", { class: "problems" }, [h("b", {}, "Worth a look"), h("ul", {}, check.problems.map((t) => h("li", {}, t)))]) : null,
    tabBar,
    body,
  );
  renderReviewBody();
}

// ---- 3. Play ---------------------------------------------------------------
function renderPlay() {
  const p = state.pack;
  const ok = new Set(G.available(p));
  const why = { "quiz-race": "Needs 4 questions", "myth-or-fact": "Needs 3 myths and facts", "match-up": "Needs 3 key words", sequence: "Needs 3 steps in order" };
  const tiles = Object.entries(G.GAMES).map(([id, g]) =>
    h("button", { class: "game g-" + id, type: "button", disabled: !ok.has(id), onclick: () => startGame(id) }, [
      h("div", {}, [h("b", {}, g.name), h("p", {}, g.blurb)]),
      h("span", { class: "go" }, ok.has(id) ? "Play" : why[id]),
    ]));
  const rows = state.history.filter((r) => r.title === p.title).slice(0, 8);
  put(
    h("h1", {}, p.title),
    h("p", { class: "lede" }, "Put it on the projector and play as a class, or let students play on their own devices. Number keys and M / F work as shortcuts."),
    h("div", { class: "games" }, tiles),
    h("h2", {}, "Recent rounds"),
    rows.length
      ? h("table", { class: "history" }, [
          h("thead", {}, h("tr", {}, ["Game", "Right first time", "Missed", "When"].map((t) => h("th", {}, t)))),
          h("tbody", {}, rows.map((r) => h("tr", {}, [
            h("td", {}, G.GAMES[r.game].name),
            h("td", { class: "num" }, [h("span", { class: "bar", style: `width:${Math.max(4, r.percent * 0.8)}px` }), `${r.correct} / ${r.total} (${r.percent}%)`]),
            h("td", {}, r.missed.length ? r.missed.map((m) => m.item).slice(0, 2).join("; ") + (r.missed.length > 2 ? "…" : "") : "None"),
            h("td", { class: "num" }, new Date(r.at).toLocaleString([], { dateStyle: "short", timeStyle: "short" })),
          ]))),
        ])
      : h("p", { class: "empty" }, "Results from each round show up here, with the items the class missed, so you know what to go over again."),
  );
}

function startGame(id) {
  overlay.hidden = false;
  document.body.style.overflow = "hidden";
  state.stopGame = G.mount(stage, id, state.pack, {
    onQuit: () => closeOverlay(true),
    onFinish: (r) => {
      state.history.unshift(r);
      state.history = state.history.slice(0, 50);
      store.set("history", state.history);
    },
  });
}

function closeOverlay(rerender) {
  if (state.stopGame) state.stopGame();
  state.stopGame = null;
  if (overlay.hidden) return;
  overlay.hidden = true;
  stage.innerHTML = "";
  overlay.querySelector("iframe")?.remove();
  overlay.querySelector(".frame-bar")?.remove();
  document.body.style.overflow = "";
  if (rerender) route();
}
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !overlay.hidden && !document.querySelector("dialog[open]")) closeOverlay(true); });

// ---- 4. Share --------------------------------------------------------------
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h("a", { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

async function assets() {
  const [gamesJs, playCss] = await Promise.all([fetch("games.js").then((r) => r.text()), fetch("play.css").then((r) => r.text())]);
  return { gamesJs, playCss };
}

function showFrame(title, html, { print = false } = {}) {
  overlay.hidden = false;
  document.body.style.overflow = "hidden";
  // Only HTML this app generated goes in here (lesson text is escaped in
  // export.js). The worksheet gets no scripts; the game preview needs them.
  // Same origin keeps the frame in-process and lets the parent call print().
  const frame = h("iframe", { title, sandbox: print ? "allow-modals allow-same-origin" : "allow-scripts allow-same-origin" });
  const bar = h("div", { class: "frame-bar" }, [
    h("b", {}, title),
    h("div", { class: "row" }, [
      print ? h("button", { type: "button", onclick: () => frame.contentWindow.print() }, "Print or save as PDF") : null,
      h("button", { type: "button", onclick: () => closeOverlay(false) }, "Close"),
    ]),
  ]);
  frame.srcdoc = html;
  overlay.append(bar, frame);
}

function renderShare() {
  const p = state.pack;
  const base = slug(p.title);
  const card = (title, text, buttons, lead = false) =>
    h("div", { class: "export" + (lead ? " lead" : "") }, [h("div", {}, [h("h3", {}, title), h("p", {}, text)]), h("div", { class: "row" }, buttons)]);
  const btn = (label, fn, ghost = false) => h("button", { class: "btn" + (ghost ? " ghost" : ""), type: "button", onclick: fn }, label);

  put(
    h("h1", {}, "Share the games"),
    h("p", { class: "lede" }, "Everything below works without an account. The one-file game runs offline from a shared drive, a USB stick or your learning platform."),
    h("div", { class: "exports" }, [
      card("All four games in one HTML file", "Students double-click it and play in any browser, offline. Upload it to Google Classroom, Teams or Moodle as a file.", [
        btn("Preview", async () => showFrame(p.title, standaloneGameHtml(p, await assets())), true),
        btn("Download game", async () => download(`${base}-games.html`, standaloneGameHtml(p, await assets()), "text/html")),
      ], true),
      card("Printable worksheet", "Multiple choice, word match, myth or fact and sequencing, with an answer key on the last page.", [
        btn("Preview and print", () => showFrame("Worksheet", worksheetHtml(p), { print: true }), true),
        btn("Download", () => download(`${base}-worksheet.html`, worksheetHtml(p), "text/html")),
      ]),
      card("Quiz questions as CSV", "Question, four options, correct option and explanation. Opens in Excel or Google Sheets; easy to adapt for Kahoot or Blooket imports.", [
        btn("Download CSV", () => download(`${base}-questions.csv`, questionsCsv(p), "text/csv")),
      ]),
      card("Flashcards for Quizlet or Anki", "Key words and meanings, one per line, tab-separated: paste into Quizlet's import box or import into Anki.", [
        btn("Download TXT", () => download(`${base}-flashcards.txt`, flashcardsTsv(p), "text/plain")),
      ]),
      card("Game-Anything knowledge map", "The lesson's facts and misconceptions as knowledge.json, the starting point for building a full simulation game with the Game-Anything toolkit.", [
        btn("Download JSON", () => download("knowledge.json", knowledgeJson(p), "application/json")),
      ]),
      card("Lesson pack", "Everything in this lesson, to back up, share with a colleague or open again later.", [
        btn("Download pack", () => download(`${base}.lesson.json`, packJson(p), "application/json")),
      ]),
    ]),
    h("p", { class: "import" }, [
      "Got a lesson pack from a colleague? ",
      h("label", { class: "btn ghost", tabindex: "0", onkeydown: (e) => (e.key === "Enter" || e.key === " ") && e.currentTarget.click() }, [
        "Open a lesson pack",
        h("input", { type: "file", accept: ".json,application/json", hidden: true, onchange: (e) => importPack(e.target.files[0]) }),
      ]),
    ]),
  );
}

async function importPack(file) {
  if (!file) return;
  try {
    const pack = normalizePack(JSON.parse(await file.text()), {});
    if (!validatePack(pack).ok) throw new Error("no playable content");
    state.pack = pack;
    savePack();
    go("review");
  } catch (e) {
    alert("That file isn't a lesson pack this app can open (" + e.message + ").");
  }
}

// ---- Simulations (Game-Anything games) ------------------------------------
async function renderSims() {
  put(
    h("h1", {}, "Simulation games for deeper units"),
    h("p", { class: "lede" }, "Longer games from the Game-Anything project, where the subject's real rules are the game rules. Good for a whole lesson or homework. They are in English and Chinese."),
  );
  let sims = [];
  try { sims = await (await fetch("sims/sims.json")).json(); } catch { /* none bundled */ }
  if (!sims.length) {
    put(h("p", { class: "empty" }, "No simulations are bundled with this build. Run the server from the repository to play all of them."));
    return;
  }
  put(h("div", { class: "sims" }, sims.map((s) => h("article", { class: "sim" }, [
    h("img", { src: `sims/${s.id}/${s.cover || "cover.webp"}`, alt: "", loading: "lazy" }),
    h("div", {}, [
      h("h3", {}, s.title),
      h("p", {}, s.domain),
      h("div", { class: "row" }, [h("small", {}, `${s.subject}${s.minutes ? `, about ${s.minutes} min` : ""}`), h("button", { class: "btn", type: "button", onclick: () => openSim(s) }, "Play")]),
    ]),
  ]))));
}

function openSim(s) {
  overlay.hidden = false;
  document.body.style.overflow = "hidden";
  const bar = h("div", { class: "frame-bar" }, [h("b", {}, s.title), h("button", { type: "button", onclick: () => closeOverlay(false) }, "Close")]);
  overlay.append(bar, h("iframe", { title: s.title, src: `sims/${s.id}/${s.entry}?lang=en`, allow: "fullscreen; autoplay" }));
}

// ---- settings / mode -------------------------------------------------------
const dlg = document.getElementById("settings");
const modePill = document.getElementById("mode");

function renderMode() {
  const live = state.mode === "live";
  modePill.classList.toggle("is-live", live);
  modePill.replaceChildren(h("span", { class: "dot", "aria-hidden": "true" }), live ? "Live: Claude" : "Demo mode, offline", h("span", { class: "muted" }, " · change"));
}

async function refreshKeyStatus() {
  const status = document.getElementById("key-status");
  if (desk) {
    const s = await desk.keyStatus();
    state.live.hasKey = s.hasKey;
    status.textContent = s.canEncrypt ? (s.hasKey ? "A key is saved." : "No key saved.") : "This computer has no secure key storage, so live mode is unavailable.";
  }
  const liveRadio = dlg.querySelector('input[value="live"]');
  liveRadio.disabled = !state.live.hasKey;
  document.getElementById("live-label").classList.toggle("is-disabled", !state.live.hasKey);
  dlg.querySelector(`input[value="${state.mode}"]`).checked = true;
}

modePill.addEventListener("click", async () => {
  document.getElementById("key-box").hidden = !desk;
  const note = document.getElementById("server-note");
  note.hidden = !!desk;
  note.textContent = state.live.kind === "server"
    ? (state.live.available ? `Live mode uses the server's Claude key (${state.live.model}).` : "Live mode is off: the server has no ANTHROPIC_API_KEY set.")
    : "Live mode needs the desktop app or the Lesson Arcade server. This copy runs in demo mode only.";
  await refreshKeyStatus();
  dlg.showModal();
});
dlg.addEventListener("change", (e) => {
  if (e.target.name === "mode") { state.mode = e.target.value; store.set("mode", state.mode); renderMode(); }
});
document.getElementById("key-save").addEventListener("click", async () => {
  const input = document.getElementById("key");
  try {
    await desk.saveKey(input.value);
    input.value = "";
    await refreshKeyStatus();
    state.mode = "live"; store.set("mode", "live");
    dlg.querySelector('input[value="live"]').checked = true;
    renderMode();
  } catch (e) {
    document.getElementById("key-status").textContent = e.message;
  }
});
document.getElementById("key-clear").addEventListener("click", async () => {
  await desk.clearKey();
  state.mode = "demo"; store.set("mode", "demo");
  await refreshKeyStatus();
  renderMode();
});

// For the desktop screenshot script and tests.
window.LA = { state, go, startGame, generateOffline, setPack: (p) => { state.pack = p; savePack(); }, showFrame, worksheetHtml };

renderMode();
route();
detectLive();
