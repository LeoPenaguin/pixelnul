# TODO

What the 2026-11-24 audit could not fix in the code, and what to keep an eye on. Delete an item once done.

## To fix later

- [ ] **Remove the `pnpm` overrides** (`web/pnpm-workspace.yaml`: `minimatch`, `katex`) once `typescript-eslint` and
  `markdownlint-cli2` ship the patched versions themselves (`pnpm why minimatch katex`).
- [ ] **Espaces, next steps**: creation, espaces, invitations, per-toile pseudos and settings, archive, console
  (built once, kept aside in the stash « feat/spaces: full steps 1-6 »), then payment, business access, see
  `docs/11-spaces.md`.

## Watch points (known ceilings)

The code marks its deliberate shortcuts with `ponytail:` comments (`grep -rn "ponytail:" server web/src`).
The ones that matter first:

- **Paint throughput**: one global lock and one Redis round trip per paint, ~1/RTT pixels/s
  (1k/s with a remote Redis at 1 ms). Lock per chunk beyond that.
- **Single process**: the broadcast hub and the quotas live in memory. Several instances need Redis Pub/Sub
  and quotas in Redis.
- **No Redis Cluster**: the Lua scripts touch keys they compute themselves.
- **No sign-in configured = quota per IP**: an IPv6 user can rotate addresses inside their /64. Keep a provider on in production.
- **Painter ids**: a paint records at most 16 bytes of user id (`board.PainterLen`), the length of account ids
  (8 random bytes in hex). Longer ids are refused: change both together.
- **Private toiles are centred like the public one**: a small toile costs ~4 MB of Redis instead of ~0.5
  (`ponytail:` in `board/pixel.go`). Store them from 0, 0 if memory becomes a concern.
- **Admin fill**: capped at 65,536 pixels, sent as one batch to every client.
- **`stats:hourly`** keeps one field per hour forever (a few hundred KB a year).
- **Palette**: append only, never reorder (`PaletteRows`).
- **E2E logs**: a Vite `ws proxy socket error: ECONNRESET` showed up once in nine runs, at teardown; tests still
  passed. Look closer if it becomes frequent.
