# 5. Storage

[Contents](README.md) · Previous: [4. Features and controls](04-features.md) · Next: [6. API and protocol](06-api.md)

Everything lives in Redis.

## 5.1 World

The world is 1280 × 720 (16:9) and centred on 0, 0: x from -640 to 639, y from -360 to 359. It is stored in 256 × 256 chunks (6 × 4, the border ones partly outside).

The size is `WorldWidth` / `WorldHeight` in `server/internal/board/pixel.go`. Resizing needs no data migration: pixels outside a smaller world stay in Redis, hidden, and come back if it grows again.

## 5.2 Pixels and history

- `chunk:{cx}:{cy}`: string of 65,536 bytes, one byte per pixel = palette index (0 = white = never painted). The palette order is persisted this way: colours are only ever appended.
- History, one fixed-width record per pixel at its offset (big-endian, missing = zero):
  - `count:{cx}:{cy}`: paint count (4 bytes);
  - `time:{cx}:{cy}`: time of the last paint (Unix ms, 8 bytes);
  - `painter:{cx}:{cy}`: user id of the last painter (16 bytes, zero-padded, all zero when anonymous).

A full chunk takes under 2 MB, and the stats read the counts as one string per chunk.

Painting runs an atomic Lua script: it writes the byte (`SETRANGE`), bumps the counter, timestamps the paint and records the painter. There is no per-paint history. Repainting the same colour counts too: it costs a pixel and is broadcast like any other.

## 5.3 Statistics

- `top:{day}` (sorted set, UTC day = Unix ms / 86,400,000): each user's paints that day; expires after 2 days.
- `stats:hourly` (hash): paints per Unix hour (`{hour}` = count), from the moment it was introduced.
- `visitors:{day}` (HyperLogLog): estimated visitors of the UTC day, kept for every day.

## 5.4 Accounts and sessions

- `{provider}:{sub}` → user id (`google:{sub}`, `discord:{id}`; the same person through two providers is two accounts).
- `user:{id}` (hash): `google` or `discord` = that id, `pseudo`, `pkey`, `created`, `renamed` = time of the last pseudo change, `banned` = `1` when banned.
- `pseudo:{key}` → user id, where the key is the pseudo in lower case without accents nor `.`, `_`, `-` (Léo, LEO and l.e_o are one pseudo).
- `banned:{provider}:{sub}` → user id, so that an account deleted while banned comes back banned.
- `session:{sha256(token)}` → user id, 30 days. Only the hash is kept: a leaked Redis dump opens no session.

Only the account id is requested from the provider (Google: scope `openid`; Discord: scope `identify`, of which only `id` is kept): no name, no e-mail.

## 5.5 Reports

`reports` (hash): id → JSON, with the reporter's pseudo, or empty when signed out. No IP is kept.
