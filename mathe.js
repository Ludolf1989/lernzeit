// Lernzeit 2.1: maths items. Reads a written number (−3, (−3), 0,75, 0.75, 3/4, 1 3/4, 15 %), checks its value and its
// form (fully reduced, mixed number, decimal …), draws stacked fractions in texts, the number line and simple figures.
// Used by app.js (RENDER.num, RENDER.order, RENDER.numline, validatePack). Values are exact fractions { n, d }.
const MX = (() => {
  const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) { const t = a % b; a = b; b = t; } return a; };
  const red = (n, d) => { if (d < 0) { n = -n; d = -d; } const g = gcd(n, d) || 1; return { n: n / g, d: d / g }; };
  const outer = s => { if (s[0] !== '(' || s[s.length - 1] !== ')') return false; let d = 0; for (let i = 0; i < s.length; i++) { d += s[i] === '(' ? 1 : s[i] === ')' ? -1 : 0; if (d === 0 && i < s.length - 1) return false; } return true; };
  const unwrap = s => { while (outer(s)) s = s.slice(1, -1).trim(); return s; };
  const FORMS = ['any', 'int', 'dec', 'pct', 'frac', 'improper', 'mixed', 'exact'];

  /** a written number → { n, d } (exact, reduced, d > 0) plus how it was written: kind int | dec | frac | mixed | pct;
      fractions keep the written numerator (sn, with the sign) and denominator (wd), mixed numbers also the whole part.
      null when the text is not one number. Dot and comma both work as decimal point; "12 000" and "1.000.000" are whole
      numbers (a single "12.000" reads as a decimal here; check() also tries it as twelve thousand). */
  function parse(raw) {
    let s = String(raw == null ? '' : raw).replace(/[−‒–—]/g, '-').replace(/\s+/g, ' ').trim();
    s = unwrap(s);
    let pct = false;
    if (/%$/.test(s)) { pct = true; s = unwrap(s.slice(0, -1).trim()); }
    let sign = 1;
    if (/^[+-]/.test(s)) { sign = s[0] === '-' ? -1 : 1; s = unwrap(s.slice(1).trim()); }
    if (!s || s.replace(/\D/g, '').length > 15) return null;
    let m, v;
    if ((m = /^([1-9]\d{0,2}(?: \d{3})+|[1-9]\d{0,2}(?:\.\d{3}){2,}|\d+)$/.exec(s))) v = { n: sign * +m[1].replace(/[ .]/g, ''), d: 1, kind: 'int' };
    else if ((m = /^([1-9]\d{0,2}(?: \d{3})+|[1-9]\d{0,2}(?:\.\d{3})+),(\d+)$/.exec(s))) v = Object.assign(red(sign * +(m[1].replace(/[ .]/g, '') + m[2]), 10 ** m[2].length), { kind: 'dec' }); // 12 345,67 · 1.234,5
    else if ((m = /^(\d*)[.,](\d+)$/.exec(s))) v = Object.assign(red(sign * +(m[1] + m[2]), 10 ** m[2].length), { kind: 'dec' });
    else if ((m = /^(?:\((-)?(\d+)\)|(\d+)) ?\/ ?(?:\((-)?(\d+)\)|(\d+))$/.exec(s))) { // 3/4, (−3)/4, 3/(−4)
      const wn = +(m[2] || m[3]), wd = +(m[5] || m[6]); if (!wd) return null;
      const sg = sign * (m[1] ? -1 : 1) * (m[4] ? -1 : 1);
      v = Object.assign(red(sg * wn, wd), { kind: 'frac', sn: sg * wn, wd });
    } else if ((m = /^(\d+) (\d+) ?\/ ?(\d+)$/.exec(s))) {
      const w = +m[1], wn = +m[2], wd = +m[3]; if (!wd) return null;
      v = Object.assign(red(sign * (w * wd + wn), wd), { kind: 'mixed', whole: w, sn: wn, wd });
    } else return null;
    if (pct) v = Object.assign(red(v.n, v.d * 100), { kind: 'pct', inner: v.kind }); // 15 %, 12,5 %, 33 1/3 %
    return v;
  }
  const eq = (a, b) => a.n * b.d === b.n * a.d;
  const cmp = (a, b) => Math.sign(a.n * b.d - b.n * a.d);
  const list = x => (Array.isArray(x) ? x : x == null ? [] : [x]);
  /** the pack's answer for a percent item may be written without "%" */
  const asPct = (form, s) => (form === 'pct' && !/%\s*$/.test(String(s)) ? s + ' %' : s);

  const reducedOk = p => p.kind === 'frac' ? gcd(p.sn, p.wd) === 1 : p.kind === 'mixed' ? gcd(p.sn, p.wd) === 1 && p.sn > 0 && p.sn < p.wd : true;
  /** the form a right value must have: null = fine, else the name of what is missing */
  function formMiss(p, form) {
    const whole = p.d === 1;
    if ((form === 'frac' || form === 'mixed') && p.kind === 'mixed' && p.sn >= p.wd) return 'whole'; // 2 7/5: not reducible, but holds a whole
    switch (form || 'any') {
      case 'int': return p.kind === 'int' || (p.kind === 'dec' && whole) ? null : 'int';
      case 'dec': return p.kind === 'dec' || p.kind === 'int' ? null : 'dec';
      case 'pct': return p.kind === 'pct' ? null : 'pct';
      case 'frac': // fully reduced fraction; a mixed number with a reduced part counts too; a whole number may stay whole
        if (whole && p.kind === 'int') return null;
        if (p.kind === 'frac' || p.kind === 'mixed') return reducedOk(p) ? null : 'reduce';
        return 'frac';
      case 'improper':
        if (whole && p.kind === 'int') return null;
        if (p.kind === 'frac') return reducedOk(p) ? null : 'reduce';
        return 'improper';
      case 'mixed':
        if (whole) return p.kind === 'int' ? null : 'mixed';
        if (Math.abs(p.n) < p.d) return p.kind === 'frac' || p.kind === 'mixed' ? (reducedOk(p) ? null : 'reduce') : 'frac';
        if (p.kind === 'mixed') return reducedOk(p) ? null : 'reduce';
        return 'mixed';
      default: return null;
    }
  }
  /** "exact": the very fraction asked for (e.g. 3/4 expanded with 7 is 21/28, not 6/8) */
  function exactMiss(p, a) {
    if (a.kind === 'frac' || a.kind === 'mixed') return p.kind === a.kind && p.sn === a.sn && p.wd === a.wd && (p.whole || 0) === (a.whole || 0) ? null : 'exact';
    return p.kind === a.kind ? null : 'exact';
  }
  const MSG = {
    reduce: 'Der Wert stimmt, aber der Bruch ist noch nicht vollständig gekürzt.',
    frac: 'Der Wert stimmt, aber gefragt ist ein Bruch.',
    improper: 'Der Wert stimmt, aber gefragt ist ein unechter Bruch (z. B. 7/4).',
    mixed: 'Der Wert stimmt, aber gefragt ist die gemischte Schreibweise (z. B. 1 3/4).',
    dec: 'Der Wert stimmt, aber gefragt ist ein Dezimalbruch (mit Komma).',
    pct: 'Der Wert stimmt, aber gefragt ist eine Angabe in Prozent.',
    int: 'Der Wert stimmt, aber gefragt ist eine ganze Zahl.',
    exact: 'Gleicher Wert, aber nicht der gesuchte Bruch.',
    whole: 'Der Wert stimmt, aber im Bruch steckt noch ein Ganzes (z. B. 2 7/5 = 3 2/5).',
  };
  function stripUnit(s, unit) {
    const u = String(unit).trim(); if (!u) return s;
    const low = s.toLowerCase(), lu = u.toLowerCase();
    return low.endsWith(lu) ? s.slice(0, s.length - u.length).trim() : s;
  }
  function trapOf(item, p) {
    for (const t of Array.isArray(item.traps) ? item.traps : []) {
      const tp = t && parse(asPct(item.form, t.answer));
      if (tp && eq(p, tp)) return { result: 'wrong', msg: t.msg || null, fehler: t.fehler == null ? null : list(t.fehler) };
    }
    return null;
  }
  /** the verdict for a value that equals a listed answer, or null */
  function matchAnswer(item, p, answers) {
    const form = item.form || 'any', same = answers.filter(a => eq(p, a));
    if (!same.length) return null;
    if (form === 'exact') return same.some(a => !exactMiss(p, a)) ? { result: 'right' } : { result: 'wrong', msg: MSG.exact };
    const f = formMiss(p, form);
    return f ? { result: 'partial', msg: MSG[f] } : { result: 'right' };
  }
  const bounds = item => { const f = item.form || 'any'; return list(item.between).map(x => parse(asPct(f, x))); };
  const inside = (item, p) => { const [lo, hi] = bounds(item); return !!(lo && hi && cmp(p, lo) > 0 && cmp(p, hi) < 0); };
  const DOTK = /^[+-]?[1-9]\d{0,2}\.\d{3}$/; // "12.000": a decimal, or twelve thousand written the German way (never "0.750")
  /** check a typed answer of a num item (or a number line read off):
      { empty } | { bad } (not a number) | { result: right|partial|wrong, msg, fehler } */
  function check(item, raw) {
    let s = String(raw == null ? '' : raw).trim();
    if (!s) return { empty: true };
    if (item.unit) s = stripUnit(s, item.unit);
    const form = item.form || 'any';
    const p = parse(asPct(form, s));
    if (!p) return { bad: true };
    let s1 = unwrap(s.replace(/[−‒–—]/g, '-').replace(/\s+/g, '')); const sg1 = /^[+-]/.test(s1) ? s1[0] : ''; s1 = unwrap(sg1 ? s1.slice(1) : s1);
    const k = DOTK.test(s1) ? parse(asPct(form, sg1 + s1.replace('.', ''))) : null; // the thousands reading of "12.000", also "(−1.500)"
    if (item.between) {
      for (const q of [p, k]) if (q && inside(item, q)) { const f = form === 'exact' ? null : formMiss(q, form); return f ? { result: 'partial', msg: MSG[f] } : { result: 'right' }; }
      return trapOf(item, p) || (k && trapOf(item, k)) || { result: 'wrong', msg: 'Diese Zahl liegt nicht dazwischen.' };
    }
    const answers = list(item.answer).map(a => parse(asPct(form, a))).filter(Boolean);
    const hit = matchAnswer(item, p, answers) || (k && matchAnswer(item, k, answers));
    if (hit) return hit;
    const t = trapOf(item, p) || (k && trapOf(item, k)); if (t) return t;
    // a percent field: the right value typed as a fraction or decimal (6/25 for 24 %) – the field reads it as 6/25 %
    if (form === 'pct' && !/%/.test(s)) { const q = parse(s); if (q && answers.some(x => eq(q, x))) return { result: 'wrong', msg: MSG.pct + ' Rechne den Wert in Prozent um.' }; }
    const a = answers[0];
    if (a && a.n !== 0 && [p, k].some(q => q && q.n === -a.n && q.d === a.d)) return { result: 'wrong', msg: 'Achte auf das Vorzeichen!' };
    const x100 = v => ({ n: v.n * 100, d: v.d });
    if (a && ((a.kind === 'pct' && p.kind !== 'pct' && eq(p, x100(a))) || (p.kind === 'pct' && a.kind !== 'pct' && eq(x100(p), a))))
      return { result: 'wrong', msg: 'Achte auf das Prozentzeichen!' };
    if (a && a.kind === 'frac' && p.kind === 'int' && p.n !== 0 && Math.abs(p.n) === Math.abs(a.sn)) return { result: 'wrong', msg: 'Das ist nur der Zähler. Schreibe den ganzen Bruch: Zähler/Nenner.' };
    const written = p.inner || p.kind; // only for numbers written with digits and a comma, on both sides: a fraction has no "Stellenwert"
    if (a && a.n !== 0 && p.n !== 0 && (written === 'int' || written === 'dec') && ['int', 'dec'].includes(a.inner || a.kind)) { // the same digits, but ten, a hundred … times too big or too small
      const r = (p.n * a.d) / (a.n * p.d), k = Math.log10(Math.abs(r));
      if (r > 0 && Math.round(k) !== 0 && Math.abs(k - Math.round(k)) < 1e-9) return { result: 'wrong', msg: 'Die Ziffern stimmen, aber der Stellenwert nicht (Komma oder Nullen).' };
    }
    return { result: 'wrong' };
  }
  /** the solution as shown to the child */
  function solution(item) {
    const a = String(list(item.answer)[0] == null ? '' : list(item.answer)[0]);
    const pc = x => (item.form === 'pct' && x && !/%/.test(x) ? x + ' %' : x);
    const txt = pc(a) + (item.unit ? ' ' + item.unit : '');
    if (item.between && !a) return 'eine Zahl zwischen ' + list(item.between).map(x => pc(String(x))).join(' und ');
    return item.between ? 'zum Beispiel ' + txt : txt;
  }

  /* ---------------------------------------------------------------- stacked fractions in texts */
  function h(tag, cls, ...kids) { const e = document.createElement(tag); if (cls) e.className = cls; for (const k of kids) e.append(k); return e; }
  const fracEl = (n, d) => h('span', 'fr', h('span', 'fn', n), h('span', 'fd', d));
  /** "Kürze 18/24 und 2 3/4" → text and stacked fractions (a mixed number is digits, one space, a fraction) */
  function text(s) {
    s = String(s == null ? '' : s);
    const re = /(\d+) (\d+)\/(\d+)|(\d+)\/(\d+)/g, out = []; let last = 0, m;
    while ((m = re.exec(s))) {
      // not inside a longer number or a decimal (0,5/2 and 3/4,5 stay text); a comma that ends a list item is fine
      const end = m.index + m[0].length, before = s[m.index - 1], after = s[end];
      if ((before && /[\d,.]/.test(before)) || (after && (/\d/.test(after) || (after === ',' && /\d/.test(s[end + 1] || ''))))) continue;
      if (/(?:\bS\.|\bSeiten?|\bNr\.)\s*$/.test(s.slice(Math.max(last, m.index - 10), m.index))) continue; // page and exercise numbers: S. 6/7
      let pre = s.slice(last, m.index), sg = '';
      // a minus right before the number stays with it (no line break in −3/4); in 5-3/4 it means subtraction and stays outside
      if (/[−-]$/.test(pre) && !/[\d,.]$/.test(pre.slice(0, -1))) { sg = pre.slice(-1); pre = pre.slice(0, -1); }
      if (pre) out.push(pre);
      out.push(m[1] ? h('span', 'mx', sg + m[1], fracEl(m[2], m[3])) : h('span', 'mx', sg, fracEl(m[4], m[5])));
      last = end;
    }
    if (last < s.length) out.push(s.slice(last));
    return out;
  }

  /* ---------------------------------------------------------------- svg: number line and figures */
  const NS = 'http://www.w3.org/2000/svg';
  function sv(tag, attrs, ...kids) { const e = document.createElementNS(NS, tag); for (const k in attrs || {}) e.setAttribute(k, attrs[k]); for (const c of kids) if (c != null) e.append(c); return e; }
  /** a label under a tick: plain text, a fraction (stacked) or a mixed number */
  function label(str, x, y) {
    const s = String(str).replace(/-/g, '−');
    let m = /^(−)?(\d+) (\d+)\/(\d+)$/.exec(s) || null, g = sv('g', { class: 'lbl' });
    if (m) {
      add3(g, sv('text', { x: x - 1, y: y + 11, 'text-anchor': 'end' }, (m[1] || '') + m[2]));
      stack(g, m[3], m[4], x + 10, y);
      return g;
    }
    if ((m = /^(−)?(\d+)\/(\d+)$/.exec(s))) {
      if (m[1]) add3(g, sv('text', { x: x - 11, y: y + 11, 'text-anchor': 'end' }, '−'));
      stack(g, m[2], m[3], x, y);
      return g;
    }
    add3(g, sv('text', { x, y: y + 11, 'text-anchor': 'middle' }, s));
    return g;
  }
  function add3(g, ...kids) { for (const k of kids) g.append(k); }
  function stack(g, n, d, x, y) {
    const w = Math.max(String(n).length, String(d).length) * 6.5 + 3;
    add3(g, sv('text', { x, y: y - 2, 'text-anchor': 'middle' }, n), sv('line', { x1: x - w, x2: x + w, y1: y + 4, y2: y + 4, class: 'fl' }),
      sv('text', { x, y: y + 23, 'text-anchor': 'middle' }, d));
  }
  /** the line's ticks: { K, val(k), kOf(value) (null when not on a tick) } or null when min/max/step do not fit */
  function ticks(item) {
    const lo = parse(item.min), hi = parse(item.max), st = parse(item.step);
    if (!lo || !hi || !st || st.n <= 0 || cmp(lo, hi) >= 0) return null;
    const span = red(hi.n * lo.d - lo.n * hi.d, hi.d * lo.d), q = red(span.n * st.d, span.d * st.n);
    if (q.d !== 1 || q.n < 1 || q.n > 40) return null;
    const K = q.n;
    const kOf = v => { if (!v) return null; const t = red((v.n * lo.d - lo.n * v.d) * st.d, v.d * lo.d * st.n); return t.d === 1 && t.n >= 0 && t.n <= K ? t.n : null; };
    const val = k => red(lo.n * st.d + k * st.n * lo.d, lo.d * st.d);
    return { K, kOf, val };
  }
  /** a value written like the line's step: decimal comma when the step is a decimal, otherwise a (mixed) fraction */
  function show(v, dec) {
    const sg = v.n < 0 ? '−' : '', a = Math.abs(v.n);
    if (v.d === 1) return sg + a;
    let d = v.d, k = 0; while (d % 10 === 0) { d /= 10; k++; } while (d % 2 === 0 || d % 5 === 0) { d /= d % 2 === 0 ? 2 : 5; k++; }
    if (dec && d === 1) { const t = String(Math.round((a * 10 ** k) / v.d)).padStart(k + 1, '0'); return sg + t.slice(0, -k) + ',' + t.slice(-k); }
    const w = Math.floor(a / v.d);
    return sg + (w ? w + ' ' : '') + (a % v.d) + '/' + v.d;
  }
  const W = 360, H = 128, L = 26, R = W - 34, Y = 58;
  /** draws the number line; opts.mark (the value of the red arrow, a string); returns { svg, xOf(k), kAt(clientX), kOf(string), valText(k), K, Y } */
  function numline(item, opts = {}) {
    const t = ticks(item); if (!t) return null;
    const xOf = k => L + (k * (R - L)) / t.K;
    const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'nl', role: 'img', 'aria-label': 'Zahlengerade' });
    svg.append(sv('line', { x1: L - 14, x2: W - 8, y1: Y, y2: Y, class: 'ax' }), sv('path', { d: `M${W - 8} ${Y} l-11 -6 v12 z`, class: 'ah' }));
    const labelled = new Set();
    for (const s of item.labels || []) { const k = t.kOf(parse(s)); if (k != null) { labelled.add(k); svg.append(label(s, xOf(k), Y + 30)); } }
    for (let k = 0; k <= t.K; k++) svg.append(sv('line', { x1: xOf(k), x2: xOf(k), y1: Y - (labelled.has(k) ? 11 : 7), y2: Y + (labelled.has(k) ? 11 : 7), class: 'tk' }));
    const mk = opts.mark == null ? null : t.kOf(parse(opts.mark));
    if (mk != null) { const x = xOf(mk); svg.append(sv('path', { d: `M${x} ${Y - 4} l-7 -12 h5 v-24 h4 v24 h5 z`, class: 'mark' })); }
    const kAt = clientX => { const r = svg.getBoundingClientRect(); const x = ((clientX - r.left) * W) / r.width; return Math.max(0, Math.min(t.K, Math.round(((x - L) * t.K) / (R - L)))); };
    const dec = /[.,]/.test(String(item.step));
    return { svg, xOf, kAt, K: t.K, Y, kOf: s => t.kOf(parse(s)), valText: k => show(t.val(k), dec) };
  }
  function dot(nl, k, cls) { return sv('circle', { cx: nl.xOf(k), cy: nl.Y, r: 8, class: 'pick ' + (cls || '') }); }
  /** grid { rows, cols, shaded: [cell indexes] } or circle { parts, shaded: [sector indexes] } */
  function figure(f) {
    if (!f) return null;
    const on = new Set(list(f.shaded));
    if (f.kind === 'grid') {
      const s = 30, w = f.cols * s, hh = f.rows * s, svg = sv('svg', { viewBox: `-2 -2 ${w + 4} ${hh + 4}`, class: 'fig', role: 'img', 'aria-label': 'Figur' });
      for (let r = 0; r < f.rows; r++) for (let c = 0; c < f.cols; c++) svg.append(sv('rect', { x: c * s, y: r * s, width: s, height: s, class: on.has(r * f.cols + c) ? 'on' : 'off' }));
      return svg;
    }
    if (f.kind === 'circle') {
      const r = 70, svg = sv('svg', { viewBox: '-74 -74 148 148', class: 'fig circ', role: 'img', 'aria-label': 'Kreis' });
      if (f.parts === 1) { svg.append(sv('circle', { r, class: on.has(0) ? 'on' : 'off' })); return svg; }
      for (let i = 0; i < f.parts; i++) {
        const a0 = (-90 + (i * 360) / f.parts) * Math.PI / 180, a1 = (-90 + ((i + 1) * 360) / f.parts) * Math.PI / 180;
        const p = (a) => `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`;
        svg.append(sv('path', { d: `M0 0 L${p(a0)} A${r} ${r} 0 ${f.parts === 2 ? 1 : 0} 1 ${p(a1)} Z`, class: on.has(i) ? 'on' : 'off' }));
      }
      return svg;
    }
    if (f.kind === 'hundred') { // a Hundertertafel (10 columns) or a window of its rows
      const [r0, r1] = rowsOf(f), W = 34, Hc = 28, n = r1 - r0 + 1;
      const shown = f.show ? new Set(list(f.show)) : null, hide = new Set(list(f.hide)), marks = new Set(list(f.mark)), sh = new Set(list(f.shaded));
      const svg = sv('svg', { viewBox: `-2 -2 ${10 * W + 4} ${n * Hc + 4}`, class: 'fig hundred', role: 'img', 'aria-label': 'Hundertertafel' });
      for (let r = r0; r <= r1; r++) for (let c = 0; c < 10; c++) {
        const v = f.start + 10 * r + c, x = c * W, y = (r - r0) * Hc, mk = marks.has(v);
        svg.append(sv('rect', { x, y, width: W, height: Hc, class: mk ? 'mark' : sh.has(v) ? 'on' : 'off' }));
        const txt = mk ? '?' : hide.has(v) || (shown && !shown.has(v)) ? '' : String(v);
        if (txt) svg.append(sv('text', { x: x + W / 2, y: y + Hc / 2 + 4.5, 'text-anchor': 'middle', class: mk ? 'q' : '' }, txt));
      }
      return svg;
    }
    return null;
  }
  /** rows of a Hundertertafel figure: [first, last], 0–9 */
  function rowsOf(f) { const r = Array.isArray(f.rows) ? f.rows : [0, 9]; return [r[0], r[1]]; }

  /* ---------------------------------------------------------------- pack check (validatePack) */
  function validate(it) {
    const errs = [], E = m => errs.push(`Item ${it.id}: ${m}`);
    if (it.figure != null && it.figure && it.figure.kind === 'hundred') {
      const f = it.figure, st = f.start, rr = f.rows == null ? [0, 9] : f.rows;
      const okRows = Array.isArray(rr) && rr.length === 2 && rr.every(x => Number.isInteger(x) && x >= 0 && x <= 9) && rr[0] <= rr[1];
      if (!Number.isInteger(st) || st < 0 || st > 991 || !okRows) E('"figure" hundred: "start" (0–991) und "rows" [von, bis] (0–9) prüfen.');
      else {
        const lo = st + 10 * rr[0], hi = st + 10 * rr[1] + 9, inR = v => Number.isInteger(v) && v >= lo && v <= hi;
        for (const k of ['show', 'hide', 'mark', 'shaded']) if (f[k] != null && !(Array.isArray(f[k]) ? f[k] : [f[k]]).every(inR)) E(`"figure" hundred: "${k}" enthält Zahlen außerhalb von ${lo}–${hi}.`);
      }
    } else if (it.figure != null) {
      const f = it.figure, n = f && f.kind === 'grid' ? f.rows * f.cols : f && f.kind === 'circle' ? f.parts : 0;
      const okDim = f && (f.kind === 'grid' ? [f.rows, f.cols].every(x => Number.isInteger(x) && x >= 1 && x <= 12) : f.kind === 'circle' ? Number.isInteger(f.parts) && f.parts >= 1 && f.parts <= 36 : false);
      if (!okDim || !list(f.shaded).every(i => Number.isInteger(i) && i >= 0 && i < n)) E('"figure" ist falsch (grid: rows, cols 1–12; circle: parts 1–36; shaded: gültige Nummern).');
    }
    if (it.figure != null && !['num', 'choice', 'typed'].includes(it.type)) E('"figure" wird nur bei num, choice und typed gezeigt.');
    if (!['num', 'order', 'numline'].includes(it.type)) return errs; // other types: only the figure is maths
    if (it.keys != null && it.keys !== false) E('"keys" darf nur false sein (keine Extra-Tasten, nur ganze Zahlen).');
    if (it.keys === false && it.form !== 'int') E('"keys": false geht nur mit "form": "int".');
    // the phone's digit pad has no minus (iOS) and no fraction bar: keys:false only for whole numbers from 0 up
    if (it.keys === false && ![...list(it.answer), ...list(it.between)].every(x => /^\d+$/.test(String(x).replace(/\s+/g, '')))) E('"keys": false geht nur, wenn jede Antwort eine ganze Zahl ab 0 ist (das Ziffernfeld hat kein Minus).');
    const form = it.form || 'any';
    if (it.form != null && !FORMS.includes(it.form)) E(`"form" muss eins von ${FORMS.join(', ')} sein.`);
    // "12.000" in a pack is a decimal for the app (12) – almost surely not what the author meant
    const dotCheck = x => { if (typeof x === 'string' && DOTK.test(x.replace(/[−‒–—]/g, '-').replace(/\s+/g, ''))) E(`"${x}" ist mit Punkt mehrdeutig: Dezimalzahlen mit Komma (3,058), große Zahlen mit Leerzeichen (3 058).`); };
    for (const x of [...list(it.answer), ...list(it.between), ...(Array.isArray(it.seq) ? it.seq : []), ...(Array.isArray(it.labels) ? it.labels : []), it.min, it.max, it.step, it.mark, it.target]) dotCheck(x);
    /** traps: a list of { answer, msg, fehler: [ids] }; dead(tp) = a trap value that could never fire, with why */
    const checkTraps = (dead, why) => {
      if (it.traps == null) return;
      if (!Array.isArray(it.traps)) { E('"traps" muss eine Liste sein: [{ "answer": "…", "msg": "…" }].'); return; }
      for (const t of it.traps) {
        if (!t || typeof t !== 'object') { E('jede trap muss { "answer", "msg" } sein.'); continue; }
        if (t.fehler != null && !(Array.isArray(t.fehler) && t.fehler.every(x => typeof x === 'string'))) E(`trap "${t.answer}": "fehler" muss eine Liste sein, z. B. ["vorzeichen"].`);
        dotCheck(t.answer);
        const tp = parse(asPct(form, t.answer));
        if (!tp) E(`trap "${t.answer}" ist keine Zahl.`);
        else if (dead(tp)) E(`trap "${t.answer}" ${why}.`);
      }
    };
    const numAnswer = () => {
      if (it.between != null) {
        const bs = Array.isArray(it.between) && it.between.length === 2 ? it.between.map(x => parse(asPct(form, x))) : [];
        const ok = bs.length === 2 && bs.every(Boolean) && cmp(bs[0], bs[1]) < 0;
        if (!ok) E('"between" muss [kleinere, größere Zahl] sein.');
        const ex = list(it.answer)[0], p = ex == null ? null : parse(asPct(form, ex));
        if (!p) E('bei "between" muss "answer" ein Beispiel sein (eine Zahl zwischen den Grenzen).');
        else {
          if (ok && !(cmp(p, bs[0]) > 0 && cmp(p, bs[1]) < 0)) E('das Beispiel in "answer" liegt nicht zwischen den Grenzen.');
          const f = form === 'exact' ? null : formMiss(p, form);
          if (f) E(`das Beispiel "${ex}" passt nicht zur Form "${form}" (${MSG[f]})`);
        }
        checkTraps(tp => ok && cmp(tp, bs[0]) > 0 && cmp(tp, bs[1]) < 0, 'liegt zwischen den Grenzen und würde als richtig gezählt');
        return;
      }
      const as = list(it.answer);
      if (!as.length) { E('"answer" fehlt.'); return; }
      for (const a of as) {
        const p = parse(asPct(form, a));
        if (!p) { E(`"${a}" ist keine Zahl, die die App lesen kann.`); continue; }
        const f = form === 'exact' ? null : formMiss(p, form);
        if (f) E(`die Antwort "${a}" passt nicht zur Form "${form}" (${MSG[f]})`);
      }
      checkTraps(tp => as.some(a => { const p = parse(asPct(form, a)); return p && eq(p, tp); }), 'hat denselben Wert wie die Lösung');
    };
    switch (it.type) {
      case 'num': if (!it.prompt) E('"prompt" fehlt.'); numAnswer(); break;
      case 'order': {
        const seq = it.seq;
        if (!Array.isArray(seq) || seq.length < 3 || seq.length > 8 || !seq.every(x => typeof x === 'string' && x.trim())) { E('"seq" muss 3–8 Zahlen (Texte) in der richtigen Reihenfolge haben.'); break; }
        if (new Set(seq).size !== seq.length) E('"seq" hat doppelte Einträge.');
        const vs = seq.map(parse);
        if (vs.every(Boolean)) {
          const sgn = cmp(vs[1], vs[0]);
          if (!sgn || vs.some((v, i) => i && cmp(v, vs[i - 1]) !== sgn)) E('"seq" ist nicht streng der Größe nach geordnet (oder hat gleiche Werte).');
        } else if (!it.prompt) E('"seq" mit Termen (z. B. 2³) braucht einen "prompt", der die Richtung sagt (kleinste oder größte zuerst).');
        break;
      }
      case 'numline': {
        const t = ticks(it);
        if (!t) { E('"min", "max", "step" passen nicht (max > min, höchstens 40 Striche, ganze Anzahl Schritte).'); break; }
        if (!Array.isArray(it.labels)) E('"labels" muss eine Liste von Zahlen (Texten) sein, mindestens zwei.');
        else {
          for (const s of it.labels) if (t.kOf(parse(s)) == null) E(`Beschriftung "${s}" liegt nicht auf einem Strich.`);
          if (new Set(it.labels.map(s => t.kOf(parse(s))).filter(k => k != null)).size < 2) E('"labels" braucht mindestens zwei Zahlen auf verschiedenen Strichen, sonst kann man die Skala nicht ablesen.');
        }
        if (it.mode === 'place') { if (t.kOf(parse(it.target)) == null) E('"target" liegt nicht auf einem Strich.'); }
        else if (it.mode === 'read') {
          const mk = parse(it.mark);
          if (t.kOf(mk) == null) E('"mark" liegt nicht auf einem Strich.');
          numAnswer();
          if (mk) for (const x of list(it.answer)) { const a = parse(asPct(form, x)); if (a && !eq(mk, a)) E(`"answer" "${x}" ist nicht die Zahl bei "mark".`); }
        } else E('"mode" muss "read" oder "place" sein.');
        break;
      }
    }
    return errs;
  }

  return { parse, eq, cmp, check, solution, text, numline, dot, figure, validate, FORMS };
})();
