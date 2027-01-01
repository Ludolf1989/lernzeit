/* Lernzeit – practice what school asks for. Personal use, no tracking, data stays on the device. */
'use strict';
const VERSION = '2.13.0';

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
// 2.5: during a developer test run (dev.js) everything is written to the in-memory `sandbox` instead, and reading looks
// there first: the children's data on the phone is never touched. The test profile never goes into real storage.
// The graphics manifests (lz.assets…) belong to the device and its image cache, not to a profile: never in the sandbox.
const inSandbox = k => !!sandbox && !String(k).startsWith('lz.assets');
/* 2.12: the packs (lz.packs.<pid>, lz.bad.<pid>) are stored compressed: a site gets about 5 MB of localStorage, and
   the word packs alone need more than that as plain JSON. LZW with a growing code width, 15 bits in each stored char
   (+32), so every char is a plain BMP char (32…32799, no surrogates): safe in localStorage, in JSON and in a UTF-8
   backup file. The scheme is the one of lz-string by pieroxy (MIT licence), written again here; the stored format is
   that of its compressToUTF16. A stored value starts with ZP; an older plain JSON value is read as before. */
const LZ = (() => {
  function pack(s) {
    // the dictionary as a tree of codes: the code of "w + c" is kids.get(code(w) * 65536 + c), so no long strings are
    // built or hashed; one[c] is the code of the single char c, fresh holds the single chars not yet written
    const out = [], kids = new Map(), one = new Int32Array(65536).fill(-1), fresh = new Map();
    let val = 0, pos = 0, bits = 2, grow = 2, size = 3, w = -1;
    const put = (v, n) => { for (let i = 0; i < n; i++) { val = (val << 1) | (v & 1); v >>= 1; if (++pos === 15) { out.push(String.fromCharCode(val + 32)); val = 0; pos = 0; } } };
    const tick = () => { if (--grow === 0) { grow = 1 << bits; bits++; } };
    const emit = t => {
      const c = fresh.get(t);
      if (c !== undefined) { // a char's first use: the char itself, after the code 0 (8 bits) or 1 (16 bits)
        if (c < 256) { put(0, bits); put(c, 8); } else { put(1, bits); put(c, 16); }
        tick(); fresh.delete(t);
      } else put(t, bits);
      tick();
    };
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      let cc = one[c];
      if (cc < 0) { cc = one[c] = size++; fresh.set(cc, c); }
      if (w < 0) { w = cc; continue; }
      const key = w * 65536 + c, nx = kids.get(key);
      if (nx !== undefined) { w = nx; continue; }
      emit(w); kids.set(key, size++); w = cc;
    }
    if (w >= 0) emit(w);
    put(2, bits); // the end
    for (;;) { val <<= 1; if (++pos === 15) { out.push(String.fromCharCode(val + 32)); break; } }
    return out.join('') + ' ';
  }
  /** the text again, or null when z is not a whole compressed text */
  function unpack(z) {
    const n = z.length;
    if (!n) return null;
    let val = z.charCodeAt(0) - 32, mask = 16384, idx = 1;
    const read = k => { let r = 0; for (let i = 0; i < k; i++) { if (val & mask) r |= 1 << i; mask >>= 1; if (!mask) { mask = 16384; val = z.charCodeAt(idx++) - 32; } } return r; };
    const lit = t => String.fromCharCode(read(t === 0 ? 8 : 16));
    const first = read(2);
    if (first === 2) return '';
    if (first > 2) return null;
    let w = lit(first), bits = 3, grow = 4;
    const dict = [0, 1, 2, w], out = [w];
    for (;;) {
      if (idx > n) return null;
      let code = read(bits), entry;
      if (code === 2) return out.join('');
      if (code < 2) { dict.push(lit(code)); code = dict.length - 1; if (--grow === 0) { grow = 1 << bits; bits++; } }
      if (code < dict.length) entry = dict[code];
      else if (code === dict.length) entry = w + w[0];
      else return null;
      out.push(entry);
      dict.push(w + entry[0]);
      w = entry;
      if (--grow === 0) { grow = 1 << bits; bits++; }
    }
  }
  return { pack, unpack };
})();
const ZP = 'Z1:', zKey = k => /^lz\.(packs|bad)\./.test(String(k));
/** the text to store for key k: compressed for the pack keys when that is smaller and comes back unchanged, else plain */
function zipFor(k, s) {
  if (!zKey(k) || typeof s !== 'string' || s.length < 1000 || s.startsWith(ZP)) return s;
  const z = LZ.pack(s);
  return z.length < s.length && LZ.unpack(z) === s ? ZP + z : s;
}
/** a stored text as JSON text (null: a compressed value that is broken) */
const unzip = v => v.startsWith(ZP) ? LZ.unpack(v.slice(ZP.length)) : v;
const store = {
  get(k, d) {
    try {
      const v = inSandbox(k) && sandbox.has(k) ? sandbox.get(k) : localStorage.getItem(k);
      if (!v) return d;
      const t = unzip(v); if (t == null) throw new Error('broken compressed value');
      return JSON.parse(t);
    } catch (e) { return d; }
  },
  set(k, v) {
    if (inSandbox(k)) { sandbox.set(k, JSON.stringify(v)); return true; }
    if (devLeak(k, v)) return true;
    try { localStorage.setItem(k, zipFor(k, JSON.stringify(v))); return true; } catch (e) { toast('Speichern fehlgeschlagen: ' + e.message, 5000); return false; }
  },
  del(k) { if (inSandbox(k)) { sandbox.set(k, null); return; } localStorage.removeItem(k); },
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
  // tf: time factor for the coin; dirOn: per subject, questions that make the child write the foreign language
  prog.settings = Object.assign({ tf: 1, dirOn: {} }, prog.settings || {});
  for (const k of ['len', 'newMax', 'play', 'zeit', 'boss', 'pts', 'ptsDay']) delete prog.settings[k]; // 1.2 settings: 2.0 decides these itself
  prog.fights = prog.fights || {}; prog.bosses = prog.bosses || {}; // won fights and bosses: "packId#fightId" / "packId#questId"
  cur = { pid, packs, prog, eq: {} };
  // 2.5: a stored pack so broken that every screen would fail is set aside (lz.bad.<profile>, shown on the parent page),
  // and bad word groups only lose their effect: one pack must never make the whole app unusable
  const bad = {};
  for (const [k, p] of Object.entries(packs)) {
    const why = packBroken(p, k);
    if (why) { bad[k] = { pack: p, why, at: Date.now() }; delete packs[k]; continue; }
    try { cur.eq[p.id] = buildEq(p.equivalents); } catch (e) { cur.eq[p.id] = {}; }
  }
  if (Object.keys(bad).length) {
    savePacks(); // the broken ones leave the stored list first (that frees room) …
    // … and stay in it if they cannot be stored aside (storage full): cur.held keeps them in every later savePacks
    // of this session, the next start tries again, nothing is lost
    const nb = (n => n === 1 ? "1 kaputtes Paket" : n + " kaputte Pakete")(Object.keys(bad).length);
    if (store.set('lz.bad.' + pid, Object.assign(store.get('lz.bad.' + pid, {}) || {}, bad))) setTimeout(() => toast(nb + ` beiseitegelegt – siehe Eltern-Seite.`, 5000), 800);
    else { cur.held = Object.fromEntries(Object.entries(bad).map(([k, b]) => [k, b.pack])); savePacks(); setTimeout(() => toast(nb + ` ausgeblendet – der Speicher ist voll.`, 5000), 800); }
  }
  G.migrateDays();
  G.settle(); // 2.3: fights whose questions were all done elsewhere count as won (also for progress from before 2.3)
  // a fight cut off by closing the app (or the phone ending it in the background) counts as not won: the win row breaks
  if (prog.openFight) { if (prog.openFight.kind !== 'check') G.gs().winRow = 0; delete prog.openFight; } // 2.4: a Test-Check is no fight for the win row
  stk('onLoad'); // 2.6 stickers: the first scan once, then what was reached meanwhile (e.g. a fight settled above)
  saveProg();
}
/** why a stored pack cannot be used at all (null = fine). Only the shape every screen relies on: the full check runs on import. */
function packBroken(p, key) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return 'not a pack';
  if (p.id !== key) return 'id does not match';
  if (!Array.isArray(p.items) || !p.items.length) return 'no items';
  if (!p.items.every(it => it && typeof it === 'object' && typeof it.id === 'string' && TYPES.includes(it.type))) return 'an item without id or with an unknown type';
  if (p.topics != null && !(Array.isArray(p.topics) && p.topics.every(t => t && typeof t.id === 'string'))) return 'broken topics';
  if (p.fights != null && !Array.isArray(p.fights)) return 'broken fights';
  if (p.quests != null && !Array.isArray(p.quests)) return 'broken quests';
  return null;
}
/** a pack imported again (a fixed version) leaves the "set aside" list */
function clearBad(pid, ids) {
  const bad = store.get('lz.bad.' + pid, null); if (!bad) return;
  let ch = false; for (const id of ids) if (bad[id]) { delete bad[id]; ch = true; }
  if (!ch) return; if (Object.keys(bad).length) store.set('lz.bad.' + pid, bad); else store.del('lz.bad.' + pid);
}
const saveProg = () => store.set('lz.prog.' + cur.pid, cur.prog);
const savePacks = () => store.set('lz.packs.' + cur.pid, cur.held ? Object.assign({}, cur.held, cur.packs) : cur.packs); // held: broken packs that found no room in lz.bad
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
  // 2.4.0: the same slip in an English answer ("the Picture" for "the picture")
  strict_case_en: 'Groß- und Kleinschreibung zählt hier: Englische Nomen schreibt man klein. Groß nur Satzanfang, I, Namen, Länder, Sprachen, Nationalitäten, Wochentage und Monate.',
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
/** o.lang: the answers' language ('en': "to" in front may be there or not for a verb meaning, "a", "an", "the" for others);
    o.article 'half' (2.10, German answers): a noun without its article is half right, a wrong article is wrong */
function markMeanings(input, meanings, mode, o = {}) {
  const en = o.lang === 'en', half = o.article === 'half' && !en;
  // English answers: "to" may be left out or added only where the meaning is a verb ("be" = "to be"), a/an/the only
  // where it is not ("the year" = "year"); "to can" for "can" stays wrong
  const bare = (p, v) => { if (!en) return [p, v]; const re = /^\s*to\s+/i.test(v) ? /^\s*to\s+/i : /^\s*(?:a|an|the)\s+/i; return [p.replace(re, ''), v.replace(re, '')]; };
  const parts = input.split(/[,;/]/).map(s => s.trim()).filter(Boolean);
  const vars = meanings.map(meaningVariants);
  const matched = new Set(), wrongParts = [], notes = new Set(), articles = [], artWrong = [];
  const find = p => {
    for (let i = 0; i < vars.length; i++) for (const v of vars[i]) {
      const c = compare(...bare(p, v.text), { lang: en ? 'en' : 'de' });
      if (c.ok) return { i, notes: c.notes, article: v.noArticle ? v.full : null };
    }
    return null;
  };
  const take = h => { matched.add(h.i); h.notes.forEach(n => notes.add(n)); if (h.article) articles.push(h.article); };
  for (const p of parts) {
    const h = find(p);
    if (h) { take(h); continue; }
    // "Markt- und Gerichtshalle": the first word borrows the end of the second (Markthalle und Gerichtshalle)
    const ex = p.match(/^(.*\S)[-‐]\s+(?:und|oder)\s+(.*?(\S+))$/i);
    if (ex) {
      const h2 = find(ex[2]);
      let h1 = null;
      for (let k = 1; h2 && !h1 && k < ex[3].length - 1; k++) h1 = find(ex[1] + ex[3].slice(k));
      if (h1 && h2) { take(h1); take(h2); continue; }
    }
    // "fragen und bitten" / "fragen oder bitten": accept if every piece is a meaning
    const sub = p.split(/\s+(?:und|oder|or|and)\s+/i).filter(Boolean);
    const hs = sub.length > 1 ? sub.map(find) : [];
    if (hs.length && hs.every(Boolean)) hs.forEach(take); else wrongParts.push(p);
  }
  // "die Vogel" for "der Vogel" (packs with "article": "half"): the word is right, the article is not (a wrong article stays wrong);
  // not "die Vögel" for "der Vogel": a slip in the umlaut there is the plural, not the article
  const artParts = [];
  if (half) for (const p of wrongParts) { const a = p.match(/^(der|die|das|den|dem|des)\s+(.+)$/i), h = a && find(a[2]); if (h && h.article && !h.notes.includes('umlaut')) { artWrong.push(h.article); artParts.push(p); } }
  if (articles.length && !half) notes.add('article');
  let result;
  if (mode === 'all') result = (matched.size === meanings.length && !wrongParts.length) ? 'right' : (matched.size && !wrongParts.length ? 'partial' : 'wrong');
  else result = (matched.size && !wrongParts.length) ? 'right' : 'wrong';
  if (half && articles.length && result === 'right') result = 'partial';
  return { result, matched, wrongParts, notes: [...notes], articles, artWrong, artParts };
}

/* ------------------------------------------------------------------ packs */
const TYPES = ['vocab', 'typed', 'choice', 'kasus', 'cloze', 'fix', 'sentence', 'dictation', 'num', 'order', 'numline'];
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
  if (p.coins != null && p.coins !== 'fight') errs.push('"coins" darf nur "fight" sein (1 Münze pro Kampf bei 100 %).');
  if (p.for != null && !(Array.isArray(p.for) && p.for.length && p.for.every(n => typeof n === 'string' && n.trim()))) errs.push('"for" muss eine Liste von Vornamen sein, z. B. ["Anna"].');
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
      case 'cloze': need(it, 'text', it.text); need(it, 'answers', arr(it.answers) && it.text && it.text.split('___').length - 1 === it.answers.length && it.answers.every(g => arr(g) && g.every(s => typeof s === 'string')));
        if (it.gap_fehler) need(it, 'gap_fehler', Array.isArray(it.gap_fehler) && it.gap_fehler.length === (it.answers || []).length && it.gap_fehler.every(g => g == null || idList(g))); break;
      case 'fix': need(it, 'wrong', it.wrong); need(it, 'fixed', arr(it.fixed));
        // the check ignores punctuation, quotes and hyphens, so such a mistake could never be corrected
        if (it.wrong && arr(it.fixed) && it.fixed.some(f => clean(f) === clean(it.wrong))) errs.push(`Item ${it.id}: der Fehler steckt nur in Satzzeichen, Anführungszeichen oder Bindestrichen – das kann die App nicht prüfen.`);
        break;
      case 'sentence': need(it, 'latin/from oder prompt', it.latin || it.from || it.prompt); need(it, 'answers', arr(it.answers)); break;
      case 'dictation': need(it, 'say', it.say); need(it, 'answers', arr(it.answers)); break;
    }
    errs.push(...MX.validate(it)); // maths (2.1): num, order, numline, and "figure" (drawn on num, choice and typed)
    if (it.time != null && !(typeof it.time === 'number' ? it.time >= 5 && it.time <= 240 : it.time && typeof it.time === 'object' && Object.values(it.time).every(v => typeof v === 'number' && v >= 5 && v <= 240)))
      errs.push(`Item ${it.id}: "time" muss Sekunden sein (5–240) oder { "Form": Sekunden }.`);
    const lvOk = v => Number.isInteger(v) && v >= 1 && v <= 5; // 2.13: the question's level (coin ¼ … 3)
    if (it.level != null && !(typeof it.level === 'number' ? lvOk(it.level) : it.level && typeof it.level === 'object' && Object.values(it.level).every(lvOk)))
      errs.push(`Item ${it.id}: "level" muss 1–5 sein oder { "Form": 1–5 }.`);
    if (it.dir != null && !(typeof it.dir === 'string' && /^[a-z]{2}-[a-z]{2}$/.test(it.dir))) errs.push(`Item ${it.id}: "dir" muss z. B. "de-la" sein.`);
    if (!arr(it.topics)) warns.push(`Item ${it.id}: keine topics.`);
    for (const t of it.topics || []) if (!topicIds.has(t)) { topicIds.add(t); warns.push(`Thema "${t}" ist nicht in "topics" beschrieben – wird ergänzt.`); }
  }
  // version 2.0: fixed fights ("fights") and quests ("quests"); references that do not fit are only notes
  const fightIds = new Set();
  if (p.fights != null) {
    if (!Array.isArray(p.fights) || !p.fights.every(f => f && typeof f.id === 'string' && idList(f.items))) errs.push('"fights" muss eine Liste von { "id", "title", "items": [Item-ids] } sein.');
    else {
      const inF = new Set();
      for (const f of p.fights) {
        if (fightIds.has(f.id)) errs.push(`Kampf-id doppelt: ${f.id}`); fightIds.add(f.id);
        for (const id of f.items) {
          const it = p.items.find(x => x.id === id);
          if (!it) warns.push(`Kampf ${f.id}: Item ${id} gibt es nicht.`); else if (it.more) warns.push(`Kampf ${f.id}: ${id} ist eine Extra-Aufgabe (gehört zum Endgegner).`);
          if (inF.has(id)) warns.push(`Item ${id} steht in zwei Kämpfen (zählt nur im ersten).`); inF.add(id);
        }
      }
    }
  }
  if (p.quests != null) {
    if (!Array.isArray(p.quests) || !p.quests.every(q => q && typeof q.id === 'string' && idList(q.fights) && (q.boss == null || idList(q.boss)))) errs.push('"quests" muss eine Liste von { "id", "title", "fights": [Kampf-ids], "boss": [Item-ids] } sein.');
    else for (const [qi, q] of p.quests.entries()) {
      if (q.id === 'mehr' || /#/.test(q.id)) errs.push(`Quest-id "${q.id}" ist nicht erlaubt ("mehr" nutzt die App selbst, # trennt Pack und Quest).`);
      else if (p.quests.findIndex(x => x.id === q.id) !== qi) errs.push(`Quest-id "${q.id}" kommt zweimal vor.`);
      for (const f of q.fights) if (!fightIds.has(f) && !/^t:/.test(f)) warns.push(`Quest ${q.id}: Kampf ${f} gibt es nicht.`);
      for (const id of q.boss || []) { const it = p.items.find(x => x.id === id); if (!it || !it.more) warns.push(`Quest ${q.id}: ${id} ist keine Extra-Aufgabe.`); }
    }
  }
  strictChecks(p, errs);
  return { errs: [...new Set(errs)].slice(0, 15), warns: [...new Set(warns)].slice(0, 10) };
}
/* 2.5: stricter checks before a pack is stored. A pack written by hand or by a chat AI must not be able to break
   the app: every text the app reads must be text, every id a plain name, every reference must point to something. */
const BAD_ID = new Set(['__proto__', 'constructor', 'prototype']);
const ITEM_TEXT = ['prompt', 'text', 'context', 'explain', 'hint', 'note', 'term', 'sentence', 'word', 'latin', 'from', 'wrong',
  'say', 'kind', 'gram', 'hook', 'tag', 'source', 'lang', 'answer_lang', 'unit'];
const ITEM_BOOL = ['more', 'weak', 'grid', 'keepOrder', 'tiles', 'strict', 'keys'];
const LIMITS = { items: 3000, text: 20000 };
function strictChecks(p, errs) {
  const isStr = x => typeof x === 'string';
  const strList = x => Array.isArray(x) && x.length > 0 && x.every(isStr);
  const okId = x => isStr(x) && x.length > 0 && x.length <= 100 && !BAD_ID.has(x);
  const plainObj = x => x != null && typeof x === 'object' && !Array.isArray(x);
  const chap = x => typeof x === 'number' || isStr(x);
  for (const f of ['title', 'subject', 'source', 'version']) if (p[f] != null && !isStr(p[f])) errs.push(`"${f}" muss ein Text sein.`);
  if (isStr(p.subject) && (p.subject === '__proto__' || p.subject in Object.prototype)) errs.push(`"subject" darf nicht „${p.subject}“ heißen.`); // 2.6: per-island maps
  if (BAD_ID.has(p.id)) errs.push('"id" ist nicht erlaubt.');
  if (p.lang != null && !(isStr(p.lang) && /^[a-z]{2}$/.test(p.lang))) errs.push('"lang" muss ein Sprachkürzel sein, z. B. "de".');
  if (p.spelling != null && !['lenient', 'strict'].includes(p.spelling)) errs.push('"spelling" darf nur "lenient" oder "strict" sein.');
  if (p.article != null && p.article !== 'half') errs.push('"article" darf nur "half" sein (Nomen ohne Artikel = halb richtig).');
  if (p.meanings != null && p.meanings !== 'one') errs.push('"meanings" darf nur "one" sein (eine Bedeutung reicht immer).');
  if (p.math != null && typeof p.math !== 'boolean') errs.push('"math" muss true oder false sein.');
  if (p.equivalents != null && !(Array.isArray(p.equivalents) && p.equivalents.every(strList)))
    errs.push('"equivalents" muss eine Liste von Wortgruppen sein, z. B. [["Julia","Iulia"]].');
  if (p.exam != null && !p.daily) { // a daily recap's exam is dropped by normalizePack
    const ex = p.exam;
    if (!plainObj(ex)) errs.push('"exam" muss { "title", "date", "chapters", "topics" } sein.');
    else {
      if (ex.title != null && !isStr(ex.title)) errs.push('"exam.title" muss ein Text sein.');
      if (ex.date != null && ex.date !== '' && !realDate(ex.date)) errs.push('"exam.date" muss ein echtes Datum JJJJ-MM-TT sein (oder null).');
      if (ex.chapters != null && !(Array.isArray(ex.chapters) && ex.chapters.every(chap))) errs.push('"exam.chapters" muss eine Liste von Kapitelnummern sein.');
      if (ex.topics != null && !(Array.isArray(ex.topics) && ex.topics.every(isStr))) errs.push('"exam.topics" muss eine Liste von Themen-ids sein.');
    }
  }
  if (p.topics != null) {
    if (!Array.isArray(p.topics) || !p.topics.every(t => plainObj(t) && okId(t.id) && (t.title == null || isStr(t.title)) && (t.sheet == null || isStr(t.sheet))))
      errs.push('"topics" muss eine Liste von { "id", "title", "sheet" } mit Texten sein.');
  }
  const fa = new Set();
  if (Array.isArray(p.fehlerarten)) for (const f of p.fehlerarten) {
    if (!plainObj(f) || !okId(f.id)) { errs.push('"fehlerarten": jede braucht eine gültige "id".'); continue; }
    fa.add(f.id);
    if ((f.title != null && !isStr(f.title)) || (f.rule != null && !isStr(f.rule)) || (f.tests != null && typeof f.tests !== 'number')
      || (f.examples != null && !(Array.isArray(f.examples) && f.examples.every(e => isStr(e) || (plainObj(e) && isStr(e.wrong) && isStr(e.right))))))
      errs.push(`Fehlerart ${f.id}: "title"/"rule" müssen Texte sein, "tests" eine Zahl, "examples" Texte oder { "wrong", "right" }.`);
  }
  for (const f of p.fights || []) if (f && !okId(f.id)) errs.push('Eine Kampf-id ist nicht erlaubt.');
  if (p.items.length > LIMITS.items) errs.push(`Zu viele Items (${p.items.length}, höchstens ${LIMITS.items}).`);
  const byId = new Map(p.items.filter(plainObj).map(it => [it.id, it]));
  const fehlerOk = (it, list) => { for (const id of list || []) if (isStr(id) && !fa.has(id)) errs.push(`Item ${it.id}: Fehlerart "${id}" steht nicht in "fehlerarten".`); };
  for (const it of p.items) {
    if (!plainObj(it)) { errs.push('Ein Item ist kein Objekt.'); continue; }
    if (!TYPES.includes(it.type)) continue; // already reported
    if (!okId(it.id)) { errs.push(`Item-id "${String(it.id)}" ist nicht erlaubt (Text, höchstens 100 Zeichen).`); continue; }
    for (const f of ITEM_TEXT) if (it[f] != null && !isStr(it[f])) errs.push(`Item ${it.id}: "${f}" muss ein Text sein.`);
    for (const f of ITEM_BOOL) if (it[f] != null && typeof it[f] !== 'boolean') errs.push(`Item ${it.id}: "${f}" muss true oder false sein.`);
    if (it.page != null && !chap(it.page)) errs.push(`Item ${it.id}: "page" muss eine Zahl oder ein Text sein.`);
    if (it.mark != null && !chap(it.mark)) errs.push(`Item ${it.id}: "mark" muss ein Text oder eine Zahl sein.`); // a number-line mark may be a number
    if (it.chapter != null && !(chap(it.chapter) || (Array.isArray(it.chapter) && it.chapter.every(chap)))) errs.push(`Item ${it.id}: "chapter" muss eine Kapitelnummer oder eine Liste davon sein.`);
    const listOf = f => { if (it[f] != null && !strList(it[f])) errs.push(`Item ${it.id}: "${f}" muss eine Liste von Texten sein.`); };
    switch (it.type) {
      case 'vocab':
        listOf('meanings');
        if (it.example != null && !(plainObj(it.example) && Object.values(it.example).every(isStr))) errs.push(`Item ${it.id}: "example" muss { "la": "…", "de": "…" } sein.`);
        if (it.confuse != null) {
          if (!Array.isArray(it.confuse)) errs.push(`Item ${it.id}: "confuse" muss eine Liste von Item-ids sein.`);
          else for (const c of it.confuse) { const o = byId.get(c); if (!o || o.type !== 'vocab' || o === it) errs.push(`Item ${it.id}: "confuse" zeigt auf "${c}", das ist kein anderes vocab-Item.`); }
        }
        break;
      case 'typed': case 'sentence': case 'dictation': listOf('answers');
        if (it.type === 'sentence' && it.extra != null && !(Array.isArray(it.extra) && it.extra.every(isStr))) errs.push(`Item ${it.id}: "extra" muss eine Liste von Texten sein.`); // [] = no extra tiles
        break;
      case 'choice': listOf('options'); break;
      case 'fix': listOf('fixed'); break;
      case 'kasus': // the same match as highlight(): without capitals, marks and punctuation
        if (isStr(it.word) && isStr(it.sentence) && !it.sentence.split(/\s+/).some(t => fold(clean(t)) === fold(clean(it.word))))
          errs.push(`Item ${it.id}: das Wort "${it.word}" steht nicht im Satz.`);
        break;
    }
    fehlerOk(it, Array.isArray(it.fehler) ? it.fehler : []);
    if (Array.isArray(it.gap_fehler)) for (const g of it.gap_fehler) fehlerOk(it, Array.isArray(g) ? g : []);
    if (Array.isArray(it.traps)) for (const t of it.traps) fehlerOk(it, t && Array.isArray(t.fehler) ? t.fehler : []);
  }
  // no text longer than the limit (a runaway answer from a chat AI, or a pasted page)
  const tooLong = [];
  (function walk(x, depth) {
    if (depth > 12 || tooLong.length) return;
    if (isStr(x)) { if (x.length > LIMITS.text) tooLong.push(x.slice(0, 30)); }
    else if (Array.isArray(x)) x.forEach(v => walk(v, depth + 1));
    else if (x && typeof x === 'object') Object.values(x).forEach(v => walk(v, depth + 1));
  })(p, 0);
  if (tooLong.length) errs.push(`Ein Text ist länger als ${LIMITS.text} Zeichen („${tooLong[0]}…“).`);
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
function applyResult(entry, result, answerText, fehler, noStep, slow, calm) {
  const rec = getRec(entry.key);
  const st = streakOf(rec), wasDone = Q.doneRec(rec);
  rec.seen++; rec.lastAt = Date.now(); rec.last = result;
  // 2.3: right in time = done, it does not come back (Q.doneRec). "Ohne Kampf weiter" after a K.O. runs no clock:
  // a right answer there keeps the question as it was (open stays open, done stays done); a wrong one opens it
  rec.ok = result === 'right' && (calm ? wasDone : !slow);
  if (calm && result === 'right' && !wasDone) rec.nt = 1; else delete rec.nt; // nt: right, but without the clock
  // 2.4: how often too slow (the Test-Check asks these first); in a timed fight its clock counts it when time runs out
  if (result === 'right' && slow && !(S && S.game && S.game.timed)) rec.sl = (rec.sl || 0) + 1;
  if (result === 'right') { rec.right++; rec.st = st + 1; if (!noStep) { rec.box = Math.min(rec.box + 1, 6); rec.due = nextDue(rec.box, entry.pack); } }
  else {
    rec.st = 0; rec.fe = (fehler && fehler.length ? fehler : entry.item.fehler) || [];
    if (result === 'partial') { rec.partial++; rec.due = nextDue(Math.max(1, Math.min(rec.box, 2)), entry.pack); }
    else { rec.wrong++; rec.box = 0; rec.due = Date.now(); }
    if (answerText) { rec.wa.unshift(String(answerText).slice(0, 200)); rec.wa = rec.wa.slice(0, 3); }
  }
  entry.rec = rec;
}
/** 2.4, the parent's rule: a mistake is beaten by one answer right in time (Q.doneRec). A question missed twice or more
    (wrong or half right) needs two right answers in a row, the last one in time. */
const missesOf = rec => (rec.wrong || 0) + (rec.partial || 0);
function inMistake(x) {
  const r = x.rec; if (!r || !missesOf(r)) return false;
  if (!Q.doneRec(r)) return true;
  return missesOf(r) >= 2 && streakOf(r) < 2;
}
/** Test-Fit (2.3): the question's last answer was right in time (Q.doneRec), the same rule that keeps it from coming back */
function isFit(x) { return Q.doneRec(x.rec); }
function fitPct(list) { return list.length ? Math.round(100 * list.filter(isFit).length / list.length) : 0; }
const subjectOf = pack => pack.subject || 'Sonstiges';
function subjects() { return [...new Set(Object.values(cur.packs).map(subjectOf).concat((cur.prog.dayArchive || []).map(a => a.s)))].sort(); }
function packsOf(subj) { return Object.values(cur.packs).filter(p => subjectOf(p) === subj); }
/** a mistake type: the item's own pack first (two packs may share an id with their own rule), then any pack's */
function fehlerartObj(id, pk) { const own = pk && (pk.fehlerarten || []).find(f => f.id === id); if (own) return own; for (const p of Object.values(cur.packs)) { const f = (p.fehlerarten || []).find(f => f.id === id); if (f) return f; } return { id, title: id }; }
/** drill items (pack with coins: "fight", e.g. times tables) stay out of the mistakes system: their daily fights are the repeat
    (the parent report still lists them) */
const drill = x => Q.perfectPack(x.pack);
/** mistake types of a subject: open mistakes now (weighted) plus how often they happened in real tests */
function fehlerStats(subj) {
  const st = {};
  const get = id => st[id] || (st[id] = { id, open: 0, tests: 0, f: fehlerartObj(id) });
  for (const p of Object.values(cur.packs)) if ((!subj || subjectOf(p) === subj) && !Q.perfectPack(p)) for (const f of p.fehlerarten || []) { const s = get(f.id); s.tests = Math.max(s.tests, f.tests || 0); }
  for (const x of allEntries()) if ((!subj || subjectOf(x.pack) === subj) && !drill(x) && inMistake(x) && Q.visible(x.pack, x.item)) for (const t of (x.rec.fe && x.rec.fe.length ? x.rec.fe : x.item.fehler || [])) get(t).open++;
  return Object.values(st).filter(s => s.open || s.tests).sort((a, b) => (b.open * 2 + b.tests) - (a.open * 2 + a.tests));
}
/** topic ids are per pack: prefer the pack's own topic, then any pack's */
function topicObj(tid, pk) {
  const own = pk && (pk.topics || []).find(t => t.id === tid); if (own) return own;
  for (const p of Object.values(cur.packs)) { const t = (p.topics || []).find(t => t.id === tid); if (t) return t; }
  return null;
}

/* ------------------------------------------------------------------ sessions */
let S = null; // running session
/** the questions of a fight in pack order, lightly mixed (see shuffleLight) */
function queueOf(pack, ids, extra) {
  return shuffleLight(ids.map(id => entryByKey(pack.id + '/' + id)).filter(Boolean)).map(x => Object.assign({ key: x.key }, extra || {}));
}
/** the weakest other questions (most mistakes, lowest box): they fill a small rematch or boss up to 5 */
function weakest(pack, ids, n, skip) {
  if (n <= 0) return [];
  const have = new Set(skip);
  return ids.filter(id => !have.has(id)).map(id => entryByKey(pack.id + '/' + id)).filter(Boolean)
    .sort((a, b) => ((b.rec ? b.rec.wrong : 0) - (a.rec ? a.rec.wrong : 0)) || ((a.rec ? a.rec.box : 0) - (b.rec ? b.rec.box : 0))).slice(0, n).map(x => x.item.id);
}
/* ------------------------------------------------------------------ 2.7 the looks of a fight: Kampf, Lauf (2.7), Schatzräume (2.9)
   settings.show = { subject: 'run' | 'room' | 'arena' } (the kid switch per island; 'room' = Schatzräume), settings.roomTried
   = { subject: 1 } (the child picked Schatzräume there once), settings.noRun / settings.noRoom (2.11: the parent turned Lauf /
   Schatzräume off), settings.showLock (before 2.11: both off). "Absent" is the default: Kampf until the child taps another look.
   2.11: the switch is on every island (before: one pilot island, settings.showIsl, which is now ignored). Every read guards a
   missing or broken value (a profile from before 2.7 has none of them). */
const plainObj = o => !!o && typeof o === 'object' && !Array.isArray(o);
const ownKey = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const showsOf = () => plainObj(cur.prog.settings.show) ? cur.prog.settings.show : {};
const roomsOn = () => typeof RM !== 'undefined';
/** 2.11: the looks the parent turned off, as stored (rawOff), and in effect (looksOff: Schatzräume also off without rooms.js) */
const rawOff = () => { const st = cur.prog.settings, all = st.showLock === true; return { run: all || st.noRun === true, room: all || st.noRoom === true }; };
const looksOff = () => { const o = rawOff(); if (!roomsOn()) o.room = true; return o; };
/** 2.9: the child's pick on an island: 'run', 'room' or 'arena'; a look that is off (2.11: by the parent) is Kampf */
const pickOf = (sh, subj) => { const v = ownKey(sh, subj) ? sh[subj] : null, off = looksOff(); return v === 'run' && !off.run ? 'run' : v === 'room' && !off.room ? 'room' : 'arena'; };
/** an island has the switch only with packs a run can use (times tables alone always fight) */
const runPacks = s => typeof s === 'string' && packsOf(s).some(p => !Q.perfectPack(p));
/** a developer test run (dev.js): the switch shows before the first win */
const devRun = () => typeof sandbox !== 'undefined' && !!sandbox;
/** a dated test of a pack on this island (times tables too, daily recaps never) within CHECK_DAYS: its date, else null */
function testLock(subj) {
  let until = null;
  for (const pk of packsOf(subj)) {
    if (isDaily(pk)) continue;
    const ex = activeExam(pk);
    if (ex && ex.date && ex.left != null && ex.left <= CHECK_DAYS && (!until || ex.date < until)) until = ex.date;
  }
  return until;
}
/** a fight or boss on this island was won (settled ones too) */
function islandWon(subj) {
  const on = recs => Object.keys(recs || {}).some(k => { const r = recs[k], pk = cur.packs[k.slice(0, k.indexOf('#'))]; return !!(r && r.won && pk && subjectOf(pk) === subj); });
  return on(cur.prog.fights) || on(cur.prog.bosses);
}
/** the look for a fight on this island: { look: 'run'|'room'|'arena', show: the switch is shown, why: null|'off'|'lock'|'other'|'test'|'nowin',
    until: the test date, seen: (test lock) the switch would show without it, so the kid sees the lock line instead } */
function runState(subj) {
  const kampf = why => ({ look: 'arena', show: false, why }), off = looksOff();
  if (typeof RN === 'undefined') return kampf('off'); // no run.js: Kampf everywhere
  if (off.run && off.room) return kampf('lock'); // the parent turned both looks off
  if (!runPacks(subj)) return kampf('other'); // 2.11: every island with packs a run can use
  const until = testLock(subj); if (until) return Object.assign(kampf('test'), { until, seen: devRun() || islandWon(subj) });
  if (!devRun() && !islandWon(subj)) return kampf('nowin'); // a developer test run shows it at once
  return { look: pickOf(showsOf(), subj), show: true, why: null };
}
/** the kid switch "⚔️ Kampf | 🏃 Lauf | 🏰 Schatzräume" of an island (2.11: only the looks that are on). Tapping a side that
    is not selected stores it; the selected side does nothing. "Neu!" on Lauf until the child picked a side once on any island
    (settings.show is empty), on Schatzräume (2.9) until the child picked it once anywhere (settings.roomTried is empty) */
function lookSwitch(subj) {
  const st = cur.prog.settings, sh = showsOf(), on = pickOf(sh, subj), tried = plainObj(st.roomTried) ? st.roomTried : {};
  const pick = look => {
    if (look === on) return;
    st.show = Object.assign({}, sh, { [subj]: look });
    if (look === 'room' && !ownKey(tried, subj)) st.roomTried = Object.assign({}, tried, { [subj]: 1 });
    saveProg(); render();
  };
  const neu = () => [' ', el('span', { class: 'pill good neu' }, 'Neu!')]; // a new span per tab: one element cannot sit in two tabs
  const tab = (look, label, extra) => el('button', { class: 'ptab' + (look === on ? ' sel' : ''), role: 'tab', 'aria-selected': look === on ? 'true' : 'false', onclick: () => pick(look) }, label, extra);
  const off = looksOff(), names = ['Kampf', !off.run && 'Lauf', !off.room && 'Schatzräume'].filter(Boolean);
  return el('div', { class: 'ptabs look', role: 'tablist', 'aria-label': names.slice(0, -1).join(', ') + ' oder ' + names[names.length - 1] },
    tab('arena', '⚔️ Kampf'), off.run ? null : tab('run', '🏃 Lauf', Object.keys(sh).length ? null : neu()),
    off.room ? null : tab('room', '🏰 Schatzräume', on === 'room' || Object.keys(tried).length ? null : neu()));
}
/** 2.9: the words of a look: the fight button, "Nochmal", the next one */
const LOOKW = { arena: { btn: '⚔️ Kampf', again: '⚔️ Nochmal kämpfen', next: '⚔️ Nächster Kampf: ', ic: '⚔️' },
  run: { btn: '🏃 Lauf', again: '🏃 Nochmal laufen', next: '🏃 Nächster Lauf: ', ic: '🏃' },
  room: { btn: '🏰 Schatzraum', again: '🏰 Nochmal erkunden', next: '🏰 Nächster Schatzraum: ', ic: '🏰' } };
const lookW = look => LOOKW[look] || LOOKW.arena;
/** the parent's pace line: the last 7 days on one island, runs and treasure rooms against fights (fight kinds only, no times tables,
    no Test-Check). Per minute = answers / minutes from start to end; per practice minute = answers / practice minutes */
function runPace(subj, now) {
  const t0 = (now || Date.now()) - 7 * DAY, out = { run: { k: 0, n: 0, ms: 0, secs: 0 }, room: { k: 0, n: 0, ms: 0, secs: 0 }, arena: { k: 0, n: 0, ms: 0, secs: 0 } };
  for (const s of cur.prog.sessions || []) {
    if (!s || !(s.at > t0) || !s.fight) continue;
    const arg = String(s.arg == null ? '' : s.arg);
    let sj = null;
    if (['fight', 'rematch', 'boss'].includes(s.mode)) { const pk = cur.packs[arg.split('#')[0]]; if (!pk || Q.perfectPack(pk)) continue; sj = subjectOf(pk); }
    else if (s.mode === 'mistakes') sj = arg;
    else if (s.mode === 'fehlerart') sj = arg.split('|')[0];
    if (!sj || sj !== subj) continue;
    const o = out[s.fight.show === 'run' ? 'run' : s.fight.show === 'room' ? 'room' : 'arena'];
    o.k++; o.n += s.n || 0; o.ms += Math.max(0, (s.end || s.at) - s.at); o.secs += s.secs || 0;
  }
  const r1 = x => (Math.round(x * 10) / 10).toFixed(1);
  const part = (o, one, many) => !o.k ? `no ${many}` : `${o.k} ${o.k === 1 ? one : many}: ${o.ms ? r1(o.n / (o.ms / 60000)) : '–'} answers per minute (${o.secs ? r1(o.n / (o.secs / 60)) : '–'} per practice minute)`;
  out.line = `Last 7 days on ${subj}: ${part(out.run, 'run', 'runs')} · ${out.room.k || roomsOn() ? part(out.room, 'treasure room', 'treasure rooms') + ' · ' : ''}${part(out.arena, 'fight', 'fights')}`;
  return out;
}
/** a run is possible somewhere (Finish Line's avail): it does not change around test weeks */
function runAvail() { return typeof RN !== 'undefined' && !looksOff().run && subjects().some(runPacks); }
/** the look of a fight plan: Kampf for the Test-Check, times tables and wherever runState says so */
function lookFor(spec) {
  try {
    const pk = spec.pid ? cur.packs[spec.pid] : null;
    if (spec.kind === 'check' || spec.timed || (pk && Q.perfectPack(pk))) return 'arena';
    const lk = runState(spec.subj).look;
    return lk === 'run' || lk === 'room' ? lk : 'arena';
  } catch (e) { return 'arena'; } // the look never stops a fight
}
/** a fight's questions and look (spec.show, 2.7). fight | rematch | boss: arg "packId#questId#fightId"; mistakes: the
    subject; fehlerart: "subject|type" (one fight of at most 12) */
function fightPlan(mode, arg) {
  const plan = planOf(mode, arg);
  if (plan && plan.spec) plan.spec.show = lookFor(plan.spec);
  return plan;
}
function planOf(mode, arg) {
  if (mode === 'check') { // 2.4 Test-Check, arg = the pack id
    const pk = cur.packs[arg], c = pk && checkOf(pk);
    if (!c || c.done) return null;
    const scenes = G.sceneIds('');
    return { queue: shuffleLight(checkPick(c.pool)).map(x => ({ key: x.key })),
      spec: { kind: 'check', timed: true, pid: pk.id, qid: null, fid: 'check', subj: subjectOf(pk), title: 'Test-Check: ' + c.ex.title,
        foe: Q.foeOf('check|' + pk.id + '|' + dayStr()), scene: scenes.length ? scenes[Q.hash(pk.id + dayStr()) % scenes.length] : null, idx: 0, total: 1 } };
  }
  if (mode === 'fight' || mode === 'rematch' || mode === 'boss') {
    const [pid, qid, fid] = String(arg).split('#'), fd = Q.find(pid, qid, fid);
    if (!fd) return null;
    const { pack, q } = fd, subj = subjectOf(pack), total = q.fights.length + (q.boss.length ? 1 : 0);
    const base = { pid, qid, subj, total };
    if (mode === 'boss') {
      if (!Q.questState(pack, q).bossOpen) return null;
      // 2.3: the boss asks its open questions (wrong, too slow, new); all done: a replay of up to 10 of them
      // 3–4 questions: the quest's open questions come along to make 5 (a replay never steps a box up), never done ones
      const pf = Q.perfectPack(pack), open = pf ? [] : Q.openOf(pack, q.boss).slice(0, Q.BOSS_N);
      const ids = open.length ? open : Q.bossIds(pack, q), pool = q.fights.flatMap(f => f.ids);
      const fill = ids.length < 5 ? weakest(pack, pf ? pool : Q.openOf(pack, pool), 5 - ids.length, ids) : [];
      return { queue: queueOf(pack, Q.perfectPack(pack) ? shuffle(ids) : ids).concat(queueOf(pack, fill, { replay: true })),
        spec: Object.assign(base, { kind: 'boss', fid: 'boss', title: q.title + ' – Endgegner', foe: Q.bossFor(pack, q), scene: Q.sceneFor(pack, q, total - 1, total), idx: total - 1 }) };
    }
    const f = fd.f; if (!f) return null;
    const idx = q.fights.indexOf(f);
    // 2.3, the parent's rule: what was right in time is not asked again. A rematch, a lost fight played again and a fight
    // not won yet ask only the open questions (wrong, too slow, never answered); nothing open: the whole fight (a replay
    // for stars). Times tables keep the whole fight: their coin needs every question right in one run.
    let ids = f.ids;
    if (!Q.perfectPack(pack) && (mode === 'rematch' || !(Q.fightRec(pack, f.id) || {}).won)) { const open = Q.openIds(pack, f); if (open.length) ids = open; }
    // times tables: a new order every run (in the pack's order they could just count up)
    return { queue: queueOf(pack, Q.perfectPack(pack) ? shuffle(ids) : ids), spec: Object.assign(base, { kind: mode === 'rematch' ? 'rematch' : 'fight', fid: f.id, title: f.title, foe: Q.foeFor(pack, q, idx), scene: Q.sceneFor(pack, q, idx, total), idx }) };
  }
  const subj = String(arg || '').split('|')[0], tag = mode === 'fehlerart' ? String(arg).split('|')[1] : null, n = 12;
  const all = allEntries().filter(x => subjectOf(x.pack) === subj && !drill(x) && Q.visible(x.pack, x.item)), base = all.filter(x => !x.item.more);
  let out;
  if (tag) {
    const has = x => (x.item.fehler || []).includes(tag) || (x.rec && (x.rec.fe || []).includes(tag));
    const inT = base.filter(has);
    out = inT.filter(inMistake).concat(shuffle(inT.filter(x => !inMistake(x) && !(x.rec && x.rec.box >= SAFE))).sort((a, b) => (a.rec ? a.rec.box : 1) - (b.rec ? b.rec.box : 1))).slice(0, n);
  } else {
    out = all.filter(inMistake).sort((a, b) => ((b.rec.last !== 'right') - (a.rec.last !== 'right')) || (b.rec.wrong - a.rec.wrong) || ((b.rec.lastAt || 0) - (a.rec.lastAt || 0))).slice(0, n);
    // train the most frequent mistake types with other items of the same type
    const types = fehlerStats(subj).slice(0, 3).map(f => f.id);
    if (types.length && out.length < n) {
      const have = new Set(out.map(x => x.key));
      const trainers = shuffle(base.filter(x => !have.has(x.key) && (x.item.fehler || []).some(t => types.includes(t)) && !(x.rec && x.rec.box >= SAFE)))
        .sort((a, b) => (a.rec ? a.rec.box : 1) - (b.rec ? b.rec.box : 1));
      out = out.concat(trainers.slice(0, n - out.length));
    }
  }
  const scenes = G.sceneIds('');
  return { queue: shuffleLight(out).map(x => ({ key: x.key })),
    spec: { kind: 'fehler', pid: null, qid: null, fid: tag || 'fehler', subj, title: tag ? (fehlerartObj(tag).title || tag) : 'Meine Fehler besiegen',
      foe: Q.foeOf('fehler|' + subj + '|' + (tag || '') + '|' + dayStr()), scene: scenes.length ? scenes[Q.hash(subj + dayStr()) % scenes.length] : null, idx: 0, total: 1 } };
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
  const plan = fightPlan(mode, arg);
  if (!plan || !plan.queue.length) { toast({ check: 'Der Test-Check ist heute schon geschafft.', mistakes: 'Keine offenen Fehler – super!', fehlerart: 'Dazu gibt es gerade nichts zu üben.', boss: 'Der Endgegner wartet, bis alle Kämpfe gewonnen sind.' }[mode] || 'Hier gibt es gerade nichts zu kämpfen.'); return; }
  const begin = () => {
    G.leave();
    S = { mode, arg, queue: plan.queue, i: 0, start: Date.now(), right: 0, wrong: 0, partial: 0, wrongKeys: [], slowKeys: [], calmKeys: [], secs: 0 };
    G.setup(S, plan.spec);
    go('practice');
  };
  // 2.8 Lauf: "who runs today?" first (only heroes with run and jump; 2.9: also for Schatzräume); a Kampf starts at
  // once. From the end screen (next run, the boss, once more) the same hero runs on: the child picked when entering
  if ((plan.spec.show === 'run' || plan.spec.show === 'room') && view !== 'summary' && typeof G.runHeroPicker === 'function') G.runHeroPicker(plan.spec.subj, begin, plan.spec.show); else begin();
}
function addSeconds(sec) {
  const d = dayStr(); cur.prog.days[d] = (cur.prog.days[d] || 0) + sec; S.secs += sec;
}
/** writes the session record once per fight, as soon as the outcome is decided (last answer, or leaving), so closing
    the app on that screen loses nothing. G.book writes the fight's win, stars, boss points and a recap's stars. */
function bookSession(full) {
  if (!S || S.booked) return;
  S.booked = true;
  const Gm = S.game, res = Gm ? G.book(S) : null;
  cur.prog.sessions.push({ at: S.start, end: Date.now(), mode: S.mode, arg: S.arg != null ? String(S.arg).slice(0, 80) : undefined, full, n: S.right + S.wrong + S.partial, right: S.right, wrong: S.wrong, partial: S.partial, slow: (S.slowKeys || []).filter(k => !S.wrongKeys.includes(k)).length, size: Gm && Gm.kind === 'check' ? Gm.n : undefined, secs: Math.round(S.secs),
    fight: Gm ? Object.assign({ kind: Gm.kind, won: !!Gm.won, stars: res ? res.stars : 0, coins: Gm.coins, ko: Gm.kosHere + (Gm.ko ? 1 : 0) },
      Gm.show === 'run' || Gm.show === 'room' ? { show: Gm.show, moveSecs: Math.round(S.moveSecs || 0) } : null, // 2.7: only runs and (2.9) rooms (VS, walks and show waits, not practice time)
      Gm.pieces ? { pieces: Gm.pieces } : null) : undefined }); // 2.7: Goldsplitter of this fight, only when it gave some
  cur.prog.sessions = cur.prog.sessions.slice(-300);
  saveProg();
}
function finishSession() {
  if (!S) return;
  G.leave(); // the fight's timers end with it
  bookSession(!!(S.game && S.game.ended));
  // the weekly cup is checked here, where the summary shows it; an app closed before that gets it at the next start
  S.weekDone = S.weekDone || checkWeek();
  go('summary');
}
function streak() {
  let n = 0; const d = new Date();
  if (!((cur.prog.days[dayStr(d)] || 0) >= 60)) d.setDate(d.getDate() - 1);
  while ((cur.prog.days[dayStr(d)] || 0) >= 60) { n++; d.setDate(d.getDate() - 1); }
  return n;
}
/** 2.6 stickers (badges.js): every call is guarded; a sticker bug never breaks a screen or a fight */
function stk(f, ...a) { try { return typeof B !== 'undefined' && typeof B[f] === 'function' ? B[f](...a) : null; } catch (e) { try { console.warn('stickers', e); } catch (x) { /* none */ } return null; } }

/* ------------------------------------------------------------------ router */
let view = 'home', viewArg = null, shownDay = ''; // shownDay: the day the screen was drawn for
function go(v, arg) { view = v; viewArg = arg; if (history.state?.v !== v) history.pushState({ v }, ''); render(); window.scrollTo(0, 0); }
// Android's back gesture (a swipe in from the left or right screen edge) and the back button do nothing (2.2.1):
// the kids swiped by accident in the middle of a question, and "back" ended the fight or left the screen. Every
// screen has its own ← or ✕ button. The history entry is put back at once, so the next swipe lands here again.
window.addEventListener('popstate', () => { history.pushState({ v: view }, ''); });
function render() {
  try {
    if (view === 'practice') G.stopTick(); else G.leave();
    if (pendingReload && !busyView()) { location.reload(); return; }
    // a developer test run ends before the parent page, the import or the profile list (they work on the real data)
    if (sandbox && (view === 'parent' || view === 'import' || view === 'profiles')) endTestRun(false);
    devHud();
    shownDay = dayStr();
    const app = $('#app'); app.innerHTML = '';
    if (!meta.profiles.length) { add(app, viewWelcome()); return; }
    if (!cur || cur.pid !== meta.active) loadProfile(meta.active);
    const views = { home: viewHome, subject: viewSubject, quest: viewQuest, practice: viewPractice, summary: viewSummary, profiles: viewProfiles, parent: viewParent, import: viewImport, me: viewMe,
      album: () => stk('viewAlbum', viewArg) || viewHome() }; // 2.6 stickers: the album (badges.js); switched off: home
    if (sandbox && !busyView()) add(app, devBar());
    add(app, (views[view] || viewHome)());
    // a fight page has a sticky stage: focused fields and feedback must scroll in below it (html scroll-padding-top)
    document.documentElement.classList.toggle('fight', view === 'practice' && !!(S && S.game));
  } catch (e) { viewRescue(e); }
}
/* 2.5: a screen that cannot be drawn (a broken pack, broken saved data, a bug) must not leave a white page. The rescue
   screen uses none of the normal screens: start again, save a backup, or set a pack aside. */
function viewRescue(err) {
  try { console.error(err); } catch (e) { /* no console */ }
  try { G.leave(); } catch (e) { /* the game may be the broken part */ }
  document.documentElement.classList.remove('fight');
  const app = $('#app'); app.innerHTML = '';
  const pid = meta.active, packs = store.get('lz.packs.' + pid, {}) || {};
  const msg = String((err && err.message) || err || 'unknown error').slice(0, 200);
  // back to the start: the child who was playing (a crash on another child's parent tab must not hand over the game)
  const home = () => { parentRestore(); cur = null; view = 'home'; render(); };
  const setAside = k => withPin(() => {
    const all = store.get('lz.packs.' + pid, {}) || {}, pk = all[k];
    if (!confirm(`Set the pack "${(pk && pk.title) || k}" aside? Progress for its items is kept; the parent page lists it under "Set aside".`)) return;
    // the pack leaves the pack list first (that frees room); if it cannot be stored aside, it goes back: never lost
    delete all[k]; if (!store.set('lz.packs.' + pid, all)) return;
    if (!store.set('lz.bad.' + pid, Object.assign(store.get('lz.bad.' + pid, {}) || {}, { [k]: { pack: pk, why: 'set aside on the rescue screen: ' + msg, at: Date.now() } }))) { all[k] = pk; store.set('lz.packs.' + pid, all); return; }
    // the same pack in the next update file stays away; a changed version is ticked to come back (updateImport)
    const pg = store.get('lz.prog.' + pid, null); if (pg && typeof pg === 'object') { (pg.removed = pg.removed || {})[k] = Date.now(); store.set('lz.prog.' + pid, pg); }
    home();
  });
  const others = (meta.profiles || []).filter(p => p && p.id !== pid);
  add(app, el('div', { class: 'card' },
    el('h2', null, '😵 Hoppla – das hat nicht geklappt.'),
    el('p', null, 'Bitte zeig das einem Erwachsenen.'),
    el('div', { class: 'row' },
      el('button', { class: 'btn-pri', onclick: home }, 'Zum Start'),
      el('button', { onclick: () => location.reload() }, 'Neu laden')),
    // the other children can go on playing on their own profiles
    others.length ? el('div', { class: 'row wrap' }, others.map(o => el('button', { onclick: () => { setParentFrom(null); parentTab = null; meta.active = o.id; saveMeta(); cur = null; view = 'home'; render(); } }, 'Weiter als ' + String(o.name || '?')))) : null,
    el('hr'),
    el('p', { class: 'small' }, el('b', null, 'For parents: '), 'this screen could not be drawn. Try “Zum Start” first. If it comes back, download a backup. Set a pack aside only if this started right after you imported it; otherwise restore a backup or update the app.'),
    el('p', { class: 'small muted' }, 'Error: ' + msg),
    el('div', { class: 'row wrap' }, el('button', { onclick: () => withPin(downloadBackup) }, 'Download backup'), el('button', { onclick: () => withPin(restoreBackup) }, 'Restore backup')),
    Object.keys(packs).length ? el('p', { class: 'small' }, el('b', null, 'Packs on this profile:')) : null,
    Object.entries(packs).map(([k, pk]) => el('div', { class: 'list-item' }, el('div', { class: 'spacer small' }, String((pk && pk.title) || k)),
      el('button', { class: 'btn-sm btn-danger', onclick: () => setAside(k) }, 'Set aside')))));
}
// an error inside a button or timer does not blank the screen, but it must not pass silently either
let lastErrToast = 0;
function errToast(e) { if (Date.now() - lastErrToast < 5000) return; lastErrToast = Date.now(); toast('Fehler: ' + String((e && e.message) || e || '?').slice(0, 120), 5000); }
window.addEventListener('error', e => { if (e && e.error) errToast(e.error); });
window.addEventListener('unhandledrejection', e => { try { console.warn('unhandled', e && e.reason); } catch (x) { /* none */ } }); // e.g. sound or speech the phone refused: no message for the child
/** o.close: the close button's label (the English sticker sheets); o.lang: the box's language ('en': English voice) */
function modal(content, o) {
  const m = $('#modal'); m.innerHTML = '';
  modalOnClose = (o && o.onClose) || null; // 2.6: e.g. the sticker welcome is used up only when it is closed (a box replaced by another one is not closed: it waits)
  const box = el('div', { class: 'sheetbox', lang: o && o.lang }, el('div', { class: 'row' }, el('div', { class: 'spacer' }), el('button', { class: 'btn-ghost', onclick: closeModal }, (o && o.close) || 'Schließen ✕')), content);
  add(m, box); m.classList.remove('hidden');
  m.onclick = e => { if (e.target === m) closeModal(); };
}
let modalOnClose = null;
function closeModal() { $('#modal').classList.add('hidden'); $('#modal').innerHTML = ''; const f = modalOnClose; modalOnClose = null; if (f) try { f(); } catch (e) { /* none */ } }

/* ------------------------------------------------------------------ mini markdown (no HTML injection) */
/** maths packs (2.1): fractions in texts are drawn stacked. Subject "Mathe…" or "math": true ("math": false turns it off) */
function mathOn(pack) { return !!pack && (pack.math === true || (pack.math !== false && /^mathe/i.test(pack.subject || ''))); }
function txt(pack, s) { return mathOn(pack) ? MX.text(s) : s; }
function inline(text, math) { const parts = String(text).split('**'); const t = s => (math ? MX.text(s) : s); return parts.map((p, i) => (i % 2 ? el('strong', null, t(p)) : t(p))); }
/** simple markdown of rule sheets; math: fractions drawn stacked (maths packs) */
function md(src, math) {
  const il = s => inline(s, math);
  const root = el('div', { class: 'sheet' }); let list = null, table = null, olist = null;
  const flush = () => { list = null; table = null; olist = null; };
  for (const raw of String(src).split('\n')) {
    const line = raw.trimEnd();
    if (!line.trim()) { flush(); continue; }
    if (line.startsWith('## ')) { flush(); add(root, el('h3', null, il(line.slice(3)))); continue; }
    if (/^\|/.test(line)) {
      if (/^\|[\s|:-]+\|?$/.test(line)) continue;
      const cells = line.replace(/^\||\|$/g, '').split('|').map(c => c.trim());
      if (!table) { table = el('table'); add(root, table); add(table, el('tr', null, cells.map(c => el('th', null, il(c))))); }
      else add(table, el('tr', null, cells.map(c => el('td', null, il(c)))));
      continue;
    }
    if (line.startsWith('- ')) { if (!list) { flush(); list = el('ul'); add(root, list); } add(list, el('li', null, il(line.slice(2)))); continue; }
    if (/^\d+\. /.test(line)) { if (!olist) { flush(); olist = el('ol'); add(root, olist); } add(olist, el('li', null, il(line.replace(/^\d+\. /, '')))); continue; }
    flush(); add(root, el('p', null, il(line)));
  }
  return root;
}
function showSheet(tid, pk) {
  const t = topicObj(tid, pk);
  const mp = pk || Object.values(cur.packs).find(p => (p.topics || []).some(x => x.id === tid));
  const body = el('div', null, el('h2', null, t ? t.title : tid));
  if (t && t.sheet) add(body, md(t.sheet, mathOn(mp)));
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
/** a question's state in one word: neu | falsch | halb | langsam (right, not in time: comes back) | nt (right after a
    K.O. without the clock: comes back) | einmal (missed twice
    or more: right once, needs a second right answer in a row for "Meine Fehler besiegen") | fixed | ok. One rule for pills and the report. */
function statusOf(rec) {
  if (!rec || !rec.seen) return 'neu';
  if (rec.last !== 'right') return rec.last === 'partial' ? 'halb' : 'falsch';
  if (!Q.doneRec(rec)) return rec.nt ? 'nt' : 'langsam';
  if (!missesOf(rec)) return 'ok';
  return inMistake({ rec }) ? 'einmal' : 'fixed';
}
const STATUS_DE = { neu: 'neu', falsch: 'üben', halb: 'üben', langsam: 'zu langsam', nt: 'ohne Zeit', fixed: 'sitzt ✓', einmal: 'noch 1×', ok: 'sitzt ✓' };
const STATUS_EN = { neu: 'new', falsch: 'wrong', halb: 'half right', langsam: 'too slow', nt: 'untimed', fixed: 'fixed ✓', einmal: 'right 1×, needs 2', ok: 'done ✓' };
const STATUS_CLS = { neu: '', falsch: ' bad', halb: ' bad', langsam: ' part', nt: ' part', fixed: ' good', einmal: ' part', ok: ' good' };
function statusPill(rec, en) { const s = statusOf(rec); return el('span', { class: 'pill' + STATUS_CLS[s] }, (en ? STATUS_EN : STATUS_DE)[s]); }

/* ------------------------------------------------------------------ views: welcome / profiles */
const EMOJI = ['🦊', '🦉', '🐢', '🐬', '🦁', '🐼', '🚀', '⚽', '🎸', '🐉', '🦅', '🐺'];
function profileForm(onSave, initial = {}) {
  const pic = { emoji: initial.emoji || EMOJI[meta.profiles.length % EMOJI.length], avatar: initial.avatar || null };
  const name = el('input', { type: 'text', placeholder: 'Vorname', value: initial.name || '', maxlength: 20, autocomplete: 'off' });
  return el('div', null, el('label', null, 'Name'), name, el('p', null, 'Wähle ein Bild:'), picGrid(pic, v => Object.assign(pic, v)),
    el('p'), el('button', { class: 'btn-pri btn-big', onclick: () => { const n = name.value.trim(); if (!n) { toast('Bitte einen Namen eingeben.'); return; } onSave({ name: n, emoji: pic.emoji, avatar: pic.avatar }); } }, initial.name ? 'Speichern' : 'Los geht’s'));
}
function addProfile({ name, emoji, avatar }) { const p = { id: uid(), name, emoji, avatar: avatar || null }; meta.profiles.push(p); meta.active = p.id; saveMeta(); cur = null; return p; }
function viewWelcome() {
  return el('div', null, el('img', { class: 'logo', src: 'icons/logo.png', alt: 'Lernzeit' }), el('h1', { class: 'center' }, 'Willkommen bei Lernzeit'),
    el('p', { class: 'center muted' }, 'Üben, was in der Schule wirklich drankommt.'),
    el('div', { class: 'card' }, el('h2', null, 'Wer lernt hier?'), profileForm(p => { addProfile(p); go('home'); })),
    el('div', { class: 'card' }, el('p', { class: 'small muted' }, 'Hast du ein Backup? '), el('button', { class: 'btn-sm', onclick: () => restoreBackup() }, 'Backup wiederherstellen')));
}
function viewProfiles() {
  const box = el('div', null, topBack('Wer lernt?'));
  for (const p of meta.profiles) add(box, el('div', { class: 'card row', onclick: () => { meta.active = p.id; saveMeta(); cur = null; stk('holdWelcome'); go('home'); } },
    avatarEl(p), el('div', { class: 'spacer hello' }, p.name), p.id === meta.active ? el('span', { class: 'pill good' }, 'aktiv') : null));
  add(box, el('button', { class: 'btn-big', onclick: () => withPin(() => modal(el('div', null, el('h2', null, 'Neues Profil'), profileForm(p => { addProfile(p); closeModal(); go('home'); })))) }, '+ Neues Profil'));
  return box;
}
/** round profile picture: a fighter's face (profile.avatar), or the emoji */
function avatarEl(p, onclick, label) {
  const s = p.avatar && G.faceSrc(p.avatar);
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
  Französisch: ['rosa', 'obstgarten'], Sonstiges: ['gold', 'koralle'], 'Dooms Day': ['krater', 'lava', 'vulkan'],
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
/** recaps of the last week that have no stars yet, newest first */
function openDays() {
  return Object.values(cur.packs).filter(pk => isDaily(pk) && !cur.prog.dayStars[pk.id] && daysUntil(pk.daily.date) >= -6 && daysUntil(pk.daily.date) <= 0 && Q.questsOf(pk).length)
    .sort((a, b) => b.daily.date.localeCompare(a.daily.date));
}
function weekStart(off = 0) { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (d.getDay() + 6) % 7 + 7 * off); return d; }
function weekStats(off = 0) {
  const ws = weekStart(off), we = new Date(ws); we.setDate(we.getDate() + 7);
  let secs = 0, days = 0;
  for (const d = new Date(ws); d < we; d.setDate(d.getDate() + 1)) { const x = cur.prog.days[dayStr(d)] || 0; secs += x; if (x >= 300) days++; }
  const ss = cur.prog.sessions.filter(x => x.at >= ws.getTime() && x.at < we.getTime());
  // wins: fights won (2.0); sessions of older versions count as before (a boss beaten, a calm round played to the end)
  return { key: dayStr(ws), ws, we, mins: Math.round(secs / 60), days, wins: ss.filter(x => x.mode === 'check' ? false : x.fight ? !!x.fight.won : x.game ? !!x.game.won : 'full' in x ? !!x.full : x.n > 0).length };
}
/** weekly goals of week `off` (0 = this week): practise on 5 days, beat last week's minutes, win 5 fights, all recaps of the week */
function weekGoals(off = 0) {
  const now = weekStats(off), last = weekStats(off - 1);
  const minGoal = Math.min(150, Math.max(45, Math.ceil(last.mins * 11 / 50) * 5)); // +10 %, in steps of 5 (whole numbers: no rounding slip)
  const goals = [
    { icon: '📅', text: 'An 5 Tagen mindestens 5 Minuten üben', have: now.days, need: 5 },
    { icon: '⏱️', text: `${minGoal} Minuten lernen`, sub: last.mins ? `Letzte Woche: ${last.mins} ${last.mins === 1 ? 'Minute' : 'Minuten'} – schaffst du mehr?` : null, have: now.mins, need: minGoal },
    { icon: '⚔️', text: '5 Kämpfe gewinnen', have: now.wins, need: 5 },
  ];
  const recaps = Object.values(cur.packs).filter(pk => isDaily(pk) && examTs(pk.daily.date) >= now.ws.getTime() && examTs(pk.daily.date) < now.we.getTime() && Q.questsOf(pk).length);
  // a past week counts only the recaps finished by its Sunday: one played later is practice, not a late cup
  const done = pk => cur.prog.dayStars[pk.id] && (off >= 0 || ((cur.prog.dayAt || {})[pk.id] || 0) < now.we.getTime());
  if (recaps.length) goals.push({ icon: '🏝️', text: 'Alle Tagesarbeiten dieser Woche', have: recaps.filter(done).length, need: recaps.length });
  return { goals, now, last, done: goals.every(x => x.have >= x.need) };
}
/** all weekly goals reached: once per week a cup. Every week since the last check is settled, so a week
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
    g.weeks[w.now.key] = 1; paid.push(w.now.key);
  }
  if (paid.length) G.emit('week-cup', { keys: paid.slice(), n: Object.keys(g.weeks).length }); // 2.6 stickers: Cup Collector
  const moved = g.weekSeen !== now; g.weekSeen = now;
  if (paid.length || moved) saveProg();
  return paid.length ? { keys: paid, now } : null;
}
/** what paid weeks say (checkWeek's answer): which week */
function weekWin(res) {
  const n = res.keys.length, k = res.keys[0], thisWeek = res.keys.includes(res.now);
  const title = n > 1 ? `${n} Wochen mit allen Wochenzielen geschafft!` : thisWeek ? 'Alle Wochenziele geschafft!'
    : k === dayStr(weekStart(-1)) ? 'Du hast letzte Woche alle Wochenziele geschafft!' : `Du hast in der Woche vom ${fmtDate(k)} alle Wochenziele geschafft!`;
  return { title: '🏆 ' + title, thisWeek, where: thisWeek ? 'schau in dein Profil.' : n > 1 ? 'die Pokale sind in deinem Profil.' : 'der Pokal ist in deinem Profil.' };
}
function records() {
  const days = cur.prog.days, ds = Object.keys(days).filter(k => days[k] >= 60).sort();
  let best = 0, run = 0, prev = null;
  for (const k of ds) { const t = examTs(k); run = prev != null && Math.round((t - prev) / DAY) === 1 ? run + 1 : 1; best = Math.max(best, run); prev = t; }
  return {
    streak: best,
    right: Object.values(cur.prog.items).reduce((a, r) => a + (r.right || 0), 0) + (cur.prog.rightArch || 0), // archived recaps keep their count
    mins: Math.round(Object.values(days).reduce((a, x) => a + x, 0) / 60),
    stars: Object.values(cur.prog.fights || {}).reduce((a, f) => a + (f.won ? f.stars || 1 : 0), 0),
  };
}

/* ------------------------------------------------------------------ view: home */
const SUBJECT_ICON = { Latein: '🏛️', Deutsch: '✏️', Englisch: '💂', Mathe: '➗', Sachkunde: '🌱', Sonstiges: '📚' };
const iconOf = subj => SUBJECT_ICON[subj] || '📘';
function whenText(ex) { return !ex.date ? 'Datum noch offen' : ex.left === 0 ? 'heute!' : ex.left === 1 ? 'morgen' : `in ${ex.left} Tagen`; }
/* 2.4 Test-Check, the parent's decision: from CHECK_DAYS days before a test with a date, once a day, CHECK_N questions of
   the test that are already done (right in time): the ones once wrong, half right or too slow first, and in each group
   questions not checked yet before those checked earlier. Each runs with the clock (no coins, items or K.O.); a wrong or
   too slow answer opens it again. Not for times tables (Q.perfectPack) or daily recaps (no test). */
const CHECK_DAYS = 3, CHECK_N = 10, CHECK_MIN = 5;
function checkOf(pk) {
  const ex = activeExam(pk);
  if (!ex || !ex.date || ex.left == null || ex.left > CHECK_DAYS || Q.perfectPack(pk)) return null;
  const done = (cur.prog.tcheck || {})[pk.id] === dayStr(), pool = focusEntries(pk).filter(x => Q.doneRec(x.rec));
  if (!done && pool.length < CHECK_MIN) return null;
  return { pk, ex, done, n: Math.min(CHECK_N, pool.length), pool };
}
function checkPick(pool) {
  // weak (once wrong, half right or too slow) before the rest; in each group not checked yet (or longest ago) first
  const weak = x => missesOf(x.rec) + (x.rec.sl || 0);
  return pool.slice().sort((a, b) => ((weak(b) > 0) - (weak(a) > 0)) || ((a.rec.ck || 0) - (b.rec.ck || 0)) || (weak(b) - weak(a)) || ((a.rec.lastAt || 0) - (b.rec.lastAt || 0))).slice(0, CHECK_N);
}
/** the test card's Test-Check line: the button, done today, or when it comes */
function checkInfo(pk, ex) {
  if (Q.perfectPack(pk)) return null; // times tables: no Test-Check
  const c = checkOf(pk);
  if (c && !c.done) return el('button', { class: 'btn-pri btn-big', onclick: () => startSession('check', pk.id) }, `📝 Test-Check: ${c.n} Fragen`);
  if (c) return el('p', { class: 'small' }, '📝 Test-Check heute gemacht ✓' + (ex.left > 0 ? (c.pool.length >= CHECK_MIN ? ' Morgen gibt es einen neuen.' : ` Morgen wieder, wenn mindestens ${CHECK_MIN} Fragen sitzen.`) : ''));
  if (ex.date && ex.left > CHECK_DAYS) return el('p', { class: 'small muted' }, `📝 Ab ${CHECK_DAYS} Tagen vor dem Test gibt es jeden Tag einen Test-Check.`);
  if (ex.date) return el('p', { class: 'small muted' }, `📝 Test-Check: erst wenn mindestens ${CHECK_MIN} Fragen sitzen.`);
  return null;
}
function checkRow(c, withSubject) {
  return el('button', { class: 'day check', onclick: () => startSession('check', c.pk.id) },
    el('span', { class: 'face emo sm' }, '📝'), withSubject ? islandPic(subjectOf(c.pk), 'mini') : null,
    el('div', { class: 'spacer' }, el('div', { class: 'small muted' }, [withSubject ? subjectOf(c.pk) : null, `${c.ex.title} ${whenText(c.ex)}`].filter(Boolean).join(' · ')),
      el('b', null, `Test-Check: ${c.n} ${c.n === 1 ? 'Frage' : 'Fragen'}`), el('div', { class: 'small muted' }, `ca. ${Math.max(2, Math.ceil(c.n / 2))} Minuten`)),
    el('span', { class: 'go' }, '⚔️'));
}
function upcomingExams(packs) { return packs.map(pk => ({ pk, ex: activeExam(pk) })).filter(o => o.ex).sort((a, b) => (a.ex.date ? examTs(a.ex.date) : 9e15) - (b.ex.date ? examTs(b.ex.date) : 9e15)); }
function focusEntries(pk) { return allEntries().filter(x => x.pack === pk && !x.item.more && inFocus(x) && Q.visible(x.pack, x.item)); }
/** a fighter's round face (bad guy, boss, hero, helper), the emoji without graphics */
function faceEl(id, cls) {
  const s = id && G.faceSrc(id);
  return s ? el('img', { class: 'face ' + (cls || 'sm'), src: s, alt: '' }) : el('span', { class: 'face emo ' + (cls || 'sm') }, G.emojiOf(id));
}

/* ------------------------------------------------------------------ folding cards (2.3): island page and parent page */
// which cards are open, per profile and on this device only (key outside "lz.", so backups do not carry it)
const foldState = (() => { try { return JSON.parse(localStorage.getItem('lzui') || '{}') || {}; } catch (e) { return {}; } })();
const foldKey = key => key[0] === '*' ? key : (meta.active || '') + '|' + key; // '*': the same for every profile (App tab)
function foldSet(key, on) {
  foldState[foldKey(key)] = on ? 1 : 0; // 2.6: a card closed by hand stays closed, also one that starts open (open0)
  if (sandbox) return; // a developer test run keeps its open cards in memory only
  try { localStorage.setItem('lzui', JSON.stringify(foldState)); } catch (e) { /* a full storage only forgets the open cards */ }
}
/** a card that folds open: the head shows a picture, the title, one line and the numbers on the right (like the
    island cards on the home screen); tap opens or closes it. The body is built when it is first opened.
    o: { key, pic, title, sub (text or nodes), stats: [texts], cls, body: () => nodes, open0: open the first time } */
function foldCard(o) {
  const card = el('div', { class: 'card fold' + (o.cls ? ' ' + o.cls : '') }), body = el('div', { class: 'fbody' });
  const stats = (o.stats || []).filter(Boolean);
  const head = el('button', { class: 'fhead', 'aria-expanded': 'false' }, o.pic || null,
    el('div', { class: 'ftext' }, el('b', null, o.title), o.sub ? el('div', { class: 'small muted' }, o.sub) : null),
    stats.length ? el('div', { class: 'fstats' }, stats.map(t => el('span', null, t))) : null, el('span', { class: 'chev', 'aria-hidden': 'true' }, '›'));
  let built = false;
  const set = on => {
    if (on && !built) { built = true; add(body, o.body()); }
    card.classList.toggle('open', on); head.setAttribute('aria-expanded', on ? 'true' : 'false');
  };
  head.addEventListener('click', () => { const on = !card.classList.contains('open'); set(on); foldSet(o.key, on); });
  add(card, head, body);
  set(foldKey(o.key) in foldState ? !!foldState[foldKey(o.key)] : !!o.open0);
  return card;
}
/** the picture of a folding card: an emoji tile, or a fighter's face with a small emoji badge */
const tileEl = (emoji, cls) => el('span', { class: 'ftile' + (cls ? ' ' + cls : '') }, emoji);
const facePic = (id, badge) => el('span', { class: 'fpic' }, faceEl(id, 'md'), badge ? el('span', { class: 'fbadge' }, badge) : null);
/** a pack's numbers on the island page: questions still open (not yet right in time) of all, coins won of all.
    Times tables: their coins are per fight and day, so only today's count */
function packNums(pk) {
  const qs = Q.questsOf(pk), ids = qs.flatMap(q => q.fights.flatMap(f => f.ids));
  if (Q.perfectPack(pk)) {
    let n = 0, got = 0;
    for (const q of qs) { for (const f of q.fights) { n++; if (Q.coinToday(pk, f.id)) got++; } if (q.boss.length) { n++; if (Q.coinToday(pk, 'boss:' + q.id)) got++; } }
    return { open: null, total: ids.length, coins: got, coinsAll: n, today: true };
  }
  // 2.6: a chest question counts under 🎁, not under 🪙 (its coin can never be won)
  let got = 0, coinsAll = 0, chests = 0, chestsAll = 0;
  for (const id of ids.concat(qs.flatMap(q => q.boss))) {
    const r = cur.prog.items[pk.id + '/' + id];
    if (Q.isChest(pk, id)) { chestsAll++; if (r && r.chest) chests++; } else { coinsAll++; if (r && r.coin) got++; }
  }
  return { open: Q.openOf(pk, ids).length, total: ids.length, coins: got, coinsAll, chests, chestsAll };
}
const sumNums = list => list.reduce((a, n) => ({ open: n.open == null ? a.open : (a.open || 0) + n.open, total: a.total + n.total, coins: a.coins + n.coins, coinsAll: a.coinsAll + n.coinsAll,
  chests: a.chests + (n.chests || 0), chestsAll: a.chestsAll + (n.chestsAll || 0) }), { open: null, total: 0, coins: 0, coinsAll: 0, chests: 0, chestsAll: 0 });
/** 2.13: coins and points in quarters (game.js fmtCoin; a plain number if an old game.js came with a partial upload) */
const fmtC = n => (typeof G.fmtCoin === 'function' ? G.fmtCoin(n) : String(Math.round((+n || 0) * 100) / 100));
const numStats = n => [n.open != null ? `❓ ${n.open}/${n.total}` : null, n.coinsAll ? `🪙 ${n.coins}/${n.coinsAll}${n.today ? ' heute' : ''}` : null, n.chestsAll ? `🎁 ${n.chests}/${n.chestsAll}` : null];
/** 2.6: what a fight or quest still has to win: "🪙 3 · 🎁 1" ('' = nothing left) */
const prizeText = (coins, chests) => [coins ? `🪙 ${coins}` : null, chests ? `🎁 ${chests}` : null].filter(Boolean).join(' · ');
/** the face on a pack's card: the boss of its first quest not cleared yet (the last quest's when all are) */
function packFace(pk) {
  const qs = Q.questsOf(pk); if (!qs.length) return null;
  const q = qs.find(x => !Q.questState(pk, x).cleared) || qs[qs.length - 1];
  return q.boss.length ? Q.bossFor(pk, q) : Q.foeFor(pk, q, 0);
}
function viewHome() {
  const p = profile();
  const box = el('div', null,
    el('div', { class: 'topbar' }, avatarEl(p, () => go('me'), 'Mein Profil'),
      el('div', { class: 'spacer hello' }, 'Hallo ' + p.name + '!'),
      sandbox ? null : el('button', { class: 'btn-ghost', onclick: () => withPin(() => { setParentFrom(meta.active); parentTab = null; go('parent'); }), 'aria-label': 'Eltern' }, '⚙︎ Eltern')));
  if (!Object.keys(cur.packs).length && !(cur.prog.dayArchive || []).length) {
    add(box, el('div', { class: 'card center' }, el('div', { class: 'big-emoji' }, '📦'), el('h2', null, 'Noch kein Lernpaket'),
      el('p', { class: 'muted' }, 'Mama oder Papa importieren ein Paket mit dem Stoff aus der Schule.'),
      el('button', { class: 'btn-pri', onclick: () => withPin(() => go('import')) }, 'Paket importieren')));
    if (devOn() && !sandbox) add(box, doomCard());
    return box;
  }
  const g = G.gs(), today = Math.round((cur.prog.days[dayStr()] || 0) / 60);
  add(box, el('div', { class: 'stats three' },
    el('div', { class: 'stat' }, el('b', null, '🔥 ' + streak()), el('span', { class: 'small muted' }, 'Tage in Folge')),
    el('div', { class: 'stat' }, el('b', null, String(today)), el('span', { class: 'small muted' }, today === 1 ? 'Minute heute' : 'Minuten heute')),
    el('div', { class: 'stat' }, el('b', null, '🪙 ' + fmtC(G.pointsOpen())), el('span', { class: 'small muted' }, 'Punkte offen'))));
  if (g.power) add(box, el('div', { class: 'card power' }, '⚡ Power-up bereit: Im nächsten Kampf hast du bei jeder Frage 25 % mehr Zeit!'));
  const stkSlot = el('div'); add(box, stkSlot); // 2.6 "New stickers!": filled after checkWeek below, so a cup won now shows too
  // 2.4: a Test-Check ready before a test
  const checks = Object.values(cur.packs).map(checkOf).filter(c => c && !c.done).sort((a, b) => a.ex.left - b.ex.left);
  if (checks.length) add(box, el('h2', null, '📝 Test-Check'), el('div', { class: 'card daylist' },
    el('p', { class: 'small muted' }, 'Kurz vor dem Test: Sitzen deine Fragen noch? Was nicht mehr sitzt, kommt wieder – nur das.'), checks.map(c => checkRow(c, true))));
  // bad guys that are back, from every island
  const back = subjects().flatMap(s => Q.rematches(s));
  if (back.length) add(box, el('h2', null, '↻ Sie sind zurück!'), el('div', { class: 'card daylist' }, el('p', { class: 'small muted' }, 'Nur die Fragen, die falsch, zu langsam oder neu sind.'), back.slice(0, 4).map(r => rematchRow(r, true)),
    back.length > 4 ? el('p', { class: 'small muted' }, `… und ${back.length - 4} mehr auf den Inseln`) : null));
  const todo = openDays();
  if (todo.length) add(box, el('h2', null, '📅 Tagesarbeit'), el('div', { class: 'card daylist' }, todo.slice(0, 4).map(pk => dayRow(pk, true)),
    todo.length > 4 ? el('p', { class: 'small muted' }, `… und ${todo.length - 4} mehr auf den Inseln`) : null));
  add(box, el('h2', null, 'Deine Inseln'));
  for (const subj of subjects()) add(box, islandCard(subj));
  if (devOn() && !sandbox) add(box, doomCard()); // developer mode: the test island (dev.js)
  // the app always starts here: pay a week finished in a session that was never closed
  const paidWeek = checkWeek();
  if (paidWeek) { const w = weekWin(paidWeek); setTimeout(() => toast(w.title + (w.thisWeek ? ' – ' + w.where : ''), 4000), 300); }
  add(stkSlot, stk('homeCard'));
  const w = weekGoals(), ok = w.goals.filter(x => x.have >= x.need).length;
  add(box, el('button', { class: 'card me-teaser', onclick: () => go('me') }, avatarEl(p),
    el('div', { class: 'spacer' }, el('b', null, 'Mein Profil'),
      el('div', { class: 'small muted' }, `Wochenziele: ${ok} von ${w.goals.length} geschafft`), el('div', { class: 'bar' }, el('div', { style: `width:${Math.round(100 * ok / w.goals.length)}%` }))),
    stk('newestMini'), el('span', { class: 'go' }, '›')));
  stk('welcomeMaybe');
  return box;
}
function islandCard(subj) {
  const packs = packsOf(subj), g = G.gs(), coins = g.coins[subj] || 0, hero = G.heroFor(subj);
  const archN = packs.length ? 0 : (cur.prog.dayArchive || []).filter(a => a.s === subj).length; // only archived days left
  const next = upcomingExams(packs)[0];
  const recaps = openDays().filter(pk => subjectOf(pk) === subj).length;
  const back = Q.rematches(subj).length, lost = Q.lostFights(subj).length;
  const mist = allEntries().filter(x => subjectOf(x.pack) === subj && !drill(x) && inMistake(x) && Q.visible(x.pack, x.item)).length; // hidden questions are no open mistakes
  let qn = 0, qc = 0;
  for (const pk of packs) for (const q of Q.questsOf(pk)) { qn++; if (Q.questState(pk, q).cleared) qc++; }
  const pill = next ? el('span', { class: 'pill ' + (next.ex.left != null && next.ex.left <= 3 ? 'bad' : 'part') }, whenText(next.ex))
    : recaps ? el('span', { class: 'pill part' }, '📅 ' + recaps + ' offen') : archN ? el('span', { class: 'pill' }, 'archiviert') : null;
  return el('button', { class: 'card subject', onclick: () => go('subject', subj) },
    islandPic(subj),
    el('div', { class: 'spacer' },
      el('div', { class: 'row' }, el('b', { class: 'spacer' }, subj), pill),
      archN ? null : el('div', { class: 'row isl-hero' }, faceEl(hero, 'xs'), el('span', { class: 'small' }, G.nameOf(hero)), el('span', { class: 'spacer' }), stk('chip', subj), el('b', { class: 'small' }, '🪙 ' + fmtC(coins))),
      el('div', { class: 'small muted' }, archN ? `${archN} ${archN === 1 ? 'Tag' : 'Tage'} im Archiv`
        : [next ? `${next.ex.title}: Test-Fit ${fitPct(focusEntries(next.pk))} %` + ((c => c && !c.done ? ' · 📝 Check bereit' : '')(checkOf(next.pk))) : null, qn ? `${qc}/${qn} Quests` : null, lost ? `✗ ${lost} nicht geschafft` : null, back ? `↻ ${back} zurück` : null,
          mist ? mist + ' Fehler offen' : null].filter(Boolean).join(' · ') || 'Alles erledigt 👍')));
}
/** a bad guy that is back: tap = rematch with only its open questions (wrong, too slow, or new in the pack) (2.3) */
function rematchRow(r, withSubject) {
  const foe = Q.foeFor(r.pack, r.q, r.q.fights.indexOf(r.f)), n = r.open.length;
  return el('button', { class: 'day back', onclick: () => startSession('rematch', [r.pack.id, r.q.id, r.f.id].join('#')) },
    faceEl(foe), withSubject ? islandPic(subjectOf(r.pack), 'mini') : null,
    el('div', { class: 'spacer' }, el('div', { class: 'small muted' }, [withSubject ? subjectOf(r.pack) : null, r.f.title, `${n} ${n === 1 ? 'Frage' : 'Fragen'}`].filter(Boolean).join(' · ')),
      el('b', null, G.nameOf(foe) + ' ist zurück!')),
    el('span', { class: 'go' }, '⚔️'));
}
/** a fight tried and lost (under 70 % right): tap = the fight again with only its open questions (2.3) */
function lostRow(r) {
  const foe = Q.foeFor(r.pack, r.q, r.q.fights.indexOf(r.f)), n = r.open.length;
  return el('button', { class: 'day back lost', onclick: () => startSession('fight', [r.pack.id, r.q.id, r.f.id].join('#')) },
    faceEl(foe),
    el('div', { class: 'spacer' }, el('div', { class: 'small muted' }, [r.f.title, `${n} offene ${n === 1 ? 'Frage' : 'Fragen'}`].join(' · ')),
      el('b', null, 'Revanche gegen ' + G.nameOf(foe) + '!')),
    el('span', { class: 'go' }, '⚔️'));
}
/** one row of the recap timeline: date, title, stars or fights won; tap = its quest */
function dayRow(pk, withSubject) {
  const qs = Q.questsOf(pk), sts = qs.map(q => Q.questState(pk, q)), stars = cur.prog.dayStars[pk.id] || 0;
  const nF = sts.reduce((a, s) => a + s.fights.length, 0), wonF = sts.reduce((a, s) => a + s.won, 0);
  const nQ = qs.reduce((a, q) => a + q.fights.reduce((b, f) => b + f.ids.length, 0), 0);
  const target = qs[sts.findIndex(s => !s.cleared)] || qs[0];
  return el('button', { class: 'day ' + (stars ? 'done' : wonF ? 'half' : 'new'), onclick: () => { if (target) go('quest', pk.id + '#' + target.id); } },
    el('span', { class: 'dot' }), withSubject ? islandPic(subjectOf(pk), 'mini') : null,
    el('div', { class: 'spacer' }, el('div', { class: 'small muted' }, [dayLabel(pk.daily.date), withSubject ? subjectOf(pk) : null, `${nQ} ${nQ === 1 ? 'Frage' : 'Fragen'}`].filter(Boolean).join(' · ')),
      el('b', null, pk.daily.title || pk.title)),
    stars ? starsEl(stars) : el('span', { class: 'pill ' + (wonF ? 'part' : 'bad') }, wonF ? `${wonF}/${nF} Kämpfe` : 'neu'),
    el('span', { class: 'go' }, stars ? '↻' : '⚔️'));
}
/** a quest on the island page: fights won, boss, coins still to win */
function questRow(pk, q) {
  const st = Q.questState(pk, q), nF = st.fights.length;
  const coins = st.fights.reduce((a, f) => a + f.coins, 0) + (st.hasBoss ? st.bossCoins : 0);
  const chests = st.fights.reduce((a, f) => a + (f.chests || 0), 0) + (st.hasBoss ? st.bossChests || 0 : 0);
  const pill = st.cleared ? el('span', { class: 'pill good' }, '✓ geschafft') : st.bossOpen ? el('span', { class: 'pill bad' }, '👑 Endgegner!')
    : st.won ? el('span', { class: 'pill part' }, `${st.won}/${nF}`) : el('span', { class: 'pill' }, 'neu');
  return el('button', { class: 'quest', onclick: () => go('quest', pk.id + '#' + q.id) },
    el('div', { class: 'spacer' }, el('b', null, q.title),
      el('div', { class: 'small muted' }, [`${nF} ${nF === 1 ? 'Kampf' : 'Kämpfe'}`, st.hasBoss ? '👑 Endgegner' : null,
        st.perfect ? (coins ? `🪙 heute ${coins} zu holen` : '🪙 heute alle geholt') : coins || chests ? prizeText(coins, chests) + ' zu holen' : '🪙 alle geholt'].filter(Boolean).join(' · '))),
    pill, el('span', { class: 'go' }, '›'));
}
/** a quest belongs to the test when at least half of its questions are in the test's chapters or topics */
function questInFocus(pk, q) {
  const ids = q.fights.flatMap(f => f.ids), items = ids.map(id => pk.items.find(i => i.id === id)).filter(Boolean);
  return items.filter(it => inFocus({ pack: pk, item: it })).length * 2 >= items.length;
}
function viewSubject() {
  const subj = viewArg, packs = packsOf(subj);
  const arch = (cur.prog.dayArchive || []).filter(a => a.s === subj).sort((a, b) => b.d.localeCompare(a.d));
  if (!packs.length && !arch.length) { setTimeout(() => go('home')); return el('div'); }
  const box = el('div', null, topBack('Insel ' + subj));
  const isl = islandOf(subj);
  if (isl) add(box, el('div', { class: 'isle-head' }, el('img', { class: 'island big', src: isl.img, alt: '' })));
  // the hero ladder of this island: more coins here, more heroes
  const g = G.gs(), coins = g.coins[subj] || 0, heroes = G.roster('hero'), rank = Math.min(Q.heroRank(coins), heroes.length), hero = G.heroFor(subj);
  const lad = el('div', { class: 'card ladder' }, el('div', { class: 'row' }, faceEl(hero, 'md'),
    el('div', { class: 'spacer' }, el('b', null, G.nameOf(hero)), el('div', { class: 'small muted' }, `🪙 ${fmtC(coins)} ${coins > 0 && coins <= 1 ? 'Münze' : 'Münzen'} auf dieser Insel`)),
    heroes.length > 1 ? el('button', { class: 'btn-sm', onclick: () => G.heroPicker(subj, () => render()) }, 'Held wählen') : null));
  if (heroes.length > 1 && rank < heroes.length) {
    const a = Q.heroCost(rank), b = Q.heroCost(rank + 1);
    add(lad, el('div', { class: 'bar' }, el('div', { style: `width:${Math.round(100 * (coins - a) / (b - a))}%` })),
      el('div', { class: 'small muted' }, `Held ${rank} von ${heroes.length} · noch ${fmtC(b - coins)} 🪙 bis zum nächsten Helden`));
  } else if (heroes.length > 1) add(lad, el('div', { class: 'small' }, `Alle ${heroes.length} Helden freigeschaltet! 🎉`));
  const hasChest = packs.some(pk => (packNums(pk).chestsAll || 0) > 0); // 2.6: no 🎁 in the legend where there are no chests (times tables)
  if (packs.length) add(box, lad, el('p', { class: 'small muted legend' }, '❓ offene Fragen · 🪙 Münzen geholt · ' + (hasChest ? '🎁 Truhen geöffnet · ' : '') + 'Karte antippen zum Aufklappen'));
  if (packs.length) add(box, stk('shelf', subj)); stk('welcomeMaybe'); // 2.6 stickers on this island
  if (sandbox && subj === DOOM) add(box, devPanel(subj)); // developer test run: the tools (dev.js)
  const k = id => 'isl:' + subj + ':' + id; // the cards' open state is kept per island
  // 2.3: every part of the island is a card that folds open
  // fights lost (under 70 % right): their next try asks only the open questions
  const lost = Q.lostFights(subj);
  if (lost.length) {
    const n = lost.reduce((a, r) => a + r.open.length, 0);
    add(box, foldCard({ key: k('lost'), cls: 'f-lost', pic: facePic(Q.foeFor(lost[0].pack, lost[0].q, lost[0].q.fights.indexOf(lost[0].f)), '✗'),
      title: 'Nicht geschafft', sub: `Weniger als 70 % richtig · ${lost.length} ${lost.length === 1 ? 'Kampf' : 'Kämpfe'}`, stats: [`❓ ${n}`],
      body: () => [el('p', { class: 'small muted' }, 'Du spielst nur die Fragen nochmal, die falsch, zu langsam oder noch nicht dran waren.'), el('div', { class: 'daylist' }, lost.map(r => lostRow(r)))] }));
  }
  // bad guys that are back: only with their open questions (wrong, too slow, or new in the pack)
  const back = Q.rematches(subj);
  if (back.length) {
    const n = back.reduce((a, r) => a + r.open.length, 0);
    add(box, foldCard({ key: k('back'), cls: 'f-back', pic: facePic(Q.foeFor(back[0].pack, back[0].q, back[0].q.fights.indexOf(back[0].f)), '↻'),
      title: 'Sie sind zurück!', sub: `Nur deine offenen Fragen (falsch, zu langsam oder neu) · ${back.length} ${back.length === 1 ? 'Gegner' : 'Gegner'}`, stats: [`❓ ${n}`],
      body: () => el('div', { class: 'daylist' }, back.map(r => rematchRow(r))) }));
  }
  // daily recaps: one quest per school day, newest first; the archive keeps old ones as a line
  const days = packs.filter(isDaily).sort((a, b) => b.daily.date.localeCompare(a.daily.date));
  if (days.length || arch.length) {
    const nOpen = days.filter(pk => !cur.prog.dayStars[pk.id]).length;
    add(box, foldCard({ key: k('days'), pic: tileEl('📅'), title: 'Tagesarbeit',
      sub: days.length ? `${days.length} ${days.length === 1 ? 'Tag' : 'Tage'} · ${nOpen ? nOpen + ' offen' : 'alle geschafft'} · neuester: ${dayLabel(days[0].daily.date)}` : `${arch.length} ${arch.length === 1 ? 'Tag' : 'Tage'} im Archiv`,
      stats: days.length ? numStats(sumNums(days.map(packNums))) : [],
      body: () => {
        const tl = el('div', { class: 'daylist timeline' }, el('p', { class: 'small muted' }, 'Was ihr in der Schule gemacht habt. Drei Sterne, wenn alles sitzt!'));
        const older = el('div', { class: days.length ? 'hidden' : '' }), SHOW = 6; // only archived days: show them open
        days.forEach((pk, i) => add(i < SHOW ? tl : older, dayRow(pk)));
        for (const a of arch) add(older, el('div', { class: 'day arch' }, el('span', { class: 'dot' }),
          el('div', { class: 'spacer' }, el('div', { class: 'small muted' }, dayLabel(a.d) + ' · archiviert'), el('b', null, a.t)), a.st ? starsEl(a.st) : null));
        const nOld = Math.max(0, days.length - SHOW) + arch.length;
        if (!days.length) add(tl, older);
        else if (nOld) add(tl, el('button', { class: 'btn-ghost', onclick: e => { older.classList.toggle('hidden'); e.currentTarget.textContent = (older.classList.contains('hidden') ? '▸ ' : '▾ ') + `Ältere Tage (${nOld})`; } }, `▸ Ältere Tage (${nOld})`), older);
        return tl;
      } }));
  }
  if (!packs.length) return box; // only archived days left: nothing to practise here
  // tests: countdown, Test-Fit, the test's quests; the rest of the pack stays reachable
  for (const { pk, ex } of upcomingExams(packs)) {
    const focus = focusEntries(pk), fit = fitPct(focus), qs = Q.questsOf(pk);
    const mine = qs.filter(q => questInFocus(pk, q)), other = qs.filter(q => !mine.includes(q));
    const soon = ex.left != null && ex.left <= 3;
    add(box, foldCard({ key: k('pk:' + pk.id), cls: 'f-test' + (soon ? ' soon' : ''), pic: facePic(packFace(pk), '📝'), title: pk.title,
      sub: [el('span', { class: 'pill ' + (soon ? 'bad' : 'part') }, `${ex.title} ${whenText(ex)}`), ` ${ex.date ? fmtDate(ex.date) + ' · ' : ''}Test-Fit ${fit} %` + ((c => c && !c.done ? ' · 📝 Check bereit' : '')(checkOf(pk)))],
      stats: numStats(packNums(pk)),
      body: () => [
        checkInfo(pk, ex),
        el('div', { class: 'row fitrow' }, el('span', { class: 'small' }, 'Test-Fit'), el('div', { class: 'bar spacer' }, el('div', { style: `width:${fit}%` })), el('b', null, fit + '%')),
        el('p', { class: 'small' }, `${focus.filter(isFit).length} von ${focus.length} Fragen sitzen (zuletzt richtig und in der Zeit).`),
        el('div', { class: 'quests' }, mine.map(q => questRow(pk, q))),
        other.length ? el('details', { class: 'more-q' }, el('summary', null, `Weitere Abschnitte (${other.length})`), el('div', { class: 'quests' }, other.map(q => questRow(pk, q)))) : null] }));
  }
  // basic knowledge: one card per pack (2.12: a big pack, such as the words 1001–2000 with 100 quests, shows its next
  // open quests; the other open ones and the cleared ones fold away)
  const bigQuests = (pk, qs) => {
    if (qs.length <= 20) return el('div', { class: 'quests' }, qs.map(q => questRow(pk, q)));
    const open = qs.filter(q => !Q.questState(pk, q).cleared), won = qs.filter(q => !open.includes(q));
    const more = (t, list) => list.length ? el('details', { class: 'more-q' }, el('summary', null, `${t} (${list.length})`), el('div', { class: 'quests' }, list.map(q => questRow(pk, q)))) : null;
    return el('div', null, el('div', { class: 'quests' }, open.slice(0, 10).map(q => questRow(pk, q))), more('Weitere Quests', open.slice(10)), more('Geschafft', won));
  };
  for (const pk of packs.filter(pk => !pk.exam && !isDaily(pk))) {
    const qs = Q.questsOf(pk), done = qs.filter(q => Q.questState(pk, q).cleared).length;
    add(box, foldCard({ key: k('pk:' + pk.id), pic: facePic(packFace(pk), Q.perfectPack(pk) ? '✖️' : '📚'), title: pk.title,
      sub: `${Q.perfectPack(pk) ? 'Training' : 'Grundwissen'} · ${done}/${qs.length} Quests geschafft`, stats: numStats(packNums(pk)),
      body: () => bigQuests(pk, qs) }));
  }
  // mistakes: one fight with the questions answered wrong last time, plus training for the mistake types
  const mist = allEntries().filter(x => subjectOf(x.pack) === subj && !drill(x) && inMistake(x) && Q.visible(x.pack, x.item)).length; // hidden questions are no open mistakes
  const types = fehlerStats(subj);
  add(box, foldCard({ key: k('fehler'), cls: 'f-fehler', pic: tileEl('🎯', 'bad'), title: 'Meine Fehler besiegen',
    sub: mist ? `${mist} ${mist === 1 ? 'Frage' : 'Fragen'} noch nicht besiegt` : types.length ? 'Keine offenen Fehler – Fehler-Typen trainieren' : 'Gerade keine offenen Fehler – super!',
    stats: mist ? [`❓ ${mist}`] : [],
    body: () => {
      const RULE = 'Einmal richtig und in der Zeit – dann ist eine Frage besiegt. Warst du bei ihr schon zweimal falsch oder nur fast richtig, musst du sie zweimal hintereinander schaffen.';
      const out = [el('p', { class: 'small' }, mist === 1 ? '1 Frage ist noch nicht besiegt. ' + RULE
        : mist ? `${mist} Fragen sind noch nicht besiegt. ` + RULE
        : types.length ? 'Gerade keine offenen Fehler. Trainiere trotzdem deine Fehler-Typen.' : 'Gerade keine offenen Fehler – super!')];
      if (types.length) out.push(el('div', { class: 'small muted' }, 'Deine Fehler-Typen (tippen für die Regel):'),
        el('div', { class: 'row wrap types' }, types.slice(0, 6).map(t => el('button', { class: 'btn-sm ftype', onclick: () => showFehler(subj, t) }, t.f.title || t.id, t.open ? el('span', { class: 'badge' }, t.open) : null, t.tests ? el('span', { class: 'badge test' }, t.tests + '× Test') : null))));
      out.push(el('button', { class: 'btn-pri btn-big', disabled: !mist && !types.length, onclick: () => startSession('mistakes', subj) }, '⚔️ Fehler besiegen' + (mist ? ` (${Math.min(mist, 12)})` : '')));
      return out;
    } }));
  const past = packs.filter(pk => pk.exam && !activeExam(pk));
  if (past.length) add(box, foldCard({ key: k('past'), pic: tileEl('🗂️'), title: 'Frühere Tests', sub: `${past.length} ${past.length === 1 ? 'Test' : 'Tests'}`,
    stats: numStats(sumNums(past.map(packNums))),
    body: () => past.map(pk => el('div', null,
      el('div', { class: 'small muted' }, `${pk.exam.title || pk.title} · ${fmtDate(examDateOf(pk))} · Test-Fit ${fitPct(focusEntries(pk))}%`),
      el('div', { class: 'quests' }, Q.questsOf(pk).map(q => questRow(pk, q))))) }));
  return box;
}
function showFehler(subj, t) {
  const f = t.f || {};
  const body = el('div', null, el('h2', null, f.title || t.id));
  if (f.rule) add(body, md(f.rule, mathOn({ subject: subj })));
  if (f.examples && f.examples.length) add(body, el('p', { class: 'small muted' }, t.tests ? 'Beispiele aus deinen Tests:' : 'Beispiele:'),
    el('div', { class: 'ex' }, f.examples.slice(0, 3).map(x => typeof x === 'string' ? el('div', null, '• ' + x) : el('div', null, el('s', { class: 'muted' }, x.wrong), ' → ', el('b', null, x.right)))));
  add(body, el('p', { class: 'small muted' }, [t.open ? `${t.open}× gerade offen` : null, t.tests ? `${t.tests}× in echten Tests` : null].filter(Boolean).join(' · ')));
  add(body, el('button', { class: 'btn-pri btn-big', onclick: () => { closeModal(); startSession('fehlerart', subj + '|' + t.id); } }, '⚔️ Genau das trainieren'));
  modal(body);
}
/** a quest: its fights in order (bad guy, questions, coins, stars), the boss at the end */
function viewQuest() {
  const [pid, qid] = String(viewArg).split('#'), fd = Q.find(pid, qid);
  if (!fd) { setTimeout(() => go('home')); return el('div'); }
  const { pack, q } = fd, subj = subjectOf(pack), st = Q.questState(pack, q), ex = activeExam(pack);
  const box = el('div', null, el('div', { class: 'topbar' }, el('button', { class: 'btn-ghost', onclick: () => go('subject', subj) }, '← ' + subj),
    el('h1', { class: 'spacer', style: 'font-size:1.2rem' }, q.title)));
  const sub = [isDaily(pack) ? '📅 ' + dayLabel(pack.daily.date) : null, pack.title !== q.title ? pack.title : null, ex && questInFocus(pack, q) ? `${ex.title} ${whenText(ex)}` : null].filter(Boolean).join(' · ');
  if (sub) add(box, el('p', { class: 'small muted' }, sub));
  // 2.7 the looks: the switch (2.11: on every island, never on times tables); a test lock shows one line instead, which names
  // Schatzräume when the child picked it or the parent turned Lauf off (both off never gets here: that is the 'lock' state)
  const rs = runState(subj), tt = Q.perfectPack(pack), look = tt ? 'arena' : rs.look;
  if (!tt && rs.show) add(box, lookSwitch(subj));
  else if (!tt && rs.why === 'test' && rs.seen) add(box, el('p', { class: 'small muted lookline' }, pickOf(showsOf(), subj) === 'room' || looksOff().run ? 'Bis zum Test gibt es nur ⚔️ Kampf. Danach kannst du wieder 🏰 Schatzräume erkunden.' : 'Bis zum Test gibt es nur ⚔️ Kampf. Danach kannst du wieder 🏃 laufen.'));
  // 2.9 Schatzräume: the quest is a dark map above the list; the list shows only the doors found there (and every
  // fight already played), the next-step button only a found door; no map (no canvas): everything as before
  const qm = !tt && look === 'room' ? questMap(pack, q, st, subj, () => paint()) : null;
  const kn = qm ? knownBy(qm.found, st.bossWon) : () => true;
  const next = el('div'), list = el('div', { class: 'card fights' });
  if (qm) add(box, qm.el);
  add(box, next, list);
  const paint = () => {
    next.textContent = ''; list.textContent = '';
    // the next step at the top
    // order: an unwon fight, the unbeaten boss; times tables (coins per fight): then a fight, then the boss whose coin is still open today
    const fightBtn = f => add(next, primaryBtn(`${lookW(look).btn} ${st.fights.indexOf(f) + 1}: ${f.title}`, () => startSession('fight', [pid, qid, f.id].join('#'))));
    const seek = text => add(next, el('div', { class: 'card center seek' }, el('b', null, '🔦 ' + text), el('p', { class: 'small muted' }, 'Erkunde mit dem Steuerkreuz die dunkle Karte.')));
    const unwon = st.fights.find(f => !f.won && kn(f)), hidden = st.fights.some(f => !f.won && !kn(f)), coinF = st.perfect ? st.fights.find(f => f.coins) : null;
    const bossCoin = st.perfect && st.bossOpen && st.bossCoins > 0;
    if (unwon) fightBtn(unwon);
    else if (hidden) seek('Finde die nächste Tür im Dunkeln!');
    else if (st.bossOpen && !st.bossWon) { if (kn('boss')) add(next, primaryBtn('👑 Auf zum Endgegner!', () => startSession('boss', pid + '#' + qid))); else seek('Finde das Tor des Endgegners!'); }
    else if (coinF) fightBtn(coinF);
    else if (bossCoin) add(next, primaryBtn('👑 Endgegner: 🪙 1 bei 100 %', () => startSession('boss', pid + '#' + qid)));
    else add(next, el('div', { class: 'card center' }, el('b', null, st.perfect ? '🏆 Heute alles geholt!' : '🏆 Quest geschafft!'), el('p', { class: 'small muted' }, st.perfect ? (st.hasBoss ? 'Morgen bringen jeder Kampf und der Endgegner wieder 1 🪙.' : 'Morgen bringt jeder Kampf wieder 1 🪙.') : 'Du kannst jeden Kampf nochmal spielen – für mehr Sterne und die Münzen und Truhen, die noch fehlen.')));
    if (st.perfect) add(next, el('p', { class: 'small muted' }, `Hier gibt es die Münze pro Kampf: alle Fragen richtig und jede in der Zeit = 🪙 1. Jeden Tag neu.`));
    const unknown = (num, text, sub) => el('div', { class: 'fight unknown' + (num === '👑' ? ' boss locked' : '') }, el('span', { class: 'num' }, num), el('span', { class: 'face emo sm' }, '❓'),
      el('div', { class: 'spacer' }, el('b', null, text), el('div', { class: 'small muted' }, sub)));
    st.fights.forEach((f, i) => {
      if (!kn(f)) { add(list, unknown(String(i + 1), 'Noch nicht entdeckt', 'Finde die Tür auf der Karte.')); return; }
      // a merged fight has several topics: the first one with a rule sheet
      const tid = sheetTid(f, pack), foe = Q.foeFor(pack, q, i);
      const start = () => startSession(f.back ? 'rematch' : 'fight', [pid, qid, f.id].join('#'));
      add(list, el('div', { class: 'fight' + (f.won ? ' won' : '') + (f.back ? ' back' : '') },
        el('span', { class: 'num' }, String(i + 1)), faceEl(foe),
        el('div', { class: 'spacer', onclick: start }, el('b', null, f.title),
          el('div', { class: 'small muted' }, f.won ? starsEl(f.stars) : null, f.won ? ' ' : null, [G.nameOf(foe), `${f.ids.length} ${f.ids.length === 1 ? 'Frage' : 'Fragen'}`, st.perfect ? (f.coins ? '🪙 1 bei 100 %' : '🪙 ✓ heute') : f.coins || f.chests ? prizeText(f.coins, f.chests) : '🪙 ✓', f.back ? `↻ ${f.open} offen` : f.lost && f.open ? `✗ ${f.open} offen` : null].filter(Boolean).join(' · '))),
        tid ? el('button', { class: 'btn-sm', 'aria-label': 'Merkblatt', onclick: () => showSheet(tid, pack) }, '📖') : null,
        el('button', { class: 'btn-sm' + (f.won && !f.back ? '' : ' btn-pri'), 'aria-label': { run: 'Laufen', room: 'Erkunden' }[look] || 'Kämpfen', onclick: start }, f.back ? '↻' : lookW(look).ic)));
    });
    if (st.hasBoss && !kn('boss')) add(list, unknown('👑', 'Endgegner: noch nicht entdeckt', st.bossOpen ? 'Finde sein Tor auf der Karte.' : (st.fights.length === 1 ? '🔒 Erst den Kampf gewinnen' : `🔒 Erst alle ${st.fights.length} Kämpfe gewinnen`) + ` – und sein Tor finden`));
    else if (st.hasBoss) {
      const boss = Q.bossFor(pack, q), br = Q.bossRec(pack, q.id) || {};
      add(list, el('div', { class: 'fight boss' + (st.bossOpen ? '' : ' locked') + (br.won ? ' won' : '') },
        el('span', { class: 'num' }, '👑'), faceEl(boss),
        el('div', { class: 'spacer' }, el('b', null, 'Endgegner: ' + G.nameOf(boss)),
          el('div', { class: 'small muted' }, st.bossOpen ? ['Extra-Fragen zum Weiterdenken', br.won ? null : '👑 +10 🪙 beim ersten Sieg', st.perfect ? (st.bossCoins ? '🪙 1 bei 100 %' : '🪙 ✓ heute') : br.won ? (st.bossCoins || st.bossChests ? prizeText(st.bossCoins, st.bossChests) : '🪙 ✓') : null].filter(Boolean).join(' · ')
            : st.fights.length === 1 ? '🔒 Erst den Kampf gewinnen' : `🔒 Erst alle ${st.fights.length} Kämpfe gewinnen`, br.won ? el('div', null, starsEl(br.stars || 1)) : null)),
        el('button', { class: 'btn-sm' + (st.bossOpen && (!br.won || bossCoin) ? ' btn-pri' : ''), disabled: !st.bossOpen, 'aria-label': 'Endgegner', onclick: () => startSession('boss', pid + '#' + qid) }, st.bossOpen ? '⚔️' : '🔒')));
    }
  };
  paint();
  return box;
}
/** a fight's rule sheet: the first of its topics with a sheet, or its topic when it has vocab (the word list); null: none */
function sheetTid(f, pack) {
  const tid = (f.topics || [f.topic]).find(x => { const o = topicObj(x, pack); return o && o.sheet; }) || f.topic, t = topicObj(tid, pack);
  return (t && t.sheet) || f.ids.some(id => { const it = pack.items.find(x => x.id === id); return it && it.type === 'vocab'; }) ? tid : null;
}
/** 2.9: is a fight (or 'boss') known on the quest map? Found there, or already played (won, lost, back; the boss: won) */
const knownBy = (found, bossWon) => x => x === 'boss' ? found.has('boss') || !!bossWon : found.has(String(x.id)) || !!(x.won || x.lost || x.back);
/** 2.9: the same from what was saved (the summary's next step: no map on screen there); without the map all known */
function knownOn(pack, q, look) {
  if (look !== 'room' || typeof QM === 'undefined' || !QM.ok()) return () => true;
  const m = plainObj(cur.prog.qmaps) && plainObj(cur.prog.qmaps[pack.id + '#' + q.id]) ? cur.prog.qmaps[pack.id + '#' + q.id] : null;
  return knownBy(new Set(m && Array.isArray(m.found) ? m.found.map(String) : []), Q.questState(pack, q).bossWon);
}
/** 2.9 Schatzräume: the quest's dark map (qmap.js) with what this child explored there (prog.qmaps, one entry per
    quest: { sig, seen, found, x, y, gate, at }); null without the map (no canvas): then every fight shows in the list */
function questMap(pack, q, st, subj, onFound) {
  if (typeof QM === 'undefined' || !QM.ok()) return null;
  const qk = pack.id + '#' + q.id, maps = plainObj(cur.prog.qmaps) ? cur.prog.qmaps : (cur.prog.qmaps = {});
  const look = id => (typeof G.look === 'function' && G.look(id)) || { emoji: G.emojiOf(id) };
  const fights = st.fights.map((f, i) => ({ id: f.id, title: f.title, won: !!f.won, stars: f.stars || 0, back: !!f.back, sheet: !!sheetTid(f, pack), foe: look(Q.foeFor(pack, q, i)) }));
  const br = st.hasBoss ? (Q.bossRec(pack, q.id) || {}) : null;
  const rl = typeof G.roomLooks === 'function' ? G.roomLooks() : null; // the room pictures of the world file (else code stones)
  try {
    return QM.map({ key: cur.pid + '|' + qk, seed: Q.hash(qk + '#map'), subj, fights, rooms: rl && rl.rooms, props: rl && rl.props, src: rl && rl.src,
      boss: st.hasBoss ? { open: !!st.bossOpen, won: !!br.won, need: st.fights.length, look: look(Q.bossFor(pack, q)) } : null,
      hero: look(G.runHeroFor(subj)), saved: plainObj(maps[qk]) ? maps[qk] : null,
      save: s => { maps[qk] = Object.assign({}, s, { at: Date.now() }); pruneMaps(maps); saveProg(); },
      onFound, onSheet: id => { const f = st.fights.find(x => String(x.id) === id), tid = f && sheetTid(f, pack); if (tid) showSheet(tid, pack); },
      onEnter: (what, id) => (what === 'boss' ? startSession('boss', qk) : startSession(what, qk + '#' + id)),
      sound: k => G.sfx(k), busy: () => !$('#modal').classList.contains('hidden') });
  } catch (e) { console.warn('quest map', e); return null; }
}
/** at most 80 quest maps per child: the oldest go (daily recaps bring a new quest every day) */
function pruneMaps(maps) {
  const ks = Object.keys(maps); if (ks.length <= 80) return;
  ks.sort((a, b) => ((maps[a] || {}).at || 0) - ((maps[b] || {}).at || 0)).slice(0, ks.length - 80).forEach(k => delete maps[k]);
}

/* ------------------------------------------------------------------ view: my profile (picture, helper, heroes, goals, records) */
function viewMe() {
  const p = profile(), g = G.gs(), hid = p.helper || G.helperIds()[0];
  const box = el('div', null, topBack('Mein Profil'));
  add(box, el('div', { class: 'card me' },
    el('div', { class: 'row' }, avatarEl(p),
      el('div', { class: 'spacer' }, el('div', { class: 'hello' }, p.name), el('div', { class: 'small muted' }, `🪙 ${fmtC(Object.values(g.coins).reduce((a, b) => a + b, 0))} Münzen gesammelt`)),
      el('button', { class: 'btn-sm', onclick: () => pictureModal(p) }, 'Bild ändern')),
    hid ? el('div', { class: 'row' }, faceEl(hid, 'md'), el('div', { class: 'spacer small' }, 'Dein Helfer: ', el('b', null, G.nameOf(hid)), el('div', { class: 'muted' }, 'Er hilft dir beim Lernen: tippe ihn unten in der Frage an.')),
      el('button', { class: 'btn-sm', onclick: () => helperPicker(p) }, 'Wählen')) : null));
  // the hero of every island
  const subs = subjects().filter(s => packsOf(s).length);
  if (subs.length) {
    const hc = el('div', { class: 'card' }, el('h3', null, '🦸 Deine Helden'), el('p', { class: 'small muted' }, 'Jede Insel hat ihre eigene Heldenleiter: Münzen auf der Insel schalten dort neue Helden frei.'));
    for (const s of subs) {
      const coins = g.coins[s] || 0, h = G.heroFor(s), n = G.roster('hero').length, rank = Math.min(Q.heroRank(coins), n);
      add(hc, el('div', { class: 'list-item' }, islandPic(s, 'mini'), faceEl(h),
        el('div', { class: 'spacer' }, el('b', null, s + ': ' + G.nameOf(h)), el('div', { class: 'small muted' }, `🪙 ${fmtC(coins)} · Held ${rank} von ${n}` + (rank < n && n > 1 ? ` · noch ${fmtC(Q.heroCost(rank + 1) - coins)} 🪙` : ''))),
        n > 1 ? el('button', { class: 'btn-sm', onclick: () => G.heroPicker(s, () => render()) }, 'Wählen') : null));
    }
    add(box, hc);
  }
  // coins: how they went
  const cs = g.coinStats;
  add(box, el('div', { class: 'card' }, el('h3', null, '🪙 Deine Münzen'), el('div', { class: 'stats three coins' },
    el('div', { class: 'stat' }, el('b', null, '🪙 ' + fmtC(cs.val != null ? cs.val : cs.got)), el('span', { class: 'small muted' }, 'aus Fragen')),
    el('div', { class: 'stat' }, el('b', null, '⏳ ' + cs.slow), el('span', { class: 'small muted' }, 'zu langsam')),
    el('div', { class: 'stat' }, el('b', null, '😈 ' + cs.lost), el('span', { class: 'small muted' }, 'vom Gegner'))),
    g.chestStats && g.chestStats.got ? el('p', { class: 'small' }, `🎁 ${g.chestStats.got} ${g.chestStats.got === 1 ? 'Truhe' : 'Truhen'} geöffnet – darin war Beute für deine Tasche.`) : null,
    el('p', { class: 'small muted' }, `Offene Punkte: ${fmtC(G.pointsOpen())} – Mama oder Papa tragen sie ein.`)));
  // weekly goals (the cup comes once per week)
  const fresh = checkWeek(), w = weekGoals(), won = !!g.weeks[w.now.key], cups = Object.keys(g.weeks).length;
  const wc = el('div', { class: 'card goals' }, el('div', { class: 'row' }, el('h3', { class: 'spacer' }, '🎯 Wochenziele'), el('span', { class: 'small muted' }, 'bis Sonntag')));
  for (const x of w.goals) add(wc, el('div', { class: 'goal' + (x.have >= x.need ? ' ok' : '') },
    el('div', { class: 'row' }, el('span', null, x.have >= x.need ? '✅' : x.icon), el('span', { class: 'spacer' }, x.text), el('b', { class: 'small' }, `${Math.min(x.have, x.need)}/${x.need}`)),
    el('div', { class: 'bar' }, el('div', { style: `width:${Math.round(100 * Math.min(1, x.have / x.need))}%` })),
    x.sub ? el('div', { class: 'small muted' }, x.sub) : null));
  const cupImg = G.lootImg('pokal');
  add(wc, el('div', { class: 'row cup' }, cupImg ? el('img', { src: cupImg, alt: '' }) : el('span', { class: 'big-emoji' }, '🏆'),
    el('p', { class: 'small spacer' }, won ? 'Alle Wochenziele geschafft – der Wochen-Pokal ist deiner!' : 'Schaffst du alle Ziele bis Sonntag? Dann gibt es den Wochen-Pokal.',
      cups ? el('b', null, ` Deine Pokale: ${cups}`) : null)));
  if (fresh) { toast(weekWin(fresh).title, 3500); G.sfx('win'); }
  add(box, wc);
  add(box, stk('profileCard')); stk('welcomeMaybe'); // 2.6 the sticker album
  // records: only against yourself
  const r = records(), tile = (ico, n, label) => el('div', { class: 'stat' }, el('b', null, ico + ' ' + n), el('span', { class: 'small muted' }, label));
  add(box, el('h2', null, '📈 Deine Rekorde'), el('div', { class: 'stats three recs' },
    tile('🔥', r.streak, 'Tage am Stück'), tile('⚡', g.bestRow, 'richtig in Folge'), tile('⚔️', g.fightWins, 'Kämpfe gewonnen'),
    tile('👑', g.bossWins, 'Endgegner besiegt'), tile('✅', r.right, 'richtige Antworten'), tile('⏱️', r.mins, 'Minuten gelernt')));
  add(box, el('p'), el('button', { class: 'btn-big', onclick: () => go('profiles') }, 'Profil wechseln'));
  return box;
}
/** the profile picture: any hero, bad guy or boss face (with graphics), or an emoji */
function picGrid(sel, onPick) {
  const ids = G.hasAssets() ? [...G.roster('hero'), ...G.roster('bad'), ...G.roster('boss')].filter(id => G.faceSrc(id)) : [];
  const grid = el('div', null);
  const mark = b => grid.querySelectorAll('button').forEach(x => x.classList.toggle('sel', x === b));
  if (ids.length) add(grid, el('div', { class: 'facegrid' }, ids.map(id => el('button', { class: id === sel.avatar ? 'sel' : '', 'aria-label': G.nameOf(id), onclick: e => { mark(e.currentTarget); onPick({ avatar: id }); } }, el('img', { src: G.faceSrc(id), alt: '' })))));
  add(grid, el('div', { class: 'emoji-pick' }, EMOJI.map(e => el('button', { class: !sel.avatar && e === sel.emoji ? 'sel' : '', onclick: ev => { mark(ev.currentTarget); onPick({ avatar: null, emoji: e }); } }, e))));
  return grid;
}
function pictureModal(p) {
  modal(el('div', null, el('h2', null, 'Dein Bild'), picGrid(p, v => { Object.assign(p, v); saveMeta(); closeModal(); render(); })));
}
function helperPicker(p) {
  const ids = G.helperIds();
  modal(el('div', null, el('h2', null, 'Wähle deinen Helfer'), el('p', { class: 'small muted' }, 'Dein Helfer gibt dir Tipps und erklärt dir die Regeln.'),
    el('div', { class: 'facegrid big' }, ids.map(id => el('button', { class: id === (p.helper || ids[0]) ? 'sel' : '', onclick: () => { p.helper = id; saveMeta(); closeModal(); render(); } },
      el('img', { src: G.portraitSrc(id) || G.faceSrc(id), alt: '' }), el('span', { class: 'small' }, G.nameOf(id)))))));
}

/* ------------------------------------------------------------------ view: practice */
function viewPractice() {
  window.scrollTo(0, 0); // every new question starts at the top
  if (!S || !S.game) { setTimeout(() => go('home')); return el('div'); }
  const Gm = S.game;
  if (S.i >= S.queue.length) { setTimeout(finishSession); return el('div'); }
  const q = S.queue[S.i], entry = entryByKey(q.key);
  if (!entry) { S.queue.splice(S.i, 1); return viewPractice(); }
  // leaving a fight that is decided (won, escaped, K.O.) needs no question
  const quit = el('button', { class: 'btn-ghost', onclick: () => { if (Gm.ended || Gm.ko || confirm(S.mode !== 'check' ? (Gm.show === 'run' ? 'Lauf beenden? Er zählt dann als nicht gewonnen.' : Gm.show === 'room' ? 'Schatzraum beenden? Er zählt dann als nicht gewonnen.' : 'Kampf beenden? Er zählt dann als nicht gewonnen.') : (cur.prog.tcheck || {})[S.arg] === dayStr() ? 'Test-Check beenden? Für heute ist er dann vorbei.' : 'Test-Check beenden? Er wartet dann noch auf dich.')) finishSession(); }, 'aria-label': 'Beenden' }, '✕');
  const sound = el('button', { class: 'btn-ghost', 'aria-label': 'Ton an oder aus', onclick: e => { const m = !G.muted(); localStorage.setItem('lz.mute', m ? '1' : '0'); e.currentTarget.textContent = m ? '🔇' : '🔊'; } }, G.muted() ? '🔇' : '🔊');
  const wrap = el('div', null, el('div', { class: 'pbar game' }, quit,
    el('div', { class: 'spacer ftitle' }, el('b', null, Gm.title || ''), el('div', { class: 'small muted' }, `Frage ${Math.min(Gm.answered.size + 1, Gm.n)} von ${Gm.n}`)), sound));
  const [stageBox, bag] = G.stage(S);
  add(wrap, stageBox, bag);
  const card = el('div', { class: 'card pop qcard' });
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
  RENDER[entry.item.type](ctx);
  const helper = G.helperBtn(() => helperTap(ctx)); helper.classList.add('keep');
  add(card, helper);
  const ready = G.onQuestion(S, ctx);
  // answering waits for the VS screen, the entrance and the last answer's moves: it opens when the coin's time starts
  // 2.7 run look: the card and its buttons are hidden while the hero runs (Gm.hides), and the practice time starts at
  // the arrival (the run's seconds go to S.moveSecs, the session's fight.moveSecs)
  const focusLater = () => { const f = card.querySelector('input,textarea'); if (f && f.isConnected && !f.disabled && !isField(document.activeElement)) focusField(f); };
  const run = Gm.show === 'run' || Gm.show === 'room';
  if (Gm.waits) {
    card.inert = ctx.footer.inert = true; card.classList.add('wait');
    if (Gm.hides) { card.classList.add('runwait'); ctx.footer.classList.add('runwait'); }
    ready.then(() => {
      card.inert = ctx.footer.inert = false; card.classList.remove('wait', 'runwait'); ctx.footer.classList.remove('runwait');
      if (run && S && S.game === Gm) { const t = Date.now(); S.moveSecs = (S.moveSecs || 0) + (t - S.itemStart) / 1000; S.itemStart = t; }
      focusLater();
    });
  } else setTimeout(focusLater, 60);
  return wrap;
}
/** the helper: before the answer the hint, after it the explanation, the rules of the mistake types and the whole rule */
function helperTap(ctx) {
  const { item, pack } = ctx.entry, nodes = [];
  const sheetTopic = item.topics.find(t => { const o = topicObj(t, pack); return o && o.sheet; });
  if (!ctx.answered) {
    if (item.hint) { ctx.hinted = true; nodes.push(el('p', null, '💡 ', txt(pack, item.hint))); }
    else nodes.push(el('p', null, 'Lies die Aufgabe ganz genau – du schaffst das!'));
  } else {
    if (item.explain) nodes.push(el('p', null, txt(pack, item.explain)));
    const fe = ctx.result === 'right' ? [] : (ctx.fe && ctx.fe.length ? ctx.fe : item.fehler || []);
    for (const id of [...new Set(fe)]) { const f = fehlerartObj(id, pack); if (f.rule) nodes.push(el('h4', null, f.title || id), md(f.rule, mathOn(pack))); }
    if (!nodes.length) nodes.push(el('p', null, ctx.result === 'right' ? 'Richtig – stark gemacht!' : 'Schau dir die richtige Lösung genau an. Beim nächsten Mal klappt es!'));
  }
  if (sheetTopic) nodes.push(el('p'), el('button', { class: 'btn-sm', onclick: () => { closeModal(); showSheet(sheetTopic, pack); } }, '📖 Ganze Regel'));
  G.helperModal(ctx.answered ? 'So geht es' : 'Tipp', nodes);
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
  if (!ctx.entry.item.hint) return null;
  return el('button', { onclick: () => helperTap(ctx) }, '💡 Tipp');
}
function kindLabel(item, pack) {
  const k = item.kind || { vocab: 'Wortschatz', typed: 'Aufgabe', choice: Array.isArray(item.answer) ? 'Mehrfachauswahl' : 'Auswahl', kasus: 'Kasus und Numerus', cloze: 'Lückentext', fix: 'Fehlerjagd', sentence: item.latin ? 'Übersetzen' : 'Schreiben', dictation: 'Diktat', num: 'Rechnen', order: 'Ordnen', numline: 'Zahlengerade' }[item.type];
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
  if (result === 'seen') { // study card: the word comes as a question right after it, or two questions later
    const rec = getRec(entry.key); rec.intro = true; saveProg();
    S.queue.splice(Math.min(S.i + (info.known ? 1 : 3), S.queue.length), 0, Object.assign({}, q, { mode: info.known ? 'one' : 'mc' }));
    S.i++; render(); return;
  }
  ctx.answered = true; ctx.result = result; ctx.fe = info.fehler;
  // every question is asked once per fight; a wrong one is due at once and comes back in a rematch or the mistakes fight.
  // Right before it is due (a fight played again, a rematch's filler, a boss replay): it counts, but no step up the boxes
  const noStep = result === 'right' && (!!q.replay || !!(entry.rec && entry.rec.seen && entry.rec.due > Date.now()));
  // too slow: the coin's clock ran out on this question (no clock: the coin was won before, or no fight: in time)
  const cn = S.game && S.game.coin, slow = !!(cn && cn.key === entry.key && cn.slow), calm = !!(S.game && S.game.calm);
  ctx.wasOpen = !Q.doneRec(cur.prog.items[entry.key]); // 2.6 stickers: open before this answer (G.onAnswer passes it on)
  // 2.7 Goldsplitter: the answer before was right but too slow (at most one slow piece in a row, G.onAnswer)
  const r0 = cur.prog.items[entry.key]; ctx.slowOpen = !!(r0 && r0.last === 'right' && !r0.nt && !Q.doneRec(r0));
  applyResult(entry, result, info.answer, info.fehler, noStep, slow, calm);
  // 2.4: checked (the next Test-Check takes other questions first); today's check is used from its first answer on
  if (S.mode === 'check') { entry.rec.ck = Date.now(); (cur.prog.tcheck || (cur.prog.tcheck = {}))[S.arg] = dayStr(); }
  if (result === 'right') { S.right++; const sk = slow ? S.slowKeys : calm && !Q.doneRec(entry.rec) ? S.calmKeys : null; if (sk && !sk.includes(entry.key)) sk.push(entry.key); }
  else { if (result === 'partial') S.partial++; else S.wrong++; if (!S.wrongKeys.includes(entry.key)) S.wrongKeys.push(entry.key); } // half right comes back too
  saveProg();
  const gr = G.onAnswer(S, ctx, result, info);
  if (gr.ended) bookSession(true); // decided: booked now, so closing the app on this screen loses nothing
  showFeedback(ctx, result, info, gr);
}
function showFeedback(ctx, result, info, gr) {
  const { item, pack } = ctx.entry;
  ctx.card.querySelectorAll('input,textarea,button').forEach(b => { if (!b.classList.contains('keep')) b.disabled = true; });
  const title = { right: ['✓ Richtig!', 'Super!', 'Genau!', 'Stark!'][Math.floor(Math.random() * 4)], partial: '≈ Fast!', wrong: '✗ Noch nicht.' }[result];
  const fb = el('div', { class: 'fb pop ' + result }, el('div', { class: 'title' }, title));
  if (info.msg) add(fb, el('div', { class: 'line' }, txt(pack, info.msg)));
  if (info.diff) { const [g, e] = diffNodes(info.diff[0], info.diff[1]); add(fb, el('div', { class: 'line small' }, 'Du: ', g), el('div', { class: 'line' }, 'Richtig: ', e)); }
  else if (info.correct && result !== 'right') add(fb, el('div', { class: 'line' }, 'Richtig: ', el('b', null, txt(pack, info.correct))));
  else if (info.correct && info.showCorrect) add(fb, el('div', { class: 'line' }, el('b', null, txt(pack, info.correct))));
  for (const n of info.notes || []) add(fb, el('div', { class: 'line small' }, (n === 'strict_case' && ctx.lang === 'en' ? NOTE_TEXT.strict_case_en : NOTE_TEXT[n]) || n, n === 'article' && info.articles ? ' (' + info.articles.join(', ') + ')' : ''));
  if (item.explain) add(fb, el('div', { class: 'line' }, txt(pack, item.explain)));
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
  const next = gr && gr.ended ? primaryBtn(gr.won ? (S.mode === 'check' ? '🏆 Zum Ergebnis' : '🏆 Zur Beute') : 'Weiter', () => finishSession()) : primaryBtn('Weiter', () => { S.i++; render(); });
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
    else if (rec.box >= 4 && item.meanings.length > 1 && pack.meanings !== 'one') mode = 'all'; // 2.10 "meanings": "one": they are alternatives
    else mode = 'one';
  }
  ctx.mode = mode; // the coin's time depends on the form of the question
  const al = item.lang || 'de'; // 2.10: the meanings' language is the card's own "lang" (default German, also in Latin and English packs)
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
    // 2.10 "meanings": "one": a choice shows the main meaning only, and no card that shares a meaning is a wrong choice
    const one = pack.meanings === 'one', show = it => one ? it.meanings[0] : it.meanings.join(', '), shown = show(item);
    const free = c => !one || (!c.meanings.some(m => item.meanings.includes(m)) && markMeanings(show(c), item.meanings, 'one', { lang: al }).result === 'wrong');
    const pool = [];
    for (const cid of item.confuse || []) { const c = pack.items.find(i => i.id === cid); if (c && free(c)) pool.push(show(c)); }
    // 2.10: wrong choices only from cards answered in the same language
    for (const c of shuffle(pack.items.filter(i => i.type === 'vocab' && i.id !== item.id && (i.lang || 'de') === al && free(i)))) { if (pool.length >= 8) break; pool.push(show(c)); }
    const opts = shuffle([shown, ...[...new Set(pool)].filter(o => o !== shown).slice(0, 3)]);
    add(ctx.card, ...head, el('p', { class: 'muted' }, 'Was bedeutet das?'));
    const box = el('div', { class: 'options' });
    for (const o of opts) add(box, el('button', { onclick: e => {
      const ok = o === shown; e.currentTarget.classList.add(ok ? 'right' : 'wrong');
      if (!ok) [...box.children].find(b => b.textContent === shown).classList.add('right');
      ctx.done(ok ? 'right' : 'wrong', { answer: o, correct, showCorrect: true, speak: al === 'en' ? item.meanings[0] : null });
    } }, o));
    add(ctx.card, box);
    setFooter(ctx, [el('button', { class: 'btn-big', onclick: () => ctx.done('wrong', { answer: '(weiß nicht)', correct }) }, 'Weiß ich nicht')]);
    return;
  }
  const all = mode === 'all';
  const inp = textInput(ctx, all ? 'Alle Bedeutungen, mit Komma getrennt' : 'Bedeutung auf ' + ({ en: 'Englisch', la: 'Latein' }[al] || 'Deutsch'), () => check());
  add(ctx.card, ...head, el('p', { class: 'muted' }, all ? `Schreibe alle ${item.meanings.length} Bedeutungen aus dem Buch auf.` : 'Was bedeutet das? (eine Bedeutung reicht)'), inp);
  function check() {
    if (!inp.value.trim()) { toast('Schreib eine Antwort – raten ist erlaubt!'); return; }
    const m = markMeanings(inp.value, item.meanings, all ? 'all' : 'one', { lang: al, article: pack.article });
    let msg = null;
    const other = m.wrongParts.filter(p => !m.artParts.includes(p)), notIn = other.length ? `„${other.join('“, „')}“ gehört nicht dazu.` : '';
    if (m.artWrong.length) msg = [`Falscher Artikel – richtig: ${m.artWrong.join(', ')}.`, notIn].filter(Boolean).join(' ');
    else if (m.wrongParts.length) msg = notIn;
    else if (m.result === 'partial') {
      // "all" mode: meanings missing and/or (article "half") articles missing; "one" mode: only articles missing
      const cnt = all && m.matched.size < item.meanings.length ? `${m.matched.size} von ${item.meanings.length} Bedeutungen.` : '';
      const art = pack.article === 'half' && m.articles.length ? `Artikel fehlt: ${m.articles.join(', ')}` : '';
      msg = [cnt, art].filter(Boolean).join(' ') || `${m.matched.size} von ${item.meanings.length} Bedeutungen.`;
    }
    ctx.done(m.result, { answer: inp.value, correct, showCorrect: true, notes: m.notes, articles: m.articles, msg, parts: all ? { hit: m.matched.size, total: item.meanings.length } : null, speak: al === 'en' ? item.meanings[0] : null });
  }
  setFooter(ctx, [primaryBtn('Prüfen', check)]);
};
RENDER.typed = ctx => {
  const { item, pack } = ctx.entry;
  const inp = textInput(ctx, ctx.lang === 'la' ? 'Antwort auf Latein' : 'Antwort', () => check());
  add(ctx.card, el('div', { class: 'kind' }, kindLabel(item, pack)), el('div', { class: 'prompt' }, txt(pack, item.prompt)), item.context ? el('div', { class: 'context' }, item.mark ? highlight(item.context, item.mark) : txt(pack, item.context)) : null, MX.figure(item.figure), inp);
  function check() {
    if (!inp.value.trim()) { toast('Schreib eine Antwort – raten ist erlaubt!'); return; }
    const m = bestMatch(inp.value, item.answers, { lang: ctx.lang, strict: ctx.strict, eq: ctx.eq });
    const best = m.answer || item.answers[0];
    // 2.10 (a pack with "article": "half"): the noun without its article is half right
    const noArt = !m.ok && pack.article === 'half' && ctx.lang === 'de' ? item.answers.find(a => { const x = a.match(/^(?:der|die|das)\s+(.+)$/); return x && compare(inp.value, x[1], { lang: 'de', strict: ctx.strict, eq: ctx.eq }).ok; }) : null;
    if (noArt) { ctx.done('partial', { answer: inp.value, correct: noArt, msg: `Artikel fehlt: ${noArt}`, speak: noArt }); return; }
    // "der Vögel" for "die Vögel": the word is right, the article is not (wrong, with the right article named; not for an umlaut slip)
    const y = !m.ok && pack.article === 'half' && ctx.lang === 'de' ? inp.value.trim().match(/^(der|die|das|den|dem|des)\s+(.+)$/i) : null;
    const artBad = y ? item.answers.find(a => { const x = a.match(/^(?:der|die|das)\s+(.+)$/); if (!x) return false; const c = compare(y[2], x[1], { lang: 'de', strict: ctx.strict, eq: ctx.eq }); return c.ok && !c.notes.includes('umlaut'); }) : null;
    const corr = artBad || best;
    const diff = !m.ok && /\s/.test(corr.trim()) && /\s/.test(inp.value.trim()) ? [inp.value, corr] : null;
    const notes = m.ok ? m.notes : m.notes.map(n => 'strict_' + n);
    ctx.done(m.ok ? 'right' : 'wrong', { answer: inp.value, correct: corr, diff, notes, msg: artBad ? `Falscher Artikel – richtig: ${artBad}.` : (m.near ? 'Fast – achte auf die Schreibung.' : null), speak: corr });
  }
  setFooter(ctx, [hintBtn(ctx), primaryBtn('Prüfen', check)].filter(Boolean));
};
RENDER.choice = ctx => {
  const { item, pack } = ctx.entry, multi = Array.isArray(item.answer);
  add(ctx.card, el('div', { class: 'kind' }, kindLabel(item, pack)), el('div', { class: 'prompt' }, txt(pack, item.prompt)),
    item.context ? el('div', { class: 'context' }, item.mark ? highlight(item.context, item.mark) : txt(pack, item.context)) : null, MX.figure(item.figure));
  const order = item.keepOrder || item.grid || item.options.length <= 2 ? item.options.map((o, i) => i) : shuffle(item.options.map((o, i) => i));
  const box = el('div', { class: 'options' + (item.grid ? ' grid' : '') });
  if (!multi) {
    for (const i of order) add(box, el('button', { 'data-i': i, onclick: e => {
      const ok = i === item.answer; e.currentTarget.classList.add(ok ? 'right' : 'wrong');
      if (!ok) box.querySelector(`[data-i="${item.answer}"]`).classList.add('right');
      ctx.done(ok ? 'right' : 'wrong', { answer: item.options[i], correct: item.options[item.answer] });
    } }, txt(pack, item.options[i])));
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
  } }, txt(pack, item.options[i])));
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
/** a gap field: at least `min` characters wide, growing with its text up to the line width; letters like m and w are wider than 1ch */
function sizeGap(inp, min) {
  const fit = () => { inp.style.width = `calc(${(Math.max(min, [...inp.value].length) * 1.15 + 0.6).toFixed(1)}ch + 22px)`; };
  inp.style.maxWidth = '100%'; fit(); inp.addEventListener('input', fit);
}
/** the text to show in the solution: the first answer (for ending gaps the stem is already in the text) */
function fullGap(before, answers) { return answers[0]; }
RENDER.cloze = ctx => {
  const { item, pack } = ctx.entry;
  const parts = item.text.split('___'), inputs = [];
  const multi = parts.length > 2; // more than one gap: "Nächste Lücke" until every gap is filled, then "Prüfen"
  let at = -1; // the gap that had the focus last
  const line = el('div', { class: 'cloze' });
  const txt = parts.slice();
  parts.forEach((_, i) => {
    const p = txt[i];
    if (i === parts.length - 1) { add(line, p); return; }
    // the word stem before a gap ("su___") and what sticks to it after ("___st", "___.") stay on one line with the gap
    const tail = (p.match(/\S+$/) || [''])[0], head = (txt[i + 1].match(/^\S+/) || [''])[0];
    txt[i + 1] = txt[i + 1].slice(head.length);
    add(line, p.slice(0, p.length - tail.length));
    {
      const inp = textInput(ctx, '…', () => advance(i));
      if (multi) inp.setAttribute('enterkeyhint', 'next');
      // 2.3.1: a gap whose answers are plain numbers ("457, 458, ___") opens the digit pad, as a num question does
      if (item.answers[i].every(a => /^[0-9]+$/.test(String(a).trim()))) inp.setAttribute('inputmode', 'numeric');
      // the gap starts as wide as its longest answer and grows with what the child types (2.2: "1234" showed as "123")
      sizeGap(inp, Math.max(2, ...item.answers[i].map(a => [...String(a)].length)));
      inp.setAttribute('aria-label', 'Lücke ' + (i + 1)); inputs.push(inp); add(line, el('span', { class: 'gapw' }, tail, inp, head));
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
  ctx.mode = mode;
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
    // self check: the answer is in, so the coin's clock stops while the child compares
    ta.disabled = true; if (S && S.game) G.pauseCoin(S);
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
        el('button', { class: 'keep', onclick: () => ctx.done('right', { answer: ta.value, correct: m.answer, showCorrect: true, speak: m.answer, self: true }) }, '✓ Richtig (nur kleine Punkte)'),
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

/* ------------------------------------------------------------------ maths items (2.1, mathe.js) */
/** the number field with a row of keys the phone's number pad may lack: − / , space (mixed numbers) % */
function numField(ctx, item, onEnter) {
  const inp = textInput(ctx, 'Zahl', onEnter);
  // keys: false (times tables): whole numbers only, the phone's digit pad and no extra key row
  const plain = item.keys === false;
  inp.setAttribute('inputmode', plain ? 'numeric' : 'decimal'); inp.classList.add('numin'); inp.setAttribute('aria-label', 'Deine Zahl');
  const put = s => {
    const a = inp.selectionStart == null ? inp.value.length : inp.selectionStart, b = inp.selectionEnd == null ? a : inp.selectionEnd;
    inp.setRangeText(s, a, b, 'end');
    if (document.activeElement !== inp) inp.focus({ preventScroll: true });
  };
  // the key must not take the focus: the soft keyboard stays open
  const key = (label, s, aria) => { const b = el('button', { class: 'nkey', type: 'button', 'aria-label': aria, onclick: () => put(s) }, label); b.addEventListener('mousedown', e => e.preventDefault()); return b; };
  const suffix = item.form === 'pct' ? '%' : item.unit || '';
  return [el('div', { class: 'numrow' }, inp, suffix ? el('span', { class: 'unit' }, suffix) : null),
    plain ? null : el('div', { class: 'numkeys' }, key('−', '-', 'Minus'), key('/', '/', 'Bruchstrich'), key(',', ',', 'Komma'), key('␣', ' ', 'Leerzeichen, z. B. für 1 3/4'), item.form === 'pct' ? null : key('%', '%', 'Prozent'))];
}
/** check a typed number; false when there is nothing to check yet */
function numDone(ctx, item, value) {
  const r = MX.check(item, value);
  if (r.empty) { toast('Schreib eine Zahl – raten ist erlaubt!'); return false; }
  if (r.bad) { toast('Das kann ich nicht als Zahl lesen. So geht es: −3 · 0,75 · 3/4 · 1 3/4' + (item.form === 'pct' ? '' : ' · 15 %'), 5000); return false; }
  ctx.done(r.result, { answer: value, correct: MX.solution(item), msg: r.msg || null, fehler: r.fehler || null, showCorrect: !!item.between });
  return true;
}
RENDER.num = ctx => {
  const { item, pack } = ctx.entry;
  const field = numField(ctx, item, () => numDone(ctx, item, field[0].firstChild.value));
  add(ctx.card, el('div', { class: 'kind' }, kindLabel(item, pack)), el('div', { class: 'prompt' }, txt(pack, item.prompt)),
    item.context ? el('div', { class: 'context' }, txt(pack, item.context)) : null, MX.figure(item.figure), field);
  setFooter(ctx, [hintBtn(ctx), primaryBtn('Prüfen', () => numDone(ctx, item, field[0].firstChild.value))].filter(Boolean));
};
RENDER.order = ctx => {
  const { item, pack } = ctx.entry, n = item.seq.length;
  const vs = item.seq.map(MX.parse), sep = vs.every(Boolean) ? (MX.cmp(vs[1], vs[0]) > 0 ? ' < ' : ' > ') : ' ; ';
  let idx = shuffle(item.seq.map((x, i) => i));
  for (let t = 0; t < 8 && idx.every((v, i) => v === i); t++) idx = shuffle(idx); // never already in order
  const lineBox = el('div', { class: 'tiles line' }), bank = el('div', { class: 'tiles' }), chosen = [];
  for (const i of idx) {
    const t = el('button', { class: 'tile' }, txt(pack, item.seq[i]));
    t.onclick = () => {
      if (t.classList.contains('used') || ctx.answered) return;
      t.classList.add('used');
      const c = el('button', { class: 'tile', 'data-i': i }, txt(pack, item.seq[i]));
      c.onclick = () => { if (ctx.answered) return; c.remove(); t.classList.remove('used'); chosen.splice(chosen.indexOf(c), 1); };
      chosen.push(c); add(lineBox, c);
    };
    add(bank, t);
  }
  add(ctx.card, el('div', { class: 'kind' }, kindLabel(item, pack)), el('div', { class: 'prompt' }, txt(pack, item.prompt || (sep === ' > ' ? 'Ordne der Größe nach. Beginne mit der größten Zahl.' : 'Ordne der Größe nach. Beginne mit der kleinsten Zahl.'))),
    el('p', { class: 'muted small' }, 'Tippe die Zahlen der Reihe nach an. Oben antippen nimmt eine Zahl zurück.'), lineBox, bank);
  setFooter(ctx, [hintBtn(ctx), primaryBtn('Prüfen', () => {
    if (chosen.length < n) { toast('Tippe alle Zahlen an.'); return; }
    const got = chosen.map(c => +c.dataset.i);
    let inv = 0; for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (got[a] > got[b]) inv++;
    const result = inv === 0 ? 'right' : inv === 1 && n >= 3 ? 'partial' : 'wrong'; // one swap of neighbours: almost
    chosen.forEach((c, p) => c.classList.add(got[p] === p ? 'ok' : 'no'));
    ctx.done(result, { answer: got.map(i => item.seq[i]).join(sep), correct: item.seq.join(sep), msg: result === 'partial' ? 'Fast: zwei Zahlen sind vertauscht.' : null });
  })].filter(Boolean));
};
RENDER.numline = ctx => {
  const { item, pack } = ctx.entry, place = item.mode === 'place';
  const nl = MX.numline(item, { mark: place ? null : item.mark });
  add(ctx.card, el('div', { class: 'kind' }, kindLabel(item, pack)),
    el('div', { class: 'prompt' }, txt(pack, item.prompt || (place ? 'Wo liegt diese Zahl? Tippe auf die Zahlengerade.' : 'Welche Zahl zeigt der rote Pfeil?'))),
    // the default prompt names no number; a pack's own prompt names it or asks to work it out (then showing it would give it away)
    place && !item.prompt ? el('div', { class: 'nltarget' }, 'Gesucht: ', el('b', null, txt(pack, String(item.target).replace(/-/g, '−')))) : null, el('div', { class: 'nlbox' }, nl.svg));
  if (!place) {
    const field = numField(ctx, item, () => numDone(ctx, item, field[0].firstChild.value));
    add(ctx.card, field);
    setFooter(ctx, [hintBtn(ctx), primaryBtn('Prüfen', () => numDone(ctx, item, field[0].firstChild.value))].filter(Boolean));
    return;
  }
  // place: tap the line (snaps to the nearest tick), then ◀ ▶ move it one tick
  let k = null, dotEl = null;
  const btn = primaryBtn('Prüfen', () => {
    if (k == null) { toast('Tippe zuerst auf die Zahlengerade.'); return; }
    const tk = nl.kOf(item.target), ok = k === tk;
    dotEl.setAttribute('class', 'pick ' + (ok ? 'right' : 'wrong'));
    if (!ok) nl.svg.append(MX.dot(nl, tk, 'right'));
    const off = Math.abs(k - tk) === 1 ? 'Knapp daneben: ein Strich zu weit ' + (k > tk ? 'rechts.' : 'links.') : null;
    ctx.done(ok ? 'right' : 'wrong', { answer: nl.valText(k), correct: String(item.target), msg: ok ? null : off });
  }, true);
  const show = () => { if (dotEl) dotEl.remove(); dotEl = MX.dot(nl, k, 'sel'); nl.svg.append(dotEl); btn.disabled = false; };
  nl.svg.addEventListener('click', e => { if (ctx.answered) return; k = nl.kAt(e.clientX); show(); });
  const nudge = d => el('button', { class: 'btn-sm', type: 'button', 'aria-label': d < 0 ? 'einen Strich nach links' : 'einen Strich nach rechts',
    onclick: () => { if (ctx.answered) return; k = k == null ? Math.round(nl.K / 2) : Math.max(0, Math.min(nl.K, k + d)); show(); } }, d < 0 ? '◀' : '▶');
  add(ctx.card, el('div', { class: 'row nudge' }, nudge(-1), el('span', { class: 'small muted spacer' }, 'Tippe auf die Zahlengerade. Mit ◀ ▶ schiebst du den Punkt genau.'), nudge(1)));
  setFooter(ctx, [hintBtn(ctx), btn].filter(Boolean));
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
  if (!S || !S.game) { S = null; return viewHome(); }
  const Gm = S.game, today = Math.round((cur.prog.days[dayStr()] || 0) / 60);
  // this fight or boss was finished off by settle (its last open questions done in this run, e.g. after a K.O.): no "Nochmal"
  const settled = (Gm.res && Gm.res.settled) || [];
  const done = Gm.won || settled.some(x => x.pid === Gm.pid && (x.kind === 'boss' ? Gm.kind === 'boss' && x.qid === Gm.qid : Gm.kind !== 'boss' && x.fid === Gm.fid));
  const box = el('div', null, el('div', { class: 'big-emoji' }, done ? (Gm.kind === 'boss' ? '👑' : '🏆') : Gm.escaped ? '💨' : '💪'),
    G.summaryBlock(S),
    el('div', { class: 'stats' }, el('div', { class: 'stat' }, el('b', null, S.right), el('span', { class: 'small muted' }, 'richtig')), el('div', { class: 'stat' }, el('b', null, S.wrong + S.partial), el('span', { class: 'small muted' }, 'noch üben'))),
    el('p', { class: 'center' }, `🔥 ${streak()} ${streak() === 1 ? 'Tag' : 'Tage'} in Folge · ${today} ${today === 1 ? 'Minute' : 'Minuten'} heute`));
  // a recap with every fight won: its stars (the lowest of its fights)
  const pk = Gm.pid && cur.packs[Gm.pid];
  if (done && pk && isDaily(pk) && cur.prog.dayStars[pk.id] && Q.questsOf(pk).every(q => Q.questState(pk, q).allWon)) {
    const st = cur.prog.dayStars[pk.id];
    add(box, el('div', { class: 'card center' }, el('div', { class: 'bigstars' }, starsEl(st)),
      el('p', null, st === 3 ? 'Tagesarbeit perfekt – alles gewusst!' : 'Tagesarbeit geschafft! Spiel einen Kampf nochmal für mehr Sterne.')));
  }
  if (S.weekDone) { const w = weekWin(S.weekDone); add(box, el('div', { class: 'card center weekwin' }, el('b', null, w.title), el('p', null, w.where))); }
  add(box, stk('summaryCard', S)); // 2.6 the stickers of this fight
  // 2.4 Test-Check: how many of the questions asked are still done (right in time)
  if (S.mode === 'check') {
    const asked = [...new Set((Gm.start || S.queue).map(q => q.key))].filter(k => ((cur.prog.items[k] || {}).ck || 0) >= S.start), ok = asked.filter(k => Q.doneRec(cur.prog.items[k])).length;
    const part = asked.length < Gm.n; // left early: the others were not asked today
    add(box, asked.length ? el('div', { class: 'card center' }, el('b', null, `📝 Test-Check: ${ok} von ${asked.length} sitzen noch`),
      part ? el('div', { class: 'small' }, `${asked.length} von ${Gm.n} Fragen gefragt`) : null,
      el('p', { class: 'small muted' }, ok < asked.length ? 'Was nicht mehr saß, kommt wieder – nur diese Fragen.' : part ? 'Die gefragten sitzen. Die anderen waren heute nicht dran.' : 'Alles sitzt – super!'))
      : el('div', { class: 'card center' }, el('b', null, '📝 Test-Check nicht gemacht'), el('p', { class: 'small muted' }, 'Er wartet noch auf dich – heute.')));
  }
  // fights and bosses finished off at this booking: their last open questions are done now (G.settle)
  if (settled.length) add(box, el('div', { class: 'card center' }, el('b', null, 'Geschafft – alle Fragen sitzen:'),
    settled.map(x => el('div', { class: 'small' }, (x.kind === 'boss' ? '👑 ' : '⚔️ ') + G.nameOf(x.foe) + ' · ' + x.title + (x.pts ? ` · +${x.pts} 🪙` : '')))));
  // 2.3: what is still open after this run comes back (wrong, too slow, right without the clock); everything else is
  // done. Times tables: every question of the fight comes back with the fight, so their wrong ones are listed as such
  const leftOf = keys => (keys || []).filter(k => Gm.perfect || !Q.doneRec(cur.prog.items[k]));
  const wrongLeft = leftOf(S.wrongKeys), slowLeft = leftOf(S.slowKeys).filter(k => !S.wrongKeys.includes(k)),
    calmLeft = leftOf(S.calmKeys).filter(k => !S.wrongKeys.includes(k) && !slowLeft.includes(k));
  // 2.4: right in time now, but missed twice or more before: one more right answer in "Meine Fehler besiegen"
  const onceLeft = Gm.perfect ? [] : [...new Set((Gm.start || S.queue).map(q => q.key))].filter(k => { const r = cur.prog.items[k]; return r && (r.lastAt || 0) >= S.start && Q.doneRec(r) && inMistake({ rec: r }); });
  if (wrongLeft.length || slowLeft.length || calmLeft.length || onceLeft.length) {
    const c = el('div', { class: 'card' }, el('h3', null, 'Diese Fragen kommen wieder:'), el('p', { class: 'small muted' }, Gm && Gm.perfect ? 'Wenn du diesen Kampf nochmal spielst – gleich oder morgen.'
      : 'Nur diese – alles andere, was richtig und in der Zeit war, ist erledigt.' + (onceLeft.length ? ' „noch 1×“: Die hattest du schon zweimal falsch oder nur fast richtig – noch einmal richtig in „Meine Fehler besiegen“, dann ist sie besiegt.' : '')));
    for (const k of wrongLeft.concat(slowLeft, calmLeft, onceLeft)) { const e = entryByKey(k); if (e) add(c, el('div', { class: 'list-item' }, el('div', { class: 'spacer pre' }, itemLabel(e.item), el('div', { class: 'small muted' }, correctLabel(e.item))), slowLeft.includes(k) ? el('span', { class: 'pill part' }, '⏳ zu langsam') : calmLeft.includes(k) ? el('span', { class: 'pill part' }, 'ohne Zeit') : onceLeft.includes(k) ? el('span', { class: 'pill part' }, 'noch 1×') : (cur.prog.items[k] || {}).last === 'partial' ? el('span', { class: 'pill part' }, '≈ halb richtig') : null)); }
    add(box, c);
  }
  const mode = S.mode, arg = S.arg;
  const toQuest = Gm.pid && Q.find(Gm.pid, Gm.qid) ? () => { S = null; go('quest', Gm.pid + '#' + Gm.qid); } : null;
  const toIsland = () => { S = null; if (packsOf(Gm.subj).length) go('subject', Gm.subj); else go('home'); };
  // not won: the same fight again; a fight asks only its questions still open (2.3), so the button says how many
  const again = done || mode === 'check' ? null : fightPlan(mode, arg), nAgain = again ? new Set(again.queue.map(q => q.key)).size : 0;
  const aw = lookW(again && again.spec && again.spec.show), nq = `${nAgain} ${nAgain === 1 ? 'Frage' : 'Fragen'}`; // 2.7/2.9: the look's labels
  const nx = done || S.mode === 'check' ? nextStep(Gm) : { label: nAgain ? `${aw.ic} Nochmal (${nq})` : aw.again, fn: () => startSession(mode, arg) };
  if (nx) add(box, el('button', { class: 'btn-pri btn-big', onclick: nx.fn }, nx.label), el('p'));
  add(box, el('button', { class: 'btn-big', onclick: toQuest || toIsland }, toQuest ? 'Zur Quest' : 'Zur Insel'));
  return box;
}
/** after a won fight: the quest's next fight, its boss, the next open recap or the next bad guy that is back */
function nextStep(Gm) {
  if (Gm.kind === 'fight' || Gm.kind === 'boss') {
    const fd = Q.find(Gm.pid, Gm.qid);
    if (fd) {
      const st = Q.questState(fd.pack, fd.q), f = st.fights.find(x => !x.won);
      const lk = lookFor({ kind: 'fight', pid: Gm.pid, subj: subjectOf(fd.pack) }), lw = lookW(lk); // 2.7/2.9: that start's look
      const kn = knownOn(fd.pack, fd.q, lk), toMap = what => ({ label: '🔦 Zur Karte: ' + what, fn: () => { S = null; go('quest', Gm.pid + '#' + Gm.qid); } });
      const fk = f && kn(f) ? f : st.fights.find(x => !x.won && kn(x)); // 2.9: on the quest map only a door already found
      if (fk) return { label: lw.next + fk.title, fn: () => startSession('fight', [Gm.pid, Gm.qid, fk.id].join('#')) };
      if (f) return toMap('Finde die nächste Tür!');
      if (st.bossOpen && !st.bossWon) return kn('boss') ? { label: '👑 Auf zum Endgegner!', fn: () => startSession('boss', Gm.pid + '#' + Gm.qid) } : toMap('Finde das Tor des Endgegners!');
      if (st.perfect) { // times tables: the next coin still open today (not the fight just played)
        const cf = st.fights.find(x => x.coins && !(Gm.kind === 'fight' && x.id === Gm.fid));
        if (cf) return { label: '⚔️ Nächster Kampf: ' + cf.title, fn: () => startSession('fight', [Gm.pid, Gm.qid, cf.id].join('#')) };
        if (st.bossOpen && st.bossCoins && Gm.kind !== 'boss') return { label: '👑 Endgegner: 🪙 1 bei 100 %', fn: () => startSession('boss', Gm.pid + '#' + Gm.qid) };
      }
      const later = Q.questsOf(fd.pack).find(q => q.id !== fd.q.id && !Q.questState(fd.pack, q).cleared);
      if (later && !isDaily(fd.pack)) return { label: '🗺️ Nächste Quest: ' + later.title, fn: () => { S = null; go('quest', fd.pack.id + '#' + later.id); } };
    }
    const pk = cur.packs[Gm.pid];
    if (pk && isDaily(pk)) {
      const nd = openDays().find(p => p.id !== pk.id), q = nd && Q.questsOf(nd)[0];
      if (q) return { label: '📅 Nächste Tagesarbeit: ' + subjectOf(nd), fn: () => { S = null; go('quest', nd.id + '#' + q.id); } };
    }
  }
  if (Gm.kind !== 'fehler') {
    const r = Q.rematches(Gm.subj).find(x => !(x.pack.id === Gm.pid && x.f.id === Gm.fid));
    if (r) return { label: '↻ ' + G.nameOf(Q.foeFor(r.pack, r.q, r.q.fights.indexOf(r.f))) + ' ist zurück!', fn: () => startSession('rematch', [r.pack.id, r.q.id, r.f.id].join('#')) };
  }
  return null;
}
function itemLabel(it) {
  return ({ vocab: it.term, typed: it.prompt + (it.context ? ' – ' + it.context : ''), choice: it.prompt + (it.context ? ' – ' + it.context : ''), kasus: `${it.word} (${it.sentence})`, cloze: it.text, fix: (it.latin ? it.latin + ' → ' : '') + it.wrong, sentence: it.latin || it.prompt, dictation: 'Diktat: ' + it.say, num: it.prompt, order: it.prompt || 'Ordnen', numline: it.prompt || 'Zahlengerade' })[it.type] || it.id;
}
function correctLabel(it) {
  return ({ vocab: (it.meanings || []).join(', '), typed: (it.answers || [])[0], choice: Array.isArray(it.answer) ? it.answer.map(i => (it.options || [])[i]).join(' · ') : (it.options || [])[it.answer], kasus: `${it.kasus} ${it.numerus}`, cloze: (it.answers || []).map(a => a[0]).join(' | '), fix: (it.fixed || [])[0], sentence: (it.answers || [])[0], dictation: (it.answers || [])[0], num: MX.solution(it), order: (it.seq || []).join(' ; '), numline: it.mode === 'place' ? String(it.target) : MX.solution(it) })[it.type] || '';
}

/* ------------------------------------------------------------------ parents (English) */
function withPin(fn) {
  if (!meta.pin) return fn();
  const inp = el('input', { type: 'password', inputmode: 'numeric', maxlength: 8, placeholder: 'PIN' });
  modal(el('div', null, el('h2', null, 'Parent PIN'), inp, el('p'), el('button', { class: 'btn-pri btn-big', onclick: () => { if (inp.value === meta.pin) { closeModal(); fn(); } else toast('Wrong PIN'); } }, 'OK')));
  setTimeout(() => inp.focus(), 50);
}
/** parent page (2.2.1): can this phone run Lernzeit without internet? The service worker serves the stored app
 * files once it controls the page; it only takes over after every app file was stored (sw.js install). */
async function offlineState() {
  try {
    if (!('serviceWorker' in navigator) || !('caches' in window) || location.protocol === 'file:') return 'Offline: not possible in this browser';
    const ready = !!navigator.serviceWorker.controller && !!(await caches.match('./', { ignoreSearch: true }));
    return ready ? 'Offline: ready ✓ – works without internet' : 'Offline: not ready yet – close the app and open it once more with internet';
  } catch (e) { return 'Offline: unknown'; }
}
/* parent page (2.3): one tab for this phone and the app, one tab per child; every part is a card that folds open */
let parentTab = null;  // 'app', or null = the tab of the profile that is open
let parentFrom = null; // the profile open when the parent page was opened: it is open again when the page is left
/* looking at another child's tab must not hand that child's game to the one who uses this phone. parentFrom is also kept
   in localStorage 'lzpf' (outside "lz.", so no backup carries it): after a reload ("Update now", a new version) or the
   phone closing the app on a child's tab, the start puts the player back (parentRestore). */
function setParentFrom(id) { parentFrom = id || null; try { if (parentFrom) localStorage.setItem('lzpf', parentFrom); else localStorage.removeItem('lzpf'); } catch (e) { /* private mode */ } }
function parentRestore() {
  let pf = parentFrom; try { pf = pf || localStorage.getItem('lzpf'); } catch (e) { /* none */ }
  if (pf && pf !== meta.active && meta.profiles.some(p => p.id === pf)) { meta.active = pf; saveMeta(); cur = null; }
  setParentFrom(null); parentTab = null;
}
function leaveParent() { parentRestore(); stk('holdWelcome'); go('home'); } // 2.6: "Album opened!" waits for the child's next screen
function viewParent() {
  if (!parentFrom) setParentFrom(meta.active); // every way in (Eltern, "Paket importieren", the import page's ← Back)
  const box = el('div', null, el('div', { class: 'topbar' }, el('button', { class: 'btn-ghost', onclick: leaveParent }, '← Zurück'), el('h1', { class: 'spacer', style: 'font-size:1.2rem' }, 'Parents')));
  const onApp = parentTab === 'app';
  add(box, el('div', { class: 'ptabs', role: 'tablist' },
    el('button', { class: 'ptab' + (onApp ? ' sel' : ''), role: 'tab', 'aria-selected': onApp ? 'true' : 'false', onclick: () => { parentTab = 'app'; go('parent'); } }, '⚙︎ App'),
    meta.profiles.map(pr => { const sel = !onApp && pr.id === meta.active; return el('button', { class: 'ptab' + (sel ? ' sel' : ''), role: 'tab', 'aria-selected': sel ? 'true' : 'false',
      onclick: () => { parentTab = null; if (meta.active !== pr.id) { meta.active = pr.id; saveMeta(); cur = null; } go('parent'); } }, pr.emoji + ' ' + pr.name); })));
  if (onApp) parentAppTab(box); else parentKidTab(box);
  add(box, el('img', { class: 'logo small', src: 'icons/logo.png', alt: '' }), el('p', { class: 'small muted center' }, 'Lernzeit ' + VERSION));
  return box;
}
/** the App tab: this phone and every profile on it (version, import, graphics, storage, profiles, PIN, backup) */
function parentAppTab(box) {
  const off = el('div', { class: 'small' }, 'Offline: checking …');
  offlineState().then(t => { off.textContent = t; });
  add(box, el('div', { class: 'card row' }, el('div', { class: 'spacer' }, el('b', null, 'App version ' + VERSION), off, el('div', { class: 'small muted' }, 'After you upload a new version to GitHub, wait 1–2 minutes, then tap “Update now” on each phone.')),
    el('button', { class: 'btn-pri btn-sm', onclick: e => updateNow(e.currentTarget) }, 'Update now')));
  add(box, el('button', { class: 'btn-pri btn-big', onclick: () => go('import') }, '📥 Import update file, pack or graphics'));
  // graphics: three private files
  const label = { helden: '1 heroes and helpers', gegner: '2 bad guys and bosses', welt: '3 world (scenes, islands, loot)' };
  const infos = G.PARTS.map(part => G.assetInfo(part)), have = infos.filter(Boolean), vers = [...new Set(have.map(a => a.version).filter(Boolean))];
  add(box, foldCard({ key: '*par:gfx', pic: tileEl('🖼️'), title: 'Game graphics (this phone)',
    sub: `${have.length} of ${G.PARTS.length} installed` + (vers.length ? ' · version ' + vers.join(', ') : ''),
    body: () => {
      const out = G.PARTS.map((part, i) => { const ai = infos[i]; return el('div', { class: 'small' }, (ai ? '✅ ' : '⬜ ') + `lernzeit-grafik-${label[part]}` + (ai ? ` · ${(ai.paths || []).length} images${ai.version ? ' · version ' + ai.version : ''}` : ' · not installed')); });
      if (have.length < G.PARTS.length) out.push(el('p', { class: 'small muted' }, 'Missing parts are drawn as simple emoji fighters and colour backgrounds. Import the three files lernzeit-grafik-1/2/3 with "Import" (one after the other). The old version-1 graphics file is not used any more.'));
      if (have.length || Object.keys(localStorage).some(k => k === 'lz.assets' || k.startsWith('lz.assets2.'))) out.push(el('button', { class: 'btn-sm btn-danger', onclick: async () => { if (confirm('Remove the game graphics from this device?')) { await G.removeAssets(); go('parent'); } } }, 'Remove graphics'));
      return out;
    } }));
  // storage: localStorage holds all profiles' packs and progress (the graphics are in a separate cache)
  const used = storageBytes(), cap = 5 * 1048576, pct = Math.min(100, Math.round(100 * used / cap));
  add(box, foldCard({ key: '*par:store', pic: tileEl('💽'), title: 'Storage on this phone', sub: `${(used / 1048576).toFixed(1)} MB of about 5 MB used` + (pct >= 70 ? ' – getting full!' : ''),
    body: () => [el('div', { class: 'bar store' + (pct >= 70 ? ' full' : '') }, el('div', { style: `width:${Math.max(2, pct)}%` })),
      el('p', { class: 'small' }, `${(used / 1048576).toFixed(1)} MB of about 5 MB used by the packs and progress of all profiles (the packs are stored compressed; the game graphics are stored separately).`),
      pct >= 70 ? el('p', { class: 'small', style: 'color:var(--bad)' }, 'Getting full: archive old daily recaps (in each child\'s tab, card "Packs and test dates") or remove packs of past tests. Download a backup first.') : null] }));
  add(box, foldCard({ key: '*par:profiles', pic: tileEl('👥'), title: 'Profiles', sub: meta.profiles.map(pr => pr.name).join(', ') || 'none',
    body: () => [meta.profiles.map(pr => el('div', { class: 'list-item' }, avatarEl(pr), el('div', { class: 'spacer' }, pr.name),
        el('button', { class: 'btn-sm', onclick: () => modal(el('div', null, el('h2', null, 'Edit profile'), profileForm(v => { Object.assign(pr, v); saveMeta(); closeModal(); go('parent'); }, pr))) }, 'Edit'),
        el('button', { class: 'btn-sm btn-danger', onclick: () => deleteProfile(pr) }, 'Delete'))),
      el('button', { onclick: () => modal(el('div', null, el('h2', null, 'New profile'), profileForm(v => { const keep = meta.active; addProfile(v); meta.active = keep; saveMeta(); closeModal(); go('parent'); }))) }, '+ Add profile'),
      el('p', { class: 'small muted' }, 'Each child has a tab at the top. Looking at a tab does not change who plays on this phone: the child who was playing is back when you leave this page. To switch the player, use “Profil wechseln” in the child’s own profile page.')] }));
  add(box, foldCard({ key: '*par:pin', pic: tileEl('🔒'), title: 'Parent PIN', sub: meta.pin ? 'A PIN protects this page' : 'No PIN',
    body: () => [el('p', { class: 'small muted' }, meta.pin ? 'A PIN protects this page.' : 'Optional: protect this page with a PIN.'),
      el('button', { onclick: () => { const v = prompt('New PIN (digits, empty = no PIN)', ''); if (v === null) return; meta.pin = v.trim() || null; saveMeta(); toast(meta.pin ? 'PIN set' : 'PIN removed'); go('parent'); } }, meta.pin ? 'Change PIN' : 'Set PIN')] }));
  add(box, foldCard({ key: '*par:backup', pic: tileEl('💾'), title: 'Backup', sub: 'All profiles, packs and progress of this phone',
    body: () => [el('p', { class: 'small muted' }, 'All profiles, packs and progress live only on this device. Download a backup now and then (and before changing phones).'),
      el('div', { class: 'row wrap' }, el('button', { onclick: downloadBackup }, 'Download backup'), el('button', { onclick: () => restoreBackup() }, 'Restore backup'))] }));
  add(box, devParentCard()); // dev.js
}
/** topics grouped by subject: questions right in time (done) of all, per topic. Topic ids are per pack, so a topic is
    counted per subject and topic id */
function topicsBySubject() {
  const by = new Map();
  for (const x of allEntries()) {
    if (x.item.more || !Q.visible(x.pack, x.item)) continue;
    const sj = subjectOf(x.pack), m = by.get(sj) || by.set(sj, new Map()).get(sj);
    for (const t of x.item.topics || []) {
      const s = m.get(t) || m.set(t, { tid: t, pk: x.pack, n: 0, seen: 0, done: 0, wrong: 0 }).get(t);
      s.n++; if (x.rec && x.rec.seen) { s.seen++; if (x.rec.last === 'wrong') s.wrong++; } if (isFit(x)) s.done++;
    }
  }
  return [...by.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([sj, m]) => ({ sj, topics: [...m.values()].sort((a, b) => a.done / a.n - b.done / b.n) }));
}
/** 2.6: points of a week by source (G.addPoints' third argument), for the parent. Counting starts with 2.6 (points.srcAt) */
function pointsWeek(off) {
  const pts = G.gs().points || {}, s = pts.src || {}, ws = weekStart(off), k = dayStr(ws), w = s[k], end = weekStart(off + 1).getTime();
  const at = pts.srcAt || Infinity; // when counting started for this child (markSplit, gs or the first point)
  const since = at > ws.getTime() && at < end ? (d => ` (counted since ${d.getDate()}.${d.getMonth() + 1}.)`)(new Date(at)) : '';
  if (!w) return at < end ? '0 points' + since : 'not counted yet';
  const o = Object.keys(w).filter(x => !['coin', 'boss', 'badge', 'piece'].includes(x)).reduce((a, x) => a + w[x], 0);
  const fc = fmtC;
  return [`coins ${fc(w.coin || 0)}`, `bosses ${w.boss || 0}`, `stickers ${w.badge || 0}`, w.piece ? `Goldsplitter ${w.piece}` : null, o ? `other ${fc(o)}` : null].filter(Boolean).join(' · ') + since; // 2.7: Goldsplitter only above 0
}
/** a child's tab: packs and tests, activity, topics and mistakes by subject, flags, fight settings, points, report */
function parentKidTab(box) {
  const p = profile();
  if (!p) return;
  // packs and test dates
  const removeBtn = pack => el('button', { class: 'btn-sm btn-danger', onclick: () => { if (confirm(`Remove "${pack.title}" for ${p.name}? It stays removed when you import the update file (you can bring it back there). Progress for its items is kept.`)) { delete cur.packs[pack.id]; (cur.prog.removed = cur.prog.removed || {})[pack.id] = Date.now(); saveProg(); savePacks(); go('parent'); } } }, 'Remove');
  const recaps = Object.values(cur.packs).filter(isDaily).sort((a, b) => b.daily.date.localeCompare(a.daily.date));
  const others = Object.values(cur.packs).filter(pk => !isDaily(pk));
  const next = upcomingExams(others)[0], old = recaps.filter(pk => daysUntil(pk.daily.date) < -60);
  add(box, foldCard({ key: 'par:packs', pic: tileEl('📚'), title: 'Packs and test dates',
    sub: [`${others.length} ${others.length === 1 ? 'pack' : 'packs'}`, recaps.length ? `${recaps.length} daily ${recaps.length === 1 ? 'recap' : 'recaps'}` : null, next ? `${next.ex.title} ${next.ex.date ? fmtDate(next.ex.date) : '(no date)'}` : null].filter(Boolean).join(' · '),
    body: () => {
      const out = [];
      if (!Object.keys(cur.packs).length) out.push(el('p', { class: 'muted' }, 'No pack yet for ' + p.name + '.'));
      for (const pack of others) {
        const inp = el('input', { type: 'date', value: examDateOf(pack) || '', onchange: e => { cur.prog.exams[pack.id] = e.target.value || null; saveProg(); toast('Saved'); } });
        const qs = Q.questsOf(pack), nf = qs.reduce((a, q) => a + q.fights.length, 0), nb = qs.filter(q => q.boss.length).length;
        out.push(el('div', { class: 'list-item' }, el('div', { class: 'spacer' }, el('b', null, pack.title), el('div', { class: 'small muted' }, `${subjectOf(pack)} · ${pack.items.length} items · ${qs.length} ${qs.length === 1 ? 'quest' : 'quests'}, ${nf} fights, ${nb} ${nb === 1 ? 'boss' : 'bosses'} · version ${pack.version || '–'}${pack.exam ? ' · ' + (pack.exam.title || 'test') : ''}`),
          pack.exam ? el('div', { class: 'row' }, el('span', { class: 'small' }, 'Test date:'), inp) : null), removeBtn(pack)));
      }
      if (recaps.length) out.push(el('details', { class: 'recaps' }, el('summary', null, `Daily recaps (${recaps.length}, newest ${fmtDate(recaps[0].daily.date)})`),
        recaps.map(pk => el('div', { class: 'list-item' }, el('div', { class: 'spacer' }, el('b', null, fmtDate(pk.daily.date) + ' · ' + subjectOf(pk)),
          el('div', { class: 'small muted' }, `${pk.daily.title || pk.title} · ${pk.items.length} items · ${cur.prog.dayStars[pk.id] ? '★'.repeat(cur.prog.dayStars[pk.id]) : 'not done yet'}`)), removeBtn(pk)))));
      // 2.5: packs set aside because they were broken (by the start or on the rescue screen)
      const bad = store.get('lz.bad.' + p.id, {}) || {};
      if (Object.keys(bad).length) out.push(el('div', { class: 'card', style: 'border-color:var(--bad)' }, el('b', null, 'Set aside (broken)'),
        Object.entries(bad).map(([k, b]) => el('div', { class: 'list-item' }, el('div', { class: 'spacer' }, el('b', null, String((b.pack && b.pack.title) || k)),
          el('div', { class: 'small muted' }, `${b.why || '?'} · ${b.at ? fmtDate(dayStr(new Date(b.at))) : ''}`)),
          el('button', { class: 'btn-sm', onclick: () => { const blob = new Blob([JSON.stringify(b.pack, null, 1)], { type: 'application/json' }); const a = el('a', { href: URL.createObjectURL(blob), download: `broken-${k}.json` }); add(document.body, a); a.click(); a.remove(); } }, 'Download'),
          el('button', { class: 'btn-sm btn-danger', onclick: () => { if (confirm(`Delete the broken pack "${(b.pack && b.pack.title) || k}" for good?`)) { const all = store.get('lz.bad.' + p.id, {}) || {}; delete all[k]; if (Object.keys(all).length) store.set('lz.bad.' + p.id, all); else store.del('lz.bad.' + p.id); go('parent'); } } }, 'Delete'))),
        el('p', { class: 'small muted' }, 'Import a fixed version of the pack to use it again. In the update file a changed version is ticked to come back; the same version stays away unless you tick “bring back”.')));
      if (old.length) out.push(el('button', { class: 'btn-sm', onclick: () => { if (confirm(`Archive ${old.length} daily recaps older than 60 days for ${p.name}? Their questions and answers are removed; the timeline keeps date, title and stars.`)) { archiveDays(60); go('parent'); } } }, `Archive ${old.length} recaps older than 60 days`));
      out.push(el('p'), el('button', { class: 'btn-pri', onclick: () => go('import') }, 'Import pack'));
      return out;
    } }));
  // activity
  const days = []; for (let i = 13; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); days.push(d); }
  const mins = days.map(d => Math.round((cur.prog.days[dayStr(d)] || 0) / 60)), max = Math.max(15, ...mins);
  const week = cur.prog.sessions.filter(s => s.at > Date.now() - 7 * DAY);
  add(box, foldCard({ key: 'par:days', pic: tileEl('📈'), title: 'Last 14 days', sub: `${mins[13]} min today · streak ${streak()} ${streak() === 1 ? 'day' : 'days'} · ${week.length} sessions this week`,
    body: () => [el('div', { class: 'days' }, mins.map(m => el('div', { style: `height:${Math.round(100 * m / max)}%`, title: m + ' min' }))),
      el('div', { class: 'days-l' }, days.map((d, i) => el('span', null, i % 2 ? '' : d.getDate() + '.'))),
      el('p', { class: 'small' }, `Minutes per day. This week: ${week.length} sessions · ${week.reduce((a, s) => a + s.n, 0)} answers, ${week.reduce((a, s) => a + s.right, 0)} right`)] }));
  // topics by subject
  const subs = topicsBySubject(), allN = subs.reduce((a, s) => a + s.topics.reduce((b, t) => b + t.n, 0), 0), allD = subs.reduce((a, s) => a + s.topics.reduce((b, t) => b + t.done, 0), 0);
  add(box, foldCard({ key: 'par:topics', pic: tileEl('🧩'), title: 'Topics by subject', sub: subs.length ? `${subs.length} ${subs.length === 1 ? 'subject' : 'subjects'} · ${allD} of ${allN} questions right in time` : 'No packs yet',
    body: () => [el('p', { class: 'small muted' }, 'Bar = share of the questions answered right in time (they do not come back). Weakest topics first.'),
      subs.map(({ sj, topics }) => { const n = topics.reduce((a, t) => a + t.n, 0), d = topics.reduce((a, t) => a + t.done, 0);
        return el('details', { class: 'subj' }, el('summary', null, el('span', null, iconOf(sj) + ' ' + sj), el('span', { class: 'small muted' }, `${topics.length} topics · ${n ? Math.round(100 * d / n) : 0} %`)),
          topics.map(t => el('div', { class: 'topic' }, el('div', { class: 'name small' }, topicObj(t.tid, t.pk) ? topicObj(t.tid, t.pk).title || t.tid : t.tid, el('div', { class: 'muted' }, `${t.seen}/${t.n} practised · ${t.done} right in time · ${t.wrong} last answer wrong`)),
            el('div', { class: 'bar' }, el('div', { style: `width:${Math.round(100 * t.done / t.n)}%` })), el('span', { class: 'small' }, Math.round(100 * t.done / t.n) + '%')))); })] }));
  // mistakes by subject
  const mist = allEntries().filter(x => x.rec && x.rec.wrong).sort((a, b) => b.rec.wrong - a.rec.wrong || (b.rec.lastAt || 0) - (a.rec.lastAt || 0));
  const mBy = new Map(); for (const x of mist) { const sj = subjectOf(x.pack); (mBy.get(sj) || mBy.set(sj, []).get(sj)).push(x); }
  add(box, foldCard({ key: 'par:mist', pic: tileEl('❌'), title: 'Most frequent mistakes', sub: mist.length ? `${mist.length} ${mist.length === 1 ? 'question' : 'questions'} answered wrong at least once · ${mBy.size} ${mBy.size === 1 ? 'subject' : 'subjects'}` : 'None yet',
    body: () => !mist.length ? el('p', { class: 'muted' }, 'None yet.') : [...mBy.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([sj, list]) =>
      el('details', { class: 'subj' }, el('summary', null, el('span', null, iconOf(sj) + ' ' + sj), el('span', { class: 'small muted' }, `${list.length} ${list.length === 1 ? 'question' : 'questions'}`)),
        el('table', { class: 'mist' }, el('tr', null, el('td', null, el('b', null, 'Item')), el('td', null, el('b', null, 'Wrong')), el('td', null, el('b', null, 'Now'))),
          list.slice(0, 20).map(x => el('tr', null, el('td', null, itemLabel(x.item), el('div', { class: 'small muted' }, '✓ ' + correctLabel(x.item)), x.rec.wa.length ? el('div', { class: 'small', style: 'color:var(--bad)' }, '✗ ' + x.rec.wa.join(' · ')) : null), el('td', null, x.rec.wrong + '×'), el('td', null, statusPill(x.rec, true))))),
        list.length > 20 ? el('p', { class: 'small muted' }, `… and ${list.length - 20} more (all in the report for Claude)`) : null)) }));
  // flags
  add(box, foldCard({ key: 'par:flags', pic: tileEl('🚩'), title: `Flagged by ${p.name}`, sub: cur.prog.flags.length ? `${cur.prog.flags.length} ${cur.prog.flags.length === 1 ? 'question' : 'questions'} flagged as maybe wrong` : 'Nothing flagged',
    body: () => {
      const out = cur.prog.flags.slice(-20).reverse().map(f => { const e = entryByKey(f.key); return el('div', { class: 'list-item' }, el('div', { class: 'spacer small' }, e ? itemLabel(e.item) : f.key, e ? el('div', { class: 'muted' }, '✓ ' + correctLabel(e.item) + ' · id ' + e.item.id) : null, f.note ? el('div', null, '“' + f.note + '”') : null)); });
      if (cur.prog.flags.length) out.push(el('button', { class: 'btn-sm', onclick: () => { if (confirm('Clear all flags?')) { cur.prog.flags = []; saveProg(); go('parent'); } } }, 'Clear flags'));
      else out.push(el('p', { class: 'muted small' }, 'The child can flag a question that looks wrong; it shows up here.'));
      return out;
    } }));
  // fight settings
  const st = cur.prog.settings;
  add(box, foldCard({ key: 'par:fights', pic: tileEl('⚔️'), title: 'Fights and time', sub: `Time for the coin × ${+st.tf || 1}`,
    body: () => {
      const out = [el('p', { class: 'small muted' }, 'Every question is one round against the bad guy. 70 % right wins the fight. Each question carries a prize until it is won once. Most carry a coin: right within the time = the coin. Its worth (¼ to 3 Home Assistant points) and its time come from the question\'s level, 1 (a quick pick) to 5 (a long sentence typed): level 1 ¼ point, 2 ½, 3 1, 4 2, 5 3. A pack can set a level or a time for a question; otherwise the app rates it by its kind, its length and its mode (a word card counts more when typed than when picked). A translation the child marks right themselves (self-check) pays at most 1 point. The Test-Check pays nothing and gives 1.5 times the time. About 1 in 5 (fixed per question, the same in every mode) carry a chest instead: right within the time = one item for the bag (potion or meteor), no point; with all three kinds of item full it stays shut and can be opened when the fight is played again. Times tables, the Test-Check and study cards have neither. A question answered right in time is done and does not come back on its own; only wrong, too slow and untimed ones (right without the clock after a K.O.) are asked again. Times-table packs are the exception: each fight is always played whole (also after a K.O.), with 1 coin per fully-right fight per day. The time is reading time plus typing time plus thinking time by level (5 to 10 s for a picked word, 7 to 17 s for a typed word, longer for sentences); this factor makes it longer or shorter for this child.'),
        el('p', { class: 'small' }, 'Time for the coin'),
        el('select', { onchange: e => { st.tf = +e.target.value; saveProg(); toast('Saved'); } },
          [[0.75, '× 0.75 (less time)'], [1, '× 1 (normal)'], [1.25, '× 1.25'], [1.5, '× 1.5'], [2, '× 2 (double time)']].map(([v, l]) => el('option', { value: v, selected: (+st.tf || 1) === v }, l)))];
      // packs with a coin per fight (times tables): their own time, so a fast child gets less time there only
      for (const pk of Object.values(cur.packs).filter(Q.perfectPack)) {
        const base = Q.itemTime(pk.items.find(i => !i.more) || pk.items[0]), tfp = st.tfp || {}, curF = +tfp[pk.id] || 0;
        const opts = [[0, `as above (${Math.round(base * (+st.tf || 1))} s)`]].concat([0.5, 0.625, 0.75, 1, 1.25, 1.5, 2].map(v => [v, `${Math.round(base * v * 10) / 10} s per question`]));
        out.push(el('p', { class: 'small' }, `${pk.title}: time per question (coin only at 100 % in time)`),
          el('select', { onchange: e => { st.tfp = Object.assign({}, st.tfp, { [pk.id]: +e.target.value || undefined }); saveProg(); toast('Saved'); } },
            opts.map(([v, l]) => el('option', { value: v, selected: curF === v }, l))));
      }
      // German → foreign-language questions: per subject, off by default (only if a pack has such items)
      const dirSubj = subjects().filter(sj => packsOf(sj).some(Q.hasDir));
      if (dirSubj.length) {
        out.push(el('p', { class: 'small' }, 'Questions where the child writes the foreign language from German:'));
        for (const sj of dirSubj) out.push(el('label', { class: 'row check' }, el('input', { type: 'checkbox', checked: Q.dirOn(sj), onchange: e => { st.dirOn = Object.assign({}, st.dirOn, { [sj]: e.target.checked }); saveProg(); toast('Saved'); } }), el('span', null, `${sj}: German → ${sj} questions ${Q.dirOn(sj) ? 'on' : 'off'}`)));
        out.push(el('p', { class: 'small muted' }, 'Switch on only if the class translates in this direction. The fights keep their bad guys; they just get these questions added.'));
      }
      return out;
    } }));
  // 2.7: the run look and Goldsplitter (per child; "absent" = the default: Goldsplitter on, "3 von 8")
  const gsOn = !!G.gsplitOn(), GSC = Object.assign({ SET: 8, ON: true, LABEL: 'von' }, typeof G.GS === 'object' ? G.GS : null);
  const rLoaded = typeof RN !== 'undefined', lOff = looksOff(), isls = subjects().filter(runPacks); // not an island with times tables only
  const looksOn = ['Kampf', rLoaded && !lOff.run && 'Lauf', rLoaded && !lOff.room && 'Schatzräume'].filter(Boolean);
  const rSub = looksOn.length === 1 ? 'Kampf only' : 'Looks: ' + looksOn.join(', ');
  add(box, foldCard({ key: 'par:run', pic: tileEl('🏰'), title: 'Kampf, Lauf, Schatzräume and Goldsplitter', sub: [rSub, `Goldsplitter ${gsOn ? 'on' : 'off'}`].join(' · '),
    body: () => {
      const out = [];
      // 2.11: the three looks, which ones the child may pick, what each island shows now, and the pace of each look
      out.push(el('p', { class: 'small muted' }, 'Three looks for the same fights, with the same questions, coins, chests, stars and the 70 % rule. ⚔️ Kampf: the fight stage. 🏃 Lauf: between two questions the child runs, jumps and slides through a short stretch to the next bad guy (at most 20 seconds, a good run about 10; about 2 minutes more per fight of 10 questions); a coin never depends on jumping. 🏰 Schatzräume (treasure rooms): the fight is a dark dungeon seen from above, one bad guy per room; the child explores it with a torch and walks into a bad guy to get his question (the same 20 second clock). The quest is a dark map there too: one door per fight and the boss gate, and the map remembers what was explored. In Lauf and Schatzräume a good run adds a little to that question\'s coin time: 1 second for every 3 seconds left on the clock, at most 3 seconds. The running time does not count as practice time.'),
        el('p', { class: 'small muted' }, 'The child picks the look with the switch on the quest page of each island (Kampf until the child taps another one). The switch shows on an island after the first won fight there. Kampf only: from 3 days before a dated test on that island until the test is over, in the Test-Check and in the times tables.'));
      if (!rLoaded) out.push(el('p', { class: 'small', style: 'color:var(--bad)' }, 'The run look did not load (run.js is missing): fights only. Upload index.html and run.js again.'));
      else {
        if (!roomsOn()) out.push(el('p', { class: 'small', style: 'color:var(--bad)' }, 'Schatzräume did not load (rooms.js is missing): Kampf and Lauf only. Upload index.html and rooms.js again.'));
        else if (typeof QM === 'undefined') out.push(el('p', { class: 'small', style: 'color:var(--bad)' }, 'The quest map did not load (qmap.js is missing): Schatzräume shows the plain fight list. Upload index.html and qmap.js again.'));
        if (typeof PF === 'undefined') out.push(el('p', { class: 'small', style: 'color:var(--bad)' }, 'The platformer did not load (plat.js is missing): the hero runs the old short way by himself. Upload index.html and plat.js again.'));
        // a tick per look; the old lock (showLock, both off) becomes the two flags at the first change
        const tick = (k, label) => el('label', { class: 'row check' }, el('input', { type: 'checkbox', checked: !rawOff()[k], onchange: e => {
          const o = Object.assign(rawOff(), { [k]: !e.target.checked }); delete st.showLock;
          if (o.run) st.noRun = true; else delete st.noRun;
          if (o.room) st.noRoom = true; else delete st.noRoom;
          saveProg(); toast('Saved'); go('parent');
        } }), el('span', null, label));
        out.push(el('p', { class: 'small' }, 'Looks the child may pick (⚔️ Kampf is always there)'), tick('run', '🏃 Lauf'), ...(roomsOn() ? [tick('room', '🏰 Schatzräume')] : []));
        const dm = d => { const [, m, dd] = String(d).split('-'); return `${+dd}.${+m}.`; }, nm = { run: 'Lauf', room: 'Schatzräume', arena: 'Kampf' };
        const now = sj => { const rs = runState(sj); return rs.why === 'test' ? `Kampf only until after the test on ${dm(rs.until)}` : rs.why === 'nowin' ? 'the switch shows after the first won fight' : rs.show ? `${nm[rs.look]} picked` : 'Kampf only'; };
        out.push(el('p', { class: 'small' }, 'Now'), looksOn.length === 1 ? el('p', { class: 'small' }, 'Kampf only on every island (Lauf and Schatzräume are off).')
          : !isls.length ? el('p', { class: 'small' }, 'No island has packs for these looks yet.') : el('ul', { class: 'small' }, isls.map(sj => el('li', null, `${sj}: ${now(sj)}`))));
        const paces = isls.map(sj => runPace(sj)).filter(p => p.run.k + p.room.k + p.arena.k);
        if (paces.length) paces.forEach(p => out.push(el('p', { class: 'small' }, p.line))); else out.push(el('p', { class: 'small muted' }, 'No fights in the last 7 days.'));
      }
      const g = G.gs(), lab = st.gsLabel || GSC.LABEL;
      out.push(el('label', { class: 'row check' }, el('input', { type: 'checkbox', checked: gsOn, onchange: e => {
          // only a value that differs from the default is stored: unticking writes false, ticking deletes the key
          if (e.target.checked === GSC.ON) delete st.gsplit; else Object.assign(st, { gsplit: e.target.checked });
          saveProg(); toast('Saved'); go('parent'); // the card's sub line names the state
        } }), el('span', null, 'Goldsplitter on')),
        el('p', { class: 'small muted' }, `1 piece for every right answer to a new or still-open question, in every look. ${GSC.SET} pieces = 1 point. About +10 % points a week. Off: the 2.6 chests then take coins away with nothing back.`),
        el('p', { class: 'small' }, 'Show pieces as'),
        el('select', { onchange: e => { if (e.target.value === GSC.LABEL) delete st.gsLabel; else Object.assign(st, { gsLabel: e.target.value }); saveProg(); toast('Saved'); } },
          [['von', `3 von ${GSC.SET} (simple)`], ['frac', `3/${GSC.SET} (fraction)`]].map(([v, l]) => el('option', { value: v, selected: lab === v }, l))),
        el('p', { class: 'small' }, `Pieces now ${+g.pieces || 0} of ${GSC.SET} · all pieces ever ${+g.piecesTotal || 0}`));
      return out;
    } }));
  // coins and chore points
  const gm = G.gs(), open = G.pointsOpen(), cs = gm.coinStats, fc = fmtC;
  const whole = Math.floor(open + 1e-9); // 2.13: Home Assistant takes whole points; ¼, ½ and ¾ stay open until they make one
  add(box, foldCard({ key: 'par:points', pic: tileEl('🪙'), title: 'Chore points and coins', sub: `${fc(open)} ${open === 1 ? 'point' : 'points'} not yet added · ${cs.got} coins won`,
    body: () => {
      const out = [el('p', null, el('b', { style: 'font-size:1.4rem' }, fc(open) + ' points'), ' not yet added'),
        whole > 0 ? el('button', { class: 'btn-pri', onclick: () => { if (confirm(`Mark ${whole} points as added in Home Assistant?`)) { gm.points.paid += whole; saveProg(); go('parent'); } } }, `Mark ${whole} as added`) : null,
        whole !== open && open > 0 ? el('p', { class: 'small muted' }, `Only whole points are marked; the ${fc(open - whole)} stays open until it makes a whole point.`) : null,
        el('p', { class: 'small muted' }, `A coin is worth ¼ to 3 points, by how hard the question is (level 1 ¼ · 2 ½ · 3 1 · 4 2 · 5 3). A boss pays ${G.BOSS_PTS || 10} once. 8 Goldsplitter = 1 point (unless switched off). Earned so far: ${fc(gm.points.earned)}, added: ${fc(gm.points.paid)}.`),
        el('p', { class: 'small' }, 'This week: ' + pointsWeek(0)), el('p', { class: 'small muted' }, 'Last week: ' + pointsWeek(-1))];
      const logs = gm.points.log.slice(-8).reverse();
      if (logs.length) out.push(el('table', { class: 'mist' }, logs.map(l => { const d = new Date(l.at); return el('tr', null, el('td', null, `${d.getDate()}.${d.getMonth() + 1}. ${pad(d.getHours())}:${pad(d.getMinutes())}`), el('td', null, '+' + fmtC(l.pts)), el('td', null, l.why)); })));
      out.push(el('h3', null, 'Coins'), el('p', { class: 'small' }, `Won ${cs.got} (worth ${fc(cs.val != null ? cs.val : cs.got)} points) · too slow ${cs.slow} · taken by the bad guy (wrong) ${cs.lost}`));
      const chs = gm.chestStats || {}; // 2.6: 1 in 5 questions guard a chest (one item for the bag, no points) instead of the coin
      out.push(el('p', { class: 'small' }, `Chests (1 in 5 questions, an item instead of a coin, no points): opened ${chs.got || 0} · too slow ${chs.slow || 0} · wrong ${chs.lost || 0} · left shut, bag full ${chs.full || 0}`));
      const isl = Object.entries(gm.coinIsl);
      if (isl.length) out.push(el('table', { class: 'mist' }, el('tr', null, el('td', null, el('b', null, 'Island')), el('td', null, el('b', null, 'Won')), el('td', null, el('b', null, 'Slow')), el('td', null, el('b', null, 'Wrong')), el('td', null, el('b', null, 'Hero'))),
        isl.map(([sj, c]) => el('tr', null, el('td', null, sj), el('td', null, c.got), el('td', null, c.slow), el('td', null, c.lost), el('td', null, `${Q.heroRank(gm.coins[sj] || 0)}/21`)))));
      out.push(el('p', { class: 'small muted' }, `Fights won: ${gm.fightWins} · bosses beaten: ${gm.bossWins} · K.O.s: ${gm.kos}`));
      return out;
    } }));
  add(box, stk('parentCard', p) || (typeof B === 'undefined' ? el('p', { class: 'small', style: 'color:var(--bad)' }, 'Stickers did not load (badges.js is missing): upload index.html and badges.js again, then bump CACHE in sw.js.') : null)); // 2.6 stickers: the switch per child (badges.js)
  // report
  add(box, foldCard({ key: 'par:report', pic: tileEl('📋'), title: 'Report for Claude', sub: 'Copy it for a follow-up pack on the weak spots',
    body: () => [el('p', { class: 'small muted' }, 'Copy this and paste it into your Claude project to get a follow-up pack that drills the weak spots.'),
      el('div', { class: 'row wrap' }, el('button', { class: 'btn-pri', onclick: () => { const t = buildReport(); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('Copied'), () => modal(el('div', null, el('h3', null, 'Report'), el('textarea', { style: 'min-height:50vh' }, t)))); } }, 'Copy report'),
        el('button', { onclick: () => modal(el('div', null, el('h3', null, 'Report'), el('textarea', { style: 'min-height:60vh' }, buildReport()))) }, 'Show'))] }));
}
function storageBytes() { let n = 0; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); n += (k.length + (localStorage.getItem(k) || '').length) * 2; } return n; }
/** old daily recaps leave only a line in the timeline: date, title, stars */
function archiveDays(maxAge) {
  const arch = cur.prog.dayArchive || (cur.prog.dayArchive = []);
  for (const pk of Object.values(cur.packs)) if (isDaily(pk) && daysUntil(pk.daily.date) < -maxAge) {
    // c: questions that already paid their coin (1 coin = 1 household point): a re-imported recap does not pay them twice
    const c = pk.items.filter(it => { const r = cur.prog.items[keyOf(pk, it)]; return r && r.coin; }).map(it => it.id);
    // 2.6 h: chests already opened (won once, like a coin): a re-imported recap does not open them again
    const h = pk.items.filter(it => { const r = cur.prog.items[keyOf(pk, it)]; return r && !r.coin && r.chest; }).map(it => it.id);
    arch.push(Object.assign({ id: pk.id, s: subjectOf(pk), d: pk.daily.date, t: pk.daily.title || pk.title, st: cur.prog.dayStars[pk.id] || 0, c }, h.length ? { h } : {}));
    delete cur.packs[pk.id]; if (cur.prog.dayAt) delete cur.prog.dayAt[pk.id];
    for (const k of Object.keys(cur.prog.items)) if (k.startsWith(pk.id + '/')) { cur.prog.rightArch = (cur.prog.rightArch || 0) + (cur.prog.items[k].right || 0); delete cur.prog.items[k]; }
  }
  cur.prog.dayArchive = arch.slice(-400);
  savePacks(); saveProg();
}
function deleteProfile(pr) {
  if (!confirm(`Delete ${pr.name} with all packs and progress on this device?`)) return;
  store.del('lz.packs.' + pr.id); store.del('lz.prog.' + pr.id); store.del('lz.bad.' + pr.id);
  meta.profiles = meta.profiles.filter(x => x.id !== pr.id);
  if (meta.active === pr.id) meta.active = meta.profiles[0] ? meta.profiles[0].id : null;
  if (parentFrom === pr.id) setParentFrom(meta.active); // the player was deleted: the one open now plays after the page
  saveMeta(); cur = null; if (!meta.profiles.length) { setParentFrom(null); parentTab = null; } meta.profiles.length ? go('parent') : go('home');
}
function buildReport() {
  const p = profile(), lines = [];
  lines.push(`Lernzeit report – ${p.name} – ${dayStr()}`);
  for (const pack of Object.values(cur.packs)) { const ex = activeExam(pack); lines.push(`Pack: ${pack.title} (id ${pack.id}, version ${pack.version || '-'})${ex ? `; ${ex.title} on ${ex.date || 'date unknown'}` : ''}`); }
  const week = cur.prog.sessions.filter(s => s.at > Date.now() - 7 * DAY);
  lines.push(`Last 7 days: ${week.length} sessions, ${Math.round(week.reduce((a, s) => a + (s.secs || 0), 0) / 60)} min, ${week.reduce((a, s) => a + s.n, 0)} answers, ${week.reduce((a, s) => a + s.right, 0)} right.`);
  lines.push('', 'Topics by subject (done = last answer right in time; done questions do not come back, wrong, too slow, untimed and new ones do; times-table packs are always played whole):');
  for (const { sj, topics } of topicsBySubject()) {
    lines.push(sj + ':');
    for (const t of topics) { const o = topicObj(t.tid, t.pk); lines.push(`- ${(o && o.title) || t.tid} [${t.tid}]: ${Math.round(100 * t.done / t.n)}% done (${t.done}/${t.n}; ${t.seen} practised, last answer wrong on ${t.wrong})`); }
  }
  lines.push('', 'Most frequent mistakes (item | correct | wrong answers given | times wrong, state now: wrong / half right / too slow / untimed = comes back; right 1x, needs 2 = missed twice or more, in the mistakes fight until right twice in a row; fixed = beaten):');
  for (const x of allEntries().filter(x => x.rec && x.rec.wrong).sort((a, b) => b.rec.wrong - a.rec.wrong).slice(0, 40))
    lines.push(`- [${x.item.id}] ${itemLabel(x.item)} | ${correctLabel(x.item)} | ${x.rec.wa.join(' / ') || '-'} | ${x.rec.wrong}x, now ${STATUS_EN[statusOf(x.rec)].replace(' ✓', '')}`);
  const types = fehlerStats(null);
  if (types.length) { lines.push('', 'Mistake types (open now = items not beaten yet: 1 right answer in time beats a mistake, 2 in a row if missed twice or more; tests = from corrected tests):'); for (const t of types) lines.push(`- ${t.f.title || t.id} [${t.id}]: ${t.open} open, ${t.tests} in tests`); }
  const gm = G.gs(), cs = gm.coinStats;
  lines.push('', `Fights: ${gm.fightWins} won, ${gm.bossWins} bosses beaten, ${gm.kos} K.O.s. Coins: ${cs.got} won (worth ${fmtC(cs.val != null ? cs.val : cs.got)} points), ${cs.slow} too slow, ${cs.lost} lost by a wrong answer (time factor ${cur.prog.settings.tf || 1}). Points: ${fmtC(gm.points.earned)} earned, ${fmtC(G.pointsOpen())} not yet added.`);
  const checks = cur.prog.sessions.filter(x => x.mode === 'check' && (x.n > 0 || x.slow > 0) && x.at > Date.now() - 14 * DAY); // left before any answer: no check
  if (checks.length) { lines.push('Test-Checks, last 14 days (done questions of an upcoming test asked again with the clock; wrong, half right and too slow ones are open again; too slow = the time ran out, answered right afterwards or not at all):');
    for (const x of checks) lines.push(`- ${dayStr(new Date(x.at))} ${x.arg}: ${x.n}${x.size > x.n ? ` of ${x.size}` : ''} answered, ${x.right} right, ${x.n - x.right} wrong or half right${x.slow ? `; ${x.slow} too slow` : ''}`); }
  const lost = [];
  for (const pk of Object.values(cur.packs)) for (const q of Q.questsOf(pk)) for (const f of q.fights) { const r = Q.fightRec(pk, f.id); if (r && !r.won && r.runs) lost.push(`${pk.id}#${f.id} (${f.title}, ${r.runs} tries)`); }
  if (lost.length) lines.push('Fights not won yet after trying: ' + lost.slice(0, 20).join('; '));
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
      add(out, el('div', { class: 'fb wrong' }, el('div', { class: 'title' }, 'Old graphics file (version 1)'), el('div', { class: 'small' }, 'Lernzeit 2 needs the three new files lernzeit-grafik-1, -2 and -3. Import those instead.')));
      return;
    }
    if (p && p.format === 'lernzeit-assets-2') {
      const n = Object.keys(p.files || {}).length, have = G.assetInfo(p.part);
      add(out, el('div', { class: 'fb right' }, el('div', { class: 'title' }, p.title || 'Game graphics'),
        el('div', { class: 'small' }, `Part "${p.part}": ${n} images${p.version ? ', version ' + p.version : ''}. Stored on this device for all profiles.` + (have ? ` Replaces the installed version ${have.version || ''}.` : ''))),
        el('button', { class: 'btn-pri btn-big', onclick: async e => {
          const btn = e.currentTarget; // currentTarget is gone after the await
          btn.disabled = true; btn.textContent = 'Installing …';
          try { const k = await G.installAssets(p); toast(`Installed ${k} images`); if (view === 'import') go('parent'); } // left the page meanwhile: stay where you are
          catch (err) { toast('Failed: ' + err.message, 5000); btn.disabled = false; btn.textContent = 'Install graphics'; }
        } }, 'Install graphics'));
      return;
    }
    // one pack, a list of packs, or a bundle { "format": "lernpack-bundle-1", "packs": [...] } (e.g. a day's recaps)
    const list = Array.isArray(p) ? p : p && p.format === 'lernpack-bundle-1' && Array.isArray(p.packs) ? p.packs : [p];
    if (!list.length) { add(out, el('div', { class: 'fb wrong' }, el('div', { class: 'title' }, 'The list is empty'))); return; }
    let res;
    try { res = list.map(pk => ({ pk, v: validatePack(pk) })); }
    catch (err) { add(out, el('div', { class: 'fb wrong' }, el('div', { class: 'title' }, 'This pack cannot be checked'), el('div', { class: 'small' }, String(err && err.message || err)), el('p', { class: 'small' }, 'Send this line back to Claude and ask for a corrected pack.'))); return; }
    const bad = res.filter(r => r.v.errs.length);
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
    if (list.some(pk => pk.for) && !list.every(pk => pk.for)) { // half update file, half not: refuse, never guess whose the rest is
      add(out, el('div', { class: 'fb wrong' }, el('div', { class: 'title' }, 'Some packs say whose they are, others do not'),
        list.filter(pk => !pk.for).map(pk => el('div', { class: 'small' }, '• no "for": ' + (pk.title || pk.id))),
        el('p', { class: 'small' }, 'Send these lines back to Claude and ask for a corrected file.')));
      return;
    }
    if (list.every(pk => pk.for)) { updateImport(out, p, list, warns); return; } // the update file: every pack says whose it is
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
            // an archived recap comes back: its coins stay paid, and it leaves the archive (it is a normal recap again)
            const pg = store.get('lz.prog.' + pid, null);
            if (pg && bringBack(pg, pk)) store.set('lz.prog.' + pid, pg);
          }
          if (!store.set('lz.packs.' + pid, packs)) { cur = null; return; } // store.set shows the error; no success toast
          clearBad(pid, list.map(pk => pk.id));
        }
        cur = null; toast(list.length > 1 ? `Imported ${list.length} packs` : 'Imported' + (notes[0] ? ': ' + notes[0] : '')); go('parent');
      } }, list.length > 1 ? `Import ${list.length} packs` : 'Import'));
  }
  add(box, el('div', { class: 'card' }, el('p', { class: 'small muted' }, 'Choose the .json file Claude made, or paste its text.'),
    el('button', { class: 'btn-pri', onclick: () => file.click() }, 'Choose file'), file, el('p'), ta, el('p'), el('button', { onclick: () => check() }, 'Check pasted text')), out);
  return box;
}
/* The update file (Lernzeit-Update.json): a bundle whose packs all carry "for": ["Anna"] … Each name goes to the profile
   of that name on this phone (or the one the parent picked last time, meta.kidMap); the parent can change it here.
   Unchanged packs are skipped; packs the parent archived (old daily recaps) stay archived; nothing is ever deleted. */
const firstName = s => String(s || '').trim().toLowerCase().split(/\s+/)[0] || '';
/** a pack imported on purpose: an archived recap leaves the archive (its coins stay paid), a removed pack is wanted again.
    The update version (pg.upd) stays: an older update file must still count as older. Changes pg (lz.prog.<pid>) in place; true if it changed */
function bringBack(pg, pk) {
  let ch = false;
  const ai = pg.dayArchive ? pg.dayArchive.findIndex(a => a.id === pk.id) : -1;
  if (ai >= 0) {
    pg.items = pg.items || {};
    for (const id of pg.dayArchive[ai].c || []) { const k = pk.id + '/' + id; pg.items[k] = pg.items[k] || newRec(); pg.items[k].coin = pg.items[k].coin || Date.now(); }
    for (const id of pg.dayArchive[ai].h || []) { const k = pk.id + '/' + id; pg.items[k] = pg.items[k] || newRec(); pg.items[k].chest = pg.items[k].chest || Date.now(); } // 2.6
    pg.dayArchive.splice(ai, 1); ch = true;
  }
  if (pg.removed && pg.removed[pk.id]) { delete pg.removed[pk.id]; ch = true; }
  return ch;
}
function kidProfile(name) {
  const k = firstName(name), m = (meta.kidMap || {})[k];
  if (m === '-') return null; // the parent said: not on this phone
  if (m && meta.profiles.some(p => p.id === m)) return m;
  const p = meta.profiles.find(pr => firstName(pr.name) === k);
  return p ? p.id : null;
}
/** what an import would do for one profile: new, updated, same, archived (old recap), removed (by the parent),
    older (this phone has the pack from a later update file: importing would bring back old questions) */
function importPlan(pid, pks, ver) {
  const packs = store.get('lz.packs.' + pid, {}), pg = store.get('lz.prog.' + pid, null) || {};
  return pks.map(pk => {
    const old = packs[pk.id], had = (pg.upd || {})[pk.id];
    if (!old && (pg.dayArchive || []).some(a => a.id === pk.id)) return { pk, st: 'archived' };
    if (!old && (pg.removed || {})[pk.id]) return { pk, st: 'removed' };
    if (!old) return { pk, st: 'new' };
    if (JSON.stringify(old) === JSON.stringify(pk)) return { pk, st: 'same' };
    if (ver && had && had > ver) return { pk, st: 'older', had };
    const oldIds = new Set(old.items.map(i => i.id));
    return { pk, st: 'updated', nNew: pk.items.filter(i => !oldIds.has(i.id)).length };
  });
}
function updateImport(out, bundle, list, warns) {
  const names = [...new Set(list.flatMap(pk => pk.for.map(firstName)))];
  const label = n => list.flatMap(pk => pk.for).find(x => firstName(x) === n) || n;
  const pick = {}; for (const n of names) pick[n] = kidProfile(n);
  const touched = new Set(); // names whose profile the parent chose here
  // the real update file (bundle with a version): archived recaps and removed packs stay away unless ticked; a single pack file brings them back
  const ver = bundle && bundle.format === 'lernpack-bundle-1' && bundle.version ? String(bundle.version) : '', isUpd = !!ver;
  const extra = {}; // `${pid}|${packId}` -> ticked: bring back (archived/removed) or import anyway (older)
  const tick = (pid, r) => {
    const k = pid + '|' + r.pk.id;
    if (!(k in extra)) { // 2.5: a pack set aside as broken comes back when the file carries a changed (fixed) version of it
      const b = r.st === 'removed' && (store.get('lz.bad.' + pid, {}) || {})[r.pk.id];
      const sig = x => JSON.stringify(Object.assign({}, x, { for: undefined })); // "for" only says whose it is
      extra[k] = (r.st !== 'older' && !isUpd) || !!(b && sig(b.pack) !== sig(r.pk));
    }
    return k;
  };
  const mineOf = pr => list.filter(pk => pk.for.some(n => pick[firstName(n)] === pr.id));
  const XTXT = { archived: 'archived recap – bring back', removed: 'removed on this phone – bring back', older: 'OLDER than on this phone – import anyway' };
  const plan = el('div');
  const draw = () => {
    plan.innerHTML = '';
    let older = 0, latest = '';
    for (const pr of meta.profiles) {
      const mine = mineOf(pr); if (!mine.length) continue;
      const rows = importPlan(pr.id, mine, ver), c = st => rows.filter(r => r.st === st).length;
      older += c('older'); rows.forEach(r => { if (r.had && r.had > latest) latest = r.had; });
      add(plan, el('div', { class: 'card' }, el('b', null, pr.emoji + ' ' + pr.name),
        el('div', { class: 'small' }, [c('new') ? `${c('new')} new` : null, c('updated') ? `${c('updated')} updated` : null, c('same') ? `${c('same')} unchanged` : null,
          c('archived') ? `${c('archived')} archived` : null, c('removed') ? `${c('removed')} removed` : null, c('older') ? `${c('older')} older (skipped)` : null].filter(Boolean).join(' · ')),
        rows.filter(r => r.st === 'new' || r.st === 'updated').map(r => el('div', { class: 'small muted' }, `• ${r.st === 'new' ? 'new' : 'updated'}: ${isDaily(r.pk) ? 'Recap ' + fmtDate(r.pk.daily.date) + ' · ' : ''}${r.pk.title}${r.st === 'updated' && r.nNew ? ` (+${r.nNew} questions)` : ''}`)),
        rows.filter(r => XTXT[r.st]).map(r => { const k = tick(pr.id, r); return el('label', { class: 'small', style: 'display:block' },
          el('input', { type: 'checkbox', checked: extra[k], style: 'width:auto', onchange: e => { extra[k] = e.target.checked; } }),
          ` ${isDaily(r.pk) ? 'Recap ' + fmtDate(r.pk.daily.date) + ' · ' : ''}${r.pk.title}: ${XTXT[r.st]}`); })));
    }
    if (older) plan.prepend(el('div', { class: 'fb wrong' }, el('div', { class: 'title' }, 'This file is OLDER than the update on this phone'),
      el('div', { class: 'small' }, `File ${ver}, phone ${latest}. ${older} ${older === 1 ? 'pack was' : 'packs were'} skipped so the newer questions stay. Pick the newest Lernzeit-Update.json – or tick "import anyway" to go back on purpose.`)));
    if (!plan.children.length) add(plan, el('p', { class: 'small muted' }, 'Nothing for the profiles on this phone. Pick a profile above.'));
  };
  const sel = names.map(n => el('label', { class: 'list-item' }, el('span', { class: 'spacer' }, `Packs for ${label(n)} →`),
    el('select', { onchange: e => { pick[n] = e.target.value === '-' ? null : e.target.value; touched.add(n); draw(); } },
      [el('option', { value: '-', selected: !pick[n] }, '– not on this phone –')].concat(meta.profiles.map(pr => el('option', { value: pr.id, selected: pick[n] === pr.id }, pr.emoji + ' ' + pr.name))))));
  add(out, el('div', { class: 'fb right' }, el('div', { class: 'title' }, bundle.title || 'Lernzeit update'),
    el('div', { class: 'small' }, `${list.length} packs${ver ? ' · version ' + ver : ''}`),
    warns.length ? el('details', { class: 'small' }, el('summary', null, warns.length + ' notes'), warns.slice(0, 20).map(x => el('div', null, '• ' + x))) : null),
    ...sel, plan, el('p'),
    el('button', { class: 'btn-pri btn-big', onclick: () => {
      const unmapped = names.filter(n => !pick[n]);
      if (unmapped.length === names.length) { toast('Pick a profile first (Packs for … →).', 3500); return; }
      // remember the choice: a picked profile, or "not on this phone" only when the parent chose it (a failed name match is no choice)
      meta.kidMap = Object.assign({}, meta.kidMap);
      for (const n of names) { if (pick[n]) meta.kidMap[n] = pick[n]; else if (touched.has(n)) meta.kidMap[n] = '-'; }
      saveMeta();
      let nNew = 0, nUpd = 0, nBack = 0, nStay = 0;
      for (const pr of meta.profiles) {
        const mine = mineOf(pr); if (!mine.length) continue;
        const all = importPlan(pr.id, mine, ver);
        const rows = all.filter(r => r.st === 'new' || r.st === 'updated' || (XTXT[r.st] && extra[pr.id + '|' + r.pk.id]));
        nStay += all.filter(r => XTXT[r.st]).length - rows.filter(r => XTXT[r.st]).length;
        const pg = store.get('lz.prog.' + pr.id, null) || {};
        let pgCh = false;
        if (ver) { pg.upd = pg.upd || {}; for (const r of all) if (r.st === 'same' && pg.upd[r.pk.id] !== ver) { pg.upd[r.pk.id] = ver; pgCh = true; } }
        const packs = rows.length ? store.get('lz.packs.' + pr.id, {}) : null;
        for (const r of rows) {
          packs[r.pk.id] = r.pk;
          if (XTXT[r.st]) { bringBack(pg, r.pk); nBack++; } else if (r.st === 'new') nNew++; else nUpd++;
          if (ver) { pg.upd = pg.upd || {}; pg.upd[r.pk.id] = ver; }
          pgCh = true;
        }
        // prog first: if the packs write then fails, a brought-back recap is only missing (offered as new next time) and its paid coins stay recorded
        if (pgCh && !store.set('lz.prog.' + pr.id, pg)) { cur = null; return; } // store.set shows the error; no success toast
        if (packs && !store.set('lz.packs.' + pr.id, packs)) { cur = null; return; }
        clearBad(pr.id, rows.map(r => r.pk.id));
      }
      const parts = [nNew + nUpd + nBack ? `Done: ${nNew} new, ${nUpd} updated${nBack ? `, ${nBack} back` : ''}` : 'Everything was already up to date',
        nStay ? `${nStay} not imported (archived, removed or older)` : null,
        unmapped.length ? `nothing for ${unmapped.map(label).join(', ')} (not on this phone)` : null].filter(Boolean);
      cur = null; toast(parts.join(' · '), 4000); go('parent');
    } }, 'Import update'));
  draw();
}
// lz.assets / lz.assets2.<part> describe the graphics in this device's cache: device state, not part of a backup
const backupKey = k => k.startsWith('lz.') && k !== 'lz.assets' && !k.startsWith('lz.assets2.');
function downloadBackup() {
  const data = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (backupKey(k)) data[k] = localStorage.getItem(k); }
  // the player, not the child whose tab is on screen
  if (parentFrom && parentFrom !== meta.active && data['lz.meta']) { try { const m = JSON.parse(data['lz.meta']); m.active = parentFrom; data['lz.meta'] = JSON.stringify(m); } catch (e) { /* keep as is */ } }
  const blob = new Blob([JSON.stringify({ app: 'lernzeit', version: VERSION, at: new Date().toISOString(), data })], { type: 'application/json' });
  const a = el('a', { href: URL.createObjectURL(blob), download: `lernzeit-backup-${dayStr()}.json` }); add(document.body, a); a.click(); a.remove();
}
/** 2.6: the weekly points split (parent page) counts for each child from the first start of 2.6, a restore or a new
 *  profile on: points.srcAt is stored per child, so a backup carries it; an older backup gets the time of the restore */
function markSplit() {
  // 2.6.0 kept one start per phone ('lzsplit'): taken over once for the children on this phone, then removed
  let t = Date.now(); try { const d = +localStorage.getItem('lzsplit'); if (d > 0 && d < t) t = d; } catch (e) { /* none */ }
  for (const p of (meta && meta.profiles) || []) {
    try {
      const prog = store.get('lz.prog.' + p.id, null);
      if (!prog || (prog.game && prog.game.points && prog.game.points.srcAt)) continue; // none yet: gs() sets it
      const g = prog.game || (prog.game = {}); g.points = g.points || { log: [], paid: 0 };
      g.points.srcAt = t; store.set('lz.prog.' + p.id, prog);
    } catch (e) { /* storage full: counting starts with the child's first point */ }
  }
  try { localStorage.removeItem('lzsplit'); } catch (e) { /* none */ }
}
function restoreBackup() {
  const f = el('input', { type: 'file', accept: '.json,application/json' });
  f.onchange = async () => {
    try {
      const b = JSON.parse(await f.files[0].text());
      if (b.app !== 'lernzeit' || !b.data) throw new Error('Not a Lernzeit backup');
      if (!confirm('Replace everything on this device with the backup from ' + (b.at || '?').slice(0, 10) + '?')) return;
      // all or nothing: if the backup does not fit, the device keeps its own data
      const snap = {}; Object.keys(localStorage).filter(backupKey).forEach(k => { snap[k] = localStorage.getItem(k); });
      try {
        Object.keys(snap).forEach(k => localStorage.removeItem(k));
        for (const [k, v] of Object.entries(b.data)) if (backupKey(k)) localStorage.setItem(k, zipFor(k, v)); // 2.12: an older backup's plain packs are stored compressed
      } catch (e) {
        Object.keys(localStorage).filter(backupKey).forEach(k => localStorage.removeItem(k));
        for (const [k, v] of Object.entries(snap)) localStorage.setItem(k, v);
        throw new Error('not enough storage on this device (nothing was changed)');
      }
      meta = store.get('lz.meta', { profiles: [], active: null, pin: null }); cur = null; setParentFrom(null); parentTab = null; markSplit(); toast('Backup restored'); stk('holdWelcome'); go('home');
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
  if (meta.profiles.length && ['home', 'subject', 'quest', 'me'].includes(view) && $('#modal').classList.contains('hidden')) render();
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
markSplit(); // 2.6: the weekly points split counts from the update (or a new profile) on, per child
/** the version note waits while another toast is showing (e.g. the weekly cup on the first home screen) */
function showVersionNote(tries = 0) {
  if (!$('#toast').classList.contains('hidden') && tries < 3) { setTimeout(() => showVersionNote(tries + 1), 4200); return; }
  toast('Lernzeit ist jetzt Version ' + VERSION + ' ✨', 3500);
}
if ('speechSynthesis' in window) speechSynthesis.getVoices();
{ // the app was reloaded or closed on the parent page: the child who plays here, not the tab looked at; the parent may still hold the phone
  let pf0 = null; try { pf0 = localStorage.getItem('lzpf'); } catch (e) { /* none */ }
  parentRestore(); if (pf0) stk('holdWelcome');
}
if (meta.active && !meta.profiles.find(p => p.id === meta.active)) meta.active = meta.profiles[0] ? meta.profiles[0].id : null;
history.replaceState({ v: 'home' }, '');
// first screen once the graphics are loaded; the version note after it, so a toast of that screen comes first
G.loadAssets().catch(() => {}).then(() => { try { render(); } finally { if (versionNote) setTimeout(showVersionNote, 600); } });
