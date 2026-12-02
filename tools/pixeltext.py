"""Draws the cat with lines of pixel text under it, as a PNG to lay on the board.

    python3 tools/pixeltext.py out.png "Salut !" "Pose un *pixel*"

*word*: one rainbow colour per letter. Needs Pillow.
"""

import re
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
CAT_SIZE = 10  # favicon.svg is 10 × 10 px
GAP = 3  # px between the cat and the text
LINE_HEIGHT = 6  # 5 rows of glyph + 1 empty row
INK = (0x37, 0x37, 0x37)  # palette "Gris foncé": colours outside the palette would shift when laid
OPAQUE = 255
# The palette's vivid row, red to purple.
RAINBOW = [(0xE5, 0x25, 0x21), (0xFF, 0x8A, 0x1F), (0xFF, 0xE1, 0x35), (0x2E, 0xCC, 0x40),
           (0x00, 0xB8, 0xB8), (0x1F, 0x5B, 0xFF), (0x8A, 0x2B, 0xE2)]


def glyph_width(rows: str) -> int:
    """Width of a glyph, in pixels."""
    return len(rows.split()[0])


def inked_pixels(rows: str):
    """(column, row) of each '1' in a glyph, from the top left."""
    for row_index, row in enumerate(rows.split()):
        for column_index, bit in enumerate(row):
            if bit == "1":
                yield column_index, row_index


# The font: each glyph is its rows, top to bottom, '1' = ink (after /u/Udzu's "3x5 minifont").
# Capitals and digits: 4 rows.
CAPS = {
    "A": "111 101 111 101", "B": "110 111 101 111", "C": "111 100 100 111", "D": "110 101 101 110",
    "E": "111 110 100 111", "F": "111 100 110 100", "G": "111 100 101 111", "H": "101 111 101 101",
    "I": "111 010 010 111", "J": "001 001 101 111", "K": "101 110 101 101", "L": "100 100 100 111",
    "M": "111 111 101 101", "N": "111 101 101 101", "O": "111 101 101 111", "P": "111 101 111 100",
    "Q": "111 101 111 011", "R": "111 101 110 101", "S": "111 110 011 111", "T": "111 010 010 010",
    "U": "101 101 101 111", "V": "101 101 101 010", "W": "101 101 111 111", "X": "101 010 101 101",
    "Y": "101 111 010 010", "Z": "111 011 110 111",
    "0": "111 101 101 111", "1": "110 010 010 111", "2": "111 011 100 111", "3": "111 011 001 111",
    "4": "101 101 111 001", "5": "111 110 001 110", "6": "100 111 101 111", "7": "111 001 010 010",
    "8": "011 111 101 110", "9": "111 101 111 001",
}
# Lower case and signs: 5 rows (row 0 for ascenders and accents, row 4 for descenders).
SMALL = {
    "a": "000 011 101 111 000", "b": "100 111 101 111 000", "c": "000 111 100 111 000",
    "d": "001 111 101 111 000", "e": "000 111 110 111 000", "f": "011 111 010 010 000",
    "g": "000 111 101 111 011", "h": "100 111 101 101 000", "i": "1 0 1 1 0", "j": "01 00 01 01 11",
    "k": "100 101 110 101 000", "l": "1 1 1 1 0", "m": "000 111 111 101 000", "n": "000 110 101 101 000",
    "o": "000 111 101 111 000", "p": "000 111 101 111 100", "q": "000 111 101 111 001",
    "r": "000 111 100 100 000", "s": "000 011 010 110 000", "t": "010 111 010 011 000",
    "u": "000 101 101 111 000", "v": "000 101 101 010 000", "w": "000 101 111 111 000",
    "x": "000 101 010 101 000", "y": "000 101 101 111 011", "z": "000 110 010 011 000",
    "é": "001 111 110 111 000", "è": "100 111 110 111 000", "ê": "010 111 110 111 000",
    "ë": "101 111 110 111 000", "à": "100 011 101 111 000", "â": "010 011 101 111 000",
    "ç": "000 111 100 111 010", "ù": "100 101 101 111 000", "û": "010 101 101 111 000",
    "ô": "010 111 101 111 000", "î": "010 000 010 010 000", "ï": "101 000 010 010 000",
    ".": "0 0 0 1 0", ",": "0 0 0 1 1", ":": "0 1 0 1 0", "!": "1 1 0 1 0", "'": "1 1 0 0 0",
    "-": "000 000 111 000 000", "?": "111 011 000 010 000", " ": "00 00 00 00 00",
}
# Every glyph on 5 rows: capitals get an empty last row.
FONT = {
    **{char: rows + " " + "0" * glyph_width(rows) for char, rows in CAPS.items()},
    **SMALL,
}


def text_width(line: str) -> int:
    """Width of a line, in pixels: one empty column between letters."""
    return sum(glyph_width(FONT[char]) + 1 for char in line) - 1


def hex_to_rgb(hex_colour: str) -> tuple[int, int, int]:
    """'#e52521' -> (229, 37, 33)."""
    return int(hex_colour[1:3], 16), int(hex_colour[3:5], 16), int(hex_colour[5:7], 16)


def read_cat() -> dict[tuple[int, int], str]:
    """The favicon cat: {(left, top): '#rrggbb'}. Each `M x y` in its SVG paths starts one pixel."""
    svg = (ROOT / "web/public/favicon.svg").read_text()
    cat = {}
    for fill, path in re.findall(r'fill="(#\w+)" d="([^"]+)"', svg):
        for left, top in re.findall(r"M(\d+) (\d+)", path):
            cat[int(left), int(top)] = fill
    return cat


def draw_line(image: Image.Image, line: str, left: int, top: int) -> None:
    """Draws `line` from (left, top); `*` toggles the rainbow."""
    in_rainbow = False
    rainbow_index = 0
    for char in line:
        if char == "*":
            in_rainbow = not in_rainbow
            rainbow_index = 0
            continue
        colour = RAINBOW[rainbow_index % len(RAINBOW)] if in_rainbow else INK
        if in_rainbow and char != " ":
            rainbow_index += 1
        for column, row in inked_pixels(FONT[char]):
            image.putpixel((left + column, top + row), colour + (OPAQUE,))
        left += glyph_width(FONT[char]) + 1


def main(output_path: str, lines: list[str]) -> None:
    # The cat centred on top, the lines centred under it.
    widest_line = max(text_width(line.replace("*", "")) for line in lines)
    image_width = max(widest_line, CAT_SIZE)
    image_height = CAT_SIZE + GAP + LINE_HEIGHT * len(lines) - 1
    image = Image.new("RGBA", (image_width, image_height), (0, 0, 0, 0))

    cat_left = (image_width - CAT_SIZE) // 2
    for (left, top), fill in read_cat().items():
        image.putpixel((cat_left + left, top), hex_to_rgb(fill) + (OPAQUE,))

    text_left = (image_width - widest_line) // 2
    for line_number, line in enumerate(lines):
        draw_line(image, line, text_left, CAT_SIZE + GAP + LINE_HEIGHT * line_number)

    image.save(output_path)
    print(f"{output_path}: {image_width} × {image_height}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:])
