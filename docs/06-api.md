# 6. API and protocol

[Contents](README.md) · Previous: [5. Storage](05-storage.md) · Next: [7. Protections](07-protections.md)

Changes (`POST`, `DELETE`) need a JSON body (`Content-Type: application/json`), otherwise 415.

## 6.1 Public routes

| Route | Returns |
| --- | --- |
| `GET /api/config` | the palette, quota and sign-in providers (`auth`, e.g. `["google", "discord"]`, empty when off) |
| `GET /api/chunks/{cx}/{cy}` | the raw chunk bytes (gzipped when the client accepts it) |
| `GET /api/pixels/{x}/{y}` | `{x, y, c, changes, lastChange, by}` (`by` = pseudo of the last painter, or null) |
| `GET /api/heat/{cx}/{cy}` | the paint counts of a chunk, one byte per pixel (capped at 255) |
| `GET /api/stats` | the world statistics (recomputed at most every 10 s) |
| `GET /api/board.png` | the whole board, one image pixel per board pixel (redrawn at most every 10 s); the link preview image (`og:image`) |

## 6.2 Sign-in and account

- `GET /api/auth/{provider}/login` → the provider → `GET /api/auth/{provider}/callback`, which sets an `HttpOnly`, `SameSite=Lax` session cookie (`Secure` when `PUBLIC_URL` is https).
- `GET /api/me` returns `{id, pseudo, admin, banned, provider}` or `null`.
- `POST /api/me/pseudo` `{"pseudo"}`: 400 invalid, 409 taken or reserved, 403 banned, 429 changed less than a week ago (any change, case included). A banned account keeps its pseudo (it may choose a first one, which a moderator needs to lift the ban).
- `POST /api/auth/logout` signs out; `DELETE /api/me` deletes the account.

A pseudo has 3 to 20 characters: Latin letters with French accents (no look-alike from another alphabet) and digits. Pseudos chosen before `.`, `_` and `-` were refused keep them.

## 6.3 WebSocket

`/ws`:

- The client sends `{"x","y","c"}`.
- With sign-in on, the account is read when the connection opens (the front reconnects after signing in or out), pixels from a connection without an account with a pseudo are ignored, and the quota is sent right away.
- The server answers `{"t":"q","n"}` (remaining quota) and broadcasts every 100 ms a batch `{"t":"b","p":[x,y,c, x,y,c, …]}` of every pixel painted meanwhile.
- Messages over 512 bytes are compressed (permessage-deflate) when the browser supports it.

## 6.4 Reports

Sign-in on. `POST /api/reports` `{"x","y","reason","comment"}`, from anyone, signed in or not, reports the content around a pixel or a bug. `reason` is `hate`, `sexual`, `personal`, `other` or `bug`; the last two need a `comment` (at most 500 characters); 400 otherwise. 3 in a row per IP, then one a minute (429); at most 200 pending (503).

## 6.5 Moderation

Accounts listed in `ADMIN_IDS`, otherwise 403.

- `POST /api/admin/fill` `{"x0","y0","x1","y1","c"}` paints a rectangle, corners included, in any order (400 outside the world, 413 over 65,536 pixels). It erases those pixels' history too (paint counts, last change, last painter): nothing of what was there shows.
- `POST /api/admin/ban` `{"pseudo","banned"}` bans the account owning a pseudo, or lifts the ban (404 unknown pseudo).
- `GET /api/admin/reports` lists the pending reports, newest first; `DELETE /api/admin/reports/{id}` dismisses one.
