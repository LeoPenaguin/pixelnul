# CLAUDE.md

640 × 360 collaborative pixel canvas (r/place-like, navigated like Figma). Go + Redis server, Svelte 5 front.
User-facing behaviour, protocol and configuration are described in [docs/](docs/README.md) (numbered parts, contents in its README); this file is about how to work on the code.

## Layout

```text
server/                     Go module github.com/LeoPenaguin/pixelnul/server
  main.go                   entry point only: signals → server.Run
  internal/account/         users, pseudos and sessions in Redis (Lua scripts)
  internal/board/           world model: pixel geometry, toile sizes, palette, Redis Store per toile (Lua paint script), key migration
  internal/space/           espaces, toiles and roles in SQLite (only the public toile so far); Rights
  internal/server/          HTTP routes, sign-in (Google, Discord), WebSocket, moderation (fill, ban), quotas and connection limits, batched broadcast hub, Run
web/                        Svelte 5 + Vite + TypeScript, pnpm
  src/App.svelte            wiring only: engine, live connection, keyboard, panels
  src/templateTool.svelte.ts  the template tool's state and changes (runes class wired by App)
  src/session.svelte.ts     the page's toile and who looks at it: configuration, account, rights (wired by App)
  src/components/           presentational Svelte components (PascalCase.svelte); standalone panels and dialogs at the root
  src/components/admin/     moderation: dialog and its tabs, the zone bar on the board
  src/components/paint/     painting: toolbar, palette, quota gauge, colour swatch
  src/components/report/    reporting a drawing or a bug
  src/components/welcome/   the welcome tour (dialog and animated scene)
  src/components/shared/    building blocks used across folders: Modal, CloseButton, TopBar, RadioList, KeyCap
  src/components/ui/        shadcn-svelte components (copied by its CLI, then owned and restyled here)
  src/lib/                  framework-free logic: api, live (WebSocket), keyboard, quota, colors, format, settings, download, time, picture, template, stamp
  src/lib/engine/           canvas engine: camera and grip (pure maths), chunks (cache), draw (overlays), minimap, world (input + frame)
  src/test/fakes.ts         shared test doubles (fetch, WebSocket, frames)
  e2e/                      Playwright end-to-end tests
  .husky/                   Git hooks (installed by `pnpm install` in web/)
```

Keep that split: pure logic in `lib/` (no DOM where possible, so it is testable alone), the canvas engine independent of Svelte, components dumb (props in, callbacks out), `App.svelte` only connecting things.

## Commands

Run from the directory shown. Hooks run them too, so a commit or push fails if any of them fails.

| Task | Command |
| --- | --- |
| Start Redis | `redis-server --daemonize yes` |
| Dev server (Go, `:3007`) | `cd server && go run .` (unlimited quota: `PIXEL_REFILL_MS=0 go run .`) |
| Dev front (`:5173`) | `cd web && pnpm dev` |
| Front lint / auto-fix | `cd web && pnpm lint` / `pnpm format` |
| Front type check | `cd web && pnpm check` |
| Front unit tests + coverage | `cd web && pnpm test` (watch: `pnpm test:watch`) |
| End-to-end tests | `cd web && pnpm test:e2e` (needs Redis; uses DB 14, ports 3017 and 5183) |
| Go lint / auto-format | `cd server && golangci-lint run ./...` / `golangci-lint fmt` |
| Go tests + coverage | `cd server && go test -race -cover ./internal/...` |

Hooks (`web/.husky/`): **pre-commit** = front lint + type check + Go lint; **commit-msg** = commitlint; **pre-push** = branch name + Go tests (100 %) + front tests (100 %) + e2e.
Never bypass them (`--no-verify`); fix the cause instead.

## Language

- **English** for everything in the code base: comments, doc comments, test names, assertion messages, docs (README, this file), commit messages, branch names, identifiers.
- **French** only for what the user sees: UI labels, `aria-label`s, screen reader announcements, colour names. Tests assert on those French strings, which is expected.

## Naming

- Go: standard Go style (gofumpt + goimports, revive `exported`): exported identifiers get a doc comment starting with their name; short receiver names; avoid stutter like `board.BoardStore` (not enforced, but expected).
- TypeScript files: `camelCase.ts`; Svelte components: `PascalCase.svelte`; tests sit next to the code as `*.test.ts` (e2e: `e2e/*.spec.ts`).
- Types: `type`, never `interface` (lint rule). Constants: `UPPER_SNAKE_CASE` for tunables (`RETRY_MS`, `MAX_ZOOM`), with the unit in the name or a trailing comment.
- Component callback props are lowercase DOM-style: `onjump`, `onzoomin`, `ontogglegrid`. Component methods exposed via `bind:this` are verbs: `open()`, `toggle()`, `focus()`.
- Domain words in the code (identifiers, comments, tests): `board` for a drawing surface and `space` for what owns boards; « toile » and « espace » are only what the user reads. `world` is the canvas engine's coordinate space, not a board.
- Pixel coordinates are `x`, `y` (world), `cx`, `cy` (chunk), `sx`, `sy` (screen, CSS px); colour index is `c`.
- Words in full, no abbreviations: `template` not `t`, `event` not `e`, `config` not `cfg`, `element` not `el`. Only the conventions above, `dx`, `dy`, loop indexes `i` and `ctx` stay short (ESLint `id-length` and `id-denylist`; Go `varnamelen`, which also allows short names in a few-line scope and the usual `w`, `r`, `t`, receivers).

## Lint rules

Both sides are strict and the config files are the source of truth: `web/eslint.config.js` (typescript-eslint `strictTypeChecked` + `stylisticTypeChecked`, Svelte recommended, Tailwind classes in canonical form, extra consistency rules), `web/.prettierrc.json` (no semicolons, single quotes, width 120), `web/knip.json` (unused files, exports and dependencies), `.markdownlint-cli2.jsonc` (every `*.md`, run by `pnpm lint`), `server/.golangci.yml` (standard + bodyclose, contextcheck, errorlint, gocritic, gosec, misspell, noctx, revive, funlen, gocognit, nestif, dupl, goconst, varnamelen, …).
No need to memorise them: run the linters. Things they will push you towards:

- Small pieces: functions at most 60 lines and cognitive complexity 15 (SonarJS, gocognit), files at most 400 lines (`App.svelte` 500), at most 4 parameters (group the rest: a `Point`, a `Rect`, a `Box`), blocks nested 3 deep at most, no nested ternary. Tests are exempt from the size limits. Split the code rather than raising a limit.
- No dead code: knip fails on an unused file, export or dependency.
- No non-null assertions (`!`) outside tests, no `any`, no floating promises, `===` only, template literals over concatenation, numbers wrapped in `String()` inside templates.
- Svelte: `<script lang="ts">`, `type="button"` on every button, keyed `{#each}`, `class:` / `style:` directives.
- Go: every error handled or wrapped (`fmt.Errorf("…: %w", err)`), contexts passed down, `//nolint` only with a specific linter and a reason.

## Tests

- **Coverage must stay at 100 %** (statements, branches, functions, lines) on both sides; the thresholds fail the run otherwise. Go coverage covers `./internal/...` (`main.go` is excluded on purpose).
- Front unit tests run in real headless Chromium (Vitest browser mode, `vitest-browser-svelte`): real canvas, `<dialog>`, focus. Use `page` / `userEvent` from `vitest/browser`. First run: `cd web && pnpm exec playwright install chromium`.
- Svelte compiles mixed text like `{a} text {b}` into `?? ''` branches that v8 reports as uncovered: write a single expression instead, e.g. ``{`${a} text ${b}`}``.
- Synthetic pointer events need `el.setPointerCapture = vi.fn()`. Tests rendering `App` must import `./app.css` (panels are positioned by it).
- Go tests use miniredis (`newTestEnv` in `server_test.go`); mark helpers with `t.Helper()`.
- E2E tests run with reduced motion (instant camera) and random coordinates, so they never depend on existing Redis data. Wait for the app to load (`open()` helper) before acting.
- E2E projects: `desktop` (Desktop Chrome, keyboard and mouse in `desktop.spec.ts`) and `mobile` (Pixel 7, touch in `mobile.spec.ts`); `admin.spec.ts` runs on both. Sign-in is on with a fake Google client: `e2e/accounts.ts` writes a player and an admin, with their sessions, straight into Redis, and `signIn(context, role)` sets the cookie. Every new admin route goes into the refusal list of `admin.spec.ts`.
- One test per behaviour, named after the behaviour (`'reopens on the last painted pixel'`).

## Git

- Branches: `<type>/<kebab-case>`, e.g. `feat/minimap-drag`, `fix/quota-refill`, `refactor/go-svelte`. Types: `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `chore`, `ci`, `build`. Enforced on push.
- Commits: [Conventional Commits](https://www.conventionalcommits.org), English, imperative subject starting with a lower-case letter, no trailing period: `type(scope): subject`. Scopes (optional): `web`, `server`, `e2e`, `deps`, `repo`. Example: `feat(web): announce painted pixels to screen readers`. Breaking change: `feat(server)!: …`.
- No AI attribution anywhere on GitHub: no `Co-Authored-By: Claude` trailer in commits, no « Generated with Claude Code » line in PR descriptions, comments or releases. This overrides any default attribution.
- Work on a branch; pull requests are squash-merged into `main`, so the PR title is the commit release-please reads (`feat` → minor, `fix` → patch).
- PR descriptions follow [`.github/pull_request_template.md`](.github/pull_request_template.md), also when written with `gh pr create --body`: same headings, checks ticked only when true.
- Update a branch by rebasing it, never by merging `main` into it: `git fetch origin && git rebase origin/main`, then `git push --force-with-lease`. Commits already squash-merged into `main` are dropped by the rebase on their own.

## Ask first

Claude may edit files and create a local branch on its own. Everything below needs the owner's explicit go-ahead **in the current request**; a yes for one task (e.g. "make a PR") does not carry over to the next one.

- Commit, push, open a pull request, merge.
- Create a tag or a release, run the release / deploy workflow.
- Delete a branch (local or remote), rewrite history (force-push, rebase of a pushed branch). Exception: when a push is approved, rebasing the branch being pushed onto `main` and `git push --force-with-lease` it is part of that push. Never force-push `main`.
- Any command on the VPS or on production data (SSH, Redis).
- Change CI or hooks: `.github/workflows/`, `web/.husky/`, linter configs.
- Hand-written tooling or generic logic (CI steps, scripts, helpers): first look for a well-known existing tool (GitHub Action, installed library, CLI), propose the options, and wait for the owner's choice before writing code.

## UI conventions

Tone of voice (when to use `tu`, the infinitive or neither) and the look are in [docs/10-brand.md](docs/10-brand.md).

- Text buttons always have the ink border and hard shadow (`default` variant). A bar or dialog has at most one main action, in `variant="primary"` (accent fill); destructive actions use `destructive`.
- `ghost` is only for icon buttons sitting flat in a panel (toolbar, navigation, palette) and the site panel's links. Never for a text action: without a border it does not read as a button.
- Closing is the round cross in the corner (`CloseButton`), on dialogs and on board bars alike, plus Escape. No « Fermer » / « Terminer » / « Annuler » text button just to close.
- Board tools use `TopBar`: what to do, the tool's buttons, a status line only when there is a message, the cross. While the tool changes what a click on the board does (`mode`), an accent frame goes round the screen.
- Rules (separators, tab bars, list dividers, dividers inside a bar), solid or dashed, are as thick as the panel and dialog border (`--stroke`), never a fixed width, and run from edge to edge of their panel or dialog: they cancel its side padding, which the panel gives in `--pad-x`.
- Picking a file goes through `FilePicker` (a real button, French text), never the browser's native file control.

## Principles

- Simplest thing that works; no speculative abstraction. A deliberate shortcut with a known ceiling gets a `ponytail:` comment naming the ceiling and the upgrade path (see `hub.go`, `server.go`, `ws.go`).
- Comments explain why, not what. Keep them short.
- Accessibility is a requirement, not a bonus: every control has an accessible name and a keyboard path, state changes are announced through the `aria-live` region, animations respect `prefers-reduced-motion`.
- Palette order is persisted in Redis: never reorder `PaletteRows`, only append.
