# Lesson Arcade: turn a lesson into classroom games with AI

Teachers paste a lesson, a textbook section or a worksheet. In under a minute
they get four games to play on the classroom board, a printable worksheet with
an answer key, and files for Quizlet, Anki, Excel and Google Classroom.

**Try it without installing anything:** download the Windows demo from
[Releases](../../releases/latest) and double-click it. It runs offline with
three sample lessons and needs no account or API key.

![Four games made from a Grade 6 photosynthesis lesson](screenshots/4-pick-a-game.png)

## What a school or EdTech team gets

- **Four games from one lesson**, sized for a projector and playable on
  student laptops:
  - **Quiz Race**: timed multiple choice; faster right answers and streaks
    score more.
  - **Myth or Fact**: each core idea appears as the true statement or as
    the misconception students commonly hold.
  - **Match-up**: pair key words with their meanings.
  - **Sequence**: put the steps of a process in order (drag, or arrow
    buttons for keyboard users).
- **Teacher review before anything goes on the board.** Every question,
  choice, myth and step can be edited, added or deleted.
- **"To go over again" after every round**: the items the class missed,
  with the correct answer, so the teacher knows what to reteach. Recent rounds
  are kept per lesson.
- **Share without accounts**:
  - one HTML file with all four games that works offline from a USB stick,
    a shared drive or Moodle, Teams or Google Classroom
  - a printable worksheet with an answer key
  - questions as CSV
  - flashcards for Quizlet and Anki
- **Two ways to generate**:
  - **Live**: Claude reads the lesson and writes the questions and the
    misconceptions real students have.
  - **Demo**: offline text rules, free and private.
- **Seven simulation games** from the open-source Game-Anything project for
  longer units: circuits, stoichiometry, predator–prey ecology, genetics,
  weather, harmony and sorting algorithms.

## How it works

```
lesson text
   │
   ├── Live: Claude (structured output, JSON schema) ──┐
   └── Demo: offline rules (definitions, steps, facts) ─┤
                                                        ▼
                                                  lesson pack
                              (terms, facts + misconceptions, questions, steps)
                                                        │
          ┌──────────────┬──────────────┬───────────────┼──────────────┬──────────────────┐
          ▼              ▼              ▼               ▼              ▼                  ▼
      Quiz Race    Myth or Fact     Match-up        Sequence     worksheet, CSV,   knowledge.json
                                                                 Quizlet, 1-file   (Game-Anything
                                                                 HTML game          rule map)
```

Everything reads one data shape, the **lesson pack**
([classroom/app/lib/lesson-pack.js](classroom/app/lib/lesson-pack.js)). Adding a
new game or export means reading that one object.

- **Live mode** sends the lesson to Claude with the pack's JSON schema as a
  structured output, so the reply is valid JSON in the right shape. The
  prompt tells Claude to use only what the lesson says and to make fewer items
  rather than invent facts. The code checks the reply and handles refusals,
  truncation and API errors
  ([claude-generate.js](classroom/app/lib/claude-generate.js)).
- **Demo mode** finds glossary lines ("X: …", "X is …", "… is called X"),
  numbered or First/Next/Finally steps and factual sentences. It makes myths by
  swapping key words or changing numbers
  ([offline-generator.js](classroom/app/lib/offline-generator.js)). It is a
  stand-in for Claude: the myths it makes are word swaps, not the
  misconceptions students really hold.
- **The API key stays out of the browser.** The desktop app keeps it
  encrypted with the Windows keychain and calls Claude from the main process.
  The web server uses its own `ANTHROPIC_API_KEY`, limits live requests per IP
  per hour, and never sends the key to the page.
- **knowledge.json export** writes the lesson's facts and misconceptions in
  Game-Anything's rule-map format
  ([harness/core/schemas/knowledge.schema.json](harness/core/schemas/knowledge.schema.json)),
  the starting point for building a full simulation game with its toolkit.

## Screens

| | |
|---|---|
| ![Paste a lesson or pick a sample](screenshots/1-paste-lesson.png) | ![Review and edit the questions](screenshots/2-review-questions.png) |
| ![Quiz Race on the projector](screenshots/5-quiz-race.png) | ![Myth or Fact with the explanation](screenshots/6-myth-or-fact.png) |
| ![Match-up](screenshots/7-match-up.png) | ![Results with what to go over again](screenshots/8-results.png) |
| ![Share: one-file game, worksheet, CSV, flashcards](screenshots/10-share.png) | ![Printable worksheet with answer key](screenshots/11-worksheet.png) |
| ![Simulation library](screenshots/12-simulations.png) | ![Light the Town, a circuits simulation](screenshots/13-simulation-playing.png) |

## Run it

### 1. Desktop demo (Windows, no setup)

Download `svlynna-Lesson-Arcade-Demo-1.0.0.exe` from
[Releases](../../releases/latest). It is unsigned, so Windows SmartScreen may
ask you to confirm ("More info", then "Run anyway").

- **Demo mode** (default) works offline. Pick a sample lesson or paste your own.
- **Live mode**: click the mode pill (top right), paste your own Anthropic API
  key and choose Live. Only the lesson text is sent to Claude.

To run it from source: `cd desktop-demo && npm install && npx install-electron && npm start`
(Node.js 20.10+).

### 2. Web server (any OS)

```bash
cd classroom
npm install
ANTHROPIC_API_KEY=sk-ant-... npm start      # live + demo
npm start                                   # demo only
```

Open `http://127.0.0.1:8080`. Settings: `PORT`, `HOST` (use `0.0.0.0` to serve
a school network), `ANTHROPIC_MODEL` (default `claude-haiku-5-5`),
`LIVE_PER_HOUR` (live generations per IP per hour, default 30).

### 3. Docker

```bash
docker build -f classroom/Dockerfile -t lesson-arcade .
docker run -p 8080:8080 -e ANTHROPIC_API_KEY=sk-ant-... lesson-arcade
```

The studio itself (`classroom/app/`) is static files, so demo mode also works
from any static host, such as GitHub Pages or a school intranet.

## Tests

```bash
cd classroom && npm test
```

29 tests with Node's built-in runner, with no network or API key needed. They
cover:

- the lesson-pack schema (it must be a strict structured-output schema)
- the offline generator on the three sample lessons
- the Claude request shape, refusals, truncation and error mapping (with a
  fake client)
- the `knowledge.json` export against Game-Anything's schema
- CSV formula neutralising, worksheet answer keys and HTML escaping in exports
- the server's path-traversal protection, rate limit and simulation routes

The desktop demo has a scripted walkthrough that plays every game and saves
the screenshots above: `SVLYNNA_SCREENSHOTS=<folder> npm start` in
`desktop-demo/`.

## What is from Game-Anything and what is new

Built on [Game-Anything](https://github.com/HKUDS/Game-Anything) by HKUDS
(MIT), a toolkit for turning knowledge into browser games that people and AI
agents can play.

Added by svlynna:

- `classroom/`: the Lesson Arcade studio, the four games, exports, the
  offline generator, Claude generation, the web server and its tests
- `desktop-demo/`: the Windows app, which bundles seven Game-Anything
  simulations
- this README and `screenshots/`

Unchanged from upstream: `games/`, `harness/`, `modes/`, `gamehub/`,
`integrations/` and the rest of the toolkit. The original README is in
[GAME-ANYTHING.md](GAME-ANYTHING.md). Upstream's CI workflows are kept in
`.github/upstream-workflows/`, where GitHub doesn't run them, and replaced by
a workflow that runs the Lesson Arcade tests.

## Credits and licence

MIT licence. Game-Anything © 2026 Game-Anything contributors; Lesson Arcade
additions © 2026 svlynna. Bundled third-party components keep their own terms,
listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The sample lessons
were written for this demo.

Built by **svlynna**. Want lesson games, quizzes or an AI tutor for your
school or EdTech product?
[Hire me on Upwork](https://www.upwork.com/freelancers/svlynna).
