// Demo mode: build a lesson pack from pasted lesson text with plain text rules,
// no AI and no network. It finds definitions, numbered steps and factual
// sentences, then makes distractors by swapping terms and changing numbers.
// Live mode (Claude) writes better questions and real student misconceptions;
// this exists so the app works offline and for free.

import { normalizePack, rng, shuffle } from "./lesson-pack.js";

const WORD = /[A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'-]*/g;
const STOP = new Set(
  "a an the this that these those it its they them their there here of to in on at by for from with and or but if then so as is are was were be been being has have had do does did can could will would should may might must not no".split(" "),
);

// Instructions to students ("Describe…", "Name…") are objectives, not facts.
const IMPERATIVE = /^(describe|explain|name|list|find|use|recognise|recognize|identify|compare|state|give|write|draw|label|simplify|calculate|work out|show|discuss|define)\b/i;

const clean = (s) => s.replace(/\*\*|__|`/g, "").replace(/\s+/g, " ").trim();
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const endDot = (s) => (/[.!?]$/.test(s) ? s : s + ".");
const words = (s) => s.match(WORD) || [];
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const hasWord = (text, w) => new RegExp(`\\b${escapeRe(w)}\\b`, "i").test(text);

/** Split lesson text into blocks: headings, list items and prose sentences. */
export function parseLesson(text) {
  const lines = String(text || "").replace(/\r/g, "").split("\n");
  const blocks = [];
  let para = [];
  let heading = "";
  const flush = () => {
    if (!para.length) return;
    const joined = clean(para.join(" "));
    for (const s of joined.split(/(?<=[.!?])\s+(?=[A-Z0-9"“])/)) {
      if (s.trim()) blocks.push({ type: "sentence", text: s.trim(), heading });
    }
    para = [];
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    let m;
    if ((m = line.match(/^#{1,6}\s+(.*)$/))) {
      flush();
      heading = clean(m[1]);
      blocks.push({ type: "heading", text: heading, level: line.indexOf(" ") });
    } else if ((m = line.match(/^(?:(\d+)[.)]|step\s+(\d+)[:.)]?)\s+(.*)$/i))) {
      flush();
      blocks.push({ type: "numbered", n: Number(m[1] || m[2]), text: clean(m[3]), heading });
    } else if ((m = line.match(/^[-*•]\s+(.*)$/))) {
      flush();
      blocks.push({ type: "bullet", text: clean(m[1]), heading });
    } else {
      para.push(line);
    }
  }
  flush();
  return blocks;
}

function trimTerm(t) {
  return clean(t).replace(/^(the|a|an)\s+/i, "").replace(/[:,;.]+$/, "");
}

/** Find term/definition pairs. */
export function findTerms(blocks) {
  const out = new Map();
  const add = (term, def) => {
    term = trimTerm(term);
    def = clean(def).replace(/^(a|an|the)\s+/i, (m) => m.toLowerCase());
    const n = words(term).length;
    if (!term || n > 4 || n < 1 || def.length < 12 || words(def).length > 30) return;
    if (STOP.has(term.toLowerCase())) return;
    // A definition must not give the term away.
    def = def.replace(new RegExp(`\\b${escapeRe(term)}\\b`, "gi"), "it");
    const key = term.toLowerCase();
    if (!out.has(key)) out.set(key, { term: cap(term), definition: cap(endDot(def).replace(/\.$/, "")) });
  };
  for (const b of blocks) {
    if (b.type === "heading") continue;
    const t = b.text;
    let m;
    // "Term: definition" / "Term – definition" (glossary lines)
    if ((b.type === "bullet" || b.type === "numbered") && (m = t.match(/^([^:–—]{2,40})\s*[:–—]\s+(.+)$/))) {
      add(m[1], m[2]);
      continue;
    }
    // "<definition> is called <term>." / "... is known as <term>."
    if ((m = t.match(/^(.{12,160}?)\s+(?:is|are)\s+(?:called|known as)\s+(?:the\s+|an?\s+)?([^,.;]{2,40})[.!]?$/i))) {
      add(m[2], m[1]);
      continue;
    }
    // "<Term> is/are/means/refers to <definition>."
    if ((m = t.match(/^((?:the\s+|an?\s+)?[^,;:]{2,40}?)\s+(?:is|are|means|refers to)\s+((?:a|an|the|when|how|any|one|two|all)\b.{8,200}?)[.!]?$/i))) {
      add(m[1], m[2]);
    }
  }
  return [...out.values()];
}

/** Numbered steps (the longest run), or First/Next/Then/Finally sentences. */
export function findSequence(blocks) {
  const runs = [];
  let cur = null;
  for (const b of blocks) {
    if (b.type === "numbered" && (!cur || b.n === cur.last + 1 || (b.n === 1 && !cur.items.length))) {
      if (!cur || b.n === 1) { cur = { heading: b.heading, items: [], last: 0 }; runs.push(cur); }
      cur.items.push(b.text.replace(/^([^:]{2,40}):\s+/, "$1: "));
      cur.last = b.n;
    } else if (b.type !== "numbered") {
      cur = null;
    }
  }
  const best = runs.sort((a, b) => b.items.length - a.items.length)[0];
  if (best && best.items.length >= 3) {
    return { title: best.heading || "Put the steps in order", steps: best.items.slice(0, 8) };
  }
  const markers = /^(first|firstly|to begin|next|then|after that|afterwards|second|third|finally|lastly|in the end)\b[,]?\s*/i;
  const steps = blocks.filter((b) => b.type === "sentence" && markers.test(b.text)).map((b) => cap(b.text.replace(markers, "")));
  return steps.length >= 3 ? { title: "Put the steps in order", steps: steps.slice(0, 8) } : { title: "", steps: [] };
}

function changeNumber(sentence, rand) {
  const m = sentence.match(/\b(\d+(?:\.\d+)?)\b/);
  if (!m) return null;
  const n = Number(m[1]);
  const options = [n * 2, n + (n >= 10 ? 10 : 1) * (1 + Math.floor(rand() * 3)), Math.max(0, n - (n >= 10 ? 10 : 1))].filter(
    (x) => x !== n && x > 0,
  );
  if (!options.length) return null;
  const pick = String(Number(options[Math.floor(rand() * options.length)].toFixed(2)));
  return sentence.replace(m[1], pick);
}

function negate(sentence) {
  const rules = [
    [/\b(is|are|was|were)\s+not\b/i, "$1"],
    [/\bcannot\b/i, "can"],
    [/\bdo not\b|\bdon't\b/i, "do"],
    [/\b(is|are|was|were)\b/i, "$1 not"],
    [/\b(can|will|must|should)\b/i, "$1 not"],
  ];
  for (const [re, rep] of rules) if (re.test(sentence)) return sentence.replace(re, rep);
  return null;
}

/** "a emotive" → "an emotive", "An rhetorical" → "A rhetorical" after a swap. */
export function fixArticles(s) {
  return s.replace(/\b(a|an)\s+([A-Za-z])/gi, (m, art, ch) => {
    const vowel = /[aeiou]/i.test(ch);
    const want = vowel ? "an" : "a";
    const out = art[0] === art[0].toUpperCase() ? want[0].toUpperCase() + want.slice(1) : want;
    return m.replace(art, out);
  });
}

/** Turn true sentences into myth/fact pairs. */
export function makeFacts(blocks, terms, rand) {
  const candidates = blocks.filter(
    (b) =>
      (b.type === "sentence" || b.type === "bullet") &&
      words(b.text).length >= 6 &&
      words(b.text).length <= 32 &&
      !/[?]$/.test(b.text) &&
      !/^(students|you|we|in this lesson|today)\b/i.test(b.text) &&
      !IMPERATIVE.test(b.text) &&
      !/objective|goal|aim|outcome|success criteria/i.test(b.heading || ""),
  );
  const scored = candidates
    .map((b) => ({
      text: endDot(cap(b.text)),
      score: terms.filter((t) => hasWord(b.text, t.term)).length * 2 + (/\d/.test(b.text) ? 1 : 0),
    }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score);
  const facts = [];
  const used = new Set();
  for (const c of scored) {
    if (facts.length >= 8 || used.has(c.text)) continue;
    let myth = null;
    let why = "";
    const inSentence = terms.filter((t) => hasWord(c.text, t.term));
    const others = terms.filter((t) => !hasWord(c.text, t.term));
    if (inSentence.length && others.length) {
      const a = inSentence[0];
      const b = others[Math.floor(rand() * others.length)];
      // Keep the casing of the word being replaced (sentence start vs mid-sentence).
      myth = c.text.replace(new RegExp(`\\b${escapeRe(a.term)}\\b`, "i"), (found) =>
        found[0] === found[0].toLowerCase() && b.term === cap(b.term) && !/^[A-Z]{2}/.test(b.term)
          ? b.term[0].toLowerCase() + b.term.slice(1)
          : b.term,
      );
      why = `This mixes up ${a.term.toLowerCase()} and ${b.term.toLowerCase()}.`;
    }
    if (!myth) { myth = changeNumber(c.text, rand); why = "The number is wrong."; }
    if (!myth) { myth = negate(c.text); why = "This says the opposite of the lesson."; }
    if (!myth || myth === c.text) continue;
    myth = fixArticles(myth);
    used.add(c.text);
    facts.push({ statement: c.text, misconception: cap(myth), explanation: `${why} The lesson says: ${c.text}`, source: c.text });
  }
  return facts;
}

function makeQuestions(terms, facts, rand) {
  const qs = [];
  const pickOthers = (list, not, k) => shuffle(list.filter((x) => x !== not), rand).slice(0, k);
  const mcq = (question, right, wrong, explanation, fact = -1) => {
    if (wrong.length < 3) return;
    const choices = shuffle([right, ...wrong.slice(0, 3)], rand);
    qs.push({ question, choices, answer: choices.indexOf(right), explanation, fact });
  };
  for (const t of terms) {
    mcq(
      `Which word means: "${t.definition}"?`,
      t.term,
      pickOthers(terms, t, 3).map((x) => x.term),
      `${t.term}: ${t.definition}.`,
    );
  }
  facts.forEach((f, i) => {
    mcq(
      "Which of these is true?",
      f.statement,
      pickOthers(facts, f, 3).map((x) => x.misconception),
      f.statement,
      i,
    );
  });
  // Alternate the two kinds so a short game still has variety.
  const byKind = [qs.filter((q) => q.fact === -1), qs.filter((q) => q.fact !== -1)];
  const mixed = [];
  while (byKind[0].length || byKind[1].length) {
    for (const k of byKind) if (k.length) mixed.push(k.shift());
  }
  return mixed.slice(0, 12);
}

function guessSubject(text) {
  const t = text.toLowerCase();
  const subjects = {
    Science: /\b(cell|energy|plant|atom|force|molecule|organism|experiment|chemical|photosynthesis|gravity|planet)\b/g,
    Maths: /\b(fraction|number|equation|multiply|divide|angle|triangle|numerator|denominator|sum|percent)\b/g,
    English: /\b(sentence|paragraph|verb|noun|persuasive|author|reader|poem|metaphor|essay)\b/g,
    History: /\b(century|empire|war|king|queen|revolution|ancient|treaty|dynasty)\b/g,
    Geography: /\b(river|climate|continent|mountain|population|map|erosion|volcano)\b/g,
  };
  let best = ["", 1];
  for (const [s, re] of Object.entries(subjects)) {
    const n = (t.match(re) || []).length;
    if (n > best[1]) best = [s, n];
  }
  return best[0];
}

/** Build a lesson pack from plain lesson text. */
export function generateOffline(text, { seed = 7 } = {}) {
  const rand = rng(seed);
  const blocks = parseLesson(text);
  const firstHeading = blocks.find((b) => b.type === "heading");
  const firstLine = String(text || "").trim().split("\n")[0]?.trim() || "";
  const title = firstHeading?.text || (firstLine.length <= 80 && !/[.!?]$/.test(firstLine) ? clean(firstLine) : "My lesson");
  const levelMatch = String(text).match(/\b(grade|year|class)\s*(\d{1,2})\b|\bages?\s*(\d{1,2})\s*[–-]\s*(\d{1,2})\b/i);
  const level = levelMatch ? (levelMatch[3] ? `Ages ${levelMatch[3]}–${levelMatch[4]}` : `${cap(levelMatch[1].toLowerCase())} ${levelMatch[2]}`) : "";

  const terms = findTerms(blocks).slice(0, 12);
  const sequence = findSequence(blocks);
  const facts = makeFacts(blocks, terms, rand);
  const questions = makeQuestions(terms, facts, rand);
  const objectiveBlocks = blocks.filter(
    (b) => (b.type === "bullet" || b.type === "numbered") && /objective|goal|aim|outcome|will be able/i.test(b.heading),
  );
  const objectives = objectiveBlocks.length
    ? objectiveBlocks.map((b) => endDot(cap(b.text)))
    : terms.slice(0, 3).map((t) => `Explain what ${t.term.toLowerCase()} means.`);

  return normalizePack(
    {
      title,
      subject: guessSubject(text),
      level,
      goal: `Recall and explain the key ideas of "${title}".`,
      objectives,
      terms,
      facts,
      questions,
      sequence,
    },
    { generator: "offline" },
  );
}
