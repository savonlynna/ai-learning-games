// Lesson pack: the one data shape every part of the studio shares.
//
// A teacher's lesson text becomes a lesson pack (by Claude in live mode, or by
// the offline text rules in demo mode). The four games, the worksheet and all
// exports read from it. It also converts to Game-Anything's knowledge.json, so a
// lesson can seed a full simulation game with the `ga` toolchain.

export const PACK_VERSION = 1;

// JSON Schema used for Claude structured outputs. Structured outputs don't
// enforce array lengths, so validatePack() checks those afterwards.
export const PACK_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "subject", "level", "goal", "objectives", "terms", "facts", "questions", "sequence"],
  properties: {
    title: { type: "string", description: "Short lesson title" },
    subject: { type: "string", description: "e.g. Science, Maths, English, History" },
    level: { type: "string", description: "Grade or age band the lesson is written for" },
    goal: { type: "string", description: "What a student should be able to do after playing, one sentence" },
    objectives: { type: "array", items: { type: "string" } },
    terms: {
      type: "array",
      description: "Key vocabulary taught in the lesson",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["term", "definition"],
        properties: {
          term: { type: "string" },
          definition: { type: "string", description: "Student-friendly, max 20 words, must not contain the term itself" },
        },
      },
    },
    facts: {
      type: "array",
      description: "Core ideas, each paired with a common student misconception",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["statement", "misconception", "explanation", "source"],
        properties: {
          statement: { type: "string", description: "A true statement from the lesson" },
          misconception: { type: "string", description: "A plausible but false belief students hold, phrased as a statement" },
          explanation: { type: "string", description: "Why the misconception is wrong, one or two sentences" },
          source: { type: "string", description: "Short quote from the lesson that supports the statement" },
        },
      },
    },
    questions: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["question", "choices", "answer", "explanation", "fact"],
        properties: {
          question: { type: "string" },
          choices: { type: "array", items: { type: "string" }, description: "Exactly 4 options" },
          answer: { type: "integer", description: "Index (0-3) of the correct choice" },
          explanation: { type: "string" },
          fact: { type: "integer", description: "Index into facts this question checks, or -1" },
        },
      },
    },
    sequence: {
      type: "object",
      additionalProperties: false,
      required: ["title", "steps"],
      properties: {
        title: { type: "string", description: "What the steps describe; empty if the lesson has no process" },
        steps: { type: "array", items: { type: "string" }, description: "Steps in the correct order, or empty" },
      },
    },
  },
};

export const LIMITS = { terms: [3, 12], facts: [3, 10], questions: [4, 15], steps: [3, 8] };

const str = (v) => (typeof v === "string" ? v.trim() : "");

/** Fill defaults and drop malformed items. Returns a new pack. */
export function normalizePack(raw, extra = {}) {
  const p = raw && typeof raw === "object" ? raw : {};
  const terms = (Array.isArray(p.terms) ? p.terms : [])
    .map((t) => ({ term: str(t?.term), definition: str(t?.definition) }))
    .filter((t) => t.term && t.definition);
  const facts = (Array.isArray(p.facts) ? p.facts : [])
    .map((f) => ({
      statement: str(f?.statement),
      misconception: str(f?.misconception),
      explanation: str(f?.explanation),
      source: str(f?.source),
    }))
    .filter((f) => f.statement && f.misconception);
  const questions = (Array.isArray(p.questions) ? p.questions : [])
    .map((q) => ({
      question: str(q?.question),
      choices: (Array.isArray(q?.choices) ? q.choices : []).map(str).filter(Boolean),
      answer: Number.isInteger(q?.answer) ? q.answer : 0,
      explanation: str(q?.explanation),
      fact: Number.isInteger(q?.fact) && q.fact >= 0 && q.fact < facts.length ? q.fact : -1,
    }))
    .filter((q) => q.question && q.choices.length >= 2 && q.answer >= 0 && q.answer < q.choices.length);
  const steps = (Array.isArray(p.sequence?.steps) ? p.sequence.steps : []).map(str).filter(Boolean);
  return {
    version: PACK_VERSION,
    title: str(p.title) || "Untitled lesson",
    subject: str(p.subject),
    level: str(p.level),
    goal: str(p.goal),
    objectives: (Array.isArray(p.objectives) ? p.objectives : []).map(str).filter(Boolean),
    terms,
    facts,
    questions,
    sequence: { title: str(p.sequence?.title), steps },
    ...extra,
  };
}

/**
 * Check a normalized pack is playable. Returns { ok, problems, games } where
 * games lists which game templates have enough content.
 */
export function validatePack(pack) {
  const problems = [];
  const n = (k) => (k === "steps" ? pack.sequence.steps.length : pack[k].length);
  const games = [];
  if (pack.questions.length >= LIMITS.questions[0]) games.push("quiz-race");
  if (pack.facts.length >= LIMITS.facts[0]) games.push("myth-or-fact");
  if (pack.terms.length >= LIMITS.terms[0]) games.push("match-up");
  if (pack.sequence.steps.length >= LIMITS.steps[0]) games.push("sequence");
  for (const [k, [min]] of Object.entries(LIMITS)) {
    if (n(k) < min && k !== "steps") problems.push(`Only ${n(k)} ${k}; at least ${min} are needed for that game.`);
  }
  pack.questions.forEach((q, i) => {
    if (new Set(q.choices.map((c) => c.toLowerCase())).size !== q.choices.length) {
      problems.push(`Question ${i + 1} has duplicate choices.`);
    }
  });
  pack.terms.forEach((t) => {
    if (t.definition.toLowerCase().includes(t.term.toLowerCase())) {
      problems.push(`The definition of "${t.term}" gives the term away.`);
    }
  });
  return { ok: games.length > 0, problems, games };
}

/**
 * Convert to Game-Anything's knowledge.json (harness/core/schemas/knowledge.schema.json).
 * Each lesson fact becomes a rule with its misconception; the lesson quote is
 * the source. Rules are "fact" kind with "simplified" boundary: classroom
 * wording, not a primary source, so the ga toolchain treats them accordingly.
 */
export function toKnowledgeMap(pack, { lessonName = "the teacher's lesson notes" } = {}) {
  return {
    version: 1,
    goal: pack.goal || `Recall and apply the key ideas of "${pack.title}".`,
    player: `${pack.level || "School"} students meeting "${pack.title}" in class${pack.subject ? ` (${pack.subject})` : ""}.`,
    rules: pack.facts.map((f, i) => ({
      id: `K${i + 1}`,
      kind: "fact",
      statement: f.statement,
      boundary: "simplified",
      boundaryNote: "Classroom wording from a lesson; check against a primary source before using as simulation ground truth.",
      misconception: f.misconception,
      misconceptionSource: "hypothesised",
      source: `${lessonName}: "${f.source || f.statement}"`,
      dependsOn: [],
      ...(f.explanation ? { mechanic: `Myth or Fact card: the misconception is shown and corrected with: ${f.explanation}` } : {}),
    })),
  };
}

/** Deterministic PRNG (mulberry32) so a seed replays the same game order. */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle(list, rand) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
