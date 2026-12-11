# 1. Overview

[Contents](README.md) · Next: [2. Getting started](02-getting-started.md)

## 1.1 Purpose

pixelnul is a shared pixel canvas of 640 × 360 pixels (230,400 in all), in the spirit of r/place. Draw something alone and it lasts a minute; draw it with friends and it might survive the night. It is named after Pixel, a tabby cat with a white blaze and a short temper: he is the logo, and he does not care about your drawing.

How a player uses it:

1. **Pick a colour.** The palette sits at the bottom of the screen (or press `C`).
2. **Click.** The pixel appears for everyone, instantly.
3. **Wait a little.** Each player has a small stock of pixels that refills over time, so nobody can flood the board alone: big drawings need a team.
4. **Wander around.** Drag to move, pinch or Ctrl + scroll to zoom, like a Figma board. The minimap shows where the action is.

Watching is free; painting needs a Google, Discord or GitHub sign-in and a pseudo. Around that: the history of every pixel, stats, a PNG download, a template to paint by, reports and moderation. All of it is in [4. Features and controls](04-features.md).

Goals that shape the code:

- **Fair**: same quota for everyone, no paid pixels, no ads, no tracking. Sign-in keeps only an account id, never a name or an e-mail.
- **Live**: a pixel reaches every viewer within about 100 ms.
- **Accessible**: fully usable with a keyboard and a screen reader, colours have names, animations respect reduced motion.
- **Friendly**: players report hateful content, moderators repaint zones and ban accounts.
- **Simple to run**: one Go binary, one Redis, a static front.

The interface is in French; the code and its documentation are in English.

## 1.2 Architecture

```text
browser (Svelte 5, one full-screen <canvas>)
   │  HTTP /api/*  : config, toiles and their chunks, pixel history, stats, sign-in, reports, moderation
   │  WebSocket /ws: paints up, batched pixels and quota down
   ▼
Go server (:3007) ── Redis (pixels, history, accounts, sessions, reports, stats)
                  └─ SQLite (espaces, toiles, roles)
```

- **Server** (`server/`): validates every paint, applies it with an atomic Lua script in Redis, and broadcasts all pixels painted in the last 100 ms as one batch to every connection. It also serves the sign-in (Google, Discord, GitHub), the stats, the reports and the moderation routes. Details: [5. Storage](05-storage.md), [6. API and protocol](06-api.md), [7. Protections](07-protections.md).
- **Front** (`web/`): loads the board as 256 × 256 chunks, draws them on a canvas with its own camera, and applies the live batches. The canvas engine is independent of Svelte; components only display and forward events.
- **Production**: Caddy serves the static front and proxies `/api` and `/ws` to the Go server, on one VPS. See [9. Release and deploy](09-release-deploy.md).

## 1.3 Repository layout

```text
server/            Go server (entry point main.go, code in internal/)
  internal/account/  users, pseudos and sessions
  internal/board/    pixel geometry, palette, Redis store
  internal/server/   HTTP routes, sign-in, WebSocket, moderation, quotas, broadcast hub
web/               Svelte 5 + Vite + TypeScript front (pnpm)
  src/lib/           framework-free logic (API, live connection, keyboard, quota, …)
  src/lib/engine/    canvas engine: camera, chunk cache, minimap, rendering and input
  src/components/    Svelte components
  e2e/               Playwright end-to-end tests
  .husky/            Git hooks
tools/pixeltext.py 3 × 5 pixel font, used to make the welcome image
docs/              this documentation
```

A more detailed map, and the rules for keeping it tidy, are in [CLAUDE.md](../CLAUDE.md#layout).
