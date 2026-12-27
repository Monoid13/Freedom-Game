# Vesperstone

Follow [AGENTS.md](AGENTS.md) for the working process and assignments. The goal is in [PROMPT.md](PROMPT.md), the game design in [docs/DESIGN.md](docs/DESIGN.md), and past decisions in [DECISION.md](DECISION.md).

@AGENTS.md

## Commands

- `npm ci` installs dependencies; `npm run dev` starts the game locally.
- `npm run check` runs types, lint, unit tests and the production build. It must pass without errors or warnings before a merge.
- `npm run e2e` plays the production build in a real browser.

## Rules for the code

- `src/core` is a pure, deterministic simulation: no DOM, no clock, no `Math.random`. State is plain JSON and `step` never mutates its input.
- Rendering, audio and UI import the simulation only through `src/core/index.ts`, and react to `GameState` and `GameEvent`.
- An action preview must always equal the real outcome.
- No runtime dependencies and no external assets. Art and sound are procedural.
- Never skip or weaken a test to make it pass.

## Commits and pull requests

- Conventional commit messages, such as `feat(core): add the cantor`.
- No tool attribution, co-author trailers or session links in commits, pull requests or code.
