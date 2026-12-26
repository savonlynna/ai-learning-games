# Portfolio: Lesson Arcade, classroom games made from any lesson with AI

A portfolio build by svlynna. It is a working demo, not client work: the three
sample lessons were written for the demo.

## Upwork portfolio entry (ready to paste)

**Project title**
AI lesson-to-game generator for teachers: quizzes, worksheets, exports

**Your role**
Solo developer: AI generation design, game UI, exports, web server, desktop app

**Project description**
I built a tool that turns any lesson into four classroom games: Quiz Race, Myth or Fact, Match-up and Sequence. The teacher reviews and edits every question before it goes on the board. After each round it lists what the class got wrong, so the teacher knows what to reteach. It also exports a printable worksheet with an answer key, Quizlet and Anki flashcards, and a single offline HTML game. It runs as a Windows app or a web server; this is a portfolio demo with sample lessons.

**Skills**
AI in Education · AI App Development · Desktop Application · Software Development · AI Automation

**Media to upload, in this order**

| # | File | Caption |
|---|---|---|
| 1 | `screenshots/4-pick-a-game.png` | Four games made from a Grade 6 photosynthesis lesson |
| 2 | `screenshots/1-paste-lesson.png` | Paste a lesson or pick a sample |
| 3 | `screenshots/5-quiz-race.png` | Quiz Race on the classroom board |
| 4 | `screenshots/8-results.png` | Results, with the items to go over again |
| 5 | `screenshots/10-share.png` | Share as a one-file game, worksheet, CSV or flashcards |

**Links**
- Code: https://github.com/savonlynna/svlynna_ai-learning-games
- Windows demo: https://github.com/savonlynna/svlynna_ai-learning-games/releases/latest

## Case study

### The problem

Teachers want lessons to be interactive, but making a good quiz or game by hand
takes an evening. Generic AI chat tools produce questions nobody checked, in a
format the classroom can't use.

### What I built

I built Lesson Arcade on top of [Game-Anything](https://github.com/HKUDS/Game-Anything),
an open-source toolkit for turning knowledge into browser games. The teacher
pastes a lesson, a textbook section or a worksheet, and gets:

- **Four games sized for a projector**, also playable on student laptops:
  - **Quiz Race:** timed multiple choice, where faster answers and streaks
    score more
  - **Myth or Fact:** each core idea appears either as the true statement or
    as a misconception students commonly hold
  - **Match-up:** key words paired with their meanings
  - **Sequence:** the steps of a process put in order, with keyboard support
- **Teacher review first.** Every question, choice, myth and step can be
  edited, added or deleted before the class sees it.
- **"To go over again" after every round:** the items the class missed and the
  correct answers. Recent rounds are kept for each lesson.
- **Sharing without accounts:**
  - one HTML file with all four games that works offline, from a USB stick,
    Moodle, Teams or Google Classroom
  - a printable worksheet with an answer key
  - questions as CSV
  - flashcards for Quizlet and Anki
- **Seven simulation games**, bundled unchanged from Game-Anything, for
  longer units such as circuits, genetics and predator–prey ecology.

### How it works

```
lesson text
   ├── Live: Claude, with a strict JSON schema ─┐
   └── Demo: offline text rules ────────────────┤
                                                ▼
                     lesson pack (terms, facts and myths, questions, steps)
                                                │
       Quiz Race · Myth or Fact · Match-up · Sequence · worksheet and exports
```

Everything reads one data shape, the lesson pack, so a new game or export only
has to read that one object. In live mode, Claude is told to use only what the
lesson says and to make fewer items rather than invent facts. The code checks
every reply and handles refusals, cut-off replies and API errors.

### Built to be trusted

- **The teacher stays in charge of the content.** Nothing reaches the board
  until the teacher has reviewed it, and Claude is told to use only what the
  lesson says.
- **The API key never reaches the browser.** The desktop app keeps it
  encrypted with Windows' secure storage. The web server uses its own key and
  limits live requests per IP per hour.
- **Exports are safe to open.** A CSV can't run spreadsheet formulas, and
  exported pages can't run injected code.
- **The web server only serves its own files.**

### What's real and what's sample

- **Sample:** the three lessons.
- **Real:**
  - the games, exports and web server
  - live generation, which runs on any lesson you paste, with your own key
- **Demo mode is a stand-in.** Its offline rules make myths by swapping words
  and changing numbers. Live mode asks Claude for the misconceptions students
  commonly hold, and the teacher reviews them before class.

### What I verified

- 29 automated tests cover:
  - the lesson-pack schema
  - the offline generator on all three sample lessons
  - the Claude request, refusals and errors
  - the exports
  - the server's security checks
- A scripted walkthrough of the packaged Windows app plays every game; the
  screenshots come from that run.
- Not yet run: live generation with a real Claude key, and the web server in
  a school deployment.

### Tech stack

- **App:** plain JavaScript, HTML and CSS, with no build step
- **Server:** Node.js, with a Dockerfile
- **AI:** the Claude API (`claude-haiku-5-5`) with structured outputs
- **Desktop app:** Electron
- **Simulations:** Game-Anything

### Credits

Built on [Game-Anything](https://github.com/HKUDS/Game-Anything) by HKUDS
(MIT). Lesson Arcade, its games, exports, server and desktop app are my
additions, also under MIT.

## For proposals

> I built Lesson Arcade, which turns any lesson into four classroom games, a
> worksheet with an answer key and Quizlet or Anki flashcards. The teacher
> reviews every question before it reaches the board. Try the offline Windows demo, with no account or key needed:
> https://github.com/savonlynna/svlynna_ai-learning-games/releases/latest
> (code: https://github.com/savonlynna/svlynna_ai-learning-games). I can build
> the same kind of AI-generated practice into your school's or product's
> content.
