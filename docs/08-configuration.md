# 8. Configuration

[Contents](README.md) · Previous: [7. Protections](07-protections.md) · Next: [9. Release and deploy](09-release-deploy.md)

## Environment variables

Also read from `server/.env` (ignored by Git; template: `server/.env.example`). Variables already set in the environment win.

| Variable | Default |
| --- | --- |
| `ADDR` | `:3007` |
| `REDIS_URL` | `redis://localhost:6379` |
| `PIXEL_BURST` | `10` (pixels in a row) |
| `PIXEL_REFILL_MS` | `1000` (time to regain one pixel; `0` = unlimited, handy in dev: `PIXEL_REFILL_MS=0 go run .`) |
| `GOOGLE_CLIENT_ID`, `DISCORD_CLIENT_ID`, `GITHUB_CLIENT_ID` | empty: that provider is off; none set: sign-in off, anyone paints |
| `GOOGLE_CLIENT_SECRET`, `DISCORD_CLIENT_SECRET`, `GITHUB_CLIENT_SECRET` | required with the matching client id |
| `PUBLIC_URL` | `http://localhost:5173` (the site's address; each provider calls back `{PUBLIC_URL}/api/auth/{provider}/callback`) |
| `JOURNAL_DIR` | `journal` (where the paint journal's finished days are archived, relative to the working directory; see [5.3](05-storage.md#53-paint-journal)) |
| `DB_PATH` | `pixelnul.db` (the SQLite file of espaces and toiles, relative to the working directory; WAL mode writes `-wal` and `-shm` files next to it, so its folder must be writable) |
| `ADMIN_IDS` | empty (user ids allowed to moderate, separated by commas; sign in, then read your `id` at `/api/me`) |

## Behind a reverse proxy

The proxy must run on the same machine (loopback) and append the client to `X-Forwarded-For`: only then is that header trusted. Otherwise every visitor counts as the proxy's IP, and the limits per IP (10 WebSockets, quota without sign-in) apply to the whole site at once. The production Caddy setup does this: see [9.2](09-release-deploy.md#92-one-time-vps-setup).
