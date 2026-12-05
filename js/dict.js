// Click-a-word dictionary: click any word in the Japanese column to look it up
// in JMdict (data/dict.js, loaded on first use; built by tools/build_dict.py).
(function () {
  const POS = {
    n: 'noun', pn: 'pronoun', adv: 'adverb', 'adv-to': 'adverb', prt: 'particle', conj: 'conjunction',
    int: 'interjection', exp: 'expression', pref: 'prefix', suf: 'suffix', ctr: 'counter', num: 'number',
    cop: 'copula', 'adj-na': 'na-adjective', 'adj-no': 'no-adjective', 'adj-pn': 'pre-noun adjectival',
    'adj-t': 'taru-adjective', 'adj-f': 'pre-noun', 'adj-nari': 'nari-adjective', 'adj-ku': 'ku-adjective',
    'adj-shiku': 'shiku-adjective', 'n-suf': 'noun suffix', 'n-pref': 'noun prefix', 'n-adv': 'adverbial noun',
    'n-t': 'temporal noun', 'vs': 'noun (+ suru)', 'v1': 'verb', 'vt': 'transitive verb', 'vi': 'intransitive verb'
  };
  const SHOW = 6;          // entries shown
  const SENSES = 3;        // senses shown per entry
  const PUNCT = /[\s、。，．・「」『』（）()！？!?〈〉《》…―ー〜:;,.]/;

  let D = null, loading = null;
  let pop = null, openRow = null;

  function load() {
    D = D || window.GENJI_DICT || null;
    if (D) return Promise.resolve(D);
    if (!loading) {
      loading = new Promise(function (resolve, reject) {
        const s = document.createElement('script');
        s.src = 'data/dict.js';
        s.onload = function () { D = window.GENJI_DICT; resolve(D); };
        s.onerror = reject;
        document.head.append(s);
      });
    }
    return loading;
  }

  // ---- text model of one Japanese sentence: surface characters plus ruby readings
  function model(jp) {
    const nodes = [];   // {node, start}
    const segs = [];    // {start, end, reading|null}
    let text = '';
    function addText(node) {
      nodes.push({ node: node, start: text.length });
      text += node.data;
    }
    jp.childNodes.forEach(function (c) {
      if (c.nodeType === 3) {
        segs.push({ start: text.length, end: text.length + c.data.length, reading: null });
        addText(c);
      } else if (c.nodeName === 'RUBY') {
        const start = text.length;
        let reading = '';
        c.childNodes.forEach(function (k) {
          if (k.nodeType === 3) addText(k);
          else if (k.nodeName === 'RT') reading += k.textContent;
        });
        segs.push({ start: start, end: text.length, reading: reading });
      }
    });
    return { text: text, nodes: nodes, segs: segs };
  }

  // Kana reading of text[i, j), or null if the span cuts through a ruby group.
  function readingOf(m, i, j) {
    let out = '';
    for (const s of m.segs) {
      if (s.end <= i || s.start >= j) continue;
      if (s.reading === null) out += m.text.slice(Math.max(i, s.start), Math.min(j, s.end));
      else if (s.start >= i && s.end <= j) out += s.reading;
      else return null;
    }
    return out;
  }

  function domPoint(m, k) {
    for (let n = m.nodes.length - 1; n >= 0; n--) {
      const t = m.nodes[n];
      if (k >= t.start) return { node: t.node, offset: Math.min(k - t.start, t.node.data.length) };
    }
    return null;
  }

  function spanRange(m, i, j) {
    const a = domPoint(m, i), b = domPoint(m, j);
    // A span ending exactly at a node boundary belongs to the earlier node.
    for (const t of m.nodes) if (t.start + t.node.data.length === j) { b.node = t.node; b.offset = t.node.data.length; }
    const r = document.createRange();
    r.setStart(a.node, a.offset);
    r.setEnd(b.node, b.offset);
    return r;
  }

  // ---- lookup, mirroring candidates() in tools/build_dict.py
  function modernize(s) {
    let out = '', i = 0;
    outer: while (i < s.length) {
      for (const [a, b] of D.hist) {
        if (s.startsWith(a, i)) { out += b; i += a.length; continue outer; }
      }
      out += s[i++];
    }
    return out;
  }

  const WA = { 'は': 'わ', 'ひ': 'い', 'ふ': 'う', 'へ': 'え', 'ほ': 'お' };

  // s, its modern spelling, that with a medial はひふへほ read as わいうえお (あはれ → あわれ),
  // and with む read as ん (やむごとなき → やんごとなき); see variants() in tools/build_dict.py
  function variants(s) {
    const m = modernize(s);
    const w = m.slice(0, 1) + m.slice(1).replace(/[はひふへほ]/g, function (c) { return WA[c]; });
    return new Set([s, m, w, w.slice(0, 1) + w.slice(1).replace(/む/g, 'ん')]);
  }

  function candidates(s) {
    const out = [];
    variants(s).forEach(function (t) {
      out.push({ form: t, va: false });
      for (const [a, b, va] of D.rules) {
        if (t.length > a.length && t.endsWith(a)) out.push({ form: t.slice(0, -a.length) + b, va: va });
      }
    });
    return out;
  }

  const inflects = function (e) { return e[3].some(function (s) { return s[0].some(function (p) { return /^(v|adj)/.test(p); }); }); };
  // Kana in the text matching a word normally written in kanji (いと → 糸) is
  // usually a coincidence, unless JMdict marks the word "usually kana" (uk).
  const KANJI = /[㐀-鿿豈-﫿々]/;
  const usuallyKana = function (e) { return !e[0].length || e[3].some(function (s) { return s[1].indexOf('uk') >= 0; }); };
  const old = function (e) { return e[3].some(function (s) { return s[1].indexOf('arch') >= 0 || s[1].indexOf('dated') >= 0; }); };
  const archaic = function (e) { return e[3].some(function (s) { return s[1].indexOf('arch') >= 0; }); };

  // Entries for text starting at i, longest first; never past `end` if given.
  function lookup(m, i, end) {
    const found = new Map();
    const max = Math.min(D.maxLen, (end || m.text.length) - i);
    for (let n = max; n >= 1; n--) {
      const s = m.text.slice(i, i + n);
      if (PUNCT.test(s[s.length - 1])) continue;
      const r = readingOf(m, i, i + n);
      const readings = r ? new Set(candidates(r).map(function (c) { return c.form; })) : new Set();
      candidates(s).forEach(function (c) {
        (D.i[c.form] || []).forEach(function (id) {
          if (found.has(id)) return;
          const e = D.e[id];
          if (c.va && !inflects(e)) return;
          found.set(id, {
            id: id, e: e, len: n, text: s, form: c.form,
            plausible: KANJI.test(s) || usuallyKana(e),
            rmatch: e[1].some(function (k) { return readings.has(k); }),
            exact: c.form === s
          });
        });
      });
    }
    return Array.from(found.values()).sort(function (a, b) {
      const score = function (r) { return 2 * r.len + (r.plausible ? 2 : 0); };
      return score(b) - score(a) || b.rmatch - a.rmatch || old(b.e) - old(a.e) || b.len - a.len ||
        b.exact - a.exact || b.e[2] - a.e[2] || a.id - b.id;
    });
  }

  // ---- popup
  function el(tag, cls, text) {
    const x = document.createElement(tag);
    if (cls) x.className = cls;
    if (text != null) x.textContent = text;
    return x;
  }

  function link(href, label) {
    const a = el('a', null, label);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener';
    return a;
  }

  function posLabel(codes) {
    const out = [];
    codes.forEach(function (p) {
      let l = POS[p];
      if (!l && /^v5|^v4|^v2|^vk|^vz|^vn|^vr|^vs-/.test(p)) l = 'verb';
      if (!l && /^v1/.test(p)) l = 'verb';
      if (!l && /^adj/.test(p)) l = 'adjective';
      if (!l && /^aux/.test(p)) l = 'auxiliary';
      if (l && out.indexOf(l) < 0) out.push(l);
    });
    return out.join(', ');
  }

  function renderEntries(box, results, clicked, romaji) {
    box.textContent = '';
    const head = el('div', 'dict-head');
    const h = el('span', 'dict-word', clicked);
    h.lang = 'ja';
    head.append(h);
    if (romaji) {
      const ro = el('span', 'dict-romaji', romaji);
      ro.lang = 'ja-Latn';
      head.append(ro);
    }
    const q = results.length ? (results[0].e[0][0] || results[0].e[1][0]) : clicked;
    const links = el('span', 'dict-links');
    links.append(link('https://jisho.org/search/' + encodeURIComponent(q), 'Jisho'),
      link('https://kotobank.jp/search?q=' + encodeURIComponent(q), 'Kotobank 古語'));
    head.append(links);
    const close = el('button', 'dict-close', '×');
    close.setAttribute('aria-label', 'Close dictionary');
    close.addEventListener('click', hide);
    head.append(close);
    box.append(head);

    if (!results.length) {
      box.append(el('p', 'dict-none', 'No entry in the built-in dictionary. Try the links above — classical words are often only in a 古語 (classical) dictionary.'));
      return;
    }
    const list = el('ol', 'dict-list');
    results.slice(0, SHOW).forEach(function (r) {
      const e = r.e;
      const li = el('li');
      const hw = el('div', 'dict-hw');
      const k = el('span', 'dict-k', e[0].length ? e[0].slice(0, 3).join('・') : e[1][0]);
      k.lang = 'ja';
      hw.append(k);
      if (e[0].length) {
        const rd = el('span', 'dict-r', '【' + e[1].slice(0, 3).join('・') + '】');
        rd.lang = 'ja';
        hw.append(rd);
      }
      if (archaic(e)) hw.append(el('span', 'dict-tag', 'archaic'));
      if (e[2]) hw.append(el('span', 'dict-tag', 'common'));
      if (!r.exact) {
        const from = el('span', 'dict-from', r.text + ' → ' + r.form);
        from.lang = 'ja';
        hw.append(from);
      }
      li.append(hw);
      const senses = el('ol', 'dict-senses');
      e[3].slice(0, SENSES).forEach(function (s) {
        const si = el('li');
        const pos = posLabel(s[0]);
        if (pos) si.append(el('span', 'dict-pos', pos + ' '));
        si.append(s[2].join('; '));
        if (s[1].indexOf('arch') >= 0 && !archaic(e)) si.append(el('span', 'dict-tag', 'archaic'));
        senses.append(si);
      });
      li.append(senses);
      list.append(li);
    });
    box.append(list);
  }

  function place(rect) {
    pop.style.left = pop.style.top = '';
    if (window.matchMedia('(max-width: 600px)').matches) return; // bottom sheet via CSS
    const w = pop.offsetWidth, h = pop.offsetHeight;
    const vw = document.documentElement.clientWidth;
    let left = Math.min(Math.max(8, rect.left), vw - w - 8);
    let top = rect.bottom + 8;
    if (top + h > window.innerHeight - 8 && rect.top - h - 8 > 60) top = rect.top - h - 8;
    pop.style.left = (left + window.scrollX) + 'px';
    pop.style.top = (top + window.scrollY) + 'px';
  }

  function highlight(range, name) {
    name = name || 'dict';
    if (window.CSS && CSS.highlights && window.Highlight) {
      if (range) CSS.highlights.set(name, new Highlight(range)); else CSS.highlights.delete(name);
    }
  }

  // ---- words, from the hand-written romaji (data/words.js, built by tools/build_words.py)
  function rowNumber(el) { return Number(el.closest('.row').id.slice(1)); }

  // The romaji word (index k) whose Japanese contains character i, or -1.
  function wordAt(n, i) {
    const spans = (window.GENJI_WORDS || [])[n - 1] || [];
    for (let k = 0; k < spans.length; k++) if (spans[k][0] <= i && i < spans[k][1]) return k;
    return -1;
  }

  function romajiWord(row, k) {
    return row.querySelector('.rw[data-w="' + k + '"]');
  }

  function hide() {
    if (pop) pop.hidden = true;
    highlight(null);
    document.querySelectorAll('.rw.active').forEach(function (w) { w.classList.remove('active'); });
    if (openRow) openRow.classList.remove('show-romaji');
    openRow = null;
  }

  // Look up the word at character i of jp. If the romaji marks a word there, the
  // whole word (k) is looked up; otherwise the longest dictionary match from i.
  function show(jp, i, k) {
    const m = model(jp);
    if (i < 0 || i >= m.text.length || PUNCT.test(m.text[i])) { hide(); return; }
    const n = rowNumber(jp);
    if (k == null) k = wordAt(n, i);
    const span = k >= 0 ? window.GENJI_WORDS[n - 1][k] : null;
    if (span) i = span[0];
    document.querySelectorAll('.rw.active').forEach(function (w) { w.classList.remove('active'); });
    if (!pop) {
      pop = el('div', 'dict');
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-label', 'Dictionary');
      document.body.append(pop);
    }
    const row = jp.closest('.row');
    if (openRow && openRow !== row) openRow.classList.remove('show-romaji');
    openRow = row;
    row.classList.add('show-romaji');   // on touch screens, tapping also shows the romaji

    pop.hidden = false;
    pop.textContent = 'Loading dictionary…';
    const anchor = spanRange(m, i, i + 1);
    place(anchor.getBoundingClientRect());
    const rw = span ? romajiWord(row, k) : null;
    if (rw) rw.classList.add('active');
    load().then(function () {
      const results = lookup(m, i, span && span[1]);
      const end = span ? span[1] : i + (results.length ? results[0].len : 1);
      const range = spanRange(m, i, end);
      highlight(range);
      renderEntries(pop, results, m.text.slice(i, end), rw && rw.textContent);
      place(range.getClientRects()[0] || range.getBoundingClientRect());
    }, function () {
      pop.textContent = 'Could not load the dictionary.';
    });
  }

  // Surface offset of the character under (x, y) inside a .jp element.
  function offsetAt(jp, x, y) {
    let node, offset;
    if (document.caretPositionFromPoint) {
      const p = document.caretPositionFromPoint(x, y);
      if (!p) return -1;
      node = p.offsetNode; offset = p.offset;
    } else if (document.caretRangeFromPoint) {
      const r = document.caretRangeFromPoint(x, y);
      if (!r) return -1;
      node = r.startContainer; offset = r.startOffset;
    } else return -1;
    const m = model(jp);
    const rt = node.nodeType === 3 ? node.parentElement.closest('rt') : null;
    if (rt) {   // clicked a furigana: look up from the start of its kanji
      const first = Array.from(rt.parentElement.childNodes).find(function (c) { return c.nodeType === 3; });
      const t = m.nodes.find(function (n) { return n.node === first; });
      return t ? t.start : -1;
    }
    const t = m.nodes.find(function (n) { return n.node === node; });
    if (!t) return -1;
    // The caret sits between characters: pick the one actually under the pointer.
    for (const o of [offset, offset - 1]) {
      if (o < 0 || o >= node.data.length) continue;
      const r = document.createRange();
      r.setStart(node, o); r.setEnd(node, o + 1);
      for (const b of r.getClientRects()) {
        if (x >= b.left - 1 && x <= b.right + 1 && y >= b.top - 1 && y <= b.bottom + 1) return t.start + o;
      }
    }
    return -1;
  }

  function romajiTarget(t) {
    const rw = t.closest && t.closest('.rw');
    if (!rw) return null;
    const n = rowNumber(rw), k = Number(rw.dataset.w);
    const span = window.GENJI_WORDS[n - 1][k];
    if (!span || span[0] === span[1]) return null;
    return { jp: rw.closest('.row').querySelector('.jp'), k: k, span: span };
  }

  // Hovering a romaji word highlights the Japanese it spells.
  document.addEventListener('mouseover', function (ev) {
    const t = romajiTarget(ev.target);
    highlight(t ? spanRange(model(t.jp), t.span[0], t.span[1]) : null, 'word');
  });

  document.addEventListener('click', function (ev) {
    if (pop && pop.contains(ev.target)) return;
    const t = romajiTarget(ev.target);
    if (t) { show(t.jp, t.span[0], t.k); return; }
    const jp = ev.target.closest && ev.target.closest('.jp');
    if (!jp) { hide(); return; }
    if (window.getSelection && String(window.getSelection())) return; // let people select text
    show(jp, offsetAt(jp, ev.clientX, ev.clientY));
  });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') hide(); });

  // for tests: GENJI_LOOKUP(rowNumber, charOffset) → [{text, form, head}]
  window.GENJI_LOOKUP = function (n, i) {
    return load().then(function () {
      const m = model(document.querySelector('#s' + n + ' .jp'));
      return lookup(m, i).slice(0, SHOW).map(function (r) {
        return { text: r.text, form: r.form, head: (r.e[0][0] || '') + '【' + r.e[1][0] + '】', gloss: r.e[3][0][2][0] };
      });
    });
  };
})();
