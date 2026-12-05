// Parallel reader: parses the chapter data and renders aligned Japanese/English rows.
(function () {
  const paragraphs = [];

  // Data format (see data/kiritsubo-1.js): rows separated by blank lines, each row
  // "Japanese\nEnglish\nRomaji"; "---" separates paragraphs; "%" marks a poem.
  function add(text) {
    text.replace(/\r/g, '').trim().split(/\n---\n/).forEach(function (para) {
      const rows = para.trim().split(/\n\s*\n/).map(function (block) {
        const lines = block.trim().split('\n');
        let jp = lines[0];
        const poem = jp.startsWith('%');
        if (poem) jp = jp.slice(1);
        return { jp: jp, en: lines[1] || '', ro: lines[2] || '', poem: poem };
      });
      paragraphs.push(rows);
    });
  }

  // Turn "{漢字|かんじ}" markup into <ruby> elements, appending to el.
  function appendRuby(el, text) {
    const re = /\{([^|}]+)\|([^}]+)\}/g;
    let last = 0, m;
    while ((m = re.exec(text))) {
      if (m.index > last) el.append(text.slice(last, m.index));
      const ruby = document.createElement('ruby');
      ruby.append(m[1]);
      const rt = document.createElement('rt');
      rt.textContent = m[2];
      ruby.append(rt);
      el.append(ruby);
      last = re.lastIndex;
    }
    if (last < text.length) el.append(text.slice(last));
  }

  function appendLines(el, text, withRuby) {
    text.split(' / ').forEach(function (line, i) {
      if (i) el.append(document.createElement('br'));
      if (withRuby) appendRuby(el, line); else el.append(line);
    });
  }

  // Romaji with each word in its own <span class="rw" data-w="k">, so that it can be
  // looked up. Words are letter runs, split the same way as tools/build_words.py.
  const WORD = /[A-Za-zāīūēōĀĪŪĒŌ]+/g;
  function appendRomaji(el, line, linked) {
    let k = 0;
    line.split(' / ').forEach(function (part, i) {
      if (i) el.append(document.createElement('br'));
      if (!linked) { el.append(part); return; }
      let last = 0, m;
      WORD.lastIndex = 0;
      while ((m = WORD.exec(part))) {
        if (m.index > last) el.append(part.slice(last, m.index));
        const w = document.createElement('span');
        w.className = 'rw';
        w.dataset.w = k++;
        w.textContent = m[0];
        el.append(w);
        last = WORD.lastIndex;
      }
      if (last < part.length) el.append(part.slice(last));
    });
  }

  function render(root) {
    const words = window.GENJI_WORDS || [];
    let n = 0;
    paragraphs.forEach(function (rows) {
      const p = document.createElement('section');
      p.className = 'para';
      rows.forEach(function (row) {
        n += 1;
        const r = document.createElement('div');
        r.className = 'row' + (row.poem ? ' poem' : '');
        r.id = 's' + n;

        const num = document.createElement('a');
        num.className = 'num';
        num.href = '#s' + n;
        num.textContent = n;

        const jp = document.createElement('p');
        jp.className = 'jp';
        jp.lang = 'ja';
        appendLines(jp, row.jp, true);

        const cell = document.createElement('div');
        cell.className = 'jp-cell';
        cell.append(jp);
        if (row.ro) {
          const ro = document.createElement('p');
          ro.className = 'romaji';
          ro.lang = 'ja-Latn';
          const spans = words[n - 1];
          const count = (row.ro.match(WORD) || []).length;
          appendRomaji(ro, row.ro, !!spans && spans.length === count);
          cell.append(ro);
          // (Tapping a word opens the dictionary, which also shows the romaji: see js/dict.js.)
        }

        const en = document.createElement('p');
        en.className = 'en';
        en.lang = 'en';
        appendLines(en, row.en, false);
        en.addEventListener('click', function () { en.classList.toggle('revealed'); });

        r.append(num, cell, en);
        p.append(r);
      });
      root.append(p);
    });
    setupControls();
  }

  // Reading options, remembered between visits.
  function setupControls() {
    const body = document.body;
    const saved = JSON.parse(localStorage.getItem('genji-settings') || '{}');
    const state = Object.assign({ furi: 'on', romaji: 'hover', en: 'on', size: 0 }, saved);

    function apply() {
      body.dataset.furi = state.furi;
      body.dataset.en = state.en;
      body.dataset.romaji = state.romaji;
      body.style.setProperty('--scale', String(1 + state.size * 0.1));
      document.querySelectorAll('[data-set]').forEach(function (b) {
        b.setAttribute('aria-pressed', String(state[b.dataset.set] === b.dataset.val));
      });
      localStorage.setItem('genji-settings', JSON.stringify(state));
    }

    document.querySelectorAll('[data-set]').forEach(function (b) {
      b.addEventListener('click', function () {
        state[b.dataset.set] = b.dataset.val;
        if (b.dataset.set === 'en') {
          document.querySelectorAll('.en.revealed').forEach(function (e) { e.classList.remove('revealed'); });
        }
        if (b.dataset.set === 'romaji') {
          document.querySelectorAll('.row.show-romaji').forEach(function (e) { e.classList.remove('show-romaji'); });
        }
        apply();
      });
    });
    document.querySelectorAll('[data-size]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.size = Math.max(-3, Math.min(6, state.size + Number(b.dataset.size)));
        apply();
      });
    });
    apply();
  }

  // ---- chapters: ?ch=N picks the chapter; its data files are loaded on demand.
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      const s = document.createElement('script');
      s.src = src;
      s.onload = resolve;
      s.onerror = function () { reject(new Error('Could not load ' + src)); };
      document.body.append(s);
    });
  }

  function chapterUrl(c) { return '?ch=' + c.n; }

  function start() {
    const all = window.GENJI_CHAPTERS;
    const ready = all.filter(function (c) { return c.parts; });
    const want = Number(new URLSearchParams(location.search).get('ch')) || 1;
    const ch = ready.find(function (c) { return c.n === want; }) || ready[0];

    // chapter menu: every chapter is listed; ones not made yet are greyed out
    const menu = document.getElementById('chapter');
    all.forEach(function (c) {
      const o = document.createElement('option');
      o.value = c.n;
      o.textContent = c.n + '. ' + c.jp + ' ' + c.romaji + (c.parts ? '' : ' (not yet)');
      o.disabled = !c.parts;
      o.selected = c === ch;
      menu.append(o);
    });
    menu.addEventListener('change', function () { location.search = '?ch=' + menu.value; });

    // masthead, title and source link
    document.title = '源氏物語 · ' + ch.romaji + ' — Japanese / English reader';
    document.getElementById('eyebrow').textContent = 'The Tale of Genji · Chapter ' + ch.n + ' of ' + all.length;
    const h1 = document.getElementById('chapter-title');
    h1.textContent = '';
    appendRuby(h1, '{源氏物語|げんじものがたり}　{' + ch.jp + '|' + ch.kana + '}');
    document.getElementById('subtitle').textContent = ch.romaji + ' — ' + ch.en;
    const src = document.getElementById('source-link');
    src.href = 'https://ja.wikisource.org/wiki/' + encodeURIComponent('源氏物語/' + ch.jp);
    document.getElementById('source-title').textContent = '源氏物語「' + ch.jp + '」';

    // previous / next chapter links under the text
    const i = ready.indexOf(ch);
    const nav = document.getElementById('chapter-nav');
    [[ready[i - 1], '← '], [ready[i + 1], '']].forEach(function (pair, k) {
      const c = pair[0];
      const a = document.createElement(c ? 'a' : 'span');
      if (c) {
        a.href = chapterUrl(c);
        a.textContent = (k ? '' : '← ') + c.n + '. ' + c.jp + ' ' + c.romaji + (k ? ' →' : '');
      }
      nav.append(a);
    });

    const files = [];
    for (let k = 1; k <= ch.parts; k++) files.push('data/' + ch.slug + '-' + k + '.js');
    files.push('data/words-' + ch.slug + '.js');
    window.GENJI_WORDS = null;
    files.reduce(function (p, f) { return p.then(function () { return loadScript(f); }); }, Promise.resolve())
      .then(function () { render(document.getElementById('reader')); })
      .catch(function (e) {
        document.getElementById('reader').append(e.message);
      });
  }

  window.GENJI = { add: add, render: render, start: start };
})();
