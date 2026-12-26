// Live mode: Claude turns lesson text into a lesson pack.
// Used by the web server (server.mjs) and the desktop app's main process, so
// the API key never reaches the browser. The client is passed in, which keeps
// this module free of SDK imports and easy to test.

import { PACK_SCHEMA, normalizePack, validatePack } from "./lesson-pack.js";

export const DEFAULT_MODEL = "claude-haiku-5-5";
export const MAX_LESSON_CHARS = 24_000;

export const SYSTEM_PROMPT = `You are an experienced teacher and assessment writer. You turn a teacher's lesson notes into the content for four short classroom games.

Use ONLY what the lesson says. Do not add facts, numbers or examples that are not in the lesson; if the lesson is thin, make fewer items rather than inventing.

Write for the students the lesson is aimed at: short sentences, plain words, the lesson's own vocabulary.

- terms: 4-10 key words with a definition that never contains the word itself (max 20 words).
- facts: 4-8 core ideas. For each, write the misconception a real student at this level is likely to hold, phrased as a confident false statement of similar length and style, so it is not obvious which is which. Explain in one or two sentences why it is wrong. Quote the lesson sentence that supports the fact.
- questions: 6-12 multiple-choice questions with exactly 4 choices. Wrong choices must be plausible: use common misconceptions, not jokes. Mix recall with "why" and "what would happen if" questions. Vary which position holds the answer. Set fact to the index of the fact the question checks, or -1.
- sequence: if the lesson describes a process or ordered steps, give 3-8 steps in the correct order; otherwise an empty title and no steps.
- objectives: 2-4 "students will be able to" outcomes, without that prefix.

Write in the language of the lesson.`;

export class GenerateError extends Error {
  constructor(message, status = 500) {
    super(message);
    this.status = status;
  }
}

/**
 * @param {object} client  An Anthropic SDK client (new Anthropic({ apiKey }))
 * @param {string} lesson  Lesson text pasted by the teacher
 * @param {object} [opts]  { model, Anthropic } — pass the SDK module to map its typed errors
 */
export async function generateWithClaude(client, lesson, { model = DEFAULT_MODEL, Anthropic } = {}) {
  const text = String(lesson || "").trim();
  if (text.length < 80) throw new GenerateError("Paste a bit more of the lesson: at least a paragraph.", 422);
  if (text.length > MAX_LESSON_CHARS) {
    throw new GenerateError(`The lesson is too long (${text.length} characters). Keep it under ${MAX_LESSON_CHARS}.`, 413);
  }

  let res;
  try {
    res = await client.messages.create({
      model,
      max_tokens: 8000,
      system: SYSTEM_PROMPT,
      output_config: { format: { type: "json_schema", schema: PACK_SCHEMA } },
      messages: [{ role: "user", content: `<lesson>\n${text}\n</lesson>` }],
    });
  } catch (err) {
    throw mapError(err, Anthropic);
  }

  if (res.stop_reason === "refusal") throw new GenerateError("Claude declined to make games from this lesson.", 422);
  if (res.stop_reason === "max_tokens") throw new GenerateError("The lesson produced too much content. Try a shorter lesson.", 422);
  const block = res.content.find((b) => b.type === "text");
  if (!block) throw new GenerateError("Claude returned no content.", 502);

  let raw;
  try {
    raw = JSON.parse(block.text);
  } catch {
    throw new GenerateError("Claude's answer was not valid JSON. Try again.", 502);
  }
  // Structured outputs don't enforce array sizes; trim to what the games use.
  raw.questions = (raw.questions || []).filter((q) => Array.isArray(q.choices) && q.choices.length === 4).slice(0, 15);
  const pack = normalizePack(raw, { generator: "claude", model: res.model });
  const check = validatePack(pack);
  if (!check.ok) throw new GenerateError("The lesson didn't give enough material for any game. Add more detail.", 422);
  return { pack, check, usage: res.usage };
}

function mapError(err, Anthropic) {
  if (!Anthropic) return err;
  if (err instanceof Anthropic.AuthenticationError) return new GenerateError("The API key was rejected. Check it in Settings.", 401);
  if (err instanceof Anthropic.RateLimitError) return new GenerateError("Too many requests to Claude. Try again in a minute.", 429);
  if (err instanceof Anthropic.APIConnectionError) return new GenerateError("Could not reach the Claude API. Check the internet connection.", 503);
  if (err instanceof Anthropic.APIError) return new GenerateError(`Claude API error ${err.status}: ${err.message}`, 502);
  return err;
}
