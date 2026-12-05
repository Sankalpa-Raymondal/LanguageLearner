"""Build data/words.js: which stretch of Japanese text each romaji word spells.

The hand-written romaji (data/romaji-*.js) already splits each sentence into
words. This script lines those words up with the Japanese, so the reader can
look up whole words: clicking a romaji word, or any character of the Japanese,
looks up exactly that word.

How: each sentence's Japanese is cut into units (one kana, or one kanji group
with its furigana) and every unit is romanized. The romaji letters are then
aligned to the units' letters by edit distance, which absorbs the differences
between spelling and pronunciation (おほん → ōn, たまふ → tamau). A word covers
the units its letters were aligned to.

Output, per sentence row: a list of [start, end) character offsets into the
sentence's text (kanji and kana, no furigana), one per romaji word, in the
order the words appear. Words are the letter runs of the romaji line, split at
spaces and hyphens. The browser splits them the same way (WORD in js/dict.js).

Usage:  python tools/build_words.py   (rerun after editing the text or romaji)
"""
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from check_text import ROOT, RUBY, load_rows  # noqa: E402
from romaji import romanize  # noqa: E402

WORD = re.compile(r"[A-Za-zāīūēōĀĪŪĒŌ]+")
PUNCT = set("、。「」『』（）・ 　“”‘’")
FOLD = str.maketrans("āīūēō", "aiueo")


def letters(s):
    return re.sub(r"[^a-z]", "", s.lower().translate(FOLD))


def units(jp):
    """[(start, end, kana)] for one sentence; offsets are into the bare text."""
    out, pos, at = [], 0, 0
    jp = jp.lstrip("%").replace(" / ", "")
    for m in RUBY.finditer(jp):
        for c in jp[pos:m.start()]:
            out.append((at, at + 1, c))
            at += 1
        out.append((at, at + len(m.group(1)), m.group(2)))
        at += len(m.group(1))
        pos = m.end()
    for c in jp[pos:]:
        out.append((at, at + 1, c))
        at += 1
    return out


def romanize_unit(kana):
    # small kana belong to the unit before; give them their own vowel sound
    return letters(romanize(kana.replace("ゃ", "や").replace("ゅ", "ゆ").replace("ょ", "よ")))


def align(a, b):
    """Edit-distance alignment; returns, for each index of a, the aligned index of b (or None)."""
    n, m = len(a), len(b)
    INF = 10 ** 9
    # banded DP: the two letter strings stay roughly in step
    band = max(40, abs(n - m) + 40)
    cost = [[INF] * (m + 1) for _ in range(n + 1)]
    back = [[0] * (m + 1) for _ in range(n + 1)]
    cost[0][0] = 0
    for i in range(n + 1):
        lo, hi = max(0, i * m // max(n, 1) - band), min(m, i * m // max(n, 1) + band)
        row, prev = cost[i], cost[i - 1] if i else None
        for j in range(lo, hi + 1):
            if i == 0 and j == 0:
                continue
            best, how = INF, 0
            if i and j and prev[j - 1] < INF:
                c = prev[j - 1] + (0 if a[i - 1] == b[j - 1] else 1)
                if c < best:
                    best, how = c, 0
            if i and prev[j] < INF and prev[j] + 1 < best:
                best, how = prev[j] + 1, 1
            if j and row[j - 1] < INF and row[j - 1] + 1 < best:
                best, how = row[j - 1] + 1, 2
            row[j], back[i][j] = best, how
    out = [None] * n
    i, j = n, m
    while i or j:
        how = back[i][j]
        if i and j and how == 0:
            out[i - 1] = j - 1
            i, j = i - 1, j - 1
        elif i and (how == 1 or not j):
            i -= 1
        else:
            j -= 1
    return out


def spans_for(jp, romaji_line):
    us = units(jp)
    text = RUBY.sub(r"\1", jp.lstrip("%")).replace(" / ", "")
    ul = []  # letter -> unit index
    b = ""
    for k, (_, _, kana) in enumerate(us):
        r = "" if kana in PUNCT else romanize_unit(kana)
        b += r
        ul += [k] * len(r)
    words = WORD.findall(romaji_line)
    a, wl = "", []
    for w, word in enumerate(words):
        lw = letters(word)
        a += lw
        wl += [w] * len(lw)
    hit = align(a, b)
    # letters of each word that landed in each unit
    share = {}  # unit -> {word: letters}
    for i, j in enumerate(hit):
        if j is not None:
            d = share.setdefault(ul[j], {})
            d[wl[i]] = d.get(wl[i], 0) + 1
    parts = [[] for _ in words]  # word -> [(start, end)]
    for u, d in share.items():
        start, end, _ = us[u]
        # ignore a stray letter or two that strayed in from a neighbouring word
        ws = [w for w in sorted(d) if d[w] >= 2 or len(d) == 1 or d[w] == len(letters(words[w]))] or sorted(d)
        if len(ws) == 1 or end - start < len(ws):
            for w in ws:
                parts[w].append((start, end))
            continue
        # a kanji group read as several words (御胸 = ōn mune): share its characters out
        total, at, acc = sum(d[w] for w in ws), start, 0
        for k, w in enumerate(ws):
            acc += d[w]
            stop = end if k == len(ws) - 1 else max(at + 1, min(end - (len(ws) - k - 1), start + round((end - start) * acc / total)))
            parts[w].append((at, stop))
            at = stop
    spans = []
    for w in range(len(words)):
        if not parts[w]:
            spans.append([0, 0])
            continue
        s, e = min(p[0] for p in parts[w]), max(p[1] for p in parts[w])
        while s < e and text[s] in PUNCT:
            s += 1
        while e > s and text[e - 1] in PUNCT:
            e -= 1
        spans.append([s, e])
    return text, words, spans


def load_romaji():
    lines = []
    for part in sorted((ROOT / "data").glob("romaji-*.js")):
        body = part.read_text(encoding="utf-8").split("`")[1]
        lines += [l for l in body.strip().split("\n")]
    return lines


def main():
    rows = [lines[0] for _, lines in load_rows()]
    roma = load_romaji()
    assert len(rows) == len(roma), (len(rows), len(roma))
    out, empty = [], 0
    show = set(int(a) for a in sys.argv[1:])
    for n, (jp, ro) in enumerate(zip(rows, roma), 1):
        text, words, spans = spans_for(jp, ro)
        empty += sum(1 for s, e in spans if s == e)
        out.append(spans)
        if n in show:
            print(n, " ".join(f"{w}={text[s:e]}" for w, (s, e) in zip(words, spans)))
    js = ("// Generated by tools/build_words.py. Do not edit by hand.\n"
          "// Per sentence row: [start, end) of the Japanese each romaji word spells.\n"
          "window.GENJI_WORDS = " + json.dumps(out, separators=(",", ":")) + ";\n")
    (ROOT / "data" / "words.js").write_text(js, encoding="utf-8")
    print(f"{len(out)} rows, {sum(map(len, out))} words, {empty} without a match")


if __name__ == "__main__":
    main()
