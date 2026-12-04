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
    for (const k of ['xp', 'bosses', 'levels', 'kos']) g[k] = g[k] || 0;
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
    return pool.slice(0, 3).map(x => ({ key: x.key, boss: true }));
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
      xp: 0, pts: 0, loot: [], won: false, fled: false, capped: false, ko: false,
    };
    Sx.game.armorLeft = Sx.game.armorLevel = Sx.game.armorTotal; // armorLevel: the grunt budget, for a restart after a boss K.O.
  }
  function restart(Sx) {
    const Gm = Sx.game;
    Sx.queue = Gm.start.map(q => Object.assign({}, q)); Sx.i = 0;
    Object.assign(Gm, { hp: 100, shield: 0, streak: 0, combo: 0, phase: 'grunts', bossHp: 100, foes: {}, foe: null, dodges: 3, armorTotal: Gm.armorLevel, armorLeft: Gm.armorLevel, drain: 0, ko: false, open: false });
    Gm.kosHere++;
    const g = gs(); if (g.inv.medi < MAX_INV) { g.inv.medi++; Gm.consolation = true; }
    saveProg();
  }
  function canBoss(Sx) { return Sx.game && Sx.game.phase === 'grunts' && Sx.game.bossQ.length > 0; }
  function toBoss(Sx) {
    const Gm = Sx.game;
    Gm.phase = 'boss';
    Gm.shield = Gm.armorTotal ? Math.round(50 * Gm.armorLeft / Gm.armorTotal) : 20;
    Gm.armorTotal = budget(Gm.bossQ); Gm.armorLeft = Gm.armorTotal; Gm.drain = 0;
    Gm.bossIntro = true;
    Sx.queue = Sx.queue.concat(Gm.bossQ.map(q => Object.assign({}, q)));
    Gm.foe = { id: Gm.bossF.id, name: Gm.bossF.name, emoji: Gm.bossF.emoji, boss: true };
  }

  /* ---------------------------------------------------------------- stage view */
  let tick = null, refs = null, gen = 0; // gen counts stages; delayed effects of an old stage are dropped
  function stopTick() { if (tick) clearInterval(tick); tick = null; }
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

  /** builds the stage for the current question. Returns the element. */
  function stage(Sx, entry, q) {
    const Gm = Sx.game, g = gs();
    gen++;
    const heroInfo = heroList().find(h => h.id === Gm.hero) || heroList()[0];
    // enemy for this question
    if (Gm.phase === 'grunts') {
      const known = Gm.foes[q.key];
      if (known) Gm.foe = Object.assign({}, known, { back: true });
      else { const r = Gm.roster[Gm.next++ % Gm.roster.length]; Gm.foe = { id: r.id, name: r.name, emoji: r.emoji }; Gm.foes[q.key] = Object.assign({}, Gm.foe); }
    }
    const foe = Gm.foe;
    const st = Gm.stage;
    const box = el('div', { class: 'stage' + (Gm.phase === 'boss' ? ' boss' : ''), style: st.img ? `background-image:url(${st.img})` : `background:${st.grad}` });
    const heroEl = sprite(Gm.hero, 'hero', heroInfo.emoji);
    const foeEl = sprite(foe.id, 'foe' + (foe.boss ? ' big' : ''), foe.emoji);
    const fx = el('div', { class: 'fx' });
    const banner = el('div', { class: 'banner' });
    const heroBar = bar('me', Gm.hp, Gm.shield ? el('b', { style: `width:${Math.min(100, Gm.shield)}%` }) : null);
    const foeBar = bar('foe', foe.boss ? Gm.bossHp : 100);
    const armor = Gm.armorTotal ? el('div', { class: 'armor' }, el('i', { style: `width:${Math.round(100 * Gm.armorLeft / Gm.armorTotal)}%` }), el('span', null, '🛡 ' + fmtT(Gm.armorLeft))) : null;
    const left = Sx.queue.length - Sx.i;
    const tools = el('div', { class: 'tools' });
    const inv = g.inv;
    for (const k of ['medi', 'burger', 'snack']) if (inv[k]) add(tools, el('button', { class: 'inv', title: FOOD[k].name, onclick: () => use(k) }, FOOD[k].icon + inv[k]));
    for (const k of ['j5050', 'zeit']) if (inv[k]) add(tools, el('button', { class: 'inv', title: JOKER[k].name, onclick: () => use(k) }, JOKER[k].icon + inv[k]));
    add(tools, el('span', { class: 'spacer' }));
    const dodgeBtn = Gm.phase === 'grunts' && Gm.dodges > 0 && left > 1 ? el('button', { class: 'inv dodge', onclick: () => dodge(Sx) }, '↷ Später (' + Gm.dodges + ')') : null;
    add(tools, dodgeBtn);
    add(box,
      el('div', { class: 'hud' },
        el('div', { class: 'side' }, el('div', { class: 'nm' }, heroInfo.name, el('small', null, ' Lv ' + heroLevel(g.xp))), heroBar, armor),
        el('div', { class: 'vs' }, Gm.phase === 'boss' ? '👑' : 'VS'),
        el('div', { class: 'side r' }, el('div', { class: 'nm' }, foe.name), foeBar,
          el('div', { class: 'small lvl' }, Gm.phase === 'boss' ? 'Endgegner' : `Gegner ${Math.min(Sx.i + 1, Gm.start.length)} · noch ${Math.max(0, left - 1)}`))),
      el('div', { class: 'arena' }, heroEl, foeEl, fx, banner));
    refs = { box, heroEl, foeEl, fx, banner, heroBar, foeBar, armor, tools, dodgeBtn };
    if (foe.back) say('Er ist wieder da!', 'warn');
    if (Gm.bossIntro) { Gm.bossIntro = false; say('BOSS!' + (Gm.shield ? `\nRestzeit = Schild +${Gm.shield} %` : ''), 'boss', 2200); setTimeout(() => sfx('boss'), 50); }
    if (Gm.consolation) { Gm.consolation = false; say('Neuer Versuch! +1 💊', 'info', 1600); }
    // slide in once; drop the class afterwards, or the entry replays after every attack animation
    foeEl.classList.add('enter');
    foeEl.addEventListener('animationend', e => { if (e.animationName === 'enter') foeEl.classList.remove('enter'); });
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
    Gm.qStart = Date.now(); Gm.par = par(ctx.entry, ctx.q);
    if (ctx.study) { refs && refs.foeEl.classList.add('rest'); say('📖 Lernkarte – kein Kampf', 'info', 1400); if (refs && refs.dodgeBtn) refs.dodgeBtn.remove(); return; }
    if (refs && refs.tools) refs.tools.querySelectorAll('[title="' + JOKER.j5050.name + '"]').forEach(b => { b.disabled = ctx.entry.item.type !== 'choice' || Array.isArray(ctx.entry.item.answer); });
    Gm.open = true;
    if (!Gm.armorTotal) return;
    let last = Date.now();
    tick = setInterval(() => {
      // at most 1 s per tick: phones pause timers in the background, that time must not cost armour or health
      const now = Date.now(), dt = Math.min(now - last, 1000); last = now;
      if (!Gm.open || document.hidden || view !== 'practice') return;
      if (Gm.armorLeft > 0) { Gm.armorLeft = Math.max(0, Gm.armorLeft - dt); if (Gm.armorLeft === 0) { say('Rüstung weg – beeil dich!', 'warn', 1800); buzz(80); } }
      else {
        Gm.drain += dt;
        if (Gm.drain >= 3000) { Gm.drain -= 3000; Gm.hp = Math.max(1, Gm.hp - 2); float('-2%', 'hero', 'bad small'); }
      }
      updateBars(Sx);
    }, 250);
  }

  /** called with the result. Animates, updates health, returns { heroKo, bossWon } */
  function onAnswer(Sx, ctx, result, info) {
    const Gm = Sx.game; stopTick(); Gm.open = false;
    if (refs && refs.dodgeBtn) refs.dodgeBtn.remove(); // "Später" only while the question is open
    const secs = (Date.now() - Gm.qStart) / 1000, fast = secs <= Gm.par * 0.5, ok = secs <= Gm.par;
    const parts = info.parts || { hit: result === 'right' ? 1 : result === 'partial' ? 0.5 : 0, total: 1 };
    const frac = result === 'right' ? 1 : Math.max(0, Math.min(1, parts.hit / Math.max(1, parts.total)));
    const g = gs(), boss = Gm.phase === 'boss';
    const out = { heroKo: false, bossWon: false };
    const later = laterFn(Sx);
    const heroAttack = (big) => {
      const hf = refs && refs.heroEl && refs.heroEl._f;
      setFrame(refs && refs.heroEl, big && hf && hf.frames.special ? 'special' : 'attack');
      anim(refs && refs.heroEl, big ? 'jump' : 'lunge', 650);
      later(() => { burst('foe', big); setFrame(refs.foeEl, 'hurt'); anim(refs.foeEl, 'hit', 420); sfx(big ? 'big' : 'hit'); if (big) anim(refs.box, 'shake', 420); }, 230);
      later(() => setFrame(refs.heroEl, 'idle'), 700);
    };
    const foeAttack = () => {
      later(() => {
        setFrame(refs.foeEl, 'attack'); anim(refs.foeEl, 'lunge-l', 650);
        later(() => { burst('hero'); setFrame(refs.heroEl, 'hurt'); anim(refs.heroEl, 'hit', 420); sfx('hurt'); buzz(120); }, 230);
        later(() => { setFrame(refs.foeEl, 'idle'); if (Gm.hp > 0) setFrame(refs.heroEl, 'idle'); }, 700);
      }, frac > 0 ? 650 : 0);
    };
    if (frac > 0) {
      const big = result === 'right' && (fast || Gm.combo + 1 >= 3);
      heroAttack(big);
      if (result === 'right') {
        Gm.combo++; Gm.bestCombo = Math.max(Gm.bestCombo, Gm.combo);
        const move = MOVES[(Gm.combo - 1) % Math.min(g.moves, MOVES.length)];
        later(() => say(big ? '⚡ ' + move + '!' : (ok ? 'Volltreffer!' : 'Treffer!'), big ? 'special' : 'hit'), 250);
        const x = 10 + (fast ? 5 : 0); Gm.xp += x; g.xp += x; // banked at once, so closing the app keeps it
      } else later(() => say('Streifschlag!', 'hit'), 250);
    }
    if (boss) {
      const per = 100 / Math.max(1, Gm.bossQ.length);
      Gm.bossHp = Math.max(0, Gm.bossHp - per * frac);
      if (Gm.bossHp < 0.5) Gm.bossHp = 0;
      later(() => { refs.foeBar.firstChild.style.width = Gm.bossHp + '%'; }, 260);
      if (frac) float(`-${Math.round(per * frac)}%`, 'foe', 'hit');
    } else {
      later(() => { refs.foeBar.firstChild.style.width = Math.round(100 * (1 - frac)) + '%'; }, 260);
    }
    if (result !== 'right') {
      Gm.combo = 0; Gm.streak = 0;
      const dmg = result === 'partial' ? Math.round(HIT * 0.6) : HIT;
      let left = dmg;
      if (Gm.shield > 0) { const s = Math.min(Gm.shield, left); Gm.shield -= s; left -= s; }
      Gm.hp = Math.max(0, Gm.hp - left);
      foeAttack();
      const t0 = frac > 0 ? 650 : 0;
      later(() => { float(left ? `-${left}%` : 'Schild hält!', 'hero', 'bad'); updateBars(Sx); }, t0 + 260);
      if (Gm.hp <= 0) {
        out.heroKo = true; Gm.ko = true; g.kos++;
        later(() => { setFrame(refs.heroEl, 'ko'); refs.heroEl.classList.add('down'); say('K.O.!', 'ko', 4000); sfx('ko'); }, t0 + 600);
      } else if (!boss) later(() => say('Er kommt später wieder!', 'warn'), t0 + 700);
    } else {
      if (!boss) {
        delete Gm.foes[ctx.q.key];
        Gm.streak++;
        later(() => { setFrame(refs.foeEl, 'ko'); refs.foeEl.classList.add('down'); float('K.O.', 'foe', 'ko'); }, 520);
        if (Gm.streak % 3 === 0) {
          if (g.inv.medi < MAX_INV) { g.inv.medi++; later(() => { say('3 in Folge! +1 💊 Heilpaket', 'loot', 1500); sfx('loot'); }, 900); }
          else later(() => say('3 in Folge! (Tasche voll)', 'loot', 1300), 900);
        }
      } else Gm.streak++;
    }
    if (boss && Gm.bossHp <= 0 && !out.heroKo) { out.bossWon = true; winBoss(Sx, later); }
    // after a K.O. or the boss win the bag waits for the next level
    if ((out.heroKo || out.bossWon) && refs) refs.tools.querySelectorAll('button').forEach(b => { b.disabled = true; });
    later(() => updateBars(Sx), 300);
    saveProg();
    return out;
  }

  function winBoss(Sx, later) {
    const Gm = Sx.game, g = gs();
    Gm.won = true;
    later(() => { setFrame(refs.foeEl, 'ko'); refs.foeEl.classList.add('down'); say('BOSS BESIEGT!', 'loot', 3000); sfx('win'); }, 650);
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
    if (btn) { if (g.inv[k]) btn.textContent = (FOOD[k] || JOKER[k]).icon + g.inv[k]; else btn.remove(); }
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
      const f = fighter(h.id);
      const pic = f && src(f.frames.idle.src) ? el('img', { src: src(f.frames.idle.src), alt: '' }) : el('div', { class: 'emo' }, h.emoji);
      add(grid, el('button', { class: 'hero-card' + (g.hero === h.id ? ' sel' : ''), onclick: () => { g.hero = h.id; saveProg(); closeModal(); if (after) after(); } }, pic, el('b', null, h.name)));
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
    add(box, el('p', { class: 'small' }, `⭐ +${Gm.xp} Erfahrung · Held Level ${heroLevel(g.xp)} · beste Combo ${Gm.bestCombo}`));
    const open = pointsOpen();
    if (open > 0) add(box, el('p', { class: 'small muted' }, `Gesammelte Punkte: ${open} 🪙 – Mama oder Papa tragen sie ein.`));
    return box;
  }
  function koActions(Sx) {
    const Gm = Sx.game;
    const out = [primaryBtn('Nochmal von vorn', () => { restart(Sx); render(); })];
    if (Gm.kosHere >= 1) out.unshift(el('button', { onclick: () => { Sx.game = null; Sx.i++; render(); } }, 'Ruhig weiter'));
    return out;
  }
  function trophyCard() {
    const g = gs(), m = Object.entries(g.medals);
    const inv = Object.entries(g.inv).filter(([k, n]) => n > 0).map(([k, n]) => (FOOD[k] || JOKER[k]).icon + ' ' + n);
    return el('div', { class: 'card trophies' },
      el('div', { class: 'row' }, el('b', { class: 'spacer' }, '🏆 Trophäen'), el('span', { class: 'small muted' }, `Held Level ${heroLevel(g.xp)} · ${g.bosses} ${g.bosses === 1 ? 'Boss' : 'Bosse'}`)),
      m.length ? el('div', { class: 'medals' }, m.map(([n, c]) => el('span', { class: 'pill good' }, '🏅 ' + n + (c > 1 ? ' ×' + c : '')))) : el('p', { class: 'small muted' }, 'Besiege Bosse, um Medaillen zu sammeln.'),
      inv.length ? el('p', { class: 'small' }, 'Tasche: ' + inv.join('  ')) : null,
      el('p', { class: 'small muted' }, 'Spezialangriffe: ' + MOVES.slice(0, g.moves).join(', ')));
  }

  return { loadAssets, installAssets, removeAssets, hasAssets: () => !!A, assetInfo: () => A && A.m, gs, setup, restart, canBoss, toBoss, stage, onQuestion, onAnswer, stopTick, heroPicker, heroList, summaryBlock, koActions, trophyCard, pointsOpen, pointsToday, sfx, muted, heroLevel, MOVES };
})();
