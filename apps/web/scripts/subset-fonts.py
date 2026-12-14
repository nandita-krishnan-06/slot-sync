"""Rebuild the display font used by the web app (Task 034a, plan D2).

The source files are the OFL-licensed fonts approved in the Common Ground
experiments (branch experiment/magnetic-field,
experiments/magnetic-field/public/fonts). Manrope is copied unchanged.
Fraunces is only used for the wordmark, page titles and large numerals, so
its variable axes are narrowed and its glyphs limited to Latin-1 plus
common typographic punctuation, which cuts it from about 121 KB to about
56 KB. Anything outside the subset falls back to the next font in the stack.

    git show origin/experiment/magnetic-field:experiments/magnetic-field/public/fonts/fraunces.woff2 > /tmp/fraunces.woff2
    python -m venv /tmp/fv && /tmp/fv/bin/pip install fonttools brotli
    /tmp/fv/bin/python scripts/subset-fonts.py /tmp/fraunces.woff2 app/fonts/fraunces-display.woff2
"""

import sys

from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

# Optical size from 36 (small titles) to 144 (hero numerals), the soft and
# "wonky" Common Ground cut fixed, weight 400 to 800.
AXES = {"opsz": (36, 144), "SOFT": 50, "WONK": 1, "wght": (400, 800)}

UNICODES = (
    list(range(0x20, 0x7F))
    + list(range(0xA0, 0x100))
    + [0x2013, 0x2014, 0x2018, 0x2019, 0x201C, 0x201D, 0x2022, 0x2026, 0x20B9, 0x2192]
)


def main(source: str, target: str) -> None:
    font = instantiateVariableFont(TTFont(source), AXES)
    options = subset.Options()
    options.layout_features = ["*"]
    subsetter = subset.Subsetter(options)
    subsetter.populate(unicodes=UNICODES)
    subsetter.subset(font)
    font.flavor = "woff2"
    font.save(target)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
