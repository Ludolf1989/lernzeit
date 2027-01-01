/* Lernzeit 2.0 fight rules: one fight = one bad guy, every question is a round.
   70 % rule: with n questions the hero needs R = ceil(0.7 n) hits; each hit takes 100/R % of the bad guy's health,
   each wrong answer 100/(n − R + 1) % of the hero's (K.O. at the (n − R + 1)-th). A bad guy at 0 % before the
   last question is dizzy: the rest is a bonus round (coins count, no damage to the hero).
   Coin: one per question until it is won (rec.coin). Right in time: the hero takes it (2.13: worth ¼ to 3 Home Assistant
   points by the question's level, quest.js coinOf). Wrong: the bad guy takes it. Time up: the bad guy takes it, the question stays open.
   2.6 chests (the parent's rule 17.12): 1 in 5 questions (fixed per question, Q.chestKey) guard a chest instead of the
   coin: right in time = one item for the bag (no points, no hero coin), won once like a coin. Loot drops only on every
   3rd right answer in a row (the 20 % chance went when the chests came). A throw at a boss is a show only: his bar drops,
   the hits he needs stay the same and a throw never makes him dizzy.
   2.7 Goldsplitter (on unless the parent switched it off): every right answer to a question still open before it gives
   1 piece, in time or too slow (at most one slow piece in a row per question), in every look and kind of fight; none in
   calm mode, the Test-Check or times tables. 8 pieces = 1 point; never on the hero ladder, never taken back.
   The show is drawn by stage.js (2.7: every stage call goes through the show seam, SHOWS); the structure (quests,
   fights) is in quest.js.
   2.7 run look "Lauf" (spec.show 'run', chosen in app.js fightPlan): the same fight, but the hero runs a 5 s leg to
   each bad guy (run.js draws it) and the card opens when he arrives; the hearts show the same health units. Without
   run.js, or for a stage whose course failed, it is a Kampf.
   2.9 room look "Schatzräume" (spec.show 'room'): the same fight in a dark dungeon seen from above (rooms.js); the child
   walks to the bad guys, each meeting is the Lauf duel (the course has the platformer's interface, so SHOWS.plat plays
   it). Without rooms.js or run.js it is a Kampf.
   Loaded before quest.js and app.js; uses their helpers only inside functions. */
'use strict';
const G = (() => {
  const BAG_MAX = 5, THROW_MAX = 3, TIME_S = 15, BOSS_PTS = 10, POWER = 1.25, RUN_BONUS_MAX = 3, CHECK_F = 1.5;
  // 2.7 Goldsplitter (design 3.1 rule 3): 1 piece per right answer to a question still open before it, GS_SET pieces =
  // 1 point (log line GS_WHY, source 'piece'). The parent's two settings per child, "absent" = these defaults:
  // settings.gsplit (a boolean only when it differs from GS_ON) and settings.gsLabel ('von' = "3 von 8", 'frac' = "3/8")
  const GS_SET = 8, GS_WHY = 'Goldsplitter', GS_ON = true, GS_LABEL = 'von';
  /** 2.7/2.9: the looks where the hero moves between the questions (Lauf, Schatzräume): their show, hearts and heroes */
  const moves = show => show === 'run' || show === 'room';
  const gsplitOn = () => { const v = cur.prog.settings && cur.prog.settings.gsplit; return typeof v === 'boolean' ? v : GS_ON; };
  const gsLabelOf = () => (cur.prog.settings && cur.prog.settings.gsLabel) || GS_LABEL;
  const pieceLabel = k => gsLabelOf() === 'frac' ? `${k}/${GS_SET}` : `${k} von ${GS_SET}`;
  // health in whole units, so halves, cloze gaps (up to 10) and the 10 % items never leave a rounding rest:
  // a hit is U units, the bad guy has R·U, the hero (n − R + 1)·U
  const U = 2520;
  const LOOT = {
    heal: { icon: '🧪', name: 'Heiltrank', tip: '+10 % Leben', w: 40 },
    time: { icon: '⏳', name: 'Zeittrank', tip: '+15 Sekunden für Münze oder Truhe', w: 35 },
    throw: { icon: '☄️', name: 'Meteor', tip: 'Nur gegen Endgegner: BUMM auf seine Lebensleiste (höchstens 3 pro Kampf)', w: 25 },
  };
  const WORDS = ['BAMM!', 'ZACK!', 'WUMMS!', 'POW!', 'KRACH!', 'BOING!', 'PENG!', 'WUSCH!'];
  const OUCH = ['AUA!', 'UFF!', 'AUTSCH!', 'HUCH!'];
  const FALLBACK = {
    heroes: [['🦸', 'Held']], bad: [['👺', 'Straßen-Gauner'], ['🤖', 'Robo-Rüpel'], ['👻', 'Geister-Klau'], ['🦹', 'Masken-Mann'], ['👾', 'Pixel-Monster'], ['🧟', 'Schlurfi'], ['💀', 'Knochen-Kalle'], ['👹', 'Oger-Olli']],
    boss: [['🐉', 'Feuerdrache'], ['🦖', 'Riesen-Rex'], ['🐙', 'Krakenkönig'], ['👿', 'Dunkler Fürst']],
    grads: { A: ['#8fd3f4', '#7cb342'], B: ['#9fb8d0', '#8d8d8d'], C: ['#3b3355', '#1d2b53'], D: ['#ff8a50', '#5b1f1f'], '': ['#7fb3d5', '#d6c9a8'] },
  };
  /** hooks: one call per game event; dev.js (event log) and badges.js (stickers) listen */
  const listeners = [];
  // developer mode (dev.js), only while a test run wants it: drop = chance of loot per right answer (null = only every
  // 3rd right in a row), chest = every open question guards a chest
  const dev = { drop: null, chest: false };
  function emit(ev, data) { for (const f of listeners) try { f(ev, data); } catch (e) { /* a listener must not break the fight */ } }

  /* ---------------------------------------------------------------- graphics: three private files (heroes, enemies, world) */
  const PARTS = ['helden', 'gegner', 'welt'];
  let A = null; // { m: {part: manifest}, url: {path: objectURL}, v1: manifest|null }
  const dropUrls = () => { if (A) Object.values(A.url).forEach(u => URL.revokeObjectURL(u)); A = null; };
  async function loadAssets() {
    dropUrls();
    if (!('caches' in window)) return;
    const ms = {}; for (const p of PARTS) { const m = store.get('lz.assets2.' + p, null); if (m) ms[p] = m; }
    const v1 = store.get('lz.assets', null);
    try {
      const c = await caches.open('lernzeit-assets'), url = {};
      const load = async paths => { for (const p of paths) if (!url[p]) { const r = await c.match(p); if (r) url[p] = URL.createObjectURL(await r.blob()); } };
      for (const p of Object.keys(ms)) {
        await load(ms[p].paths || []);
        if (!(ms[p].paths || []).every(x => url[x])) delete ms[p]; // a half-present part is left out
      }
      // version 1.2 graphics: only its islands are still used, until the world file is installed
      let old = null;
      if (v1 && !ms.welt) { await load((v1.islands || []).map(i => i.src)); old = v1; }
      A = { m: ms, url, v1: old };
    } catch (e) { A = null; }
  }
  async function installAssets(pack) {
    if (!('caches' in window)) throw new Error('This browser cannot store the graphics.');
    if (pack.format === 'lernzeit-assets-1') throw new Error('This is the old graphics file (version 1). Lernzeit 2 needs the three new files lernzeit-grafik-1/2/3.');
    const part = pack.part;
    if (!PARTS.includes(part)) throw new Error('Unknown graphics part: ' + part);
    const c = await caches.open('lernzeit-assets');
    await pruneAssets(c);
    // every install writes under its own prefix: the installed version stays whole until the new manifest is saved
    // (an update that fails or is cut off midway leaves the old graphics working)
    const old = store.get('lz.assets2.' + part, null), prefix = part + '/' + Date.now().toString(36) + '/', paths = [];
    try {
      for (const [p, b64] of Object.entries(pack.files || {})) {
        const bin = atob(b64), bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const type = p.endsWith('.webp') ? 'image/webp' : p.endsWith('.png') ? 'image/png' : 'image/jpeg';
        await c.put(new Request(prefix + p), new Response(new Blob([bytes], { type }), { headers: { 'Content-Type': type } }));
        paths.push(prefix + p);
      }
    } catch (e) { for (const p of paths) await c.delete(p); throw e; }
    const m = Object.assign({}, pack); delete m.files; m.paths = paths; m.prefix = prefix;
    if (!store.set('lz.assets2.' + part, m)) { for (const p of paths) await c.delete(p); throw new Error('Storage full – the new graphics were not installed (the old ones are unchanged)'); }
    if (old) for (const p of old.paths || []) await c.delete(p);
    // the world file replaces the version 1.2 graphics completely
    if (part === 'welt') { const v1 = store.get('lz.assets', null); if (v1) { for (const p of v1.paths || []) await c.delete(p); store.del('lz.assets'); } }
    await loadAssets();
    if (!A || !A.m[part]) throw new Error('The images could not be read back from the device storage.');
    return paths.length;
  }
  /** cache entries no manifest lists (an install that was cut off): removed before the next install */
  async function pruneAssets(c) {
    const keep = new Set(), add = p => keep.add(new Request(p).url);
    for (const part of PARTS) { const m = store.get('lz.assets2.' + part, null); if (m) (m.paths || []).forEach(add); }
    const v1 = store.get('lz.assets', null); if (v1) (v1.paths || []).forEach(add);
    for (const r of await c.keys()) if (!keep.has(r.url)) await c.delete(r);
  }
  async function removeAssets() {
    for (const p of PARTS) store.del('lz.assets2.' + p);
    store.del('lz.assets'); dropUrls();
    if ('caches' in window) await caches.delete('lernzeit-assets');
  }
  const src = (part, p) => (A && p && A.url[(A.m[part] ? A.m[part].prefix : '') + p]) || null;
  function fighter(id) {
    if (!A || !id) return null;
    for (const part of ['helden', 'gegner']) { const m = A.m[part]; if (m && m.fighters && m.fighters[id]) return Object.assign({ id, part }, m.fighters[id]); }
    return null;
  }
  function helperOf(id) { const m = A && A.m.helden; return (m && m.helpers && m.helpers[id]) ? Object.assign({ id, part: 'helden' }, m.helpers[id]) : null; }
  const atlasUrl = f => f && src(f.part, f.atlas);
  const faceSrc = id => { const f = fighter(id) || helperOf(id); return f ? src(f.part, f.face) : null; };
  const portraitSrc = id => { const f = fighter(id) || helperOf(id); return f ? src(f.part, f.portrait) : null; };
  const world = () => (A && A.m.welt) || null;
  const wsrc = p => src('welt', p);
  function islandList() {
    const w = world();
    if (w && w.islands) return w.islands.filter(i => wsrc(i.src)).map(i => ({ id: i.id, img: wsrc(i.src) }));
    if (A && A.v1) return (A.v1.islands || []).filter(i => A.url[i.src]).map(i => ({ id: i.id, img: A.url[i.src] }));
    return [];
  }
  function lootImg(k) { const w = world(), l = w && w.loot && w.loot[k]; return l ? wsrc(Array.isArray(l) ? l[0] : l) : null; }
  /** ids of the scenes of a letter (A, B, C, D; '' = all) */
  function sceneIds(letter) { const w = world(); return ((w && w.scenes) || []).filter(s => !letter || s.letter === letter).map(s => s.id); }
  function sceneOf(id) { const w = world(), s = w && (w.scenes || []).find(x => x.id === id); return s ? { img: wsrc(s.src), ground: s.ground || 0.86 } : null; }
  /** fighters by role: heroes in rank order, bad guys and bosses with at least one attack move */
  function roster(role) {
    const m = A && A.m[role === 'hero' ? 'helden' : 'gegner'];
    if (m && m.fighters) {
      const ids = Object.keys(m.fighters).filter(id => m.fighters[id].role === role && (role === 'hero' || ST.moves(m.fighters[id]).length));
      return role === 'hero' ? ids.sort((a, b) => (m.fighters[a].rank || 99) - (m.fighters[b].rank || 99)) : ids.sort();
    }
    return role === 'hero' ? ['emo-hero'] : FALLBACK[role === 'boss' ? 'boss' : 'bad'].map((x, i) => `emo-${role}-${i}`);
  }
  function nameOf(id) {
    const f = fighter(id) || helperOf(id); if (f) return f.name;
    const m = /^emo-(bad|boss)-(\d+)$/.exec(id || ''); if (m) return FALLBACK[m[1]][+m[2] % FALLBACK[m[1]].length][1];
    return 'Held';
  }
  function emojiOf(id) { const m = /^emo-(bad|boss)-(\d+)$/.exec(id || ''); return m ? FALLBACK[m[1]][+m[2] % FALLBACK[m[1]].length][0] : '🦸'; }
  const helperIds = () => { const m = A && A.m.helden; return m && m.helpers ? Object.keys(m.helpers).sort((a, b) => (+a.replace(/\D/g, '') || 0) - (+b.replace(/\D/g, '') || 0)) : []; };

  /* ---------------------------------------------------------------- profile state (migrated from 1.2 on every load) */
  function gs() {
    const g = cur.prog.game || (cur.prog.game = {});
    g.points = g.points || { log: [], paid: 0 };
    if (g.points.earned == null) g.points.earned = g.points.log.reduce((a, l) => a + l.pts, 0);
    if (!g.points.srcAt) g.points.srcAt = Date.now(); // 2.6: the weekly split counts from here (a new profile; saved with its progress)
    g.weeks = g.weeks || {};
    g.coins = g.coins || {};            // coins per island (subject): the hero ladder
    g.coinStats = Object.assign({ got: 0, slow: 0, lost: 0 }, g.coinStats || {});
    if (g.coinStats.val == null) g.coinStats.val = g.coinStats.got; // 2.13: coins before 2.13 were worth 1 each
    g.coinIsl = g.coinIsl || {};        // the same per island
    g.chestStats = Object.assign({ got: 0, slow: 0, lost: 0, full: 0 }, g.chestStats || {}); // 2.6 chests opened, missed, left shut (bag full)
    g.heroIsl = g.heroIsl || {};        // chosen hero per island
    g.heroSeen = g.heroSeen || {};      // highest hero rank already celebrated per island
    if (!g.bag) { // the 1.2 bag: food becomes health potions, the time stop a time potion
      const inv = g.inv || {};
      g.bag = { heal: Math.min(BAG_MAX, (inv.medi || 0) + (inv.burger || 0) + (inv.snack || 0)), time: Math.min(BAG_MAX, (inv.zeit || 0) + (inv.j5050 || 0)), throw: 0 };
    }
    for (const k of ['winRow', 'fightWins', 'bossWins', 'kos', 'bestRow', 'rightRow', 'bosses']) g[k] = g[k] || 0;
    if (g.bestCombo > g.bestRow) g.bestRow = g.bestCombo; // the 1.2 record "beste Combo" is the same record
    if (g.bosses > g.bossWins) g.bossWins = g.bosses;     // 1.2 counted beaten bosses in g.bosses (2.0 counts both)
    return g;
  }
  function pointsOpen() { const p = gs().points; return p.earned - p.paid; }
  /** src: where the points come from (coin, boss, badge, piece, test; else other), for the weekly split on the parent page */
  function addPoints(n, why, src) {
    if (n <= 0) return;
    const p = gs().points; p.earned += n;
    // a line merges into the last one (same why, within 6 h). 2.7: one Goldsplitter line in between does not split the
    // coin lines: the line before it merges and moves to the end (time order kept). Without a Goldsplitter line: as 2.6
    const L = p.log, last = L[L.length - 1], prev = L[L.length - 2];
    const fresh = l => !!l && Date.now() - l.at < 6 * H;
    const into = fresh(last) && last.why === why ? last
      : fresh(prev) && prev.why === why && (why === GS_WHY || last.why === GS_WHY) ? prev : null;
    if (into && into === prev) { L.splice(L.length - 2, 1); L.push(into); }
    if (into) { into.pts += n; into.at = Date.now(); } else L.push({ at: Date.now(), pts: n, why });
    p.log = p.log.slice(-200);
    try { // 2.6: points per week by source (coin, boss, badge …) for the parent page; 26 weeks kept
      const s = p.src || (p.src = {}), wk = dayStr(weekStart(0)), w = s[wk] || (s[wk] = {}), k = src || 'other';
      if (!p.srcAt) p.srcAt = Date.now(); // when the split started counting (points earned before 2.6 are not in it)
      w[k] = (w[k] || 0) + n;
      const ks = Object.keys(s).sort(); while (ks.length > 26) delete s[ks.shift()];
    } catch (e) { /* the split is only a report */ }
  }
  const muted = () => localStorage.getItem('lz.mute') === '1';
  const tf = pid => { const st = cur.prog.settings, f = pid && st.tfp && st.tfp[pid]; return +f || +st.tf || 1; };
  /** hero of an island: the chosen one if unlocked, else the highest unlocked */
  function heroFor(subj) {
    const g = gs(), list = roster('hero'), rank = Q.heroRank(g.coins[subj] || 0);
    const pick = g.heroIsl[subj], i = list.indexOf(pick);
    if (pick && i >= 0 && i < rank) return pick;
    return list[Math.min(rank, list.length) - 1] || list[0];
  }

  /** 2.8 Lauf: a hero who can run and jump (both animations in the graphics file) */
  const canRun = id => { const f = fighter(id), an = f && f.anims, has = k => !!(an && an[k] && an[k].frames && an[k].frames.length); return has('run') && has('jump'); };
  /** the Lauf heroes of an island in rank order: { id, rank, open } (open: unlocked by the island's coins) */
  function runHeroes(subj) {
    const list = roster('hero'), rank = Q.heroRank(gs().coins[subj] || 0);
    return list.map((id, i) => ({ id, rank: i + 1, open: i < rank })).filter(x => canRun(x.id));
  }
  /** the hero of a Lauf: the child's last pick there if still possible, else the fight hero if he can run, else the
      highest unlocked runner; without runners (no graphics) the fight hero */
  function runHeroFor(subj) {
    const hs = runHeroes(subj).filter(x => x.open); if (!hs.length) return heroFor(subj);
    const g = gs(), pick = g.runHero && typeof g.runHero === 'object' ? g.runHero[subj] : null, fh = heroFor(subj);
    if (pick && hs.some(x => x.id === pick)) return pick;
    if (hs.some(x => x.id === fh)) return fh;
    return hs[hs.length - 1].id;
  }
  /** before a Lauf: "who runs today?" (only heroes with run and jump; locked ones grey). One tap starts. Fewer than two
      unlocked runners: no question, go() at once */
  function runHeroPicker(subj, go, look) {
    const hs = runHeroes(subj);
    if (hs.filter(x => x.open).length < 2) { go(); return; }
    const g = gs(), coins = g.coins[subj] || 0, cur0 = runHeroFor(subj);
    const box = look === 'room' // 2.9: the same heroes explore the Schatzräume
      ? el('div', null, el('h2', null, '🏰 Wer erkundet heute?'), el('p', { class: 'small muted' }, 'Hier erkunden nur Helden, die rennen und springen können.'))
      : el('div', null, el('h2', null, '🏃 Wer läuft heute?'), el('p', { class: 'small muted' }, 'Hier laufen nur Helden, die rennen und springen können.'));
    const grid = el('div', { class: 'heroes' });
    for (const x of hs) {
      const s = portraitSrc(x.id) || faceSrc(x.id), pic = s ? el('img', { src: s, alt: '' }) : el('div', { class: 'emo' }, '🦸');
      add(grid, el('button', { class: 'hero-card' + (x.id === cur0 ? ' sel' : '') + (x.open ? '' : ' locked'), disabled: !x.open,
        onclick: () => { const r = g.runHero && typeof g.runHero === 'object' && !Array.isArray(g.runHero) ? g.runHero : (g.runHero = {}); r[subj] = x.id; saveProg(); closeModal(); go(); } },
        pic, el('b', null, x.open ? nameOf(x.id) : `Held ${x.rank}`), el('span', { class: 'small muted' }, x.open ? `Rang ${x.rank}` : `🔒 noch ${Q.heroCost(x.rank) - coins} 🪙`)));
    }
    add(box, grid);
    modal(box);
  }

  /** 2.6: one item for the bag, of a kind that still has room (weights heal 40, time 35, throw 25); null = all full */
  function pickLoot(g) {
    const ks = Object.keys(LOOT).filter(k => (g.bag[k] || 0) < BAG_MAX); if (!ks.length) return null;
    let r = Math.random() * ks.reduce((a, k) => a + LOOT[k].w, 0);
    for (const k of ks) { r -= LOOT[k].w; if (r < 0) return k; }
    return ks[ks.length - 1];
  }

  /* ---------------------------------------------------------------- sound (synthesised, no files) */
  let ac = null;
  function sfx(kind) {
    if (muted()) return;
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
      const t = ac.currentTime;
      const tone = (f1, f2, dur, type, vol, delay = 0) => {
        const o = ac.createOscillator(), g = ac.createGain();
        o.type = type; o.frequency.setValueAtTime(f1, t + delay); o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t + delay + dur);
        g.gain.setValueAtTime(vol, t + delay); g.gain.exponentialRampToValueAtTime(0.001, t + delay + dur);
        o.connect(g); g.connect(ac.destination); o.start(t + delay); o.stop(t + delay + dur + 0.05);
      };
      const noise = (dur, vol, delay = 0, freq = 900) => {
        const n = Math.floor(ac.sampleRate * dur), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
        for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
        const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
        s.buffer = b; f.type = 'bandpass'; f.frequency.value = freq; g.gain.value = vol;
        s.connect(f); f.connect(g); g.connect(ac.destination); s.start(t + delay);
      };
      ({
        hit: () => { noise(0.14, 0.9, 0, 1200); tone(190, 55, 0.16, 'square', 0.12); },
        big: () => { noise(0.25, 1, 0, 700); tone(320, 1300, 0.18, 'sawtooth', 0.1); tone(1100, 160, 0.3, 'square', 0.08, 0.14); },
        hurt: () => { tone(240, 70, 0.28, 'sawtooth', 0.14); noise(0.12, 0.7, 0, 350); },
        ko: () => { tone(420, 50, 0.7, 'triangle', 0.22); noise(0.3, 0.5, 0.1, 250); },
        heal: () => [523, 659, 784].forEach((f, i) => tone(f, f, 0.13, 'sine', 0.14, i * 0.09)),
        win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f * 1.01, 0.18, 'square', 0.08, i * 0.12)),
        boss: () => { tone(95, 55, 1.1, 'sawtooth', 0.16); tone(71, 48, 1.1, 'square', 0.08, 0.15); },
        // 2.7: a struck clink, two partials at once (the 2.6 coin copied a famous jingle note for note; gone in both looks)
        coin: () => { tone(1870, 1840, 0.16, 'sine', 0.09); tone(2810, 2760, 0.12, 'sine', 0.05); },
        piece: () => { tone(2093, 2093, 0.05, 'sine', 0.06); tone(1760, 1760, 0.07, 'sine', 0.05, 0.05); }, // 2.7: a Goldsplitter picked up, a falling pair
        hop: () => tone(260, 190, 0.08, 'sine', 0.05), // 2.7: one jump in a run, a soft falling thud (never rising)
        lost: () => tone(330, 150, 0.3, 'triangle', 0.12),
        loot: () => [784, 988, 1175].forEach((f, i) => tone(f, f, 0.1, 'triangle', 0.12, i * 0.07)),
        pop: () => { tone(520, 1560, 0.09, 'sine', 0.16); tone(1560, 1040, 0.14, 'triangle', 0.07, 0.07); }, // 2.6: a sticker peels off
      }[kind] || (() => {}))();
    } catch (e) { /* no sound */ }
    emit('sound', kind);
  }
  const buzz = ms => { try { if (navigator.vibrate && !muted()) navigator.vibrate(ms); } catch (e) {} };

  /* ---------------------------------------------------------------- a fight */
  /** health for a fight of n different questions (the 70 % rule above) */
  function sizeOf(n) { const R = Math.max(1, Math.ceil(0.7 * n - 1e-9)), heroMax = U * Math.max(1, n - R + 1), foeMax = U * R; return { n, R, hitPct: 100 / R, punchPct: 100 / Math.max(1, n - R + 1), heroMax, foeMax }; }
  /** spec: { kind: fight|boss|rematch|fehler, pid, qid, fid, title, subj, foe, scene, idx, total, step } */
  function setup(Sx, spec) {
    const g = gs(), sz = sizeOf(new Set(Sx.queue.map(q => q.key)).size);
    // 2.4: the Test-Check (timed) runs the test's own clock: a waiting power-up stays for the next real fight
    const power = !spec.timed && !!g.power; if (!spec.timed) g.power = false;
    Sx.game = Object.assign({}, spec, sz, {
      heroU: sz.heroMax, foeU: sz.foeMax, hp: 100, foeHp: 100, answered: new Set(), score: 0, okKeys: new Set(),
      dizzy: false, ko: false, won: false, ended: false, escaped: false, calm: false, kosHere: 0, power, throws: 0, row: 0, bestRow: 0,
      coins: { got: 0, slow: 0, lost: 0, val: 0 }, chests: { got: 0, slow: 0, lost: 0, full: 0 }, dent: 1, drops: [], moveI: 0, start: Sx.queue.map(q => Object.assign({}, q)),
      hero: moves(spec.show) ? runHeroFor(spec.subj) : heroFor(spec.subj), intro: true, showEnd: 0, booked: false, // 2.8: the Lauf's own pick
    });
    // a pack with coins: "fight": no coin per question; all n right in time = 1 coin, once per fight and day
    const pk = cur.packs[spec.pid];
    if (Q.perfectPack(pk) && (spec.kind === 'fight' || spec.kind === 'boss')) {
      const fid = spec.kind === 'boss' ? 'boss:' + spec.qid : spec.fid;
      Sx.game.perfect = { fid, today: Q.coinToday(pk, fid), got: 0, lost: false };
    }
    cur.prog.openFight = { kind: spec.kind, pid: spec.pid || null, fid: spec.fid || null, at: Date.now() }; // cleared when booked
    saveProg();
    emit('fight-start', { kind: spec.kind, n: sz.n, R: sz.R, hitPct: sz.hitPct, punchPct: sz.punchPct, show: spec.show || 'arena' });
  }
  /** the questions a new run after a K.O. asks (2.3, the parent's rule): only those not yet answered right in time in this
      fight (wrong, too slow, not reached). Times tables: all of them, their coin needs every question right in one run. */
  function restartQueue(Gm) {
    if (Gm.perfect) return Gm.start;
    const keep = Gm.start.filter(q => !Gm.okKeys.has(q.key));
    return keep.length ? keep : Gm.start;
  }
  /** K.O.: the fight again from the start (new order), with the open questions only; coins already won stay won */
  function restart(Sx) {
    const Gm = Sx.game;
    // 2.7: a run started again stays a run, unless a test lock or the parent's lock started meanwhile (Kampf never runs)
    if (moves(Gm.show) && typeof runState === 'function' && runState(Gm.subj).look !== Gm.show) Gm.show = 'arena';
    Object.assign(Gm, { legOn: false, leg: null, introP: null, showP: null, showMs: 0 }); // the old stage's leg and show are gone with it
    Sx.queue = shuffle(restartQueue(Gm).map(q => Object.assign({}, q))); Sx.i = 0; // right/wrong/wrongKeys stay: they count the whole session (report, minutes)
    Object.assign(Gm, sizeOf(new Set(Sx.queue.map(q => q.key)).size)); // fewer questions: the 70 % rule for the new size
    Object.assign(Gm, { heroU: Gm.heroMax, foeU: Gm.foeMax, hp: 100, foeHp: 100, answered: new Set(), score: 0, dizzy: false, dizzyShown: false, ko: false, row: 0, throws: 0, dent: 1, intro: true, showEnd: 0 });
    if (Gm.perfect) Object.assign(Gm.perfect, { got: 0, lost: false, why: null, awayShown: false }); // a new run: the coin is up for grabs again
    Gm.kosHere++;
    unmountStage();
    saveProg();
  }

  /* ---------------------------------------------------------------- the stage: built once per fight, kept across questions */
  let stg = null; // { gen, box, hud refs, tick }
  function unmountStage() {
    stopTick();
    if (stg) { try { if (stg.course && typeof stg.course.stop === 'function') stg.course.stop(); } catch (e) { /* only a clean-up */ } ST.unmount(); stg = null; }
  }
  function leave() { unmountStage(); }
  let tick = null, liveSx = null;
  function stopTick() { if (tick) clearInterval(tick); tick = null; }
  document.addEventListener('visibilitychange', () => {
    const Gm = liveSx && liveSx.game, pf = Gm && Gm.perfect, c = Gm && Gm.coin;
    if (!pf || view !== 'practice') return;
    if (document.hidden) {
      if (!c || !c.open || c.paused || !Gm.open) return; // also before the clock starts: the question can already be read
      c.open = false; c.slow = true; stopTick(); Gm.coins.slow++;
      if (!pf.lost) pf.why = 'away'; pf.lost = true;
      if (stg && stg.coinT) { stg.coinT.textContent = '🪙 –'; stg.coinT.classList.add('none'); }
      if (stg) { showOf(Gm).hide(ctxOf(liveSx, stg.gen)); drawBag(liveSx); }
      saveProg();
    } else if (pf.why === 'away' && !pf.awayShown) { pf.awayShown = true; say('App verlassen – diesmal keine Münze. Kämpf weiter!', 'warn', 2200); }
  });
  function fmtS(ms) { return Math.max(0, Math.ceil(ms / 1000)) + ' s'; }
  /** 2.13: coins and points in quarters: 0.25 -> ¼, 2.5 -> 2½, 3 -> 3 */
  function fmtCoin(n) {
    n = Math.round((+n || 0) * 4) / 4;
    if (n < 0) return '−' + fmtCoin(-n);
    const w = Math.floor(n), q = Math.round((n - w) * 4), f = ['', '¼', '½', '¾'][q];
    return w ? w + f : f || '0';
  }
  /** the coin pill: 🪙 with the question's value, or 🎁 / ⏱, and the time left */
  const pillText = c => (c.clock ? '⏱ ' : c.chest ? '🎁 ' : '🪙 ' + (c.v ? fmtCoin(c.v) + ' · ' : '')) + fmtS(c.T - c.used);
  function faceNode(id, cls) { const s = faceSrc(id); return s ? el('img', { class: 'face ' + (cls || ''), src: s, alt: '' }) : el('span', { class: 'face emo ' + (cls || '') }, /^emo-/.test(id || '') ? emojiOf(id) : '🦸'); }
  function bar(cls, pct) { return el('div', { class: 'hp ' + cls }, el('i', { style: `width:${Math.max(0, Math.min(100, pct))}%` })); }
  function buildStage(Sx) {
    const Gm = Sx.game, sc = Gm.scene && sceneOf(Gm.scene);
    const heroF = fighter(Gm.hero), foeF = fighter(Gm.foe);
    // 2.7 the run look: the course (run.js) draws the stage and the hearts replace the hero's bar. If run.js fails
    // here, this stage stays a Kampf (showOf), the fight goes on
    let course = null, hearts = null;
    const box = el('div', { class: 'stage v2' + (Gm.kind === 'boss' ? ' boss' : '') });
    if (Gm.show === 'room' && typeof RN !== 'undefined' && typeof RM !== 'undefined') { // 2.9 Schatzräume
      const seed = Q.hash([Gm.pid || Gm.subj, Gm.qid, Gm.fid, Gm.kosHere, 'room'].join('#'));
      // one bad guy per meeting: every queue item is one (a study card's question comes again after it)
      try { course = RM.course({ seed, subj: Gm.subj, kind: Gm.kind, n: Sx.queue.length, host: box, sound: k => sfx(PLAT_SFX[k] || null), float: (t, x, y, c) => ST.float(t, x, y, c, true),
        foeAt: i => minionAt(Gm, i), captain: Object.assign(lookOf(Gm.foe), { boss: Gm.kind === 'boss', guard: true }),
        rooms: (world() && world().rooms) || null, props: (world() && world().props) || null, src: wsrc }); } catch (e) { warnShow(e); course = null; }
      if (course) try { hearts = RN.hearts(null, Gm.heroU, Gm.heroMax, U); } catch (e) { warnShow(e); hearts = null; }
    }
    if (Gm.show === 'run' && typeof RN !== 'undefined') {
      const seed = Q.hash([Gm.pid || Gm.subj, Gm.qid, Gm.fid, Gm.kosHere].join('#'));
      // 2.8: the platformer (plat.js) when it is there; the 2.7 course otherwise
      if (typeof PF !== 'undefined') try { course = PF.course({ seed, subj: Gm.subj, kind: Gm.kind, host: box, sound: k => sfx(PLAT_SFX[k] || null), float: (t, x, y, c) => ST.float(t, x, y, c, true),
        tiles: (world() && world().tiles) || null, props: (world() && world().props) || null, src: wsrc }); } catch (e) { warnShow(e); course = null; }
      if (!course) try { course = RN.course({ seed, subj: Gm.subj, kind: Gm.kind, sound: k => sfx(k === 'pick' ? 'piece' : 'hop') }); } catch (e) { warnShow(e); course = null; }
      if (course) try { hearts = RN.hearts(null, Gm.heroU, Gm.heroMax, U); } catch (e) { warnShow(e); hearts = null; }
    }
    if (moves(Gm.show) && !course) Gm.show = 'arena'; // no course (run.js or rooms.js missing or broken): this fight is a Kampf, and its records say so
    const heroBar = bar('me', Gm.hp), foeBar = bar('foe', Gm.foeHp); // with hearts the bar stays as a node off screen
    const coinT = el('div', { class: 'coint' }, '🪙');
    const bag = el('div', { class: 'tools' });
    const hud = el('div', { class: 'hud' },
      faceNode(Gm.hero), el('div', { class: 'side' }, el('div', { class: 'nm' }, nameOf(Gm.hero)), hearts || heroBar),
      coinT,
      el('div', { class: 'side r' }, el('div', { class: 'nm' }, nameOf(Gm.foe)), foeBar), faceNode(Gm.foe));
    const banner = el('div', { class: 'banner' });
    add(box, hud, banner);
    stg = { box, heroBar, foeBar, coinT, bag, banner, gen: 0, course, hearts };
    ST.mount(box, Object.assign({
      bg: sc ? sc.img : null, grad: FALLBACK.grads[Q.letterOf(Gm.idx || 0, Gm.total || 1)] || FALLBACK.grads[''], ground: sc ? sc.ground : 0.86,
      hero: { f: heroF, url: atlasUrl(heroF), emoji: '🦸' }, foe: { f: foeF, url: atlasUrl(foeF), emoji: emojiOf(Gm.foe) }, boss: Gm.kind === 'boss',
    }, course ? { ground: 0.84, layer: course.layer } : null));
    stg.gen = ST.gen();
    return stg;
  }
  /** 2.7: the look of a fighter for the stage (atlas if installed, else the emoji) */
  const lookOf = id => { const f = fighter(id); return { f, url: atlasUrl(f), emoji: emojiOf(id) }; };
  /** 2.7: the island's minion kind (one per island, a bit smaller; never the named bad guy). No random draw */
  function minionOf(Gm) {
    const pick = list => { const k = Q.hash(String(Gm.subj)) % list.length; return list[k] !== Gm.foe ? list[k] : list[(k + 1) % list.length]; };
    const list = roster('bad');
    const id = list.length > 1 || (list.length === 1 && list[0] !== Gm.foe) ? pick(list) : pick(FALLBACK.bad.map((x, i) => `emo-bad-${i}`));
    return Object.assign(lookOf(id), { sz: 0.85 });
  }
  /** 2.8 Lauf: the bad guy of stretch i: the roster without the named bad guy, in an order from the fight's seed,
      preferring those who can walk (they fetch the coin). 10 questions = 10 different bad guys (the last is the named one) */
  function minionAt(Gm, i) {
    let list = roster('bad').filter(id => id !== Gm.foe);
    if (!list.length) list = FALLBACK.bad.map((x, k) => `emo-bad-${k}`).filter(id => id !== Gm.foe);
    const walks = id => { const an = (fighter(id) || {}).anims; return !!(an && ((an.walk && an.walk.frames && an.walk.frames.length) || (an.run && an.run.frames && an.run.frames.length))); };
    const pref = list.filter(walks), use = pref.length >= 5 ? pref : list;
    const seed = [Gm.pid || Gm.subj, Gm.qid, Gm.fid, 'gang'].join('#');
    const order = use.slice().sort((a, b) => (Q.hash(seed + a) - Q.hash(seed + b)) || (a < b ? -1 : 1));
    return lookOf(order[i % order.length]);
  }
  const PLAT_SFX = { hop: 'hop', slide: 'hop', dive: 'hop', stomp: 'hit', splash: 'lost', bridge: 'loot', gem: 'piece', coin: 'coin', chest: 'loot', piece: 'piece', loot: 'loot' };
  function say(text, cls, ms = 1300) {
    if (!stg) return;
    const b = stg.banner; b.textContent = text; b.className = 'banner show ' + (cls || '');
    clearTimeout(say._t); say._t = setTimeout(() => { if (stg) stg.banner.className = 'banner'; }, ms);
  }
  function updateHud(Sx) {
    if (!stg || !Sx.game) return;
    const Gm = Sx.game;
    stg.heroBar.firstChild.style.width = Math.max(0, Gm.hp) + '%';
    stg.foeBar.firstChild.style.width = Math.max(0, Gm.foeHp) + '%';
    stg.box.classList.toggle('danger', Gm.hp <= 25 && !Gm.ko && !Gm.calm);
    if (stg.hearts) try { RN.hearts(stg.hearts, Gm.heroU, Gm.heroMax, U); } catch (e) { warnShow(e); } // 2.7 run: they only read the units
    drawBag(Sx);
  }
  function drawBag(Sx) {
    if (!stg) return;
    const Gm = Sx.game, g = gs(), b = stg.bag; b.innerHTML = '';
    if (Gm.timed) return; // 2.4 Test-Check: like the test, no potions or throws
    for (const k of ['heal', 'time', 'throw']) {
      if (!g.bag[k]) continue;
      const img = lootImg(k);
      const off = Gm.legOn || Gm.ko || Gm.ended || Gm.calm || (k === 'throw' && (Gm.kind !== 'boss' || Gm.throws >= THROW_MAX || Gm.foeU <= 0)) || (k === 'time' && !(Gm.coin && Gm.coin.open)) || (k === 'heal' && (Gm.heroU >= Gm.heroMax || Gm.dizzy));
      add(b, el('button', { class: 'inv', title: LOOT[k].name + ': ' + LOOT[k].tip, disabled: off, onclick: () => use(Sx, k) }, img ? el('img', { class: 'ii', src: img, alt: '' }) : LOOT[k].icon, ' ' + g.bag[k]));
    }
    if (Gm.power) add(b, el('span', { class: 'pill good small' }, '⚡ +25 % Zeit'));
    // 2.7 Goldsplitter: the slice coin at the end of the bag row, in both looks; not where pieces are impossible
    // (Test-Check, times tables) or switched off. Drawn with the bag (the show's end, a new question): no pop, no sound
    if (gsplitOn() && !Gm.perfect && Gm.kind !== 'check') {
      const k = +g.pieces || 0, label = pieceLabel(k), tip = `Goldsplitter: ${label}. ${GS_SET} Goldsplitter = 1 Punkt`;
      let n = null;
      if (typeof RN !== 'undefined') try { n = RN.slices(null, k, label); if (n) { n.setAttribute('title', tip); n.setAttribute('aria-label', tip); } } catch (e) { n = null; }
      add(b, n || el('span', { class: 'pill small slices', title: tip, 'aria-label': tip }, '✨ ' + label));
    }
  }
  /** the stage element for the practice view: the same node for every question of the fight */
  function stage(Sx) {
    if (!stg) buildStage(Sx);
    updateHud(Sx);
    return [stg.box, stg.bag];
  }
  /** VS screen before the fight: both portraits, names, what there is to win. Resolves after a tap or 2.2 s.
      2.7 run look: "🏃 Lauf 2 von 4" and "10 Gegner · …" (a boss keeps today's texts) */
  function vsScreen(Sx) {
    const Gm = Sx.game, w = world(), bg = w && w.vs && w.vs.length ? wsrc(w.vs[Q.hash(Gm.pid + Gm.fid) % w.vs.length]) : null;
    let coinsHere = 0, chestsHere = 0; const pf = Gm.perfect;
    for (const q of Sx.queue) { const e = entryByKey(q.key); if (!e || Q.perfectPack(e.pack) || Q.prizeWon(e.rec)) continue; if (Q.chestKey(q.key)) chestsHere++; else coinsHere += Q.coinOf ? Q.coinOf(e.item, q.mode || Q.guessMode(e.item, e.rec, e.pack)) : 1; } // 2.13: what the coins are worth
    const coinLine = pf ? (pf.today ? '🪙 heute schon geholt – morgen wieder' : `🪙 1 für ${Gm.n} von ${Gm.n} richtig in der Zeit`) : Gm.timed ? '⏱ mit Zeit, wie im Test'
      : chestsHere ? [coinsHere ? `🪙 ${fmtCoin(coinsHere)}` : null, `🎁 ${chestsHere} ${chestsHere === 1 ? 'Truhe' : 'Truhen'}`].filter(Boolean).join(' · ') + ' zu holen' : `🪙 ${fmtCoin(coinsHere)} zu holen`;
    const pic = (id, cls) => { const s = portraitSrc(id); return s ? el('img', { class: 'vsp ' + cls, src: s, alt: '' }) : el('div', { class: 'vsp emo ' + cls }, /^emo-/.test(id) ? emojiOf(id) : '🦸'); };
    const run = showOf(Gm) !== SHOWS.arena && Gm.kind !== 'boss', fightWord = run ? (Gm.show === 'room' ? '🏰 Schatzraum' : '🏃 Lauf') : 'Kampf';
    const what = Gm.kind === 'boss' ? '👑 Endgegner' : Gm.kind === 'rematch' ? '↻ Er ist zurück!' : Gm.kind === 'fehler' ? '🎯 Fehler besiegen' : Gm.kind === 'check' ? '📝 Test-Check' : (Gm.total > 1 ? `${fightWord} ${Gm.idx + 1} von ${Gm.total}` : fightWord);
    const sp = el('div', { class: 'vsplash v2', style: bg ? `background-image:url(${bg})` : '' },
      pic(Gm.hero, 'l'), pic(Gm.foe, 'r'),
      el('div', { class: 'vsn l' }, nameOf(Gm.hero)), el('div', { class: 'vsn r' }, nameOf(Gm.foe)),
      bg ? null : el('div', { class: 'vsx' }, 'VS'), // the VS pictures carry their own VS
      el('div', { class: 'vsinfo' }, el('b', null, what), el('div', null, `${Gm.n} ${run ? 'Gegner' : Gm.n === 1 ? 'Frage' : 'Fragen'} · ${coinLine}`),
        Gm.power ? el('div', { class: 'pw' }, '⚡ Power-up: +25 % Zeit bei jeder Frage!') : null));
    add(stg.box, sp);
    sfx(Gm.kind === 'boss' ? 'boss' : 'big');
    return new Promise(res => {
      let done = false;
      const end = () => { if (done) return; done = true; sp.classList.add('out'); setTimeout(() => sp.remove(), 350); res(); };
      sp.addEventListener('click', end); setTimeout(end, 2200);
    });
  }

  /** after the question is on screen: intro on the first question, then the coin drops and its time runs */
  function onQuestion(Sx, ctx) {
    stopTick();
    const Gm = Sx.game, my = stg && stg.gen;
    const study = !!ctx.study, rec = ctx.entry.rec;
    const pf = Gm.perfect, noQ = !pf && Q.perfectPack(ctx.entry.pack); // a coins:"fight" item outside its own fight: no coin at all
    const coin = !Gm.timed && !study && !Gm.calm && (pf ? !pf.today && !pf.lost : !noQ && !Q.prizeWon(rec));
    const chest = coin && !pf && Q.chestKey(ctx.entry.key); // 2.6: this question guards a chest instead of the coin
    // 2.4: a timed fight (the Test-Check) never pays a coin (also not one an old 1.x question never won): only the clock; too slow = open again
    const clock = !coin && !!Gm.timed && !study && !Gm.calm && !noQ;
    const mode = ctx.mode || (ctx.q && ctx.q.mode);
    const T = Q.itemTime(ctx.entry.item, mode) * 1000 * tf(ctx.entry.pack && ctx.entry.pack.id || Gm.pid) * (Gm.power ? POWER : 1) * (Gm.timed ? CHECK_F : 1); // 2.13: the Test-Check pays nothing and keeps about the old, longer times
    // 2.13: the coin's value by the question's level (¼ … 3); pieces of a times-table fight stay pieces
    const worth = coin && !chest && !pf ? (typeof Q.coinOf === 'function' ? Q.coinOf(ctx.entry.item, mode) : 1) : 0; // an old quest.js (partial upload): 1 as before
    Gm.coin = coin || clock ? { open: true, T, used: 0, slow: false, key: ctx.entry.key, clock, chest, v: worth } : null;
    const cn = Gm.coin;
    Gm.open = true;
    stg.coinT.textContent = study ? '📖' : coin || clock ? pillText(Gm.coin) : (pf && pf.lost) || noQ ? '🪙 –' : !pf && !Q.prizeWon(rec) ? (Q.chestKey(ctx.entry.key) ? '🎁 –' : '🪙 –') : rec && rec.chest ? '🎁 ✓' : '🪙 ✓'; // a dash: not won yet (calm mode after a K.O.)
    liveSx = Sx;
    stg.coinT.className = 'coint' + (coin || clock ? '' : ' none');
    const SH = showOf(Gm), v = ctxOf(Sx, my), run = SH !== SHOWS.arena; // 2.7: the look's show (Kampf: today's)
    if (run) Gm.legOn = true; // 2.7 run: the bag waits for the arrival (also during the VS and the last show)
    drawBag(Sx);
    let ready; const readyP = new Promise(r => { ready = r; });
    if (run) { // 2.7 the run look: the card hides during the leg (app.js) and opens at the arrival
      Gm.hides = SH.hides(v, ctx); Gm.waits = true;
      setTimeout(() => beginRun(v, SH, ctx, cn, () => { ready(); drawBag(Sx); if (SH.bonus) SH.bonus(v, cn); if (!Gm.open) return; if (study) { SH.study(v); return; } if (coin && cn && cn.open) SH.drop(v, cn); startTimer(Sx, my); }), 0);
      return readyP;
    }
    Gm.hides = false;
    const begin = async () => {
      if (!stg || stg.gen !== my) return; // the stage went away before the intro (fight left or started again at once)
      if (Gm.intro) {
        Gm.intro = false;
        await SH.intro(v);
      }
      if (!stg || stg.gen !== my) return;
      if (Gm.coin !== cn) return; // the question was drawn again meanwhile: the newer onQuestion owns the card and the clock
      ready(); // answering opens at the same moment as the coin's clock starts
      if (!Gm.open) return;
      if (study) { SH.study(v); return; }
      if (coin && cn && cn.open) SH.drop(v, cn); // its own coin: the next question may set Gm.coin before this one is taken
      startTimer(Sx, my);
    };
    const wait = Math.max(0, Gm.showEnd - Date.now());
    Gm.waits = wait > 50 || Gm.intro; // the card stays inert until readyP
    setTimeout(begin, wait);
    return readyP;
  }
  /** the coin's clock stops while the child grades a typed sentence against the model answer: the answer was in time */
  function pauseCoin(Sx) { const c = Sx && Sx.game && Sx.game.coin; if (c && c.open) c.paused = true; }
  function startTimer(Sx, my) {
    const Gm = Sx.game; if (!Gm.coin) return;
    Gm.coin.started = true;
    let last = Date.now();
    stopTick(); // one clock only: a second start never leaves the first interval running (it would count twice)
    tick = setInterval(() => {
      const nowT = Date.now(), dt = Math.min(nowT - last, 500); last = nowT;
      const c = Gm.coin;
      if (!c || !c.open || c.paused || !Gm.open || document.hidden || view !== 'practice' || !stg || stg.gen !== my) return;
      c.used += dt;
      stg.coinT.textContent = pillText(c);
      stg.coinT.classList.toggle('low', c.T - c.used < 5000);
      if (c.used >= c.T && c.clock) { // a clock without a coin: the question counts as too slow and comes back, nothing else
        c.open = false; c.slow = true; stopTick(); Gm.coins.slow++; // this fight's count only, the coin stats count real coins
        // open again at once, so leaving now (✕, app closed) cannot keep it done; the answer still counts if it comes
        const r = cur.prog.items[c.key]; if (r) { r.ok = false; r.ck = Date.now(); r.sl = (r.sl || 0) + 1; } // sl: the Test-Check asks it first next time
        if (Sx.slowKeys && !Sx.slowKeys.includes(c.key)) Sx.slowKeys.push(c.key);
        if (Gm.kind === 'check') (cur.prog.tcheck || (cur.prog.tcheck = {}))[Gm.pid] = dayStr(); // today's check is used
        saveProg();
        stg.coinT.textContent = '⏱ –'; stg.coinT.classList.add('none');
        say('Zeit um – diese Frage kommt wieder.', 'warn', 1800); sfx('lost');
        return;
      }
      if (c.used >= c.T) { // time up: the bad guy fetches the coin (or the chest), the question stays open
        c.open = false; c.slow = true; stopTick();
        const g = gs();
        if (c.chest) { Gm.chests.slow++; g.chestStats.slow++; } // 2.6: the chest stays for the next time
        else {
          Gm.coins.slow++;
          if (Gm.perfect) { if (!Gm.perfect.lost) Gm.perfect.why = 'slow'; Gm.perfect.lost = true; } // the run's coin is gone; the stats count only real coins
          else { g.coinStats.slow++; isl(g, Gm.subj).slow++; }
        }
        saveProg();
        stg.coinT.textContent = c.chest ? '🎁 –' : '🪙 –'; stg.coinT.classList.add('none');
        showOf(Gm).slow(ctxOf(Sx, my), c); // the banner, and he fetches it
        emit(c.chest ? 'chest' : 'coin', { how: 'slow' }); drawBag(Sx);
      }
    }, 200);
  }
  /** health in % for the bars, from the units */
  /** 2.6: dent (1 = none) is what the boss throws took off his bar: a show only, the units (and so the hits needed) stay */
  function pct(Gm) { Gm.hp = 100 * Gm.heroU / Gm.heroMax; Gm.foeHp = 100 * Gm.foeU / Gm.foeMax * (Gm.dent || 1); }
  const isl = (g, subj) => g.coinIsl[subj] || (g.coinIsl[subj] = { got: 0, slow: 0, lost: 0 });

  /** the moves wait until the keyboard is down and the stage is on screen */
  function stageReady() {
    return new Promise(res => {
      const a = document.activeElement;
      const typing = !!(a && a.matches && a.matches('#app input, #app textarea'));
      if (typing) a.blur();
      const show = () => {
        document.documentElement.classList.remove('kb');
        if (stg && stg.box) { const r = stg.box.getBoundingClientRect(); if (r.top < 0) window.scrollBy(0, r.top); }
        res();
      };
      if (!(typing || kbClosing()) || window.innerHeight >= KB_H) { show(); return; }
      const h0 = window.innerHeight, t0 = Date.now();
      const iv = setInterval(() => { if (window.innerHeight > h0 + 80 || Date.now() - t0 > 700) { clearInterval(iv); setTimeout(show, 90); } }, 40);
    });
  }

  /* ---------------------------------------------------------------- the show seam (2.7)
     Every stage call the rules make goes through one object per look: SHOWS.arena is today's fight (Kampf, the 2.6.1
     show moved here unchanged), SHOWS.run the run look (Lauf; run.js draws it). The rules never wait for a show and a
     show never changes a rule value. ST and RN are read at call time (the tests swap their methods). */
  /** v: the context of one show call */
  const ctxOf = (Sx, my) => ({ Sx, Gm: Sx.game, my, sc: ST.scene(), live: () => !!(stg && stg.gen === my) });
  const warnShow = e => { try { console.warn('show', e); } catch (x) { /* none */ } };
  /** the shared duel loop: one strike per scene, then the coin a bad guy takes without a scene of his own.
      The knobs in o make it today's fight (arena) or the run's duel: rnd (the random draws), live (the guard after every
      await), hero/foe (the actors, taken once) with heroF/foeF and heroMoves/foeMoves (their graphics and moves), pctHud
      ("-x %" under the HUD bar), heartText ("-1 ❤" over the hero), hearts (the hearts row follows the hit).
      Resolves false when the show must end here (the stage went away). */
  async function duel(v, p, o) {
    const { Sx, Gm } = v, { scenes, result, info, coinHow, chest, chestK, piece } = p, live = o.live, hero = o.hero, foe = o.foe;
    const pickMove = (moves, big, i) => { if (!moves.length) return 'attack1'; if (big && moves.includes('special')) return 'special'; const normal = moves.filter(m => m !== 'special'); return (normal.length ? normal : moves)[i % (normal.length || moves.length)]; };
    const flash = s => { const nd = s.gap != null && info.parts && info.parts.nodes && info.parts.nodes[s.gap]; if (nd) { nd.classList.remove('flash'); void nd.offsetWidth; nd.classList.add('flash'); } };
    for (let i = 0; i < scenes.length; i++) {
      const s = scenes[i]; if (s.skip || !live()) continue;
      flash(s);
      if (s.who === 'hero') {
        const big = result === 'right' && (Gm.row > 0 && Gm.row % 3 === 0) && i === scenes.length - 1;
        if (coinHow === 'got' && i === 0) {
          const cX = (v.sc && v.sc.coin && v.sc.coin.x) || 0.5; // where the coin lies (run: between the two; Kampf: 0.5), read before coinTake clears it
          sfx(chest ? 'loot' : 'coin'); ST.float(chest ? '+1 ' + LOOT[chestK].name : piece || '+' + fmtCoin(p.coinV || 1) + ' 🪙', cX, chest ? 0.45 : 0.3, chest ? '#b2f2bb' : '#ffe066', !chest);
          await ST.coinTake(hero); if (!live()) return false;
          if (chest) { const img = lootImg(chestK); if (img) ST.effect(img, cX, 0.45, 0.32, 900); drawBag(Sx); }
        }
        if (coinHow === 'full' && i === 0) { ST.coinHide(); say('Tasche voll – die Truhe bleibt zu. Benutz erst etwas!', 'warn', 2600); sfx('lost'); }
        const word = big || o.rnd() < 0.25 ? WORDS[Math.floor(o.rnd() * WORDS.length)] : null;
        const minus = s.bonus ? null : '-' + Math.max(1, Math.round(s.pct)) + ' %', hud = o.pctHud && !s.bonus; // run: a minion's "-x %" goes under the HUD bar
        await ST.strike(hero, foe, { move: pickMove(o.heroMoves, big, Gm.moveI++), big, word, ranged: !!(o.heroF && o.heroF.ranged),
          text: s.bonus ? 'Bonus!' : hud ? null : minus, color: s.bonus ? '#ffe066' : '#ff8787',
          onHit: () => { sfx(big ? 'big' : 'hit'); stg && (stg.foeBar.firstChild.style.width = Math.max(0, s.foeU != null ? 100 * s.foeU / Gm.foeMax * (Gm.dent || 1) : Gm.foeHp) + '%'); if (hud) ST.float(minus, 0.86, 0.32, '#ff8787'); } }); // the dent at hit time: a meteor thrown during the show
      } else {
        if (coinHow === 'lost' && i === scenes.findIndex(x => x.who === 'foe')) { sfx('lost'); await ST.coinTake(foe); if (!live()) return false; }
        await ST.strike(foe, hero, { move: pickMove(o.foeMoves, false, Gm.moveI++), ranged: !!(o.foeF && o.foeF.ranged), word: o.rnd() < 0.3 ? OUCH[Math.floor(o.rnd() * OUCH.length)] : null,
          text: s.bonus ? 'Daneben!' : !o.heartText ? '-' + Math.max(1, Math.round(s.pct)) + ' %' : s.amt === 1 ? '-1 ❤' : s.amt === 0.5 ? '-½ ❤' : null, color: s.bonus ? '#ffe066' : '#ff8787',
          onHit: () => {
            if (!s.bonus) { sfx('hurt'); buzz(110); } if (stg && s.hp != null) { stg.heroBar.firstChild.style.width = s.hp + '%'; stg.box.classList.toggle('danger', s.hp <= 25); }
            if (o.hearts && stg && stg.hearts && s.hp != null) try { RN.hearts(stg.hearts, Math.max(s.hp / 100 * Gm.heroMax, Gm.heroU), Gm.heroMax, U); } catch (e) { warnShow(e); } // run: the hearts change at the hit (a potion drunk during the show stays visible)
          } });
      }
    }
    if (!live()) return false;
    if (coinHow === 'lost' && !scenes.some(s => s.who === 'foe' && !s.skip)) { sfx('lost'); await ST.coinTake(foe); if (live()) ST.moveTo(foe, foe.home, 600, 'walk').then(() => live() && ST.play(foe, 'idle', { loop: true })); }
    return true;
  }
  /** 2.8 Lauf: the bad guy turns, walks back to the coin behind him, takes it and comes back to his spot */
  async function fetchCoin(v, foe) {
    const sc = v.sc, live = v.live;
    if (!sc || !sc.coin || sc.coin.state === 'fly' || !foe || foe.down) return;
    foe.dir = 1;
    await ST.moveTo(foe, sc.coin.x - 0.03, 250 + Math.abs(sc.coin.x - foe.x) * 2600, 'walk');
    if (!live()) return;
    await ST.coinTake(foe, false);
    if (!live()) return;
    foe.dir = -1;
    await ST.moveTo(foe, foe.home, 650, 'walk');
    if (live() && !foe.down) ST.play(foe, foe.dizzy ? 'dizzy' : 'idle', { loop: true });
  }
  const SHOWS = {
    /** Kampf: the 2.6.1 show, unchanged (the same stage calls, timers and random draws in the same order) */
    arena: {
      /** the VS screen, then both walk in */
      async intro(v) {
        await vsScreen(v.Sx);
        if (!stg || stg.gen !== v.my) return;
        const sc = ST.scene();
        await Promise.all([ST.enter(sc.hero, 700), ST.enter(sc.foe, 900)]);
      },
      approach: () => null, // nothing to wait for before a question (no await in Kampf)
      hides: () => false,   // the card stays visible while it waits
      /** the prize drops between the two with its time ring */
      drop(v, cn) { ST.coinDrop(() => 1 - cn.used / cn.T, cn.chest ? 'chest' : 'coin'); sfx('coin'); },
      study() { say('📖 Lernkarte – lies sie in Ruhe', 'info', 1600); },
      /** time up: the banner, and the bad guy fetches the coin or chest and walks home */
      slow(v, c) {
        const { Gm, my, sc } = v;
        say(c.chest ? 'Zeit um – er schnappt sich die Truhe!' : Gm.perfect ? 'Zeit um – diesmal keine Münze. Kämpf weiter!' : 'Zeit um – er schnappt sich die Münze!', 'warn', 1800); sfx('lost');
        if (sc) ST.coinTake(sc.foe).then(() => { if (stg && stg.gen === my && sc.foe && !sc.foe.down) ST.moveTo(sc.foe, sc.foe.home, 700, 'walk').then(() => ST.play(sc.foe, sc.foe.dizzy ? 'dizzy' : 'idle', { loop: true })); });
      },
      /** the answer's show: p = { scenes, result, info, out, coinHow, chest, chestK, piece, drop, gsplit } from onAnswer (Kampf shows no piece: the bag-row pill and the summary line do) */
      async answer(v, p) {
        const { Sx, Gm, sc } = v, { out, drop } = p, live = v.live;
        const heroF = fighter(Gm.hero), foeF = fighter(Gm.foe); // read before the first await, as in 2.6.1
        const o = { rnd: () => Math.random(), live, hero: sc && sc.hero, foe: sc && sc.foe, heroF, foeF, heroMoves: ST.moves(heroF), foeMoves: ST.moves(foeF), pctHud: false, heartText: false, hearts: false };
        await stageReady();
        if (!sc || !stg || stg.gen !== v.my) return;
        if (!(await duel(v, p, o))) return;
        if (out.heroKo) { say('K.O.!', 'ko', 4000); sfx('ko'); await ST.ko(sc.hero); return; }
        if (Gm.dizzy && !Gm.dizzyShown) { Gm.dizzyShown = true; ST.dizzy(sc.foe, true); say(Gm.timed ? 'Er ist benommen!' : 'Er ist benommen! Bonusrunde: Münzen sammeln!', 'loot', 2600); sfx('win'); }
        if (drop) { const img = lootImg(drop); if (img) ST.effect(img, 0.5, 0.45, 0.32, 900); ST.float('+1 ' + LOOT[drop].name, 0.5, 0.35, '#b2f2bb'); sfx('loot'); if (Gm.row % 3 === 0) say('3 in Folge – Beute!', 'loot', 1400); drawBag(Sx); }
        if (out.won) { sc.foe.dizzy = false; await ST.ko(sc.foe); if (live()) { say(Gm.kind === 'boss' ? 'ENDGEGNER BESIEGT!' : 'GEWONNEN!', 'loot', 3000); sfx('win'); ST.cheer(sc.hero); } }
        else if (Gm.escaped) { say('Knapp! Er ist entkommen …', 'warn', 2600); await ST.flee(sc.foe); }
      },
      /** how long the answer's show is expected to take (ms) */
      estimate: p => (p.scenes.filter(s => !s.skip).length || 1) * 2600 + (p.coinHow ? 900 : 0) + (p.out.won || p.out.heroKo ? 900 : 0),
      heal(v) { const sc = v.sc; if (sc) ST.float('+10 %', ST.bodyOf(sc.hero).x, 0.35, '#b2f2bb', true); },
      /** a throw at the boss: the meteor flies, he is hit, the bar drops by cut % */
      meteor(v, cut) {
        const { Sx, sc } = v;
        if (sc) ST.projectile(ST.bodyOf(sc.hero), ST.bodyOf(sc.foe), { url: lootImg('throw'), emoji: '☄️', arc: 0.25, ms: 520, size: 0.14 })
          .then(ok => { if (ok) { ST.takeHit(sc.foe, { big: true, word: 'BUMM!', text: '-' + cut + ' %' }); sfx('big'); updateHud(Sx); } });
      },
      /** the coin goes (times tables: the app was left) */
      hide() { ST.coinHide(); },
    },
    /* run show (2.7, Lauf; spec 4.3). run.js (RN) draws the course; this part only says when and what. No Math.random
       here: the duel's hit words come from a PRNG seeded by the course. slow, meteor, hide and study are the arena's */
    run: {
      /** the VS screen only (no walk-on: the first leg starts at once); the island's minion is decoded meanwhile */
      async intro(v) {
        if (v.Gm.kind !== 'boss') try { const m = minionOf(v.Gm), im = m.url && typeof ST.image === 'function' ? ST.image(m.url) : null; if (im && im.decode) im.decode().catch(() => {}); } catch (e) { /* only a preload */ }
        await vsScreen(v.Sx);
      },
      /** the card hides while the hero runs (a study card has no leg; a boss runs once, to the gate) */
      hides: (v, ctx) => !ctx.study && !(v.Gm.kind === 'boss' && !!(stg && stg.course && stg.course.arrived > 0)),
      /** one leg to the next bad guy: a minion, or the named bad guy at the gate (the last question; a boss from the start) */
      async approach(v, ctx) {
        const { Sx, Gm } = v, course = stg && stg.course;
        if (!course) return null;
        const h0 = ST.scene() && ST.scene().hero;
        if (Gm.calm && h0 && h0.down) { h0.down = false; ST.play(h0, 'idle', { loop: true }); } // calm: he stands up also without a leg
        if (ctx.study) { course.sign('📖'); return null; }
        if (Gm.kind === 'boss' && course.legs > 0) { course.sign(null); return null; } // the boss waits at the gate for all his questions (an old 📖 goes)
        const gate = Gm.kind === 'boss' || Sx.i >= Sx.queue.length - 1;
        const foe = gate ? Object.assign(lookOf(Gm.foe), { boss: Gm.kind === 'boss', guard: true }) : minionOf(Gm);
        if (Gm.calm && !Gm.calmSaid) { Gm.calmSaid = true; say('Die Bande schläft – weiter in Ruhe.', 'info', 2000); }
        Gm.showTok = (Gm.showTok || 0) + 1; // an older show stops at its next await
        return course.approach({ gate, foe, calm: !!Gm.calm, dizzy: gate && !!Gm.dizzy });
      },
      /** the prize drops between the two (the duel floor is still) */
      drop(v, cn) { const sc = v.sc; ST.coinDrop(() => 1 - cn.used / cn.T, cn.chest ? 'chest' : 'coin', sc ? (sc.hero.home + sc.foe.home) / 2 : 0.5); sfx('coin'); },
      /** the answer's show: the shared duel with the run knobs, then the pieces, the loot and the bad guy's exit */
      async answer(v, p) {
        const { Sx, Gm, sc } = v, { out, drop, gsplit, scenes, result } = p;
        const tok = Gm.showTok = (Gm.showTok || 0) + 1, live = () => v.live() && Gm.showTok === tok;
        const course = stg && stg.course, hero = sc && sc.hero, foe = sc && sc.foe, guard = !!(foe && foe.guard); // taken once, before the first await
        const heroF = fighter(Gm.hero), foeF = (foe && foe.f) || null; // the minion's own graphics, not the named bad guy's
        const o = { rnd: RN.prng(((course ? course.seed : 0) ^ Gm.moveI) >>> 0), live, hero, foe, heroF, foeF, heroMoves: ST.moves(heroF), foeMoves: ST.moves(foeF),
          pctHud: !guard, heartText: true, hearts: true };
        await stageReady();
        if (!sc || !course || !live()) return;
        if (!(await duel(v, p, o)) || !live()) return;
        if (out.heroKo) { // the second banner belongs to the show: "Nochmal" or "Ohne Kampf weiter" cut it
          say('K.O.!', 'ko', 4000); sfx('ko'); await ST.ko(hero);
          await new Promise(r => setTimeout(r, 1600)); if (!live()) return;
          say('Was du geschafft hast, bleibt geschafft.', 'info', 3000); return;
        }
        if (Gm.dizzy && !Gm.dizzyShown) { Gm.dizzyShown = true; say(nameOf(Gm.foe) + ' zittert! Bonusrunde: Münzen sammeln!', 'loot', 2600); sfx('win'); if (guard) ST.dizzy(foe, true); }
        if (gsplit) { // a gold slice pops out and lands on the path; the bag row's slice coin fills when the show ends
          ST.float('+1 Goldsplitter', ST.bodyOf(foe).x, 0.42, '#ffe066'); course.drop('piece');
          if (gsplit.coin) { ST.float('+1 Punkt', 0.5, 0.3, '#ffe066', true); sfx('coin'); }
        }
        if (drop) { course.drop('loot', { url: lootImg(drop), emoji: LOOT[drop].icon }); ST.float('+1 ' + LOOT[drop].name, 0.5, 0.35, '#b2f2bb'); sfx('loot'); if (Gm.row % 3 === 0) say('3 in Folge – Beute!', 'loot', 1400); drawBag(Sx); }
        // the course's own moves settle only through frames of its own scene: each wait ends when the stage goes (live)
        // or after its length + 4 s of visible time, so a show never hangs on them
        const exit = (p, ms) => capV(Promise.resolve(p).catch(warnShow), ms + 4000, () => live() && !layerOff()); // a broken run layer moves nothing: no wait
        if (guard) { // the named bad guy (or the boss) at the gate
          if (out.won) { foe.dizzy = false; await ST.ko(foe); if (!live()) return; say(Gm.kind === 'boss' ? 'ENDGEGNER BESIEGT!' : 'GEWONNEN! Das Tor geht auf!', 'loot', 3000); sfx('win'); ST.cheer(hero); await exit(course.openGate(), 900); }
          else if (Gm.escaped) { say('Knapp! Er ist entkommen …', 'warn', 2600); await ST.flee(foe); }
        } else if (!Gm.calm) { // a minion: puffed by the hero's last hit, else it runs (half right: limps) off
          const last = scenes.filter(s => !s.skip).pop();
          if (last && last.who === 'hero') await exit(course.poof(foe), 700); else if (last) await exit(course.runOff(foe, result === 'partial'), 1400);
        } // calm: it sleeps on
      },
      /** the arena's estimate + the exit (and the gate opening, the K.O. banner) */
      estimate: p => SHOWS.arena.estimate(p) + 1500 + (p.out.won ? 900 : 0) + (p.out.heroKo ? 1600 : 0),
      /** the potion: a green float at the hero, and the hearts pulse */
      heal(v) {
        const sc = v.sc, h = stg && stg.hearts;
        if (sc) ST.float('+10 % ❤', ST.bodyOf(sc.hero).x, 0.35, '#b2f2bb', true);
        if (h) { h.classList.remove('heal'); void h.offsetWidth; h.classList.add('heal'); }
      },
    },
    /* the platformer show (2.8, Lauf v2; notes/platformer-2026-12-19/spec.md). plat.js (PF) draws the world and runs
       the child's stretch; the duel is the run show's. The coin lies behind the bad guy: right = it stays on the path for
       the next stretch (the rules booked it already), wrong or too slow = he turns, fetches it and comes back. A boss
       keeps the Kampf coin between the two. hides, heal, meteor, hide and study are the run show's and the arena's */
    plat: {
      /** the VS screen; the first bad guy's picture is decoded meanwhile */
      async intro(v) {
        if (v.Gm.kind !== 'boss') try { const m = minionAt(v.Gm, 0), im = m.url && typeof ST.image === 'function' ? ST.image(m.url) : null; if (im && im.decode) im.decode().catch(() => {}); } catch (e) { /* only a preload */ }
        await vsScreen(v.Sx);
      },
      /** one stretch to the next bad guy: a different one for every question, the named bad guy at the gate (the last
          question; a boss from the start and only once) */
      async approach(v, ctx) {
        const { Sx, Gm } = v, course = stg && stg.course;
        if (!course) return null;
        const h0 = ST.scene() && ST.scene().hero;
        if (Gm.calm && h0 && h0.down) { h0.down = false; ST.play(h0, 'idle', { loop: true }); }
        if (ctx.study) { course.sign('📖'); return null; }
        if (Gm.kind === 'boss' && course.legs > 0) { course.sign(null); return null; }
        const gate = Gm.kind === 'boss' || Sx.i >= Sx.queue.length - 1;
        const foe = gate ? Object.assign(lookOf(Gm.foe), { boss: Gm.kind === 'boss', guard: true }) : minionAt(Gm, course.legs);
        if (Gm.calm && !Gm.calmSaid) { Gm.calmSaid = true; say('Die Bande schläft – lauf in Ruhe weiter.', 'info', 2000); }
        Gm.showTok = (Gm.showTok || 0) + 1; // an older show stops at its next await
        return course.approach({ gate, foe, calm: !!Gm.calm, dizzy: gate && !!Gm.dizzy });
      },
      /** the run's bonus (taken once at every arrival): the seconds still on the run clock come on top of the coin's or
          the chest's time. Not on the Test-Check's clock (it checks the real test pace), not without a prize */
      bonus(v, cn) {
        // 2.13 (owner 01.01.2027): at most 3 s, 1 s for every 3 s left on the run clock (a good run of ~10 s: +3 s)
        const c = stg && stg.course, left = c && typeof c.bonus === 'function' ? c.bonus() : 0, b = Math.min(RUN_BONUS_MAX, Math.floor(left / 3));
        if (!(b > 0) || !cn || !cn.open || cn.clock || cn.started || !v.Gm.open) return;
        cn.T += b * 1000;
        stg.coinT.textContent = pillText(cn);
        ST.float('+' + b + ' s Bonuszeit!', 0.5, 0.5, '#ffe066', true); // mid-stage: it rises by 0.18 and must stay clear of the coin pill
      },
      /** the prize appears behind the bad guy (a boss: between the two, as in Kampf) */
      drop(v, cn) {
        const sc = v.sc, c = stg && stg.course, mid = sc ? (sc.hero.home + sc.foe.home) / 2 : 0.5;
        ST.coinDrop(() => 1 - cn.used / cn.T, cn.chest ? 'chest' : 'coin', v.Gm.kind === 'boss' || !c ? mid : c.lootX()); sfx('coin');
      },
      /** time up: he turns, walks back for the coin and comes back for the fight */
      slow(v, c) {
        const { Gm, sc, my } = v;
        say(c.chest ? 'Zeit um – er holt sich die Truhe!' : 'Zeit um – er holt sich die Münze!', 'warn', 1800); sfx('lost');
        if (!sc || !sc.foe) return;
        if (Gm.kind !== 'boss') { fetchCoin(v, sc.foe); return; }
        ST.coinTake(sc.foe).then(() => { if (stg && stg.gen === my && sc.foe && !sc.foe.down) ST.moveTo(sc.foe, sc.foe.home, 700, 'walk').then(() => ST.play(sc.foe, sc.foe.dizzy ? 'dizzy' : 'idle', { loop: true })); });
      },
      /** the answer's show: wrong = he fetches the coin first; the shared duel; right = the coin stays on the path; the
          pieces and loot land behind him; then smoke, running off, or at the gate the K.O., the open gate and the walk in */
      async answer(v, p) {
        const { Sx, Gm, sc } = v, { out, drop, gsplit, scenes, result } = p;
        const tok = Gm.showTok = (Gm.showTok || 0) + 1, live = () => v.live() && Gm.showTok === tok;
        const course = stg && stg.course, hero = sc && sc.hero, foe = sc && sc.foe, guard = !!(foe && foe.guard), boss = Gm.kind === 'boss';
        const heroF = fighter(Gm.hero), foeF = (foe && foe.f) || null;
        const o = { rnd: RN.prng(((course ? course.seed : 0) ^ Gm.moveI) >>> 0), live, hero, foe, heroF, foeF, heroMoves: ST.moves(heroF), foeMoves: ST.moves(foeF),
          pctHud: !guard, heartText: true, hearts: true };
        const keep = !boss && p.coinHow === 'got', fetch = !boss && p.coinHow === 'lost';
        await stageReady();
        if (!sc || !course || !live()) return;
        if (fetch) { sfx('lost'); await fetchCoin(Object.assign({}, v, { live }), foe); if (!live()) return; }
        if (!(await duel(v, keep || fetch ? Object.assign({}, p, { coinHow: null }) : p, o)) || !live()) return;
        if (out.heroKo) {
          say('K.O.!', 'ko', 4000); sfx('ko'); await ST.ko(hero);
          await new Promise(r => setTimeout(r, 1600)); if (!live()) return;
          say('Was du geschafft hast, bleibt geschafft.', 'info', 3000); return;
        }
        if (Gm.dizzy && !Gm.dizzyShown) { Gm.dizzyShown = true; say(nameOf(Gm.foe) + ' zittert! Bonusrunde: Münzen sammeln!', 'loot', 2600); sfx('win'); if (guard) ST.dizzy(foe, true); }
        if (keep) course.keep({ chest: !!p.chest, label: p.chest ? (p.chestK ? '+1 ' + LOOT[p.chestK].name : null) : '+' + fmtCoin(p.coinV || 1) + ' 🪙', img: p.chest && p.chestK ? lootImg(p.chestK) : null });
        if (gsplit) course.drop('piece', { label: gsplit.coin ? '+1 Goldsplitter · +1 Punkt' : '+1 Goldsplitter' });
        if (drop) {
          if (boss) { const img = lootImg(drop); if (img) ST.effect(img, 0.5, 0.45, 0.32, 900); ST.float('+1 ' + LOOT[drop].name, 0.5, 0.35, '#b2f2bb'); sfx('loot'); }
          else course.drop('loot', { url: lootImg(drop), emoji: LOOT[drop].icon, label: '+1 ' + LOOT[drop].name });
          if (Gm.row % 3 === 0) say('3 in Folge – Beute!', 'loot', 1400);
          drawBag(Sx);
        }
        const exit = (q, ms) => capV(Promise.resolve(q).catch(warnShow), ms + 4000, () => live() && !layerOff()); // a broken layer moves nothing: no wait
        if (guard) {
          if (out.won) {
            foe.dizzy = false; await ST.ko(foe); if (!live()) return;
            say(boss ? 'ENDGEGNER BESIEGT!' : 'GEWONNEN! Das Tor geht auf!', 'loot', 3000); sfx('win'); ST.cheer(hero);
            await exit(course.openGate(), 900); if (!live()) return;
            await exit(course.finale(), 3000);
          } else if (Gm.escaped) { say('Knapp! Er ist entkommen …', 'warn', 2600); await ST.flee(foe); }
        } else if (!Gm.calm) {
          const last = scenes.filter(s => !s.skip).pop();
          if (last && last.who === 'hero') await exit(course.poof(foe), 700); else if (last) await exit(course.runOff(foe, result === 'partial'), 1400);
        }
      },
      /** the run show's estimate + fetching the coin + the walk into the gate */
      estimate: p => SHOWS.run.estimate(p) + (p.coinHow === 'lost' ? 1600 : 0) + (p.out.won ? 2600 : 0),
    },
  };
  /** 2.7: true when p settles; false after ms of VISIBLE time or when live() turns false. Hidden time does not count; a
      blocked page (a confirm dialog) counts at most 250 ms per step (spec fact 8). setTimeout steps, no interval */
  const capV = (p, ms, live) => new Promise(res => {
    let left = ms, last = Date.now(), done = false;
    const end = ok => { if (!done) { done = true; res(ok); } };
    Promise.resolve(p).then(() => end(true), () => end(true));
    const step = () => {
      if (done) return;
      const t = Date.now(); if (!document.hidden) left -= Math.min(t - last, 250); last = t;
      if (left <= 0 || !live()) end(false); else setTimeout(step, 100);
    };
    setTimeout(step, 100);
  });
  /** 2.7: the stage switched the run layer off after it threw (stage.js): the course's legs and moves never settle now */
  const layerOff = () => { const s = ST.scene(); return !!(s && s.layerOff); };
  /** 2.7 the run look before a question: the intro (first question), the last show's real end, then the leg (one per
      question, also after a redraw). open() opens the card and starts the clock at the arrival. A show never blocks the
      rules: a leg that does not arrive within 7.5 s of visible time is snapped to its end */
  async function beginRun(v, SH, ctx, cn, open) {
    const { Sx, Gm, my } = v;
    if (!v.live()) return; // the stage went away before (fight left or started again at once)
    try {
      if (Gm.intro) { Gm.intro = false; const ip = SH.intro(v).catch(warnShow); Gm.introP = { gen: my, p: ip }; await ip; }
      else if (Gm.introP && Gm.introP.gen === my) await Gm.introP.p; // a redraw during the VS waits for the same intro
      if (!v.live()) return;
      await capV(Gm.showP, (Gm.showMs || 0) + 4000, v.live); // the last answer's show has really ended (spec fact 7)
      if (!v.live()) return;
      const own = Gm.leg && Gm.leg.gen === my && Gm.leg.i === Sx.i && Gm.leg.key === ctx.entry.key;
      if (!own) { Gm.legOn = true; drawBag(Sx); Gm.leg = { gen: my, i: Sx.i, key: ctx.entry.key, p: SH.approach(v, ctx).catch(warnShow) }; }
      const plat = !!(stg && stg.course && stg.course.plat); // 2.8: the child runs the stretch (plat.js ends it at 20 s); this cap is only a net
      const ok = await capV(Gm.leg.p, plat ? 35000 : 7500, () => v.live() && !layerOff()); // a redraw during the leg waits for the same leg; a broken run layer never moves it
      if (!ok && v.live()) stg.course.arrive(); // stuck, or a very slow phone: the arrival state first
    } catch (e) { warnShow(e); }
    if (!v.live() || Gm.coin !== cn) return; // gone, or a newer onQuestion owns the card and the clock
    Gm.legOn = false;
    open();
  }
  /* run show end */
  /** the show of this fight's look: the run look only with run.js loaded and its course built for this stage */
  const showOf = Gm => (moves(Gm.show) && typeof RN !== 'undefined' && (!stg || !!stg.course)) ? Object.assign({}, SHOWS.arena, SHOWS.run, stg && stg.course && stg.course.plat ? SHOWS.plat : null) : SHOWS.arena;

  /** the answer: health, coin and loot change at once (and are saved), then the show plays.
      info.parts.list (cloze): one scene per gap. Returns { heroKo, won, ended } */
  function onAnswer(Sx, ctx, result, info) {
    const Gm = Sx.game, g = gs(); stopTick(); Gm.open = false;
    const out = { heroKo: false, won: false, ended: false };
    const key = ctx.entry.key, first = !Gm.answered.has(key);
    Gm.answered.add(key);
    if (result === 'right' && !(Gm.coin && Gm.coin.key === key && Gm.coin.slow)) Gm.okKeys.add(key); // right in time: not asked again after a K.O.
    // coin
    const c = Gm.coin; let coinHow = null, piece = null, chest = false, chestK = null, coinV = 0;
    if (c && c.open && Gm.perfect) { // a piece of the run's coin: all n pieces = 1 real coin at the end (book)
      c.open = false;
      if (result === 'right') { coinHow = 'got'; Gm.perfect.got++; piece = `${Gm.perfect.got}/${Gm.n} 🪙`; } // pieces are no coins (session record)
      else { coinHow = 'lost'; if (!Gm.perfect.lost) Gm.perfect.why = 'wrong'; Gm.perfect.lost = true; Gm.coins.lost++; }
      emit('coin', { how: coinHow, piece: true });
    } else if (c && c.open && c.clock) {
      c.open = false; // a clock without a coin (Test-Check): in time or not, nothing to pay
    } else if (c && c.open && c.chest) { // 2.6: a chest instead of the coin: one item for the bag, no points, won once
      c.open = false; chest = true;
      if (result === 'right') {
        chestK = pickLoot(g);
        if (chestK) { coinHow = 'got'; g.bag[chestK]++; ctx.entry.rec.chest = Date.now(); Gm.chests.got++; g.chestStats.got++; Gm.drops.push(chestK); emit('loot', { k: chestK, chest: true }); }
        else { coinHow = 'full'; Gm.chests.full++; g.chestStats.full++; } // all three kinds full: it stays shut (the question is done; a replay of the fight offers it again)
      } else { coinHow = 'lost'; Gm.chests.lost++; g.chestStats.lost++; }
      emit('chest', { how: coinHow, k: chestK });
    } else if (c && c.open) {
      c.open = false;
      if (result === 'right') { const cv = info && info.self ? Math.min(c.v || 1, 1) : c.v || 1; /* 2.13: a self-checked answer pays at most 1 */ coinV = cv; coinHow = 'got'; ctx.entry.rec.coin = Date.now(); Gm.coins.got++; Gm.coins.val = (Gm.coins.val || 0) + cv; g.coinStats.got++; g.coinStats.val = (g.coinStats.val || 0) + cv; isl(g, Gm.subj).got++; g.coins[Gm.subj] = (g.coins[Gm.subj] || 0) + cv; addPoints(cv, 'Münzen: ' + Gm.subj, 'coin'); }
      else { coinHow = 'lost'; Gm.coins.lost++; g.coinStats.lost++; isl(g, Gm.subj).lost++; }
      emit('coin', { how: coinHow });
    }
    // 2.7 Goldsplitter: a right answer to a question open before it (ctx.wasOpen, app.js onDone), in time or too slow,
    // but too slow only once in a row (ctx.slowOpen: the answer before was right and too slow too). The piece belongs to
    // the answer, not to the prize (a chest question gets one too). Never in calm mode, the Test-Check or times tables
    const gsOn = gsplitOn(), slowNow = !!(c && c.key === key && c.slow); // slowNow: this answer came after its clock ran out
    let gsplit = null;
    if (gsOn && result === 'right' && ctx.wasOpen && !(slowNow && ctx.slowOpen)
        && !Gm.calm && Gm.kind !== 'check' && !Gm.timed && !Q.perfectPack(ctx.entry.pack)) {
      g.pieces = (+g.pieces || 0) + 1; g.piecesTotal = (+g.piecesTotal || 0) + 1; Gm.pieces = (Gm.pieces || 0) + 1;
      let coin = false;
      if (g.pieces >= GS_SET) { g.pieces -= GS_SET; Gm.pieceCoins = (Gm.pieceCoins || 0) + 1; addPoints(1, GS_WHY, 'piece'); coin = true; } // a whole point: never on the hero ladder or in the coin stats
      gsplit = { n: g.pieces, coin };
      emit('piece', gsplit);
    }
    // damage: a cloze has one scene per gap
    const list = info.parts && info.parts.list && info.parts.list.length > 1 ? info.parts.list : null;
    const scenes = [];
    if (Gm.calm) { /* after a K.O. finished without fighting: no damage, no show */ }
    else if (list) { const k = list.length; list.forEach((ok, i) => scenes.push({ who: ok ? 'hero' : 'foe', units: Math.floor(U * (i + 1) / k) - Math.floor(U * i / k), gap: i })); } // the gaps add up to exactly one question
    else if (result === 'right') scenes.push({ who: 'hero', amt: 1 });
    else if (result === 'partial') { scenes.push({ who: 'hero', amt: 0.5 }); scenes.push({ who: 'foe', amt: 0.5 }); }
    else scenes.push({ who: 'foe', amt: 1 });
    let koAt = -1;
    scenes.forEach((s, i) => {
      if (koAt >= 0) { s.skip = true; return; }
      const units = s.units != null ? s.units : Math.round(U * s.amt);
      if (s.who === 'hero') {
        if (Gm.foeU <= 0) { s.bonus = true; return; } // dizzy: the hit lands, nothing left to take
        Gm.foeU = Math.max(0, Gm.foeU - units); pct(Gm);
        s.pct = 100 * units / Gm.foeMax * (Gm.dent || 1); s.foeU = Gm.foeU; // after a throw the bar shows less: so does each hit
      } else {
        // bonus round: wrong answers cost nothing. 2.4 Test-Check: never, so there is no K.O. and every question is asked once
        if (Gm.dizzy || Gm.foeU <= 0 || Gm.kind === 'check') { s.bonus = true; return; }
        Gm.heroU = Math.max(0, Gm.heroU - units); pct(Gm);
        s.pct = 100 * units / Gm.heroMax; s.hp = Gm.hp;
        if (Gm.heroU <= 0) koAt = i;
      }
    });
    if (first) Gm.score += result === 'right' ? 1 : list ? list.filter(Boolean).length / list.length : result === 'partial' ? 0.5 : 0;
    // streaks and loot
    let drop = null;
    if (result === 'right') {
      Gm.row++; Gm.bestRow = Math.max(Gm.bestRow, Gm.row); g.rightRow++; g.bestRow = Math.max(g.bestRow, g.rightRow);
      // 2.6: loot on every 3rd right answer in a row only (the chests took over the 20 % chance), of a kind with room
      if (!Gm.calm && !Gm.timed && (Gm.row % 3 === 0 || (dev.drop != null && Math.random() < dev.drop))) {
        const k = pickLoot(g);
        if (k) { g.bag[k]++; drop = k; Gm.drops.push(k); emit('loot', { k }); }
      }
      if (Gm.row % 3 === 0) emit('three-right', {});
    } else { Gm.row = 0; g.rightRow = 0; }
    const lastQ = Sx.i >= Sx.queue.length - 1;
    if (koAt >= 0) { out.heroKo = true; Gm.ko = true; g.kos++; emit('ko', {}); }
    else if (Gm.foeU <= 0 && !lastQ && !Gm.dizzy) { Gm.dizzy = true; emit('dizzy', {}); }
    if (!out.heroKo && lastQ) {
      out.ended = true; Gm.ended = true;
      if (Gm.calm) Gm.won = false;
      else if (Gm.foeU <= 0) { Gm.won = true; out.won = true; }
      else Gm.escaped = true; // both still standing (a potion, half points): he gets away
    }
    try { // 2.6 stickers: a counting answer is one to a question still open before it (ctx.wasOpen, app.js onDone), in a real fight
      const counting = !!ctx.wasOpen && !Gm.calm && Gm.kind !== 'check';
      if (counting) Gm.counting = (Gm.counting || 0) + 1;
      const ck = c && c.key === key ? c : null;
      emit('answer', { key, pid: ctx.entry.pack.id, subj: Gm.subj, kind: Gm.kind, result, first, wasOpen: !!ctx.wasOpen, counting,
        calm: !!Gm.calm, replay: !!(ctx.q && ctx.q.replay), more: !!ctx.entry.item.more, type: ctx.entry.item.type,
        coinHow: chest ? null : coinHow, chestHow: chest ? coinHow : null, piece: !!piece, slow: !!(ck && ck.slow), msUsed: ck ? Math.round(ck.used) : null, msT: ck ? Math.round(ck.T) : null,
        hinted: !!ctx.hinted, ...(gsOn ? { gsplit: !!gsplit } : {}) }); // 2.7: the key only with Goldsplitter on (off: 2.6.1's keys)
    } catch (e) { /* the stickers never break a fight */ }
    saveProg();

    // ---- the show (2.7: through the seam; it only reads what the rules decided above)
    const SH = showOf(Gm), my = stg && stg.gen, v = ctxOf(Sx, my);
    const p = { scenes, result, info, out, coinHow, chest, chestK, piece, drop, gsplit, coinV };
    Gm.showMs = SH.estimate(p); Gm.showEnd = Date.now() + Gm.showMs;
    // its .catch where it is made: a show that breaks never breaks the fight (and Node ends the tests on an unhandled rejection)
    Gm.showP = SH.answer(v, p).catch(warnShow)
      .finally(() => { Gm.showEnd = Math.min(Gm.showEnd, Date.now()); try { if (stg && stg.gen === my) updateHud(Sx); } catch (e) { warnShow(e); } });
    return out;
  }

  /** bag items in the fight */
  function use(Sx, k) {
    const Gm = Sx.game, g = gs(); if (!Gm || !g.bag[k]) return;
    if (Gm.legOn) return; // 2.7 run: the bag waits for the arrival
    if (Gm.ko || Gm.ended) return;
    const SH = showOf(Gm), v = ctxOf(Sx, stg && stg.gen);
    if (k === 'heal') {
      if (Gm.heroU >= Gm.heroMax) { toast('Du hast schon volle Energie!'); return; }
      if (Gm.dizzy) { toast('Er ist schon benommen – heb den Trank auf!'); return; }
      g.bag.heal--; Gm.heroU = Math.min(Gm.heroMax, Gm.heroU + Gm.heroMax / 10); pct(Gm); sfx('heal'); SH.heal(v);
    } else if (k === 'time') {
      if (!(Gm.coin && Gm.coin.open)) { toast('Ein Zeittrank hilft nur, solange die Münze oder Truhe noch da ist.'); return; }
      g.bag.time--; Gm.coin.T += TIME_S * 1000; sfx('heal'); say('+15 Sekunden!', 'info');
    } else if (k === 'throw') {
      if (Gm.kind !== 'boss') { toast('Meteore sind für Endgegner – heb sie auf!'); return; }
      if (Gm.throws >= THROW_MAX) { toast('Höchstens 3 Würfe pro Endgegner.'); return; }
      if (Gm.foeU <= 0) return;
      g.bag.throw--; Gm.throws++;
      // 2.6, the parent's rule: a throw is a show only. His bar loses a tenth of what it shows; his health units (the
      // right answers he still needs) stay, so a throw never makes him dizzy and never wins the fight
      const before = Gm.foeHp; Gm.dent = (Gm.dent || 1) * 0.9; pct(Gm); const cut = Math.max(1, Math.round(before - Gm.foeHp));
      SH.meteor(v, cut);
    }
    emit('item', { k });
    saveProg(); updateHud(Sx);
  }

  /** fight over (won, lost, K.O. given up, left): the fight record, coins on the ladder, boss points, power-up.
      Runs once per fight (bookSession calls it). Returns what the summary shows. */
  function book(Sx) {
    const Gm = Sx.game; if (!Gm || Gm.booked) return Gm && Gm.res;
    Gm.booked = true; delete cur.prog.openFight;
    const g = gs(), res = { won: Gm.won, stars: 0, coins: Gm.coins, drops: Gm.drops, bossPts: 0, unlock: null, power: false };
    // 2.7 Goldsplitter of this fight (the summary line): pieces, whole points made, the carry after it
    res.pieces = Gm.pieces || 0; res.pieceCoins = Gm.pieceCoins || 0; res.carry = +g.pieces || 0;
    // 2.6 stickers (Payback): tried and lost before this booking (read before the win is written below); a boss too
    let wasLost = false;
    try {
      const fr0 = Gm.kind === 'fight' || Gm.kind === 'rematch' ? cur.prog.fights[Gm.pid + '#' + Gm.fid] : Gm.kind === 'boss' ? cur.prog.bosses[Gm.pid + '#' + Gm.qid] : null;
      wasLost = !!(fr0 && fr0.runs > 0 && (!fr0.won || (fr0.lostAt || 0) > (fr0.wonAt || fr0.won))); // a rematch lost after a win counts too
    } catch (e) { /* stickers only */ }
    if (Gm.won) { const share = Gm.score / Math.max(1, Gm.n); res.stars = share >= 0.95 ? 3 : share >= 0.85 ? 2 : 1; }
    if (Gm.kind === 'check') { /* 2.4 Test-Check: no fight for the game: no win, win row, power-up or fight record */ }
    else if (Gm.won) {
      g.fightWins++; g.winRow++;
      if (g.winRow % 3 === 0) { g.power = true; res.power = true; emit('power-up', {}); }
      const pack = cur.packs[Gm.pid];
      if (Gm.kind === 'fight' || Gm.kind === 'rematch') {
        const fr = cur.prog.fights[Gm.pid + '#' + Gm.fid] || (cur.prog.fights[Gm.pid + '#' + Gm.fid] = { runs: 0 });
        fr.won = fr.won || Date.now(); fr.wonAt = Date.now(); fr.stars = Math.max(fr.stars || 0, res.stars); fr.runs++; fr.lastAt = Date.now();
        if (pack && isDaily(pack)) dayDone(pack);
      } else if (Gm.kind === 'boss') {
        const br = cur.prog.bosses[Gm.pid + '#' + Gm.qid] || (cur.prog.bosses[Gm.pid + '#' + Gm.qid] = { runs: 0 });
        g.bossWins++; g.bosses++;
        if (!br.won) { br.won = Date.now(); const fq = Q.find(Gm.pid, Gm.qid); res.bossPts = bossBonus(Gm.pid, fq && fq.q, Gm.subj, Gm.foe, Gm.title); }
        br.wonAt = Date.now(); br.stars = Math.max(br.stars || 0, res.stars); br.runs++; br.lastAt = Date.now();
        emit('boss-won', {});
      }
      emit('fight-won', { kind: Gm.kind });
    } else {
      g.winRow = 0;
      // tries are counted also before the first win (the parent report lists fights that keep being lost)
      if ((Gm.kind === 'fight' || Gm.kind === 'rematch') && Gm.answered.size) { const k = Gm.pid + '#' + Gm.fid, fr = cur.prog.fights[k] || (cur.prog.fights[k] = { runs: 0 }); fr.runs = (fr.runs || 0) + 1; fr.lastAt = fr.lostAt = Date.now(); }
      // 2.3: a boss tried and lost is counted too: if its open questions are fixed later, it counts as beaten with its bonus (settle)
      if (Gm.kind === 'boss' && Gm.answered.size) { const k = Gm.pid + '#' + Gm.qid, br = cur.prog.bosses[k] || (cur.prog.bosses[k] = { runs: 0 }); br.runs = (br.runs || 0) + 1; br.lastAt = br.lostAt = Date.now(); }
    }
    res.settled = settle(); // e.g. "Meine Fehler besiegen" fixed the last open questions of a lost fight
    const pf = Gm.perfect;
    if (pf && !pf.today && !pf.lost && !Gm.calm && pf.got >= Gm.n) {
      const pack = cur.packs[Gm.pid], fc = cur.prog.fightCoin || (cur.prog.fightCoin = {});
      if (pack) fc[Q.coinKey(pack, pf.fid)] = dayStr();
      res.perfectCoin = 1; Gm.coins.got = 1; Gm.coins.val = 1; g.coinStats.got++; g.coinStats.val = (g.coinStats.val || 0) + 1; isl(g, Gm.subj).got++;
      g.coins[Gm.subj] = (g.coins[Gm.subj] || 0) + 1;
      addPoints(1, 'Münzen: ' + Gm.subj + ' (100 %)', 'coin');
      emit('coin', { how: 'perfect' });
    }
    const rank1 = Q.heroRank(g.coins[Gm.subj] || 0);
    // celebrated once per rank, and only with the hero graphics installed (ranks reached before are shown then)
    const hero1 = rank1 > (g.heroSeen[Gm.subj] || 1) && roster('hero')[rank1 - 1];
    if (hero1 && !/^emo-/.test(hero1)) { res.unlock = hero1; g.heroSeen[Gm.subj] = rank1; emit('hero-unlock', { rank: rank1 }); }
    try { // 2.6 stickers: once per fight, every outcome (badges.js checks its rules here; the saveProg below stores them)
      emit('fight-end', { kind: Gm.kind, won: !!Gm.won, escaped: !!Gm.escaped, calm: !!Gm.calm, ko: !!Gm.ko, kosHere: Gm.kosHere,
        heroU: Gm.heroU, heroMax: Gm.heroMax, U, n: Gm.n, score: Gm.score, counting: Gm.counting || 0,
        miss: (Sx.wrong || 0) + (Sx.partial || 0), wasLost, stars: res.stars, settled: res.settled.length,
        subj: Gm.subj, pid: Gm.pid || null, qid: Gm.qid || null, fid: Gm.fid || null, show: Gm.show || 'arena' });
    } catch (e) { /* the stickers never break a booking */ }
    Gm.res = res;
    saveProg();
    return res;
  }
  /** the quest's boss pays once: 10 coins on the ladder, 10 Home Assistant points. A pack without "quests" names its
      quests after their first fight, and the blocks change when a test date comes or goes: the same boss questions
      under a new quest id pay no second bonus. Returns the points paid (0 or BOSS_PTS). */
  function bossBonus(pid, q, subj, foe, title) {
    const g = gs(), bids = q ? q.boss.map(String) : [];
    const paid = cur.prog.bossPaid || (cur.prog.bossPaid = {}), pp = paid[pid] || (paid[pid] = []);
    let pts = 0;
    if (!bids.length || bids.some(id => !pp.includes(id))) {
      pts = BOSS_PTS;
      g.coins[subj] = (g.coins[subj] || 0) + BOSS_PTS;
      addPoints(BOSS_PTS, 'Endgegner ' + nameOf(foe) + ' (' + (title || '') + ')', 'boss');
    }
    for (const id of bids) if (!pp.includes(id)) pp.push(id);
    return pts;
  }
  /** 2.3, the parent's rule "no double work": a fight not won whose questions are all done (right in time, e.g. its
      wrong ones fixed in "Meine Fehler besiegen") counts as won with 1 star instead of being played again. The same for
      a boss once all its fights are won: with its bonus only if the child fought it before (never points without a
      fight). Times tables are exempt (their coin needs one perfect run). Returns what was settled, for the summary. */
  function settle() {
    const out = [];
    for (const pack of Object.values(cur.packs)) {
      if (Q.perfectPack(pack)) continue;
      for (const q of Q.questsOf(pack)) {
        for (const f of q.fights) {
          const k = pack.id + '#' + f.id, fr = cur.prog.fights[k];
          if ((fr && fr.won) || !f.ids.length || Q.openIds(pack, f).length) continue;
          const r = fr || (cur.prog.fights[k] = { runs: 0 });
          r.won = Date.now(); r.stars = Math.max(r.stars || 0, 1); r.settled = true;
          out.push({ kind: 'fight', pid: pack.id, qid: q.id, fid: f.id, title: f.title, foe: Q.foeFor(pack, q, q.fights.indexOf(f)), pts: 0 });
          if (isDaily(pack)) dayDone(pack);
        }
        if (!q.boss.length || !q.fights.every(f => (cur.prog.fights[pack.id + '#' + f.id] || {}).won)) continue;
        const bk = pack.id + '#' + q.id, br = cur.prog.bosses[bk];
        if ((br && br.won) || Q.openOf(pack, q.boss).length) continue;
        const b = br || (cur.prog.bosses[bk] = { runs: 0 }), foe = Q.bossFor(pack, q);
        b.won = Date.now(); b.stars = Math.max(b.stars || 0, 1); b.settled = true;
        out.push({ kind: 'boss', pid: pack.id, qid: q.id, fid: 'boss', title: q.title, foe, pts: b.runs > 0 ? bossBonus(pack.id, q, subjectOf(pack), foe, q.title + ' – Endgegner') : 0 });
      }
    }
    return out;
  }
  /** a daily recap is done when every fight of it is won: stars = the lowest of its fights */
  function dayDone(pack) {
    let low = 3;
    for (const q of Q.questsOf(pack)) for (const f of q.fights) { const r = cur.prog.fights[pack.id + '#' + f.id]; if (!r || !r.won) return; low = Math.min(low, r.stars || 1); }
    cur.prog.dayStars[pack.id] = Math.max(cur.prog.dayStars[pack.id] || 0, low);
    const at = cur.prog.dayAt || (cur.prog.dayAt = {}); if (!at[pack.id]) at[pack.id] = Date.now();
  }
  /** version 1.2 recaps with stars count as won fights (their stars), once */
  function migrateDays() {
    if (cur.prog.migDays) return; // once: later fights of a recap (a new pack version, a direction switched on) are played
    cur.prog.migDays = Date.now();
    for (const pack of Object.values(cur.packs)) {
      const st = cur.prog.dayStars[pack.id]; if (!isDaily(pack) || !st) continue;
      for (const q of Q.questsOf(pack)) for (const f of q.fights) { const k = pack.id + '#' + f.id; if (!cur.prog.fights[k]) cur.prog.fights[k] = { won: (cur.prog.dayAt || {})[pack.id] || Date.now(), stars: st, runs: 1, v1: true }; }
    }
  }

  /* ---------------------------------------------------------------- views */
  function koActions(Sx) {
    const Gm = Sx.game;
    const left = new Set(restartQueue(Gm).map(q => q.key)).size, all = new Set(Gm.start.map(q => q.key)).size;
    const out = [primaryBtn(left < all ? `Nochmal: nur ${left === 1 ? 'die 1 offene Frage' : `die ${left} offenen Fragen`}` : 'Nochmal von vorn', () => { restart(Sx); render(); })];
    // from the 2nd K.O.: finish the questions without fighting (the fight counts as lost, no coins)
    // (2.7 run: a new show token ends the K.O. show before its second banner)
    if (Gm.kosHere >= 1) out.unshift(el('button', { onclick: () => { Gm.calm = true; Gm.ko = false; Gm.hp = 0; Gm.showTok = (Gm.showTok || 0) + 1; Sx.i++; render(); } }, 'Ohne Kampf weiter'));
    return out;
  }
  /** hero picker of an island: all 21, the locked ones grey with the coins still needed */
  function heroPicker(subj, after) {
    const g = gs(), list = roster('hero'), coins = g.coins[subj] || 0, rank = Q.heroRank(coins), cur0 = heroFor(subj);
    const box = el('div', null, el('h2', null, 'Wähle deinen Helden'),
      el('p', { class: 'small muted' }, `Insel ${subj}: ${coins} 🪙 gesammelt. Mit mehr Münzen auf dieser Insel kommen neue Helden dazu.`));
    const grid = el('div', { class: 'heroes' });
    list.forEach((id, i) => {
      const open = i < rank, s = portraitSrc(id) || faceSrc(id);
      const pic = s ? el('img', { src: s, alt: '' }) : el('div', { class: 'emo' }, '🦸');
      add(grid, el('button', { class: 'hero-card' + (id === cur0 ? ' sel' : '') + (open ? '' : ' locked'), disabled: !open,
        onclick: () => { g.heroIsl[subj] = id; saveProg(); closeModal(); if (after) after(id); } },
        pic, el('b', null, open ? nameOf(id) : `Held ${i + 1}`), el('span', { class: 'small muted' }, open ? `Rang ${i + 1}` : `🔒 noch ${Q.heroCost(i + 1) - coins} 🪙`)));
    });
    add(box, grid);
    modal(box);
  }
  /** a new hero on this island: celebration */
  function unlockModal(subj, id) {
    const s = portraitSrc(id);
    modal(el('div', { class: 'center' }, el('h2', null, '🎉 Neuer Held!'), s ? el('img', { class: 'unlock', src: s, alt: '' }) : el('div', { class: 'big-emoji' }, '🦸'),
      el('p', null, el('b', null, nameOf(id)), ` kämpft ab jetzt auf der Insel ${subj} für dich – wenn du willst.`),
      el('button', { class: 'btn-pri btn-big', onclick: () => { gs().heroIsl[subj] = id; saveProg(); closeModal(); if (view !== 'practice') render(); } }, 'Jetzt kämpfen mit ' + nameOf(id)), // never a 2nd onQuestion in a fight
      el('p'), el('button', { class: 'btn-big', onclick: closeModal }, 'Später')));
    sfx('win');
  }
  /** 2.7: the summary's Goldsplitter line, or null when the fight gave none. It says "Punkt": the island's 🪙 count
      printed below does not grow */
  function piecesLine(res) {
    const n = res.pieces || 0; if (!n) return null;
    const sets = res.pieceCoins || 0, left = GS_SET - (res.carry || 0);
    if (!sets) return `+${n} Goldsplitter · noch ${left} bis zum nächsten Punkt`;
    return `+${n} Goldsplitter – ${sets === 1 ? `${GS_SET} voll: +1 Punkt!` : `${sets}-mal ${GS_SET} voll: +${sets} Punkte!`} Noch ${left} bis zum nächsten.`;
  }
  /** the fight block of the summary */
  function summaryBlock(Sx) {
    const Gm = Sx.game; if (!Gm) return null;
    const res = Gm.res || book(Sx), g = gs();
    const box = el('div', { class: 'card loot' });
    add(box, el('h2', null, Gm.won ? (Gm.kind === 'boss' ? '👑 Endgegner besiegt: ' : '🏆 Besiegt: ') + nameOf(Gm.foe) + '!' : Gm.escaped ? '💨 ' + nameOf(Gm.foe) + ' ist entkommen' : Gm.calm || Gm.ko ? 'K.O. – nächstes Mal klappt es!' : Gm.show === 'run' ? 'Lauf beendet' : Gm.show === 'room' ? 'Schatzraum beendet' : 'Kampf beendet'));
    if (Gm.won) add(box, el('div', { class: 'bigstars center' }, starsEl(res.stars)));
    const pf = Gm.perfect;
    if (pf) {
      const n = Gm.n, ok = Math.round(Gm.score), why = { slow: 'eine Antwort zu langsam war', wrong: 'eine Antwort falsch war', away: 'du die App verlassen hast' }[pf.why];
      add(box, el('p', { class: 'pts center' }, res.perfectCoin ? `🪙 +1 – alle ${n} richtig und schnell genug!`
        : pf.today ? `🪙 Die Münze für diesen Kampf hast du heute schon. Morgen gibt es sie wieder.`
        : `${ok} von ${n} richtig.${why ? ` Keine Münze, weil ${why}.` : ''} Für die Münze brauchst du alle ${n} richtig und jede in der Zeit – gleich nochmal oder morgen!`));
    } else if (Gm.kind === 'check') { const sl = (Sx.slowKeys || []).filter(k => !(Sx.wrongKeys || []).includes(k)).length; if (sl) add(box, el('p', { class: 'center' }, `⏳ ${sl} zu langsam`)); } // a wrong answer after the time is wrong, not slow
    else add(box, el('div', { class: 'stats three coins' },
      el('div', { class: 'stat' }, el('b', null, '🪙 ' + (res.coins.val != null ? fmtCoin(res.coins.val) : res.coins.got)), el('span', { class: 'small muted' }, 'gesammelt')),
      el('div', { class: 'stat' }, el('b', null, '⏳ ' + res.coins.slow), el('span', { class: 'small muted' }, 'zu langsam')),
      el('div', { class: 'stat' }, el('b', null, '😈 ' + res.coins.lost), el('span', { class: 'small muted' }, 'vom Gegner'))));
    const gl = piecesLine(res); if (gl) add(box, el('p', { class: res.pieceCoins ? 'pts' : 'small' }, '✨ ' + gl)); // 2.7, in every look
    if (res.bossPts) add(box, el('p', { class: 'pts' }, `👑 +${res.bossPts} 🪙 Endgegner-Bonus`));
    const ch = Gm.chests || {}; // 2.6
    if (ch.got || ch.slow || ch.lost || ch.full) add(box, el('p', { class: 'small' }, '🎁 ' + [ch.got ? `${ch.got} ${ch.got === 1 ? 'Truhe' : 'Truhen'} geöffnet` : null,
      ch.slow ? `${ch.slow} zu langsam` : null, ch.lost ? `${ch.lost} vom Gegner` : null, ch.full ? `${ch.full} ${ch.full === 1 ? 'blieb' : 'blieben'} zu (Tasche voll)` : null].filter(Boolean).join(' · ')));
    if (res.drops.length) add(box, el('p', { class: 'small' }, '🎒 Beute: ' + res.drops.map(k => LOOT[k].icon + ' ' + LOOT[k].name).join(' · ')));
    if (res.power) add(box, el('p', { class: 'small' }, '⚡ 3 Siege in Folge: Im nächsten Kampf hast du 25 % mehr Zeit!'));
    const open = pointsOpen();
    if (Gm.kind !== 'check') add(box, el('p', { class: 'small muted' }, `Insel ${Gm.subj}: ${fmtCoin(g.coins[Gm.subj] || 0)} 🪙 · offene Punkte: ${fmtCoin(open)} – Mama oder Papa tragen sie ein.`));
    // the profile may change in these 900 ms (a developer test run ended): then it is not shown; nor when the child
    // already taps the next fight (never over a VS intro or a question clock). On any other screen it still opens.
    if (res.unlock && !res.unlockShown) { res.unlockShown = true; const c0 = cur; setTimeout(() => { if (cur === c0 && view !== 'practice') unlockModal(Gm.subj, res.unlock); }, 900); }
    return box;
  }
  /** helper character: bottom right of the answer box; tap = tip / explanation modal */
  function helperBtn(onTap) {
    const p = profile(), id = (p && p.helper) || helperIds()[0];
    const s = id && (faceSrc(id) || portraitSrc(id));
    return el('button', { class: 'helper', 'aria-label': 'Helfer: Tipp und Erklärung', onclick: onTap }, s ? el('img', { src: s, alt: '' }) : '🦉');
  }
  function helperModal(title, nodes) {
    const p = profile(), id = (p && p.helper) || helperIds()[0];
    const s = id && portraitSrc(id);
    modal(el('div', { class: 'helpbox' }, s ? el('img', { class: 'helperbig', src: s, alt: '' }) : el('div', { class: 'big-emoji' }, '🦉'),
      el('div', { class: 'bubble' }, el('h3', null, title), nodes)));
  }

  return {
    loadAssets, installAssets, removeAssets, hasAssets: () => !!(A && Object.keys(A.m).length), assetParts: () => (A ? Object.keys(A.m) : []), assetInfo: p => A && A.m[p],
    gs, setup, restart, stage, onQuestion, onAnswer, stopTick, pauseCoin, leave, book, use, koActions, heroPicker, heroFor, unlockModal, summaryBlock,
    runHeroes, runHeroFor, runHeroPicker, // 2.8 Lauf heroes
    look: lookOf, // 2.9 the quest map: a fighter's look (atlas frames and image, else the emoji)
    roomLooks: () => ({ rooms: (world() && world().rooms) || null, props: (world() && world().props) || null, src: wsrc }), // 2.9 the quest map: the world file's room pictures (2.13 and prop pictures)
    pointsOpen, addPoints, fmtCoin, BOSS_PTS, sfx, muted, emit, on: f => listeners.push(f), islandList, lootImg, faceSrc, portraitSrc, nameOf, emojiOf, roster, sceneIds,
    helperIds, helperBtn, helperModal, migrateDays, settle, fighter, LOOT, BAG_MAX, PARTS, dev,
    gsplitOn, pieceLabel, GS: { SET: GS_SET, WHY: GS_WHY, ON: GS_ON, LABEL: GS_LABEL }, // 2.7 Goldsplitter (app.js parent card, badges.js)
    SHOWS, U, // 2.7: the show seam and the health unit (tests)
  };
})();
