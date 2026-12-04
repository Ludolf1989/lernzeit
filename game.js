/* Lernzeit fight mode: every answer is a move in a side-view brawl.
   Grunts = normal items, boss = "Gib mir mehr" items. Wrong answer = the hero takes a hit (-25 %).
   Time is armour: it runs down while a question is open; at 0 the hero slowly loses health.
   Loaded before app.js; uses its helpers (el, add, cur, S, entryByKey …) only inside functions. */
'use strict';
const G = (() => {
  const HIT = 25;                       // hero damage for a wrong answer, in %
  const MAX_INV = 3;                    // max of each item in the bag
  const FOOD = {
    medi: { icon: '💊', name: 'Heilpaket', hp: 20 },
    burger: { icon: '🍔', name: 'Power-Burger', hp: 20 },
    snack: { icon: '🥗', name: 'Fitness-Snack', hp: 30 },
  };
  const JOKER = {
    j5050: { icon: '🃏', name: '50:50-Joker', tip: 'Streicht bei einer Auswahl-Frage die Hälfte der falschen Antworten.' },
    zeit: { icon: '⏱️', name: 'Zeit-Stopp', tip: '+60 Sekunden Rüstung.' },
  };
  const MOVES = ['Blitzschlag', 'Wirbelwind', 'Donnerfaust', 'Drachensprung', 'Sternenkick', 'Feuerfaust', 'Kometen-Kick', 'Orkan-Hieb'];
  // loot that a beaten grunt drops (picture from the graphics pack, emoji without it); w = how often
  const LOOT = {
    kristall: { icon: '💎', name: 'Kristalle', w: 50 },
    heal: { icon: '💊', name: 'Heilpaket', inv: 'medi', w: 15 },
    shield: { icon: '🛡️', name: 'Schild', w: 12 },
    zeit: { icon: '⏱️', name: 'Zeit-Stopp', inv: 'zeit', w: 8 },
    klee: { icon: '🃏', name: '50:50-Joker', inv: 'j5050', w: 8 },
    stern: { icon: '⭐', name: 'Sternen-Bonus', w: 7 },
  };
  const DROP_P = 0.35;                                          // chance that a beaten grunt drops something
  const INV_IMG = { medi: 'heal', zeit: 'zeit', j5050: 'klee' }; // bag items with a loot picture
  const SHOP = [['medi', 8], ['zeit', 12], ['j5050', 12]];       // crystals per item in the shop (profile page)
  const FALLBACK = {
    heroes: { blitz: ['🦸', 'Blitz'], schatten: ['🥷', 'Schatten'], hammer: ['🧔', 'Hammer'] },
    grunts: [['👺', 'Straßen-Gauner'], ['🤖', 'Robo-Rüpel'], ['👻', 'Geister-Klau'], ['🦹', 'Masken-Mann'], ['👾', 'Pixel-Monster'], ['🧟', 'Schlurfi'], ['💀', 'Knochen-Kalle'], ['👹', 'Oger-Olli']],
    bosses: [['🐉', 'Feuerdrache'], ['🦖', 'Riesen-Rex'], ['🐙', 'Krakenkönig'], ['👿', 'Dunkler Fürst']],
    stages: [['Altstadt', '#7fb3d5', '#d6c9a8'], ['Nachtmarkt', '#1d2b53', '#3b3355'], ['Vulkan', '#5b1f1f', '#2a1414'], ['Eishöhle', '#bfe6ff', '#7aa9c9'], ['Wüste', '#f6d28b', '#d99a4e'], ['Strand', '#8fd3f4', '#f2dca2']],
  };

  /* ---------------------------------------------------------------- assets (private, imported like a pack) */
  let A = null; // { m: manifest, url: {path: objectURL} }
  const dropUrls = () => { if (A) Object.values(A.url).forEach(u => URL.revokeObjectURL(u)); A = null; };
  async function loadAssets() {
    dropUrls();
    const m = store.get('lz.assets', null);
    if (!m || !('caches' in window)) return;
    try {
      const c = await caches.open('lernzeit-assets'), url = {}, paths = m.paths || [];
      for (const p of paths) { const r = await c.match(p); if (r) url[p] = URL.createObjectURL(await r.blob()); }
      // all images or none: a half-present set would show "?" fighters, the emoji fallback is better
      if (paths.length && paths.every(p => url[p])) A = { m, url };
      else Object.values(url).forEach(u => URL.revokeObjectURL(u));
    } catch (e) { A = null; }
  }
  async function installAssets(pack) {
    if (!('caches' in window)) throw new Error('This browser cannot store the graphics.');
    const c = await caches.open('lernzeit-assets');
    const paths = [];
    for (const [p, b64] of Object.entries(pack.files)) {
      const bin = atob(b64), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const type = p.endsWith('.webp') ? 'image/webp' : p.endsWith('.png') ? 'image/png' : 'image/jpeg';
      await c.put(new Request(p), new Response(new Blob([bytes], { type }), { headers: { 'Content-Type': type } }));
      paths.push(p);
    }
    const m = Object.assign({}, pack); delete m.files; m.paths = paths;
    if (!store.set('lz.assets', m)) throw new Error('Storage full – graphics not installed');
    await loadAssets();
    if (!A) throw new Error('The images could not be read back from the device storage.');
    return paths.length;
  }
  async function removeAssets() { store.del('lz.assets'); dropUrls(); if ('caches' in window) await caches.delete('lernzeit-assets'); }
  const src = p => (A && p && A.url[p]) || null;
  const fighter = id => (A && A.m.fighters && A.m.fighters[id]) || null;
  /** the island pictures for the subject cards (empty without graphics) */
  const islandList = () => ((A && A.m.islands) || []).filter(i => i && src(i.src)).map(i => ({ id: i.id, img: src(i.src) }));
  const lootImg = k => (A && A.m.loot && A.m.loot[k] && src(A.m.loot[k].src)) || null;
  const uiImg = k => (A && A.m.ui && A.m.ui[k] && src(A.m.ui[k].src)) || null;
  /** small head picture of a fighter (avatar, slim fight bar) */
  function faceSrc(id) { const f = fighter(id), fr = f && (f.frames.face || f.frames.portrait || f.frames.idle); return (fr && src(fr.src)) || null; }
  /** bag item label: loot picture or emoji, then the count */
  function invLabel(k, n) { const img = lootImg(INV_IMG[k]); return [img ? el('img', { class: 'ii', src: img, alt: '' }) : (FOOD[k] || JOKER[k]).icon, n]; }

  function heroList() {
    if (A && A.m.heroes) return A.m.heroes.filter(fighter).map(id => ({ id, name: fighter(id).name }));
    return Object.entries(FALLBACK.heroes).map(([id, [e, name]]) => ({ id, name, emoji: e }));
  }
  function stageList() {
    if (A && A.m.stages && A.m.stages.length) return A.m.stages.map(s => ({ name: s.name, img: src(s.src) }));
    return FALLBACK.stages.map(([name, c1, c2]) => ({ name, grad: `linear-gradient(${c1}, ${c2})` }));
  }
  function rosterOf(kind) { // kind: grunts | bosses
    if (A && A.m[kind] && A.m[kind].length) return A.m[kind].filter(fighter).map(id => ({ id, name: fighter(id).name }));
    return FALLBACK[kind].map(([e, name], i) => ({ id: kind + i, name, emoji: e }));
  }

  /* ---------------------------------------------------------------- profile state */
  function gs() {
    const g = cur.prog.game || (cur.prog.game = {});
    g.inv = Object.assign({ medi: 0, burger: 0, snack: 0, j5050: 0, zeit: 0 }, g.inv || {});
    g.medals = g.medals || {};
    g.points = g.points || { log: [], paid: 0 };
    // lifetime total: the log is trimmed to the last 200 entries, so it cannot be the total
    if (g.points.earned == null) g.points.earned = g.points.log.reduce((a, l) => a + l.pts, 0);
    for (const k of ['xp', 'bosses', 'levels', 'kos', 'crystals', 'bestCombo']) g[k] = g[k] || 0;
    g.weeks = g.weeks || {}; // week start (Monday) -> 1 when all weekly goals were reached
    g.moves = Math.max(1, g.moves || 1);
    return g;
  }
  const settings = () => cur.prog.settings;
  const heroLevel = xp => 1 + Math.floor(xp / 300);
  function pointsToday() { const d = dayStr(); return gs().points.log.filter(l => dayStr(new Date(l.at)) === d).reduce((a, l) => a + l.pts, 0); }
  function pointsOpen() { const p = gs().points; return p.earned - p.paid; }
  const muted = () => localStorage.getItem('lz.mute') === '1';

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
        loot: () => [784, 988, 1175].forEach((f, i) => tone(f, f, 0.1, 'triangle', 0.12, i * 0.07)),
        drop: () => { tone(1320, 1760, 0.12, 'sine', 0.1); tone(1760, 2350, 0.1, 'sine', 0.07, 0.1); },
      }[kind] || (() => {}))();
    } catch (e) { /* no sound */ }
  }
  const buzz = ms => { try { if (navigator.vibrate && !muted()) navigator.vibrate(ms); } catch (e) {} };

  /* ---------------------------------------------------------------- time: par seconds per question */
  function par(entry, q) {
    const it = entry.item, rec = entry.rec;
    switch (it.type) {
      case 'vocab': return q.mode === 'mc' || (!q.mode && rec && rec.box === 0) ? 10 : (q.mode === 'all' || (rec && rec.box >= 4)) ? 30 : 15;
      case 'typed': return 22;
      case 'choice': return Array.isArray(it.answer) ? 25 : 14;
      case 'kasus': return 15;
      case 'cloze': return 6 + 8 * (it.answers || []).length;
      case 'fix': return 35;
      case 'sentence': return rec && rec.box >= 2 ? 50 : 35;
      case 'dictation': return 25;
      default: return 20;
    }
  }
  const FACTOR = { leicht: 1.6, normal: 1.15 };
  function budget(queue) {
    const f = FACTOR[settings().zeit]; if (!f) return 0;
    let s = 0; for (const q of queue) { const e = entryByKey(q.key); if (e) s += par(e, q); }
    return Math.round(s * f * 1000);
  }

  /* ---------------------------------------------------------------- level setup */
  const pick = (list, n) => { const out = []; let pool = shuffle(list); while (out.length < n && list.length) { if (!pool.length) pool = shuffle(list); out.push(pool.shift()); } return out; };
  function bossItems(queue, subjectFilter) {
    const inQ = new Set(queue.map(q => q.key)), now = Date.now();
    const all = allEntries().filter(x => !inQ.has(x.key) && subjectFilter(x));
    let pool;
    if (settings().boss !== 'normal') {
      const more = all.filter(x => x.item.more);
      const fresh = more.filter(x => !(x.rec && x.rec.seen));
      const due = more.filter(x => x.rec && x.rec.seen && x.rec.due <= now).sort((a, b) => a.rec.box - b.rec.box);
      const rest = more.filter(x => x.rec && x.rec.seen && x.rec.due > now).sort((a, b) => a.rec.box - b.rec.box);
      pool = due.concat(shuffle(fresh), rest);
    }
    if (!pool || pool.length < 3) { // hardest normal items: most mistakes, then the most demanding types
      const w = { sentence: 4, fix: 4, cloze: 3, typed: 3, kasus: 2, dictation: 2, choice: 1, vocab: 1 };
      const hard = all.filter(x => !x.item.more && x.rec && x.rec.seen).sort((a, b) => (b.rec.wrong - a.rec.wrong) || ((w[b.item.type] || 1) - (w[a.item.type] || 1)));
      const unseen = all.filter(x => !x.item.more && !(x.rec && x.rec.seen) && x.item.type !== 'vocab');
      pool = (pool || []).concat(hard, shuffle(unseen));
    }
    const out = pool.slice(0, 3).map(x => ({ key: x.key, boss: true }));
    if (out.length < 3) { // a small recap with nothing else in its subject: its hardest questions come back as the boss
      const w = { sentence: 4, fix: 4, cloze: 3, typed: 3, kasus: 2, dictation: 2, choice: 1 }, have = new Set(out.map(o => o.key));
      const again = shuffle([...inQ].filter(k => !have.has(k)).map(entryByKey).filter(x => x && subjectFilter(x)))
        .sort((a, b) => (w[b.item.type] || 1) - (w[a.item.type] || 1));
      // replay: no second step up the boxes; a word is asked by typing one meaning
      for (const x of again.slice(0, 3 - out.length)) out.push(Object.assign({ key: x.key, boss: true, replay: true }, x.item.type === 'vocab' ? { mode: 'one' } : {}));
    }
    return out;
  }
  function setup(Sx, subjectFilter) {
    const g = gs(), lvl = g.levels + 1;
    const stages = stageList();
    const boss = bossItems(Sx.queue, subjectFilter || (() => true));
    const bossF = rosterOf('bosses')[(lvl - 1) % rosterOf('bosses').length];
    Sx.game = {
      level: lvl, stage: stages[(lvl - 1) % stages.length], hero: g.hero,
      hp: 100, shield: 0, streak: 0, combo: 0, bestCombo: 0, kosHere: 0,
      phase: 'grunts', start: Sx.queue.map(q => ({ key: q.key, mode: q.mode })), bossQ: boss, bossF, bossHp: 100,
      roster: pick(rosterOf('grunts'), 40), next: 0, foes: {}, foe: null,
      dodges: 3, armorTotal: budget(Sx.queue), armorLeft: 0, drain: 0, open: false,
      xp: 0, pts: 0, loot: [], found: [], won: false, fled: false, capped: false, ko: false,
    };
    Sx.game.armorLeft = Sx.game.armorLevel = Sx.game.armorTotal; // armorLevel: the grunt budget, for a restart after a boss K.O.
  }
  function restart(Sx) {
    const Gm = Sx.game;
    Sx.queue = Gm.start.map(q => Object.assign({}, q)); Sx.i = 0;
    Sx.dn = 0; Sx.dr = 0; // a recap's stars count the run that reaches the end, not the K.O. run
    Object.assign(Gm, { hp: 100, shield: 0, streak: 0, combo: 0, phase: 'grunts', bossHp: 100, foes: {}, foe: null, dodges: 3, armorTotal: Gm.armorLevel, armorLeft: Gm.armorLevel, drain: 0, ko: false, open: false });
    Gm.kosHere++;
    const g = gs(); if (g.inv.medi < MAX_INV) { g.inv.medi++; Gm.consolation = true; }
    saveProg();
  }
  function canBoss(Sx) { return Sx.game && Sx.game.phase === 'grunts' && Sx.game.bossQ.length > 0; }
  function toBoss(Sx) {
    const Gm = Sx.game;
    Gm.phase = 'boss';
    Gm.shield = Math.min(100, (Gm.shield || 0) + (Gm.armorTotal ? Math.round(50 * Gm.armorLeft / Gm.armorTotal) : 20)); // plus a shield from loot
    Gm.armorTotal = budget(Gm.bossQ); Gm.armorLeft = Gm.armorTotal; Gm.drain = 0;
    Gm.bossIntro = true;
    Sx.queue = Sx.queue.concat(Gm.bossQ.map(q => Object.assign({}, q)));
    Gm.foe = { id: Gm.bossF.id, name: Gm.bossF.name, emoji: Gm.bossF.emoji, boss: true };
  }

  /* ---------------------------------------------------------------- stage view */
  let tick = null, refs = null, gen = 0; // gen counts stages; delayed effects of an old stage are dropped
  function stopTick() { if (tick) clearInterval(tick); tick = null; }
  /** the fight screen is closed: its timer stops and every delayed sound or effect of it is dropped */
  function leave() { stopTick(); refs = null; gen++; }
  /** setTimeout for hit/K.O. effects: skipped when the next question (or a restart) built a new stage meanwhile */
  function laterFn(Sx) { const my = gen; return (f, ms) => setTimeout(() => { if (gen === my && Sx.game && refs) f(); }, ms); }
  function sprite(id, role, emoji) {
    const f = fighter(id);
    if (f && src(f.frames.idle && f.frames.idle.src)) {
      const img = el('img', { class: 'ftr ' + role, alt: '', draggable: 'false' });
      img._f = f; setFrame(img, 'idle');
      return img;
    }
    return el('div', { class: 'ftr emo ' + role }, emoji || '❓');
  }
  function setFrame(node, frame) {
    const f = node && node._f; if (!f) return;
    if (frame === 'ko') node.classList.toggle('has-ko', !!f.frames.ko);
    const fr = f.frames[frame] || f.frames.idle;
    node.src = src(fr.src) || src(f.frames.idle.src);
    node.style.setProperty('--fh', (fr.h / f.frames.idle.h).toFixed(3));
  }
  function bar(cls, pct, extra) { return el('div', { class: 'hp ' + cls }, el('i', { style: `width:${Math.max(0, Math.min(100, pct))}%` }), extra || null); }
  function fmtT(ms) { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + pad(s % 60); }

  /** small round picture for the slim HUD while the keyboard is open */
  function face(id, emoji) {
    const s = faceSrc(id);
    return s ? el('img', { class: 'face', src: s, alt: '' }) : el('span', { class: 'face emo' }, emoji || '❓');
  }
  /** builds the stage for the current question. Returns the element. */
  function stage(Sx, entry, q) {
    const Gm = Sx.game, g = gs();
    gen++;
    const heroInfo = heroList().find(h => h.id === Gm.hero) || heroList()[0];
    // enemy for this question (one that comes back keeps the health it had left)
    if (Gm.phase === 'grunts') {
      const known = Gm.foes[q.key];
      if (known) Gm.foe = Object.assign({}, known, { back: true });
      else { const r = Gm.roster[Gm.next++ % Gm.roster.length]; Gm.foe = { id: r.id, name: r.name, emoji: r.emoji, hp: 100 }; Gm.foes[q.key] = Object.assign({}, Gm.foe); }
    }
    const foe = Gm.foe;
    const st = Gm.stage;
    const box = el('div', { class: 'stage' + (Gm.phase === 'boss' ? ' boss' : ''), style: st.img ? `background-image:url(${st.img})` : `background:${st.grad}` });
    const heroEl = sprite(Gm.hero, 'hero', heroInfo.emoji);
    const foeEl = sprite(foe.id, 'foe' + (foe.boss ? ' big' : ''), foe.emoji);
    const fx = el('div', { class: 'fx' });
    const banner = el('div', { class: 'banner' });
    const heroBar = bar('me', Gm.hp, el('b', { style: `width:${Math.min(100, Gm.shield)}%` }));
    const foeBar = bar('foe', foe.boss ? Gm.bossHp : (foe.hp != null ? foe.hp : 100));
    const armor = Gm.armorTotal ? el('div', { class: 'armor' }, el('i', { style: `width:${Math.round(100 * Gm.armorLeft / Gm.armorTotal)}%` }), el('span', null, '🛡 ' + fmtT(Gm.armorLeft))) : null;
    const left = Sx.queue.length - Sx.i;
    const tools = el('div', { class: 'tools' });
    const inv = g.inv;
    for (const k of ['medi', 'burger', 'snack', 'j5050', 'zeit']) if (inv[k]) add(tools, el('button', { class: 'inv', title: (FOOD[k] || JOKER[k]).name, onclick: () => use(k) }, invLabel(k, inv[k])));
    add(tools, el('span', { class: 'spacer' }));
    const dodgeBtn = Gm.phase === 'grunts' && Gm.dodges > 0 && left > 1 ? el('button', { class: 'inv dodge', onclick: () => dodge(Sx) }, '↷ Später (' + Gm.dodges + ')') : null;
    add(tools, dodgeBtn);
    const arena = el('div', { class: 'arena' }, heroEl, foeEl, fx, banner);
    add(box,
      el('div', { class: 'hud' },
        face(Gm.hero, heroInfo.emoji),
        el('div', { class: 'side' }, el('div', { class: 'nm' }, heroInfo.name, el('small', null, ' Lv ' + heroLevel(g.xp))), heroBar, armor),
        el('div', { class: 'vs' }, Gm.phase === 'boss' ? '👑' : 'VS'),
        el('div', { class: 'side r' }, el('div', { class: 'nm' }, foe.name), foeBar,
          el('div', { class: 'small lvl' }, Gm.phase === 'boss' ? 'Endgegner' : `Gegner ${Math.min(Sx.i + 1, Gm.start.length)} · noch ${Math.max(0, left - 1)}`)),
        face(foe.id, foe.emoji)),
      arena);
    refs = { box, arena, heroEl, foeEl, fx, banner, heroBar, foeBar, armor, tools, dodgeBtn };
    // the enemy slides in once; drop the class afterwards, or the entry replays after every attack animation
    const enter = () => foeEl.classList.add('enter');
    foeEl.addEventListener('animationend', e => { if (e.animationName === 'enter') foeEl.classList.remove('enter'); });
    Gm.introMs = 650; Gm.introEnd = 0; // app.js focuses the answer field after the intro
    if (foe.back) say('Er ist wieder da!', 'warn');
    if (Gm.bossIntro) {
      Gm.bossIntro = false;
      const vs = uiImg('vs'), wait = vs ? 1500 : 50;
      const bossIn = () => { if (refs && refs.box === box) { say('BOSS!' + (Gm.shield ? `\nRestzeit = Schild +${Gm.shield} %` : ''), 'boss', 2200); sfx('boss'); enter(); } };
      if (vs) {
        // comic "VS" splash: the two faces fly in, then the boss walks onto the stage (time and armour wait)
        const sp = el('div', { class: 'vsplash', style: `background-image:url(${vs})` }, face(Gm.hero, heroInfo.emoji), face(foe.id, foe.emoji));
        add(box, sp); setTimeout(() => { if (refs && refs.box === box) sfx('big'); }, 150); setTimeout(() => sp.remove(), wait + 450);
        Gm.introMs = wait + 650; Gm.introEnd = Date.now() + wait;
      }
      setTimeout(bossIn, wait);
    } else enter();
    if (Gm.consolation) { Gm.consolation = false; say('Neuer Versuch! +1 💊', 'info', 1600); }
    // loot the child did not tap last time: it is in the bag anyway, show what it was
    if (Gm.uncollected) { const d = Gm.uncollected; Gm.uncollected = null; setTimeout(() => { if (refs && refs.box === box) { float(d.text, 'hero', 'good small'); sfx('loot'); } }, 450); }
    return [box, tools];
  }
  function say(text, cls, ms = 1100) {
    if (!refs) return;
    const b = refs.banner; b.textContent = text; b.className = 'banner show ' + (cls || '');
    clearTimeout(say._t); say._t = setTimeout(() => { b.className = 'banner'; }, ms);
  }
  function float(text, who, cls) {
    if (!refs) return;
    const n = el('div', { class: 'float ' + (cls || '') + ' ' + who }, text);
    add(refs.fx, n); setTimeout(() => n.remove(), 1200);
  }
  function burst(who, big) {
    if (!refs) return;
    const n = el('div', { class: 'burst ' + who + (big ? ' big' : '') });
    add(refs.fx, n); setTimeout(() => n.remove(), 600);
  }
  function anim(node, cls, ms) { if (!node) return; node.classList.remove(cls); void node.offsetWidth; node.classList.add(cls); setTimeout(() => node.classList.remove(cls), ms); }
  function updateBars(Sx) {
    if (!refs || !Sx.game) return;
    const Gm = Sx.game;
    refs.heroBar.firstChild.style.width = Math.max(0, Gm.hp) + '%';
    const sh = refs.heroBar.querySelector('b'); if (sh) sh.style.width = Math.max(0, Gm.shield) + '%';
    if (refs.armor) { refs.armor.firstChild.style.width = Math.round(100 * Gm.armorLeft / Math.max(1, Gm.armorTotal)) + '%'; refs.armor.lastChild.textContent = '🛡 ' + fmtT(Gm.armorLeft); refs.armor.classList.toggle('empty', Gm.armorLeft <= 0); }
    refs.box.classList.toggle('danger', Gm.hp <= 25);
  }

  /** called after the question is rendered */
  function onQuestion(Sx, ctx) {
    stopTick();
    const Gm = Sx.game;
    Gm.qStart = Math.max(Date.now(), Gm.introEnd || 0); Gm.par = par(ctx.entry, ctx.q);
    if (ctx.study) { refs && refs.foeEl.classList.add('rest'); say('📖 Lernkarte – kein Kampf', 'info', 1400); if (refs && refs.dodgeBtn) refs.dodgeBtn.remove(); return; }
    if (refs && refs.tools) refs.tools.querySelectorAll('[title="' + JOKER.j5050.name + '"]').forEach(b => { b.disabled = ctx.entry.item.type !== 'choice' || Array.isArray(ctx.entry.item.answer); });
    Gm.open = true;
    if (!Gm.armorTotal) return;
    let last = Date.now();
    tick = setInterval(() => {
      // at most 1 s per tick: phones pause timers in the background, that time must not cost armour or health
      const now = Date.now(), dt = Math.min(now - last, 1000); last = now;
      if (!Gm.open || document.hidden || view !== 'practice' || now < (Gm.introEnd || 0)) return;
      if (Gm.armorLeft > 0) { Gm.armorLeft = Math.max(0, Gm.armorLeft - dt); if (Gm.armorLeft === 0) { say('Rüstung weg – beeil dich!', 'warn', 1800); buzz(80); } }
      else {
        Gm.drain += dt;
        if (Gm.drain >= 3000) { Gm.drain -= 3000; Gm.hp = Math.max(1, Gm.hp - 2); float('-2%', 'hero', 'bad small'); }
      }
      updateBars(Sx);
    }, 250);
  }

  /** a move must be seen: close the soft keyboard first (while typing the stage is only a slim bar),
      wait until the page is tall again and the fight picture is on screen */
  function stageReady() {
    return new Promise(res => {
      const a = document.activeElement;
      const typing = !!(a && a.matches && a.matches('#app input, #app textarea'));
      if (typing) a.blur();
      const show = () => {
        document.documentElement.classList.remove('kb');
        if (refs && refs.box) { const r = refs.box.getBoundingClientRect(); if (r.top < 0) window.scrollBy(0, r.top); }
        res();
      };
      if (!(typing || kbClosing()) || window.innerHeight >= KB_H) { show(); return; }
      const h0 = window.innerHeight, t0 = Date.now();
      const iv = setInterval(() => { if (window.innerHeight > h0 + 80 || Date.now() - t0 > 700) { clearInterval(iv); setTimeout(show, 90); } }, 40);
    });
  }
  function shot(big) { if (!refs) return; const n = el('div', { class: 'arrow' + (big ? ' big' : '') }); add(refs.fx, n); setTimeout(() => n.remove(), 450); }
  /** explosion picture for big hits */
  function boom() { const img = lootImg('boom'); if (!refs || !img) return; const n = el('img', { class: 'boom', src: img, alt: '' }); add(refs.fx, n); setTimeout(() => n.remove(), 700); }
  function rollLoot() {
    let r = Math.random() * Object.values(LOOT).reduce((a, l) => a + l.w, 0);
    for (const [k, l] of Object.entries(LOOT)) { r -= l.w; if (r < 0) return k; }
    return 'kristall';
  }
  /** puts a dropped item into the bag (crystals when the bag is full); returns the text to show */
  function grant(k, Gm, g) { const t = grantOne(k, Gm, g); (Gm.found || (Gm.found = [])).push(t); return t; }
  function grantOne(k, Gm, g) {
    const L = LOOT[k];
    if (k === 'kristall') { const n = 1 + Math.floor(Math.random() * 3); g.crystals += n; return `+${n} 💎`; }
    if (k === 'shield') { Gm.shield = Math.min(100, Gm.shield + 15); return '+15 % Schild'; }
    if (k === 'stern') { Gm.xp += 25; g.xp += 25; return '+25 ⭐ Erfahrung'; }
    if (g.inv[L.inv] < MAX_INV) { g.inv[L.inv]++; return '+1 ' + L.name; }
    g.crystals += 2; return 'Tasche voll: +2 💎';
  }
  /** the loot pops out of the beaten enemy; tapping it plays the pick-up (it is in the bag already) */
  function dropLoot(Sx, d) {
    if (!refs) return;
    const img = lootImg(d.img || d.k);
    const b = el('button', { class: 'drop', 'aria-label': 'Beute: ' + d.text }, img ? el('img', { src: img, alt: '' }) : LOOT[d.k].icon);
    b.onclick = () => {
      if (b.classList.contains('got')) return;
      b.classList.add('got'); sfx('loot'); float(d.text, 'hero', 'good');
      if (Sx.game && Sx.game.uncollected === d) Sx.game.uncollected = null;
      setTimeout(() => b.remove(), 650); updateBars(Sx);
    };
    add(refs.arena, b); sfx('drop');
  }

  /** called with the result: health and points change at once, the moves play once the stage is on screen.
      info.parts.list (cloze): one scene per gap, a right gap hits the enemy, a wrong gap hits the hero.
      info.again: the question comes back later (otherwise a grunt that was not beaten runs away).
      Returns { heroKo, bossWon }. */
  function onAnswer(Sx, ctx, result, info) {
    const Gm = Sx.game; stopTick(); Gm.open = false;
    if (refs && refs.dodgeBtn) refs.dodgeBtn.remove(); // "Später" only while the question is open
    const secs = (Date.now() - Gm.qStart) / 1000, fast = secs <= Gm.par * 0.5, ok = secs <= Gm.par;
    const parts = info.parts || { hit: result === 'right' ? 1 : result === 'partial' ? 0.5 : 0, total: 1 };
    const frac = result === 'right' ? 1 : Math.max(0, Math.min(1, parts.hit / Math.max(1, parts.total)));
    const g = gs(), boss = Gm.phase === 'boss', foe = Gm.foe;
    const out = { heroKo: false, bossWon: false };
    const later = laterFn(Sx);
    const big = result === 'right' && (fast || Gm.combo + 1 >= 3);
    // enemy health this answer can take: the boss loses a share per question, a grunt all it has left
    const foeHp0 = boss ? Gm.bossHp : (foe && foe.hp != null ? foe.hp : 100);
    const pool = boss ? 100 / Math.max(1, Gm.bossQ.length) : foeHp0;
    const list = parts.list && parts.list.length > 1 ? parts.list : null;
    const scenes = [];
    if (list) {
      // a question costs the hero at most HIT in all, shared by its wrong gaps (5 gaps, 3 wrong: 3 hits of 5 %)
      const n = list.length; let w = 0;
      list.forEach((okGap, i) => {
        if (okGap) scenes.push({ who: 'hero', take: pool / n, gap: i });
        else { scenes.push({ who: 'foe', dmg: Math.round(HIT * (w + 1) / n) - Math.round(HIT * w / n), gap: i }); w++; }
      });
      if (big) scenes.filter(s => s.who === 'hero').slice(-1).forEach(s => { s.big = true; });
    } else {
      if (frac > 0) scenes.push({ who: 'hero', take: pool * frac, big });
      if (result !== 'right') scenes.push({ who: 'foe', dmg: result === 'partial' ? Math.round(HIT * 0.6) : HIT });
    }
    // apply them in order; nothing happens after a K.O.
    let foeHp = foeHp0, koAt = -1;
    scenes.forEach((s, i) => {
      // nothing happens after a K.O. or once the boss is down (a later wrong gap must not knock out the winner)
      if (koAt >= 0 || (boss && foeHp <= 0)) { s.skip = true; return; }
      if (s.who === 'hero') { foeHp = Math.max(0, foeHp - s.take); if (foeHp < 0.5) foeHp = 0; s.foeHp = foeHp; }
      else {
        let left = s.dmg;
        if (Gm.shield > 0) { const x = Math.min(Gm.shield, left); Gm.shield -= x; left -= x; }
        Gm.hp = Math.max(0, Gm.hp - left); s.left = left; s.hp = Gm.hp; s.shield = Gm.shield;
        if (Gm.hp <= 0) koAt = i;
      }
    });
    if (boss) Gm.bossHp = foeHp;
    let move = null, drop = null;
    if (result === 'right') {
      Gm.combo++; Gm.bestCombo = Math.max(Gm.bestCombo, Gm.combo); g.bestCombo = Math.max(g.bestCombo, Gm.combo); Gm.streak++;
      move = MOVES[(Gm.combo - 1) % Math.min(g.moves, MOVES.length)];
      const x = 10 + (fast ? 5 : 0); Gm.xp += x; g.xp += x; // banked at once, so closing the app keeps it
      if (!boss) {
        delete Gm.foes[ctx.q.key];
        // a beaten grunt sometimes drops loot; 3 right in a row always drops a health pack
        const three = Gm.streak % 3 === 0, k = three ? 'heal' : Math.random() < DROP_P ? rollLoot() : null;
        if (k) { drop = { k, text: grant(k, Gm, g), three }; Gm.uncollected = drop; }
      }
    } else {
      Gm.combo = 0; Gm.streak = 0;
      if (!boss) { if (info.again && Gm.foes[ctx.q.key]) Gm.foes[ctx.q.key].hp = foeHp > 0 ? foeHp : 100; else delete Gm.foes[ctx.q.key]; }
    }
    if (koAt >= 0) { out.heroKo = true; Gm.ko = true; g.kos++; }
    if (boss && Gm.bossHp <= 0 && !out.heroKo) { out.bossWon = true; winBoss(Sx); }
    // after a K.O. or the boss win the bag waits for the next level
    if ((out.heroKo || out.bossWon) && refs) refs.tools.querySelectorAll('button').forEach(b => { b.disabled = true; });
    saveProg();

    // ---- the show
    const heroF = fighter(Gm.hero), ranged = !!(heroF && heroF.ranged);
    const flashGap = s => { const nd = s.gap != null && parts.nodes && parts.nodes[s.gap]; if (nd) anim(nd, 'flash', 650); };
    const heroMove = s => {
      flashGap(s);
      setFrame(refs.heroEl, s.big && heroF && heroF.frames.special ? 'special' : 'attack');
      if (ranged) { anim(refs.heroEl, 'shoot', 650); shot(s.big); } else anim(refs.heroEl, s.big ? 'jump' : 'lunge', 650);
      later(() => {
        burst('foe', s.big); setFrame(refs.foeEl, 'hurt'); anim(refs.foeEl, 'hit', 420); sfx(s.big ? 'big' : 'hit'); if (s.big) { anim(refs.box, 'shake', 420); boom(); }
        refs.foeBar.firstChild.style.width = Math.round(s.foeHp) + '%';
        if (boss || list) float('-' + Math.max(1, Math.round(s.take)) + '%', 'foe', 'hit');
      }, ranged ? 290 : 230);
      later(() => { setFrame(refs.heroEl, 'idle'); if (s.foeHp > 0) setFrame(refs.foeEl, 'idle'); }, 700);
    };
    const foeMove = s => {
      flashGap(s);
      setFrame(refs.foeEl, 'attack'); anim(refs.foeEl, 'lunge-l', 650);
      later(() => {
        burst('hero'); setFrame(refs.heroEl, 'hurt'); anim(refs.heroEl, 'hit', 420); sfx('hurt'); buzz(120);
        float(s.left ? `-${s.left}%` : 'Schild hält!', 'hero', 'bad');
        refs.heroBar.firstChild.style.width = s.hp + '%';
        const sh = refs.heroBar.querySelector('b'); if (sh) sh.style.width = s.shield + '%';
        refs.box.classList.toggle('danger', s.hp <= 25);
      }, 230);
      later(() => { setFrame(refs.foeEl, 'idle'); if (s.hp > 0) setFrame(refs.heroEl, 'idle'); }, 700);
    };
    const STEP = list ? 760 : 650;
    stageReady().then(() => {
      let t = 0, lastHero = -1, koT = -1;
      scenes.forEach((s, i) => {
        if (s.skip) return;
        if (s.who === 'hero') { lastHero = t; later(() => heroMove(s), t); } else later(() => foeMove(s), t);
        if (i === koAt) koT = t;
        if (!list && s.who === 'hero') later(() => say(result === 'right' ? (s.big ? '⚡ ' + move + '!' : ok ? 'Volltreffer!' : 'Treffer!') : 'Streifschlag!', s.big ? 'special' : 'hit'), t + 250);
        t += STEP;
      });
      const end = Math.max(0, t - STEP) + 700;
      if (list && koAt < 0 && !out.bossWon) later(() => say(result === 'right' ? (big ? '⚡ ' + move + '!' : 'Alle Lücken – Volltreffer!') : `${parts.hit} von ${list.length} Lücken`, big ? 'special' : 'hit'), end - 200);
      if (koT >= 0) later(() => { setFrame(refs.heroEl, 'ko'); refs.heroEl.classList.add('down'); say('K.O.!', 'ko', 4000); sfx('ko'); }, koT + 600);
      else if (!boss && result === 'right') later(() => { setFrame(refs.foeEl, 'ko'); refs.foeEl.classList.add('down'); float('K.O.', 'foe', 'ko'); }, lastHero + 520);
      else if (!boss) {
        if (info.again) later(() => say('Er kommt später wieder!', 'warn'), end + (list ? 900 : 0));
        else later(() => { refs.foeEl.classList.add('flee'); say('Er haut ab!', 'warn'); }, end + (list ? 900 : 0));
      }
      if (out.bossWon) {
        const met = lootImg('meteor'); // a meteor finishes the boss
        if (met) later(() => { const n = el('img', { class: 'meteor', src: met, alt: '' }); add(refs.fx, n); setTimeout(() => n.remove(), 520); }, end - 450);
        later(() => { boom(); setFrame(refs.foeEl, 'ko'); refs.foeEl.classList.add('down'); say('BOSS BESIEGT!', 'loot', 3000); sfx('win'); }, end);
        later(() => dropLoot(Sx, { k: 'kristall', img: 'muenzen', text: `+${Gm.bossGems} 💎` }), end + 800);
      }
      if (drop) { later(() => dropLoot(Sx, drop), lastHero + 850); if (drop.three) later(() => say('3 in Folge!', 'loot', 1300), lastHero + 1250); }
      later(() => updateBars(Sx), end);
    });
    return out;
  }

  function winBoss(Sx) {
    const Gm = Sx.game, g = gs();
    Gm.won = true;
    Gm.xp += 70; g.xp += 70;
    // points for the chore app (Home Assistant), with a daily cap; what is left under the cap is still paid
    const st = settings(), pts = st.pts == null ? 10 : st.pts, cap = st.ptsDay == null ? 30 : st.ptsDay;
    if (pts > 0) {
      const give = Math.min(pts, cap - pointsToday());
      if (give > 0) { g.points.log.push({ at: Date.now(), pts: give, why: 'Boss ' + Gm.bossF.name + ' (Level ' + Gm.level + ')' }); g.points.log = g.points.log.slice(-200); g.points.earned += give; Gm.pts = give; }
      if (give < pts) Gm.capped = true;
    }
    // loot: food + sometimes a joker; a medal per boss; a new special move every 2nd boss
    const food = Math.random() < 0.5 ? 'burger' : 'snack';
    if (g.inv[food] < MAX_INV) { g.inv[food]++; Gm.loot.push(FOOD[food].icon + ' ' + FOOD[food].name + ` (+${FOOD[food].hp}% Leben)`); }
    if (Math.random() < 0.5) { const j = Math.random() < 0.5 ? 'j5050' : 'zeit'; if (g.inv[j] < MAX_INV) { g.inv[j]++; Gm.loot.push(JOKER[j].icon + ' ' + JOKER[j].name + ' – ' + JOKER[j].tip); } }
    const gems = 5 + Math.floor(Math.random() * 6); g.crystals += gems; Gm.bossGems = gems;
    Gm.loot.push(`💎 ${gems} Kristalle`);
    const m = Gm.bossF.name; g.medals[m] = (g.medals[m] || 0) + 1;
    Gm.loot.push('🏅 Medaille: ' + m + (g.medals[m] > 1 ? ` (×${g.medals[m]})` : ''));
    g.bosses++; g.levels++;
    if (g.bosses % 2 === 0 && g.moves < MOVES.length) { g.moves++; Gm.loot.push('⚡ Neuer Spezialangriff: ' + MOVES[g.moves - 1] + '!'); }
    saveProg();
  }

  function use(k) {
    const Gm = S && S.game; if (!Gm) return;
    const g = gs(); if (!g.inv[k]) return;
    if (Gm.ko) { toast('Erst „Nochmal von vorn“ tippen.'); return; }
    if (Gm.won) { toast('Der Boss ist schon besiegt – heb es dir auf!'); return; }
    if (FOOD[k]) {
      if (Gm.hp >= 100) { toast('Du hast schon volle Energie!'); return; }
      g.inv[k]--; Gm.hp = Math.min(100, Gm.hp + FOOD[k].hp);
      sfx('heal'); float('+' + FOOD[k].hp + '%', 'hero', 'good'); anim(refs && refs.heroEl, 'heal', 600);
    } else if (k === 'zeit') {
      if (!Gm.armorTotal) { toast('Heute ohne Zeitdruck – den brauchst du nicht.'); return; }
      // always the full 60 s: the bar grows if the armour was (nearly) full
      g.inv[k]--; Gm.armorLeft += 60000; Gm.armorTotal = Math.max(Gm.armorTotal, Gm.armorLeft); Gm.drain = 0;
      sfx('heal'); say('+60 Sek. Rüstung', 'info');
    } else if (k === 'j5050') {
      const e = S.queue[S.i] && entryByKey(S.queue[S.i].key);
      if (!e || e.item.type !== 'choice' || Array.isArray(e.item.answer)) { toast('Der Joker geht nur bei Auswahl-Fragen mit einer Antwort.'); return; }
      if (!Gm.open) { toast('Den Joker vor dem Antworten einsetzen.'); return; }
      const opts = [...document.querySelectorAll('#app .options button:not(.right):not(.wrong):not([disabled])')];
      const wrong = shuffle(opts.filter(b => +b.dataset.i !== e.item.answer));
      if (!wrong.length) { toast('Keine falsche Antwort mehr zum Streichen.'); return; }
      wrong.slice(0, Math.max(1, Math.ceil(wrong.length / 2))).forEach(b => { b.disabled = true; b.classList.add('gone'); });
      g.inv[k]--; sfx('loot');
    }
    saveProg(); updateBars(S);
    const btn = refs && [...refs.tools.querySelectorAll('.inv')].find(b => b.title === (FOOD[k] || JOKER[k]).name);
    if (btn) { if (g.inv[k]) btn.replaceChildren(...invLabel(k, g.inv[k]).map(x => x.nodeType ? x : String(x))); else btn.remove(); }
  }
  /** shop on the profile page: crystals for bag items */
  function buy(k) {
    const g = gs(), item = SHOP.find(x => x[0] === k); if (!item) return false;
    if (g.inv[k] >= MAX_INV) { toast(`Davon hast du schon ${MAX_INV} – mehr passt nicht in die Tasche.`); return false; }
    if (g.crystals < item[1]) { toast(`Dafür brauchst du ${item[1]} 💎. Besiegte Gegner lassen Kristalle fallen!`); return false; }
    g.crystals -= item[1]; g.inv[k]++; saveProg(); sfx('loot'); return true;
  }
  function dodge(Sx) {
    const Gm = Sx.game; if (!Gm || !Gm.open || Gm.ko || Gm.dodges <= 0 || Gm.phase !== 'grunts') return;
    const q = Sx.queue.splice(Sx.i, 1)[0];
    Sx.queue.push(q); Gm.dodges--; Gm.open = false;
    toast('Gut so! Schwere Aufgaben später machen – wie im Test.');
    render();
  }

  /* ---------------------------------------------------------------- views */
  function heroPicker(after) {
    const list = heroList(), g = gs();
    const box = el('div', null, el('h2', null, 'Wähle deinen Kämpfer'), el('p', { class: 'small muted' }, 'Du kannst ihn später wechseln.'));
    const grid = el('div', { class: 'heroes' });
    for (const h of list) {
      const f = fighter(h.id), fr = f && (f.frames.portrait || f.frames.idle);
      const pic = fr && src(fr.src) ? el('img', { src: src(fr.src), alt: '' }) : el('div', { class: 'emo' }, h.emoji);
      add(grid, el('button', { class: 'hero-card' + (g.hero === h.id ? ' sel' : ''), onclick: () => { g.hero = h.id; saveProg(); closeModal(); if (after) after(h.id); } },
        pic, el('b', null, h.name), f && f.ranged ? el('span', { class: 'small muted' }, '🏹 Fernkampf') : null));
    }
    add(box, grid);
    modal(box);
  }
  function summaryBlock(Sx) {
    const Gm = Sx.game; if (!Gm) return null;
    const g = gs();
    const box = el('div', { class: 'card loot' });
    if (Gm.won) {
      add(box, el('h2', null, '🏆 Boss besiegt: ' + Gm.bossF.name + '!'));
      if (Gm.pts) add(box, el('p', { class: 'pts' }, `🪙 +${Gm.pts} Punkte für die Belohnungen`));
      if (Gm.capped) add(box, el('p', { class: 'small muted' }, 'Punkte-Limit für heute erreicht – morgen gibt es wieder Punkte. Beute bekommst du trotzdem!'));
      add(box, el('ul', null, Gm.loot.map(l => el('li', null, l))));
    } else add(box, el('h2', null, Gm.ko ? 'K.O. – das nächste Mal klappt es!' : Gm.fled ? 'Der Boss ist entkommen – beim nächsten Mal!' : 'Level beendet'));
    if (Gm.found && Gm.found.length) add(box, el('p', { class: 'small' }, '🎁 Gefunden: ' + Gm.found.join(' · ')));
    add(box, el('p', { class: 'small' }, `⭐ +${Gm.xp} Erfahrung · Held Level ${heroLevel(g.xp)} · beste Combo ${Gm.bestCombo} · ${g.crystals} 💎`));
    const open = pointsOpen();
    if (open > 0) add(box, el('p', { class: 'small muted' }, `Gesammelte Punkte: ${open} 🪙 – Mama oder Papa tragen sie ein.`));
    return box;
  }
  function koActions(Sx) {
    const Gm = Sx.game;
    const out = [primaryBtn('Nochmal von vorn', () => { restart(Sx); render(); })];
    // finish the level calmly: the record keeps the lost fight, so it never counts as a calm round or a boss (weekly goal)
    if (Gm.kosHere >= 1) out.unshift(el('button', { onclick: () => { Sx.lostGame = { level: Gm.level, won: false, ko: Gm.kosHere + 1 }; Sx.game = null; Sx.i++; render(); } }, 'Ruhig weiter'));
    return out;
  }
  function trophyCard() {
    const g = gs(), m = Object.entries(g.medals);
    const inv = Object.entries(g.inv).filter(([k, n]) => n > 0).map(([k, n]) => el('span', { class: 'bagi', title: (FOOD[k] || JOKER[k]).name }, invLabel(k, n)));
    return el('div', { class: 'card trophies' },
      el('div', { class: 'row' }, el('b', { class: 'spacer' }, '🏆 Trophäen'), el('span', { class: 'small muted' }, `${g.bosses} ${g.bosses === 1 ? 'Boss' : 'Bosse'} besiegt`)),
      m.length ? el('div', { class: 'medals' }, m.map(([n, c]) => el('span', { class: 'pill good' }, '🏅 ' + n + (c > 1 ? ' ×' + c : '')))) : el('p', { class: 'small muted' }, 'Besiege Bosse, um Medaillen zu sammeln.'),
      inv.length ? el('div', { class: 'row wrap small' }, 'Tasche:', inv) : null,
      el('p', { class: 'small muted' }, 'Spezialangriffe: ' + MOVES.slice(0, g.moves).join(', ')));
  }

  return { loadAssets, installAssets, removeAssets, hasAssets: () => !!A, assetInfo: () => A && A.m, gs, setup, restart, canBoss, toBoss, stage, onQuestion, onAnswer, stopTick, leave, heroPicker, heroList, summaryBlock, koActions, trophyCard, pointsOpen, pointsToday, sfx, muted, heroLevel, MOVES,
    islandList, lootImg, faceSrc, invLabel, buy, SHOP, FOOD, JOKER, MAX_INV };
})();
