"""Build data/dict.js: the part of JMdict needed to look up words in this chapter.

The reader's click-a-word popup finds dictionary entries by matching the text
at the clicked position against every prefix (longest first). For each prefix
it also tries simple de-inflections that turn classical conjugated forms into
the dictionary form JMdict uses (思ひ → 思う, 過ぎ → 過ぎる, 見ゆる → 見える,
けはひ → けはい). Those rules live here and are exported into dict.js, so the
browser and this script use exactly the same ones.

This script keeps only the JMdict entries that some prefix in the chapter can
reach, which keeps the file small.

Usage:  python tools/build_dict.py path/to/JMdict_e.gz
JMdict: http://ftp.edrdg.org/pub/Nihongo/JMdict_e.gz (EDRDG, CC BY-SA 4.0)
"""
import gzip
import json
import re
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from check_text import ROOT, RUBY, load_rows  # noqa: E402

MAX_LEN = 12          # longest prefix tried, in characters
MAX_PER_FORM = 16     # entries kept per headword form

# (ending, replacement, verb_or_adjective_only)
RULES = []
def _rule(pairs, va=True):
    for a, b in pairs:
        RULES.append([a, b, va])

# historical spelling at the end of a word (けはひ → けはい, たまふ → たまう)
_rule([("ひ", "い"), ("ふ", "う"), ("へ", "え"), ("ほ", "お"), ("ゐ", "い"), ("ゑ", "え")], va=False)
# 連用形 (i-row) → 終止形 (u-row): 思ひ → 思う, 書き → 書く
_rule([("き", "く"), ("ぎ", "ぐ"), ("し", "す"), ("ち", "つ"), ("に", "ぬ"), ("ひ", "う"), ("ひ", "ふ"),
       ("び", "ぶ"), ("み", "む"), ("り", "る")])
# 未然形 (a-row): 思は(ず) → 思う
_rule([("か", "く"), ("が", "ぐ"), ("さ", "す"), ("た", "つ"), ("な", "ぬ"), ("は", "う"), ("は", "ふ"),
       ("ば", "ぶ"), ("ま", "む"), ("ら", "る"), ("わ", "う")])
# 已然形・命令形 (e-row): 思へ → 思う
_rule([("け", "く"), ("げ", "ぐ"), ("せ", "す"), ("て", "つ"), ("ね", "ぬ"), ("へ", "う"), ("へ", "ふ"),
       ("べ", "ぶ"), ("め", "む"), ("れ", "る")])
# 下二段 → modern 一段 (-eru): 求め → 求める, 見ゆ(る) → 見える, 絶え → 絶える
_rule([("え", "える"), ("け", "ける"), ("げ", "げる"), ("せ", "せる"), ("ぜ", "ぜる"), ("て", "てる"),
       ("で", "でる"), ("ね", "ねる"), ("へ", "える"), ("べ", "べる"), ("め", "める"), ("れ", "れる")])
_rule([("ゆ", "える"), ("く", "ける"), ("ぐ", "げる"), ("つ", "てる"), ("づ", "でる"), ("ぬ", "ねる"),
       ("ふ", "える"), ("ぶ", "べる"), ("む", "める"), ("る", "れる")])
_rule([("ゆる", "える"), ("くる", "ける"), ("ぐる", "げる"), ("つる", "てる"), ("ぬる", "ねる"),
       ("ふる", "える"), ("ぶる", "べる"), ("むる", "める"), ("るる", "れる"), ("ゆれ", "える"),
       ("くれ", "ける"), ("つれ", "てる"), ("ふれ", "える"), ("むれ", "める"), ("るれ", "れる")])
# 上一段・上二段 → modern 一段 (-iru): 過ぎ → 過ぎる, 落つ → 落ちる, 老ゆ → 老いる
_rule([("い", "いる"), ("き", "きる"), ("ぎ", "ぎる"), ("ち", "ちる"), ("ひ", "いる"), ("び", "びる"),
       ("み", "みる"), ("り", "りる")])
_rule([("ゆ", "いる"), ("ぐ", "ぎる"), ("つ", "ちる"), ("ぶ", "びる"),
       ("ゆる", "いる"), ("ぐる", "ぎる"), ("つる", "ちる"), ("ぶる", "びる")])
# サ変: し・せ・す → する (心地し → 心地する)
_rule([("し", "する"), ("せ", "する"), ("す", "する"), ("する", "する")])
# adjectives: 久しく / 久しき / 久し / 久しかり → 久しい; 心細げ / 心細さ → 心細い
_rule([("く", "い"), ("き", "い"), ("し", "い"), ("う", "い"), ("かり", "い"), ("かる", "い"),
       ("けれ", "い"), ("から", "い"), ("げ", "い"), ("さ", "い")])

# Historical kana spelling → modern (やうやう → ようよう, けふ → きょう), applied
# left to right, two-character pairs before single characters.
HIST = [(a, b) for a, b in [
    ("やう", "よう"), ("かう", "こう"), ("がう", "ごう"), ("さう", "そう"), ("ざう", "ぞう"), ("たう", "とう"),
    ("だう", "どう"), ("なう", "のう"), ("はう", "ほう"), ("ばう", "ぼう"), ("まう", "もう"), ("らう", "ろう"),
    ("あう", "おう"), ("わう", "おう"), ("いう", "ゆう"), ("きう", "きゅう"), ("しう", "しゅう"),
    ("ちう", "ちゅう"), ("にう", "にゅう"), ("りう", "りゅう"), ("えう", "よう"), ("けう", "きょう"),
    ("せう", "しょう"), ("てう", "ちょう"), ("ねう", "にょう"), ("めう", "みょう"), ("れう", "りょう"),
    ("けふ", "きょう"), ("てふ", "ちょう"), ("くわ", "か"), ("ぐわ", "が"),
    ("ゐ", "い"), ("ゑ", "え"), ("ぢ", "じ"), ("づ", "ず")]]


def modernize(s):
    out, i = [], 0
    while i < len(s):
        for a, b in HIST:
            if s.startswith(a, i):
                out.append(b)
                i += len(a)
                break
        else:
            out.append(s[i])
            i += 1
    return "".join(out)


WA = str.maketrans("はひふへほ", "わいうえお")


def variants(s):
    """s, its modern spelling, that with a medial はひふへほ read as わいうえお (あはれ → あわれ),
    and with む read as ん (やむごとなき → やんごとなき)."""
    m = modernize(s)
    w = m[:1] + m[1:].translate(WA)
    return list(dict.fromkeys([s, m, w, w[:1] + w[1:].replace("む", "ん")]))


def candidates(s):
    """Yield (form, verb_or_adjective_only) to look up for the text s."""
    for t in variants(s):
        yield t, False
        for a, b, va in RULES:
            if len(t) > len(a) and t.endswith(a):
                yield t[: -len(a)] + b, va


def is_inflecting(entry):
    return any(p.startswith(("v", "adj")) for sense in entry[3] for p in sense[0])


# ---------------------------------------------------------------- JMdict
GLOSS_PER_SENSE = 4
SENSES = 5


def read_jmdict(path):
    raw = gzip.open(path, "rb").read().decode("utf-8")
    # Make every entity expand to its own name, so <pos>&v5u;</pos> gives "v5u".
    raw = re.sub(r'<!ENTITY\s+(\S+)\s+"[^"]*">', r'<!ENTITY \1 "\1">', raw)
    entries = []
    for ent in ET.fromstring(raw).iter("entry"):
        kanji = [k.findtext("keb") for k in ent.findall("k_ele")
                 if not any(i.text in ("sK", "iK", "oK") for i in k.findall("ke_inf"))]
        kana = [r.findtext("reb") for r in ent.findall("r_ele")
                if not any(i.text in ("sk", "ik", "ok") for i in r.findall("re_inf"))]
        pri = [p.text for p in ent.iter("ke_pri")] + [p.text for p in ent.iter("re_pri")]
        common = int(any(p in ("news1", "ichi1", "spec1", "spec2", "gai1") for p in pri))
        senses, pos = [], []
        for s in ent.findall("sense"):
            pos = [p.text for p in s.findall("pos")] or pos
            misc = [m.text for m in s.findall("misc")]
            gl = [g.text for g in s.findall("gloss") if g.text][:GLOSS_PER_SENSE]
            if gl:
                senses.append([pos, misc, gl])
        if kana and senses:
            entries.append([kanji[:4], kana[:4], common, senses[:SENSES]])
    return entries


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    entries = read_jmdict(sys.argv[1])
    by_form = {}
    for i, e in enumerate(entries):
        for f in set(e[0] + e[1]):
            by_form.setdefault(f, []).append(i)

    surfaces = [RUBY.sub(r"\1", lines[0].lstrip("%")).replace(" / ", "") for _, lines in load_rows()]
    keep = {}  # form -> entry ids
    for text in surfaces:
        for i in range(len(text)):
            for n in range(1, min(MAX_LEN, len(text) - i) + 1):
                for form, va in candidates(text[i:i + n]):
                    for eid in by_form.get(form, ()):
                        e = entries[eid]
                        if va and not is_inflecting(e):
                            continue
                        # a lone kana only matches grammatical words (の, は, に ...)
                        if len(form) == 1 and not e[0] and not any(
                                p in ("prt", "aux", "aux-v", "aux-adj", "cop", "conj", "int", "pn")
                                for s in e[3] for p in s[0]):
                            continue
                        keep.setdefault(form, set()).add(eid)

    # archaic words first (this is a Heian text), then common ones, then JMdict order
    def rank(eid):
        e = entries[eid]
        return (-any("arch" in s[1] for s in e[3]), -e[2], eid)
    index = {form: sorted(s, key=rank)[:MAX_PER_FORM] for form, s in keep.items()}
    used = sorted({eid for v in index.values() for eid in v})
    remap = {eid: n for n, eid in enumerate(used)}
    data = {
        "rules": RULES,
        "hist": HIST,
        "maxLen": MAX_LEN,
        "e": [entries[eid] for eid in used],
        "i": {f: [remap[e] for e in v] for f, v in sorted(index.items())},
    }
    js = ("// Generated by tools/build_dict.py from JMdict (EDRDG, CC BY-SA 4.0,\n"
          "// https://www.edrdg.org/edrdg/licence.html). Do not edit by hand.\n"
          "window.GENJI_DICT = " + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n")
    dest = ROOT / "data" / "dict.js"
    dest.write_text(js, encoding="utf-8")
    print(f"{len(entries)} JMdict entries read; kept {len(used)} entries, {len(index)} forms; "
          f"{dest.stat().st_size // 1024} KB written to {dest.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
