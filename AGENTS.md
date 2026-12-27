Prompt: @PROMPT.md

- Continue development until I instruct you to stop.
- Delegate work to three agents: Worker A, Worker B, and Worker C. Assign and dynamically adjust their responsibilities as necessary.
- Each development round must follow a planning, implementation, testing, and review process.
- Resolve all actionable errors and warnings before proceeding.
- Independently identify weaknesses, propose improvements, and implement them.
- Prioritise completing a polished game within 30 days.

# Agent Assignments

The lead updates this section whenever responsibilities change.

| Agent | Responsibility | Owns | Current branch | Current assignment |
|---|---|---|---|---|
| Lead | Planning, shared contract, review, testing, merging, releases | `docs/`, `src/core/types.ts`, build and CI configuration | `main` through pull requests | Integration, playable preview builds, round planning |
| Worker A | Simulation and balance | `src/core/`, `tools/`, `tests/unit/core*` | `feat/core-simulation` | Round 2: make light the best strategy, gentler first boss, uses for ash and pits, the Stations puzzle mode |
| Worker B | Graphics and sound | `src/render/`, `src/audio/` | `feat/render-audio` | Round 3: look and feel in the integrated game, endings, icons and key art, first paint, music analysis |
| Worker C | Interface and application | `src/ui/`, `src/app/`, `src/main.ts`, `index.html`, `tests/e2e/`, `tests/unit/app*` | `feat/ui-interface` | Round 2: the Stations interface, clearer forecasts, first-time hints, key rebinding, faster browser tests |

- A worker edits only the paths it owns. A problem elsewhere is reported to its owner with a reproduction.
- Changes to `src/core/types.ts` are additive and are named in the worker's report.

# Git Workflow
- Each worker must operate on its own branch and Git worktree.
- Commit and push completed changes regularly.
- Create, review, test, and merge pull requests.
- Every change reaches `main` through a pull request, never by a direct push or merge. When a worker finishes, the lead pushes the branch, opens the pull request, reviews the diff, waits for CI to pass, and merges it.
- Only the lead may merge pull requests or merge into `main`. Workers never merge their own or each other's work into `main`.
- Branch naming convention: `<type>/<scope>-<short-desc>`.
- Never merge untested or broken code.

# Documentation

- DECISION.md: After every worker's development round, append a table containing the date, agent, data, decision, and reasoning.
