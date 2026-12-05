// Parallel reader: parses the chapter data and renders aligned Japanese/English rows.
(function () {
  const paragraphs = [];

  // Data format (see data/kiritsubo-1.js): rows separated by blank lines,
  // each row "Japanese\nEnglish"; "---" separates paragraphs; "%" marks a poem.
  function add(text) {
    text.replace(/\r/g, '').trim().split(/\n---\n/).forEach(function (para) {
      const rows = para.trim().split(/\n\s*\n/).map(function (block) {
        const lines = block.trim().split('\n');
        let jp = lines[0];
        const poem = jp.startsWith('%');
        if (poem) jp = jp.slice(1);
        return { jp: jp, en: lines[1] || '', poem: poem };
      });
      paragraphs.push(rows);
    });
  }

  // Romaji: one line per row, in the same order as the rows (see data/romaji-1.js).
  const romaji = [];
  function addRomaji(text) {
    text.replace(/\r/g, '').trim().split('\n').forEach(function (line) { romaji.push(line); });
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
        if (romaji[n - 1]) {
          const ro = document.createElement('p');
          ro.className = 'romaji';
          ro.lang = 'ja-Latn';
          const spans = words[n - 1];
          const count = (romaji[n - 1].match(WORD) || []).length;
          appendRomaji(ro, romaji[n - 1], !!spans && spans.length === count);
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

  window.GENJI = { add: add, addRomaji: addRomaji, render: render };
})();
