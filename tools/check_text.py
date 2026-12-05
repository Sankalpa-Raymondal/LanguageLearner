"""Validate the annotated chapter data.

For each available chapter (data/chapters.js):
1. Strips the {漢字|よみ} ruby markup and checks that the Japanese text is
   identical (ignoring whitespace) to the original Wikisource text in
   source/<slug>-wikisource.txt.
2. Checks that every kanji sits inside a ruby annotation.
3. Checks that every row has a Japanese, an English and a romaji line.

Usage:  python tools/check_text.py [slug ...]
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RUBY = re.compile(r"\{([^|}]+)\|([^}]+)\}")
KANJI = re.compile(r"[㐀-鿿豈-﫿々〆]")


def chapters(only=None):
    """Available chapters from data/chapters.js, optionally limited to some slugs."""
    text = (ROOT / "data" / "chapters.js").read_text(encoding="utf-8")
    chs = json.loads(text[text.index("["):text.rindex("]") + 1])
    return [c for c in chs if c.get("parts") and (not only or c["slug"] in only)]


def load_rows(slug=None):
    """[(file name, [japanese, english, romaji])] for one chapter, or for all of them."""
    if slug is None:
        return [r for c in chapters() for r in load_rows(c["slug"])]
    rows = []
    parts = sorted((ROOT / "data").glob(f"{slug}-*.js"), key=lambda p: int(p.stem.rsplit("-", 1)[1]))
    for part in parts:
        body = part.read_text(encoding="utf-8").replace("\r", "").split("`")[1]
        for para in re.split(r"\n---\n", body.strip()):
            for block in re.split(r"\n\s*\n", para.strip()):
                lines = [l for l in block.strip().split("\n") if l.strip()]
                rows.append((part.name, lines))
    return rows


def surface(jp):
    """The Japanese line as displayed, without furigana or poem markup."""
    return RUBY.sub(r"\1", jp.lstrip("%")).replace(" / ", "")


def check(ch):
    ok = True
    rows = load_rows(ch["slug"])
    jp_all = []
    for name, lines in rows:
        if len(lines) != 3:
            ok = False
            print(f"[{name}] row does not have exactly 3 lines: {lines}")
            continue
        jp = lines[0].lstrip("%")
        for ch_ in KANJI.findall(RUBY.sub("", jp)):
            ok = False
            print(f"[{name}] kanji without reading: {ch_!r} in {jp[:40]}...")
        bad = set(re.sub(r"[A-Za-zāīūēōĀĪŪĒŌ\s.,;:!?’‘“”'()\-/—…]", "", lines[2]))
        if bad:
            ok = False
            print(f"[{name}] unexpected characters {sorted(bad)} in romaji: {lines[2][:50]}...")
        jp_all.append(surface(jp))

    src = (ROOT / "source" / f"{ch['slug']}-wikisource.txt").read_text(encoding="utf-8")
    src = src.split(f"\n{ch['jp']}\n", 1)[1].split("[[カテゴリ")[0]
    norm = lambda s: re.sub(r"\s+", "", s)
    a, b = norm("".join(jp_all)), norm(src)
    if a != b:
        ok = False
        i = next((k for k in range(min(len(a), len(b))) if a[k] != b[k]), min(len(a), len(b)))
        print(f"Text mismatch at char {i} of {len(b)}:\n  data:   ...{a[max(0,i-20):i+20]}\n  source: ...{b[max(0,i-20):i+20]}")
    print(f"{ch['jp']} {ch['slug']}: {len(rows)} rows, {len(b)} source chars checked. {'OK' if ok else 'FAILED'}")
    return ok


def main():
    results = [check(c) for c in chapters(sys.argv[1:])]
    return 0 if all(results) else 1


if __name__ == "__main__":
    sys.exit(main())
