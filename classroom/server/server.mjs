// Lesson Arcade web server: serves the studio, the bundled Game-Anything
// simulations, and live generation with Claude using the server's API key.
//
//   ANTHROPIC_API_KEY=... node server/server.mjs        (or: npm start)
//   PORT (default 8080), HOST (default 127.0.0.1), ANTHROPIC_MODEL (default claude-haiku-5-5)

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { generateWithClaude, GenerateError, DEFAULT_MODEL } from "../app/lib/claude-generate.js";
import { SIMS, simCatalogue, coverPath } from "./sims.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const APP_DIR = path.resolve(here, "..", "app");
const GAMES_DIR = path.resolve(here, "..", "..", "games");
const SIM_IDS = new Set(SIMS.map((s) => s.id));

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".md": "text/markdown; charset=utf-8",
  ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".gif": "image/gif",
  ".woff2": "font/woff2", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav", ".glb": "model/gltf-binary",
  ".wasm": "application/wasm", ".txt": "text/plain; charset=utf-8",
};

/** Resolve a URL path under root, refusing anything that escapes it. */
export function safeJoin(root, urlPath) {
  let decoded;
  try { decoded = decodeURIComponent(urlPath); } catch { return null; }
  if (decoded.includes("\0")) return null;
  const full = path.resolve(root, "." + path.posix.normalize("/" + decoded));
  return full === root || full.startsWith(root + path.sep) ? full : null;
}

function send(res, status, body, type = "application/json; charset=utf-8") {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

function sendFile(res, file) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, { error: "Not found" });
    res.writeHead(200, { "Content-Type": TYPES[path.extname(file).toLowerCase()] || "application/octet-stream", "Content-Length": st.size, "Cache-Control": "no-cache" });
    fs.createReadStream(file).pipe(res);
  });
}

function readJson(req, limit = 200_000) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) { reject(new GenerateError("The lesson is too long.", 413)); req.destroy(); }
      else chunks.push(c);
    });
    req.on("end", () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}")); } catch { reject(new GenerateError("Send JSON: {\"lesson\": \"...\"}", 400)); }
    });
    req.on("error", reject);
  });
}

// Small per-IP limiter so a public demo can't burn through the API key.
function limiter({ perHour = 30 } = {}) {
  const hits = new Map();
  return (ip) => {
    const now = Date.now();
    const recent = (hits.get(ip) || []).filter((t) => now - t < 3_600_000);
    if (recent.length >= perHour) return false;
    recent.push(now);
    hits.set(ip, recent);
    return true;
  };
}

export function createServer({ client = null, Anthropic = null, model = DEFAULT_MODEL, perHour = 30 } = {}) {
  const allow = limiter({ perHour });
  const catalogue = simCatalogue(GAMES_DIR);
  return http.createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "no-referrer");
    const url = new URL(req.url, "http://localhost");
    const p = url.pathname;

    if (p === "/api/info" && req.method === "GET") return send(res, 200, { live: !!client, model });
    if (p === "/api/generate") {
      if (req.method !== "POST") return send(res, 405, { error: "Use POST." });
      if (!client) return send(res, 503, { error: "Live mode is off: the server has no ANTHROPIC_API_KEY. Use demo mode." });
      if (!allow(req.socket.remoteAddress || "?")) return send(res, 429, { error: "Hourly limit reached for live generation. Try again later or use demo mode." });
      try {
        const { lesson } = await readJson(req);
        const { pack, check, usage } = await generateWithClaude(client, lesson, { model, Anthropic });
        return send(res, 200, { pack, check, usage });
      } catch (err) {
        const status = err instanceof GenerateError ? err.status : 500;
        if (status === 500) console.error(err);
        return send(res, status, { error: status === 500 ? "Something went wrong generating the games." : err.message });
      }
    }
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { error: "Method not allowed" });

    if (p === "/sims/sims.json") return send(res, 200, catalogue);
    const sim = p.match(/^\/sims\/([a-z0-9-]+)\/(.*)$/);
    if (sim) {
      const [, id, rest] = sim;
      if (!SIM_IDS.has(id)) return send(res, 404, { error: "Not found" });
      if (/^cover\.(webp|png)$/.test(rest)) {
        const cover = coverPath(GAMES_DIR, id);
        return cover && path.basename(rest) === "cover" + path.extname(cover) ? sendFile(res, cover) : send(res, 404, { error: "Not found" });
      }
      if (!rest.startsWith("game/")) return send(res, 404, { error: "Not found" });
      const file = safeJoin(path.join(GAMES_DIR, id), rest);
      return file ? sendFile(res, file) : send(res, 400, { error: "Bad path" });
    }

    const file = safeJoin(APP_DIR, p === "/" ? "/index.html" : p);
    return file ? sendFile(res, file) : send(res, 400, { error: "Bad path" });
  });
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT || 8080);
  const host = process.env.HOST || "127.0.0.1";
  let client = null, Anthropic = null;
  if (process.env.ANTHROPIC_API_KEY) {
    Anthropic = (await import("@anthropic-ai/sdk")).default;
    client = new Anthropic({ timeout: 90_000 });
  }
  const model = process.env.ANTHROPIC_MODEL || DEFAULT_MODEL;
  createServer({ client, Anthropic, model, perHour: Number(process.env.LIVE_PER_HOUR || 30) }).listen(port, host, () => {
    console.log(`Lesson Arcade on http://${host}:${port}  (live mode: ${client ? model : "off, no ANTHROPIC_API_KEY"})`);
  });
}
