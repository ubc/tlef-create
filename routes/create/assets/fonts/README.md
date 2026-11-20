# PDF export fonts

Unmodified DejaVu Sans 2.37 regular, bold and oblique fonts, distributed under
LICENSE-DejaVu.txt. Upstream: https://dejavu-fonts.github.io/

Bundled locally so server exports do not depend on an operating-system font
installation or network access. The PDF embeds only the used glyphs. Coverage
includes common Latin/Greek/Cyrillic text, mathematical signs, arrows and numeric
superscripts/subscripts. This font does not promise full CJK coverage.

## Chinese export fallback

Unmodified **Noto Sans SC Regular 2.004**, the upstream language-specific subset,
is bundled as `NotoSansSC-Regular.otf` (8,331,336 bytes, below the 15 MB limit).
Its SIL Open Font License 1.1 is retained in `LICENSE-NotoSansSC.txt`; copyright
and font metadata remain embedded in the original binary. No font modification
or private operating-system font is required.

- Pinned upstream release: [notofonts/noto-cjk, Sans2.004](https://github.com/notofonts/noto-cjk/tree/Sans2.004).
- Source: [Sans/SubsetOTF/SC/NotoSansSC-Regular.otf](https://github.com/notofonts/noto-cjk/blob/Sans2.004/Sans/SubsetOTF/SC/NotoSansSC-Regular.otf).
- License source: [the same release's LICENSE](https://github.com/notofonts/noto-cjk/blob/Sans2.004/LICENSE).
- SHA-256: `faa6c9df652116dde789d351359f3d7e5d2285a2b2a1f04a2d7244df706d5ea9`.

The renderer selects this font for CJK-containing text and uses the same choice
in layout measurement. Latin-only text retains the DejaVu regular/bold/oblique
fonts and never embeds Noto. PDFs embed only used glyphs. The language-specific
subset covers common Simplified/Traditional Chinese and kana; it does not imply
complete coverage of every language offered by browser speech recognition.
