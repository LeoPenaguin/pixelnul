# 11. Spaces and private toiles

[Contents](README.md) · Previous: [10. Brand](10-brand.md)

**Status: only the foundation is built (branch `feat/spaces`), not deployed.** The public toile now lives in this model: toile `main` of espace `pixelnul` in SQLite, its Redis keys under `b:{main}:`, every toile route under `/api/boards/{id}`, and every request checked by `space.Rights`. Its owners (`ADMIN_IDS`) give roles by pseudo (administrateur, joueur, spectateur) and choose who sees it and who places pixels, from the moderation dialog. Nothing creates another toile or espace yet, and nothing shows them: creation (`/tarifs`), espaces, invitations, per-toile pseudos, a toile's settings, the archive of ended toiles and the site console were built once, then kept aside for a later branch. The rest of this part is the plan they follow. Routes are in [6. API](06-api.md), storage in [5. Storage](05-storage.md), settings in [8. Configuration](08-configuration.md).

The public toile stays free and open: the showcase. Anyone may also open toiles of their own, for friends, colleagues or an event, and later pay for them. French words below are the ones the interface shows.

## 11.1 Model

```text
Espace « Soirée de Léa »          Espace « Boîte SA »
  propriétaires : Léa, Tom          propriétaires : Marie
  administrateurs : —               administrateurs : Paul, Sam
  └ toile « Anniv 30 ans »          ├ toile « Séminaire 2027 »
                                    └ toile « Fresque de Noël »
```

- An **espace** owns toiles (20 at most). It can be shared (several owners) and handed over (name a new owner, leave). Creating a first private toile creates the espace silently (« Espace de Léa »); the word only shows when managing it.
- An espace has at least one **propriétaire** (the last one cannot leave); **administrateurs** are optional.
- The public toile is toile `main` of espace `pixelnul`; its team is `ADMIN_IDS`.
- Players never see which espace a toile belongs to, nor that two toiles share one: the toile's JSON has no espace.

## 11.2 Toile settings

| Setting | Values |
| --- | --- |
| Titre, description | 60 and 280 characters at most, shown in the site panel (a logo later) |
| Taille | S 128 × 72, M 320 × 180, L 640 × 360 (16:9, L is the public toile's size), fixed at creation |
| Durée | 2 days, 7 days, 30 days, or unlimited, fixed at creation; once ended the toile is read-only, « terminée » |
| Qui voit | `everyone` (even signed out), `signedin`, `invited` |
| Qui pose | `signedin`, `invited`, `team` (only its team) |

Same palette on every toile. Pixel ceilings: the site's, counted across all toiles at once. The public toile's settings are fixed.

## 11.3 Roles

| Role | Where | Rights |
| --- | --- | --- |
| spectateur | toile | sees the toile, even when only the invited see it |
| joueur | toile | places pixels, even when only the invited place them |
| administrateur | espace, or a single toile | fills and erases zones, bans, invites, changes roles and settings |
| propriétaire | espace | all of the above, plus names the espace's administrators and owners, creates and deletes toiles, (later) pays |

- One function, `space.Rights(toile, who)`, gives what someone may do (see, place, admin, own); the server checks it on every request and on every pixel, the front only hides what is refused.
- The team (site admin, espace owner or administrator, toile administrator) may do everything on the toile.
- Banned on a toile: sees it only if everyone does, never places. The site ban takes every role away everywhere.
- Without sign-in (development), everyone counts as signed in.
- Invitations: one link per toile (makes joueur, or spectateur when only the team places) and one per espace (makes administrateur). « Nouveau lien » replaces it: the old one stops. Joining never lowers a role nor lifts a ban.

## 11.4 Accounts and pseudos

- An account is a sign-in identity, as before: a personal Discord and a work Google are two accounts. Accounts and sessions stay in Redis.
- The **pseudo belongs to the toile**: chosen on first entry, unique on that toile, changed at will. On the public toile it is the account's pseudo, with its rules (unique on the site, one change a week).
- Pixel info and reports of a toile only show that toile's pseudos. Deleting an account forgets its roles and pseudos everywhere.

## 11.5 Pages

| Route | Who | What |
| --- | --- | --- |
| `/` | everyone | the public toile; no link to the rest yet |
| `/toile/{id}` | per the toile's settings | the toile; « Toile privée » (sign in), « Accès refusé » or « Toile introuvable » otherwise, with the puzzled cat; its team gets « Réglages de la toile » (settings, people and their roles, invitation link, deletion for owners) |
| `/tarifs` | everyone | creating a toile (size, duration, title, who sees, who places, espace), free until payment is plugged in, and the user's espaces |
| `/espace/{id}` | its owners and administrators (404 for anyone else) | its toiles; for owners, its team, its invitation link and its name |
| `/admin` | `ADMIN_IDS` | the site console: every toile with its espace |
| `?invitation={token}` | signed in | on any page: joins, then opens the toile or the espace |

Toile and espace ids are 8 random characters (`k3x9m2pa`), not guessable. Every page but `/` is `noindex`; a toile's PNG and stats follow its read right, and only a toile everyone sees is cached publicly. Signing in from any page comes back to it. The pages other than the toiles load on demand.

## 11.6 Decisions taken while building

- **Toiles stay centred on 0, 0**, like the public one, instead of starting at 0, 0. Simpler (one geometry), at a cost: an S toile spans four chunks, about 4 MB in Redis instead of 0.5 MB when full. Switch to a top-left origin when memory matters (`ponytail:` in `board/pixel.go`).
- **Accounts, sessions, bans and reports stay in Redis**; only espaces, toiles, roles, per-toile pseudos and invitations are in SQLite. Moving accounts brings nothing yet and would need a data migration.
- **SQLite** through `modernc.org/sqlite` (pure Go, no cgo: the static build stays), WAL mode, one connection, migrations numbered by `PRAGMA user_version`. Queries written by hand.
- **Creation will be open by default** (`BOARD_CREATION=closed` to close it): free for every signed-in account while there is no payment. Not in this branch.

## 11.7 Archive and migration

- **Archive** (not in this branch; only the paint journal is archived, as before): every hour, a toile ended more than `ARCHIVE_AFTER_DAYS` ago (default 30) has its journal written to disk, its picture stored in SQLite, and its keys deleted from Redis. It is then served from that picture, read-only. Unlimited toiles are never archived.
- **Migration**, at every start (it finds nothing once done): the public toile's keys get their prefix (`chunk:0:0` becomes `b:{main}:chunk:0:0`), never overwriting one already there, and its journal files move to `{JOURNAL_DIR}/main/`. The SQLite schema creates espace `pixelnul` and toile `main`. Back up Redis before the first deploy.
- Backups: copy the SQLite file safely while live (`sqlite3 pixelnul.db "VACUUM INTO 'backup.db'"`), next to the Redis dump.

## 11.8 Later

- Payment (Stripe Checkout, one purchase per toile: size × duration), then invoices and legal terms.
- Business access: a login rule per espace (e-mail domain, invited addresses), invitations by e-mail (asks for the `email` scope only there, verified addresses only, stored as little as possible), Microsoft sign-in, then per-client SSO through an existing tool.
- A richer console (espaces, accounts, reports and bans across toiles); a link to the espaces from the toiles; an official template imposed on a toile's players; a logo.
