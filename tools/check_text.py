"""Validate the annotated chapter data.

1. Strips the {漢字|よみ} ruby markup and checks that the Japanese text is
   identical (ignoring whitespace) to the original Wikisource text.
2. Checks that every kanji sits inside a ruby annotation.
3. Checks that every row has both a Japanese and an English line.

Usage:  python tools/check_text.py
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RUBY = re.compile(r"\{([^|}]+)\|([^}]+)\}")
KANJI = re.compile(r"[㐀-鿿豈-﫿々〆]")


def load_rows():
    rows = []
    for part in sorted((ROOT / "data").glob("kiritsubo-*.js")):
        body = part.read_text(encoding="utf-8").split("`")[1]
        for para in re.split(r"\n---\n", body.strip()):
            for block in re.split(r"\n\s*\n", para.strip()):
                lines = [l for l in block.strip().split("\n") if l.strip()]
                rows.append((part.name, lines))
    return rows


def main():
    ok = True
    rows = load_rows()
    jp_all = []
    for name, lines in rows:
        if len(lines) != 2:
            ok = False
            print(f"[{name}] row does not have exactly 2 lines: {lines}")
            continue
        jp = lines[0].lstrip("%")
        bare = RUBY.sub("", jp)
        for ch in KANJI.findall(bare):
            ok = False
            print(f"[{name}] kanji without reading: {ch!r} in {jp[:40]}...")
        jp_all.append(RUBY.sub(r"\1", jp).replace(" / ", ""))

    src = (ROOT / "source" / "kiritsubo-wikisource.txt").read_text(encoding="utf-8")
    src = src.split("\n桐壺\n", 1)[1].split("[[カテゴリ")[0]
    norm = lambda s: re.sub(r"\s+", "", s)
    a, b = norm("".join(jp_all)), norm(src)
    if a != b:
        ok = False
        i = next((k for k in range(min(len(a), len(b))) if a[k] != b[k]), min(len(a), len(b)))
        print(f"Text mismatch at char {i}:\n  data:   ...{a[max(0,i-20):i+20]}\n  source: ...{b[max(0,i-20):i+20]}")
    print(f"{len(rows)} rows, {len(b)} source chars checked.")
    print("OK" if ok else "FAILED")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
