"""Rule-based romanization of the annotated text (classical recitation style).

Used as a cross-check for the hand-written romaji in data/romaji-*.js:
    python tools/romaji.py            # print the rule-based draft, one row per line
    python tools/romaji.py --compare  # list rows where the hand-written romaji
                                      # differs from the draft (spaces/punctuation ignored)

Rules: furigana readings are used as-is (already modern); in the kana text,
は行 inside a word → わ行, ゐゑを → いえお, ぢづ → じず, auxiliary む → ん,
then au → ō, iu → yū, eu → yō, and Hepburn romanization.
"""
import re
import sys
import unicodedata
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from check_text import load_rows, RUBY  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent

# kana words that start with は行 but appear inside a kana run
H_WORDS = ["はべ", "ほど", "はかな", "はかば", "はしたな", "はなや", "ほの", "ひま", "ひたぶ",
           "ひちて", "ふたが", "ふしぶし", "はるく", "ひとつ", "ふる涙", "ふれ"]
PUNCT = "、。「」『』 /"
A_ROW, I_ROW, E_ROW = "あかさたなはまやらわがざだばぱ", "いきしちにひみりぎじぢびぴ", "えけせてねへめれげぜでべぺ"
TO_O = dict(zip("あかさたなはまやらわがざだばぱ", "おこそとのほもよろおごぞどぼぽ"))
I_TO_YU = {"い": "ゆ", "き": "きゅ", "し": "しゅ", "ち": "ちゅ", "に": "にゅ", "ひ": "ひゅ", "み": "みゅ",
           "り": "りゅ", "ぎ": "ぎゅ", "じ": "じゅ", "び": "びゅ"}
E_TO_YO = {"え": "よ", "け": "きょ", "せ": "しょ", "て": "ちょ", "ね": "にょ", "へ": "ひょ", "め": "みょ",
           "れ": "りょ", "げ": "ぎょ", "ぜ": "じょ", "で": "じょ", "べ": "びょ"}
U = "う"  # only a plain う lengthens a vowel; ゥ (from a verb-ending ふ) stays "u"


def kana_pron(jp):
    """Return modern-pronunciation hiragana for one annotated line."""
    out = []
    pos = 0
    pieces = []
    for m in RUBY.finditer(jp):
        if m.start() > pos:
            pieces.append(("k", jp[pos:m.start()]))
        pieces.append(("r", "‖" + m.group(2) + "‖"))
        pos = m.end()
    if pos < len(jp):
        pieces.append(("k", jp[pos:]))

    prev = ""  # previous output char
    for kind, text in pieces:
        if kind == "r":
            out.append(text)
            prev = text[-2]
            continue
        i = 0
        while i < len(text):
            c = text[i]
            word_start = prev == "" or prev in PUNCT
            if c in "はひふへほ" and not word_start and not any(text.startswith(w, i) for w in H_WORDS):
                c = "ゥ" if c == "ふ" else "わいうえお"["はひふへほ".index(c)]
            elif c in "ゐゑを":
                c = "いえお"["ゐゑを".index(c)]
            elif c == "ぢ":
                c = "じ"
            elif c == "づ":
                c = "ず"
            elif c == "む" and prev and (prev in A_ROW + E_ROW + "わ") and not text.startswith("むせ", i):
                c = "ん"
            out.append(c)
            prev = c
            i += 1
    s = "".join(out)
    # au → ō, iu → yū, eu → yō
    s = re.sub("([%s])[%s]" % (A_ROW, U), lambda m: TO_O[m.group(1)] + "う", s)
    s = re.sub("([%s])[%s]" % ("".join(I_TO_YU), U), lambda m: I_TO_YU[m.group(1)] + "う", s)
    s = re.sub("([%s])[%s]" % ("".join(E_TO_YO), U), lambda m: E_TO_YO[m.group(1)] + "う", s)
    return s.replace("‖", "")


BASE = dict(zip(
    "あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん"
    "がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽゥ",
    "a i u e o ka ki ku ke ko sa shi su se so ta chi tsu te to na ni nu ne no ha hi fu he ho "
    "ma mi mu me mo ya yu yo ra ri ru re ro wa o n ga gi gu ge go za ji zu ze zo da ji zu de do "
    "ba bi bu be bo pa pi pu pe po u".split()))
SMALL = {"ゃ": "a", "ゅ": "u", "ょ": "o"}


def romanize(kana):
    res = []
    i = 0
    while i < len(kana):
        c = kana[i]
        nxt = kana[i + 1] if i + 1 < len(kana) else ""
        if c == "っ":
            following = romanize(kana[i + 1:i + 3])[:1]
            res.append("t" if following == "c" else following)
        elif nxt in SMALL and c in BASE:
            r = BASE[c][:-1]
            r = r if r.endswith(("sh", "ch", "j")) else r + "y"
            res.append(r + SMALL[nxt])
            i += 1
        elif c in BASE:
            res.append(BASE[c])
        else:
            res.append(c)
        i += 1
    s = "".join(res)
    s = s.replace("ou", "ō").replace("oo", "ō").replace("uu", "ū")
    return s


def normalize(s):
    s = unicodedata.normalize("NFC", s.lower())
    s = s.replace("ゥ", "u")
    s = s.replace("ō", "o").replace("ū", "u")
    s = re.sub(r"[^a-z]", "", s)
    return re.sub(r"o[ou]+|uu+", lambda m: m.group(0)[0], s)


def draft_rows():
    rows = load_rows()
    out = []
    for _, lines in rows:
        jp = lines[0].lstrip("%")
        out.append(romanize(kana_pron(jp)))
    return out


def main():
    drafts = draft_rows()
    if "--compare" not in sys.argv:
        for i, d in enumerate(drafts, 1):
            print(i, d)
        return 0
    hand = []
    for f in sorted((ROOT / "data").glob("romaji-*.js")):
        text = f.read_text(encoding="utf-8").split("`")[1]
        hand += text.replace("\r", "").strip().split("\n")
    if len(hand) != len(drafts):
        print(f"Row count differs: romaji {len(hand)} vs text {len(drafts)}")
    bad = 0
    for i, (d, h) in enumerate(zip(drafts, hand), 1):
        if normalize(d) != normalize(h):
            bad += 1
            print(f"{i}\n  draft: {d}\n  hand:  {h}")
    print(f"{bad} rows differ")
    return 0


if __name__ == "__main__":
    sys.exit(main())
