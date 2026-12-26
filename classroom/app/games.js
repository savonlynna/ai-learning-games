// Lesson Arcade — the four classroom games.
//
// A plain script with no imports: the app loads it, and "Export as one HTML
// file" inlines it next to the lesson pack so the game runs anywhere offline.
// API: ClassGames.mount(stage, gameId, pack, { seed, onFinish, onQuit }) → cleanup fn

(function (global) {
  "use strict";

  const GAMES = {
    "quiz-race": { name: "Quiz Race", blurb: "Beat the clock. Faster right answers score more, streaks add a bonus.", need: "questions" },
    "myth-or-fact": { name: "Myth or Fact", blurb: "One statement at a time: is it what the lesson says, or a common mix-up?", need: "facts" },
    "match-up": { name: "Match-up", blurb: "Pair each key word with its meaning in as few tries as possible.", need: "terms" },
    sequence: { name: "Sequence", blurb: "Put the steps of the process in the right order.", need: "steps" },
  };

  // ---- helpers -------------------------------------------------------------
  function rng(seed) {
    let a = seed >>> 0 || 1;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(list, rand) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      const t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  function h(tag, attrs, children) {
    const el = document.createElement(tag);
    for (const k in attrs || {}) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === "class") el.className = v;
      else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
      else if (k === "text") el.textContent = v;
      else el.setAttribute(k, v === true ? "" : v);
    }
    for (const c of [].concat(children == null ? [] : children)) {
      if (c == null || c === false) continue;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
    return el;
  }
  const reduceMotion = () => global.matchMedia && global.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function available(pack) {
    return Object.keys(GAMES).filter((id) => {
      if (id === "quiz-race") return pack.questions.length >= 4;
      if (id === "myth-or-fact") return pack.facts.length >= 3;
      if (id === "match-up") return pack.terms.length >= 3;
      return pack.sequence && pack.sequence.steps.length >= 3;
    });
  }

  // Shared frame: header with game name, progress and score; body; live region.
  function frame(stage, id, pack, onQuit) {
    stage.innerHTML = "";
    stage.className = "cg-stage cg-" + id;
    const progress = h("span", { class: "cg-progress" });
    const score = h("span", { class: "cg-score", "aria-live": "polite" });
    const quit = h("button", { class: "cg-quit", type: "button", onclick: () => onQuit && onQuit() }, "Exit game");
    const head = h("header", { class: "cg-head" }, [
      h("div", { class: "cg-title" }, [h("b", {}, GAMES[id].name), h("span", {}, pack.title)]),
      h("div", { class: "cg-meta" }, [progress, score, onQuit ? quit : null]),
    ]);
    const body = h("main", { class: "cg-body" });
    const live = h("div", { class: "cg-sr", "aria-live": "assertive" });
    stage.append(head, body, live);
    return { body, progress, score, live };
  }

  function results(f, id, pack, r, opts) {
    const pct = r.total ? Math.round((100 * r.correct) / r.total) : 0;
    const verdict = pct >= 90 ? "Mastered" : pct >= 70 ? "Nearly there" : pct >= 40 ? "Getting there" : "Needs another look";
    f.progress.textContent = "Finished";
    f.body.innerHTML = "";
    const missed = r.missed.length
      ? h("section", { class: "cg-reteach" }, [
          h("h3", {}, "To go over again"),
          h("ul", {}, r.missed.map((m) => h("li", {}, [h("b", {}, m.item), m.note ? h("span", {}, m.note) : null]))),
        ])
      : h("p", { class: "cg-allright" }, "Nothing missed. Every item was right first time.");
    const again = h("button", { class: "cg-primary", type: "button", onclick: () => opts.restart() }, "Play again");
    f.body.append(
      h("section", { class: "cg-results" }, [
        h("p", { class: "cg-verdict" }, verdict),
        h("p", { class: "cg-big" }, [h("b", {}, r.correct + " / " + r.total), " right first time"]),
        r.points != null ? h("p", { class: "cg-points" }, r.points.toLocaleString() + " points") : null,
        missed,
        h("div", { class: "cg-actions" }, [again]),
      ]),
    );
    again.focus();
    if (opts.onFinish) opts.onFinish(Object.assign({ game: id, title: pack.title, percent: pct, at: Date.now() }, r));
  }

  // ---- Quiz Race -----------------------------------------------------------
  function quizRace(f, pack, opts) {
    const rand = rng(opts.seed);
    const qs = shuffle(pack.questions, rand).slice(0, 10);
    const SECONDS = opts.seconds || 20;
    let i = 0, points = 0, streak = 0, correct = 0, timer = null, answered = false, started = 0;
    const missed = [];
    const keyHandler = (e) => {
      if (/^[1-4]$/.test(e.key) && !answered) {
        const b = f.body.querySelectorAll(".cg-choice")[Number(e.key) - 1];
        if (b) b.click();
      }
    };
    document.addEventListener("keydown", keyHandler);

    function show() {
      answered = false;
      const q = qs[i];
      f.progress.textContent = "Question " + (i + 1) + " of " + qs.length;
      f.score.textContent = points.toLocaleString() + " pts" + (streak > 1 ? " · streak " + streak : "");
      const bar = h("div", { class: "cg-timer" }, h("i", {}));
      const choices = q.choices.map((c, k) =>
        h("button", { class: "cg-choice cg-c" + k, type: "button", onclick: () => answer(k) }, [h("kbd", {}, String(k + 1)), h("span", {}, c)]),
      );
      f.body.innerHTML = "";
      f.body.append(bar, h("h2", { class: "cg-q" }, q.question), h("div", { class: "cg-choices" }, choices), h("div", { class: "cg-feedback" }));
      choices[0].focus({ preventScroll: true });
      started = performance.now();
      const fill = bar.firstChild;
      clearInterval(timer);
      timer = setInterval(() => {
        const left = Math.max(0, 1 - (performance.now() - started) / (SECONDS * 1000));
        fill.style.transform = "scaleX(" + left + ")";
        if (left === 0) answer(-1);
      }, 100);
    }

    function answer(k) {
      if (answered) return;
      answered = true;
      clearInterval(timer);
      const q = qs[i];
      const right = k === q.answer;
      const btns = f.body.querySelectorAll(".cg-choice");
      btns.forEach((b, n) => {
        b.disabled = true;
        if (n === q.answer) b.classList.add("is-right");
        else if (n === k) b.classList.add("is-wrong");
      });
      if (right) {
        const left = Math.max(0, 1 - (performance.now() - started) / (SECONDS * 1000));
        streak += 1;
        correct += 1;
        points += 500 + Math.round(500 * left) + (streak > 1 ? 100 * Math.min(streak - 1, 5) : 0);
      } else {
        streak = 0;
        const ans = q.choices[q.answer].replace(/[.!?]+$/, "");
        const why = q.explanation && q.explanation.replace(/[.!?]+$/, "") !== ans ? q.explanation : "";
        // Explanations often restate the answer; only prefix it when they don't.
        const note = why && why.toLowerCase().includes(ans.toLowerCase()) ? why : "Answer: " + ans + "." + (why ? " " + why : "");
        missed.push({ item: q.question, note: note });
      }
      f.score.textContent = points.toLocaleString() + " pts" + (streak > 1 ? " · streak " + streak : "");
      const verdict = k === -1 ? "Time's up." : right ? "Right!" : "Not quite.";
      f.live.textContent = verdict + " The answer is " + q.choices[q.answer] + ".";
      const next = h("button", { class: "cg-primary", type: "button", onclick: () => { i += 1; i < qs.length ? show() : finish(); } },
        i + 1 < qs.length ? "Next question" : "See results");
      f.body.querySelector(".cg-feedback").append(
        h("p", { class: right ? "cg-ok" : "cg-no" }, [h("b", {}, verdict + " "), q.explanation || ""]),
        next,
      );
      next.focus({ preventScroll: true });
    }

    function finish() {
      results(f, "quiz-race", pack, { correct, total: qs.length, points, missed }, opts);
    }
    show();
    return () => { clearInterval(timer); document.removeEventListener("keydown", keyHandler); };
  }

  // ---- Myth or Fact --------------------------------------------------------
  function mythOrFact(f, pack, opts) {
    const rand = rng(opts.seed);
    // Each idea appears once, as the true statement or as the myth (about half each).
    const cards = shuffle(pack.facts, rand).slice(0, 10).map((fact) => {
      const isFact = rand() < 0.5;
      return { fact, isFact, text: isFact ? fact.statement : fact.misconception };
    });
    let i = 0, correct = 0, answered = false;
    const missed = [];
    const keyHandler = (e) => {
      if (answered) return;
      if (e.key === "m" || e.key === "M" || e.key === "ArrowLeft") pick(false);
      if (e.key === "f" || e.key === "F" || e.key === "ArrowRight") pick(true);
    };
    document.addEventListener("keydown", keyHandler);

    function show() {
      answered = false;
      const c = cards[i];
      f.progress.textContent = "Card " + (i + 1) + " of " + cards.length;
      f.score.textContent = correct + " right";
      const myth = h("button", { class: "cg-mf cg-myth", type: "button", onclick: () => pick(false) }, [h("kbd", {}, "M"), "Myth"]);
      const fact = h("button", { class: "cg-mf cg-fact", type: "button", onclick: () => pick(true) }, [h("kbd", {}, "F"), "Fact"]);
      f.body.innerHTML = "";
      f.body.append(
        h("blockquote", { class: "cg-card" }, c.text),
        h("div", { class: "cg-mf-row" }, [myth, fact]),
        h("div", { class: "cg-feedback" }),
      );
      myth.focus({ preventScroll: true });
    }

    function pick(saidFact) {
      if (answered) return;
      answered = true;
      const c = cards[i];
      const right = saidFact === c.isFact;
      if (right) correct += 1;
      else missed.push({ item: c.fact.misconception, note: "Myth. " + (c.fact.explanation || c.fact.statement) });
      f.body.querySelectorAll(".cg-mf").forEach((b) => (b.disabled = true));
      f.body.querySelector(saidFact ? ".cg-fact" : ".cg-myth").classList.add(right ? "is-right" : "is-wrong");
      f.body.querySelector(".cg-card").classList.add(c.isFact ? "is-fact" : "is-myth");
      const msg = c.isFact
        ? "It's a fact. " + (c.fact.source && c.fact.source !== c.fact.statement ? "The lesson says: “" + c.fact.source + "”" : "This is what the lesson says.")
        : "It's a myth. " + (c.fact.explanation || "The lesson says: " + c.fact.statement);
      f.live.textContent = (right ? "Right. " : "Not quite. ") + msg;
      f.score.textContent = correct + " right";
      const next = h("button", { class: "cg-primary", type: "button", onclick: () => { i += 1; i < cards.length ? show() : finish(); } },
        i + 1 < cards.length ? "Next card" : "See results");
      f.body.querySelector(".cg-feedback").append(h("p", { class: right ? "cg-ok" : "cg-no" }, [h("b", {}, right ? "Right! " : "Not quite. "), msg]), next);
      next.focus({ preventScroll: true });
    }

    function finish() {
      results(f, "myth-or-fact", pack, { correct, total: cards.length, missed }, opts);
    }
    show();
    return () => document.removeEventListener("keydown", keyHandler);
  }

  // ---- Match-up ------------------------------------------------------------
  function matchUp(f, pack, opts) {
    const rand = rng(opts.seed);
    const pairs = shuffle(pack.terms, rand).slice(0, 6);
    const defs = shuffle(pairs, rand);
    let selected = null, tries = 0, matched = 0;
    const wrongOnce = new Set();
    const t0 = Date.now();
    f.progress.textContent = pairs.length + " pairs";
    f.score.textContent = "0 tries";
    const left = pairs.map((p) => h("button", { class: "cg-tile cg-term", type: "button", "aria-pressed": "false", "data-term": p.term, onclick: (e) => choose(e.currentTarget) }, p.term));
    const right = defs.map((p) => h("button", { class: "cg-tile cg-def", type: "button", "data-term": p.term, onclick: (e) => tryMatch(e.currentTarget) }, p.definition));
    f.body.innerHTML = "";
    f.body.append(
      h("p", { class: "cg-hint" }, "Pick a word, then the meaning that goes with it."),
      h("div", { class: "cg-match" }, [h("div", { class: "cg-col" }, left), h("div", { class: "cg-col cg-col-defs" }, right)]),
    );
    left[0].focus({ preventScroll: true });

    function choose(btn) {
      if (btn.classList.contains("is-done")) return;
      left.forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
      selected = btn;
      f.live.textContent = "Selected " + btn.textContent + ". Now pick its meaning.";
    }
    function tryMatch(btn) {
      if (btn.classList.contains("is-done")) return;
      if (!selected) { f.live.textContent = "Pick a word first."; left.find((b) => !b.classList.contains("is-done")).focus(); return; }
      tries += 1;
      f.score.textContent = tries + (tries === 1 ? " try" : " tries");
      if (btn.dataset.term === selected.dataset.term) {
        [btn, selected].forEach((b) => { b.classList.add("is-done"); b.disabled = true; b.setAttribute("aria-pressed", "false"); });
        matched += 1;
        f.live.textContent = "Match: " + selected.textContent + ".";
        selected = null;
        if (matched === pairs.length) setTimeout(finish, reduceMotion() ? 0 : 450);
        else left.find((b) => !b.classList.contains("is-done")).focus({ preventScroll: true });
      } else {
        wrongOnce.add(selected.dataset.term);
        f.live.textContent = "Not a match. Try another meaning.";
        btn.classList.add("is-wrong");
        setTimeout(() => btn.classList.remove("is-wrong"), 500);
      }
    }
    function finish() {
      const secs = Math.round((Date.now() - t0) / 1000);
      const missed = pairs.filter((p) => wrongOnce.has(p.term)).map((p) => ({ item: p.term, note: p.definition }));
      results(f, "match-up", pack, { correct: pairs.length - missed.length, total: pairs.length, tries, seconds: secs, missed }, opts);
    }
    return () => {};
  }

  // ---- Sequence ------------------------------------------------------------
  function sequence(f, pack, opts) {
    const rand = rng(opts.seed);
    const steps = pack.sequence.steps.slice(0, 8);
    let order = shuffle(steps.map((s, i) => i), rand);
    if (order.every((v, i) => v === i)) order.reverse(); // never start solved
    let checks = 0;
    const everWrong = new Set();
    f.progress.textContent = steps.length + " steps";
    f.score.textContent = "0 checks";
    const list = h("ol", { class: "cg-seq", "aria-label": pack.sequence.title || "Steps" });
    const check = h("button", { class: "cg-primary", type: "button", onclick: doCheck }, "Check order");
    f.body.innerHTML = "";
    f.body.append(h("h2", { class: "cg-q" }, pack.sequence.title || "Put the steps in order"), h("p", { class: "cg-hint" }, "Drag the steps, or use the arrow buttons. Then check your order."), list, h("div", { class: "cg-actions" }, check));
    let dragFrom = null;

    function render(focusIdx, focusDir) {
      list.innerHTML = "";
      order.forEach((stepIdx, pos) => {
        const up = h("button", { class: "cg-move", type: "button", "aria-label": "Move up", disabled: pos === 0, onclick: () => move(pos, -1) }, "↑");
        const down = h("button", { class: "cg-move", type: "button", "aria-label": "Move down", disabled: pos === order.length - 1, onclick: () => move(pos, 1) }, "↓");
        const li = h("li", { class: "cg-step", draggable: "true" }, [h("span", { class: "cg-step-n" }, String(pos + 1)), h("span", { class: "cg-step-t" }, steps[stepIdx]), h("span", { class: "cg-step-btns" }, [up, down])]);
        li.addEventListener("dragstart", (e) => { dragFrom = pos; li.classList.add("is-drag"); e.dataTransfer.effectAllowed = "move"; });
        li.addEventListener("dragend", () => li.classList.remove("is-drag"));
        li.addEventListener("dragover", (e) => { e.preventDefault(); li.classList.add("is-over"); });
        li.addEventListener("dragleave", () => li.classList.remove("is-over"));
        li.addEventListener("drop", (e) => {
          e.preventDefault();
          if (dragFrom == null || dragFrom === pos) return;
          const [m] = order.splice(dragFrom, 1);
          order.splice(pos, 0, m);
          dragFrom = null;
          render();
        });
        list.append(li);
      });
      if (focusIdx != null) {
        const btns = list.children[focusIdx].querySelectorAll(".cg-move");
        const b = btns[focusDir < 0 ? 0 : 1];
        (b && !b.disabled ? b : btns[focusDir < 0 ? 1 : 0]).focus();
      }
    }
    function move(pos, dir) {
      const to = pos + dir;
      [order[pos], order[to]] = [order[to], order[pos]];
      render(to, dir);
      f.live.textContent = "Moved to position " + (to + 1) + ".";
    }
    function doCheck() {
      checks += 1;
      f.score.textContent = checks + (checks === 1 ? " check" : " checks");
      let right = 0;
      [...list.children].forEach((li, pos) => {
        const ok = order[pos] === pos;
        li.classList.toggle("is-right", ok);
        li.classList.toggle("is-wrong", !ok);
        if (ok) right += 1; else everWrong.add(order[pos]);
      });
      if (right === steps.length) {
        f.live.textContent = "All steps in order.";
        setTimeout(() => {
          const missed = [...everWrong].sort((a, b) => a - b).map((i) => ({ item: "Step " + (i + 1) + ": " + steps[i] }));
          results(f, "sequence", pack, { correct: steps.length - missed.length, total: steps.length, checks, missed }, opts);
        }, reduceMotion() ? 0 : 700);
      } else {
        f.live.textContent = right + " of " + steps.length + " steps are in the right place.";
      }
    }
    render();
    return () => {};
  }

  const ENGINES = { "quiz-race": quizRace, "myth-or-fact": mythOrFact, "match-up": matchUp, sequence };

  function mount(stage, id, pack, opts) {
    opts = Object.assign({ seed: (Date.now() % 100000) + 1 }, opts || {});
    let cleanup = () => {};
    const start = () => {
      cleanup();
      const f = frame(stage, id, pack, opts.onQuit);
      cleanup = ENGINES[id](f, pack, Object.assign({}, opts, { restart: () => { opts.seed += 1; start(); } })) || (() => {});
    };
    if (!ENGINES[id]) throw new Error("Unknown game: " + id);
    start();
    return () => cleanup();
  }

  global.ClassGames = { GAMES, available, mount, _rng: rng, _shuffle: shuffle };
})(typeof window !== "undefined" ? window : globalThis);
