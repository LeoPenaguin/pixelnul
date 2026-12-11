# 9. Release and deploy

[Contents](README.md) · Previous: [8. Configuration](08-configuration.md) · Next: [10. Brand](10-brand.md)

## 9.1 Releasing

`main` is always releasable (protected: pull requests only, CI green). Versions are `vX.Y.Z` tags, numbered by [release-please](https://github.com/googleapis/release-please) from the Conventional Commits merged since the last one: `fix` → patch, `feat` → minor, `!` → major.

After every merge into `main`, [`.github/workflows/release-please.yml`](../.github/workflows/release-please.yml) opens or updates a « chore(main): release X.Y.Z » pull request (version in `version.txt`, notes in `CHANGELOG.md`). To ship, merge it: release-please tags `main` and creates the GitHub Release.

The tag starts [`.github/workflows/release.yml`](../.github/workflows/release.yml): CI again, then a build (static Linux amd64 binary `pixelnul` + front in `web/`) attached to the GitHub Release as `pixelnul-v1.2.0.tar.gz`, then the deploy. To roll back, run the workflow by hand (Actions → Release → Run workflow) with an older tag; tags are never moved or deleted.

## 9.2 One-time VPS setup

Production runs on an OVH VPS (Ubuntu 26.04, x86_64), reached by `ssh pixelnul-vps` (admin user `ubuntu`, key only). Base hardening: SSH keys only and no root login (`/etc/ssh/sshd_config.d/00-hardening.conf`, read before the cloud-init file that turns passwords on), `ufw` open on 22 (rate-limited: more than 6 connections in 30 s from one IP are refused), 80 and 443 (TCP + UDP), Ubuntu's automatic security updates.

`apt install redis-server caddy`. Redis listens on loopback only, with `appendonly yes` (at most one second of pixels lost on a crash).

One user per app, so other sites on the same VPS cannot touch it: `adduser --disabled-password pixelnul`, owner of `/opt/pixelnul` (mode 750). Caddy joins its group (`usermod -aG pixelnul caddy`) to read the front; `.env` stays 600. The paint journal archives go to `/opt/pixelnul/journal` (`install -d -o pixelnul -g pixelnul -m 750 /opt/pixelnul/journal`), the one folder the service may write with `data/` (same command), where the SQLite file lives.

```text
/opt/pixelnul/
  .env                 server configuration (see 8. Configuration), read from the working directory
  journal/             paint journal archives, one folder per toile, one file per UTC day (owned by pixelnul, writable)
  data/                pixelnul.db, the SQLite file of espaces and toiles (owned by pixelnul, writable)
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
Environment=DB_PATH=/opt/pixelnul/data/pixelnul.db
Restart=on-failure
NoNewPrivileges=yes
ProtectSystem=strict
ReadOnlyPaths=/opt/pixelnul
ReadWritePaths=/opt/pixelnul/journal /opt/pixelnul/data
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
    Content-Security-Policy "default-src 'self'; connect-src 'self'; img-src 'self' data: blob:; style-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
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

The front loads nothing from elsewhere, so the Content-Security-Policy allows nothing beyond `'self'`, plus `data:` and `blob:` images for the template and the download. Anything the front starts loading from another origin (a font, a script, an API) must be added to it first, or the browser blocks it. To try a change safely, send it as `Content-Security-Policy-Report-Only` next to the current one: the browser console lists what it would block, nothing is blocked.

## 9.3 GitHub side

Settings → Environments → `production` (optionally with yourself as required reviewer, to approve each deploy):

| Kind | Name | Value |
| --- | --- | --- |
| secret | `DEPLOY_SSH_KEY` | private key of a dedicated pair (`ssh-keygen -t ed25519 -f pixelnul-deploy`), public half in `~pixelnul/.ssh/authorized_keys` prefixed with `restrict` (no forwarding, no terminal) |
| variable | `DEPLOY_HOST` | `57.129.196.187` |
| variable | `DEPLOY_USER` | `pixelnul` |
| variable | `DEPLOY_KNOWN_HOSTS` | output of `ssh-keyscan -t ed25519 <host>`, checked against the server's fingerprint |
| variable | `DEPLOY_PATH` | optional, default `/opt/pixelnul` |

Settings → Secrets and variables → Actions → repository secret `RELEASE_PLEASE_TOKEN`: a fine-grained personal access token on this repository only, with Contents and Pull requests in read and write (Settings → Developer settings → Fine-grained tokens). It must not be the default `GITHUB_TOKEN`, whose tags and pull requests start no workflow.
