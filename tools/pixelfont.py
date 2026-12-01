"""The 3×5 pixel font of tools/pixeltext.py as a web font, for titles in the interface.

    python3 tools/pixelfont.py web/src/assets/pixelnul.woff2

Needs fontTools and brotli. One font unit per 100: a font pixel is font-size / 7, so a font-size that is a
multiple of 7 (14, 21, 28 px) keeps every pixel whole. Characters without a glyph fall back to the next font.
"""

import sys

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

from pixeltext import FONT

PX = 100  # font units per pixel
# Capitals with an accent: the accent on row -1, above the capital height. Rows top to bottom from row -1.
ACCENTED = {
    "À": "100 111 101 111 101 000", "É": "001 111 110 100 111 000", "È": "100 111 110 100 111 000",
    "Ê": "010 111 110 100 111 000", "Ç": "000 111 100 100 111 010",
}
EXTRA = {"’": FONT["'"], "_": "000 000 000 000 111", "/": "001 001 010 100 100", "(": "01 10 10 10 01",
         ")": "10 01 01 01 10"}


def glyph(rows: str, top: int):
    """Squares for the '1's; row `top` is the first row, row 3 sits on the baseline."""
    pen = TTGlyphPen(None)
    for r, row in enumerate(rows.split()):
        y = (3 - (top + r)) * PX
        for k, bit in enumerate(row):
            if bit == "1":
                x = k * PX
                pen.moveTo((x, y))
                pen.lineTo((x, y + PX))
                pen.lineTo((x + PX, y + PX))
                pen.lineTo((x + PX, y))
                pen.closePath()
    lsb = min((row.index("1") for row in rows.split() if "1" in row), default=0) * PX
    return pen.glyph(), (len(rows.split()[0]) + 1) * PX, lsb


def main(out: str) -> None:
    chars = {**{c: (r, 0) for c, r in {**FONT, **EXTRA}.items()}, **{c: (r, -1) for c, r in ACCENTED.items()}}
    names = {c: f"uni{ord(c):04X}" for c in chars}
    glyphs, metrics = {".notdef": TTGlyphPen(None).glyph()}, {".notdef": (300, 0)}
    for c, (rows, top) in chars.items():
        g, adv, lsb = glyph(rows, top)
        glyphs[names[c]], metrics[names[c]] = g, (adv, lsb)

    fb = FontBuilder(7 * PX, isTTF=True)
    fb.setupGlyphOrder(list(glyphs))
    fb.setupCharacterMap({ord(c): names[c] for c in chars})
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics(metrics)
    fb.setupHorizontalHeader(ascent=5 * PX, descent=-2 * PX)
    fb.setupNameTable({"familyName": "pixelnul", "styleName": "Regular"})
    fb.setupOS2(sTypoAscender=5 * PX, sTypoDescender=-2 * PX, usWinAscent=5 * PX, usWinDescent=2 * PX,
                sxHeight=3 * PX, sCapHeight=4 * PX)
    fb.setupPost()
    fb.font.flavor = "woff2"
    fb.save(out)
    print(f"{out}: {len(chars)} characters")


if __name__ == "__main__":
    main(sys.argv[1])
