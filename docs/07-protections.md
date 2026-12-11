# 7. Protections

[Contents](README.md) · Previous: [6. API and protocol](06-api.md) · Next: [8. Configuration](08-configuration.md)

- Strict validation: integers, within world bounds, colour in the palette.
- No visible quota, but two pixel ceilings no human reaches (token buckets): 30 pixels in a row then 8 per second, against scripts, and 3,000 in a row then 3,000 per hour, against slow bots painting all day. Counted per account (all its tabs, devices and toiles), or per IP without sign-in, and kept across disconnections. Past either one, the pixel is refused and the connection closed (code 1008).
- Batched broadcast every 100 ms: outgoing messages no longer scale with clicks.
- Anti-flood: 10 messages/s (burst 20) per connection, beyond that the connection is closed; messages are 256 bytes max.
- 10 WebSocket connections max per IP; cross-origin WebSockets are refused.
- A banned or deleted account can no longer paint, from its next pixel (checked on every paint, even on a connection opened before).
- Changes (`POST`, `DELETE`) need a JSON body (`Content-Type: application/json`, otherwise 415): another site's form cannot send one, on top of the `SameSite=Lax` cookie.
- Every 30 s the server pings each WebSocket; a write or ping not done within 10 s closes the connection (client gone or no longer reading) and frees its slot.
- Pixel history (`/api/boards/{id}/pixels`): 20 requests in a row per IP, then 10 per second; beyond that, 429.
- Reports: see [6.4](06-api.md#64-reports).

The per-IP limits rely on the reverse proxy being set up right: see [8. Configuration](08-configuration.md#behind-a-reverse-proxy).
