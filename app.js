/* Lernzeit – practice what school asks for. Personal use, no tracking, data stays on the device. */
'use strict';
const VERSION = '1.2.0';

/* ------------------------------------------------------------------ helpers */
const $ = (s, r = document) => r.querySelector(s);
function el(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
}
function add(p, ...kids) { p.append(...kids.flat(Infinity).filter(k => k != null && k !== false)); return p; }
const H = 3600e3, DAY = 24 * H;
const pad = n => String(n).padStart(2, '0');
const dayStr = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const uid = () => Math.random().toString(36).slice(2, 9);
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.classList.remove('hidden'); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.add('hidden'), ms); }
function examTs(dateStr) { if (!dateStr) return null; const [y, m, d] = dateStr.split('-').map(Number); return new Date(y, m - 1, d, 8, 0).getTime(); }
function daysUntil(dateStr) { const t = examTs(dateStr); if (!t) return null; const a = new Date(); a.setHours(0, 0, 0, 0); const b = new Date(t); b.setHours(0, 0, 0, 0); return Math.round((b - a) / DAY); }
function fmtDate(s) { if (!s) return ''; const [y, m, d] = s.split('-'); return `${d}.${m}.${y}`; }

/* ------------------------------------------------------------------ storage */
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { toast('Speichern fehlgeschlagen: ' + e.message, 5000); return false; } },
  del(k) { localStorage.removeItem(k); },
};
let meta = store.get('lz.meta', null) || { profiles: [], active: null, pin: null };
const saveMeta = () => store.set('lz.meta', meta);
let cur = null; // { pid, packs, prog, eq }

function loadProfile(pid) {
  const packs = store.get('lz.packs.' + pid, {});
  const prog = store.get('lz.prog.' + pid, null) || {};
  prog.items = prog.items || {}; prog.sessions = prog.sessions || []; prog.days = prog.days || {};
  prog.flags = prog.flags || []; prog.exams = prog.exams || {};
  prog.dayStars = prog.dayStars || {}; prog.isl = prog.isl || {}; // stars per daily recap, island per subject
  prog.settings = Object.assign({ len: 15, newMax: 8, play: 'kampf', zeit: 'leicht', boss: 'more', pts: 10, ptsDay: 30 }, prog.settings || {});
  cur = { pid, packs, prog, eq: {} };
  for (const p of Object.values(packs)) cur.eq[p.id] = buildEq(p.equivalents);
}
const saveProg = () => store.set('lz.prog.' + cur.pid, cur.prog);
const savePacks = () => store.set('lz.packs.' + cur.pid, cur.packs);
const profile = () => meta.profiles.find(p => p.id === meta.active);

/* ------------------------------------------------------------------ text comparison */
function stripMarks(s) { return String(s).normalize('NFD').replace(/[̄̆]/g, '').normalize('NFC'); }
function clean(s) {
  return stripMarks(s).replace(/[„“”"‚‘’'«»]/g, ' ').replace(/\.\.\.|…/g, ' ').replace(/[.,!?;:()[\]]/g, ' ')
    .replace(/[-–—]/g, '').replace(/\s+/g, ' ').trim();
}
const fold = s => s.toLowerCase().replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss');
function buildEq(groups) {
  const m = {};
  for (const g of groups || []) { const c = fold(clean(g[0])); for (const w of g) m[fold(clean(w))] = c; }
  return m;
}
const applyEq = (s, eq) => s.split(' ').map(t => (eq && eq[t]) || t).join(' ');
/** compare one answer with one expected string. o: {lang:'la'|'de'|'en', strict, eq} */
function compare(given, expected, o = {}) {
  const a = clean(given), b = clean(expected);
  if (!a) return { ok: false, notes: [] };
  if (o.lang === 'la') return { ok: fold(a) === fold(b), notes: [] };
  if (a === b) return { ok: true, notes: [] };
  if (a.toLowerCase() === b.toLowerCase()) return o.strict ? { ok: false, near: true, notes: ['case'] } : { ok: true, notes: ['case'] };
  const fa = fold(a), fb = fold(b);
  if (fa === fb) return o.strict ? { ok: false, near: true, notes: ['umlaut'] } : { ok: true, notes: ['umlaut'] };
  if (o.eq && applyEq(fa, o.eq) === applyEq(fb, o.eq)) return { ok: true, notes: [] };
  return { ok: false, notes: [] };
}
function tokensOf(s) { return clean(s).split(' ').filter(Boolean); }
function lcsLen(a, b) {
  const dp = Array(b.length + 1).fill(0);
  for (let i = 1; i <= a.length; i++) { let prev = 0; for (let j = 1; j <= b.length; j++) { const tmp = dp[j]; dp[j] = a[i - 1] === b[j - 1] ? prev + 1 : Math.max(dp[j], dp[j - 1]); prev = tmp; } }
  return dp[b.length];
}
function bestMatch(given, answers, o) {
  let near = null;
  for (const ans of answers) { const c = compare(given, ans, o); if (c.ok) return Object.assign(c, { answer: ans }); if (c.near && !near) near = Object.assign(c, { answer: ans }); }
  if (near) return near;
  const g = tokensOf(given).map(fold);
  let bestA = answers[0], bestS = -1;
  for (const ans of answers) { const t = tokensOf(ans).map(fold); const s = lcsLen(g, t) / Math.max(t.length, g.length, 1); if (s > bestS) { bestS = s; bestA = ans; } }
  return { ok: false, notes: [], answer: bestA };
}
/** word diff: returns [givenNodes, expectedNodes] */
function diffNodes(given, expected) {
  const g = given.trim().split(/\s+/).filter(Boolean), e = expected.trim().split(/\s+/).filter(Boolean);
  const gf = g.map(w => fold(clean(w))), ef = e.map(w => fold(clean(w)));
  const n = gf.length, m = ef.length, dp = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = gf[i] === ef[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const gOk = Array(n).fill(false), eOk = Array(m).fill(false);
  let i = 0, j = 0;
  while (i < n && j < m) { if (gf[i] === ef[j]) { gOk[i] = eOk[j] = true; i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++; }
  const mk = (words, ok, cls) => words.map((w, k) => [ok[k] ? w : el('span', { class: cls }, w), ' ']);
  return [el('span', { class: 'diff' }, mk(g, gOk, 'x')), el('span', { class: 'diff' }, mk(e, eOk, 'm'))];
}
const NOTE_TEXT = {
  case: 'Kleiner Punkt: Groß- und Kleinschreibung beachten.',
  umlaut: 'Kleiner Punkt: Umlaute (ä, ö, ü) und ß beachten.',
  article: 'Artikel mitlernen!',
  strict_case: 'Groß- und Kleinschreibung zählt hier: Satzanfang groß, höfliches „Sie“ groß.',
  strict_umlaut: 'Umlaute (ä, ö, ü) und ß zählen hier.',
};

/* ------------------------------------------------------------------ meanings (vocab) */
function meaningVariants(m) {
  const groups = [...m.matchAll(/(\s?)\(([^)]*)\)/g)];
  let outs = [m];
  for (const g of groups) {
    const [all, sp, inner] = g;
    const opts = [sp, sp + inner]; // "(vor)bereiten" and notes like "bei (wo?)": with or without the bracket part
    const next = [];
    for (const o of outs) for (const opt of opts) next.push(o.replace(all, opt));
    outs = next;
  }
  const res = [{ text: m, noArticle: false }]; // the book's exact wording always counts
  for (let o of outs) {
    o = o.replace(/-([A-ZÄÖÜ])/g, (x, c) => c.toLowerCase()).replace(/\s+/g, ' ').trim();
    if (!o) continue;
    res.push({ text: o, noArticle: false });
    const ma = o.match(/^(der|die|das) (.+)$/);
    if (ma) res.push({ text: ma[2], noArticle: true, full: o });
  }
  return res;
}
function markMeanings(input, meanings, mode) {
  const parts = input.split(/[,;/]/).map(s => s.trim()).filter(Boolean);
  const vars = meanings.map(meaningVariants);
  const matched = new Set(), wrongParts = [], notes = new Set(), articles = [];
  const find = p => {
    for (let i = 0; i < vars.length; i++) for (const v of vars[i]) {
      const c = compare(p, v.text, { lang: 'de' });
      if (c.ok) return { i, notes: c.notes, article: v.noArticle ? v.full : null };
    }
    return null;
  };
  const take = h => { matched.add(h.i); h.notes.forEach(n => notes.add(n)); if (h.article) articles.push(h.article); };
  for (const p of parts) {
    const h = find(p);
    if (h) { take(h); continue; }
    // "fragen und bitten" / "fragen oder bitten": accept if every piece is a meaning
    const sub = p.split(/\s+(?:und|oder|or|and)\s+/i).filter(Boolean);
    const hs = sub.length > 1 ? sub.map(find) : [];
    if (hs.length && hs.every(Boolean)) hs.forEach(take); else wrongParts.push(p);
  }
  if (articles.length) notes.add('article');
  let result;
  if (mode === 'all') result = (matched.size === meanings.length && !wrongParts.length) ? 'right' : (matched.size && !wrongParts.length ? 'partial' : 'wrong');
  else result = (matched.size && !wrongParts.length) ? 'right' : 'wrong';
  return { result, matched, wrongParts, notes: [...notes], articles };
}

/* ------------------------------------------------------------------ packs */
const TYPES = ['vocab', 'typed', 'choice', 'kasus', 'cloze', 'fix', 'sentence', 'dictation'];
const KASUS = ['Nominativ', 'Genitiv', 'Dativ', 'Akkusativ', 'Ablativ', 'Vokativ'];
function validatePack(p) {
  const errs = [], warns = [];
  if (!p || typeof p !== 'object') return { errs: ['Keine gültige JSON-Datei.'], warns };
  if (p.format !== 'lernpack-1') errs.push('"format" muss "lernpack-1" sein.');
  if (!p.id || !/^[a-z0-9][a-z0-9-]*$/.test(p.id)) errs.push('"id" fehlt oder ist ungültig (nur a-z, 0-9, -).');
  if (!p.title) errs.push('"title" fehlt.');
  if (!Array.isArray(p.items) || !p.items.length) { errs.push('"items" fehlt oder ist leer.'); return { errs, warns }; }
  const ids = new Set(), topicIds = new Set((p.topics || []).map(t => t.id));
  const need = (it, f, cond) => { if (!cond) errs.push(`Item ${it.id || '?'}: ${f} fehlt oder ist falsch.`); };
  const idList = x => Array.isArray(x) && x.every(t => typeof t === 'string');
  if (p.fehlerarten != null && !(Array.isArray(p.fehlerarten) && p.fehlerarten.every(f => f && typeof f.id === 'string'))) errs.push('"fehlerarten" muss eine Liste von { "id", "title", … } sein.');
  if (p.daily != null) { // daily recap: what was done in school that day
    if (!p.daily || typeof p.daily !== 'object' || !realDate(p.daily.date)) errs.push('"daily" muss { "date": "JJJJ-MM-TT", "title": "…" } sein (echtes Datum).');
    else if (daysUntil(p.daily.date) > 0) warns.push(`Tagesarbeit mit Datum in der Zukunft (${p.daily.date}).`);
    if (p.daily && p.daily.title != null && typeof p.daily.title !== 'string') errs.push('"daily.title" muss ein Text sein.');
    if (p.exam) warns.push('Eine Tagesarbeit hat keinen Test ("exam" wird ignoriert).');
    if (!p.subject) warns.push('Tagesarbeit ohne "subject" – sie landet auf der Insel „Sonstiges“.');
  }
  for (const it of p.items) {
    if (!it.id) { errs.push('Ein Item hat keine "id".'); continue; }
    if (ids.has(it.id)) errs.push(`Item-id doppelt: ${it.id}`); ids.add(it.id);
    if (!TYPES.includes(it.type)) { errs.push(`Item ${it.id}: unbekannter type "${it.type}".`); continue; }
    if (it.topics != null && !idList(it.topics)) { errs.push(`Item ${it.id}: "topics" muss eine Liste von Texten sein.`); continue; }
    if (it.fehler != null) need(it, 'fehler', idList(it.fehler));
    const arr = x => Array.isArray(x) && x.length > 0;
    switch (it.type) {
      case 'vocab': need(it, 'term', it.term); need(it, 'meanings', arr(it.meanings)); break;
      case 'typed': need(it, 'prompt', it.prompt); need(it, 'answers', arr(it.answers)); break;
      case 'choice': { need(it, 'prompt', it.prompt); need(it, 'options', arr(it.options));
        const okIdx = a => Number.isInteger(a) && a >= 0 && a < (it.options || []).length;
        need(it, 'answer', Array.isArray(it.answer) ? (it.answer.length > 0 && it.answer.every(okIdx) && new Set(it.answer).size === it.answer.length) : okIdx(it.answer)); break; }
      case 'kasus': need(it, 'sentence', it.sentence); need(it, 'word', it.word); need(it, 'kasus', KASUS.includes(it.kasus)); need(it, 'numerus', ['Singular', 'Plural'].includes(it.numerus)); break;
      case 'cloze': need(it, 'text', it.text); need(it, 'answers', arr(it.answers) && it.text && it.text.split('___').length - 1 === it.answers.length && it.answers.every(arr));
        if (it.gap_fehler) need(it, 'gap_fehler', Array.isArray(it.gap_fehler) && it.gap_fehler.length === (it.answers || []).length && it.gap_fehler.every(g => g == null || idList(g))); break;
      case 'fix': need(it, 'wrong', it.wrong); need(it, 'fixed', arr(it.fixed));
        // the check ignores punctuation, quotes and hyphens, so such a mistake could never be corrected
        if (it.wrong && arr(it.fixed) && it.fixed.some(f => clean(f) === clean(it.wrong))) errs.push(`Item ${it.id}: der Fehler steckt nur in Satzzeichen, Anführungszeichen oder Bindestrichen – das kann die App nicht prüfen.`);
        break;
      case 'sentence': need(it, 'latin/from oder prompt', it.latin || it.from || it.prompt); need(it, 'answers', arr(it.answers)); break;
      case 'dictation': need(it, 'say', it.say); need(it, 'answers', arr(it.answers)); break;
    }
    if (!arr(it.topics)) warns.push(`Item ${it.id}: keine topics.`);
    for (const t of it.topics || []) if (!topicIds.has(t)) { topicIds.add(t); warns.push(`Thema "${t}" ist nicht in "topics" beschrieben – wird ergänzt.`); }
  }
  return { errs: errs.slice(0, 15), warns: [...new Set(warns)].slice(0, 10) };
}
/** a real calendar day as JJJJ-MM-TT */
function realDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number), t = new Date(y, m - 1, d);
  return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d;
}
function normalizePack(p) {
  if (p.daily) delete p.exam;
  p.topics = p.topics || [];
  const have = new Set(p.topics.map(t => t.id));
  for (const it of p.items) { it.topics = it.topics && it.topics.length ? it.topics : ['allgemein']; for (const t of it.topics) if (!have.has(t)) { have.add(t); p.topics.push({ id: t, title: t }); } }
  for (const it of p.items) {
    if (it.chapter != null && !Array.isArray(it.chapter)) it.chapter = [it.chapter];
    if (it.type === 'sentence' && it.from && !it.latin) it.latin = it.from; // "from" = sentence to translate in any language
  }
  return p;
}
const keyOf = (pack, item) => pack.id + '/' + item.id;
function allEntries() {
  const out = [];
  for (const pack of Object.values(cur.packs)) pack.items.forEach((item, idx) => out.push({ key: keyOf(pack, item), pack, item, idx, rec: cur.prog.items[keyOf(pack, item)] }));
  return out;
}
function entryByKey(key) {
  const [pid, ...rest] = key.split('/'); const iid = rest.join('/');
  const pack = cur.packs[pid]; if (!pack) return null;
  const idx = pack.items.findIndex(i => i.id === iid); if (idx < 0) return null;
  return { key, pack, item: pack.items[idx], idx, rec: cur.prog.items[key] };
}
const examDateOf = pack => (cur.prog.exams[pack.id] !== undefined ? cur.prog.exams[pack.id] : (pack.exam && pack.exam.date)) || null;
function activeExam(pack) {
  if (!pack.exam) return null;
  const d = examDateOf(pack), left = daysUntil(d);
  if (d && left < 0) return null;
  return { title: pack.exam.title || 'Prüfung', date: d, left };
}
function inFocus(x) {
  const ex = x.pack.exam;
  if (!ex || !activeExam(x.pack) || !((ex.chapters || []).length || (ex.topics || []).length)) return true;
  const ch = x.item.chapter || [];
  return ch.some(c => (ex.chapters || []).includes(c)) || x.item.topics.some(t => (ex.topics || []).includes(t));
}
function anyFocus() { return Object.values(cur.packs).some(p => activeExam(p)); }

/* ------------------------------------------------------------------ scheduling (book: 5 repetitions, wrong = start again) */
const STEP_H = [0, 3, 20, 44, 92, 160, 500]; // after reaching box n: same evening, next day, +2 days, weekend, before the test, keep fresh
const SAFE = 5;
function newRec() { return { box: 0, seen: 0, right: 0, wrong: 0, partial: 0, due: 0, last: null, wa: [] }; }
function getRec(key) { return cur.prog.items[key] || (cur.prog.items[key] = newRec()); }
function nextDue(box, pack) {
  let ms = STEP_H[Math.min(box, 6)] * H;
  const ex = activeExam(pack); const t = ex && examTs(ex.date);
  if (t && t > Date.now()) ms = Math.min(ms, Math.max(3 * H, (t - Date.now()) / 2));
  return Date.now() + ms;
}
function streakOf(rec) { return rec.st != null ? rec.st : (rec.last === 'right' ? 1 : 0); }
function applyResult(entry, result, answerText, fehler, noStep) {
  const rec = getRec(entry.key);
  const st = streakOf(rec);
  rec.seen++; rec.lastAt = Date.now(); rec.last = result;
  if (result === 'right') { rec.right++; rec.st = st + 1; if (!noStep) { rec.box = Math.min(rec.box + 1, 6); rec.due = nextDue(rec.box, entry.pack); } }
  else {
    rec.st = 0; rec.fe = (fehler && fehler.length ? fehler : entry.item.fehler) || [];
    if (result === 'partial') { rec.partial++; rec.due = nextDue(Math.max(1, Math.min(rec.box, 2)), entry.pack); }
    else { rec.wrong++; rec.box = 0; rec.due = Date.now(); }
    if (answerText) { rec.wa.unshift(String(answerText).slice(0, 200)); rec.wa = rec.wa.slice(0, 3); }
  }
  entry.rec = rec;
}
/** an item stays a "mistake" until it was answered right twice in a row */
function inMistake(x) { return !!(x.rec && (x.rec.wrong > 0 || x.rec.partial > 0) && streakOf(x.rec) < 2); }
function isFit(x) { return !!(x.rec && x.rec.seen >= 2 && x.rec.last === 'right'); }
function fitPct(list) { return list.length ? Math.round(100 * list.filter(isFit).length / list.length) : 0; }
const subjectOf = pack => pack.subject || 'Sonstiges';
function subjects() { return [...new Set(Object.values(cur.packs).map(subjectOf).concat((cur.prog.dayArchive || []).map(a => a.s)))].sort(); }
function packsOf(subj) { return Object.values(cur.packs).filter(p => subjectOf(p) === subj); }
function fehlerartObj(id) { for (const p of Object.values(cur.packs)) { const f = (p.fehlerarten || []).find(f => f.id === id); if (f) return f; } return { id, title: id }; }
/** mistake types of a subject: open mistakes now (weighted) plus how often they happened in real tests */
function fehlerStats(subj) {
  const st = {};
  const get = id => st[id] || (st[id] = { id, open: 0, tests: 0, f: fehlerartObj(id) });
  for (const p of Object.values(cur.packs)) if (!subj || subjectOf(p) === subj) for (const f of p.fehlerarten || []) { const s = get(f.id); s.tests = Math.max(s.tests, f.tests || 0); }
  for (const x of allEntries()) if ((!subj || subjectOf(x.pack) === subj) && inMistake(x)) for (const t of (x.rec.fe && x.rec.fe.length ? x.rec.fe : x.item.fehler || [])) get(t).open++;
  return Object.values(st).filter(s => s.open || s.tests).sort((a, b) => (b.open * 2 + b.tests) - (a.open * 2 + a.tests));
}
function topicStats(pack) {
  const st = {};
  for (const x of allEntries()) if (!x.item.more && (!pack || x.pack === pack)) for (const t of x.item.topics) {
    const s = st[t] || (st[t] = { n: 0, sum: 0, seen: 0, safe: 0, due: 0, wrong: 0, fit: 0 });
    s.n++; if (isFit(x)) s.fit++;
    if (x.rec && x.rec.seen) { s.seen++; s.sum += Math.min(x.rec.box, SAFE) / SAFE; if (x.rec.box >= SAFE) s.safe++; if (x.rec.due <= Date.now()) s.due++; if (x.rec.last === 'wrong') s.wrong++; }
  }
  for (const s of Object.values(st)) s.conf = s.n ? s.sum / s.n : 0;
  return st;
}
function topicTitle(tid) { for (const p of Object.values(cur.packs)) { const t = (p.topics || []).find(t => t.id === tid); if (t) return t.title; } return tid; }
/** topic ids are per pack: prefer the pack's own topic, then any pack's */
function topicObj(tid, pk) {
  const own = pk && (pk.topics || []).find(t => t.id === tid); if (own) return own;
  for (const p of Object.values(cur.packs)) { const t = (p.topics || []).find(t => t.id === tid); if (t) return t; }
  return null;
}

/* ------------------------------------------------------------------ sessions */
let S = null; // running session
function interleave(list) {
  const groups = new Map();
  for (const x of list) { const k = x.item.type === 'vocab' ? 'vocab:' + x.item.topics[0] : x.item.topics[0] + ':' + x.item.type; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); }
  const qs = [...groups.values()], out = [];
  while (qs.some(q => q.length)) for (const q of qs) if (q.length) out.push(q.shift());
  return out;
}
/** which items a session draws from */
function sessionFilter(mode, arg) {
  if (mode === 'today') return () => true;
  if (mode === 'pack' || mode === 'day') return x => x.pack.id === arg;
  if (mode === 'topic') { const [p, t] = String(arg).includes('|') ? String(arg).split('|') : [null, arg]; return x => (!p || x.pack.id === p) && x.item.topics.includes(t); }
  const subj = String(arg || '').split('|')[0];
  return x => !subj || subjectOf(x.pack) === subj;
}
/** boss questions come from the same subject as the level */
function bossFilter(mode, arg) {
  const f = bossScope(mode, arg);
  // a recap's questions wait for its own fight: until the child has seen them they are no boss anywhere else
  return x => f(x) && (!isDaily(x.pack) || (mode === 'day' && x.pack.id === arg) || !!(x.rec && x.rec.seen));
}
function bossScope(mode, arg) {
  if (mode === 'today') return () => true;
  if (mode === 'day') {
    // the recap's own extra items; with fewer than 3, extra items of its subject; else (or with boss setting Normal)
    // game.js repeats the recap's hardest questions
    const pk = cur.packs[arg];
    if (!pk) return () => false;
    if (cur.prog.settings.boss !== 'normal' && pk.items.filter(i => i.more).length >= 3) return x => x.pack.id === arg;
    return x => subjectOf(x.pack) === subjectOf(pk) && (!!x.item.more || x.pack.id === arg);
  }
  let subj = String(arg || '').split('|')[0];
  if (mode === 'pack' || mode === 'topic') { const pk = cur.packs[mode === 'pack' ? arg : (String(arg).includes('|') ? String(arg).split('|')[0] : '')]; subj = pk ? subjectOf(pk) : ''; }
  return x => !subj || subjectOf(x.pack) === subj;
}
function buildSession(mode, arg) {
  const n = cur.prog.settings.len, now = Date.now();
  const all = allEntries().filter(sessionFilter(mode, arg)), ts = topicStats();
  const base = all.filter(x => !x.item.more);
  const weakTopic = x => x.item.topics.some(t => ts[t] && ts[t].seen && ts[t].conf < 0.8);
  const seen = x => x.rec && x.rec.seen;
  let out = [];
  if (mode === 'today' || mode === 'pack') {
    const due = base.filter(x => seen(x) && x.rec.due <= now)
      .sort((a, b) => (inFocus(b) - inFocus(a)) || (weakTopic(b) - weakTopic(a)) || (a.rec.box - b.rec.box) || (b.rec.wrong - a.rec.wrong));
    // new items of a daily recap come in its own fight (the timeline on the island), not in "Heute dran"
    const fresh = interleave(base.filter(x => inFocus(x) && !seen(x) && !(x.rec && x.rec.intro) && !(mode === 'today' && isDaily(x.pack)))
      .sort((a, b) => (!!b.item.weak - !!a.item.weak) || (a.idx - b.idx)));
    const introduced = base.filter(x => x.rec && x.rec.intro && !x.rec.seen);
    out = introduced.concat(due).slice(0, n);
    const newMax = cur.prog.settings.newMax;
    out = out.concat(fresh.slice(0, Math.max(0, Math.min(newMax, n - out.length))));
    if (out.length < n) {
      const soon = base.filter(x => inFocus(x) && seen(x) && x.rec.due > now && x.rec.box < SAFE + 1)
        .sort((a, b) => (a.rec.box - b.rec.box) || (a.rec.due - b.rec.due));
      out = out.concat(soon.slice(0, n - out.length));
    }
    if (out.length < n) out = out.concat(fresh.slice(newMax, newMax + n - out.length));
  } else if (mode === 'day') {
    // the day's recap: all of it, new items in order first, then the ones that went wrong
    const fresh = base.filter(x => !seen(x)).sort((a, b) => a.idx - b.idx);
    const rest = base.filter(seen).sort((a, b) => ((a.rec.last === 'right') - (b.rec.last === 'right')) || (a.rec.box - b.rec.box));
    out = fresh.concat(rest).slice(0, 20);
  } else if (mode === 'mistakes') {
    const mist = all.filter(inMistake)
      .sort((a, b) => ((b.rec.last !== 'right') - (a.rec.last !== 'right')) || (b.rec.wrong - a.rec.wrong) || ((b.rec.lastAt || 0) - (a.rec.lastAt || 0)));
    out = mist.slice(0, n);
    // train the most frequent mistake types with other items of the same type
    const types = fehlerStats(String(arg || '').split('|')[0] || null).slice(0, 3).map(f => f.id);
    if (types.length && out.length < n) {
      const have = new Set(out.map(x => x.key));
      const trainers = shuffle(base.filter(x => !have.has(x.key) && (x.item.fehler || []).some(t => types.includes(t)) && !(x.rec && x.rec.box >= SAFE)))
        .sort((a, b) => (a.rec ? a.rec.box : 1) - (b.rec ? b.rec.box : 1));
      out = out.concat(trainers.slice(0, n - out.length));
    }
  } else if (mode === 'fehlerart') {
    const tag = String(arg).split('|')[1];
    const has = x => (x.item.fehler || []).includes(tag) || (x.rec && (x.rec.fe || []).includes(tag));
    const inT = base.filter(has);
    out = inT.filter(inMistake).concat(shuffle(inT.filter(x => !inMistake(x) && !(x.rec && x.rec.box >= SAFE))).sort((a, b) => (a.rec ? a.rec.box : 1) - (b.rec ? b.rec.box : 1))).slice(0, n);
  } else if (mode === 'more') {
    const more = all.filter(x => x.item.more);
    const due = more.filter(x => seen(x) && x.rec.due <= now).sort((a, b) => a.rec.box - b.rec.box);
    const fresh = more.filter(x => !seen(x)).sort((a, b) => a.idx - b.idx);
    const rest = more.filter(x => seen(x) && x.rec.due > now).sort((a, b) => (a.rec.box - b.rec.box) || (a.rec.due - b.rec.due));
    out = due.concat(interleave(fresh), rest).slice(0, Math.min(n, 12));
  } else if (mode === 'topic') {
    const due = base.filter(x => seen(x) && x.rec.due <= now).sort((a, b) => a.rec.box - b.rec.box);
    const fresh = base.filter(x => !seen(x)).sort((a, b) => (!!b.item.weak - !!a.item.weak) || (a.idx - b.idx));
    const rest = base.filter(x => seen(x) && x.rec.due > now).sort((a, b) => (a.rec.box - b.rec.box) || (a.rec.due - b.rec.due));
    out = due.concat(fresh, rest).slice(0, n);
  }
  const seenKeys = new Set();
  out = out.filter(x => !seenKeys.has(x.key) && seenKeys.add(x.key));
  return shuffleLight(out).map(x => ({ key: x.key }));
}
function shuffleLight(list) { // keep priority roughly, avoid same type twice in a row
  const out = [], rest = list.slice();
  while (rest.length) {
    const lastT = out.length ? out[out.length - 1].item.type : null;
    let k = rest.findIndex((x, i) => i < 4 && x.item.type !== lastT);
    if (k < 0) k = 0;
    out.push(rest.splice(k, 1)[0]);
  }
  return out;
}
function startSession(mode, arg) {
  const queue = buildSession(mode, arg);
  if (!queue.length) { toast({ mistakes: 'Keine offenen Fehler – super!', more: 'Hier gibt es noch keine Extra-Aufgaben.', fehlerart: 'Dazu gibt es gerade nichts zu üben.' }[mode] || 'Gerade nichts zu üben. Schau später wieder rein!'); return; }
  const kampf = cur.prog.settings.play !== 'ruhig';
  const begin = () => {
    S = { mode, arg, queue, i: 0, start: Date.now(), right: 0, wrong: 0, partial: 0, wrongKeys: [], secs: 0 };
    if (kampf) G.setup(S, bossFilter(mode, arg));
    go('practice');
  };
  if (kampf && !G.gs().hero) { G.heroPicker(begin); return; }
  begin();
}
function addSeconds(sec) {
  const d = dayStr(); cur.prog.days[d] = (cur.prog.days[d] || 0) + sec; S.secs += sec;
}
/** writes the session record and a recap's stars, once per session. It runs as soon as the outcome is decided (boss won,
    last answer given), so closing the app on that screen loses nothing. full: the run reached its end */
function bookSession(full) {
  if (!S || S.booked) return;
  S.booked = true;
  // lostGame: a fight lost by K.O. and finished calmly ("Ruhig weiter") is still a lost fight, not a calm round
  cur.prog.sessions.push({ at: S.start, end: Date.now(), mode: S.mode, arg: S.arg != null ? String(S.arg).slice(0, 80) : undefined, full, n: S.right + S.wrong + S.partial, right: S.right, wrong: S.wrong, partial: S.partial, secs: Math.round(S.secs), game: S.game ? { level: S.game.level, won: S.game.won, ko: S.game.kosHere, pts: S.game.pts } : S.lostGame });
  cur.prog.sessions = cur.prog.sessions.slice(-300);
  // a finished daily recap: stars for the share of its own items right (boss questions do not count); the best run stays
  if (S.mode === 'day' && full && S.dn) {
    const r = S.dr / S.dn; S.dayStars = r >= 0.95 ? 3 : r >= 0.75 ? 2 : 1;
    cur.prog.dayStars[S.arg] = Math.max(cur.prog.dayStars[S.arg] || 0, S.dayStars);
    // when it was first finished: a past week's goal counts it only if that was by the week's Sunday
    const at = cur.prog.dayAt || (cur.prog.dayAt = {}); if (!at[S.arg]) at[S.arg] = S.start;
  }
  saveProg();
}
function finishSession() {
  if (!S) return;
  G.leave(); // the fight's timers and sounds end with it
  // full: the level was won, or every question was answered (also when the child leaves on the last answer's feedback)
  bookSession(!!((S.game && S.game.won) || S.i >= S.queue.length || (!S.game && S.answered === S.i && S.i === S.queue.length - 1)));
  // the weekly cup is paid here, where the summary shows it; an app closed before that pays it (with a toast) at the next start
  S.weekDone = S.weekDone || checkWeek();
  go('summary');
}
function streak() {
  let n = 0; const d = new Date();
  if (!((cur.prog.days[dayStr(d)] || 0) >= 60)) d.setDate(d.getDate() - 1);
  while ((cur.prog.days[dayStr(d)] || 0) >= 60) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

/* ------------------------------------------------------------------ router */
let view = 'home', viewArg = null, shownDay = ''; // shownDay: the day the screen was drawn for
function go(v, arg) { view = v; viewArg = arg; if (history.state?.v !== v) history.pushState({ v }, ''); render(); window.scrollTo(0, 0); }
window.addEventListener('popstate', () => {
  if (!$('#modal').classList.contains('hidden')) { closeModal(); history.pushState({ v: view }, ''); return; }
  if (view === 'practice') { if (confirm('Übung beenden?')) finishSession(); else history.pushState({ v: view }, ''); return; }
  if (view === 'topic' && viewArg && String(viewArg).includes('|')) { const pk = cur && cur.packs[String(viewArg).split('|')[0]]; if (pk) { view = 'subject'; viewArg = subjectOf(pk); render(); return; } }
  if (view !== 'home') { view = 'home'; render(); }
});
function render() {
  if (view === 'practice') G.stopTick(); else G.leave();
  if (pendingReload && !busyView()) { location.reload(); return; }
  shownDay = dayStr();
  const app = $('#app'); app.innerHTML = '';
  if (!meta.profiles.length) { add(app, viewWelcome()); return; }
  if (!cur || cur.pid !== meta.active) loadProfile(meta.active);
  // the chosen hero is the profile picture (also on the "Wer lernt?" list, so it lives in meta too)
  const pr = profile(), hero = cur.prog.game && cur.prog.game.hero;
  if (pr && hero && pr.hero !== hero) { pr.hero = hero; saveMeta(); }
  const views = { home: viewHome, subject: viewSubject, practice: viewPractice, summary: viewSummary, profiles: viewProfiles, parent: viewParent, import: viewImport, topic: viewTopic, me: viewMe };
  add(app, (views[view] || viewHome)());
  // a fight page has a sticky stage: focused fields and feedback must scroll in below it (html scroll-padding-top)
  document.documentElement.classList.toggle('fight', view === 'practice' && !!(S && S.game));
}
function modal(content) {
  const m = $('#modal'); m.innerHTML = '';
  const box = el('div', { class: 'sheetbox' }, el('div', { class: 'row' }, el('div', { class: 'spacer' }), el('button', { class: 'btn-ghost', onclick: closeModal }, 'Schließen ✕')), content);
  add(m, box); m.classList.remove('hidden');
  m.onclick = e => { if (e.target === m) closeModal(); };
}
function closeModal() { $('#modal').classList.add('hidden'); $('#modal').innerHTML = ''; }

/* ------------------------------------------------------------------ mini markdown (no HTML injection) */
function inline(text) { const parts = String(text).split('**'); return parts.map((p, i) => (i % 2 ? el('strong', null, p) : p)); }
function md(src) {
  const root = el('div', { class: 'sheet' }); let list = null, table = null, olist = null;
  const flush = () => { list = null; table = null; olist = null; };
  for (const raw of String(src).split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim()) { flush(); continue; }
    if (line.startsWith('## ')) { flush(); add(root, el('h3', null, inline(line.slice(3)))); continue; }
    if (/^\|/.test(line)) {
      if (/^\|[\s|:-]+\|?$/.test(line)) continue;
      const cells = line.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      if (!table) { table = el('table'); add(root, table); add(table, el('tr', null, cells.map(c => el('th', null, inline(c))))); }
      else add(table, el('tr', null, cells.map(c => el('td', null, inline(c)))));
      continue;
    }
    if (line.startsWith('- ')) { if (!list) { flush(); list = el('ul'); add(root, list); } add(list, el('li', null, inline(line.slice(2)))); continue; }
    if (/^\d+\. /.test(line)) { if (!olist) { flush(); olist = el('ol'); add(root, olist); } add(olist, el('li', null, inline(line.replace(/^\d+\. /, '')))); continue; }
    flush(); add(root, el('p', null, inline(line)));
  }
  return root;
}
function showSheet(tid, pk) {
  const t = topicObj(tid, pk);
  const body = el('div', null, el('h2', null, t ? t.title : tid));
  if (t && t.sheet) add(body, md(t.sheet));
  const vocab = allEntries().filter(x => x.item.type === 'vocab' && (!pk || x.pack === pk) && x.item.topics.includes(tid));
  if (vocab.length) {
    add(body, el('h3', null, 'Wortliste'));
    for (const x of vocab) add(body, el('div', { class: 'list-item' },
      el('div', { class: 'spacer' }, el('b', null, x.item.term), x.item.gram ? el('span', { class: 'gram' }, ' ' + x.item.gram) : null, el('div', { class: 'small' }, x.item.meanings.join(', '))),
      statusPill(x.rec)));
  }
  if (!(t && t.sheet) && !vocab.length) add(body, el('p', { class: 'muted' }, 'Kein Merkblatt für dieses Thema.'));
  modal(body);
}
function statusPill(rec) {
  if (!rec || !rec.seen) return el('span', { class: 'pill' }, 'neu');
  if (rec.box >= SAFE) return el('span', { class: 'pill good' }, 'sicher');
  if (rec.last === 'wrong') return el('span', { class: 'pill bad' }, 'üben');
  return el('span', { class: 'pill part' }, `${rec.box}/5`);
}

/* ------------------------------------------------------------------ views: welcome / profiles */
const EMOJI = ['🦊', '🦉', '🐢', '🐬', '🦁', '🐼', '🚀', '⚽', '🎸', '🐉', '🦅', '🐺'];
function profileForm(onSave, initial = {}) {
  let emoji = initial.emoji || EMOJI[meta.profiles.length % EMOJI.length];
  const name = el('input', { type: 'text', placeholder: 'Vorname', value: initial.name || '', maxlength: 20, autocomplete: 'off' });
  const pick = el('div', { class: 'emoji-pick' }, EMOJI.map(e => el('button', { class: e === emoji ? 'sel' : '', onclick: ev => { emoji = e; pick.querySelectorAll('button').forEach(b => b.classList.toggle('sel', b === ev.currentTarget)); } }, e)));
  return el('div', null, el('label', null, 'Name'), name, el('p', null, 'Wähle ein Bild:'), pick,
    el('p'), el('button', { class: 'btn-pri btn-big', onclick: () => { const n = name.value.trim(); if (!n) { toast('Bitte einen Namen eingeben.'); return; } onSave({ name: n, emoji }); } }, initial.name ? 'Speichern' : 'Los geht’s'));
}
function addProfile({ name, emoji }) { const p = { id: uid(), name, emoji }; meta.profiles.push(p); meta.active = p.id; saveMeta(); cur = null; return p; }
function viewWelcome() {
  return el('div', null, el('img', { class: 'logo', src: 'icons/logo.png', alt: 'Lernzeit' }), el('h1', { class: 'center' }, 'Willkommen bei Lernzeit'),
    el('p', { class: 'center muted' }, 'Üben, was in der Schule wirklich drankommt.'),
    el('div', { class: 'card' }, el('h2', null, 'Wer lernt hier?'), profileForm(p => { addProfile(p); go('home'); })),
    el('div', { class: 'card' }, el('p', { class: 'small muted' }, 'Hast du ein Backup? '), el('button', { class: 'btn-sm', onclick: () => restoreBackup() }, 'Backup wiederherstellen')));
}
function viewProfiles() {
  const box = el('div', null, topBack('Wer lernt?'));
  for (const p of meta.profiles) add(box, el('div', { class: 'card row', onclick: () => { meta.active = p.id; saveMeta(); cur = null; go('home'); } },
    avatarEl(p), el('div', { class: 'spacer hello' }, p.name), p.id === meta.active ? el('span', { class: 'pill good' }, 'aktiv') : null));
  add(box, el('button', { class: 'btn-big', onclick: () => withPin(() => modal(el('div', null, el('h2', null, 'Neues Profil'), profileForm(p => { addProfile(p); closeModal(); go('home'); })))) }, '+ Neues Profil'));
  return box;
}
/** round profile picture: the hero's face, or the emoji */
function avatarEl(p, onclick, label) {
  const s = p.hero && G.faceSrc(p.hero);
  return el(onclick ? 'button' : 'div', { class: 'avatar' + (s ? ' pic' : ''), onclick, 'aria-label': label }, s ? el('img', { src: s, alt: '' }) : p.emoji);
}
function topBack(title) { return el('div', { class: 'topbar' }, el('button', { class: 'btn-ghost', onclick: () => go('home') }, '← Zurück'), el('h1', { class: 'spacer', style: 'font-size:1.2rem' }, title)); }

/* ------------------------------------------------------------------ islands (subjects), daily recaps, weekly goals */
const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const isDaily = pk => !!(pk && pk.daily && pk.daily.date);
function dayLabel(date) {
  const n = daysUntil(date);
  if (n === 0) return 'Heute';
  if (n === -1) return 'Gestern';
  const [y, m, d] = date.split('-').map(Number);
  return `${WD[new Date(y, m - 1, d).getDay()]} ${pad(d)}.${pad(m)}.`;
}
// islands that fit a school subject; any other subject gets a free one. The choice is kept per profile.
const ISLAND_PREF = {
  Latein: ['ruinen', 'sand'], Deutsch: ['wasserfall', 'bauernhof'], Englisch: ['ziegelhaus', 'efeu'], Mathe: ['kristall', 'smaragd'],
  Mathematik: ['kristall', 'smaragd'], Sachkunde: ['obstgarten', 'teich'], HSU: ['obstgarten', 'teich'], Biologie: ['teich', 'see'],
  'Natur und Technik': ['teich', 'see'], NuT: ['teich', 'see'], Geschichte: ['sand', 'ruinen'], Erdkunde: ['vulkan', 'feuerberg'],
  Geographie: ['vulkan', 'feuerberg'], Physik: ['lava', 'krater'], Chemie: ['krater', 'lava'], Musik: ['blumen', 'lila'],
  Kunst: ['lila', 'blumen'], Religion: ['efeu', 'rosa'], Ethik: ['efeu', 'rosa'], Sport: ['wiese', 'see'], Informatik: ['planet', 'kristall'],
  Französisch: ['rosa', 'obstgarten'], Sonstiges: ['gold', 'koralle'],
};
function islandOf(subj) {
  const list = G.islandList(); if (!list.length) return null;
  const map = cur.prog.isl, find = id => list.find(i => i.id === id);
  if (map[subj] && find(map[subj])) return find(map[subj]);
  const used = new Set(Object.entries(map).filter(([k]) => k !== subj).map(([, id]) => id));
  const pref = (ISLAND_PREF[subj] || []).map(find).filter(i => i && !used.has(i.id));
  let h = 0; for (const ch of subj) h = (h * 31 + ch.codePointAt(0)) >>> 0;
  const free = list.filter(i => !used.has(i.id));
  const pick = pref[0] || (free.length ? free[h % free.length] : list[h % list.length]);
  map[subj] = pick.id; saveProg();
  return pick;
}
function islandPic(subj, cls) { const i = islandOf(subj); return i ? el('img', { class: 'island ' + (cls || ''), src: i.img, alt: '' }) : el('div', { class: 'ico ' + (cls || '') }, iconOf(subj)); }
function starsEl(n) { return el('span', { class: 'stars', 'aria-label': `${n} von 3 Sternen` }, '★'.repeat(n), el('i', null, '☆'.repeat(3 - n))); }
/** one row of the recap timeline: date, title, stars (or new), tap = fight */
function dayRow(pk, ents, withSubject) {
  const items = ents.filter(x => x.pack === pk && !x.item.more), stars = cur.prog.dayStars[pk.id] || 0;
  const seen = items.filter(x => x.rec && x.rec.seen).length;
  return el('button', { class: 'day ' + (stars ? 'done' : seen ? 'half' : 'new'), onclick: () => startSession('day', pk.id) },
    el('span', { class: 'dot' }), withSubject ? islandPic(subjectOf(pk), 'mini') : null,
    el('div', { class: 'spacer' }, el('div', { class: 'small muted' }, [dayLabel(pk.daily.date), withSubject ? subjectOf(pk) : null, `${items.length} ${items.length === 1 ? 'Aufgabe' : 'Aufgaben'}`].filter(Boolean).join(' · ')),
      el('b', null, pk.daily.title || pk.title)),
    stars ? starsEl(stars) : el('span', { class: 'pill ' + (seen ? 'part' : 'bad') }, seen ? 'angefangen' : 'neu'),
    el('span', { class: 'go' }, stars ? '↻' : cur.prog.settings.play !== 'ruhig' ? '⚔️' : '▶'));
}
/** recaps of the last week that have no stars yet, newest first */
function openDays() {
  return Object.values(cur.packs).filter(pk => isDaily(pk) && !cur.prog.dayStars[pk.id] && daysUntil(pk.daily.date) >= -6 && daysUntil(pk.daily.date) <= 0)
    .sort((a, b) => b.daily.date.localeCompare(a.daily.date));
}
function weekStart(off = 0) { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7 + 7 * off); return d; }
function weekStats(off = 0) {
  const ws = weekStart(off), we = new Date(ws); we.setDate(we.getDate() + 7);
  let secs = 0, days = 0;
  for (const d = new Date(ws); d < we; d.setDate(d.getDate() + 1)) { const x = cur.prog.days[dayStr(d)] || 0; secs += x; if (x >= 300) days++; }
  const ss = cur.prog.sessions.filter(x => x.at >= ws.getTime() && x.at < we.getTime());
  // wins: bosses beaten plus calm rounds played to the end, so a mode switch in mid-week neither loses nor doubles anything
  // (version 1.1 saved no "full": its calm rounds count when they had answers)
  return { key: dayStr(ws), ws, we, mins: Math.round(secs / 60), days, wins: ss.filter(x => x.game ? !!x.game.won : 'full' in x ? !!x.full : x.n > 0).length };
}
/** weekly goals of week `off` (0 = this week): practise on 5 days, beat last week's minutes, 3 wins (bosses beaten or calm
    rounds to the end; the label follows the mode), all recaps of the week */
function weekGoals(off = 0) {
  const now = weekStats(off), last = weekStats(off - 1);
  const minGoal = Math.min(150, Math.max(45, Math.ceil(last.mins * 11 / 50) * 5)); // +10 %, in steps of 5 (whole numbers: no rounding slip)
  const goals = [
    { icon: '📅', text: 'An 5 Tagen mindestens 5 Minuten üben', have: now.days, need: 5 },
    { icon: '⏱️', text: `${minGoal} Minuten lernen`, sub: last.mins ? `Letzte Woche: ${last.mins} ${last.mins === 1 ? 'Minute' : 'Minuten'} – schaffst du mehr?` : null, have: now.mins, need: minGoal },
    cur.prog.settings.play !== 'ruhig' ? { icon: '👑', text: '3 Bosse besiegen', have: now.wins, need: 3 } : { icon: '🏁', text: '3 Übungen bis zum Ende schaffen', have: now.wins, need: 3 },
  ];
  const recaps = Object.values(cur.packs).filter(pk => isDaily(pk) && examTs(pk.daily.date) >= now.ws.getTime() && examTs(pk.daily.date) < now.we.getTime());
  // a past week counts only the recaps finished by its Sunday: one played later is practice, not a late cup
  const done = pk => cur.prog.dayStars[pk.id] && (off >= 0 || ((cur.prog.dayAt || {})[pk.id] || 0) < now.we.getTime());
  if (recaps.length) goals.push({ icon: '🏝️', text: 'Alle Tagesarbeiten dieser Woche', have: recaps.filter(done).length, need: recaps.length });
  return { goals, now, last, done: goals.every(x => x.have >= x.need) };
}
/** all weekly goals reached: once per week a cup and 10 crystals. Every week since the last check is settled, so a week
    finished in a session that was never closed (app swiped away on Sunday evening) is paid at the next start, also after
    a long break. The first check covers only its own week: weeks before version 1.2 had no weekly goals.
    Returns { keys: the weeks paid just now, now: this week's key } or null. */
function checkWeek() {
  const g = G.gs(), now = dayStr(weekStart(0)), paid = [];
  const gap = g.weekSeen ? Math.round((weekStart(0) - examTs(g.weekSeen)) / (7 * DAY)) : 0;
  const back = Number.isFinite(gap) ? Math.min(60, Math.max(0, gap)) : 0;
  for (let off = -back; off <= 0; off++) {
    const w = weekGoals(off);
    if (!w.done || g.weeks[w.now.key]) continue;
    g.weeks[w.now.key] = 1; g.crystals += 10; paid.push(w.now.key);
  }
  const moved = g.weekSeen !== now; g.weekSeen = now;
  if (paid.length || moved) saveProg();
  return paid.length ? { keys: paid, now } : null;
}
/** what paid weeks say (checkWeek's answer): which week, and the crystals of all of them */
function weekWin(res) {
  const n = res.keys.length, k = res.keys[0], thisWeek = res.keys.includes(res.now);
  const title = n > 1 ? `${n} Wochen mit allen Wochenzielen geschafft!` : thisWeek ? 'Alle Wochenziele geschafft!'
    : k === dayStr(weekStart(-1)) ? 'Du hast letzte Woche alle Wochenziele geschafft!' : `Du hast in der Woche vom ${fmtDate(k)} alle Wochenziele geschafft!`;
  return { title: '🏆 ' + title, gems: `+${10 * n} 💎`, thisWeek, where: thisWeek ? 'schau in dein Profil.' : n > 1 ? 'die Pokale sind in deinem Profil.' : 'der Pokal ist in deinem Profil.' };
}
function records() {
  const days = cur.prog.days, ds = Object.keys(days).filter(k => days[k] >= 60).sort();
  let best = 0, run = 0, prev = null;
  for (const k of ds) { const t = examTs(k); run = prev != null && Math.round((t - prev) / DAY) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = t; }
  return {
    streak: best,
    right: Object.values(cur.prog.items).reduce((a, r) => a + (r.right || 0), 0) + (cur.prog.rightArch || 0), // archived recaps keep their count
    mins: Math.round(Object.values(days).reduce((a, x) => a + x, 0) / 60),
    stars: Object.values(cur.prog.dayStars).reduce((a, x) => a + x, 0),
  };
}

/* ------------------------------------------------------------------ view: home */
const SUBJECT_ICON = { Latein: '🏛️', Deutsch: '✏️', Englisch: '💂', Mathe: '➗', Sachkunde: '🌱', Sonstiges: '📚' };
const iconOf = subj => SUBJECT_ICON[subj] || '📘';
function whenText(ex) { return !ex.date ? 'Datum noch offen' : ex.left === 0 ? 'heute!' : ex.left === 1 ? 'morgen' : `in ${ex.left} Tagen`; }
function upcomingExams(packs) { return packs.map(pk => ({ pk, ex: activeExam(pk) })).filter(o => o.ex).sort((a, b) => (a.ex.date ? examTs(a.ex.date) : 9e15) - (b.ex.date ? examTs(b.ex.date) : 9e15)); }
function focusEntries(pk) { return allEntries().filter(x => x.pack === pk && !x.item.more && inFocus(x)); }
function viewHome() {
  const p = profile(), now = Date.now(), base = allEntries().filter(x => !x.item.more);
  const due = base.filter(x => x.rec && x.rec.seen && x.rec.due <= now).length;
  const today = Math.round((cur.prog.days[dayStr()] || 0) / 60);
  const st = cur.prog.settings, kampf = st.play !== 'ruhig';
  const box = el('div', null,
    el('div', { class: 'topbar' }, avatarEl(p, () => go('me'), 'Mein Profil'),
      el('div', { class: 'spacer hello' }, 'Hallo ' + p.name + '!'),
      el('button', { class: 'btn-ghost', onclick: () => withPin(() => go('parent')), 'aria-label': 'Eltern' }, '⚙︎ Eltern')));
  if (!Object.keys(cur.packs).length && !(cur.prog.dayArchive || []).length) {
    add(box, el('div', { class: 'card center' }, el('div', { class: 'big-emoji' }, '📦'), el('h2', null, 'Noch kein Lernpaket'),
      el('p', { class: 'muted' }, 'Mama oder Papa importieren ein Paket mit dem Stoff aus der Schule.'),
      el('button', { class: 'btn-pri', onclick: () => withPin(() => go('import')) }, 'Paket importieren')));
    return box;
  }
  const pts = G.pointsOpen();
  add(box, el('div', { class: 'stats three' },
    el('div', { class: 'stat' }, el('b', null, '🔥 ' + streak()), el('span', { class: 'small muted' }, 'Tage in Folge')),
    el('div', { class: 'stat' }, el('b', null, `${today}/15`), el('span', { class: 'small muted' }, 'Minuten heute')),
    el('div', { class: 'stat' }, el('b', null, '🪙 ' + pts), el('span', { class: 'small muted' }, 'Punkte'))));
  add(box, el('p'), el('button', { class: 'btn-pri btn-big today', onclick: () => startSession('today') }, kampf ? '⚔️ Heute dran' : 'Heute dran', due ? el('span', { class: 'badge' }, due + ' fällig') : null));
  const seg = el('div', { class: 'seg mode' },
    el('button', { class: kampf ? 'sel' : '', onclick: () => { st.play = 'kampf'; saveProg(); render(); } }, '⚔️ Kampf'),
    el('button', { class: kampf ? '' : 'sel', onclick: () => { st.play = 'ruhig'; saveProg(); render(); } }, '📝 Ruhig'));
  const heroBtn = kampf ? el('button', { class: 'btn-ghost btn-sm', onclick: () => G.heroPicker(() => render()) }, G.gs().hero ? 'Held: ' + ((G.heroList().find(h => h.id === G.gs().hero) || {}).name || '?') : 'Held wählen') : null;
  add(box, el('div', { class: 'row' }, seg, el('span', { class: 'spacer' }), heroBtn));
  const ents = allEntries(), todo = openDays();
  if (todo.length) add(box, el('h2', null, '📅 Tagesarbeit'), el('div', { class: 'card daylist' }, todo.slice(0, 4).map(pk => dayRow(pk, ents, true)),
    todo.length > 4 ? el('p', { class: 'small muted' }, `… und ${todo.length - 4} mehr auf den Inseln`) : null));
  add(box, el('h2', null, 'Deine Inseln'));
  for (const subj of subjects()) {
    const packs = packsOf(subj), items = base.filter(x => subjectOf(x.pack) === subj);
    const next = upcomingExams(packs)[0];
    const dueN = items.filter(x => x.rec && x.rec.seen && x.rec.due <= now).length;
    const newN = items.filter(x => !(x.rec && x.rec.seen) && !isDaily(x.pack)).length;
    const mist = ents.filter(x => subjectOf(x.pack) === subj && inMistake(x)).length;
    const days = packs.filter(pk => isDaily(pk) && !cur.prog.dayStars[pk.id]).length;
    const fitList = next ? focusEntries(next.pk) : items;
    const fit = fitPct(fitList);
    const archN = packs.length ? 0 : (cur.prog.dayArchive || []).filter(a => a.s === subj).length; // only archived days left
    const pill = next ? el('span', { class: 'pill ' + (next.ex.left != null && next.ex.left <= 3 ? 'bad' : 'part') }, whenText(next.ex))
      : days ? el('span', { class: 'pill part' }, '📅 ' + days + ' offen') : packs.some(pk => !isDaily(pk)) ? el('span', { class: 'pill' }, 'Grundwissen') : archN ? el('span', { class: 'pill' }, 'archiviert') : null;
    add(box, el('button', { class: 'card subject', onclick: () => go('subject', subj) },
      islandPic(subj),
      el('div', { class: 'spacer' },
        el('div', { class: 'row' }, el('b', { class: 'spacer' }, subj), pill),
        archN ? null : el('div', { class: 'row fitrow' }, el('span', { class: 'small muted' }, next ? 'Test-Fit' : 'Sicher'), el('div', { class: 'bar spacer' }, el('div', { style: `width:${fit}%` })), el('b', { class: 'small' }, fit + '%')),
        el('div', { class: 'small muted' }, archN ? `${archN} ${archN === 1 ? 'Tag' : 'Tage'} im Archiv` : [next ? next.ex.title : null, days ? days + (days === 1 ? ' Tagesarbeit' : ' Tagesarbeiten') : null, dueN ? dueN + ' fällig' : null, newN ? newN + ' neu' : null, mist ? mist + ' Fehler offen' : null].filter(Boolean).join(' · ') || 'Alles erledigt 👍'))));
  }
  // the profile: level, crystals and this week's goals at a glance
  // the app always starts here: pay a week finished in a session that was never closed
  const paidWeek = checkWeek();
  if (paidWeek) { const w = weekWin(paidWeek); setTimeout(() => toast(`${w.title} ${w.gems}` + (w.thisWeek ? ' – ' + w.where : ''), 4000), 300); }
  const w = weekGoals(), g = G.gs(), ok = w.goals.filter(x => x.have >= x.need).length;
  add(box, el('button', { class: 'card me-teaser', onclick: () => go('me') }, avatarEl(p),
    el('div', { class: 'spacer' }, el('b', null, kampf ? `Level ${G.heroLevel(g.xp)} · ${g.crystals} 💎` : 'Mein Profil'),
      el('div', { class: 'small muted' }, `Wochenziele: ${ok} von ${w.goals.length} geschafft`), el('div', { class: 'bar' }, el('div', { style: `width:${Math.round(100 * ok / w.goals.length)}%` }))),
    el('span', { class: 'go' }, '›')));
  return box;
}
/** topic rows of a pack. onlyExam: only the sections of the open test; others: only the sections outside it */
function topicRows(pk, onlyExam, others) {
  const ts = topicStats(pk), ex = activeExam(pk) && pk.exam;
  const share = {};
  if (onlyExam && ex) for (const x of allEntries()) if (x.pack === pk && !x.item.more) for (const t of x.item.topics) { const o = share[t] || (share[t] = { n: 0, f: 0 }); o.n++; if (inFocus(x)) o.f++; }
  const rows = [];
  for (const t of pk.topics || []) {
    const s = ts[t.id]; if (!s) continue;
    if (onlyExam && ex) { const isEx = (ex.topics || []).includes(t.id) || (share[t.id] && share[t.id].f / share[t.id].n >= 0.5); if (others ? isEx : !isEx) continue; }
    const pct = Math.round(100 * s.fit / s.n);
    const pill = !s.seen ? el('span', { class: 'pill' }, 'neu') : s.conf >= 0.8 ? el('span', { class: 'pill good' }, 'sicher') : s.wrong ? el('span', { class: 'pill bad' }, 'üben!') : el('span', { class: 'pill part' }, pct + '%');
    rows.push(el('div', { class: 'topic', onclick: () => go('topic', pk.id + '|' + t.id) },
      el('div', { class: 'name' }, t.title, el('div', { class: 'small muted' }, `${s.n} ${s.n === 1 ? 'Aufgabe' : 'Aufgaben'}${s.due ? ' · ' + s.due + ' fällig' : ''}`)),
      el('div', { class: 'bar' }, el('div', { style: `width:${pct}%` })), pill));
  }
  return rows;
}
function viewSubject() {
  const subj = viewArg, packs = packsOf(subj);
  const arch = (cur.prog.dayArchive || []).filter(a => a.s === subj).sort((a, b) => b.d.localeCompare(a.d));
  if (!packs.length && !arch.length) { setTimeout(() => go('home')); return el('div'); }
  const box = el('div', null, topBack('Insel ' + subj));
  const isl = islandOf(subj);
  if (isl) add(box, el('div', { class: 'isle-head' }, el('img', { class: 'island big', src: isl.img, alt: '' })));
  // daily recaps: one fight per school day, newest first; the archive keeps old ones as a line
  const ents = allEntries(), days = packs.filter(isDaily).sort((a, b) => b.daily.date.localeCompare(a.daily.date));
  if (days.length || arch.length) {
    const tl = el('div', { class: 'card daylist timeline' }, el('h3', null, '📅 Tagesarbeit'),
      el('p', { class: 'small muted' }, `Was ihr in der Schule gemacht habt: ${cur.prog.settings.play !== 'ruhig' ? 'ein Kampf' : 'eine Übung'} pro Tag. Drei Sterne, wenn alles sitzt!`));
    const older = el('div', { class: days.length ? 'hidden' : '' }), SHOW = 6; // only archived days: show them open
    days.forEach((pk, i) => add(i < SHOW ? tl : older, dayRow(pk, ents)));
    for (const a of arch) add(older, el('div', { class: 'day arch' }, el('span', { class: 'dot' }),
      el('div', { class: 'spacer' }, el('div', { class: 'small muted' }, dayLabel(a.d) + ' · archiviert'), el('b', null, a.t)), a.st ? starsEl(a.st) : null));
    const nOld = Math.max(0, days.length - SHOW) + arch.length;
    if (!days.length) add(tl, older);
    else if (nOld) add(tl, el('button', { class: 'btn-ghost', onclick: e => { older.classList.toggle('hidden'); e.currentTarget.textContent = (older.classList.contains('hidden') ? '▸ ' : '▾ ') + `Ältere Tage (${nOld})`; } }, `▸ Ältere Tage (${nOld})`), older);
    add(box, tl);
  }
  if (!packs.length) return box; // only archived days left: nothing to practise here
  const upcoming = upcomingExams(packs);
  for (const { pk, ex } of upcoming) {
    const focus = focusEntries(pk), fit = fitPct(focus);
    add(box, el('div', { class: 'card exam' }, el('div', { class: 'muted small' }, ex.title + ' · ' + pk.title), el('b', { class: 'big' }, whenText(ex)),
      ex.date ? el('div', { class: 'small muted' }, fmtDate(ex.date)) : null,
      el('div', { class: 'row fitrow' }, el('span', { class: 'small' }, 'Test-Fit'), el('div', { class: 'bar spacer' }, el('div', { style: `width:${fit}%` })), el('b', null, fit + '%')),
      el('p', { class: 'small' }, `${focus.filter(isFit).length} von ${focus.length} Aufgaben sitzen (zuletzt richtig, mindestens 2× geübt).`),
      el('button', { class: 'btn-big light', onclick: () => startSession('pack', pk.id) }, (cur.prog.settings.play !== 'ruhig' ? '⚔️ ' : '') + 'Für den Test üben')));
    const rows = topicRows(pk, true);
    if (rows.length) add(box, el('h3', null, 'Abschnitte für den Test'), el('div', { class: 'card' }, rows));
    const other = topicRows(pk, true, true); // the rest of the pack stays reachable
    if (other.length) {
      const label = 'Weitere Abschnitte' + (upcoming.length > 1 ? ' – ' + pk.title : '');
      const c = el('div', { class: 'card hidden' }, other);
      add(box, el('button', { class: 'btn-ghost', onclick: e => { c.classList.toggle('hidden'); e.currentTarget.textContent = (c.classList.contains('hidden') ? '▸ ' : '▾ ') + label; } }, '▸ ' + label), c);
    }
  }
  const basics = packs.filter(pk => !pk.exam && !isDaily(pk));
  if (basics.length) add(box, el('h2', null, 'Grundwissen'));
  for (const pk of basics) {
    const items = allEntries().filter(x => x.pack === pk && !x.item.more), fit = fitPct(items);
    add(box, el('div', { class: 'card' }, el('b', null, pk.title),
      el('div', { class: 'row fitrow' }, el('span', { class: 'small muted' }, 'Sicher'), el('div', { class: 'bar spacer' }, el('div', { style: `width:${fit}%` })), el('b', { class: 'small' }, fit + '%')),
      el('button', { class: 'btn-pri', onclick: () => startSession('pack', pk.id) }, (cur.prog.settings.play !== 'ruhig' ? '⚔️ ' : '') + 'Üben'),
      el('div', { class: 'topics' }, topicRows(pk, false))));
  }
  // mistakes
  const mist = allEntries().filter(x => subjectOf(x.pack) === subj && inMistake(x)).length;
  const types = fehlerStats(subj);
  const fc = el('div', { class: 'card fehler' }, el('h3', null, '🎯 Meine Fehler besiegen'),
    el('p', { class: 'small' }, mist === 1 ? '1 Aufgabe hast du zuletzt falsch gemacht. Wenn du sie zweimal hintereinander schaffst, ist sie besiegt.'
      : mist ? `${mist} Aufgaben hast du zuletzt falsch gemacht. Wenn du sie zweimal hintereinander schaffst, sind sie besiegt.`
      : types.length ? 'Gerade keine offenen Fehler. Trainiere trotzdem deine Fehler-Typen.' : 'Gerade keine offenen Fehler – super!'));
  if (types.length) add(fc, el('div', { class: 'small muted' }, 'Deine Fehler-Typen (tippen für die Regel):'),
    el('div', { class: 'row wrap types' }, types.slice(0, 6).map(t => el('button', { class: 'btn-sm ftype', onclick: () => showFehler(subj, t) }, t.f.title || t.id, t.open ? el('span', { class: 'badge' }, t.open) : null, t.tests ? el('span', { class: 'badge test' }, t.tests + '× Test') : null))));
  add(fc, el('button', { class: 'btn-pri btn-big', disabled: !mist && !types.length, onclick: () => startSession('mistakes', subj) }, 'Fehler besiegen' + (mist ? ` (${mist})` : '')));
  add(box, fc);
  // more
  const more = allEntries().filter(x => subjectOf(x.pack) === subj && x.item.more);
  const doneM = more.filter(x => x.rec && x.rec.right > 0).length;
  add(box, el('div', { class: 'card more' }, el('h3', null, '🚀 Gib mir mehr'),
    more.length ? el('p', { class: 'small' }, `Extra-Aufgaben zum Weiterdenken: ${doneM} von ${more.length} geschafft. Im Kampf-Modus sind sie die Bosse.`) : el('p', { class: 'small muted' }, 'Für dieses Fach gibt es noch keine Extra-Aufgaben.'),
    more.length ? el('button', { class: 'btn-big', onclick: () => startSession('more', subj) }, 'Gib mir mehr') : null));
  const past = packs.filter(pk => pk.exam && !activeExam(pk));
  if (past.length) {
    const list = el('div', { class: 'card hidden' }, past.map(pk => el('div', { class: 'list-item' },
      el('div', { class: 'spacer' }, el('b', null, pk.exam.title || pk.title), el('div', { class: 'small muted' }, `${fmtDate(examDateOf(pk))} · ${pk.title} · Test-Fit ${fitPct(focusEntries(pk))}%`)),
      el('button', { class: 'btn-sm', onclick: () => startSession('pack', pk.id) }, 'Üben'))));
    add(box, el('button', { class: 'btn-ghost', onclick: e => { list.classList.toggle('hidden'); e.currentTarget.textContent = (list.classList.contains('hidden') ? '▸ ' : '▾ ') + `Frühere Tests (${past.length})`; } }, `▸ Frühere Tests (${past.length})`), list);
  }
  return box;
}
function showFehler(subj, t) {
  const f = t.f || {};
  const body = el('div', null, el('h2', null, f.title || t.id));
  if (f.rule) add(body, md(f.rule));
  if (f.examples && f.examples.length) add(body, el('p', { class: 'small muted' }, t.tests ? 'Beispiele aus deinen Tests:' : 'Beispiele:'),
    el('div', { class: 'ex' }, f.examples.slice(0, 3).map(x => typeof x === 'string' ? el('div', null, '• ' + x) : el('div', null, el('s', { class: 'muted' }, x.wrong), ' → ', el('b', null, x.right)))));
  add(body, el('p', { class: 'small muted' }, [t.open ? `${t.open}× gerade offen` : null, t.tests ? `${t.tests}× in echten Tests` : null].filter(Boolean).join(' · ')));
  add(body, el('button', { class: 'btn-pri btn-big', onclick: () => { closeModal(); startSession('fehlerart', subj + '|' + t.id); } }, 'Genau das trainieren'));
  modal(body);
}
function viewTopic() {
  const arg = String(viewArg), [pid, tid] = arg.includes('|') ? arg.split('|') : [null, arg];
  const pk = pid ? cur.packs[pid] : null;
  const ts = topicStats(pk)[tid] || { n: 0, conf: 0, safe: 0, seen: 0, fit: 0 };
  const t = topicObj(tid, pk);
  const bar = el('div', { class: 'topbar' }, el('button', { class: 'btn-ghost', onclick: () => pk ? go('subject', subjectOf(pk)) : go('home') }, '← Zurück'), el('h1', { class: 'spacer', style: 'font-size:1.2rem' }, t ? t.title : tid));
  return el('div', null, bar,
    el('div', { class: 'card' }, el('p', null, `${ts.n} ${ts.n === 1 ? 'Aufgabe' : 'Aufgaben'} · ${ts.seen} geübt · ${ts.fit} sitzen · ${ts.safe} ganz sicher`), el('div', { class: 'bar' }, el('div', { style: `width:${ts.n ? Math.round(100 * ts.fit / ts.n) : 0}%` }))),
    el('button', { class: 'btn-pri btn-big', onclick: () => startSession('topic', arg) }, (cur.prog.settings.play !== 'ruhig' ? '⚔️ ' : '') + 'Dieses Thema üben'), el('p'),
    el('button', { class: 'btn-big', onclick: () => showSheet(tid, pk) }, (t && t.sheet) ? 'Merkblatt ansehen' : 'Wortliste ansehen'));
}

/* ------------------------------------------------------------------ view: my profile (hero, goals, records, shop) */
function viewMe() {
  const p = profile(), g = G.gs(), kampf = cur.prog.settings.play !== 'ruhig';
  const hero = G.heroList().find(h => h.id === g.hero), lv = G.heroLevel(g.xp), xpIn = g.xp % 300;
  const box = el('div', null, topBack('Mein Profil'));
  add(box, el('div', { class: 'card me' },
    el('div', { class: 'row' }, avatarEl(Object.assign({}, p, { hero: g.hero })),
      el('div', { class: 'spacer' }, el('div', { class: 'hello' }, p.name), el('div', { class: 'small muted' }, hero ? 'Dein Held: ' + hero.name : 'Noch kein Held gewählt')),
      el('button', { class: 'btn-pri btn-sm', onclick: () => G.heroPicker(() => render()) }, hero ? 'Held wechseln' : 'Held wählen')),
    el('div', { class: 'row fitrow' }, el('b', null, 'Level ' + lv), el('div', { class: 'bar spacer xp' }, el('div', { style: `width:${Math.round(100 * xpIn / 300)}%` })), el('span', { class: 'small muted' }, `${xpIn}/300 ⭐`)),
    el('p', { class: 'small muted' }, `Noch ${300 - xpIn} Erfahrung bis Level ${lv + 1}. Erfahrung gibt es für richtige Antworten, schnelle Treffer und Bosse.`)));
  // weekly goals (the reward is given once per week)
  const fresh = checkWeek(), w = weekGoals(), won = !!g.weeks[w.now.key], cups = Object.keys(g.weeks).length;
  const wc = el('div', { class: 'card goals' }, el('div', { class: 'row' }, el('h3', { class: 'spacer' }, '🎯 Wochenziele'), el('span', { class: 'small muted' }, 'bis Sonntag')));
  for (const x of w.goals) add(wc, el('div', { class: 'goal' + (x.have >= x.need ? ' ok' : '') },
    el('div', { class: 'row' }, el('span', null, x.have >= x.need ? '✅' : x.icon), el('span', { class: 'spacer' }, x.text), el('b', { class: 'small' }, `${Math.min(x.have, x.need)}/${x.need}`)),
    el('div', { class: 'bar' }, el('div', { style: `width:${Math.round(100 * Math.min(1, x.have / x.need))}%` })),
    x.sub ? el('div', { class: 'small muted' }, x.sub) : null));
  const cupImg = G.lootImg('pokal');
  add(wc, el('div', { class: 'row cup' }, cupImg ? el('img', { src: cupImg, alt: '' }) : el('span', { class: 'big-emoji' }, '🏆'),
    el('p', { class: 'small spacer' }, won ? 'Alle Wochenziele geschafft – der Wochen-Pokal und 10 💎 sind deine!' : 'Schaffst du alle Ziele bis Sonntag? Dann gibt es den Wochen-Pokal und 10 💎.',
      cups ? el('b', null, ` Deine Pokale: ${cups}`) : null)));
  if (fresh) { const fw = weekWin(fresh); toast(`${fw.title} ${fw.gems}`, 3500); G.sfx('win'); }
  add(box, wc);
  // records: only against yourself
  const r = records(), tile = (ico, n, label) => el('div', { class: 'stat' }, el('b', null, ico + ' ' + n), el('span', { class: 'small muted' }, label));
  add(box, el('h2', null, '📈 Deine Rekorde'), el('div', { class: 'stats three recs' },
    tile('🔥', r.streak, 'Tage am Stück'), tile('⚡', g.bestCombo, 'beste Combo'), tile('👑', g.bosses, 'Bosse besiegt'),
    tile('✅', r.right, 'richtige Antworten'), tile('⏱️', r.mins, 'Minuten gelernt'), tile('⭐', r.stars, 'Sterne (Tagesarbeit)')));
  if (kampf) add(box, shopCard(), G.trophyCard());
  add(box, el('p'), el('button', { class: 'btn-big', onclick: () => go('profiles') }, 'Profil wechseln'));
  return box;
}
/** crystals from loot buy helpers for the fight */
function shopCard() {
  const g = G.gs();
  const c = el('div', { class: 'card shop' }, el('div', { class: 'row' }, el('h3', { class: 'spacer' }, '💎 Schatzkammer'), el('b', { class: 'gems' }, g.crystals + ' 💎')),
    el('p', { class: 'small muted' }, 'Besiegte Gegner lassen manchmal Beute fallen – tippe sie an! Hier tauschst du Kristalle gegen Hilfen für den Kampf.'));
  for (const [k, price] of G.SHOP) {
    const it = G.FOOD[k] || G.JOKER[k], can = g.crystals >= price && g.inv[k] < G.MAX_INV;
    add(c, el('div', { class: 'list-item' }, el('span', { class: 'bagi' }, G.invLabel(k, '')),
      el('div', { class: 'spacer' }, el('b', null, it.name), el('div', { class: 'small muted' }, it.tip || `+${it.hp} % Leben im Kampf`), el('div', { class: 'small' }, `In der Tasche: ${g.inv[k]} von ${G.MAX_INV}`)),
      el('button', { class: 'btn-sm' + (can ? ' btn-pri' : ''), onclick: () => { if (G.buy(k)) { toast('Gekauft: ' + it.name); render(); } } }, price + ' 💎')));
  }
  return c;
}

/* ------------------------------------------------------------------ view: practice */
function viewPractice() {
  window.scrollTo(0, 0); // every new question starts at the top (Weiter, Später and restart only re-render)
  if (S && S.game && S.i >= S.queue.length && G.canBoss(S)) G.toBoss(S);
  if (!S || S.i >= S.queue.length) { if (S && S.game && S.game.phase === 'boss' && !S.game.won) S.game.fled = true; setTimeout(finishSession); return el('div'); }
  const q = S.queue[S.i], entry = entryByKey(q.key);
  if (!entry) { S.queue.splice(S.i, 1); return viewPractice(); }
  const total = S.queue.length;
  const quit = el('button', { class: 'btn-ghost', onclick: () => { if (confirm('Übung beenden?')) finishSession(); }, 'aria-label': 'Beenden' }, '✕');
  const wrap = el('div', null, S.game
    ? el('div', { class: 'pbar game' }, quit, el('b', { class: 'spacer' }, `Level ${S.game.level} · ${S.game.stage.name}`),
      el('button', { class: 'btn-ghost', 'aria-label': 'Ton an oder aus', onclick: e => { const m = !G.muted(); localStorage.setItem('lz.mute', m ? '1' : '0'); e.currentTarget.textContent = m ? '🔇' : '🔊'; } }, G.muted() ? '🔇' : '🔊'))
    : el('div', { class: 'pbar' }, quit,
      el('div', { class: 'bar' }, el('div', { style: `width:${Math.round(100 * S.i / total)}%` })), el('span', { class: 'small muted' }, `${S.i + 1}/${total}`)));
  if (S.game) add(wrap, G.stage(S, entry, q));
  const card = el('div', { class: 'card pop' });
  const footer = el('div', { class: 'footer' }, el('div', { class: 'inner' }));
  const fbBox = el('div');
  add(wrap, card, fbBox, footer);
  S.itemStart = Date.now();
  const ctx = {
    entry, q, card, footer: footer.firstChild, fb: fbBox,
    lang: entry.item.lang || entry.pack.lang || 'de',
    strict: entry.item.strict != null ? entry.item.strict : entry.pack.spelling === 'strict',
    eq: cur.eq[entry.pack.id],
    done: (result, info) => onDone(ctx, result, info || {}),
  };
  const r = RENDER[entry.item.type];
  r(ctx);
  if (S.game) {
    G.onQuestion(S, ctx);
    // boss intro: answering waits until the boss is on the stage (a tap during the VS splash would play the moves under it)
    const w = (S.game.introEnd || 0) - Date.now();
    if (w > 0) { card.inert = ctx.footer.inert = true; setTimeout(() => { card.inert = ctx.footer.inert = false; }, w); }
  }
  // in the fight the new enemy walks in on the big stage first; the keyboard (slim stage) comes after
  setTimeout(() => { const f = card.querySelector('input,textarea'); if (f && f.isConnected && !f.disabled && !isField(document.activeElement)) focusField(f); }, S.game ? (S.game.introMs || 650) : 60);
  return wrap;
}
/** focus a field and keep it clear of the fixed footer and the sticky stage (html scroll-padding) */
function focusField(f) { f.focus({ preventScroll: true }); f.scrollIntoView({ block: 'nearest' }); }
/* The soft keyboard shrinks the page (interactive-widget=resizes-content). While a text field has focus on a
   short page, html.kb turns the fight stage into a slim bar, so the task stays readable; the moves wait until
   the keyboard is gone (G.onAnswer). */
const KB_H = 560;
const isField = a => !!(a && a.matches && a.matches('#app input[type=text], #app textarea'));
let kbOffAt = 0;
function kbUpdate() {
  const root = document.documentElement, on = isField(document.activeElement) && window.innerHeight < KB_H;
  if (!on && root.classList.contains('kb')) kbOffAt = Date.now();
  root.classList.toggle('kb', on);
}
/** the keyboard was just put away and may still be sliding down */
const kbClosing = () => Date.now() - kbOffAt < 900;
document.addEventListener('focusin', kbUpdate);
document.addEventListener('focusout', () => setTimeout(kbUpdate, 0));
window.addEventListener('resize', () => { kbUpdate(); const a = document.activeElement; if (a && a.matches('#app input, #app textarea')) a.scrollIntoView({ block: 'nearest' }); });
function setFooter(ctx, buttons) { ctx.footer.innerHTML = ''; add(ctx.footer, ...buttons); }
function primaryBtn(label, fn, disabled) { return el('button', { class: 'btn-pri btn-big', onclick: fn, disabled }, label); }
function hintBtn(ctx) {
  const h = ctx.entry.item.hint; if (!h) return null;
  return el('button', { onclick: e => { ctx.hinted = true; e.currentTarget.disabled = true; add(ctx.card, el('div', { class: 'hint' }, '💡 ', h)); } }, '💡 Tipp');
}
function kindLabel(item, pack) {
  const k = item.kind || { vocab: 'Wortschatz', typed: 'Aufgabe', choice: Array.isArray(item.answer) ? 'Mehrfachauswahl' : 'Auswahl', kasus: 'Kasus und Numerus', cloze: 'Lückentext', fix: 'Fehlerjagd', sentence: item.latin ? 'Übersetzen' : 'Schreiben', dictation: 'Diktat' }[item.type];
  const ch = item.chapter && item.chapter.length ? 'Lektion ' + item.chapter.join(', ') : null;
  return [item.more ? '🚀 Extra' : null, isDaily(pack) ? '📅 ' + dayLabel(pack.daily.date) : null, pack.subject, k, ch].filter(Boolean).join(' · ');
}
function textInput(ctx, placeholder, onEnter, multiline) {
  const attrs = { placeholder, autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-label': placeholder };
  const inp = multiline ? el('textarea', attrs) : el('input', Object.assign({ type: 'text', enterkeyhint: 'done' }, attrs));
  inp.addEventListener('keydown', e => { if (e.key === 'Enter' && (!multiline || !e.shiftKey)) { e.preventDefault(); onEnter(); } });
  return inp;
}

function onDone(ctx, result, info) {
  const { entry, q } = ctx;
  const sec = Math.min((Date.now() - S.itemStart) / 1000, 90); addSeconds(sec);
  if (result === 'seen') { // study card
    const rec = getRec(entry.key); rec.intro = true; saveProg();
    const follow = Object.assign({ key: entry.key, mode: info.known ? 'one' : 'mc' }, q.boss ? { boss: true } : {});
    S.queue.splice(Math.min(S.i + (info.known ? 1 : 3), S.queue.length), 0, follow);
    S.i++; render(); return;
  }
  S.answered = S.i; // this question has its answer (finishSession: leaving on the last feedback still counts as finished)
  // right again before it is due (a boss that repeats this fight's question, a recap played twice): it counts, but no step up the boxes
  const noStep = result === 'right' && !!((q.replay || S.mode === 'day') && entry.rec && entry.rec.seen && entry.rec.due > Date.now());
  applyResult(entry, result, info.answer, info.fehler, noStep);
  if (result === 'right') S.right++; else if (result === 'partial') S.partial++; else { S.wrong++; if (!S.wrongKeys.includes(entry.key)) S.wrongKeys.push(entry.key); }
  if (S.mode === 'day' && entry.pack.id === S.arg && !q.boss) { S.dn = (S.dn || 0) + 1; if (result === 'right') S.dr = (S.dr || 0) + 1; }
  // asked again later: wrong answers up to twice; in the boss fight every miss, so the fight ends in a win or a K.O.
  const inBoss = S.game && S.game.phase === 'boss';
  const again = result !== 'right' && (inBoss || (result === 'wrong' && (q.rep || 0) < 2));
  if (again) S.queue.splice(Math.min(S.i + 3, S.queue.length), 0, Object.assign({ key: entry.key, rep: (q.rep || 0) + 1 }, q.boss ? { boss: true } : {}, q.replay ? { replay: true } : {}));
  saveProg();
  const gr = S.game ? G.onAnswer(S, ctx, result, Object.assign({}, info, { again })) : null;
  // the outcome is decided (boss won, or the last question answered and nothing comes back): book it now
  const last = S.i === S.queue.length - 1;
  if ((gr && gr.bossWon) || (!S.game && last) || (S.game && gr && !gr.heroKo && last && S.game.phase === 'grunts' && !G.canBoss(S))) bookSession(true);
  showFeedback(ctx, result, info, gr);
}
function showFeedback(ctx, result, info, gr) {
  const { item, pack } = ctx.entry;
  ctx.card.querySelectorAll('input,textarea,button').forEach(b => { if (!b.classList.contains('keep')) b.disabled = true; });
  const title = { right: ['✓ Richtig!', 'Super!', 'Genau!', 'Stark!'][Math.floor(Math.random() * 4)], partial: '≈ Fast!', wrong: '✗ Noch nicht.' }[result];
  const fb = el('div', { class: 'fb pop ' + result }, el('div', { class: 'title' }, title));
  if (info.msg) add(fb, el('div', { class: 'line' }, info.msg));
  if (info.diff) { const [g, e] = diffNodes(info.diff[0], info.diff[1]); add(fb, el('div', { class: 'line small' }, 'Du: ', g), el('div', { class: 'line' }, 'Richtig: ', e)); }
  else if (info.correct && result !== 'right') add(fb, el('div', { class: 'line' }, 'Richtig: ', el('b', null, info.correct)));
  else if (info.correct && info.showCorrect) add(fb, el('div', { class: 'line' }, el('b', null, info.correct)));
  for (const n of info.notes || []) add(fb, el('div', { class: 'line small' }, NOTE_TEXT[n] || n, n === 'article' && info.articles ? ' (' + info.articles.join(', ') + ')' : ''));
  if (item.explain) add(fb, el('div', { class: 'line' }, item.explain));
  if (item.type === 'vocab') {
    if (item.example) add(fb, el('div', { class: 'ex' }, el('span', { class: 'la' }, item.example.la), ' = ', item.example.de));
    if (item.hook) add(fb, el('div', { class: 'line small muted' }, 'Merkhilfe (Buch): ', item.hook));
  }
  if (info.others && info.others.length) add(fb, el('details', { class: 'line small' }, el('summary', null, 'Weitere richtige Lösungen'), info.others.map(o => el('div', null, '• ' + o))));
  if (item.note) add(fb, el('div', { class: 'line small muted' }, item.note));
  const tools = el('div', { class: 'row wrap' });
  const sheetTopic = item.topics.find(t => { const o = topicObj(t, pack); return o && o.sheet; });
  if (sheetTopic) add(tools, el('button', { class: 'btn-sm keep', onclick: () => showSheet(sheetTopic, pack) }, '📖 Regel'));
  const sLang = item.type === 'sentence' || item.type === 'fix' ? (item.answer_lang || (pack.lang === 'la' ? 'de' : pack.lang)) : ctx.lang;
  if (info.speak && sLang !== 'la') add(tools, el('button', { class: 'btn-sm keep', onclick: () => speak(info.speak, sLang) }, '🔊'));
  add(tools, el('button', { class: 'btn-sm keep', onclick: () => flagItem(ctx.entry) }, '⚑ Stimmt etwas nicht?'));
  if (item.page) add(tools, el('span', { class: 'small muted' }, 'Buch S. ' + item.page));
  add(fb, tools);
  ctx.fb.innerHTML = ''; add(ctx.fb, fb);
  if (gr && gr.heroKo) { setFooter(ctx, G.koActions(S)); setTimeout(() => fb.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 900); return; }
  const next = gr && gr.bossWon ? primaryBtn('🏆 Beute ansehen', () => finishSession()) : primaryBtn('Weiter', () => { S.i++; render(); });
  setFooter(ctx, [next]);
  next.focus({ preventScroll: true });
  // in the fight the gaps flash one by one with their moves: show the solution box after that
  const gaps = info.parts && info.parts.list && info.parts.list.length > 1 ? info.parts.list.length : 0;
  setTimeout(() => fb.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), gr ? (gaps ? gaps * 760 + 500 : 700) : 50);
}
function flagItem(entry) {
  const note = prompt('Was stimmt nicht? (optional)') ;
  if (note === null) return;
  cur.prog.flags.push({ key: entry.key, at: Date.now(), note: note.slice(0, 300) }); saveProg();
  toast('Danke! Mama/Papa sehen das in der Eltern-Ansicht.');
}

/* ------------------------------------------------------------------ item renderers */
const RENDER = {};
RENDER.vocab = ctx => {
  const { item, pack } = ctx.entry, rec = ctx.entry.rec;
  let mode = ctx.q.mode;
  if (!mode) {
    if (!rec || (!rec.seen && !rec.intro)) mode = 'study';
    else if (rec.box === 0) mode = 'mc';
    else if (rec.box >= 4 && item.meanings.length > 1) mode = 'all';
    else mode = 'one';
  }
  const head = [el('div', { class: 'kind' }, kindLabel(item, pack) + (item.tag ? ' · ' + item.tag : '')), el('div', { class: 'term' }, item.term), item.gram ? el('div', { class: 'gram' }, item.gram) : null];
  if (mode === 'study') {
    ctx.study = true;
    add(ctx.card, el('div', { class: 'kind' }, '✨ Neues Wort'), ...head.slice(1), el('ul', { class: 'meanings' }, item.meanings.map(m => el('li', null, m))),
      item.example ? el('div', { class: 'ex' }, el('span', { class: 'la' }, item.example.la), ' = ', item.example.de) : null,
      item.hook ? el('p', { class: 'small muted' }, 'Merkhilfe (Buch): ', item.hook) : null,
      item.explain ? el('p', { class: 'small' }, item.explain) : null);
    setFooter(ctx, [el('button', { onclick: () => ctx.done('seen', { known: true }) }, 'Kenne ich schon'), primaryBtn('Weiter', () => ctx.done('seen', { known: false }))]);
    return;
  }
  const correct = item.meanings.join(', ');
  if (mode === 'mc') {
    const pool = [];
    for (const cid of item.confuse || []) { const c = pack.items.find(i => i.id === cid); if (c) pool.push(c.meanings.join(', ')); }
    for (const c of shuffle(pack.items.filter(i => i.type === 'vocab' && i.id !== item.id))) { if (pool.length >= 8) break; pool.push(c.meanings.join(', ')); }
    const opts = shuffle([correct, ...[...new Set(pool)].filter(o => o !== correct).slice(0, 3)]);
    add(ctx.card, ...head, el('p', { class: 'muted' }, 'Was bedeutet das?'));
    const box = el('div', { class: 'options' });
    for (const o of opts) add(box, el('button', { onclick: e => {
      const ok = o === correct; e.currentTarget.classList.add(ok ? 'right' : 'wrong');
      if (!ok) [...box.children].find(b => b.textContent === correct).classList.add('right');
      ctx.done(ok ? 'right' : 'wrong', { answer: o, correct, showCorrect: true });
    } }, o));
    add(ctx.card, box);
    setFooter(ctx, [el('button', { class: 'btn-big', onclick: () => ctx.done('wrong', { answer: '(weiß nicht)', correct }) }, 'Weiß ich nicht')]);
    return;
  }
  const all = mode === 'all';
  const inp = textInput(ctx, all ? 'Alle Bedeutungen, mit Komma getrennt' : 'Bedeutung auf Deutsch', () => check());
  add(ctx.card, ...head, el('p', { class: 'muted' }, all ? `Schreibe alle ${item.meanings.length} Bedeutungen aus dem Buch auf.` : 'Was bedeutet das? (eine Bedeutung reicht)'), inp);
  function check() {
    if (!inp.value.trim()) { toast('Schreib eine Antwort – raten ist erlaubt!'); return; }
    const m = markMeanings(inp.value, item.meanings, all ? 'all' : 'one');
    let msg = null;
    if (m.wrongParts.length) msg = `„${m.wrongParts.join('“, „')}“ gehört nicht dazu.`;
    else if (m.result === 'partial') msg = `${m.matched.size} von ${item.meanings.length} Bedeutungen.`;
    ctx.done(m.result, { answer: inp.value, correct, showCorrect: true, notes: m.notes, articles: m.articles, msg, parts: all ? { hit: m.matched.size, total: item.meanings.length } : null });
  }
  setFooter(ctx, [primaryBtn('Prüfen', check)]);
};
RENDER.typed = ctx => {
  const { item, pack } = ctx.entry;
  const inp = textInput(ctx, ctx.lang === 'la' ? 'Antwort auf Latein' : 'Antwort', () => check());
  add(ctx.card, el('div', { class: 'kind' }, kindLabel(item, pack)), el('div', { class: 'prompt' }, item.prompt), item.context ? el('div', { class: 'context' }, item.mark ? highlight(item.context, item.mark) : item.context) : null, inp);
  function check() {
    if (!inp.value.trim()) { toast('Schreib eine Antwort – raten ist erlaubt!'); return; }
    const m = bestMatch(inp.value, item.answers, { lang: ctx.lang, strict: ctx.strict, eq: ctx.eq });
    const best = m.answer || item.answers[0];
    const diff = !m.ok && /\s/.test(best.trim()) && /\s/.test(inp.value.trim()) ? [inp.value, best] : null;
    const notes = m.ok ? m.notes : m.notes.map(n => 'strict_' + n);
    ctx.done(m.ok ? 'right' : 'wrong', { answer: inp.value, correct: best, diff, notes, msg: m.near ? 'Fast – achte auf die Schreibung.' : null, speak: best });
  }
  setFooter(ctx, [hintBtn(ctx), primaryBtn('Prüfen', check)].filter(Boolean));
};
RENDER.choice = ctx => {
  const { item, pack } = ctx.entry, multi = Array.isArray(item.answer);
  add(ctx.card, el('div', { class: 'kind' }, kindLabel(item, pack)), el('div', { class: 'prompt' }, item.prompt),
    item.context ? el('div', { class: 'context' }, item.mark ? highlight(item.context, item.mark) : item.context) : null);
  const order = item.keepOrder || item.grid || item.options.length <= 2 ? item.options.map((o, i) => i) : shuffle(item.options.map((o, i) => i));
  const box = el('div', { class: 'options' + (item.grid ? ' grid' : '') });
  if (!multi) {
    for (const i of order) add(box, el('button', { 'data-i': i, onclick: e => {
      const ok = i === item.answer; e.currentTarget.classList.add(ok ? 'right' : 'wrong');
      if (!ok) box.querySelector(`[data-i="${item.answer}"]`).classList.add('right');
      ctx.done(ok ? 'right' : 'wrong', { answer: item.options[i], correct: item.options[item.answer] });
    } }, item.options[i]));
    add(ctx.card, box);
    setFooter(ctx, [hintBtn(ctx) || el('span', { class: 'spacer' })]);
    return;
  }
  const sel = new Set();
  const btn = primaryBtn('Prüfen', () => {
    const R = new Set(item.answer); let hit = 0, bad = 0;
    box.querySelectorAll('button').forEach(b => { const i = +b.dataset.i; if (sel.has(i) && R.has(i)) { hit++; b.classList.add('right'); } else if (sel.has(i)) { bad++; b.classList.add('wrong'); } else if (R.has(i)) b.classList.add('missed'); });
    const miss = R.size - hit;
    const result = !bad && !miss ? 'right' : (hit && bad + miss <= Math.max(1, Math.floor(R.size / 2)) ? 'partial' : 'wrong');
    ctx.done(result, { answer: [...sel].map(i => item.options[i]).join(' · '), correct: item.answer.map(i => item.options[i]).join(' · '),
      parts: { hit: Math.max(0, hit - bad), total: R.size },
      msg: result === 'right' ? null : `${hit} von ${R.size} richtigen gefunden` + (bad ? `, ${bad} falsch angetippt.` : '.') });
  }, true);
  for (const i of order) add(box, el('button', { 'data-i': i, onclick: e => {
    if (sel.has(i)) sel.delete(i); else sel.add(i);
    e.currentTarget.classList.toggle('sel', sel.has(i)); btn.disabled = !sel.size;
  } }, item.options[i]));
  add(ctx.card, el('p', { class: 'small muted' }, 'Tippe alle passenden Antworten an.'), box);
  setFooter(ctx, [hintBtn(ctx), btn].filter(Boolean));
};
function highlight(sentence, word) {
  const target = fold(clean(word)); let done = false;
  return sentence.split(/(\s+)/).map(tok => { if (!done && fold(clean(tok)) === target) { done = true; return el('mark', null, tok); } return tok; });
}
RENDER.kasus = ctx => {
  const { item, pack } = ctx.entry; let k = null, n = null;
  const seg = (opts, set) => { const b = el('div', { class: 'seg' }); for (const o of opts) add(b, el('button', { onclick: e => { set(o); b.querySelectorAll('button').forEach(x => x.classList.toggle('sel', x === e.currentTarget)); btn.disabled = !(k && n); } }, o)); return b; };
  const btn = primaryBtn('Prüfen', () => {
    const ok = k === item.kasus && n === item.numerus;
    ctx.done(ok ? 'right' : 'wrong', { answer: `${k} ${n}`, correct: `${item.kasus} ${item.numerus}` });
  }, true);
  add(ctx.card, el('div', { class: 'kind' }, kindLabel(item, pack)), el('div', { class: 'prompt' }, `Bestimme Kasus und Numerus von „${item.word}“.`),
    el('div', { class: 'context' }, highlight(item.sentence, item.word)), el('div', { class: 'small muted' }, 'Kasus'), seg(KASUS, v => { k = v; }), el('div', { class: 'small muted' }, 'Numerus'), seg(['Singular', 'Plural'], v => { n = v; }));
  setFooter(ctx, [hintBtn(ctx), btn].filter(Boolean));
};
/** the text to show in the solution: the first answer (for ending gaps the stem is already in the text) */
function fullGap(before, answers) { return answers[0]; }
RENDER.cloze = ctx => {
  const { item, pack } = ctx.entry;
  const parts = item.text.split('___'), inputs = [];
  const multi = parts.length > 2; // more than one gap: "Nächste Lücke" until every gap is filled, then "Prüfen"
  let at = -1; // the gap that had the focus last
  const line = el('div', { class: 'cloze' });
  parts.forEach((p, i) => {
    add(line, p);
    if (i < parts.length - 1) {
      const w = Math.max(...item.answers[i].map(a => a.length)) + 2;
      const inp = textInput(ctx, '…', () => advance(i));
      if (multi) inp.setAttribute('enterkeyhint', 'next');
      inp.style.width = `${Math.max(3, w)}ch`; inp.setAttribute('aria-label', 'Lücke ' + (i + 1)); inputs.push(inp); add(line, inp);
      inp.addEventListener('focus', () => { at = i; });
      inp.addEventListener('input', update);
    }
  });
  add(ctx.card, el('div', { class: 'kind' }, kindLabel(item, pack)), el('div', { class: 'prompt' }, item.prompt || 'Ergänze die Lücken.'), item.context ? el('div', { class: 'context' }, item.context) : null, line);
  const empty = () => inputs.filter(x => !x.value.trim());
  /** Enter or "Nächste Lücke": on to the next empty gap (round the end); all filled: check */
  function advance(from) {
    const e = empty();
    if (!e.length) { check(); return; }
    if (e.length === 1 && e[0] === inputs[from]) { toast('Schreib etwas in diese Lücke – raten ist erlaubt!'); focusField(inputs[from]); return; }
    for (let k = 1; k <= inputs.length; k++) { const x = inputs[(from + k + inputs.length) % inputs.length]; if (!x.value.trim()) { focusField(x); return; } }
  }
  const main = primaryBtn(multi ? 'Nächste Lücke ›' : 'Prüfen', () => { if (multi && empty().length) advance(at); else check(); });
  // hopping to the next gap must not close the keyboard: the button must not take the focus
  if (multi) main.addEventListener('mousedown', e => { if (empty().length) e.preventDefault(); });
  function update() {
    if (!multi) return;
    const left = empty().length;
    main.textContent = left ? 'Nächste Lücke ›' : 'Prüfen';
    main.classList.toggle('next', !!left);
    inputs.forEach(x => x.setAttribute('enterkeyhint', left ? 'next' : 'done'));
  }
  function check() {
    if (inputs.some(i => !i.value.trim())) { toast('Fülle alle Lücken aus.'); return; }
    let ok = 0; const notes = new Set(), fe = new Set(), list = [];
    inputs.forEach((inp, i) => {
      const m = bestMatch(inp.value, item.answers[i], { lang: ctx.lang, strict: ctx.strict, eq: ctx.eq });
      inp.classList.add(m.ok ? 'ok' : 'no'); list.push(!!m.ok);
      if (m.ok) { ok++; m.notes.forEach(n => notes.add(n)); }
      else { m.notes.forEach(n => notes.add('strict_' + n)); ((item.gap_fehler || [])[i] || []).forEach(t => fe.add(t)); }
    });
    const filled = parts.map((p, i) => p + (i < parts.length - 1 ? item.answers[i][0] : '')).join('');
    const showFilled = parts.map((p, i) => p + (i < parts.length - 1 ? fullGap(p, item.answers[i]) : '')).join('').replace(/\n/g, ' ');
    ctx.done(ok === inputs.length ? 'right' : 'wrong', { answer: inputs.map(i => i.value).join(' | '), correct: showFilled, showCorrect: true, notes: [...notes], speak: filled.replace(/\n/g, ' '),
      parts: { hit: ok, total: inputs.length, list, nodes: inputs }, fehler: fe.size ? [...fe] : null, msg: ok && ok < inputs.length ? `${ok} von ${inputs.length} Lücken richtig.` : null });
  }
  setFooter(ctx, [hintBtn(ctx), main].filter(Boolean));
  update();
};
RENDER.fix = ctx => {
  const { item, pack } = ctx.entry;
  const ta = textInput(ctx, 'Verbesserter Satz', () => check(), true); ta.value = item.wrong;
  add(ctx.card, el('div', { class: 'kind' }, kindLabel(item, pack)), item.latin ? el('div', { class: 'latin' }, item.latin) : null,
    el('p', { class: 'muted' }, item.latin ? 'Diese Übersetzung hat genau einen Fehler. Verbessere ihn direkt im Satz:' : (item.prompt || 'Dieser Satz hat genau einen Fehler. Verbessere ihn direkt im Satz:')), ta);
  function check() {
    if (clean(ta.value) === clean(item.wrong)) { toast('Du hast noch nichts verändert. Finde den Fehler!'); return; }
    const m = bestMatch(ta.value, item.fixed, { lang: 'de', strict: ctx.strict, eq: ctx.eq });
    if (m.ok) ctx.done('right', { answer: ta.value, notes: m.notes, correct: m.answer, showCorrect: true, speak: m.answer });
    else ctx.done('wrong', { answer: ta.value, diff: [ta.value, m.answer], notes: m.notes.map(n => 'strict_' + n), msg: 'Vergleiche Wort für Wort. Hast du beim Verbessern etwas Neues falsch gemacht?' });
  }
  setFooter(ctx, [hintBtn(ctx), el('button', { onclick: () => { ta.value = item.wrong; ta.focus(); } }, '↺'), primaryBtn('Prüfen', check)]);
};
function sentenceTokens(s) { return s.replace(/[„“”"‚«»]/g, '').split(/\s+/).map(w => w.replace(/^[.,!?;:]+|[.,!?;:]+$/g, '')).filter(Boolean); }
RENDER.sentence = ctx => {
  const { item, pack } = ctx.entry, rec = ctx.entry.rec;
  const tilesOk = item.tiles !== false && (item.latin || item.tiles === true);
  const mode = ctx.q.mode || (tilesOk && (!rec || rec.box < 2) ? 'tiles' : 'typed');
  add(ctx.card, el('div', { class: 'kind' }, kindLabel(item, pack)), item.latin ? el('div', { class: 'latin' }, item.latin) : el('div', { class: 'prompt' }, item.prompt), item.context ? el('div', { class: 'context' }, item.context) : null);
  const finishCheck = given => {
    const m = bestMatch(given, item.answers, { lang: 'de', strict: pack.lang === 'de' && ctx.strict, eq: ctx.eq });
    const others = item.answers.filter(a => a !== m.answer).slice(0, 4);
    if (m.ok) { ctx.done('right', { answer: given, notes: m.notes, correct: m.answer, showCorrect: mode === 'typed', others, speak: m.answer }); return null; }
    return m;
  };
  if (mode === 'tiles') {
    const words = shuffle(sentenceTokens(item.answers[0]).concat(item.extra || []));
    const lineBox = el('div', { class: 'tiles line' }), bank = el('div', { class: 'tiles' });
    const chosen = [];
    words.forEach((w, i) => {
      const t = el('button', { class: 'tile' }, w);
      t.onclick = () => { if (t.classList.contains('used')) return; t.classList.add('used'); const c = el('button', { class: 'tile' }, w); c.onclick = () => { c.remove(); t.classList.remove('used'); chosen.splice(chosen.indexOf(c), 1); }; chosen.push(c); add(lineBox, c); };
      add(bank, t);
    });
    add(ctx.card, el('p', { class: 'muted small' }, 'Tippe die Wörter in der richtigen Reihenfolge an.' + ((item.extra || []).length ? ' Achtung: Es sind falsche Wörter dabei.' : '')), lineBox, bank);
    setFooter(ctx, [hintBtn(ctx), primaryBtn('Prüfen', () => {
      const given = [...lineBox.children].map(c => c.textContent).join(' ');
      if (!given) { toast('Tippe zuerst Wörter an.'); return; }
      const m = finishCheck(given);
      if (m) ctx.done('wrong', { answer: given, diff: [given, m.answer], msg: 'Prüfe Fall, Zahl und Wortstellung.' });
    })].filter(Boolean));
    return;
  }
  const ta = textInput(ctx, item.latin ? 'Deine Übersetzung' : 'Deine Antwort', () => go2(), true);
  add(ctx.card, ta);
  function go2() {
    if (!ta.value.trim()) { toast('Schreib einen vollständigen Satz.'); return; }
    const m = finishCheck(ta.value);
    if (!m) return;
    // self check
    ta.disabled = true;
    const free = !item.latin; // free answer (e.g. Kulturwissen): no word diff, content checklist
    const [g, e] = free ? [ta.value, el('b', null, m.answer)] : diffNodes(ta.value, m.answer);
    const checks = free
      ? ['Stimmt der Inhalt mit dem Muster überein?', 'Ganze Sätze geschrieben?', 'Nomen und Satzanfang groß, Punkt am Ende?']
      : ['Jedes Wort übersetzt? Bedeutung aus dem Buch?', 'Zeit gleich (Präsens bleibt Präsens)?', 'Singular/Plural gleich?', 'Fall nach der Präposition richtig (mit + Dativ …)?'];
    const sg = el('div', { class: 'fb partial' }, el('div', { class: 'title' }, 'Vergleiche selbst'),
      el('div', { class: 'line small' }, 'Du: ', g), el('div', { class: 'line' }, 'Muster: ', e),
      item.answers.length > 1 ? el('details', { class: 'line small' }, el('summary', null, 'Weitere richtige Lösungen'), item.answers.filter(a => a !== m.answer).map(o => el('div', null, '• ' + o))) : null,
      el('ul', { class: 'check-list' }, checks.map(c => el('li', null, c))),
      el('p', { class: 'small muted' }, free ? 'Andere Worte sind auch richtig, wenn der Inhalt stimmt. Sei ehrlich zu dir!' : 'Andere Wortstellung ist oft auch richtig. Sei ehrlich zu dir!'),
      el('div', { class: 'selfgrade' },
        el('button', { class: 'keep', onclick: () => ctx.done('right', { answer: ta.value, correct: m.answer, showCorrect: true, speak: m.answer }) }, '✓ Richtig (nur kleine Punkte)'),
        el('button', { class: 'keep', onclick: () => ctx.done('partial', { answer: ta.value, correct: m.answer, speak: m.answer }) }, '≈ Ein Fehler'),
        el('button', { class: 'keep', onclick: () => ctx.done('wrong', { answer: ta.value, correct: m.answer, speak: m.answer }) }, '✗ Mehrere Fehler')));
    add(ctx.fb, sg); setFooter(ctx, []); sg.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }
  setFooter(ctx, [hintBtn(ctx), primaryBtn('Prüfen', go2)].filter(Boolean));
};
RENDER.dictation = ctx => {
  const { item, pack } = ctx.entry, lang = item.lang || pack.lang || 'de';
  const inp = textInput(ctx, 'Schreibe, was du hörst', () => check());
  const can = 'speechSynthesis' in window;
  const play = el('button', { class: 'btn-big speak keep', onclick: () => speak(item.say, lang, true) }, '🔊 Anhören');
  const slow = el('button', { class: 'btn-sm keep', onclick: () => speak(item.say, lang, true, 0.6) }, '🐢 langsam');
  add(ctx.card, el('div', { class: 'kind' }, kindLabel(item, pack)), el('div', { class: 'prompt' }, 'Hör zu und schreib genau.'), can ? play : el('button', { class: 'keep', onclick: e => { const b = e.currentTarget; b.textContent = item.say; clearTimeout(b._hide); b._hide = setTimeout(() => { b.textContent = 'Nochmal zeigen'; }, 2500); } }, 'Wort zeigen (2 Sek.)'), can ? el('p', null, slow) : null, inp);
  if (can) setTimeout(() => speak(item.say, lang, true), 250);
  function check() {
    if (!inp.value.trim()) { toast('Schreib, was du gehört hast.'); return; }
    const m = bestMatch(inp.value, item.answers, { lang, strict: item.strict !== false, eq: null });
    ctx.done(m.ok ? 'right' : 'wrong', { answer: inp.value, diff: m.ok ? null : [inp.value, item.answers[0]], correct: item.answers[0], notes: m.notes, msg: m.near ? 'Fast! Achte auf Groß-/Kleinschreibung und Umlaute.' : null });
  }
  setFooter(ctx, [primaryBtn('Prüfen', check)]);
};

/* ------------------------------------------------------------------ speech */
function speak(text, lang, force, rate) {
  if (!('speechSynthesis' in window)) return false;
  const code = lang === 'en' ? 'en' : lang === 'la' ? 'it' : 'de';
  const u = new SpeechSynthesisUtterance(text);
  const v = speechSynthesis.getVoices().find(v => v.lang && v.lang.toLowerCase().startsWith(code));
  u.lang = v ? v.lang : (code === 'en' ? 'en-GB' : code === 'it' ? 'it-IT' : 'de-DE'); if (v) u.voice = v;
  u.rate = rate || 0.9; speechSynthesis.cancel(); speechSynthesis.speak(u); return true;
}

/* ------------------------------------------------------------------ view: summary */
function viewSummary() {
  if (!S) return viewHome();
  const n = S.right + S.wrong + S.partial, today = Math.round((cur.prog.days[dayStr()] || 0) / 60);
  const won = S.game && S.game.won, fled = S.game && S.game.fled;
  const box = el('div', null, el('div', { class: 'big-emoji' }, won ? '🏆' : S.wrong === 0 && n ? '🌟' : '💪'), el('h1', { class: 'center' }, won ? 'Level geschafft!' : fled ? 'Knapp vorbei!' : n ? 'Geschafft!' : 'Beendet'),
    S.game ? G.summaryBlock(S) : null,
    el('div', { class: 'stats' }, el('div', { class: 'stat' }, el('b', null, S.right), el('span', { class: 'small muted' }, 'richtig')), el('div', { class: 'stat' }, el('b', null, S.wrong + S.partial), el('span', { class: 'small muted' }, 'noch üben'))),
    el('p', { class: 'center' }, `🔥 ${streak()} ${streak() === 1 ? 'Tag' : 'Tage'} in Folge · ${today} ${today === 1 ? 'Minute' : 'Minuten'} heute`));
  // the stars of this run; the recap keeps its best run, so "again" aims one above that
  const bestDay = S.dayStars ? Math.max(S.dayStars, cur.prog.dayStars[S.arg] || 0) : 0;
  if (S.dayStars) add(box, el('div', { class: 'card center' }, el('div', { class: 'bigstars' }, starsEl(S.dayStars)),
    el('p', null, S.dayStars === 3 ? 'Tagesarbeit perfekt – alles gewusst!' : bestDay === 3 ? 'Tagesarbeit geschafft! Deine beste Runde hatte 3 Sterne.' : `Tagesarbeit geschafft! Nochmal für ${bestDay + 1} Sterne?`)));
  if (S.weekDone) { const w = weekWin(S.weekDone); add(box, el('div', { class: 'card center weekwin' }, el('b', null, w.title), el('p', null, `${w.gems} – ${w.where}`))); }
  if (S.wrongKeys.length) {
    const c = el('div', { class: 'card' }, el('h3', null, 'Diese kommen bald wieder:'));
    for (const k of S.wrongKeys) { const e = entryByKey(k); if (e) add(c, el('div', { class: 'list-item' }, el('div', { class: 'spacer pre' }, itemLabel(e.item), el('div', { class: 'small muted' }, correctLabel(e.item))))); }
    add(box, c);
  }
  const back = () => { const m = S.mode, a = S.arg; S = null; if (m !== 'today') { const pk = m === 'pack' || m === 'day' ? cur.packs[a] : null; const subj = pk ? subjectOf(pk) : String(a || '').split('|')[0]; const tp = m === 'topic' && String(a).includes('|') ? cur.packs[String(a).split('|')[0]] : null; const s2 = tp ? subjectOf(tp) : subj; if (s2 && packsOf(s2).length) { go('subject', s2); return; } } go('home'); };
  let again = S.game ? (won ? '⚔️ Nächstes Level' : '⚔️ Nochmal kämpfen') : 'Noch eine Runde', againFn = () => startSession(S.mode, S.arg), replay = null;
  if (S.mode === 'day') { // a recap is one fight: after it comes the next open recap, else the same one again
    const nx = S.dayStars && openDays().find(pk => pk.id !== S.arg), same = S.game ? '⚔️ Nochmal kämpfen' : 'Nochmal', arg = S.arg;
    if (nx) {
      again = (S.game ? '⚔️ ' : '') + 'Nächste Tagesarbeit: ' + subjectOf(nx); againFn = () => startSession('day', nx.id);
      if (bestDay < 3) replay = el('button', { class: 'btn-big', onclick: () => startSession('day', arg) }, same); // more stars here first
    } else again = same;
  }
  add(box, el('button', { class: 'btn-pri btn-big', onclick: againFn }, again), el('p'), replay, replay ? el('p') : null, el('button', { class: 'btn-big', onclick: back }, 'Fertig'));
  return box;
}
function itemLabel(it) {
  return ({ vocab: it.term, typed: it.prompt + (it.context ? ' – ' + it.context : ''), choice: it.prompt + (it.context ? ' – ' + it.context : ''), kasus: `${it.word} (${it.sentence})`, cloze: it.text, fix: (it.latin ? it.latin + ' → ' : '') + it.wrong, sentence: it.latin || it.prompt, dictation: 'Diktat: ' + it.say })[it.type] || it.id;
}
function correctLabel(it) {
  return ({ vocab: (it.meanings || []).join(', '), typed: (it.answers || [])[0], choice: Array.isArray(it.answer) ? it.answer.map(i => (it.options || [])[i]).join(' · ') : (it.options || [])[it.answer], kasus: `${it.kasus} ${it.numerus}`, cloze: (it.answers || []).map(a => a[0]).join(' | '), fix: (it.fixed || [])[0], sentence: (it.answers || [])[0], dictation: (it.answers || [])[0] })[it.type] || '';
}

/* ------------------------------------------------------------------ parents (English) */
function withPin(fn) {
  if (!meta.pin) return fn();
  const inp = el('input', { type: 'password', inputmode: 'numeric', maxlength: 8, placeholder: 'PIN' });
  modal(el('div', null, el('h2', null, 'Parent PIN'), inp, el('p'), el('button', { class: 'btn-pri btn-big', onclick: () => { if (inp.value === meta.pin) { closeModal(); fn(); } else toast('Wrong PIN'); } }, 'OK')));
  setTimeout(() => inp.focus(), 50);
}
function viewParent() {
  const p = profile(), box = el('div', null, topBack('Parents'));
  add(box, el('div', { class: 'row wrap' }, meta.profiles.map(pr => el('button', { class: pr.id === meta.active ? 'btn-pri btn-sm' : 'btn-sm', onclick: () => { meta.active = pr.id; saveMeta(); cur = null; go('parent'); } }, pr.emoji + ' ' + pr.name))));
  add(box, el('div', { class: 'card row' }, el('div', { class: 'spacer' }, el('b', null, 'App version ' + VERSION), el('div', { class: 'small muted' }, 'After you upload a new version to GitHub, wait 1–2 minutes, then tap “Update now” on each phone.')),
    el('button', { class: 'btn-pri btn-sm', onclick: e => updateNow(e.currentTarget) }, 'Update now')));
  // exams
  const exams = el('div', { class: 'card' }, el('h3', null, 'Packs and test dates'));
  if (!Object.keys(cur.packs).length) add(exams, el('p', { class: 'muted' }, 'No pack yet for ' + p.name + '.'));
  const removeBtn = pack => el('button', { class: 'btn-sm btn-danger', onclick: () => { if (confirm(`Remove "${pack.title}" for ${p.name}? Progress for its items is kept in case you import it again.`)) { delete cur.packs[pack.id]; savePacks(); go('parent'); } } }, 'Remove');
  const recaps = Object.values(cur.packs).filter(isDaily).sort((a, b) => b.daily.date.localeCompare(a.daily.date));
  for (const pack of Object.values(cur.packs).filter(pk => !isDaily(pk))) {
    const d = examDateOf(pack) || '';
    const inp = el('input', { type: 'date', value: d, onchange: e => { cur.prog.exams[pack.id] = e.target.value || null; saveProg(); toast('Saved'); } });
    add(exams, el('div', { class: 'list-item' }, el('div', { class: 'spacer' }, el('b', null, pack.title), el('div', { class: 'small muted' }, `${pack.items.length} items · version ${pack.version || '–'}${pack.exam ? ' · ' + (pack.exam.title || 'test') : ''}`),
      pack.exam ? el('div', { class: 'row' }, el('span', { class: 'small' }, 'Test date:'), inp) : null),
      removeBtn(pack)));
  }
  if (recaps.length) add(exams, el('details', { class: 'recaps' }, el('summary', null, `Daily recaps (${recaps.length}, newest ${fmtDate(recaps[0].daily.date)})`),
    recaps.map(pk => el('div', { class: 'list-item' }, el('div', { class: 'spacer' }, el('b', null, fmtDate(pk.daily.date) + ' · ' + subjectOf(pk)),
      el('div', { class: 'small muted' }, `${pk.daily.title || pk.title} · ${pk.items.length} items · ${cur.prog.dayStars[pk.id] ? '★'.repeat(cur.prog.dayStars[pk.id]) : 'not done yet'}`)), removeBtn(pk)))));
  add(exams, el('button', { class: 'btn-pri', onclick: () => go('import') }, 'Import pack'));
  add(box, exams);
  // storage: localStorage holds all profiles' packs and progress (the graphics are in a separate cache)
  const used = storageBytes(), cap = 5 * 1048576, pct = Math.min(100, Math.round(100 * used / cap));
  const old = recaps.filter(pk => daysUntil(pk.daily.date) < -60);
  add(box, el('div', { class: 'card' }, el('h3', null, 'Storage on this phone'),
    el('div', { class: 'bar store' + (pct >= 70 ? ' full' : '') }, el('div', { style: `width:${Math.max(2, pct)}%` })),
    el('p', { class: 'small' }, `${(used / 1048576).toFixed(1)} MB of about 5 MB used by the packs and progress of all profiles (the game graphics are stored separately).`),
    pct >= 70 ? el('p', { class: 'small', style: 'color:var(--bad)' }, 'Getting full: archive old daily recaps or remove packs of past tests. Download a backup first.') : null,
    old.length ? el('button', { class: 'btn-sm', onclick: () => { if (confirm(`Archive ${old.length} daily recaps older than 60 days for ${p.name}? Their questions and answers are removed; the timeline keeps date, title and stars.`)) { archiveDays(60); go('parent'); } } }, `Archive ${old.length} recaps older than 60 days`) : null));
  // activity
  const days = []; for (let i = 13; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push(d); }
  const mins = days.map(d => Math.round((cur.prog.days[dayStr(d)] || 0) / 60)), max = Math.max(15, ...mins);
  const week = cur.prog.sessions.filter(s => s.at > Date.now() - 7 * DAY);
  add(box, el('div', { class: 'card' }, el('h3', null, 'Last 14 days (minutes)'),
    el('div', { class: 'days' }, mins.map(m => el('div', { style: `height:${Math.round(100 * m / max)}%`, title: m + ' min' }))),
    el('div', { class: 'days-l' }, days.map((d, i) => el('span', null, i % 2 ? '' : d.getDate() + '.'))),
    el('p', { class: 'small' }, `Streak ${streak()} days · ${week.length} sessions this week · ${week.reduce((a, s) => a + s.n, 0)} answers, ${week.reduce((a, s) => a + s.right, 0)} right`)));
  // topics
  const ts = topicStats();
  const tc = el('div', { class: 'card' }, el('h3', null, 'Topics (share of items learned to the 5th repetition)'));
  for (const [tid, s] of Object.entries(ts).sort((a, b) => a[1].conf - b[1].conf)) add(tc, el('div', { class: 'topic' }, el('div', { class: 'name small' }, topicTitle(tid), el('div', { class: 'muted' }, `${s.seen}/${s.n} practised · ${s.safe} safe · ${s.wrong} last answer wrong`)), el('div', { class: 'bar' }, el('div', { style: `width:${Math.round(100 * s.conf)}%` })), el('span', { class: 'small' }, Math.round(100 * s.conf) + '%')));
  add(box, tc);
  // mistakes
  const mist = allEntries().filter(x => x.rec && x.rec.wrong).sort((a, b) => b.rec.wrong - a.rec.wrong || (b.rec.lastAt || 0) - (a.rec.lastAt || 0)).slice(0, 30);
  const mc = el('div', { class: 'card' }, el('h3', null, 'Most frequent mistakes'));
  if (!mist.length) add(mc, el('p', { class: 'muted' }, 'None yet.'));
  else add(mc, el('table', { class: 'mist' }, el('tr', null, el('td', null, el('b', null, 'Item')), el('td', null, el('b', null, 'Wrong')), el('td', null, el('b', null, 'Now'))),
    mist.map(x => el('tr', null, el('td', null, itemLabel(x.item), el('div', { class: 'small muted' }, '✓ ' + correctLabel(x.item)), x.rec.wa.length ? el('div', { class: 'small', style: 'color:var(--bad)' }, '✗ ' + x.rec.wa.join(' · ')) : null), el('td', null, x.rec.wrong + '×'), el('td', null, statusPill(x.rec))))));
  add(box, mc);
  // flags
  const fc = el('div', { class: 'card' }, el('h3', null, `Flagged by ${p.name} (${cur.prog.flags.length})`));
  for (const f of cur.prog.flags.slice(-20).reverse()) { const e = entryByKey(f.key); add(fc, el('div', { class: 'list-item' }, el('div', { class: 'spacer small' }, e ? itemLabel(e.item) : f.key, e ? el('div', { class: 'muted' }, '✓ ' + correctLabel(e.item) + ' · id ' + e.item.id) : null, f.note ? el('div', null, '“' + f.note + '”') : null))); }
  if (cur.prog.flags.length) add(fc, el('button', { class: 'btn-sm', onclick: () => { if (confirm('Clear all flags?')) { cur.prog.flags = []; saveProg(); go('parent'); } } }, 'Clear flags'));
  add(box, fc);
  // report
  add(box, el('div', { class: 'card' }, el('h3', null, 'Report for Claude'), el('p', { class: 'small muted' }, 'Copy this and paste it into your Claude project to get a follow-up pack that drills the weak spots.'),
    el('button', { class: 'btn-pri', onclick: () => { const t = buildReport(); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('Copied'), () => modal(el('div', null, el('h3', null, 'Report'), el('textarea', { style: 'min-height:50vh' }, t)))); } }, 'Copy report'),
    ' ', el('button', { onclick: () => modal(el('div', null, el('h3', null, 'Report'), el('textarea', { style: 'min-height:60vh' }, buildReport()))) }, 'Show')));
  // settings
  const len = el('select', { onchange: e => { cur.prog.settings.len = +e.target.value; saveProg(); } }, [10, 15, 20, 25, 30].map(v => el('option', { value: v, selected: cur.prog.settings.len === v }, v + ' items')));
  const nm = el('select', { onchange: e => { cur.prog.settings.newMax = +e.target.value; saveProg(); } }, [3, 5, 8, 12, 15].map(v => el('option', { value: v, selected: cur.prog.settings.newMax === v }, v + ' new')));
  add(box, el('div', { class: 'card' }, el('h3', null, 'Settings for ' + p.name), el('p', { class: 'small' }, 'Items per session (in fight mode: grunts before the boss)'), len, el('p', { class: 'small' }, 'Max. new items per session'), nm));
  // fight mode
  const st = cur.prog.settings;
  const sel = (key, opts) => el('select', { onchange: e => { st[key] = e.target.value; saveProg(); toast('Saved'); } }, opts.map(([v, l]) => el('option', { value: v, selected: st[key] === v }, l)));
  const num = (key, max) => el('input', { type: 'number', min: 0, max, value: st[key], style: 'width:7em', onchange: e => { st[key] = Math.max(0, Math.min(max, Math.round(+e.target.value || 0))); saveProg(); toast('Saved'); } });
  add(box, el('div', { class: 'card' }, el('h3', null, 'Fight mode for ' + p.name),
    el('p', { class: 'small muted' }, 'Each question is an enemy. Right answer = hit, wrong answer = the hero loses 25 % health; at 0 the level starts again. 3 right in a row = a health pack. The boss at the end uses the "Gib mir mehr" extra items and drops points and loot. The child can switch between fight and calm mode on the home screen.'),
    el('p', { class: 'small' }, 'Default mode'), sel('play', [['kampf', 'Fight (game)'], ['ruhig', 'Calm (classic)']]),
    el('p', { class: 'small' }, 'Time pressure'), sel('zeit', [['aus', 'Off'], ['leicht', 'Easy: 1.6 × normal time'], ['normal', 'Test-like: 1.15 × normal time']]),
    el('p', { class: 'small muted' }, 'Armour = the time budget of the level. It runs down while a question is open. When it is gone, health drops slowly. Time left at the boss becomes a shield. The child can push up to 3 hard questions to later, like in a real test.'),
    el('p', { class: 'small' }, 'Boss questions'), sel('boss', [['more', 'Extra items (Gib mir mehr) – harder'], ['normal', 'Normal items (the ones with most mistakes)']]),
    el('div', { class: 'row wrap' }, el('div', null, el('p', { class: 'small' }, 'Points per boss'), num('pts', 100)), el('div', null, el('p', { class: 'small' }, 'Max. points per day'), num('ptsDay', 500)))));
  // chore points
  const gm = G.gs(), open = G.pointsOpen();
  const pc = el('div', { class: 'card' }, el('h3', null, 'Chore points (Home Assistant)'),
    el('p', null, el('b', { style: 'font-size:1.4rem' }, open + ' points'), ' not yet added', el('span', { class: 'small muted' }, ` · today ${G.pointsToday()} of max ${st.ptsDay}`)),
    open > 0 ? el('button', { class: 'btn-pri', onclick: () => { if (confirm(`Mark ${open} points as added in Home Assistant?`)) { gm.points.paid += open; saveProg(); go('parent'); } } }, `Mark ${open} as added`) : null);
  const logs = gm.points.log.slice(-8).reverse();
  if (logs.length) add(pc, el('table', { class: 'mist' }, logs.map(l => { const d = new Date(l.at); return el('tr', null, el('td', null, `${d.getDate()}.${d.getMonth() + 1}. ${pad(d.getHours())}:${pad(d.getMinutes())}`), el('td', null, '+' + l.pts), el('td', null, l.why)); })));
  add(pc, el('p', { class: 'small muted' }, `Bosses beaten: ${gm.bosses} · K.O.s: ${gm.kos} · hero level ${G.heroLevel(gm.xp)}`));
  add(box, pc);
  // graphics
  const ai = G.assetInfo();
  add(box, el('div', { class: 'card' }, el('h3', null, 'Game graphics (this device)'),
    ai ? el('p', { class: 'small' }, `Installed: ${(ai.paths || []).length} images${ai.version ? ' · version ' + ai.version : ''}.`) : el('p', { class: 'small muted' }, 'Not installed: the fight mode uses simple emoji fighters. Import the graphics file (lernzeit-grafik.json) with "Import pack" to get the real fighters.'),
    ai ? el('button', { class: 'btn-sm btn-danger', onclick: async () => { if (confirm('Remove the game graphics from this device?')) { await G.removeAssets(); go('parent'); } } }, 'Remove graphics') : null));
  // profiles + pin + backup
  add(box, el('div', { class: 'card' }, el('h3', null, 'Profiles'),
    meta.profiles.map(pr => el('div', { class: 'list-item' }, el('span', null, pr.emoji), el('div', { class: 'spacer' }, pr.name),
      el('button', { class: 'btn-sm', onclick: () => modal(el('div', null, el('h2', null, 'Edit profile'), profileForm(v => { Object.assign(pr, v); saveMeta(); closeModal(); go('parent'); }, pr))) }, 'Edit'),
      el('button', { class: 'btn-sm btn-danger', onclick: () => deleteProfile(pr) }, 'Delete'))),
    el('button', { onclick: () => modal(el('div', null, el('h2', null, 'New profile'), profileForm(v => { const keep = meta.active; addProfile(v); meta.active = keep; saveMeta(); closeModal(); go('parent'); }))) }, '+ Add profile'),
    el('h3', null, 'Parent PIN'), el('p', { class: 'small muted' }, meta.pin ? 'A PIN protects this page.' : 'Optional: protect this page with a PIN.'),
    el('button', { onclick: () => { const v = prompt('New PIN (digits, empty = no PIN)', ''); if (v === null) return; meta.pin = v.trim() || null; saveMeta(); toast(meta.pin ? 'PIN set' : 'PIN removed'); go('parent'); } }, meta.pin ? 'Change PIN' : 'Set PIN')));
  add(box, el('div', { class: 'card' }, el('h3', null, 'Backup'), el('p', { class: 'small muted' }, 'All profiles, packs and progress live only on this device. Download a backup now and then (and before changing phones).'),
    el('button', { onclick: downloadBackup }, 'Download backup'), ' ', el('button', { onclick: () => restoreBackup() }, 'Restore backup')));
  add(box, el('img', { class: 'logo small', src: 'icons/logo.png', alt: '' }), el('p', { class: 'small muted center' }, 'Lernzeit ' + VERSION));
  return box;
}
function storageBytes() { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += (k.length + (localStorage.getItem(k) || '').length) * 2; } return n; }
/** old daily recaps leave only a line in the timeline: date, title, stars */
function archiveDays(maxAge) {
  const arch = cur.prog.dayArchive || (cur.prog.dayArchive = []);
  for (const pk of Object.values(cur.packs)) if (isDaily(pk) && daysUntil(pk.daily.date) < -maxAge) {
    arch.push({ id: pk.id, s: subjectOf(pk), d: pk.daily.date, t: pk.daily.title || pk.title, st: cur.prog.dayStars[pk.id] || 0 });
    delete cur.packs[pk.id]; if (cur.prog.dayAt) delete cur.prog.dayAt[pk.id];
    for (const k of Object.keys(cur.prog.items)) if (k.startsWith(pk.id + '/')) { cur.prog.rightArch = (cur.prog.rightArch || 0) + (cur.prog.items[k].right || 0); delete cur.prog.items[k]; }
  }
  cur.prog.dayArchive = arch.slice(-400);
  savePacks(); saveProg();
}
function deleteProfile(pr) {
  if (!confirm(`Delete ${pr.name} with all packs and progress on this device?`)) return;
  store.del('lz.packs.' + pr.id); store.del('lz.prog.' + pr.id);
  meta.profiles = meta.profiles.filter(x => x.id !== pr.id);
  if (meta.active === pr.id) meta.active = meta.profiles[0] ? meta.profiles[0].id : null;
  saveMeta(); cur = null; meta.profiles.length ? go('parent') : go('home');
}
function buildReport() {
  const p = profile(), ts = topicStats(), lines = [];
  lines.push(`Lernzeit report – ${p.name} – ${dayStr()}`);
  for (const pack of Object.values(cur.packs)) { const ex = activeExam(pack); lines.push(`Pack: ${pack.title} (id ${pack.id}, version ${pack.version || '-'})${ex ? `; ${ex.title} on ${ex.date || 'date unknown'}` : ''}`); }
  const week = cur.prog.sessions.filter(s => s.at > Date.now() - 7 * DAY);
  lines.push(`Last 7 days: ${week.length} sessions, ${Math.round(week.reduce((a, s) => a + (s.secs || 0), 0) / 60)} min, ${week.reduce((a, s) => a + s.n, 0)} answers, ${week.reduce((a, s) => a + s.right, 0)} right.`);
  lines.push('', 'Topics (confidence = share of items through the 5th repetition):');
  for (const [tid, s] of Object.entries(ts).sort((a, b) => a[1].conf - b[1].conf)) lines.push(`- ${topicTitle(tid)} [${tid}]: ${Math.round(100 * s.conf)}% (${s.seen}/${s.n} practised, last answer wrong on ${s.wrong})`);
  lines.push('', 'Most frequent mistakes (item | correct | wrong answers given | times wrong):');
  for (const x of allEntries().filter(x => x.rec && x.rec.wrong).sort((a, b) => b.rec.wrong - a.rec.wrong).slice(0, 40))
    lines.push(`- [${x.item.id}] ${itemLabel(x.item)} | ${correctLabel(x.item)} | ${x.rec.wa.join(' / ') || '-'} | ${x.rec.wrong}x, now ${x.rec.box >= SAFE ? 'safe' : 'repetition ' + x.rec.box + '/5'}`);
  const types = fehlerStats(null);
  if (types.length) { lines.push('', 'Mistake types (open now = items wrong and not yet right twice in a row; tests = from corrected tests):'); for (const t of types) lines.push(`- ${t.f.title || t.id} [${t.id}]: ${t.open} open, ${t.tests} in tests`); }
  const gm = G.gs(); if (gm.bosses || gm.xp) lines.push('', `Fight mode: ${gm.bosses} bosses beaten, ${gm.kos} K.O.s, ${gm.points.earned} points earned (${G.pointsOpen()} not yet added).`);
  if (cur.prog.flags.length) { lines.push('', 'Items the child flagged as possibly wrong:'); for (const f of cur.prog.flags) { const e = entryByKey(f.key); lines.push(`- [${f.key}] ${e ? itemLabel(e.item) + ' | ' + correctLabel(e.item) : ''} | note: ${f.note || '-'}`); } }
  return lines.join('\n');
}

/* ------------------------------------------------------------------ import / backup */
function viewImport() {
  const box = el('div', null, el('div', { class: 'topbar' }, el('button', { class: 'btn-ghost', onclick: () => go('parent') }, '← Back'), el('h1', { class: 'spacer', style: 'font-size:1.2rem' }, 'Import pack')));
  const ta = el('textarea', { placeholder: 'Paste the pack JSON from Claude here …', style: 'min-height:140px', autocomplete: 'off', spellcheck: 'false' });
  const file = el('input', { type: 'file', accept: '.json,application/json,text/plain', class: 'hidden', onchange: async e => { const f = e.target.files[0]; if (!f) return; const t = await f.text(); if (t.length > 300000) { ta.value = ''; check(t); } else { ta.value = t; check(); } } });
  const out = el('div');
  function check(big) {
    out.innerHTML = '';
    let p; try { p = JSON.parse((big || ta.value).trim().replace(/^```(json)?|```$/g, '')); } catch (e) { add(out, el('div', { class: 'fb wrong' }, el('div', { class: 'title' }, 'Not valid JSON'), el('div', { class: 'small' }, e.message))); return; }
    if (p && p.format === 'lernzeit-assets-1') {
      const n = Object.keys(p.files || {}).length;
      add(out, el('div', { class: 'fb right' }, el('div', { class: 'title' }, p.title || 'Game graphics'), el('div', { class: 'small' }, `${n} images for the fight mode. They are stored on this device for all profiles.`)),
        el('button', { class: 'btn-pri btn-big', onclick: async e => {
          const btn = e.currentTarget; // currentTarget is gone after the await
          btn.disabled = true; btn.textContent = 'Installing …';
          try { const k = await G.installAssets(p); toast(`Installed ${k} images`); go('parent'); }
          catch (err) { toast('Failed: ' + err.message, 5000); btn.disabled = false; btn.textContent = 'Install graphics'; }
        } }, 'Install graphics'));
      return;
    }
    // one pack, a list of packs, or a bundle { "format": "lernpack-bundle-1", "packs": [...] } (e.g. a day's recaps)
    const list = Array.isArray(p) ? p : p && p.format === 'lernpack-bundle-1' && Array.isArray(p.packs) ? p.packs : [p];
    if (!list.length) { add(out, el('div', { class: 'fb wrong' }, el('div', { class: 'title' }, 'The list is empty'))); return; }
    const res = list.map(pk => ({ pk, v: validatePack(pk) })), bad = res.filter(r => r.v.errs.length);
    if (bad.length) {
      add(out, el('div', { class: 'fb wrong' }, el('div', { class: 'title' }, list.length === 1 ? 'This pack has errors' : `${bad.length} of ${list.length} packs have errors`),
        bad.map(r => [list.length > 1 ? el('div', { class: 'small' }, el('b', null, (r.pk && (r.pk.title || r.pk.id)) || '?')) : null, r.v.errs.map(x => el('div', { class: 'small' }, '• ' + x))]),
        el('p', { class: 'small' }, 'Send these lines back to Claude and ask for a corrected pack.')));
      return;
    }
    const dup = list.map(pk => pk.id).find((id, i, a) => a.indexOf(id) !== i);
    if (dup) { add(out, el('div', { class: 'fb wrong' }, el('div', { class: 'title' }, 'Two packs have the same id: ' + dup))); return; }
    list.forEach(normalizePack);
    const warns = [...new Set(res.flatMap(r => r.v.warns))];
    const checks = meta.profiles.map(pr => el('label', { class: 'list-item' }, el('input', { type: 'checkbox', value: pr.id, checked: pr.id === meta.active, style: 'width:auto' }), pr.emoji + ' ' + pr.name));
    let info;
    if (list.length === 1) {
      const one = list[0]; // the pack itself, also when it came as a list or bundle of one
      const counts = {}; for (const it of one.items) counts[it.type] = (counts[it.type] || 0) + 1;
      info = [el('div', { class: 'title' }, one.title),
        el('div', { class: 'small' }, `${one.items.length} items: ` + Object.entries(counts).map(([k, n]) => `${n} ${k}`).join(', ')),
        el('div', { class: 'small' }, `${(one.topics || []).length} topics · subject ${one.subject || '–'} · language ${one.lang || '–'}${one.exam ? ' · test: ' + (one.exam.title || '') + ' ' + (one.exam.date || '(date open)') : ''}${isDaily(one) ? ' · daily recap ' + fmtDate(one.daily.date) : ''}`)];
    } else info = [el('div', { class: 'title' }, `${list.length} packs`), list.map(pk => el('div', { class: 'small' }, `• ${isDaily(pk) ? 'Recap ' + fmtDate(pk.daily.date) + ' · ' : ''}${pk.subject || '–'} · ${pk.title} (${pk.items.length} items)`))];
    add(out, el('div', { class: 'fb right' }, info, warns.length ? el('details', { class: 'small' }, el('summary', null, warns.length + ' notes'), warns.slice(0, 20).map(x => el('div', null, '• ' + x))) : null),
      el('p', null, 'Import for:'), ...checks, el('p'),
      el('button', { class: 'btn-pri btn-big', onclick: () => {
        const ids = checks.map(c => c.querySelector('input')).filter(i => i.checked).map(i => i.value);
        if (!ids.length) { toast('Choose at least one profile.'); return; }
        const notes = [];
        for (const pid of ids) {
          const packs = store.get('lz.packs.' + pid, {});
          for (const pk of list) {
            const old = packs[pk.id];
            if (old) { const oldIds = new Set(old.items.map(i => i.id)); const nNew = pk.items.filter(i => !oldIds.has(i.id)).length; notes.push(`updated (${nNew} new items, progress kept)`); }
            packs[pk.id] = pk;
          }
          if (!store.set('lz.packs.' + pid, packs)) { cur = null; return; } // store.set shows the error; no success toast
        }
        cur = null; toast(list.length > 1 ? `Imported ${list.length} packs` : 'Imported' + (notes[0] ? ': ' + notes[0] : '')); go('parent');
      } }, list.length > 1 ? `Import ${list.length} packs` : 'Import'));
  }
  add(box, el('div', { class: 'card' }, el('p', { class: 'small muted' }, 'Choose the .json file Claude made, or paste its text.'),
    el('button', { class: 'btn-pri', onclick: () => file.click() }, 'Choose file'), file, el('p'), ta, el('p'), el('button', { onclick: () => check() }, 'Check pasted text')), out);
  return box;
}
// lz.assets describes the graphics in this device's cache: it is device state, not part of a backup
const backupKey = k => k.startsWith('lz.') && k !== 'lz.assets';
function downloadBackup() {
  const data = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (backupKey(k)) data[k] = localStorage.getItem(k); }
  const blob = new Blob([JSON.stringify({ app: 'lernzeit', version: VERSION, at: new Date().toISOString(), data })], { type: 'application/json' });
  const a = el('a', { href: URL.createObjectURL(blob), download: `lernzeit-backup-${dayStr()}.json` }); add(document.body, a); a.click(); a.remove();
}
function restoreBackup() {
  const f = el('input', { type: 'file', accept: '.json,application/json' });
  f.onchange = async () => {
    try {
      const b = JSON.parse(await f.files[0].text());
      if (b.app !== 'lernzeit' || !b.data) throw new Error('Not a Lernzeit backup');
      if (!confirm('Replace everything on this device with the backup from ' + (b.at || '?').slice(0, 10) + '?')) return;
      Object.keys(localStorage).filter(backupKey).forEach(k => localStorage.removeItem(k));
      for (const [k, v] of Object.entries(b.data)) if (backupKey(k)) localStorage.setItem(k, v);
      meta = store.get('lz.meta', { profiles: [], active: null, pin: null }); cur = null; toast('Backup restored'); go('home');
    } catch (e) { toast('Restore failed: ' + e.message, 5000); }
  };
  f.click();
}

/* ------------------------------------------------------------------ start */
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
let pendingReload = false; // a new version took over during a fight: reload when the child is back outside it
/** views a reload must not cut off: a fight, an import, the end-of-fight summary (loot, stars, weekly cup) */
function busyView() { return view === 'practice' || view === 'import' || view === 'summary'; }
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (!hadController) return; if (!busyView()) location.reload(); else pendingReload = true; });
  // the app usually stays open in the background: look for a new version when it comes back (at most every 30 min)
  let lastCheck = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - lastCheck < 30 * 60e3) return;
    lastCheck = Date.now();
    navigator.serviceWorker.getRegistration().then(r => r && r.update()).catch(() => {});
  });
}
// the app stays open in the background for days: back on a new day, the screens with today's work are drawn again
// (not in a fight, an import or the summary, and not under an open window)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !shownDay || shownDay === dayStr()) return;
  if (meta.profiles.length && ['home', 'subject', 'me'].includes(view) && $('#modal').classList.contains('hidden')) render();
});
/** parent button: fetch the newest version now instead of waiting for the next app start */
async function updateNow(btn) {
  if (!('serviceWorker' in navigator) || location.protocol === 'file:') { location.reload(); return; }
  const reset = () => { btn.disabled = false; btn.textContent = 'Update now'; };
  btn.disabled = true; btn.textContent = 'Checking …';
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) { location.reload(); return; }
    await reg.update();
    const nw = reg.installing || reg.waiting;
    if (!nw) { reset(); toast(`This is the newest version (${VERSION}). Just uploaded? GitHub needs 1–2 minutes – try again then.`, 6000); return; }
    btn.textContent = 'Downloading …';
    const st = await new Promise(res => {
      if (nw.state === 'activated' || nw.state === 'redundant') { res(nw.state); return; }
      nw.addEventListener('statechange', () => { if (nw.state === 'activated' || nw.state === 'redundant') res(nw.state); });
      setTimeout(() => res(nw.state), 30000);
    });
    // a new version that could not install (e.g. a file missing on GitHub) must not look like a finished update
    if (st === 'redundant') { reset(); toast('Update failed: the new version could not be installed. Are all files uploaded to GitHub?', 7000); return; }
    // a child may have started a round while the download ran: the reload waits until the round is over
    if (busyView()) { pendingReload = true; reset(); return; }
    location.reload();
  } catch (e) { reset(); toast('Could not check for an update (offline?): ' + (e.message || e), 6000); }
}
// say once after an update which version is running now (key outside "lz.", so backups do not carry it)
// (1.1.0 wrote no key: an existing profile means an update, not a new install; a full storage must not stop the start)
let versionNote = false;
try {
  const was = localStorage.getItem('lzv');
  if (was !== VERSION) { versionNote = !!(was || meta.profiles.length); localStorage.setItem('lzv', VERSION); }
} catch (e) { /* no note */ }
/** the version note waits while another toast is showing (e.g. the weekly cup on the first home screen) */
function showVersionNote(tries = 0) {
  if (!$('#toast').classList.contains('hidden') && tries < 3) { setTimeout(() => showVersionNote(tries + 1), 4200); return; }
  toast('Lernzeit ist jetzt Version ' + VERSION + ' ✨', 3500);
}
if ('speechSynthesis' in window) speechSynthesis.getVoices();
if (meta.active && !meta.profiles.find(p => p.id === meta.active)) meta.active = meta.profiles[0] ? meta.profiles[0].id : null;
history.replaceState({ v: 'home' }, '');
// first screen once the graphics are loaded; the version note after it, so a toast of that screen comes first
G.loadAssets().catch(() => {}).then(() => { try { render(); } finally { if (versionNote) setTimeout(showVersionNote, 600); } });
