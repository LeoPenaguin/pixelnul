"""Turns the font of pixeltext.py into the web font of the interface's titles.

    python3 tools/pixelfont.py web/src/assets/pixelnul.woff2

Needs fontTools and brotli. A font pixel is font-size / 7: use 14, 21 or 28 px to keep pixels sharp.
"""

import sys

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

from pixeltext import FONT, glyph_width, inked_pixels

UNITS_PER_PIXEL = 100  # font units in one pixel
BASELINE_ROW = 3  # row 3 sits on the baseline, row 4 hangs below
# Accented capitals, for the titles only: they start on row -1, the accent above the capital.
ACCENTED = {
    "À": "100 111 101 111 101 000", "É": "001 111 110 100 111 000", "È": "100 111 110 100 111 000",
    "Ê": "010 111 110 100 111 000", "Ç": "000 111 100 100 111 010",
}
# Signs only the web font needs.
EXTRA = {"’": FONT["'"], "_": "000 000 000 000 111", "/": "001 001 010 100 100", "(": "01 10 10 10 01",
         ")": "10 01 01 01 10"}


def build_glyph(rows: str, first_row: int):
    """One square per inked pixel. Returns the outline, the advance width and the left side bearing."""
    pen = TTGlyphPen(None)
    for column, row in inked_pixels(rows):
        left = column * UNITS_PER_PIXEL
        bottom = (BASELINE_ROW - (first_row + row)) * UNITS_PER_PIXEL
        right, top = left + UNITS_PER_PIXEL, bottom + UNITS_PER_PIXEL
        pen.moveTo((left, bottom))
        pen.lineTo((left, top))
        pen.lineTo((right, top))
        pen.lineTo((right, bottom))
        pen.closePath()
    advance_width = (glyph_width(rows) + 1) * UNITS_PER_PIXEL
    left_bearing = min((column for column, _ in inked_pixels(rows)), default=0) * UNITS_PER_PIXEL
    return pen.glyph(), advance_width, left_bearing


def main(output_path: str) -> None:
    first_row_of = {char: 0 for char in {**FONT, **EXTRA}} | {char: -1 for char in ACCENTED}
    rows_of = FONT | EXTRA | ACCENTED
    glyph_name = {char: f"uni{ord(char):04X}" for char in rows_of}

    # .notdef: the empty glyph fonts must start with.
    outlines = {".notdef": TTGlyphPen(None).glyph()}
    metrics = {".notdef": (300, 0)}
    for char, rows in rows_of.items():
        outline, advance_width, left_bearing = build_glyph(rows, first_row_of[char])
        outlines[glyph_name[char]] = outline
        metrics[glyph_name[char]] = (advance_width, left_bearing)

    # Em of 7 pixels: 5 above the baseline (4 for capitals, 1 for accents), 2 below.
    unit = UNITS_PER_PIXEL
    builder = FontBuilder(7 * unit, isTTF=True)
    builder.setupGlyphOrder(list(outlines))
    builder.setupCharacterMap({ord(char): name for char, name in glyph_name.items()})
    builder.setupGlyf(outlines)
    builder.setupHorizontalMetrics(metrics)
    builder.setupHorizontalHeader(ascent=5 * unit, descent=-2 * unit)
    builder.setupNameTable({"familyName": "pixelnul", "styleName": "Regular"})
    builder.setupOS2(sTypoAscender=5 * unit, sTypoDescender=-2 * unit, usWinAscent=5 * unit,
                     usWinDescent=2 * unit, sxHeight=3 * unit, sCapHeight=4 * unit)
    builder.setupPost()
    builder.font.flavor = "woff2"
    builder.save(output_path)
    print(f"{output_path}: {len(rows_of)} characters")


if __name__ == "__main__":
    main(sys.argv[1])
