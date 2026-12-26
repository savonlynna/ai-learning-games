// svlynna Lesson Arcade — desktop demo (Electron main process).
//
// Serves the studio and bundled Game-Anything simulations from renderer/ over
// app://, so fetch, ES modules and localStorage work as on the web.
// Demo mode runs fully in the UI. Live mode: the user's own Anthropic key,
// encrypted with the OS keychain (safeStorage), is used here to call Claude.

const { app, BrowserWindow, ipcMain, safeStorage, shell, protocol, net } = require("electron");
const path = require("node:path");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");

const MODEL = "claude-haiku-5-5";
const ROOT = path.join(__dirname, "renderer");
const KEY_FILE = () => path.join(app.getPath("userData"), "anthropic-key.bin");

protocol.registerSchemesAsPrivileged([
  { scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

function readKey() {
  try {
    return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(fs.readFileSync(KEY_FILE())) : null;
  } catch {
    return null;
  }
}

function serveApp() {
  protocol.handle("app", (req) => {
    const { pathname } = new URL(req.url);
    let rel;
    try { rel = decodeURIComponent(pathname); } catch { return new Response("Bad path", { status: 400 }); }
    const file = path.resolve(ROOT, "." + path.posix.normalize("/" + (rel === "/" ? "index.html" : rel)));
    if (!file.startsWith(ROOT + path.sep)) return new Response("Bad path", { status: 400 });
    if (!fs.existsSync(file)) return new Response("Not found", { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 1000,
    minHeight: 660,
    backgroundColor: "#F5F7F2",
    title: "svlynna · Lesson Arcade (demo)",
    icon: path.join(__dirname, "assets", "icon.png"),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });
  win.loadURL("app://arcade/index.html");
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://")) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (!url.startsWith("app://arcade/")) e.preventDefault();
  });
  if (process.env.SVLYNNA_SCREENSHOTS) win.webContents.once("did-finish-load", () => captureAll(win, process.env.SVLYNNA_SCREENSHOTS));
}

// SVLYNNA_SCREENSHOTS=<dir>: walk through the app, save screenshots, quit.
async function captureAll(win, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const js = (code) =>
    win.webContents.executeJavaScript(code).catch((err) => {
      throw new Error(`${err.message}\n  in: ${code.slice(0, 160)}`);
    });
  win.webContents.on("console-message", (e) => { if (e.level === "error" || e.level === "warning") console.error("[renderer]", e.message); });
  const shot = async (name) => {
    await wait(600);
    fs.writeFileSync(path.join(dir, name + ".png"), (await win.webContents.capturePage()).toPNG());
  };
  try {
    await js(`localStorage.clear(); location.hash = ""; true`);
    await new Promise((resolve) => { win.webContents.once("did-finish-load", resolve); win.webContents.reload(); });
    await wait(1200);
    await js(`document.querySelectorAll(".sample")[0].click()`);
    await wait(500);
    await js(`document.getElementById("lesson-text").scrollTop = 0`);
    await shot("1-paste-lesson");
    await js(`[...document.querySelectorAll(".btn.big")].find(b => /Make the games/.test(b.textContent)).click()`);
    await wait(1200);
    await shot("2-review-questions");
    await js(`document.querySelectorAll(".tabs button")[1].click()`);
    await shot("3-review-myths");
    await js(`LA.go("play")`);
    await shot("4-pick-a-game");
    // Quiz Race: answer the first question right and screenshot the feedback.
    const answerQuiz = (right) => js(`(() => {
      const q = document.querySelector(".cg-q").textContent;
      const shown = [...document.querySelectorAll(".cg-choice span")].map(s => s.textContent);
      const item = LA.state.pack.questions.find(x => x.question === q && x.choices.every((c, i) => c === shown[i]));
      const k = ${right} ? item.answer : (item.answer + 1) % 4;
      document.querySelectorAll(".cg-choice")[k].click();
    })()`);
    await js(`LA.startGame("quiz-race")`);
    await wait(2500);
    await answerQuiz(true);
    await shot("5-quiz-race");
    // Play the rest (two wrong) to get a results screen with a reteach list.
    for (let i = 1; i < 10; i++) {
      await js(`document.querySelector(".cg-feedback .cg-primary").click()`);
      await wait(150);
      await answerQuiz(i !== 3 && i !== 7);
    }
    await js(`document.querySelector(".cg-feedback .cg-primary").click()`);
    await shot("8-results");
    await js(`document.querySelector(".cg-quit").click()`);
    await wait(300);
    await js(`LA.startGame("myth-or-fact")`);
    await wait(400);
    await js(`(() => { const t = document.querySelector(".cg-card").textContent; const isFact = LA.state.pack.facts.some(f => f.statement === t); document.querySelector(isFact ? ".cg-fact" : ".cg-myth").click(); })()`);
    await shot("6-myth-or-fact");
    await js(`document.querySelector(".cg-quit").click()`);
    await wait(300);
    await js(`LA.startGame("match-up")`);
    await wait(300);
    await js(`(() => { const t = [...document.querySelectorAll(".cg-term")]; const d = [...document.querySelectorAll(".cg-def")];
      for (const k of [0, 1]) { t[k].click(); d.find(x => x.dataset.term === t[k].dataset.term).click(); }
      t[2].click(); })()`);
    await shot("7-match-up");
    await js(`document.querySelector(".cg-quit").click()`);
    await wait(300);
    await js(`LA.startGame("sequence")`);
    await wait(300);
    await js(`(async () => { for (let i = 0; i < 12; i++) { const ok = [...document.querySelectorAll(".cg-step .cg-step-t")].map(x => x.textContent); const want = LA.state.pack.sequence.steps; const pos = ok.findIndex((s, k) => s !== want[k]); if (pos < 0) break; const from = ok.indexOf(want[pos]); for (let p = from; p > pos; p--) document.querySelectorAll(".cg-step")[p].querySelector(".cg-move").click(); } document.querySelector(".cg-primary").click(); })()`);
    await wait(1800);
    await js(`document.querySelector(".cg-quit").click()`);
    await wait(400);
    await shot("9-recent-rounds");
    await js(`LA.go("share")`);
    await shot("10-share");
    await js(`[...document.querySelectorAll(".export.lead .btn")].find(b => b.textContent === "Preview").click()`);
    await wait(1200);
    await shot("10b-exported-game");
    await js(`[...document.querySelectorAll(".frame-bar button")].find(b => b.textContent === "Close").click()`);
    await wait(300);
    await js(`LA.showFrame("Worksheet", LA.worksheetHtml(LA.state.pack), { print: true })`);
    await wait(500);
    await shot("11-worksheet");
    await js(`location.hash = "sims"`);
    await wait(1500);
    await shot("12-simulations");
    await js(`document.querySelector(".sim .btn").click()`);
    await wait(6000);
    await shot("13-simulation-playing");
  } catch (err) {
    console.error("Screenshot run failed:", err);
    process.exitCode = 1;
  }
  app.quit();
}

ipcMain.handle("key:status", () => ({ hasKey: !!readKey(), canEncrypt: safeStorage.isEncryptionAvailable(), model: MODEL }));
ipcMain.handle("key:save", (_e, key) => {
  if (typeof key !== "string" || !key.trim()) throw new Error("Paste an API key first.");
  if (!safeStorage.isEncryptionAvailable()) throw new Error("This computer has no secure key storage, so live mode is unavailable.");
  fs.writeFileSync(KEY_FILE(), safeStorage.encryptString(key.trim()));
  return true;
});
ipcMain.handle("key:clear", () => {
  fs.rmSync(KEY_FILE(), { force: true });
  return true;
});

ipcMain.handle("ai:generate", async (_e, lesson) => {
  const apiKey = readKey();
  if (!apiKey) throw new Error("No API key saved. Add one in Settings or switch back to demo mode.");
  const Anthropic = require("@anthropic-ai/sdk");
  const { generateWithClaude } = await import(pathToFileURL(path.join(ROOT, "lib", "claude-generate.js")).toString());
  const client = new Anthropic({ apiKey, timeout: 90_000 });
  const { pack } = await generateWithClaude(client, lesson, { model: MODEL, Anthropic });
  return { pack };
});

app.whenReady().then(() => {
  serveApp();
  createWindow();
});
app.on("window-all-closed", () => app.quit());
