# 5. Storage

[Contents](README.md) · Previous: [4. Features and controls](04-features.md) · Next: [6. API and protocol](06-api.md)

Pixels, accounts and everything live are in Redis; espaces, toiles and roles in SQLite (5.7); the paint journal's finished days in files (5.3).

Every key of a toile starts with `b:{id}:` (the public toile's id is `main`): the braces are a Redis Cluster hash tag that keeps a toile's keys together, which the paint script needs. The keys below are written without that prefix. Accounts and sessions (5.5) are site-wide, without it.

## 5.1 World

Each toile is centred on 0, 0. The public one is 640 × 360 (16:9): x from -320 to 319, y from -180 to 179. Toiles are stored in 256 × 256 chunks (4 × 2 for the public one, the border ones partly outside).

The sizes are `Sizes` in `server/internal/board/pixel.go` (S 128 × 72, M 320 × 180, L 640 × 360).

## 5.2 Pixels and history

- `chunk:{cx}:{cy}`: string of 65,536 bytes, one byte per pixel = palette index (0 = white = never painted). The palette order is persisted this way: colours are only ever appended.
- History, one fixed-width record per pixel at its offset (big-endian, missing = zero):
  - `count:{cx}:{cy}`: paint count (4 bytes);
  - `time:{cx}:{cy}`: time of the last paint (Unix ms, 8 bytes);
  - `painter:{cx}:{cy}`: user id of the last painter (16 bytes, zero-padded, all zero when anonymous).

A full chunk takes under 2 MB, and the stats read the counts as one string per chunk.

Painting runs an atomic Lua script: it writes the byte (`SETRANGE`), bumps the counter, timestamps the paint, records the painter and adds the paint to the journal. There is no per-pixel history beyond the last paint. Repainting the same colour counts too: it costs a pixel and is broadcast like any other.

## 5.3 Paint journal

Every change in order, to replay the board (time-lapses), and nothing about who made it: no user id, no IP.

- `journal` (stream): one entry per paint or moderation fill, added by the same script. The entry id is the Redis time in ms; field `p` = `x,y,c` for a paint, `x0,y0,x1,y1,c` for a fill.
- Every hour, the UTC days that ended more than 10 minutes ago move to `{JOURNAL_DIR}/{toile}/YYYY-MM-DD.csv.gz`, one line per change, time first (`ms,x,y,c` or `ms,x0,y0,x1,y1,c`), then leave Redis. If writing fails, the day stays in Redis and the next hour tries again.

## 5.4 Statistics

- `stats:hourly` (hash): paints per Unix hour (`{hour}` = count), from the moment it was introduced.
- `visitors:{day}` (HyperLogLog): estimated visitors of the UTC day, kept for every day.

## 5.5 Accounts and sessions

- `{provider}:{sub}` → user id (`google:{sub}`, `discord:{id}`; the same person through two providers is two accounts).
- `user:{id}` (hash): `google` or `discord` = that id, `pseudo`, `pkey`, `created`, `renamed` = time of the last pseudo change, `banned` = `1` when banned.
- `pseudo:{key}` → user id, where the key is the pseudo in lower case without accents nor `.`, `_`, `-` (Léo, LEO and l.e_o are one pseudo).
- `banned:{provider}:{sub}` → user id, so that an account deleted while banned comes back banned.
- `session:{sha256(token)}` → user id, 30 days. Only the hash is kept: a leaked Redis dump opens no session.

Only the account id is requested from the provider (Google: scope `openid`; Discord: scope `identify`, of which only `id` is kept): no name, no e-mail.

## 5.6 Reports

`reports` (hash, per toile): id → JSON, with the reporter's pseudo, or empty when signed out. No IP is kept.

## 5.7 Espaces and toiles (SQLite)

One file, `DB_PATH`, opened in WAL mode; its schema is migrated at start (`PRAGMA user_version`). The schema holds the whole plan of [11. Spaces](11-spaces.md), but only the public toile (`main`, espace `pixelnul`) exists so far, and its roles are given by pseudo by its owners (see [6.6](06-api.md#66-a-toiles-people-and-access)).

- `spaces` (id, name, invitation token, created) and `space_roles` (espace, user, `owner` or `admin`).
- `boards`: id, espace, title, description, size, who sees, who places, end, invitation token, created, and the picture (PNG) once archived.
- `board_people`: toile, user, role (`admin`, `player`, `viewer`, `banned` or none), pseudo and its key, unique per toile.
