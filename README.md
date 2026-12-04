# LanguageLearner — 源氏物語 (The Tale of Genji), Chapter 1

A parallel reader for learning classical Japanese: the original text of **Kiritsubo (桐壺)**, the first chapter of *The Tale of Genji*, on the left, with an English translation on the right, aligned sentence by sentence.

## Features

- **Furigana on every kanji.** Readings are in modern pronunciation (e.g. 主上 → うえ, 内裏 → うち, 御 → おおん). They were added by hand because automatic tools misread classical Japanese.
- **Romaji on hover.** Hover over a Japanese sentence (or tap it on a phone) to see it romanized, using classical recitation rules: たまふ → *tamau*, いみじう → *imijū*, なむ → *nan*. You can also set romaji to *Always* or *Off*.
- **Sentence-aligned English.** Each Japanese sentence has its own row with its translation beside it. Hover over or tap a row to highlight it. Click a row number to get a link to that sentence.
- **Study modes:**
  - Furigana: *Always*, *On hover*, or *Off*.
  - English: *Show*, *Quiz* (blurred until tapped), or *Hide*.
  - Your settings are remembered between visits.
- **Poems (waka) set apart.** Each poem has a five-line English rendering.
- **Pronunciation guide** for reading historical kana spelling (はひふへほ → わいうえお, etc.).
- **Mobile layout.** On narrow screens the English stacks under the Japanese.
- **Dark mode.** The page follows your system setting.

## Running it

It's a static site with no build step. Open `index.html` in a browser, or serve the folder:

```
python -m http.server
```

## Project layout

| Path | What it is |
|---|---|
| `index.html`, `css/`, `js/` | The reader |
| `data/kiritsubo-*.js` | The chapter text: Japanese with `{漢字\|よみ}` ruby markup, then English, one row per sentence |
| `data/romaji-*.js` | Hand-written romaji, one line per sentence row |
| `source/kiritsubo-wikisource.txt` | The original text as downloaded from Wikisource |
| `tools/check_text.py` | Checks that the annotated text exactly matches the source and that every kanji has a reading |

To check the data after editing, run `python tools/check_text.py`. To compare the hand-written romaji with a rule-based draft, run `python tools/romaji.py --compare`. Some differences are expected, because the draft can't always tell where one word ends and the next begins.

## Sources and licensing

- **Japanese text:** 源氏物語「桐壺」, edited by 渋谷栄一 (Shibuya Eiichi), from [Japanese Wikisource](https://ja.wikisource.org/wiki/源氏物語/桐壺). The original work is in the public domain.
- **Furigana and English translation:** made for this project. The translation is deliberately close to the original so that each sentence can be matched with its Japanese.
- **For comparison, published translations:** Arthur Waley (1925), Edward Seidensticker (1976), Royall Tyler (2001) and Dennis Washburn (2015). Suematsu Kenchō's 1882 partial translation is free on Project Gutenberg.
