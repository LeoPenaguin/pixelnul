# 6. API and protocol

[Contents](README.md) · Previous: [5. Storage](05-storage.md) · Next: [7. Protections](07-protections.md)

Changes (`POST`, `PATCH`, `DELETE`) need a JSON body (`Content-Type: application/json`), otherwise 415.

Every toile route takes its id: `main` is the public toile. A toile that does not exist is a 404; one the user may not see a 401 (signed out) or a 403. Rights: [11.3](11-spaces.md#113-roles).

## 6.1 Public routes

| Route | Returns |
| --- | --- |
| `GET /api/config` | the palette and sign-in providers (`auth`, e.g. `["google", "discord", "github"]`, empty when off) |
| `GET /api/boards/{id}` | the toile `{id, title, description, size, see, place, created, width, height}`, with what the user may do there `access: {see, place, admin, own}` |
| `GET /api/boards/{id}/chunks/{cx}/{cy}` | the raw chunk bytes (gzipped when the client accepts it) |
| `GET /api/boards/{id}/pixels/{x}/{y}` | `{x, y, c, changes, lastChange, by}` (`by` = pseudo of the last painter, or null) |
| `GET /api/boards/{id}/heat/{cx}/{cy}` | the paint counts of a chunk, one byte per pixel (capped at 255) |
| `GET /api/boards/{id}/stats` | the toile's statistics (recomputed at most every 10 s) |
| `GET /api/boards/{id}/image.png` | the whole toile, one image pixel per pixel (redrawn at most every 10 s); cached publicly only when everyone sees it |
| `GET /api/board.png` | the public toile's image: the link preview (`og:image`) |

## 6.2 Sign-in and account

- `GET /api/auth/{provider}/login?next={path}` → the provider → `GET /api/auth/{provider}/callback`, which sets an `HttpOnly`, `SameSite=Lax` session cookie (`Secure` when `PUBLIC_URL` is https), then goes back to `next` (a path of the site only, `/` otherwise).
- `GET /api/me` returns `{id, pseudo, admin, banned, provider}` or `null`; `admin` = site admin.
- `POST /api/me/pseudo` `{"pseudo"}` chooses or changes the pseudo, unique on the site: 400 invalid, 409 taken or reserved, 429 if changed less than a week ago (any change, case included); a banned account keeps it (it may choose a first one, which a moderator needs to lift the ban).
- `POST /api/auth/logout` signs out; `DELETE /api/me` deletes the account and its roles on the toiles.

A pseudo has 3 to 20 characters: Latin letters with French accents (no look-alike from another alphabet) and digits. Pseudos chosen before `.`, `_` and `-` were refused keep them.

## 6.3 WebSocket

`/ws` for the public toile, `/ws/{id}` for a toile by id (404, 401 or 403 as above):

- The client sends `{"x","y","c"}`.
- With sign-in on, the account is read when the connection opens (the front reconnects after signing in or out). A pixel goes only if, at that moment, the user may place on the toile (rights read again on every pixel), has a pseudo.
- Past a pixel ceiling (see [7. Protections](07-protections.md)) the server closes the connection (code 1008, the pixel is not painted); the front reconnects and reloads the board. It broadcasts every 100 ms a batch `{"t":"b","p":[x,y,c, x,y,c, …]}` of every pixel painted meanwhile on that toile. There is no acknowledgement: the front shows a pixel as soon as it is sent, and if that pixel is not broadcast back within 3 s (refused silently: rights, storage error) it reloads the chunk and announces « Pixel refusé ».
- Messages over 512 bytes are compressed (permessage-deflate) when the browser supports it.

## 6.4 Reports

Sign-in on. `POST /api/boards/{id}/reports` `{"x","y","reason","comment"}`, from anyone who sees the toile, signed in or not, reports the content around a pixel or a bug. `reason` is `hate`, `sexual`, `personal`, `other` or `bug`; the last two need a `comment` (at most 500 characters); 400 otherwise. 3 in a row per IP, then one a minute (429); at most 200 pending per toile (503).

## 6.5 Moderation

The toile's team (on the public toile: `ADMIN_IDS`), otherwise 403.

- `POST /api/boards/{id}/fill` `{"x0","y0","x1","y1","c"}` paints a rectangle, corners included, in any order (400 outside the toile, 413 over 65,536 pixels). It erases those pixels' history too (paint counts, last change, last painter): nothing of what was there shows.
- `POST /api/boards/{id}/ban` `{"pseudo","banned"}` bans the owner of a pseudo from the site, or lifts the ban (404 unknown pseudo).
- `GET /api/boards/{id}/reports` lists the pending reports, newest first; `DELETE /api/boards/{id}/reports/{report}` dismisses one.

## 6.6 A toile's people and access

Its owners only (on the public toile: `ADMIN_IDS`), otherwise 403.

- `GET /api/boards/{id}/people` lists the people with a role there, by pseudo: `[{pseudo, role}]`.
- `POST /api/boards/{id}/people` `{"pseudo","role"}` gives the owner of a pseudo a role there: `admin` (administrateur: moderates), `player` (joueur), `viewer` (spectateur), or `""` to take it back (400 any other role, 404 unknown pseudo). A ban goes through `/ban`.
- `PATCH /api/boards/{id}` `{"see","place"}` saves who sees the toile (`everyone`, `signedin`, `invited`) and who places pixels (`signedin`, `invited`, `team`); 400 otherwise. It applies at once.

After a role or an access change, the server closes the toile's live connections: who sees it is only checked when one opens. The front reconnects on its own and reads the toile again, so new rights show at once, and a toile it may no longer see shows the refusal screen.
