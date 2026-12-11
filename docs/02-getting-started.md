# 2. Getting started

[Contents](README.md) · Previous: [1. Overview](01-overview.md) · Next: [3. Development](03-development.md)

## 2.1 Requirements

Go, Node, pnpm and Redis. On macOS, with the Go linter used by the hooks:

```bash
brew install go redis pnpm golangci-lint
```

## 2.2 First run

Three terminals, from the repository root:

```bash
redis-server --daemonize yes
```

```bash
cd server && go run .
```

```bash
cd web && pnpm install && pnpm dev
```

Then open <http://localhost:5173>. Vite proxies `/api` and `/ws` to the Go server on `:3007`.

`pnpm install` also installs the Git hooks (see [3.1](03-development.md#31-commands-and-hooks)). To run the front unit tests, install their browser once: `cd web && pnpm exec playwright install chromium`.

Without any sign-in provider configured, anyone can paint, counted by IP. To paint without waiting for the quota: `PIXEL_REFILL_MS=0 go run .`.

## 2.3 Sign-in and moderation locally

1. Copy `server/.env.example` to `server/.env` (ignored by Git). Variables already set in the environment win over it.
2. Fill in a Google, Discord or GitHub client id and secret (the template says where to get them). Their redirect URL is `http://localhost:5173/api/auth/{provider}/callback`.
3. Restart the server, sign in, choose a pseudo, then read your `id` at <http://localhost:5173/api/me>.
4. Put that id in `ADMIN_IDS` in `server/.env` and restart: the « Modération » button appears.

Every variable is listed in [8. Configuration](08-configuration.md).

## 2.4 Troubleshooting

- **The page loads but stays empty or offline**: the Go server is not running, or Redis is not (`redis-cli ping` should answer `PONG`).
- **`address already in use`**: another server holds `:3007` or `:5173`; stop it or set `ADDR`.
- **End-to-end tests fail at start**: they need Redis running and the ports 3017 and 5183 free.
