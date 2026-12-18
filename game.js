/* Lernzeit 2.0 fight rules: one fight = one bad guy, every question is a round.
   70 % rule: with n questions the hero needs R = ceil(0.7 n) hits; each hit takes 100/R % of the bad guy's health,
   each wrong answer 100/(n − R + 1) % of the hero's (K.O. at the (n − R + 1)-th). A bad guy at 0 % before the
   last question is dizzy: the rest is a bonus round (coins count, no damage to the hero).
   Coin: one per question until it is won (rec.coin). Right in time: the hero takes it (+1 coin = +1 Home Assistant
   point). Wrong: the bad guy takes it. Time up: the bad guy takes it, the question stays open.
   The show is drawn by stage.js; the structure (quests, fights) is in quest.js.
   Loaded before quest.js and app.js; uses their helpers only inside functions. */
'use strict';
const G = (() => {
  const BAG_MAX = 5, DROP_P = 0.2, THROW_MAX = 3, TIME_S = 15, BOSS_PTS = 10, POWER = 1.25;
  // health in whole units, so halves, cloze gaps (up to 10) and the 10 % items never leave a rounding rest:
  // a hit is U units, the bad guy has R·U, the hero (n − R + 1)·U
  const U = 2520;
  const LOOT = {
    heal: { icon: '🧪', name: 'Heiltrank', tip: '+10 % Leben', w: 40 },
    time: { icon: '⏳', name: 'Zeittrank', tip: '+15 Sekunden für die Münze', w: 35 },
    throw: { icon: '☄️', name: 'Meteor', tip: 'Nur gegen Endgegner: −10 % (höchstens 3 pro Kampf)', w: 25 },
  };
  const WORDS = ['BAMM!', 'ZACK!', 'WUMMS!', 'POW!', 'KRACH!', 'BOING!', 'PENG!', 'WUSCH!'];
  const OUCH = ['AUA!', 'UFF!', 'AUTSCH!', 'HUCH!'];
  const FALLBACK = {
    heroes: [['🦸', 'Held']], bad: [['👺', 'Straßen-Gauner'], ['🤖', 'Robo-Rüpel'], ['👻', 'Geister-Klau'], ['🦹', 'Masken-Mann'], ['👾', 'Pixel-Monster'], ['🧟', 'Schlurfi'], ['💀', 'Knochen-Kalle'], ['👹', 'Oger-Olli']],
    boss: [['🐉', 'Feuerdrache'], ['🦖', 'Riesen-Rex'], ['🐙', 'Krakenkönig'], ['👿', 'Dunkler Fürst']],
    grads: { A: ['#8fd3f4', '#7cb342'], B: ['#9fb8d0', '#8d8d8d'], C: ['#3b3355', '#1d2b53'], D: ['#ff8a50', '#5b1f1f'], '': ['#7fb3d5', '#d6c9a8'] },
  };
  /** step 3 hooks (sounds, badges): one call per game event, nothing listens yet */
  const listeners = [];
  // developer mode (dev.js): drop = chance of loot per right answer while a test run wants it (null = the normal 20 %)
  const dev = { drop: null };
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
    g.weeks = g.weeks || {};
    g.coins = g.coins || {};            // coins per island (subject): the hero ladder
    g.coinStats = Object.assign({ got: 0, slow: 0, lost: 0 }, g.coinStats || {});
    g.coinIsl = g.coinIsl || {};        // the same per island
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
  function addPoints(n, why) {
    if (n <= 0) return;
    const p = gs().points; p.earned += n;
    const last = p.log[p.log.length - 1];
    if (last && last.why === why && Date.now() - last.at < 6 * H) { last.pts += n; last.at = Date.now(); } else p.log.push({ at: Date.now(), pts: n, why });
    p.log = p.log.slice(-200);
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
        coin: () => { tone(988, 988, 0.08, 'square', 0.08); tone(1319, 1319, 0.22, 'square', 0.08, 0.08); },
        lost: () => tone(330, 150, 0.3, 'triangle', 0.12),
        loot: () => [784, 988, 1175].forEach((f, i) => tone(f, f, 0.1, 'triangle', 0.12, i * 0.07)),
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
      coins: { got: 0, slow: 0, lost: 0 }, drops: [], moveI: 0, start: Sx.queue.map(q => Object.assign({}, q)),
      hero: heroFor(spec.subj), intro: true, showEnd: 0, booked: false,
    });
    // a pack with coins: "fight": no coin per question; all n right in time = 1 coin, once per fight and day
    const pk = cur.packs[spec.pid];
    if (Q.perfectPack(pk) && (spec.kind === 'fight' || spec.kind === 'boss')) {
      const fid = spec.kind === 'boss' ? 'boss:' + spec.qid : spec.fid;
      Sx.game.perfect = { fid, today: Q.coinToday(pk, fid), got: 0, lost: false };
    }
    cur.prog.openFight = { kind: spec.kind, pid: spec.pid || null, fid: spec.fid || null, at: Date.now() }; // cleared when booked
    saveProg();
    emit('fight-start', { kind: spec.kind, n: sz.n, R: sz.R, hitPct: sz.hitPct, punchPct: sz.punchPct });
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
    Sx.queue = shuffle(restartQueue(Gm).map(q => Object.assign({}, q))); Sx.i = 0; // right/wrong/wrongKeys stay: they count the whole session (report, minutes)
    Object.assign(Gm, sizeOf(new Set(Sx.queue.map(q => q.key)).size)); // fewer questions: the 70 % rule for the new size
    Object.assign(Gm, { heroU: Gm.heroMax, foeU: Gm.foeMax, hp: 100, foeHp: 100, answered: new Set(), score: 0, dizzy: false, dizzyShown: false, ko: false, row: 0, throws: 0, intro: true, showEnd: 0 });
    if (Gm.perfect) Object.assign(Gm.perfect, { got: 0, lost: false, why: null, awayShown: false }); // a new run: the coin is up for grabs again
    Gm.kosHere++;
    unmountStage();
    saveProg();
  }

  /* ---------------------------------------------------------------- the stage: built once per fight, kept across questions */
  let stg = null; // { gen, box, hud refs, tick }
  function unmountStage() { stopTick(); if (stg) { ST.unmount(); stg = null; } }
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
      if (stg) { ST.coinHide(); drawBag(liveSx); }
      saveProg();
    } else if (pf.why === 'away' && !pf.awayShown) { pf.awayShown = true; say('App verlassen – diesmal keine Münze. Kämpf weiter!', 'warn', 2200); }
  });
  function fmtS(ms) { return Math.max(0, Math.ceil(ms / 1000)) + ' s'; }
  function faceNode(id, cls) { const s = faceSrc(id); return s ? el('img', { class: 'face ' + (cls || ''), src: s, alt: '' }) : el('span', { class: 'face emo ' + (cls || '') }, /^emo-/.test(id || '') ? emojiOf(id) : '🦸'); }
  function bar(cls, pct) { return el('div', { class: 'hp ' + cls }, el('i', { style: `width:${Math.max(0, Math.min(100, pct))}%` })); }
  function buildStage(Sx) {
    const Gm = Sx.game, sc = Gm.scene && sceneOf(Gm.scene);
    const heroF = fighter(Gm.hero), foeF = fighter(Gm.foe);
    const box = el('div', { class: 'stage v2' + (Gm.kind === 'boss' ? ' boss' : '') });
    const heroBar = bar('me', Gm.hp), foeBar = bar('foe', Gm.foeHp);
    const coinT = el('div', { class: 'coint' }, '🪙');
    const bag = el('div', { class: 'tools' });
    const hud = el('div', { class: 'hud' },
      faceNode(Gm.hero), el('div', { class: 'side' }, el('div', { class: 'nm' }, nameOf(Gm.hero)), heroBar),
      coinT,
      el('div', { class: 'side r' }, el('div', { class: 'nm' }, nameOf(Gm.foe)), foeBar), faceNode(Gm.foe));
    const banner = el('div', { class: 'banner' });
    add(box, hud, banner);
    stg = { box, heroBar, foeBar, coinT, bag, banner, gen: 0 };
    ST.mount(box, {
      bg: sc ? sc.img : null, grad: FALLBACK.grads[Q.letterOf(Gm.idx || 0, Gm.total || 1)] || FALLBACK.grads[''], ground: sc ? sc.ground : 0.86,
      hero: { f: heroF, url: atlasUrl(heroF), emoji: '🦸' }, foe: { f: foeF, url: atlasUrl(foeF), emoji: emojiOf(Gm.foe) }, boss: Gm.kind === 'boss',
    });
    stg.gen = ST.gen();
    return stg;
  }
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
    drawBag(Sx);
  }
  function drawBag(Sx) {
    if (!stg) return;
    const Gm = Sx.game, g = gs(), b = stg.bag; b.innerHTML = '';
    if (Gm.timed) return; // 2.4 Test-Check: like the test, no potions or throws
    for (const k of ['heal', 'time', 'throw']) {
      if (!g.bag[k]) continue;
      const img = lootImg(k);
      const off = Gm.ko || Gm.ended || Gm.calm || (k === 'throw' && (Gm.kind !== 'boss' || Gm.throws >= THROW_MAX || Gm.foeU <= 0)) || (k === 'time' && !(Gm.coin && Gm.coin.open)) || (k === 'heal' && (Gm.heroU >= Gm.heroMax || Gm.dizzy));
      add(b, el('button', { class: 'inv', title: LOOT[k].name + ': ' + LOOT[k].tip, disabled: off, onclick: () => use(Sx, k) }, img ? el('img', { class: 'ii', src: img, alt: '' }) : LOOT[k].icon, ' ' + g.bag[k]));
    }
    if (Gm.power) add(b, el('span', { class: 'pill good small' }, '⚡ +25 % Zeit'));
  }
  /** the stage element for the practice view: the same node for every question of the fight */
  function stage(Sx) {
    if (!stg) buildStage(Sx);
    updateHud(Sx);
    return [stg.box, stg.bag];
  }
  /** VS screen before the fight: both portraits, names, what there is to win. Resolves after a tap or 2.2 s */
  function vsScreen(Sx) {
    const Gm = Sx.game, w = world(), bg = w && w.vs && w.vs.length ? wsrc(w.vs[Q.hash(Gm.pid + Gm.fid) % w.vs.length]) : null;
    const coinsHere = Sx.queue.filter(q => { const e = entryByKey(q.key); return e && !Q.perfectPack(e.pack) && !(e.rec && e.rec.coin); }).length, pf = Gm.perfect;
    const coinLine = pf ? (pf.today ? '🪙 heute schon geholt – morgen wieder' : `🪙 1 für ${Gm.n} von ${Gm.n} richtig in der Zeit`) : Gm.timed ? '⏱ mit Zeit, wie im Test' : `🪙 ${coinsHere} zu holen`;
    const pic = (id, cls) => { const s = portraitSrc(id); return s ? el('img', { class: 'vsp ' + cls, src: s, alt: '' }) : el('div', { class: 'vsp emo ' + cls }, /^emo-/.test(id) ? emojiOf(id) : '🦸'); };
    const what = Gm.kind === 'boss' ? '👑 Endgegner' : Gm.kind === 'rematch' ? '↻ Er ist zurück!' : Gm.kind === 'fehler' ? '🎯 Fehler besiegen' : Gm.kind === 'check' ? '📝 Test-Check' : (Gm.total > 1 ? `Kampf ${Gm.idx + 1} von ${Gm.total}` : 'Kampf');
    const sp = el('div', { class: 'vsplash v2', style: bg ? `background-image:url(${bg})` : '' },
      pic(Gm.hero, 'l'), pic(Gm.foe, 'r'),
      el('div', { class: 'vsn l' }, nameOf(Gm.hero)), el('div', { class: 'vsn r' }, nameOf(Gm.foe)),
      bg ? null : el('div', { class: 'vsx' }, 'VS'), // the VS pictures carry their own VS
      el('div', { class: 'vsinfo' }, el('b', null, what), el('div', null, `${Gm.n} ${Gm.n === 1 ? 'Frage' : 'Fragen'} · ${coinLine}`),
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
    const coin = !Gm.timed && !study && !Gm.calm && (pf ? !pf.today && !pf.lost : !noQ && !(rec && rec.coin));
    // 2.4: a timed fight (the Test-Check) never pays a coin (also not one an old 1.x question never won): only the clock; too slow = open again
    const clock = !coin && !!Gm.timed && !study && !Gm.calm && !noQ;
    const T = Q.itemTime(ctx.entry.item, ctx.mode || (ctx.q && ctx.q.mode)) * 1000 * tf(ctx.entry.pack && ctx.entry.pack.id || Gm.pid) * (Gm.power ? POWER : 1);
    Gm.coin = coin || clock ? { open: true, T, used: 0, slow: false, key: ctx.entry.key, clock } : null;
    const cn = Gm.coin;
    Gm.open = true;
    stg.coinT.textContent = study ? '📖' : coin ? '🪙 ' + fmtS(T) : clock ? '⏱ ' + fmtS(T) : (pf && pf.lost) || noQ ? '🪙 –' : '🪙 ✓';
    liveSx = Sx;
    stg.coinT.className = 'coint' + (coin || clock ? '' : ' none');
    drawBag(Sx);
    let ready; const readyP = new Promise(r => { ready = r; });
    const begin = async () => {
      if (!stg || stg.gen !== my) return; // the stage went away before the intro (fight left or started again at once)
      if (Gm.intro) {
        Gm.intro = false;
        await vsScreen(Sx);
        if (!stg || stg.gen !== my) return;
        const sc = ST.scene();
        await Promise.all([ST.enter(sc.hero, 700), ST.enter(sc.foe, 900)]);
      }
      if (!stg || stg.gen !== my) return;
      if (Gm.coin !== cn) return; // the question was drawn again meanwhile: the newer onQuestion owns the card and the clock
      ready(); // answering opens at the same moment as the coin's clock starts
      if (!Gm.open) return;
      if (study) { say('📖 Lernkarte – lies sie in Ruhe', 'info', 1600); return; }
      if (coin && cn && cn.open) { ST.coinDrop(() => 1 - cn.used / cn.T); sfx('coin'); } // its own coin: the next question may set Gm.coin before this one is taken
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
      stg.coinT.textContent = (c.clock ? '⏱ ' : '🪙 ') + fmtS(c.T - c.used);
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
      if (c.used >= c.T) { // time up: the bad guy fetches the coin, the question stays open
        c.open = false; c.slow = true; stopTick();
        Gm.coins.slow++; const g = gs();
        if (Gm.perfect) { if (!Gm.perfect.lost) Gm.perfect.why = 'slow'; Gm.perfect.lost = true; } // the run's coin is gone; the stats count only real coins
        else { g.coinStats.slow++; isl(g, Gm.subj).slow++; }
        saveProg();
        stg.coinT.textContent = '🪙 –'; stg.coinT.classList.add('none');
        say(Gm.perfect ? 'Zeit um – diesmal keine Münze. Kämpf weiter!' : 'Zeit um – er schnappt sich die Münze!', 'warn', 1800); sfx('lost');
        const sc = ST.scene();
        if (sc) ST.coinTake(sc.foe).then(() => { if (stg && stg.gen === my && sc.foe && !sc.foe.down) ST.moveTo(sc.foe, sc.foe.home, 700, 'walk').then(() => ST.play(sc.foe, sc.foe.dizzy ? 'dizzy' : 'idle', { loop: true })); });
        emit('coin', { how: 'slow' }); drawBag(Sx);
      }
    }, 200);
  }
  /** health in % for the bars, from the units */
  function pct(Gm) { Gm.hp = 100 * Gm.heroU / Gm.heroMax; Gm.foeHp = 100 * Gm.foeU / Gm.foeMax; }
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

  /** the answer: health, coin and loot change at once (and are saved), then the show plays.
      info.parts.list (cloze): one scene per gap. Returns { heroKo, won, ended } */
  function onAnswer(Sx, ctx, result, info) {
    const Gm = Sx.game, g = gs(); stopTick(); Gm.open = false;
    const out = { heroKo: false, won: false, ended: false };
    const key = ctx.entry.key, first = !Gm.answered.has(key);
    Gm.answered.add(key);
    if (result === 'right' && !(Gm.coin && Gm.coin.key === key && Gm.coin.slow)) Gm.okKeys.add(key); // right in time: not asked again after a K.O.
    // coin
    const c = Gm.coin; let coinHow = null, piece = null;
    if (c && c.open && Gm.perfect) { // a piece of the run's coin: all n pieces = 1 real coin at the end (book)
      c.open = false;
      if (result === 'right') { coinHow = 'got'; Gm.perfect.got++; piece = `${Gm.perfect.got}/${Gm.n} 🪙`; } // pieces are no coins (session record)
      else { coinHow = 'lost'; if (!Gm.perfect.lost) Gm.perfect.why = 'wrong'; Gm.perfect.lost = true; Gm.coins.lost++; }
      emit('coin', { how: coinHow, piece: true });
    } else if (c && c.open && c.clock) {
      c.open = false; // a clock without a coin (Test-Check): in time or not, nothing to pay
    } else if (c && c.open) {
      c.open = false;
      if (result === 'right') { coinHow = 'got'; ctx.entry.rec.coin = Date.now(); Gm.coins.got++; g.coinStats.got++; isl(g, Gm.subj).got++; g.coins[Gm.subj] = (g.coins[Gm.subj] || 0) + 1; addPoints(1, 'Münzen: ' + Gm.subj); }
      else { coinHow = 'lost'; Gm.coins.lost++; g.coinStats.lost++; isl(g, Gm.subj).lost++; }
      emit('coin', { how: coinHow });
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
        s.pct = 100 * units / Gm.foeMax; s.foeHp = Gm.foeHp;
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
      if (!Gm.calm && !Gm.timed && (Gm.row % 3 === 0 || Math.random() < (dev.drop != null ? dev.drop : DROP_P))) {
        let r = Math.random() * (LOOT.heal.w + LOOT.time.w + LOOT.throw.w), k = 'heal';
        for (const kk of ['heal', 'time', 'throw']) { r -= LOOT[kk].w; if (r < 0) { k = kk; break; } }
        if (g.bag[k] < BAG_MAX) { g.bag[k]++; drop = k; Gm.drops.push(k); emit('loot', { k }); }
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
    saveProg();

    // ---- the show
    const my = stg && stg.gen, sc = ST.scene(), heroF = fighter(Gm.hero), foeF = fighter(Gm.foe);
    const heroMoves = ST.moves(heroF), foeMoves = ST.moves(foeF);
    const pickMove = (moves, big, i) => { if (!moves.length) return 'attack1'; if (big && moves.includes('special')) return 'special'; const normal = moves.filter(m => m !== 'special'); return (normal.length ? normal : moves)[i % (normal.length || moves.length)]; };
    let t = 0;
    const flash = s => { const nd = s.gap != null && info.parts && info.parts.nodes && info.parts.nodes[s.gap]; if (nd) { nd.classList.remove('flash'); void nd.offsetWidth; nd.classList.add('flash'); } };
    const run = async () => {
      await stageReady();
      if (!sc || !stg || stg.gen !== my) return;
      const live = () => !!(stg && stg.gen === my);
      for (let i = 0; i < scenes.length; i++) {
        const s = scenes[i]; if (s.skip || !live()) continue;
        flash(s);
        if (s.who === 'hero') {
          const big = result === 'right' && (Gm.row > 0 && Gm.row % 3 === 0) && i === scenes.length - 1;
          if (coinHow === 'got' && i === 0) { sfx('coin'); ST.float(piece || '+1 🪙', 0.5, 0.3, '#ffe066', true); await ST.coinTake(sc.hero); if (!live()) return; }
          const word = big || Math.random() < 0.25 ? WORDS[Math.floor(Math.random() * WORDS.length)] : null;
          await ST.strike(sc.hero, sc.foe, { move: pickMove(heroMoves, big, Gm.moveI++), big, word, ranged: !!(heroF && heroF.ranged),
            text: s.bonus ? 'Bonus!' : '-' + Math.max(1, Math.round(s.pct)) + ' %', color: s.bonus ? '#ffe066' : '#ff8787',
            onHit: () => { sfx(big ? 'big' : 'hit'); stg && (stg.foeBar.firstChild.style.width = Math.max(0, s.foeHp != null ? s.foeHp : Gm.foeHp) + '%'); } });
        } else {
          if (coinHow === 'lost' && i === scenes.findIndex(x => x.who === 'foe')) { sfx('lost'); await ST.coinTake(sc.foe); if (!live()) return; }
          await ST.strike(sc.foe, sc.hero, { move: pickMove(foeMoves, false, Gm.moveI++), ranged: !!(foeF && foeF.ranged), word: Math.random() < 0.3 ? OUCH[Math.floor(Math.random() * OUCH.length)] : null,
            text: s.bonus ? 'Daneben!' : '-' + Math.max(1, Math.round(s.pct)) + ' %', color: s.bonus ? '#ffe066' : '#ff8787',
            onHit: () => { if (!s.bonus) { sfx('hurt'); buzz(110); } if (stg && s.hp != null) { stg.heroBar.firstChild.style.width = s.hp + '%'; stg.box.classList.toggle('danger', s.hp <= 25); } } });
        }
      }
      if (!live()) return;
      if (coinHow === 'lost' && !scenes.some(s => s.who === 'foe' && !s.skip)) { sfx('lost'); await ST.coinTake(sc.foe); if (live()) ST.moveTo(sc.foe, sc.foe.home, 600, 'walk').then(() => live() && ST.play(sc.foe, 'idle', { loop: true })); }
      if (out.heroKo) { say('K.O.!', 'ko', 4000); sfx('ko'); await ST.ko(sc.hero); return; }
      if (Gm.dizzy && !Gm.dizzyShown) { Gm.dizzyShown = true; ST.dizzy(sc.foe, true); say(Gm.timed ? 'Er ist benommen!' : 'Er ist benommen! Bonusrunde: Münzen sammeln!', 'loot', 2600); sfx('win'); }
      if (drop) { const img = lootImg(drop); if (img) ST.effect(img, 0.5, 0.45, 0.32, 900); ST.float('+1 ' + LOOT[drop].name, 0.5, 0.35, '#b2f2bb'); sfx('loot'); if (Gm.row % 3 === 0) say('3 in Folge – Beute!', 'loot', 1400); drawBag(Sx); }
      if (out.won) { sc.foe.dizzy = false; await ST.ko(sc.foe); if (live()) { say(Gm.kind === 'boss' ? 'ENDGEGNER BESIEGT!' : 'GEWONNEN!', 'loot', 3000); sfx('win'); ST.cheer(sc.hero); } }
      else if (Gm.escaped) { say('Knapp! Er ist entkommen …', 'warn', 2600); await ST.flee(sc.foe); }
    };
    const showMs = (scenes.filter(s => !s.skip).length || 1) * 2600 + (coinHow ? 900 : 0) + (out.won || out.heroKo ? 900 : 0);
    Gm.showEnd = Date.now() + showMs;
    run().finally(() => { Gm.showEnd = Math.min(Gm.showEnd, Date.now()); if (stg && stg.gen === my) updateHud(Sx); });
    return out;
  }

  /** bag items in the fight */
  function use(Sx, k) {
    const Gm = Sx.game, g = gs(); if (!Gm || !g.bag[k]) return;
    if (Gm.ko || Gm.ended) return;
    const sc = ST.scene();
    if (k === 'heal') {
      if (Gm.heroU >= Gm.heroMax) { toast('Du hast schon volle Energie!'); return; }
      if (Gm.dizzy) { toast('Er ist schon benommen – heb den Trank auf!'); return; }
      g.bag.heal--; Gm.heroU = Math.min(Gm.heroMax, Gm.heroU + Gm.heroMax / 10); pct(Gm); sfx('heal'); if (sc) ST.float('+10 %', ST.bodyOf(sc.hero).x, 0.35, '#b2f2bb', true);
    } else if (k === 'time') {
      if (!(Gm.coin && Gm.coin.open)) { toast('Ein Zeittrank hilft nur, solange die Münze noch da ist.'); return; }
      g.bag.time--; Gm.coin.T += TIME_S * 1000; sfx('heal'); say('+15 Sekunden!', 'info');
    } else if (k === 'throw') {
      if (Gm.kind !== 'boss') { toast('Meteore sind für Endgegner – heb sie auf!'); return; }
      if (Gm.throws >= THROW_MAX) { toast('Höchstens 3 Würfe pro Endgegner.'); return; }
      if (Gm.foeU <= 0) return;
      g.bag.throw--; Gm.throws++;
      Gm.foeU = Math.max(0, Gm.foeU - Gm.foeMax / 10); pct(Gm);
      if (sc) ST.projectile(ST.bodyOf(sc.hero), ST.bodyOf(sc.foe), { url: lootImg('throw'), emoji: '☄️', arc: 0.25, ms: 520, size: 0.14 })
        .then(ok => { if (ok) { ST.takeHit(sc.foe, { big: true, word: 'BUMM!', text: '-10 %' }); sfx('big'); updateHud(Sx); } });
      if (Gm.foeU <= 0 && !Gm.dizzy) { Gm.dizzy = true; Gm.dizzyShown = true; setTimeout(() => { if (sc) ST.dizzy(sc.foe, true); say('Er ist benommen! Bonusrunde!', 'loot', 2400); }, 700); }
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
    if (Gm.won) { const share = Gm.score / Math.max(1, Gm.n); res.stars = share >= 0.95 ? 3 : share >= 0.85 ? 2 : 1; }
    if (Gm.kind === 'check') { /* 2.4 Test-Check: no fight for the game: no win, win row, power-up or fight record */ }
    else if (Gm.won) {
      g.fightWins++; g.winRow++;
      if (g.winRow % 3 === 0) { g.power = true; res.power = true; emit('power-up', {}); }
      const pack = cur.packs[Gm.pid];
      if (Gm.kind === 'fight' || Gm.kind === 'rematch') {
        const fr = cur.prog.fights[Gm.pid + '#' + Gm.fid] || (cur.prog.fights[Gm.pid + '#' + Gm.fid] = { runs: 0 });
        fr.won = fr.won || Date.now(); fr.stars = Math.max(fr.stars || 0, res.stars); fr.runs++; fr.lastAt = Date.now();
        if (pack && isDaily(pack)) dayDone(pack);
      } else if (Gm.kind === 'boss') {
        const br = cur.prog.bosses[Gm.pid + '#' + Gm.qid] || (cur.prog.bosses[Gm.pid + '#' + Gm.qid] = { runs: 0 });
        g.bossWins++; g.bosses++;
        if (!br.won) { br.won = Date.now(); const fq = Q.find(Gm.pid, Gm.qid); res.bossPts = bossBonus(Gm.pid, fq && fq.q, Gm.subj, Gm.foe, Gm.title); }
        br.stars = Math.max(br.stars || 0, res.stars); br.runs++; br.lastAt = Date.now();
        emit('boss-won', {});
      }
      emit('fight-won', { kind: Gm.kind });
    } else {
      g.winRow = 0;
      // tries are counted also before the first win (the parent report lists fights that keep being lost)
      if ((Gm.kind === 'fight' || Gm.kind === 'rematch') && Gm.answered.size) { const k = Gm.pid + '#' + Gm.fid, fr = cur.prog.fights[k] || (cur.prog.fights[k] = { runs: 0 }); fr.runs = (fr.runs || 0) + 1; fr.lastAt = Date.now(); }
      // 2.3: a boss tried and lost is counted too: if its open questions are fixed later, it counts as beaten with its bonus (settle)
      if (Gm.kind === 'boss' && Gm.answered.size) { const k = Gm.pid + '#' + Gm.qid, br = cur.prog.bosses[k] || (cur.prog.bosses[k] = { runs: 0 }); br.runs = (br.runs || 0) + 1; br.lastAt = Date.now(); }
    }
    res.settled = settle(); // e.g. "Meine Fehler besiegen" fixed the last open questions of a lost fight
    const pf = Gm.perfect;
    if (pf && !pf.today && !pf.lost && !Gm.calm && pf.got >= Gm.n) {
      const pack = cur.packs[Gm.pid], fc = cur.prog.fightCoin || (cur.prog.fightCoin = {});
      if (pack) fc[Q.coinKey(pack, pf.fid)] = dayStr();
      res.perfectCoin = 1; Gm.coins.got = 1; g.coinStats.got++; isl(g, Gm.subj).got++;
      g.coins[Gm.subj] = (g.coins[Gm.subj] || 0) + 1;
      addPoints(1, 'Münzen: ' + Gm.subj + ' (100 %)');
      emit('coin', { how: 'perfect' });
    }
    const rank1 = Q.heroRank(g.coins[Gm.subj] || 0);
    // celebrated once per rank, and only with the hero graphics installed (ranks reached before are shown then)
    const hero1 = rank1 > (g.heroSeen[Gm.subj] || 1) && roster('hero')[rank1 - 1];
    if (hero1 && !/^emo-/.test(hero1)) { res.unlock = hero1; g.heroSeen[Gm.subj] = rank1; emit('hero-unlock', { rank: rank1 }); }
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
      addPoints(BOSS_PTS, 'Endgegner ' + nameOf(foe) + ' (' + (title || '') + ')');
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
    if (Gm.kosHere >= 1) out.unshift(el('button', { onclick: () => { Gm.calm = true; Gm.ko = false; Gm.hp = 0; Sx.i++; render(); } }, 'Ohne Kampf weiter'));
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
  /** the fight block of the summary */
  function summaryBlock(Sx) {
    const Gm = Sx.game; if (!Gm) return null;
    const res = Gm.res || book(Sx), g = gs();
    const box = el('div', { class: 'card loot' });
    add(box, el('h2', null, Gm.won ? (Gm.kind === 'boss' ? '👑 Endgegner besiegt: ' : '🏆 Besiegt: ') + nameOf(Gm.foe) + '!' : Gm.escaped ? '💨 ' + nameOf(Gm.foe) + ' ist entkommen' : Gm.calm || Gm.ko ? 'K.O. – nächstes Mal klappt es!' : 'Kampf beendet'));
    if (Gm.won) add(box, el('div', { class: 'bigstars center' }, starsEl(res.stars)));
    const pf = Gm.perfect;
    if (pf) {
      const n = Gm.n, ok = Math.round(Gm.score), why = { slow: 'eine Antwort zu langsam war', wrong: 'eine Antwort falsch war', away: 'du die App verlassen hast' }[pf.why];
      add(box, el('p', { class: 'pts center' }, res.perfectCoin ? `🪙 +1 – alle ${n} richtig und schnell genug!`
        : pf.today ? `🪙 Die Münze für diesen Kampf hast du heute schon. Morgen gibt es sie wieder.`
        : `${ok} von ${n} richtig.${why ? ` Keine Münze, weil ${why}.` : ''} Für die Münze brauchst du alle ${n} richtig und jede in der Zeit – gleich nochmal oder morgen!`));
    } else if (Gm.kind === 'check') { const sl = (Sx.slowKeys || []).filter(k => !(Sx.wrongKeys || []).includes(k)).length; if (sl) add(box, el('p', { class: 'center' }, `⏳ ${sl} zu langsam`)); } // a wrong answer after the time is wrong, not slow
    else add(box, el('div', { class: 'stats three coins' },
      el('div', { class: 'stat' }, el('b', null, '🪙 ' + res.coins.got), el('span', { class: 'small muted' }, 'gesammelt')),
      el('div', { class: 'stat' }, el('b', null, '⏳ ' + res.coins.slow), el('span', { class: 'small muted' }, 'zu langsam')),
      el('div', { class: 'stat' }, el('b', null, '😈 ' + res.coins.lost), el('span', { class: 'small muted' }, 'vom Gegner'))));
    if (res.bossPts) add(box, el('p', { class: 'pts' }, `👑 +${res.bossPts} 🪙 Endgegner-Bonus`));
    if (res.drops.length) add(box, el('p', { class: 'small' }, '🎁 Beute: ' + res.drops.map(k => LOOT[k].icon + ' ' + LOOT[k].name).join(' · ')));
    if (res.power) add(box, el('p', { class: 'small' }, '⚡ 3 Siege in Folge: Im nächsten Kampf hast du 25 % mehr Zeit!'));
    const open = pointsOpen();
    if (Gm.kind !== 'check') add(box, el('p', { class: 'small muted' }, `Insel ${Gm.subj}: ${g.coins[Gm.subj] || 0} 🪙 · offene Punkte: ${open} – Mama oder Papa tragen sie ein.`));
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
    pointsOpen, addPoints, sfx, muted, emit, on: f => listeners.push(f), islandList, lootImg, faceSrc, portraitSrc, nameOf, emojiOf, roster, sceneIds,
    helperIds, helperBtn, helperModal, migrateDays, settle, fighter, LOOT, BAG_MAX, PARTS, dev,
  };
})();
