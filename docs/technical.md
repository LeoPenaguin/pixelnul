# pixelnul: technical reference

Everything the [README](../README.md) leaves out: how to run and develop it, every control, the storage and protocol, the protections and the server configuration.

## Run locally

Requirements: Go, Node, pnpm and Redis (`brew install go redis pnpm golangci-lint`).

```bash
redis-server --daemonize yes
```

```bash
cd server && go run .
```

```bash
cd web && pnpm install && pnpm dev
```

Then open <http://localhost:5173> (Vite proxies `/api` and `/ws` to the Go server on `:3007`).

## Development

`pnpm install` also installs the Git hooks (Husky). Every command below is also run by a hook.

| What | Command | Hook |
| --- | --- | --- |
| Front lint (Prettier + ESLint + markdownlint) | `cd web && pnpm lint` (fix: `pnpm format`) | pre-commit |
| Front type check | `cd web && pnpm check` | pre-commit |
| Go lint + format check | `cd server && golangci-lint run ./...` (fix: `golangci-lint fmt`) | pre-commit |
| Commit message | Conventional Commits, checked by commitlint | commit-msg |
| Branch name | `<type>/<kebab-case>` | pre-push |
| Front unit tests, 100 % coverage | `cd web && pnpm test` | pre-push |
| Go tests, 100 % coverage | `cd server && go test -race -cover ./internal/...` | pre-push |
| End-to-end tests | `cd web && pnpm test:e2e` | pre-push |

- Front unit tests run in a real headless Chromium (Vitest browser mode). Once: `cd web && pnpm exec playwright install chromium`.
- Go tests use an in-memory Redis (miniredis): no Redis needed.
- End-to-end tests start their own Go server (`:3017`, Redis database 14) and Vite (`:5183`): Redis must be running.

See [CLAUDE.md](../CLAUDE.md) for conventions (naming, commits, branches, layout).

## Controls

- Drag, wheel or two fingers: pan. Ctrl + wheel, pinch or `+` / `-`: zoom. A pinch on the interface does nothing (`touch-action: pan-x pan-y`, and `gesturestart` stopped for Safari): only the board zooms.
- Click (without dragging): paint a pixel with the selected colour. Outside the 1280 × 720 world (grey area), nothing is painted.
- The cursor shows what a click would do: crosshair = paint, hand = outside the world (pan only), forbidden = no pixel left or offline, closed hand while dragging.
- Phones (small touch screens): no X / Y panel and no minimap, the board is navigated by hand.
- Bottom toolbar: palette button (`C`), showing the current colour and its name (never colour alone). Clicking a colour picks it and closes the palette; arrow keys browse it, Escape closes it. Quota gauge, then the template button.
- Bottom-right buttons: zoom in / out, back to 0, 0 (`0`), download, report a drawing (flag) and a bug (bug icon) (sign-in on), grid (`G`, pressed when shown; remembered in the browser: a line every pixel once zoomed in, darker ones every 10 and every 100 pixels at any zoom where they stay 16 px apart; two levels at most at a time), shortcut list (`?`, hidden on small touch screens).
- Template (« Modèle » button, layers icon, in the bottom toolbar right of the quota gauge): any image, shrunk to 100 pixels wide at most and turned into palette colours, laid over the board as a guide to paint by. Only in this browser: nothing is sent, other players do not see it; remembered in `localStorage` (`pixels:template`, the shrunk image as a PNG, so a resize after a reload starts from it, not from the original). Each of its pixels is a small opaque dot in the middle of the board pixel (a third of its width, half once zoomed out below 6 px per pixel), so the board shows around it; never drawn whole or see-through, at any zoom, since it would look painted. While it is being placed (right after picking the image, or whenever the button is pressed again with one laid), it is framed with a handle on each corner: dragging it moves it, dragging a corner resizes it with the opposite corner fixed and its proportions kept (up to the board's width); a click (or Enter) off it centres it there instead of painting; « − » / « + » in the bar resize it by a tenth. « Valider » (or Escape, or the button again) lays it: clicks paint again. « Annuler » puts it back as it was before this edit, or drops a new one; a laid one can also be deleted (bin icon). Once laid, an eye button next to « Modèle » (or `M`) hides or shows it, pressed while hidden (remembered; the next edit shows it again, the eye greyed meanwhile). Over a pixel it covers, the pixel panel (top left) shows « Modèle » with the colour it wants there, and the keyboard cursor's announcement ends with « modèle : » and its name.
- Download: an image of the whole board, ×1 to ×4 (pixels stay square), in PNG (lossless: pixels stay sharp). Built in the browser from the chunks.
- The coordinates (top left) follow the pointer or the keyboard cursor, with the history of that pixel.
- Recenter, button / keyboard zoom and jumps are animated; a far jump starts a few screens before the target.
- Minimap (top right, hidden on small touch screens): drag to pan, click to fly there.
- On load, the view opens on 0, 0.
- Board tools (report, zones, template being placed) show a bar at the top centre and an accent frame round the whole screen while a click on the board does something else than painting; the bar's close cross or Escape ends them.
- Keyboard: arrows move a cursor (Shift: 10 pixels, the view follows), Enter or Space paints.
- Accessibility: every control has a name (colours have French names), the board announces the targeted and painted pixels to screen readers, and animations are disabled when the system asks for reduced motion.
- Hovering a pixel shows how many times it was painted, when it was last painted and by whom (pseudo).
- No heatmap view in the front any more, but the server still counts every pixel's paints and serves them (`GET /api/heat/{cx}/{cy}`): the view can come back (it was removed after commit `1c6208e`).
- Accounts (when a sign-in provider is configured: Google, Discord): watching is free, painting needs a sign-in and a pseudo chosen at the first one. The account menu changes the pseudo, signs out, or deletes the account (its past pixels stay, anonymous). Without any provider configured, anyone can paint, counted by IP.
- Stats (site panel): paints in total, share of the board painted, connected visitors (an account or an IP counts once, whatever its tabs), visitors today (UTC day, estimated by a Redis HyperLogLog `visitors:{day}`, kept for every day), paints per hour over the last 24 h, colours on the board, the day's 10 best painters (UTC day), the most disputed pixel.

## How it works

- The world is 1280 × 720 (16:9) and centred on 0, 0: x from -640 to 639, y from -360 to 359. It is stored in 256×256 chunks (6 × 4, the border ones partly outside). The size is `WorldWidth` / `WorldHeight` in `server/internal/board/pixel.go`; resizing needs no data migration (pixels outside a smaller world stay in Redis, hidden, and come back if it grows again).
- Each chunk is a Redis string `chunk:{cx}:{cy}` of 65,536 bytes, one byte = palette index (0 = white = never painted).
- History lives in three more strings per chunk, one fixed-width record per pixel at its offset (big-endian, missing = zero): `count:{cx}:{cy}` = paint count (4 bytes), `time:{cx}:{cy}` = time of the last paint (Unix ms, 8 bytes), `painter:{cx}:{cy}` = user id of the last painter (16 bytes, zero-padded, all zero when anonymous). A full chunk takes under 2 MB, and the stats read the counts as one string per chunk.
- The sorted set `top:{day}` (UTC day = Unix ms / 86,400,000) counts each user's paints that day; it expires after 2 days.
- The hash `stats:hourly` counts paints per Unix hour (`{hour}` = count), from the moment it was introduced.
- Painting runs an atomic Lua script: it writes the byte (`SETRANGE`), bumps the counter, timestamps the paint and records the painter. There is no per-paint history: moderation paints over. Repainting the same colour counts too: it costs a pixel and is broadcast like any other.
- Accounts: `{provider}:{sub}` → user id (`google:{sub}`, `discord:{id}`; the same person through two providers is two accounts); `user:{id}` hash (`google` or `discord` = that id, `pseudo`, `pkey`, `created`, `renamed` = time of the last pseudo change, `banned` = `1` when banned); `pseudo:{key}` → user id, where the key is the pseudo in lower case without accents nor `.`, `_`, `-` (Léo, LEO and l.e_o are one pseudo); `banned:{provider}:{sub}` → user id, so that an account deleted while banned comes back banned; `session:{sha256(token)}` → user id, 30 days (only the hash is kept: a leaked Redis dump opens no session). Only the account id is requested (Google: scope `openid`; Discord: scope `identify`, of which only `id` is kept): no name, no e-mail.
- `GET /api/config` returns the palette, quota and sign-in providers (`auth`, e.g. `["google", "discord"]`, empty when off); `GET /api/chunks/{cx}/{cy}` the raw chunk bytes (gzipped when the client accepts it); `GET /api/pixels/{x}/{y}` returns `{x, y, c, changes, lastChange, by}` (`by` = pseudo of the last painter, or null); `GET /api/heat/{cx}/{cy}` the paint counts of a chunk, one byte per pixel (capped at 255); `GET /api/stats` the world statistics (recomputed at most every 10 s).
- Sign-in: `GET /api/auth/{provider}/login` → the provider → `GET /api/auth/{provider}/callback`, which sets an `HttpOnly`, `SameSite=Lax` session cookie (`Secure` when `PUBLIC_URL` is https). `GET /api/me` returns `{id, pseudo, admin, banned, provider}` or `null`; `POST /api/me/pseudo` `{"pseudo"}` (400 invalid, 409 taken or reserved, 403 banned, 429 changed less than a week ago; a change of case or accents only is free). A pseudo has 3 to 20 characters and starts with a letter: Latin letters with French accents (no look-alike from another alphabet), digits, `.`, `_`, `-`. A banned account keeps its pseudo (it may choose a first one, which a moderator needs to lift the ban); `POST /api/auth/logout`; `DELETE /api/me` deletes the account.
- WebSocket `/ws`: the client sends `{"x","y","c"}`. With sign-in on, the account is read when the connection opens (the front reconnects after signing in or out), pixels from a connection without an account with a pseudo are ignored, and the quota is sent right away. The server answers `{"t":"q","n"}` (remaining quota) and broadcasts every 100 ms a batch `{"t":"b","p":[x,y,c, x,y,c, …]}` of every pixel painted meanwhile. Messages over 512 bytes are compressed (permessage-deflate) when the browser supports it.

- Moderation (accounts listed in `ADMIN_IDS`, otherwise 403): `POST /api/admin/fill` `{"x0","y0","x1","y1","c"}` paints a rectangle, corners included, in any order (400 outside the world, 413 over 65,536 pixels); it erases those pixels' history too (paint counts, so the heatmap, last change, last painter): nothing of what was there shows. `POST /api/admin/ban` `{"pseudo","banned"}` bans the account owning a pseudo, or lifts the ban (404 unknown pseudo). `GET /api/admin/reports` lists the pending reports, newest first; `DELETE /api/admin/reports/{id}` dismisses one. The front shows a « Modération » button to admins, opening a dialog in tabs: « Signalements » lists the reports (« Voir » flies there); « Toile » holds the board tools, including « Poser l'accueil », which lays `web/src/assets/welcome.png` (the cat and « Salut ! », made with `tools/pixeltext.py`) back on 0, 0; « Joueurs » bans. « Repeindre ou effacer des zones » turns the board into a selection tool: drag, or pick two corners (click or Enter), to draw as many zones as needed, then fill them all in the chosen colour, or « Effacer » them (white, colour 0: never painted, and with no history left), one `fill` per zone; the close cross or Escape goes back to painting. The welcome image is laid by the browser as rectangles (runs of one colour along a row, stacked when the next rows repeat them), one `fill` each; its transparent pixels leave the board as it is. The other mouse buttons, the wheel and the arrows still move the view.
- Reports (sign-in on): `POST /api/reports` `{"x","y","reason","comment"}` from anyone, signed in or not, reports the content around a pixel or a bug. `reason` is `hate`, `sexual`, `personal`, `other` or `bug`; the last two need a `comment` (at most 500 characters); 400 otherwise. 3 in a row per IP, then one a minute (429); at most 200 pending (503). Stored in the `reports` hash (id → JSON, with the reporter's pseudo, or empty when signed out: no IP is kept). In the front, the flag turns the next click (or Enter) on the board into picking the drawing to report, then asks why (the close cross or Escape gives up); the bug button asks for a description only, and sends the view centre.

## Protections

- Strict validation: integers, within world bounds, colour in the palette.
- Quota (token bucket): 10 pixels in a row, then one more every second, per account (shared by its tabs and devices), or per IP without sign-in. The quota survives disconnection.
- Batched broadcast every 100 ms: outgoing messages no longer scale with clicks.
- Anti-flood: 10 messages/s (burst 20) per connection, beyond that the connection is closed; messages are 256 bytes max.
- 10 WebSocket connections max per IP; cross-origin WebSockets are refused.
- A banned or deleted account can no longer paint, from its next pixel (checked on every paint, even on a connection opened before).
- Changes (`POST`, `DELETE`) need a JSON body (`Content-Type: application/json`, otherwise 415): another site's form cannot send one, on top of the `SameSite=Lax` cookie.
- Every 30 s the server pings each WebSocket; a write or ping not done within 10 s closes the connection (client gone or no longer reading) and frees its slot.
- Pixel history (`/api/pixels`): 20 requests in a row per IP, then 10 per second; beyond that, 429.

## Server configuration (environment variables)

Also read from `server/.env` (ignored by Git; template: `server/.env.example`). Variables already set in the environment win.

Behind a reverse proxy, the proxy must run on the same machine (loopback) and append the client to `X-Forwarded-For`: only then is that header trusted. Otherwise every visitor counts as the proxy's IP, and the limits per IP (10 WebSockets, quota without sign-in) apply to the whole site at once.

| Variable | Default |
| --- | --- |
| `ADDR` | `:3007` |
| `REDIS_URL` | `redis://localhost:6379` |
| `PIXEL_BURST` | `10` (pixels in a row) |
| `PIXEL_REFILL_MS` | `1000` (time to regain one pixel; `0` = unlimited, handy in dev: `PIXEL_REFILL_MS=0 go run .`) |
| `GOOGLE_CLIENT_ID`, `DISCORD_CLIENT_ID` | empty: that provider is off; none set: sign-in off, anyone paints |
| `GOOGLE_CLIENT_SECRET`, `DISCORD_CLIENT_SECRET` | required with the matching client id |
| `PUBLIC_URL` | `http://localhost:5173` (the site's address; each provider calls back `{PUBLIC_URL}/api/auth/{provider}/callback`) |
| `ADMIN_IDS` | empty (user ids allowed to moderate, separated by commas; sign in, then read your `id` at `/api/me`) |

## Release and deploy

`main` is always releasable (protected: pull requests only, CI green). Versions are `vX.Y.Z` tags, numbered by [release-please](https://github.com/googleapis/release-please) from the Conventional Commits merged since the last one: `fix` → patch, `feat` → minor, `!` → major.

After every merge into `main`, [`.github/workflows/release-please.yml`](../.github/workflows/release-please.yml) opens or updates a « chore(main): release X.Y.Z » pull request (version in `version.txt`, notes in `CHANGELOG.md`). To ship, merge it: release-please tags `main` and creates the GitHub Release.

The tag starts [`.github/workflows/release.yml`](../.github/workflows/release.yml): CI again, then a build (static Linux amd64 binary `pixelnul` + front in `web/`) attached to the GitHub Release as `pixelnul-v1.2.0.tar.gz`, then the deploy. To roll back, run the workflow by hand (Actions → Release → Run workflow) with an older tag; tags are never moved or deleted.

### One-time VPS setup

Production runs on an OVH VPS (Ubuntu 26.04, x86_64), reached by `ssh pixelnul-vps` (admin user `ubuntu`, key only). Base hardening: SSH keys only and no root login (`/etc/ssh/sshd_config.d/00-hardening.conf`, read before the cloud-init file that turns passwords on), `ufw` open on 22 (rate-limited: more than 6 connections in 30 s from one IP are refused), 80 and 443 (TCP + UDP), Ubuntu's automatic security updates.

`apt install redis-server caddy`. Redis listens on loopback only, with `appendonly yes` (at most one second of pixels lost on a crash).

One user per app, so other sites on the same VPS cannot touch it: `adduser --disabled-password pixelnul`, owner of `/opt/pixelnul` (mode 750). Caddy joins its group (`usermod -aG pixelnul caddy`) to read the front; `.env` stays 600.

```text
/opt/pixelnul/
  .env                 server configuration (see the table above), read from the working directory
  current -> releases/v1.2.0
  releases/v1.2.0/     pixelnul (binary), web/ (static front); the last 5 are kept
```

`/etc/systemd/system/pixelnul.service`, then `systemctl enable pixelnul`:

```ini
[Unit]
Description=pixelnul
After=network.target redis-server.service
Requires=redis-server.service

[Service]
User=pixelnul
WorkingDirectory=/opt/pixelnul
ExecStart=/opt/pixelnul/current/pixelnul
Environment=ADDR=127.0.0.1:3007
Restart=on-failure
NoNewPrivileges=yes
ProtectSystem=strict
ReadOnlyPaths=/opt/pixelnul
ProtectHome=yes
PrivateTmp=yes

[Install]
WantedBy=multi-user.target
```

Let that user restart it, and nothing else (`/etc/sudoers.d/pixelnul`, mode 440):

```text
pixelnul ALL=(root) NOPASSWD: /usr/bin/systemctl restart pixelnul
```

`/etc/caddy/Caddyfile`, one block per site. Caddy gets the certificates by itself once the domain points to the VPS, and appends the client to `X-Forwarded-For`:

```text
pixelnul.com {
  encode zstd gzip
  header {
    Strict-Transport-Security "max-age=31536000"
    X-Content-Type-Options nosniff
    Referrer-Policy same-origin
    Content-Security-Policy "frame-ancestors 'none'"
  }
  reverse_proxy /api/* 127.0.0.1:3007
  reverse_proxy /ws 127.0.0.1:3007
  root * /opt/pixelnul/current/web
  file_server
}

www.pixelnul.com {
  redir https://pixelnul.com{uri} permanent
}
```

### GitHub side

Settings → Environments → `production` (optionally with yourself as required reviewer, to approve each deploy):

| Kind | Name | Value |
| --- | --- | --- |
| secret | `DEPLOY_SSH_KEY` | private key of a dedicated pair (`ssh-keygen -t ed25519 -f pixelnul-deploy`), public half in `~pixelnul/.ssh/authorized_keys` prefixed with `restrict` (no forwarding, no terminal) |
| variable | `DEPLOY_HOST` | `57.129.196.187` |
| variable | `DEPLOY_USER` | `pixelnul` |
| variable | `DEPLOY_KNOWN_HOSTS` | output of `ssh-keyscan -t ed25519 <host>`, checked against the server's fingerprint |
| variable | `DEPLOY_PATH` | optional, default `/opt/pixelnul` |

Settings → Secrets and variables → Actions → repository secret `RELEASE_PLEASE_TOKEN`: a fine-grained personal access token on this repository only, with Contents and Pull requests in read and write (Settings → Developer settings → Fine-grained tokens). It must not be the default `GITHUB_TOKEN`, whose tags and pull requests start no workflow.
