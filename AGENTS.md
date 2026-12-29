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
| Lead | Planning, shared contract, review, testing, merging, releases | `docs/`, `src/core/types.ts`, build and CI configuration | `main` through pull requests | Review the vigil curve and save compatibility, then the 3D board, input and visibility |
| Worker A | Simulation and balance | `src/core/`, `tools/`, `tests/unit/core*` | `fix/core-vigils` | Reproduce both learner samples and tune vigils 0, 4, 5, 7 and 8. Next, relic pairs, weaker tools, monstrances and echoes |
| Worker B | Graphics and sound | `src/render/`, `src/audio/` | `feat/render-cathedral` | Project the cathedral in 3D and preserve flat view. Check threats and performance, especially floor 7. Refresh release pictures after tuning |
| Worker C | Interface and application | `src/ui/`, `src/app/`, `src/main.ts`, `index.html`, `tests/e2e/`, `tests/unit/app*` | `fix/app-rules`, `feat/ui-depth` | Save compatibility and a persistent camera choice. Check keyboard play at 1366x768, returning players and winners |

- A worker edits only the paths it owns. A problem elsewhere is reported to its owner with a reproduction.
- Changes to `src/core/types.ts` are additive and are named in the worker's report.

# Git Workflow
- Each worker must operate on its own branch and Git worktree.
- Commit and push completed changes regularly.
- Create, review, test, and merge pull requests.
- Every change reaches `main` through a pull request, never by a direct push or merge. When a worker finishes, the lead pushes the branch, opens the pull request, reviews the diff, waits for CI to pass, and merges it.
- Fix all pull request problems before merging: failing or flaky checks, merge conflicts, and every review comment, including those from automated reviewers.
  - Fix the cause. Never hide a problem with a retry, a longer timeout, or a weaker test.
  - Check each review comment against the code, then fix it, or record why it does not apply. Resolve its thread only after that.
  - A problem found after merging is fixed in a new pull request before the next round's work lands.
  - Push only finished work to a branch with an open pull request. Backups go to `chore/backup-*` branches.
- Only the lead may merge pull requests or merge into `main`. Workers never merge their own or each other's work into `main`.
- Branch naming convention: `<type>/<scope>-<short-desc>`.
- Never merge untested or broken code.

# Documentation

- DECISION.md: After every worker's development round, append a table containing the date, agent, data, decision, and reasoning.
