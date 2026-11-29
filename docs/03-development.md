# 3. Development

[Contents](README.md) · Previous: [2. Getting started](02-getting-started.md) · Next: [4. Features and controls](04-features.md)

## 3.1 Commands and hooks

`pnpm install` in `web/` installs the Git hooks (Husky, in `web/.husky/`). Every command below is also run by a hook, so a commit or a push fails when one of them fails.

| What | Command | Hook |
| --- | --- | --- |
| Front lint (Prettier + ESLint + markdownlint on every `*.md`) | `cd web && pnpm lint` (fix: `pnpm format`) | pre-commit |
| Front type check | `cd web && pnpm check` | pre-commit |
| Go lint + format check | `cd server && golangci-lint run ./...` (fix: `golangci-lint fmt`) | pre-commit |
| Commit message | Conventional Commits, checked by commitlint | commit-msg |
| Branch name | `<type>/<kebab-case>` | pre-push |
| Front unit tests, 100 % coverage | `cd web && pnpm test` | pre-push |
| Go tests, 100 % coverage | `cd server && go test -race -cover ./internal/...` | pre-push |
| End-to-end tests | `cd web && pnpm test:e2e` | pre-push |

The markdownlint rules are in [`.markdownlint-cli2.jsonc`](../.markdownlint-cli2.jsonc): lines are not wrapped (one paragraph or list item per line), and `CHANGELOG.md` is skipped since release-please writes it.

## 3.2 Tests

- Front unit tests run in a real headless Chromium (Vitest browser mode): real canvas, `<dialog>` and focus.
- Go tests use an in-memory Redis (miniredis): no Redis needed.
- End-to-end tests (Playwright) start their own Go server (`:3017`, Redis database 14) and Vite (`:5183`): Redis must be running. They run on a desktop and a mobile project, with sign-in on and test accounts written straight into Redis. `e2e/a11y.spec.ts` runs axe-core (WCAG 2.2 AA rules) on the board and the open palette; it only sees the DOM, so the canvas, the keyboard path and the announcements stay covered by the other specs.
- Coverage must stay at 100 % on both sides; the thresholds fail the run otherwise.

## 3.3 Conventions

Naming, languages (English code, French UI), commits, branches, UI rules and test habits are in [CLAUDE.md](../CLAUDE.md).
