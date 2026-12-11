# 10. Brand

[Contents](README.md) · Previous: [9. Release and deploy](09-release-deploy.md) · Next: [11. Spaces and private toiles](11-spaces.md)

## 10.1 Tone

The interface speaks French; three registers, picked by who is reading and why:

| Where | Register | Example |
| --- | --- | --- |
| The interface speaking to the player: welcome, account, announcements, errors | `tu` | « Choisis ton pseudo », « Impossible pour le moment, réessaie » |
| Short instructions in a board tool bar (`TopBar`) and their announcement | infinitive | « Glisser pour déplacer, tirer un coin pour redimensionner. » |
| Describing pixelnul: page title, meta and Open Graph tags, About, README, social posts | neither `tu` nor `vous` | « Une toile de pixels, en direct. » |

Never `vous`.

- Short, factual sentences. Describe what exists; no promises, no superlatives.
- Do not give the canvas size or the number of colours: both can change.
- Tagline: « Une toile de pixels, en direct. » (English: « A pixel canvas, painted live. »).

## 10.2 Look

A single light theme, « neo-brutal pop »: white panels, thick ink borders, hard offset shadows, flat accents taken from the board's vivid palette row. Only the panels are themed; the board keeps neutral colours so painted pixels stay faithful. The tokens live in [`web/src/app.css`](../web/src/app.css), which is the source of truth:

| Token | Value | Use |
| --- | --- | --- |
| `--ink` | `#111` | text, borders, shadows |
| `--paper` | `#fff` | panels |
| `--highlight` | `#ffe135` (palette yellow) | hover, fields, keys; background of the home screen icon |
| `--active` | `#1f5bff` (palette blue) | active controls, available pixels, links; white text on it |
| `--focus` | `#e52521` (palette red) | keyboard focus, refilling pixel, destructive actions |
| `--stroke` | `3px` | border width |
| `--shadow` | `4px 4px 0` ink, no blur | hard shadow |
| `--radius` | `6px` | corners |

- Type: [Space Grotesk](https://fonts.google.com/specimen/Space+Grotesk) (variable, bundled by `@fontsource-variable/space-grotesk`), scale in `app.css`.
- Text drawn on the board or in images: the 3×5 mixed-case pixel font of [`tools/pixeltext.py`](../tools/pixeltext.py), palette colours only.
- Mascot: Pixel the cat ([`web/public/favicon.svg`](../web/public/favicon.svg), [`brand/`](../brand/)): favicon, home screen icon, link previews, welcome image.

How components use all this (button variants, closing cross, tool bars) is in the [UI conventions of CLAUDE.md](../CLAUDE.md#ui-conventions).
