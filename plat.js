/* Lernzeit 2.8 Lauf: the child-controlled platformer of the fight stage (notes/platformer-2026-12-19/spec.md).
   Between two questions the child runs, jumps, slides and stomps through a stretch to the next bad guy: at most 20 s,
   about 10 s for a good run and 15 s for a middle one. 1 s per 3 s left is the next question's bonus time, at most 3 s (game.js, 2.13);
   at 20 s he is whisked to the duel floor without a bonus. Forward only: there is no way to run back.
   game.js decides when (approach) and what (poof, run off, drops, the kept coin, the gate); this file draws the world,
   moves the hero by the child's controls and tells game.js when he arrives. It never books anything.
   It reads ST and RN.paint at call time; never Q, G, cur, prog or S. No random draws: a stretch comes from the seed.
   Time comes from the stage's frame loop (layer.draw), so a hidden app pauses everything.
   Units: tiles (1 = one tile), y up from the bottom of the world. */
'use strict';
const PF = (() => {
  /* ---------------------------------------------------------------- constants */
  const K = {
    RUN: 6, ACC_G: 35, ACC_A: 22, DEC_G: 40, TURN: 1.6, JUMP_V: 16.5, GRAV: 42, CUT_V: 6, FALL_MAX: 20, DIVE_V: 24,
    BOUNCE_V: 11, COYOTE: 0.1, BUFFER: 0.12, SLIDE_V: 7.5, SLIDE_T: 0.45, CRAWL: 2.4, WALK: 3.2,
    W: 0.7, H: 1.8, LOW: 0.9, STEP: 0.45, DEEP: -3, TIME: 20,
  };
  const SIZE = { hero: 2.0, minion: 1.9, guard: 2.2, boss: 3.0 };       // drawn heights in tiles
  const ROWS = 26, LEN = 36, DUEL = 10, LEAD = 8, RUNUP = 4, XS = 3.5, XF = 6.5, XL = 7.7, LO = 2, HI = 8, WATER = 0.6;
  const PLAY_TW = 9.5, PLAY_TH = 9, DUEL_TH = 3.8, FEET = 0.32, BLEND_MS = 350, TS = 48, START_H = 4;
  const EMP = 0, SOL = 1, ONE = 2, SU1 = 3, SD1 = 4, SU2A = 5, SU2B = 6, SD2A = 7, SD2B = 8, CRT = 9, BRG = 10;
  const SLOPES = [SU1, SD1, SU2A, SU2B, SD2A, SD2B];
  const isSlope = t => t >= SU1 && t <= SD2B;
  const own = Object.prototype.hasOwnProperty;

  /* ---------------------------------------------------------------- helpers (copies, so this file loads alone) */
  function hash(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; } return h; }
  function prng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const ISL = { Mathe: '#3E8E8A', Deutsch: '#4A78A8', Englisch: '#B5553C', Latein: '#C79A3B', Einmaleins: '#7A5BA6', Sachkunde: '#6E9A4B' };
  const HUES = ['#6E9A4B', '#8A6FA8', '#A8706E', '#4F8FA0', '#9A8A4E', '#6F7FA8', '#A0688C', '#5E9A82'];
  const colourOf = subj => (own.call(ISL, subj) && ISL[subj]) || HUES[hash(String(subj)) % HUES.length];
  const LANDMARK = { Latein: 'tempel', Mathe: 'kristall', Englisch: 'leuchtturm', Deutsch: 'baumhaus' };
  const landmarkOf = subj => (own.call(LANDMARK, subj) && LANDMARK[subj]) || 'bogen';
  /* the tile looks of the private world file (lernzeit-grafik-3-welt, "tiles"), one per island; without it the
     code-drawn grass-on-stone tiles. TINT: the hills behind a look */
  const LOOKS = ['grass', 'sand', 'ice', 'castle'];
  const LOOK = { Deutsch: 'grass', Mathe: 'ice', Englisch: 'sand', Latein: 'castle', Einmaleins: 'sand', Sachkunde: 'grass' };
  const lookOf = subj => (own.call(LOOK, subj) && LOOK[subj]) || 'grass';
  const TINT = { ice: '#d9ecfb', sand: '#f4e2b0', castle: '#d2c0ab' };
  const rgb = c => { const n = parseInt(String(c).replace('#', '').slice(0, 6), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const hex = a => '#' + a.map(x => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
  const mix = (c1, c2, k) => { const a = rgb(c1), b = rgb(c2); return hex(a.map((x, i) => x + (b[i] - x) * k)); };
  const clamp01 = k => k < 0 ? 0 : k > 1 ? 1 : k;
  const ease = k => k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
  const lerp = (a, b, k) => a + (b - a) * k;
  const rm = () => { try { return !!(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } };
  /** the surface height inside a slope tile at fx (0..1) */
  const slopeH = (t, fx) => t === SU1 ? fx : t === SD1 ? 1 - fx : t === SU2A ? fx / 2 : t === SU2B ? 0.5 + fx / 2 : t === SD2A ? 1 - fx / 2 : 0.5 - fx / 2;

  /* ---------------------------------------------------------------- the world: columns of tiles */
  function World() {
    const cols = new Map();
    const get = (x, y) => { if (y < 0 || y >= ROWS) return EMP; const c = cols.get(x); return c ? c[y] : EMP; };
    const set = (x, y, t) => { if (y < 0 || y >= ROWS) return; let c = cols.get(x); if (!c) cols.set(x, c = new Uint8Array(ROWS)); c[y] = t; };
    const fill = (x, h) => { const c = new Uint8Array(ROWS); for (let y = 0; y < h && y < ROWS; y++) c[y] = SOL; cols.set(x, c); return c; };
    return { cols, get, set, fill };
  }
  const solid = t => t === SOL || t === CRT;
  /** the highest surface at the point x that is at most yMax: { top, slope } (top -Infinity: none) */
  function surf(wd, x, yMax) {
    const c = Math.floor(x), fx = x - c;
    for (let y = Math.min(ROWS - 1, Math.floor(yMax + 1e-6)); y >= 0; y--) {
      const t = wd.get(c, y); if (t === EMP) continue;
      const sl = isSlope(t), top = sl ? y + slopeH(t, fx) : y + 1;
      if (top <= yMax + 1e-6) return { top, slope: sl };
    }
    return { top: -Infinity, slope: false };
  }
  /** the ground under a box of half width hw at x: a slope counts at the centre only (no dip at its foot) */
  function groundAt(wd, x, yMax, hw) {
    const c = surf(wd, x, yMax);
    if (c.slope) return c.top;
    let best = c.top;
    for (const p of [x - hw, x + hw]) { const s = surf(wd, p, yMax); if (!s.slope && s.top > best) best = s.top; }
    return best;
  }
  /** the first solid column the box [x ± hw] × [y0, y1] touches, or null */
  function boxHits(wd, x, hw, y0, y1) {
    for (let c = Math.floor(x - hw + 1e-6); c <= Math.floor(x + hw - 1e-6); c++)
      for (let y = Math.max(0, Math.floor(y0 + 1e-6)); y <= Math.floor(y1 - 1e-6); y++) if (solid(wd.get(c, y))) return c;
    return null;
  }

  /* ---------------------------------------------------------------- the stretch generator (pure, from the seed) */
  /** stretch i: columns from x0 on, starting at ground height h0. Returns the pieces' facts and the duel floor
      { x0, h, xs, xf, xl, end }. o: { gate, first } */
  function stretch(wd, seed, i, x0, h0, o) {
    o = o || {};
    const r = prng(((seed >>> 0) ^ hash('stretch' + i)) >>> 0);
    const out = { i, pits: [], gems: [], decor: [], kinds: [] };
    let x = x0, h = h0;
    const pick = list => list[Math.floor(r() * list.length) % list.length];
    // 2.12: a few rocks are dusty skulls and a few flowers old bones (by a hash of the spot: no extra random numbers, so
    // the stretch stays the same)
    const spooky = (kind, at) => kind === 'rock' && hash('sk' + seed + ':' + at) % 3 === 0 ? 'skull' : kind === 'flowers' && hash('bn' + seed + ':' + at) % 4 === 0 ? 'bones' : kind;
    const flat = (n, deco) => { for (let k = 0; k < n; k++) { wd.fill(x, h); if (deco && k > 0 && k < n - 1 && r() < 0.35) out.decor.push({ kind: spooky(pick(['tree', 'bush', 'bush', 'flowers', 'flowers', 'rock']), x), x: x + 0.5, y: h }); x++; } };
    const gem = (gx, gy) => out.gems.push({ x: gx, y: gy, got: false });
    const pit = (n, lipH) => { const p = { x0: x, x1: x + n, h: lipH, falls: 0, bridge: false }; for (let k = 0; k < n; k++) { wd.cols.set(x, new Uint8Array(ROWS)); x++; } out.pits.push(p); return p; };
    const slab = (sx, top, n) => { for (let k = 0; k < n; k++) wd.set(sx + k, top - 1, ONE); };
    const band = d => Math.max(LO, Math.min(HI, h + d));
    const P = {
      flat() { flat(3 + Math.floor(r() * 4), true); },
      step() { let d = pick([1, 2, -1, -2, -3]); if (band(d) === h) d = d > 0 ? -d : Math.min(2, -d); h = band(d); flat(2 + Math.floor(r() * 2), r() < 0.5); },
      slope() {
        const steep = r() < 0.5, up = h <= LO + 1 ? true : h >= HI - 1 ? false : r() < 0.5;
        const k = steep ? 2 + Math.floor(r() * 2) : 1 + Math.floor(r() * 2);
        const rise = up ? Math.min(k, HI - h) : Math.min(k, h - LO); if (rise <= 0) { flat(3, true); return; }
        for (let n = 0; n < rise; n++) {
          if (steep) { const c = wd.fill(x, up ? h : h - 1); c[up ? h : h - 1] = up ? SU1 : SD1; x++; }
          else { for (const t of up ? [SU2A, SU2B] : [SD2A, SD2B]) { const c = wd.fill(x, up ? h : h - 1); c[up ? h : h - 1] = t; x++; } }
          h += up ? 1 : -1;
        }
        flat(2, false);
      },
      gap() {
        const w = o.first ? 1 + Math.floor(r() * 2) : pick([1, 2, 2]);
        const d = w === 1 ? pick([0, 1, -1, -2]) : pick([0, -1, -2]);
        const lip = h; pit(w, lip); h = band(d); flat(2 + Math.floor(r() * 2), false);
      },
      stones() { // a pit with stepping-stone platforms
        const lip = h, two = !o.first && r() < 0.5;
        const p = pit(two ? 10 : 6, lip);
        slab(p.x0 + 2, lip + 1, 2); gem(p.x0 + 3, lip + 1.8);
        if (two) { slab(p.x0 + 6, lip + (r() < 0.5 ? 0 : 1), 2); gem(p.x0 + 7, lip + 2.6); }
        h = band(pick([0, 0, -1])); flat(2, false);
      },
      islands() { // floating islands over a wide pit
        const lip = h, two = r() < 0.5;
        const p = pit(two ? 12 : 7, lip);
        slab(p.x0 + 2, lip, 3); out.decor.push({ kind: 'under', x: p.x0 + 2, y: lip, n: 3 });
        gem(p.x0 + 3.5, lip + 1.2);
        if (two) { slab(p.x0 + 7, lip + 1, 3); out.decor.push({ kind: 'under', x: p.x0 + 7, y: lip + 1, n: 3 }); gem(p.x0 + 8.5, lip + 2.2); }
        flat(2, false);
      },
      upper() { // an optional route of floating platforms above the ground, with gems
        const s0 = x; flat(10, false);
        slab(s0 + 1, h + 2, 3); slab(s0 + 5, h + 4, 3);
        for (let k = 0; k < 3; k++) gem(s0 + 5.5 + k, h + 4.8);
        gem(s0 + 4.2, h + 3.6);
      },
      block() { // a raised block: jump on it or slide under it (gems inside)
        const s0 = x; flat(8, false);
        const n = 3 + Math.floor(r() * 2);
        for (let k = 0; k < n; k++) wd.set(s0 + 2 + k, h + 1, SOL);
        for (let k = 0; k < n; k++) gem(s0 + 2.5 + k, h + 0.45);
      },
      crates() {
        const s0 = x; flat(7, false);
        wd.set(s0 + 2, h, CRT);
        if (r() < 0.6) { wd.set(s0 + 4, h, CRT); wd.set(s0 + 4, h + 1, CRT); gem(s0 + 4.5, h + 2.8); }
      },
      stairs() {
        const up = h <= HI - 3 ? true : false, n = 3;
        for (let k = 0; k < n; k++) { h = band(up ? 1 : -1); flat(2, false); }
        flat(2, true);
        for (let k = 0; k < n; k++) { h = band(up ? -1 : 1); flat(2, false); }
      },
    };
    const W0 = { flat: 2, step: 2, slope: 2, gap: 2, stones: 1.4, islands: o.first ? 0 : 1, upper: 1.2, block: 1, crates: 1.2, stairs: 0.8 };
    const pitty = k => k === 'gap' || k === 'stones' || k === 'islands';
    let last = null;
    flat(RUNUP, true);
    while (x - x0 < LEN + RUNUP) {
      let tot = 0; const keys = Object.keys(W0).filter(k => k !== last && !(pitty(k) && pitty(last)));
      for (const k of keys) tot += W0[k];
      let u = r() * tot, k = keys[keys.length - 1];
      for (const kk of keys) { u -= W0[kk]; if (u < 0) { k = kk; break; } }
      P[k](); out.kinds.push(k); last = k;
    }
    if (pitty(last)) flat(2, false);
    const fx0 = x; flat(DUEL, false);
    const floor = { x0: fx0, h, xs: fx0 + XS, xf: fx0 + XF, xl: fx0 + XL, end: x };
    if (o.gate) { // the landmark behind the duel floor, then the world ends in a wall
      flat(LEAD, false); floor.mark = fx0 + XL + 2.8;
      for (let k = 0; k < 3; k++) { wd.fill(x, Math.min(ROWS - 2, h + 7)); x++; }
    }
    out.floor = floor; out.end = x; out.h = h;
    return out;
  }
  /** main-path check for the tests: the ground (a stack from the bottom, crates on it) or, over a pit, the lowest
      platform; every gap a jump makes (2 tiles; 1 tile up at most across a gap), every wall a jump clears (2 tiles) */
  function check(wd, x0, x1) {
    const errs = [];
    const topOf = x => {
      let y = 0; while (y < ROWS && (solid(wd.get(x, y)) || isSlope(wd.get(x, y)))) { if (isSlope(wd.get(x, y))) return y + slopeH(wd.get(x, y), 0.5); y++; }
      if (y > 0) return y;
      for (let k = 0; k < ROWS; k++) { const t = wd.get(x, k); if (t === ONE || t === BRG) return k + 1; }
      return -Infinity;
    };
    let x = x0, t0 = topOf(x0);
    while (x < x1) {
      let nx = x + 1, g = 0;
      while (nx < x1 && topOf(nx) === -Infinity) { g++; nx++; }
      const t1 = topOf(nx);
      if (t1 === -Infinity) break;
      if (g > 2) errs.push({ x, kind: 'wide', g });
      if (g > 0 && t1 - t0 > 1.01) errs.push({ x, kind: 'gap-up', g, d: t1 - t0 });
      if (!g && t1 - t0 > 2.01) errs.push({ x, kind: 'wall', d: t1 - t0 });
      x = nx; t0 = t1;
    }
    return errs;
  }

  /* ---------------------------------------------------------------- tile and decor art (code-drawn, cached) */
  const ART = {};
  const canvasOf = (w, h) => { if (typeof document === 'undefined') return null; const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  const rr = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  const STONES = [
    [[0.04, 0.06, 0.5, 0.42], [0.58, 0.04, 0.38, 0.44], [0.02, 0.54, 0.34, 0.42], [0.4, 0.52, 0.56, 0.44]],
    [[0.03, 0.04, 0.36, 0.4], [0.43, 0.06, 0.53, 0.38], [0.05, 0.48, 0.55, 0.48], [0.64, 0.48, 0.32, 0.46]],
  ];
  const C = { stone: '#8c929b', cob: '#a9afb7', cobLo: '#7c818a', line: '#666b74', side: '#5d626b',
    grass: '#5fb239', grassHi: '#93d95e', grassLo: '#3f8a2a', wood: '#b9773a', woodHi: '#d69552', woodLo: '#6e3f17' };
  function cobble(g, n, v) {
    g.fillStyle = C.stone; g.fillRect(0, 0, n, n);
    for (const [x, y, w, h] of STONES[v]) {
      rr(g, x * n, y * n, w * n, h * n, n * 0.1); g.fillStyle = C.cob; g.fill();
      g.lineWidth = Math.max(1, n * 0.03); g.strokeStyle = C.line; g.stroke();
      g.fillStyle = 'rgba(255,255,255,.18)'; rr(g, (x + 0.04) * n, (y + 0.04) * n, w * n * 0.55, h * n * 0.28, n * 0.05); g.fill();
    }
  }
  /** grass band along y(u) (u 0..1 across the tile, in tile shares), with a wavy lower edge */
  function grassBand(g, n, yAt, l, r) {
    const steps = 12, T = 0.3;
    g.beginPath(); g.moveTo(0, yAt(0) * n);
    for (let k = 1; k <= steps; k++) g.lineTo(k / steps * n, yAt(k / steps) * n);
    for (let k = steps; k >= 0; k--) { const u = k / steps, wob = 0.035 * Math.sin(u * Math.PI * 4 + 0.6) + (k === 4 || k === 9 ? 0.07 : 0); g.lineTo(u * n, (yAt(u) + T + wob) * n); }
    g.closePath(); g.fillStyle = C.grass; g.fill(); g.lineWidth = Math.max(1, n * 0.035); g.strokeStyle = C.grassLo; g.stroke();
    g.beginPath(); g.moveTo(0, (yAt(0) + 0.02) * n);
    for (let k = 1; k <= steps; k++) g.lineTo(k / steps * n, (yAt(k / steps) + 0.02) * n);
    g.lineWidth = n * 0.07; g.strokeStyle = C.grassHi; g.stroke();
    if (l) { g.fillStyle = C.grass; g.beginPath(); g.arc(n * 0.08, (yAt(0) + 0.16) * n, n * 0.16, Math.PI * 0.5, Math.PI * 1.5); g.fill(); }
    if (r) { g.fillStyle = C.grass; g.beginPath(); g.arc(n * 0.92, (yAt(1) + 0.16) * n, n * 0.16, -Math.PI * 0.5, Math.PI * 0.5); g.fill(); }
  }
  const sideEdge = (g, n, l, r) => { g.fillStyle = C.side; if (l) g.fillRect(0, 0, n * 0.07, n); if (r) g.fillRect(n * 0.93, 0, n * 0.07, n); };
  /** the tile atlas: one row of TS-sized cells */
  const TILE = ['fillA', 'fillB', 'top', 'topL', 'topR', 'topLR', 'edgeL', 'edgeR', 'edgeLR', 'slabM', 'slabL', 'slabR', 'slab1',
    'su1', 'sd1', 'su2a', 'su2b', 'sd2a', 'sd2b', 'crate', 'plank'];
  const TI = Object.fromEntries(TILE.map((k, i) => [k, i]));
  function atlas() {
    if (ART.tiles) return ART.tiles;
    const n = TS, cv = canvasOf(n * TILE.length, n); if (!cv) return null;
    const g = cv.getContext('2d');
    TILE.forEach((k, i) => {
      g.save(); g.translate(i * n, 0); g.beginPath(); g.rect(0, 0, n, n); g.clip();
      const flat = () => 0;
      if (k === 'fillA' || k === 'fillB') cobble(g, n, k === 'fillA' ? 0 : 1);
      else if (k.startsWith('top')) { cobble(g, n, i % 2); sideEdge(g, n, /L/.test(k), /R$|LR/.test(k)); grassBand(g, n, flat, /L/.test(k), /R$|LR/.test(k)); }
      else if (k.startsWith('edge')) { cobble(g, n, i % 2); sideEdge(g, n, /L/.test(k), /R$|LR/.test(k)); }
      else if (k.startsWith('slab')) {
        const l = k === 'slabL' || k === 'slab1', r = k === 'slabR' || k === 'slab1';
        g.save(); g.beginPath(); g.moveTo(l ? n * 0.12 : 0, 0); g.lineTo(r ? n * 0.88 : n, 0);
        g.lineTo(r ? n * 0.8 : n, n * 0.62); g.quadraticCurveTo(n * 0.5, n * (l || r ? 0.78 : 0.7), l ? n * 0.2 : 0, n * 0.62); g.closePath(); g.clip();
        cobble(g, n, 1); g.restore();
        grassBand(g, n, flat, l, r);
      } else if (k === 'crate') {
        g.fillStyle = C.wood; rr(g, n * 0.04, n * 0.04, n * 0.92, n * 0.92, n * 0.06); g.fill();
        g.lineWidth = n * 0.06; g.strokeStyle = C.woodLo; g.stroke();
        g.strokeStyle = C.woodHi; g.lineWidth = n * 0.05; g.beginPath(); for (const y of [0.33, 0.66]) { g.moveTo(n * 0.1, y * n); g.lineTo(n * 0.9, y * n); } g.stroke();
        g.strokeStyle = C.woodLo; g.lineWidth = n * 0.08; g.beginPath(); g.moveTo(n * 0.12, n * 0.12); g.lineTo(n * 0.88, n * 0.88); g.stroke();
      } else if (k === 'plank') {
        g.fillStyle = C.wood; g.fillRect(0, n * 0.02, n, n * 0.22); g.strokeStyle = C.woodLo; g.lineWidth = n * 0.04; g.strokeRect(0, n * 0.02, n, n * 0.22);
        g.beginPath(); g.moveTo(n * 0.5, n * 0.02); g.lineTo(n * 0.5, n * 0.24); g.stroke();
      } else { // slopes: stone under the line, grass along it
        const t = { su1: SU1, sd1: SD1, su2a: SU2A, su2b: SU2B, sd2a: SD2A, sd2b: SD2B }[k];
        const yAt = u => 1 - slopeH(t, u);
        g.save(); g.beginPath(); g.moveTo(0, yAt(0) * n); g.lineTo(n, yAt(1) * n); g.lineTo(n, n); g.lineTo(0, n); g.closePath(); g.clip(); cobble(g, n, i % 2); g.restore();
        grassBand(g, n, yAt, false, false);
      }
      g.restore();
    });
    return (ART.tiles = cv);
  }
  /** decor sprites (in tiles: w wide, h tall, drawn from the bottom centre) */
  const DECOR = { tree: [2.2, 3.2], bush: [1.6, 0.9], flowers: [0.9, 0.5], rock: [1, 0.55], skull: [0.62, 0.52], bones: [1.0, 0.34] };
  function decorArt(kind) {
    if (ART[kind] !== undefined) return ART[kind];
    const d = DECOR[kind]; if (!d) return null;
    const cv = canvasOf(Math.ceil(d[0] * TS), Math.ceil(d[1] * TS)); if (!cv) return (ART[kind] = null);
    const g = cv.getContext('2d'), w = cv.width, h = cv.height;
    if (kind === 'tree') {
      g.fillStyle = '#7a4a22'; g.fillRect(w * 0.44, h * 0.5, w * 0.12, h * 0.5);
      g.strokeStyle = '#4a2b12'; g.lineWidth = 2; g.strokeRect(w * 0.44, h * 0.5, w * 0.12, h * 0.5);
      for (const [cx, cy, r, c] of [[0.5, 0.42, 0.36, '#3f8f37'], [0.3, 0.38, 0.22, '#4fa443'], [0.68, 0.34, 0.24, '#4fa443'], [0.5, 0.2, 0.26, '#5bb64e'], [0.4, 0.3, 0.12, '#7ccc66']]) {
        g.fillStyle = c; g.beginPath(); g.arc(cx * w, cy * h, r * w, 0, Math.PI * 2); g.fill();
      }
    } else if (kind === 'bush') {
      for (const [cx, cy, r, c] of [[0.3, 0.6, 0.28, '#3f8f37'], [0.6, 0.5, 0.34, '#4fa443'], [0.8, 0.68, 0.2, '#3f8f37'], [0.5, 0.42, 0.16, '#7ccc66']]) {
        g.fillStyle = c; g.beginPath(); g.arc(cx * w, cy * h, r * w * 0.6, 0, Math.PI * 2); g.fill();
      }
    } else if (kind === 'flowers') {
      g.strokeStyle = '#3f8a2a'; g.lineWidth = 2;
      for (const [u, c] of [[0.2, '#ff6fae'], [0.5, '#ffd43b'], [0.8, '#ff8a3d']]) {
        g.beginPath(); g.moveTo(u * w, h); g.lineTo(u * w, h * 0.4); g.stroke();
        g.fillStyle = c; g.beginPath(); g.arc(u * w, h * 0.35, w * 0.09, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#fff3bf'; g.beginPath(); g.arc(u * w, h * 0.35, w * 0.035, 0, Math.PI * 2); g.fill();
      }
    } else if (kind === 'rock') {
      g.fillStyle = '#9aa0a8'; g.strokeStyle = '#666b74'; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, h); g.quadraticCurveTo(w * 0.1, h * 0.2, w * 0.5, h * 0.1); g.quadraticCurveTo(w * 0.95, h * 0.2, w, h); g.closePath(); g.fill(); g.stroke();
    } else if (kind === 'skull') { // 2.12: a dusty skull by the path (decoration only)
      const ink = '#6f6553'; g.lineWidth = Math.max(1.5, w * 0.05); g.strokeStyle = ink; g.fillStyle = '#e9e2cf';
      g.beginPath(); g.ellipse(w * 0.5, h * 0.42, w * 0.4, h * 0.38, 0, 0, Math.PI * 2); g.fill(); g.stroke();
      g.beginPath(); g.rect(w * 0.3, h * 0.66, w * 0.4, h * 0.3); g.fill(); g.stroke();
      g.fillStyle = '#c9bfa6'; g.beginPath(); g.ellipse(w * 0.62, h * 0.24, w * 0.14, h * 0.08, 0.3, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#3a332a';
      for (const ex of [0.34, 0.66]) { g.beginPath(); g.ellipse(w * ex, h * 0.48, w * 0.1, h * 0.12, 0, 0, Math.PI * 2); g.fill(); }
      g.beginPath(); g.moveTo(w * 0.5, h * 0.6); g.lineTo(w * 0.45, h * 0.7); g.lineTo(w * 0.55, h * 0.7); g.closePath(); g.fill();
      g.lineWidth = Math.max(1, w * 0.03);
      for (const tx of [0.4, 0.5, 0.6]) { g.beginPath(); g.moveTo(w * tx, h * 0.72); g.lineTo(w * tx, h * 0.94); g.stroke(); }
    } else if (kind === 'bones') { // 2.12: two old bones in the grass
      const bone = (cx, cy, len, ang, bw) => {
        g.save(); g.translate(cx, cy); g.rotate(ang); g.fillStyle = '#e9e2cf'; g.strokeStyle = '#6f6553'; g.lineWidth = Math.max(1.2, bw * 0.18);
        g.beginPath(); g.rect(-len / 2, -bw * 0.22, len, bw * 0.44); g.fill(); g.stroke();
        for (const sx of [-len / 2, len / 2]) for (const sy of [-bw * 0.25, bw * 0.25]) { g.beginPath(); g.arc(sx, sy, bw * 0.4, 0, Math.PI * 2); g.fill(); g.stroke(); }
        g.fillRect(-len / 2, -bw * 0.2, len, bw * 0.4); g.restore();
      };
      bone(w * 0.42, h * 0.62, w * 0.62, -0.18, h * 0.42); bone(w * 0.6, h * 0.7, w * 0.5, 0.32, h * 0.38);
    }
    return (ART[kind] = cv);
  }

  /* ---------------------------------------------------------------- the island's tile look (private graphics) */
  const imageOf = url => {
    if (!url) return null;
    if (typeof ST !== 'undefined' && ST && typeof ST.image === 'function') return ST.image(url);
    if (typeof Image === 'undefined') return null;
    const im = new Image(); im.src = url; return im;
  };
  /** o.tiles: the world file's "tiles" ({ look: { atlas, cell, cells, decor: { kind: [{ src, h }] } } }), o.src(path) gives
      its URL. Returns { name, img, cell, at: { cellName: index }, decor: { kind: [{ img, h }] } } or null (code tiles) */
  function lookFrom(o, subj) {
    try {
      const all = o.tiles; if (!all || typeof all !== 'object' || typeof o.src !== 'function') return null;
      const name = (api.dev && api.dev.look) || lookOf(subj), m = own.call(all, name) ? all[name] : null;
      if (!m || typeof m.atlas !== 'string' || !Array.isArray(m.cells)) return null;
      const img = imageOf(o.src(m.atlas)); if (!img) return null;
      const decor = {};
      for (const k of Object.keys(m.decor || {})) {
        const vs = Array.isArray(m.decor[k]) ? m.decor[k] : [];
        decor[k] = vs.map(d => ({ img: d && typeof d.src === 'string' ? imageOf(o.src(d.src)) : null, h: Math.max(0.2, Math.min(6, +(d && d.h) || 1)) })).filter(d => d.img);
      }
      return { name, img, cell: +m.cell || 128, at: Object.fromEntries(m.cells.map((k, i) => [String(k), i])), decor };
    } catch (e) { return null; }
  }

  /** 2.13 the world file's picture props for Lauf ("props": { "lauf": [{ src, w, h (px), ht (height in tiles), looks? }] }):
      the pictures without "looks" and those that list this look; each loads when it first shows. Null without any */
  function propsFrom(o, subj) {
    try {
      const all = o.props; if (!all || typeof all !== 'object' || typeof o.src !== 'function') return null;
      const name = (api.dev && api.dev.look) || lookOf(subj);
      const vs = (own.call(all, 'lauf') && Array.isArray(all.lauf) ? all.lauf : [])
        .filter(p => p && typeof p.src === 'string' && +p.w > 0 && +p.h > 0 && (!Array.isArray(p.looks) || p.looks.includes(name)));
      return vs.length ? vs.map(p => ({ src: p.src, ar: p.w / p.h, h: Math.max(0.4, Math.min(2.2, +p.ht || 1)), img: null })) : null;
    } catch (e) { return null; }
  }

  /* ---------------------------------------------------------------- the course of one stage */
  const INNER = new WeakMap();
  /** o: { seed, subj, kind, host (the stage element), sound(k) } with k 'hop' 'slide' 'dive' 'stomp' 'splash' 'bridge'
      'gem' 'coin' 'chest' 'piece' 'loot'; float(text, xShare, yShare, colour) for the pickup texts (game.js: ST.float).
      Pass course.layer to ST.mount. */
  function course(o) {
    o = o || {};
    const seed = o.seed >>> 0, subj = String(o.subj == null ? '' : o.subj), col = colourOf(subj), host = o.host || null;
    const tone = k => { try { if (o.sound) o.sound(k); } catch (e) { /* a sound never stops the course */ } };
    const look = lookFrom(o, subj);
    const PP = propsFrom(o, subj); // 2.13 picture props (decoration only), or null
    const lookOk = () => !!(look && look.img.complete && look.img.naturalWidth > 0);
    const wd = World();
    const st = {
      clock: 0, last: null, W: 0, Hh: 0, mode: 'duel', cam: { cx: 0, by: 0, s: 40 }, blend: null, init: false,
      floor: { x0: -2, h: START_H, xs: -2 + XS, xf: -2 + XF, xl: -2 + XL, end: -2 + DUEL },
      next: -2 + DUEL, left: -12, pits: [], gems: [], decor: [], pick: [], fx: [], anims: [], gate: null, sign: null,
      gemsRun: 0, foe: null, sleeper: null, run: null, hint: null, safe: { x: -2 + XS, y: START_H }, heroAnim: null, duelH: 0, playH: 0,
      dizzyT: 0, finale: null, runT: 0, bonus: 0, over: false,
    };
    for (let x = -16; x < st.next; x++) wd.fill(x, START_H);
    const hero = { x: -2 + XS, y: START_H, vx: 0, vy: 0, ground: true, dir: 1, coyote: 0, buffer: 0, slideT: 0, low: false, dive: false, jumping: false, airFrom: -2 + XS, blink: 0 };
    const inp = { l: false, r: false, j: false, d: false, jp: 0, dp: 0, keys: new Set() };
    const mine = () => { const s = typeof ST !== 'undefined' && ST && typeof ST.scene === 'function' ? ST.scene() : null; return s && s.layer === c.layer ? s : null; };

    /* -------------------------------------------- controls: the pad and the keys */
    const pad = typeof document !== 'undefined' ? buildPad() : null;
    if (pad && host) host.appendChild(pad);
    function buildPad() {
      const mk = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
      const svg = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="currentColor"/></svg>`;
      const p = mk('div', 'pad'); p.hidden = true;
      const lr = mk('div', 'pz lr'); lr.setAttribute('aria-hidden', 'true');
      const R = mk('span', 'pr'); R.innerHTML = svg('M8 4 L18 12 L8 20 Z'); // forward only: no way back (no playing around on the way)
      lr.append(R);
      const act = mk('div', 'pz act');
      const dv = mk('button', 'pb dive'), jp = mk('button', 'pb jump');
      dv.type = jp.type = 'button'; dv.setAttribute('aria-label', 'Rutschen oder stampfen'); jp.setAttribute('aria-label', 'Springen');
      dv.innerHTML = svg('M4 8 L12 18 L20 8 Z'); jp.innerHTML = svg('M4 16 L12 6 L20 16 Z');
      act.append(dv, jp); p.append(lr, act);
      const ptr = new Map(); // pointerId -> 'r' (every finger on the run button)
      const zone = () => 'r';
      const lrSync = () => { inp.l = false; inp.r = ptr.size > 0; R.classList.toggle('on', inp.r); };
      lr.addEventListener('pointerdown', e => { e.preventDefault(); try { lr.setPointerCapture(e.pointerId); } catch (x) { /* old browser */ } ptr.set(e.pointerId, zone(e)); lrSync(); });
      lr.addEventListener('pointermove', e => { if (ptr.has(e.pointerId)) { ptr.set(e.pointerId, zone(e)); lrSync(); } });
      for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) lr.addEventListener(ev, e => { ptr.delete(e.pointerId); lrSync(); });
      const sets = []; // every button's fingers, emptied by clear() (a lost pointerup must not leave a button held)
      const btn = (b, key) => {
        const ids = new Set(); sets.push(ids);
        b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch (x) { /* old browser */ } if (!ids.size) { inp[key] = true; inp[key + 'p']++; } ids.add(e.pointerId); b.classList.add('on'); });
        for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, e => { ids.delete(e.pointerId); if (!ids.size) { inp[key] = false; b.classList.remove('on'); } });
      };
      btn(jp, 'j'); btn(dv, 'd');
      p.addEventListener('contextmenu', e => e.preventDefault());
      p.clear = () => { ptr.clear(); for (const x of sets) x.clear(); lrSync(); inp.j = inp.d = false; inp.jp = inp.dp = 0; jp.classList.remove('on'); dv.classList.remove('on'); };
      return p;
    }
    const KEYS = { ArrowRight: 'r', KeyD: 'r', ArrowUp: 'j', KeyW: 'j', Space: 'j', ArrowDown: 'd', KeyS: 'd' }; // no key runs back
    let keysOn = false;
    function onKey(e) {
      if (!mine()) { keysOff(); return; }
      const k = KEYS[e.code]; if (!k || (st.mode !== 'play' && st.mode !== 'toPlay')) return; // a key pressed while the stage grows counts (held keys send no new keydown)
      if (e.target && e.target.matches && e.target.matches('input, textarea')) return;
      e.preventDefault();
      const down = e.type === 'keydown';
      if (down && e.repeat) return;
      if (k === 'j' || k === 'd') { if (down && !inp[k]) inp[k + 'p']++; inp[k] = down; }
      else { if (down) inp.keys.add(e.code); else inp.keys.delete(e.code); inp.l = false; inp.r = inp.keys.size > 0; }
    }
    const onBlur = () => clearInput();
    const onVis = () => { if (document.hidden) clearInput(); }; // the app went to the background: no button stays held
    function keysOnNow() { if (keysOn || typeof window === 'undefined') return; keysOn = true; window.addEventListener('keydown', onKey); window.addEventListener('keyup', onKey); window.addEventListener('blur', onBlur); window.addEventListener('resize', onResize); if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVis); }
    function keysOff() { if (!keysOn) return; keysOn = false; window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKey); window.removeEventListener('blur', onBlur); window.removeEventListener('resize', onResize); if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVis); }
    function clearInput() { inp.l = inp.r = inp.j = inp.d = false; inp.jp = inp.dp = 0; inp.keys.clear(); if (pad && pad.clear) pad.clear(); }
    function onResize() { if (!mine()) { keysOff(); return; } if (st.mode === 'play') st.resized = true; }

    /* -------------------------------------------- sizes and the camera */
    /** the stage height for a stretch: the screen below the stage's top, at most 1.8 widths */
    function playHeight() {
      if (!host || typeof window === 'undefined') return st.Hh;
      const top = Math.max(0, host.getBoundingClientRect().top);
      return Math.max(st.duelH || 0, Math.min(window.innerHeight - top - 6, st.W * 1.8));
    }
    /** the fight size (the CSS one): measured with the growth taken off for a moment */
    function duelHeight() {
      if (!host) return st.Hh;
      const had = host.classList.contains('grow'), hs = host.style.height;
      host.classList.remove('grow'); host.style.height = '';
      const h = host.getBoundingClientRect().height;
      if (had) host.classList.add('grow'); host.style.height = hs;
      return h || st.Hh;
    }
    const duelCam = H => { const f = st.floor, s = H / DUEL_TH; return { cx: f.x0 + (XS + XL) / 2, by: f.h - 0.16 * H / s, s }; };
    const playS = H => Math.min(st.W / PLAY_TW, H / PLAY_TH);
    const playCam = H => { const s = playS(H); return { cx: hero.x + 0.15 * st.W / s, by: hero.y - FEET * H / s, s }; };
    const camOk = () => st.init && st.cam.s > 0 && isFinite(st.cam.s) && isFinite(st.cam.cx) && isFinite(st.cam.by);
    const sx = x => st.W / 2 + (x - st.cam.cx) * st.cam.s;
    const sy = y => st.Hh - (y - st.cam.by) * st.cam.s;
    const share = x => sx(x) / st.W;
    const worldX = share0 => st.cam.cx + (share0 * st.W - st.W / 2) / st.cam.s;

    /* -------------------------------------------- the hero's physics (one sub-step) */
    const HW = K.W / 2;
    const room = h => boxHits(wd, hero.x, HW - 0.02, hero.y + 0.02, hero.y + h) == null;
    /** sideways: only the column the leading edge moves into blocks (never one he already overlaps behind him) */
    function moveX(dx) {
      if (!dx) return;
      const top = hero.y + (hero.low ? K.LOW : K.H), y0 = hero.y + (hero.ground ? K.STEP : 0.02);
      let nx = hero.x + dx;
      if (nx < st.left + HW) { nx = st.left + HW; hero.vx = Math.max(0, hero.vx); }
      const c = dx > 0 ? Math.floor(nx + HW - 1e-6) : Math.floor(nx - HW + 1e-6);
      for (let y = Math.max(0, Math.floor(y0 + 1e-6)); y <= Math.floor(top - 1e-6); y++) {
        if (!solid(wd.get(c, y))) continue;
        const edge = dx > 0 ? c - HW - 1e-4 : c + 1 + HW + 1e-4;
        nx = dx > 0 ? Math.max(Math.min(nx, edge), Math.min(hero.x, nx)) : Math.min(Math.max(nx, edge), Math.max(hero.x, nx));
        hero.vx = 0; break;
      }
      hero.x = nx;
    }
    function moveY(dt) {
      const hw = HW - 0.04, h = hero.low ? K.LOW : K.H;
      if (hero.ground && hero.vy <= 0) {
        const g = groundAt(wd, hero.x, hero.y + K.STEP, hw);
        if (g > -Infinity && g >= hero.y - (0.3 + Math.abs(hero.vx) * dt)) { hero.y = g; hero.vy = 0; return; }
        hero.ground = false; hero.coyote = K.COYOTE; hero.airFrom = hero.x;
      }
      hero.vy = Math.max(hero.vy - K.GRAV * dt, -(hero.dive ? K.DIVE_V : K.FALL_MAX));
      let ny = hero.y + hero.vy * dt;
      if (hero.vy > 0) { // the head under a solid tile
        const top = hero.y + h, ntop = ny + h; let lim = Infinity;
        for (let c = Math.floor(hero.x - hw + 1e-6); c <= Math.floor(hero.x + hw - 1e-6); c++)
          for (let y = Math.floor(top - 1e-6); y <= Math.floor(ntop); y++) if (y >= top - 1e-3 && solid(wd.get(c, y))) lim = Math.min(lim, y);
        if (ntop > lim) { ny = lim - h; hero.vy = 0; }
      } else {
        const g = groundAt(wd, hero.x, hero.y + 1e-4, hw);
        if (ny <= g) { ny = g; hero.ground = true; hero.vy = 0; hero.dive = false; hero.jumping = false; }
      }
      hero.y = ny;
    }
    /** ctl: { l, r, j, d, jp, dp, max } (the child's input, or the walk to the duel spot) */
    function stepHero(dt, ctl) {
      const want = (ctl.r ? 1 : 0) - (ctl.l ? 1 : 0);
      if (ctl.jp) { hero.buffer = K.BUFFER; ctl.jp = 0; } else hero.buffer = Math.max(0, hero.buffer - dt);
      const dPress = ctl.dp > 0; ctl.dp = 0;
      if (!hero.ground) hero.coyote = Math.max(0, hero.coyote - dt);
      if (hero.ground) {
        if (dPress && Math.abs(hero.vx) > 2.5 && hero.slideT <= 0) { hero.slideT = K.SLIDE_T; hero.vx = Math.sign(hero.vx) * K.SLIDE_V; tone('slide'); }
        hero.low = hero.slideT > 0 || !!ctl.d || !room(K.H);
      } else {
        if (dPress && !hero.dive) { hero.dive = true; hero.vy = Math.min(hero.vy, -K.DIVE_V * 0.7); hero.jumping = false; tone('dive'); }
        if (hero.low && room(K.H)) hero.low = false;
      }
      if (hero.buffer > 0 && (hero.ground || hero.coyote > 0) && room(K.H)) {
        hero.vy = K.JUMP_V; hero.ground = false; hero.coyote = 0; hero.buffer = 0; hero.slideT = 0; hero.low = false; hero.jumping = true; hero.airFrom = hero.x;
        st.heroAnim = null; tone('hop');
      }
      if (!ctl.j && hero.jumping && hero.vy > K.CUT_V) hero.vy = K.CUT_V;
      if (hero.vy <= 0) hero.jumping = false;
      if (hero.slideT > 0) {
        hero.slideT -= dt; const sg = Math.sign(hero.vx) || hero.dir;
        hero.vx = sg * Math.max(K.RUN * 0.6, Math.abs(hero.vx) - 6 * dt);
      } else {
        const max = ctl.max || (hero.low && hero.ground ? K.CRAWL : K.RUN), target = want * max;
        let acc = hero.ground ? (want ? K.ACC_G : K.DEC_G) : K.ACC_A;
        if (want && Math.sign(hero.vx) === -want) acc *= K.TURN;
        hero.vx += Math.max(-acc * dt, Math.min(acc * dt, target - hero.vx));
        if (want) hero.dir = want;
      }
      moveX(hero.vx * dt);
      moveY(dt);
    }
    /** a fall into the water: a splash, back on the last safe ground; the third fall into one pit lays a bridge */
    function fall() {
      st.fx.push({ kind: 'splash', x: hero.x, y: WATER, t0: st.clock, dur: 650 });
      tone('splash');
      const p = st.pits.find(q => hero.x >= q.x0 - 1.5 && hero.x <= q.x1 + 1.5) || st.pits.find(q => hero.airFrom >= q.x0 - 2 && hero.airFrom <= q.x1);
      if (p && !p.bridge && ++p.falls >= 3) {
        p.bridge = true;
        for (let x = p.x0; x < p.x1; x++) { if (wd.get(x, p.h - 1) === EMP) wd.set(x, p.h - 1, BRG); st.fx.push({ kind: 'spark', x: x + 0.5, y: p.h + 0.2, t0: st.clock + (x - p.x0) * 60, dur: 420 }); }
        tone('bridge');
      }
      Object.assign(hero, { x: st.safe.x, y: st.safe.y, vx: 0, vy: 0, ground: true, low: false, slideT: 0, dive: false, jumping: false, blink: 900 });
      st.heroAnim = null;
    }
    /** a safe spot: flat ground a tile to both sides (never a bridge, a platform or a crate) */
    function noteSafe() {
      if (!hero.ground || hero.low) return;
      const t = wd.get(Math.floor(hero.x), Math.round(hero.y) - 1);
      if (t !== SOL || Math.abs(hero.y - Math.round(hero.y)) > 1e-3) return;
      const L = groundAt(wd, hero.x - 0.9, hero.y + 0.1, 0.3), R = groundAt(wd, hero.x + 0.9, hero.y + 0.1, 0.3);
      if (Math.abs(L - hero.y) < 1e-3 && Math.abs(R - hero.y) < 1e-3) st.safe = { x: hero.x, y: hero.y };
    }
    /** a dev helper: holds right, jumps at gaps and walls, slides under blocks (PF.dev.auto) */
    function autoCtl() {
      const a = { r: true, l: false, j: false, d: false, jp: 0, dp: 0 };
      const ahead = hero.x + 0.9 + Math.max(0, hero.vx) * 0.12, gNow = hero.y;
      const gA = groundAt(wd, ahead, hero.y + K.STEP, 0.05);
      const wall = boxHits(wd, ahead, 0.1, hero.y + K.STEP, hero.y + K.H) != null;
      const low = boxHits(wd, ahead + 0.4, 0.1, hero.y + K.LOW + 0.05, hero.y + K.H) != null && boxHits(wd, ahead + 0.4, 0.1, hero.y + 0.05, hero.y + K.LOW) == null;
      if (hero.ground && (gA < gNow - 2.5 || wall) && !low) { a.j = true; a.jp = 1; }
      if (!hero.ground && hero.vy > 0) a.j = true;
      if (hero.ground && low) { a.d = true; if (!hero.low) a.dp = 1; }
      return a;
    }

    /* -------------------------------------------- the frame */
    function tick(t, W, Hh, sc) {
      let dt = st.last == null ? 0 : Math.min(100, Math.max(0, t - st.last)); st.last = t;
      if (typeof document !== 'undefined' && document.hidden) dt = 0;
      if (W >= 40 && Hh >= 20) { st.W = W; st.Hh = Hh; }
      st.clock += dt; st.still = rm(); // reduced motion: still water, no bobbing (asked once per frame)
      const secs = dt / 1000;
      // set the camera up only once the stage has a real size: a 0 px first frame gave a zoom of 0 and an endless tile loop
      if (!st.init && sc && st.Hh >= 20) { st.init = true; st.duelH = st.Hh; st.cam = duelCam(st.Hh); sc.hero.home = sc.hero.x = share(st.floor.xs); }
      const m = st.mode;
      if (m === 'play' || m === 'arrive') {
        const n = Math.max(1, Math.ceil(secs / (1 / 120))), h = secs / n;
        let ctl;
        if (m === 'play') { ctl = api.dev.auto ? autoCtl() : inp; ctl.l = false; st.runT += dt; }
        else {
          const d = st.floor.xs - hero.x;
          if (!hero.ground) ctl = { jp: 0, dp: 0 };
          else if (Math.abs(d) > 0.08) ctl = { r: d > 0, l: d < 0, jp: 0, dp: 0, max: K.WALK };
          else { hero.vx = 0; hero.x = st.floor.xs; hero.dir = 1; ctl = null; toDuel(); }
        }
        if (ctl) for (let k = 0; k < n; k++) {
          const py = hero.y; stepHero(h, ctl); if (st.mode === 'play') foeTouch(py); if (hero.y < K.DEEP) { fall(); break; }
          // walking to his spot: stop inside the frame once he is there (a whole slow frame at walking speed is wider
          // than the stop window: at a steady 10-15 fps he overshot, turned and jiggled until the 35 s net)
          if (m === 'arrive' && hero.ground && Math.abs(st.floor.xs - hero.x) <= 0.08) break;
        }
        if (st.mode === 'play' && hero.ground && hero.x >= st.floor.xs - 0.6) arrive(false);
        if (st.mode === 'play' && st.runT >= K.TIME * 1000) timeUp();
        if (hero.blink > 0) hero.blink = Math.max(0, hero.blink - dt);
        noteSafe();
        collect();
      }
      if (st.resized && st.mode === 'play') { st.resized = false; st.playH = playHeight(); if (host) host.style.height = st.playH + 'px'; }
      camera(dt);
      if (sc) actors(sc);
      for (const a of st.anims) {
        const k = clamp01((st.clock - a.t0) / a.dur), f = a.a;
        if (a.kind === 'poof') { if (k >= 0.25 && !a.smoked) { a.smoked = true; smoke(a.x, a.y); } f.alpha = k < 0.3 ? 1 : Math.max(0, 1 - (k - 0.3) / 0.45); }
        else if (a.kind === 'run') f.x = a.x0 + (a.x1 - a.x0) * k * k;
        else { f.x = a.x0 + (a.x1 - a.x0) * k; f.lift = Math.abs(Math.sin(k * Math.PI * 7)) * 0.025 * st.Hh; }
        if (k >= 1) { f.hidden = true; f.alpha = 1; f.lift = 0; a.done = true; a.res(); }
      }
      if (st.anims.length) st.anims = st.anims.filter(a => !a.done);
      const g = st.gate;
      if (g && g.p && g.open < 1) { g.open = clamp01((st.clock - g.t0) / 900); if (g.open >= 1) g.res(); }
      for (const p of st.pick) if (p.state === 'fly' && st.clock - p.t0 >= p.dur) p.state = 'rest';
      if (st.dizzyT > 0 && (st.dizzyT -= dt) <= 0 && st.foe && !st.foe.down && mine()) ST.dizzy(st.foe, false);
      if (st.fx.length) st.fx = st.fx.filter(f => st.clock - f.t0 < f.dur);
      if (st.hint && st.clock > st.hint.until) st.hint = null;
    }
    function camera(dt) {
      const m = st.mode, b = st.blend;
      if (b) {
        const k = b.dur ? clamp01((st.clock - b.t0) / b.dur) : 1, e = ease(k);
        if (host) host.style.height = lerp(b.h0, b.h1, e) + 'px';
        const to = b.to === 'play' ? playCam(b.h1) : duelCam(b.h1);
        st.cam = { cx: lerp(b.from.cx, to.cx, e), by: lerp(b.from.by, to.by, e), s: lerp(b.from.s, to.s, e) };
        if (k >= 1) { st.blend = null; b.done(); }
        return;
      }
      if (m === 'duel') { if (!st.finale) st.cam = duelCam(st.Hh); else { const to = duelCam(st.Hh); st.cam = { cx: Math.max(to.cx, hero.x - 0.5 * st.W / to.s + 2.2), by: to.by, s: to.s }; } return; }
      // play and arrive: follow the hero
      const H = st.Hh, s = playS(H), tcx = hero.x + 0.15 * st.W / s, kx = 1 - Math.exp(-dt / 90);
      st.cam.s = s; st.cam.cx += (tcx - st.cam.cx) * kx;
      let tby = st.cam.by;
      if (hero.ground) tby = hero.y - FEET * H / s;
      const ky = 1 - Math.exp(-dt / 160);
      st.cam.by += (tby - st.cam.by) * ky;
      const lo = hero.y + K.H + 0.6 - 0.92 * H / s, hi = hero.y - 0.14 * H / s; // the hero stays in the picture
      if (hero.y > K.DEEP + 1) st.cam.by = Math.min(Math.max(st.cam.by, lo), hi);
    }
    /** both fighters: written by the course while the child plays and during the blends; in the fight only their size */
    function actors(sc) {
      if (!camOk()) return;
      const h = sc.hero, f = sc.foe, s = st.cam.s, Hh = st.Hh || 1;
      const szOf = (a, tiles) => tiles * s / (Hh * (a.boss ? 0.66 : 0.54));
      h.sz = szOf(h, SIZE.hero);
      if (f && f === st.foe) f.sz = szOf(f, f.boss ? SIZE.boss : f.guard ? SIZE.guard : SIZE.minion);
      const own = st.mode !== 'duel' || st.finale;
      if (!own) { h.feet = null; h.shadow = undefined; h.sqY = 1; if (f) { f.feet = null; f.shadow = undefined; } return; }
      h.x = share(hero.x); h.feet = sy(hero.y) / Hh; h.lift = 0; h.kb = 0; h.dir = hero.dir; h.down = false;
      const g = groundAt(wd, hero.x, hero.y + 0.05, HW - 0.04); h.shadow = g > -Infinity ? sy(g) / Hh : null;
      h.alpha = st.finale ? st.finale.alpha : hero.blink > 0 ? (Math.floor(st.clock / 90) % 2 ? 0.3 : 1) : 1;
      const has = k => { const an = ST.animOf(h, k); return !!(an && an.key === k); };
      let want = !hero.ground ? 'jump' : hero.low ? (has('slide') ? 'slide' : Math.abs(hero.vx) > 0.3 ? 'run' : 'idle') : Math.abs(hero.vx) > 0.3 ? (st.mode === 'arrive' || st.finale ? 'walk' : 'run') : 'idle';
      h.sqY = hero.low && !has('slide') ? 0.55 : 1;
      if (want !== st.heroAnim) {
        st.heroAnim = want;
        if (want === 'jump' && has('jump')) { const an = ST.animOf(h, 'jump'); ST.play(h, 'jump', { loop: false, speed: (an.frames.length / (an.fps || 10)) / 0.75 }); }
        else ST.play(h, want === 'jump' ? 'run' : want, { loop: true });
      }
      if (f && f === st.foe) {
        if (!st.finale) { f.x = share(st.floor.xf); f.feet = f.shadow = sy(st.floor.h) / Hh; f.lift = 0; f.dir = -1; }
        else if (st.finale.foeX != null) f.x = share(st.finale.foeX);
      }
    }
    function smoke(x, y) {
      const r = prng((seed ^ Math.floor(st.clock)) >>> 0), puffs = [];
      for (let k = 0; k < 6; k++) puffs.push({ dx: (r() - 0.5) * 0.9, dy: r() * 0.5, r: 0.18 + 0.16 * r() });
      st.fx.push({ kind: 'smoke', x, y, t0: st.clock, dur: 700, puffs });
    }
    /** pickups and gems the hero touches (main-path ones also when he jumps over them); reach: pick up every pickup
        before this x (the time-up whisk) */
    function collect(reach) {
      const rx = reach == null ? hero.x : reach;
      const top = hero.y + (hero.low ? K.LOW : K.H);
      for (const gm of st.gems) {
        if (gm.got || Math.abs(gm.x - hero.x) > 0.6 || gm.y < hero.y - 0.4 || gm.y > top + 0.3) continue;
        gm.got = true; st.gemsRun++; st.fx.push({ kind: 'spark', x: gm.x, y: gm.y, t0: st.clock, dur: 380 }); tone('gem');
      }
      for (const p of st.pick) {
        if (p.state === 'gone' || p.state === 'fly' || rx < p.x - 0.45) continue;
        p.state = 'gone'; st.fx.push({ kind: 'spark', x: p.x, y: p.y, t0: st.clock, dur: 420 });
        tone(p.kind === 'coin' ? 'coin' : p.kind === 'chest' ? 'chest' : p.kind === 'piece' ? 'piece' : 'loot');
        if (p.label && o.float) try { o.float(p.label, share(p.x), Math.max(0.15, (sy(p.y) / st.Hh) - 0.12), p.kind === 'chest' || p.kind === 'loot' ? '#b2f2bb' : '#ffe066'); } catch (e) { /* a text only */ }
        if (p.img && typeof ST !== 'undefined' && ST.effect) try { ST.effect(p.img, share(p.x), sy(p.y + 0.6) / st.Hh, 0.22, 800); } catch (e) { /* a picture only */ }
      }
      if (st.pick.some(p => p.state === 'gone')) st.pick = st.pick.filter(p => p.state !== 'gone');
    }
    /** the bad guy at the end of the stretch: landing on his head (a stomp) or running into him ends the stretch */
    function foeTouch(prevY) {
      const f = st.foe; if (!f || st.mode !== 'play') return;
      const fh = (f.boss ? SIZE.boss : f.guard ? SIZE.guard : SIZE.minion) * 0.8, top = st.floor.h + fh;
      const dx = Math.abs(hero.x - st.floor.xf);
      if (dx > HW + 0.7) return; // the stomp is as wide as his picture; the side touch stays narrow
      const fromAbove = hero.vy < 0 && prevY >= top - 0.05 && hero.y <= top + 0.05;
      const shoulder = hero.vy < 0 && dx <= HW + 0.45 && hero.y >= top - 0.5 && hero.y < top - 0.05; // came down on his shoulder: counts too
      if (fromAbove || shoulder) {
        hero.y = top; hero.vy = K.BOUNCE_V; hero.vx = -2.6; hero.ground = false; hero.dive = false; hero.jumping = false;
        st.fx.push({ kind: 'spark', x: st.floor.xf, y: top, t0: st.clock, dur: 420 }); tone('stomp');
        if (mine() && !f.down && !f.dizzy) { ST.dizzy(f, true); st.dizzyT = 1300; }
        arrive(true);
      } else if (dx <= HW + 0.45 && hero.y < top - 0.2) { hero.x = st.floor.xf - HW - 0.5; hero.vx = -1; arrive(false); }
    }
    /** the stretch ends: no input any more, the hero walks to his duel spot, then the stage shrinks (toDuel) */
    function arrive(stomp) {
      if (st.mode !== 'play') return;
      st.mode = 'arrive'; st.stomp = !!stomp; clearInput();
      st.bonus = st.over ? 0 : secsLeft(); // the whole seconds the clock still showed
      if (pad) pad.hidden = true;
    }
    const secsLeft = () => Math.max(0, Math.ceil((K.TIME * 1000 - st.runT) / 1000 - 1e-9));
    /** 20 s are up: the controls go, what lies on the way is picked up, he is whisked to the duel floor (no bonus) */
    function timeUp() {
      if (st.mode !== 'play') return;
      smoke(hero.x, hero.y + 0.9);
      collect(st.floor.xs);
      const x = st.floor.x0 + 1.2;
      Object.assign(hero, { x, y: st.floor.h, vx: 0, vy: 0, ground: true, low: false, slideT: 0, dive: false, jumping: false, blink: 600, dir: 1 });
      st.heroAnim = null; st.over = true;
      smoke(x, st.floor.h + 0.9);
      st.hint = { text: 'Zeit um – weiter!', until: st.clock + 1800 };
      arrive(false);
    }
    function toDuel() {
      if (!host) { finishArrive(); return; }
      host.classList.remove('playing');
      const h0 = st.Hh, h1 = duelHeight(), still = rm();
      st.mode = 'toDuel';
      st.blend = { to: 'duel', from: Object.assign({}, st.cam), t0: st.clock, dur: still ? 0 : BLEND_MS, h0, h1, done: () => finishArrive(h1) };
    }
    function finishArrive(h1) {
      keysOff(); // the window listeners live only while a stretch runs (approach adds them again): a left fight keeps nothing
      if (host) { host.style.height = ''; host.classList.remove('grow'); }
      st.mode = 'duel'; st.duelH = h1 || st.Hh;
      st.cam = duelCam(st.duelH);
      const sc = mine();
      if (sc) {
        const h = sc.hero; h.home = h.x = share(st.floor.xs); h.feet = null; h.shadow = undefined; h.sqY = 1; h.alpha = 1; h.dir = 1;
        if (h.anim !== 'idle') ST.play(h, 'idle', { loop: true });
        const f = st.foe; if (f && sc.foe === f) { f.home = f.x = share(st.floor.xf); f.feet = null; f.shadow = undefined; }
      }
      st.heroAnim = null;
      c.arrived += 1;
      const r = st.run; st.run = null; if (r) r.res();
    }
    /** the next stretch: generated ahead, the bad guy at its end; the stage grows and the controls come up */
    function approach(q) {
      q = q || {};
      if (st.run) arrive2();
      const i = c.legs; c.legs += 1;
      const first = i === 0;
      const sx0 = st.next, h0 = st.floor.h;
      const out = stretch(wd, seed, i, sx0, h0, { gate: !!q.gate, first });
      st.pits.push(...out.pits); st.gems.push(...out.gems); st.decor.push(...out.decor);
      if (PP) st.decor.push(...picSpots(sx0, out)); // 2.13: more spots for the picture props (decoration only)
      st.left = st.floor.xs - 2.5;
      st.floor = out.floor; st.next = out.end;
      if (q.gate) { const d = (api.dev && api.dev.landmark) || (typeof RN !== 'undefined' && RN.dev && RN.dev.landmark) || null; st.gate = { kind: d || landmarkOf(subj), x: out.floor.mark, h: out.floor.h, open: 0, t0: 0, p: null, res: null }; }
      st.sign = null; st.sleeper = null; st.finale = null; st.runT = 0; st.bonus = 0; st.over = false;
      const sc = mine();
      // the hero stands where the last fight left him: his duel spot
      Object.assign(hero, { vx: 0, vy: 0, ground: true, low: false, slideT: 0, dive: false, jumping: false, blink: 0, dir: 1 });
      if (!sc) { hero.x = st.floor.xs; hero.y = st.floor.h; c.arrived += 1; return Promise.resolve(); }
      const h = sc.hero;
      Object.assign(h, { down: false, dizzy: false, kb: 0, lift: 0, alpha: 1, hidden: false });
      st.heroAnim = null;
      if (sc.coin && sc.coin.state !== 'fly') sc.coin = null;
      const f = ST.setFoe(q.foe || {}, 1.2);
      st.foe = f;
      if (f) {
        f.boss = !!(q.foe && q.foe.boss); if (q.gate) f.guard = true;
        if (q.calm) { f.down = true; ST.play(f, 'ko'); st.sleeper = f; }
        else if (q.gate && q.dizzy) ST.dizzy(f, true);
      }
      if (first) st.hint = { text: 'Lauf zum Gegner! ➜', until: st.clock + 2600 };
      st.safe = { x: hero.x, y: hero.y };
      keysOnNow(); clearInput();
      return new Promise(res => {
        st.run = { i, res };
        if (sc.layerOff) { arrive2(); return; } // the layer was switched off by a drawing error: no stage growth (it would collapse to 0 px)
        if (!host) { st.mode = 'play'; if (pad) pad.hidden = false; return; }
        st.duelH = st.Hh;
        host.classList.add('grow', 'playing');
        const h1 = playHeight(); st.playH = h1;
        st.mode = 'toPlay';
        st.blend = { to: 'play', from: Object.assign({}, st.cam), t0: st.clock, dur: rm() ? 0 : BLEND_MS, h0: st.Hh, h1, done: () => { st.mode = 'play'; if (pad) pad.hidden = false; } };
      });
    }
    /** 2.13: extra spots for picture props on flat plain ground (only with pictures, by a hash of the column: the
        stretch itself stays the same): about one in four columns, not on slopes, crates, slabs, bridges or edges,
        away from the other decor, the pits and the duel floor. Kind 'pic': nothing is drawn there without a picture */
    function picSpots(x0, out) {
      const res = [], top = x => { const a = surf(wd, x + 0.5, ROWS); return a.slope ? NaN : a.top; };
      for (let x = Math.ceil(x0) + 2; x < out.floor.x0 - 1; x++) {
        if (hash('px' + seed + ':' + x) % 4) continue;
        const h = top(x);
        if (!Number.isFinite(h) || h < 1 || top(x - 1) !== h || top(x + 1) !== h || wd.get(x, h - 1) !== SOL || (h >= 2 && wd.get(x, h - 2) !== SOL)) continue; // not on a floating block (a slide gap below)
        if (out.pits.some(p => x >= p.x0 - 1 && x <= p.x1) || out.decor.some(d => Math.abs(d.x - (x + 0.5)) < 1.6) || res.some(d => Math.abs(d.x - (x + 0.5)) < 3)) continue;
        res.push({ kind: 'pic', x: x + 0.5, y: h });
      }
      return res;
    }
    /** ends a stretch at once in its arrival state (a broken layer, or a new approach while one runs) */
    function arrive2() {
      if (!st.run) return;
      st.blend = null; clearInput(); if (pad) pad.hidden = true; st.bonus = 0; // a snapped stretch earns nothing
      hero.x = st.floor.xs; hero.y = st.floor.h; hero.vx = hero.vy = 0; hero.ground = true; hero.low = false;
      if (host) host.classList.remove('playing');
      finishArrive();
    }
    /** he goes up in smoke: K.O. pose, smoke, then hidden (0.7 s) */
    function poof(a) {
      if (!a || typeof a !== 'object') return Promise.resolve();
      if (!mine() || rm()) { a.hidden = true; a.dizzy = false; return Promise.resolve(); }
      a.dizzy = false; a.down = true; ST.play(a, 'ko');
      const x = worldX(a.x + (a.kb || 0)), y = st.floor.h + 0.9;
      return new Promise(res => st.anims.push({ kind: 'poof', a, t0: st.clock, dur: 700, res, x, y }));
    }
    /** he runs (or limps) off to the right, then hidden */
    function runOff(a, limp) {
      if (!a || typeof a !== 'object') return Promise.resolve();
      if (!mine() || rm()) { a.hidden = true; return Promise.resolve(); }
      a.dizzy = false; a.down = false; a.dir = 1; a.kb = 0;
      ST.play(a, limp ? 'walk' : 'run', { loop: true, speed: limp ? 0.7 : 1.4 });
      return new Promise(res => st.anims.push({ kind: limp ? 'limp' : 'run', a, t0: st.clock, dur: limp ? 1400 : 700, res, x0: a.x, x1: 1.15 }));
    }
    /** the coin (or chest) of the answer stays on the path behind the bad guy: the child picks it up in the next stretch.
        d: { label, img, chest } */
    function keep(d) {
      d = d || {};
      const sc = mine(), cn = sc && sc.coin;
      const x = cn && cn.state !== 'fly' ? worldX(cn.x) : st.floor.xl;
      if (sc && cn && cn.state !== 'fly') sc.coin = null;
      st.pick.push({ kind: d.chest ? 'chest' : 'coin', x, y: st.floor.h + 1.0, label: d.label || null, img: d.img || null, state: 'rest', t0: st.clock, dur: 0 });
    }
    /** a Goldsplitter ('piece') or loot pops from the bad guy and lands on the path behind him (0.6 s) */
    function drop(kind, d) {
      d = d || {};
      const sc = mine(), f = sc && sc.foe, k = st.pick.filter(p => p.x > st.floor.xs).length;
      const fx = f ? worldX(f.x + (f.kb || 0)) : st.floor.xf;
      st.pick.push({ kind: kind === 'loot' ? 'loot' : 'piece', url: d.url || null, emoji: d.emoji || '', label: d.label || null, img: null,
        x: st.floor.xl + 0.7 + 0.6 * k, y: st.floor.h + 0.8, fx, fy: st.floor.h + 1.6, t0: st.clock, dur: rm() ? 0 : 600, state: rm() ? 'rest' : 'fly' });
    }
    /** the gate opens (0.9 s) */
    function openGate() {
      const g = st.gate;
      if (!g || !mine()) return Promise.resolve();
      if (g.open >= 1) return Promise.resolve();
      if (rm()) { g.open = 1; return Promise.resolve(); }
      if (!g.p) g.p = new Promise(res => { g.t0 = st.clock; g.res = res; });
      return g.p;
    }
    /** the end of the fight at the gate: the hero walks over what lies there into the open door, then fades */
    function finale() {
      const sc = mine(), g = st.gate;
      if (!sc || !g) return Promise.resolve();
      hero.x = worldX(sc.hero.x); hero.y = st.floor.h; hero.dir = 1; hero.vx = 0; hero.ground = true;
      const f0 = sc.foe; st.finale = { alpha: 1, foeX: f0 && f0 === st.foe ? worldX(f0.x + (f0.kb || 0)) : null };
      return new Promise(res => {
        const walk = () => {
          if (!mine()) { res(); return; }
          const f = st.finale; if (!f) { res(); return; }
          const dx = g.x - hero.x;
          if (dx > 0.05) { hero.x += Math.min(dx, K.WALK * 0.016); hero.vx = K.WALK; collect(); }
          else { hero.vx = 0; f.alpha = Math.max(0, f.alpha - 0.05); if (f.alpha <= 0) { res(); return; } }
          setTimeout(walk, 16);
        };
        if (rm()) { st.pick = []; st.finale.alpha = 0; res(); return; }
        walk();
      });
    }
    /** a signpost on the duel floor (a study card: 📖); null removes it */
    function sign(text) { st.sign = text == null ? null : { text: String(text) }; }
    /** the loot spot as a share of the width (the coin drops there) */
    const lootX = () => share(st.floor.xl);

    /* -------------------------------------------- drawing */
    function draw(cx, W, Hh, t, sc) {
      tick(t, W, Hh, sc);
      if (!camOk() || W < 40 || Hh < 20) return;
      const s = st.cam.s, L = st.cam.cx - W / 2 / s - 1, R = st.cam.cx + W / 2 / s + 1;
      const B = st.cam.by - 1, T = st.cam.by + Hh / s + 1;
      sky(cx, W, Hh);
      // water in the pits, under everything
      const wy = sy(WATER);
      if (wy < Hh) {
        const gr = cx.createLinearGradient(0, wy, 0, Hh); gr.addColorStop(0, '#4fa3d9'); gr.addColorStop(1, '#1f5f8f');
        cx.fillStyle = gr; cx.fillRect(0, wy, W, Hh - wy);
        cx.strokeStyle = 'rgba(255,255,255,.5)'; cx.lineWidth = Math.max(1, s * 0.05); cx.beginPath();
        for (let x = 0; x <= W; x += 6) { const y = wy + Math.sin(x / (s * 0.5) + (st.still ? 0 : st.clock / 300)) * s * 0.05; if (x) cx.lineTo(x, y); else cx.moveTo(x, y); }
        cx.stroke();
      }
      // decor behind
      for (const d of st.decor) if (d.x > L - 2 && d.x < R + 2) drawDecor(cx, d, s);
      if (st.gate && st.gate.x > L - 4 && st.gate.x < R + 4) landmark(cx, st.gate, s);
      tiles(cx, s, Math.floor(L), Math.ceil(R), Math.max(-6, Math.floor(B)), Math.min(ROWS - 1, Math.ceil(T)));
      if (st.sign) signpost(cx, st.sign.text, st.floor.xf, st.floor.h, s);
      for (const gm of st.gems) if (!gm.got && gm.x > L && gm.x < R) gem(cx, gm, s);
      for (const p of st.pick) if (p.x > L - 1 && p.x < R + 1) pickup(cx, p, s);
    }
    function sky(cx, W, Hh) {
      const g = cx.createLinearGradient(0, 0, 0, Hh); g.addColorStop(0, mix(col, '#8fd0ff', 0.78)); g.addColorStop(1, '#eef9ff');
      cx.fillStyle = g; cx.fillRect(0, 0, W, Hh);
      const s = st.cam.s;
      // clouds (parallax 0.15)
      cx.fillStyle = 'rgba(255,255,255,.85)';
      for (let k = 0; k < 5; k++) {
        const span = W + 6 * s, x = ((k * 0.23 * span - st.cam.cx * s * 0.15) % span + span) % span - 3 * s, y = Hh * (0.1 + 0.07 * (k % 3));
        cx.beginPath(); for (const [dx, dy, r] of [[0, 0, 0.6], [0.6, -0.2, 0.75], [1.3, 0, 0.55]]) { cx.moveTo(x + dx * s + r * s, y + dy * s); cx.arc(x + dx * s, y + dy * s, r * s, 0, Math.PI * 2); } cx.fill();
      }
      // two layers of hills (parallax 0.25 and 0.5), anchored to the camera's height a little
      const tint = look && own.call(TINT, look.name) ? TINT[look.name] : null;
      const hills = tint ? [mix(tint, col, 0.18), mix(mix(tint, '#5f6b78', 0.22), col, 0.18)] : [mix(col, '#b9d9c4', 0.7), mix(col, '#8cc49a', 0.55)];
      for (const [par, colr, base, amp] of [[0.25, hills[0], 0.62, 0.1], [0.5, hills[1], 0.74, 0.08]]) {
        const y0 = Hh * base + (st.cam.by - START_H) * s * par * 0.3;
        cx.fillStyle = colr; cx.beginPath(); cx.moveTo(0, Hh);
        for (let x = 0; x <= W + 8; x += 8) { const wx = (x + st.cam.cx * s * par) / (s * 3); cx.lineTo(x, y0 - (Math.sin(wx) * 0.6 + Math.sin(wx * 0.37 + 1.3) * 0.4) * amp * Hh); }
        cx.lineTo(W, Hh); cx.closePath(); cx.fill();
      }
    }
    function tiles(cx, s, x0, x1, y0, y1) {
      if (!(x1 - x0 < 400 && y1 - y0 < 400)) return; // never more than a screenful: no endless loop on a broken camera
      const at = atlas(), n = TS, d = s + 0.6, L = lookOk() ? look : null;
      const put = (k, x, y) => {
        if (L && own.call(L.at, k)) { cx.drawImage(L.img, L.at[k] * L.cell, 0, L.cell, L.cell, sx(x), sy(y + 1), d, d); return; } // the island's look
        if (at) cx.drawImage(at, TI[k] * n, 0, n, n, sx(x), sy(y + 1), d, d); else { cx.fillStyle = k === 'crate' ? C.wood : C.stone; cx.fillRect(sx(x), sy(y + 1), d, d); }
      };
      for (let x = x0; x <= x1; x++) {
        const base = wd.get(x, 0) !== EMP;
        for (let y = y0; y <= y1; y++) {
          if (y < 0) { if (base) put((x + y) & 1 ? 'fillA' : 'fillB', x, y); continue; }
          const t = wd.get(x, y); if (t === EMP) continue;
          if (t === SOL) {
            const up = wd.get(x, y + 1), top = !(solid(up) || isSlope(up));
            const l = !solid(wd.get(x - 1, y)) && !isSlope(wd.get(x - 1, y)), r = !solid(wd.get(x + 1, y)) && !isSlope(wd.get(x + 1, y));
            put(top ? (l && r ? 'topLR' : l ? 'topL' : r ? 'topR' : 'top') : (l && r ? 'edgeLR' : l ? 'edgeL' : r ? 'edgeR' : (x + y) & 1 ? 'fillA' : 'fillB'), x, y);
          } else if (t === ONE) {
            const l = wd.get(x - 1, y) !== ONE, r = wd.get(x + 1, y) !== ONE;
            put(l && r ? 'slab1' : l ? 'slabL' : r ? 'slabR' : 'slabM', x, y);
          } else if (t === CRT) put('crate', x, y);
          else if (t === BRG) put('plank', x, y);
          else put(['su1', 'sd1', 'su2a', 'su2b', 'sd2a', 'sd2b'][SLOPES.indexOf(t)], x, y);
        }
      }
    }
    function drawDecor(cx, d, s) {
      const L = lookOk() ? look : null;
      if (d.kind === 'under' && L) { // the look's own underside pieces (a look without them: none)
        if (!own.call(L.at, 'underM')) return;
        for (let k = 0; k < d.n; k++) {
          const key = d.n === 1 ? 'underM' : k === 0 ? 'underL' : k === d.n - 1 ? 'underR' : 'underM', i = own.call(L.at, key) ? L.at[key] : L.at.underM;
          cx.drawImage(L.img, i * L.cell, 0, L.cell, L.cell, sx(d.x + k), sy(d.y - 0.6), s + 0.6, s + 0.6);
        }
        return;
      }
      // 2.13: a picture prop of the world file on every extra spot (picSpots), skull and bones spot and on one in three
      // bushes, flowers and rocks (by a hash of the spot: the stretch stays the same); not loaded yet or broken: the
      // usual decor (nothing on an extra spot)
      if (PP && d.kind !== 'under' && d.kind !== 'tree') {
        const xi = Math.floor(d.x * 2);
        if (d.kind === 'pic' || d.kind === 'skull' || d.kind === 'bones' || hash('pp' + seed + ':' + xi) % 3 === 0) {
          const v = PP[hash('pv' + seed + ':' + xi) % PP.length];
          if (v.img === null) { try { v.img = imageOf(o.src(v.src)) || false; } catch (e) { v.img = false; } }
          const im = v.img;
          if (im && im.complete && im.naturalWidth) {
            let h = v.h, w = h * v.ar; if (w > 2.6) { w = 2.6; h = w / v.ar; }
            cx.drawImage(im, sx(d.x - w / 2), sy(d.y + h), w * s, h * s); return;
          }
        }
      }
      const vs = L && d.kind !== 'under' ? L.decor[d.kind] : null;
      if (vs && vs.length) { // a picture of the look (its variants by place); not loaded yet: the code drawing
        const v = vs[Math.abs(Math.floor(d.x * 7)) % vs.length], im = v.img;
        if (im.complete && im.naturalWidth) { const w = v.h * im.naturalWidth / im.naturalHeight; cx.drawImage(im, sx(d.x - w / 2), sy(d.y + v.h), w * s, v.h * s); return; }
      }
      if (d.kind === 'under') { // the rocky underside of a floating island
        cx.fillStyle = '#7c818a'; cx.strokeStyle = '#5d626b'; cx.lineWidth = Math.max(1, s * 0.04);
        const X0 = sx(d.x + 0.15), X1 = sx(d.x + d.n - 0.15), Y = sy(d.y - 0.55);
        cx.beginPath(); cx.moveTo(X0, Y); cx.quadraticCurveTo((X0 + X1) / 2, Y + s * 1.6, X1, Y); cx.closePath(); cx.fill(); cx.stroke();
        return;
      }
      const art = decorArt(d.kind), dim = DECOR[d.kind]; if (!art || !dim) return;
      cx.drawImage(art, sx(d.x - dim[0] / 2), sy(d.y + dim[1]), dim[0] * s, dim[1] * s);
    }
    function landmark(cx, g, s) {
      const P = typeof RN !== 'undefined' && RN.paint && RN.paint.landmark;
      if (P) { cx.save(); try { P({ cx, Hh: 6 * s, col, clock: st.clock }, g.kind, sx(g.x), sy(g.h), g.open); } finally { cx.restore(); } return; }
      cx.fillStyle = '#8d8d8d'; cx.fillRect(sx(g.x - 2), sy(g.h + 3), 4 * s, 3 * s);
      cx.fillStyle = g.open > 0.5 ? '#ffe58a' : '#1e130b'; cx.fillRect(sx(g.x - 0.6), sy(g.h + 2), 1.2 * s, 2 * s);
    }
    function signpost(cx, text, x, h, s) {
      const P = typeof RN !== 'undefined' && RN.paint && RN.paint.sign;
      if (P) { cx.save(); try { P({ cx, Hh: 4 * s, sx, sy: y => sy(y) }, text, x, h); } finally { cx.restore(); } return; }
      cx.font = `${Math.round(s)}px system-ui, "Noto Color Emoji", sans-serif`; cx.textAlign = 'center'; cx.fillText(text, sx(x), sy(h + 1.2));
    }
    function gem(cx, gm, s) {
      const X = sx(gm.x), Y = sy(gm.y + (st.still ? 0 : 0.08 * Math.sin(st.clock / 300 + gm.x))), r = s * 0.26, pink = Math.floor(gm.x) % 2 === 0;
      const L = lookOk() ? look : null, key = pink ? 'gemA' : 'gemB';
      if (L && own.call(L.at, key)) { cx.drawImage(L.img, L.at[key] * L.cell, 0, L.cell, L.cell, X - r * 1.35, Y - r * 1.35, r * 2.7, r * 2.7); return; }
      cx.fillStyle = pink ? '#ff5fa2' : '#4fc3ff'; cx.strokeStyle = pink ? '#b0306a' : '#1e7fb0'; cx.lineWidth = Math.max(1, s * 0.04);
      cx.beginPath(); cx.moveTo(X, Y - r); cx.lineTo(X + r * 0.8, Y - r * 0.2); cx.lineTo(X, Y + r); cx.lineTo(X - r * 0.8, Y - r * 0.2); cx.closePath(); cx.fill(); cx.stroke();
      cx.fillStyle = 'rgba(255,255,255,.7)'; cx.beginPath(); cx.moveTo(X - r * 0.3, Y - r * 0.55); cx.lineTo(X, Y - r * 0.75); cx.lineTo(X + r * 0.1, Y - r * 0.3); cx.closePath(); cx.fill();
    }
    function pickup(cx, p, s) {
      let x = p.x, y = p.y;
      if (p.state === 'fly') { const k = clamp01((st.clock - p.t0) / (p.dur || 1)); x = lerp(p.fx, p.x, k); y = lerp(p.fy, p.y, k) + Math.sin(Math.PI * k) * 1.2; }
      else if (!st.still) y += 0.1 * Math.sin(st.clock / 320 + p.x);
      const X = sx(x), Y = sy(y), r = s * 0.32, paint = typeof ST !== 'undefined' && ST.paint;
      if (p.kind === 'coin' && paint && paint.coin) { paint.coin(X, Y, r, st.clock / 420); return; }
      if (p.kind === 'chest' && paint && paint.chest) { paint.chest(X, Y, r * 1.1, false, st.clock); return; }
      if (p.kind === 'loot' && p.url && typeof ST !== 'undefined' && ST.image) {
        const im = ST.image(p.url); if (im && im.complete && im.naturalWidth) { cx.drawImage(im, X - r * 1.2, Y - r * 1.2, r * 2.4, r * 2.4); return; }
      }
      if (p.kind === 'loot' && p.emoji) { cx.font = `${Math.round(r * 2)}px system-ui, "Noto Color Emoji", sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(p.emoji, X, Y); return; }
      // a Goldsplitter: one gold slice
      const g = cx.createLinearGradient(0, Y - r, 0, Y); g.addColorStop(0, '#fff1a8'); g.addColorStop(1, '#e0a412');
      cx.fillStyle = g; cx.strokeStyle = '#a86b00'; cx.lineWidth = Math.max(1, s * 0.04);
      cx.beginPath(); cx.moveTo(X, Y + r * 0.6); cx.arc(X, Y + r * 0.6, r * 1.4, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45); cx.closePath(); cx.fill(); cx.stroke();
    }
    /** in front of the fighters: sparkles, smoke, splashes, the sleeper's 💤, the gem count and the first hint */
    function front(cx, W, Hh, t, sc) {
      if (!camOk() || W < 40 || Hh < 20) return;
      const s = st.cam.s;
      for (const f of st.fx) {
        const k = (st.clock - f.t0) / f.dur; if (k < 0 || k >= 1) continue;
        const X = sx(f.x), Y = sy(f.y);
        if (f.kind === 'smoke') {
          cx.globalAlpha = 0.9 * (1 - k); cx.fillStyle = '#e9ecef'; cx.beginPath();
          for (const p of f.puffs) { const r = p.r * (0.6 + 0.8 * k) * s * 2, px = X + p.dx * (0.5 + k) * s * 2, py = Y - (p.dy + 0.4 * k) * s * 2; cx.moveTo(px + r, py); cx.arc(px, py, r, 0, Math.PI * 2); }
          cx.fill(); cx.globalAlpha = 1;
        } else if (f.kind === 'splash') {
          cx.strokeStyle = `rgba(255,255,255,${(1 - k).toFixed(3)})`; cx.lineWidth = Math.max(2, s * 0.08);
          for (const dx of [-0.5, 0, 0.5]) { cx.beginPath(); cx.arc(X + dx * s, Y - k * s * 0.8, s * (0.2 + 0.3 * k), 0, Math.PI * 2); cx.stroke(); }
        } else {
          const r = s * 0.45 * Math.sin(Math.PI * k);
          cx.fillStyle = '#fff6b0'; cx.beginPath(); cx.moveTo(X, Y - r);
          for (let i = 1; i < 8; i++) { const a = -Math.PI / 2 + i * Math.PI / 4, q = i % 2 ? r * 0.3 : r; cx.lineTo(X + Math.cos(a) * q, Y + Math.sin(a) * q); }
          cx.closePath(); cx.fill();
        }
      }
      const z = st.sleeper;
      if (z && sc && z === sc.foe && !z.hidden) {
        const ph = (st.clock % 1600) / 1600, fy = z.feet != null ? z.feet * Hh : sy(st.floor.h);
        cx.globalAlpha = 1 - ph * 0.7; cx.font = `${Math.round(s * 0.7)}px system-ui, "Noto Color Emoji", sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle';
        cx.fillText('💤', (z.x + (z.kb || 0)) * W + 0.4 * s, fy - 1.4 * s - ph * 0.5 * s); cx.globalAlpha = 1;
      }
      if (st.mode === 'play') { // the run clock under the coin's time: what is left now comes on top of it
        const left = secsLeft(), low = left <= 5, pulse = low && !rm() ? 1 + 0.12 * Math.abs(Math.sin(st.clock / 160)) : 1;
        cx.font = `800 ${Math.round(Math.max(16, s * 0.55) * pulse)}px system-ui, "Noto Color Emoji", sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'top';
        const txt = '⏱ ' + left, X = W / 2, Y = 52;
        cx.lineWidth = 3; cx.strokeStyle = 'rgba(0,0,0,.55)'; cx.strokeText(txt, X, Y); cx.fillStyle = low ? '#ffc9c9' : '#fff'; cx.fillText(txt, X, Y);
      }
      if (st.hint && (st.mode === 'play' || st.mode === 'arrive' || st.mode === 'toDuel')) {
        cx.font = `800 ${Math.round(Math.max(15, s * 0.5))}px system-ui, sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle';
        const Y = Hh * 0.3; cx.lineWidth = 4; cx.strokeStyle = 'rgba(0,0,0,.5)'; cx.strokeText(st.hint.text, W / 2, Y); cx.fillStyle = '#fff'; cx.fillText(st.hint.text, W / 2, Y);
      }
      if (st.mode === 'play' || st.mode === 'arrive') {
        if (st.gemsRun) {
          cx.font = `800 ${Math.round(Math.max(13, s * 0.42))}px system-ui, sans-serif`; cx.textAlign = 'right'; cx.textBaseline = 'top';
          cx.lineWidth = 3; cx.strokeStyle = 'rgba(0,0,0,.55)'; const txt = '◆ ' + st.gemsRun, X = W - 10, Y = 58;
          cx.strokeText(txt, X, Y); cx.fillStyle = '#ffd6ea'; cx.fillText(txt, X, Y);
        }
      }
    }
    /** the duel floor's screen line (share) */
    function ground() { return camOk() ? sy(st.floor.h) / (st.Hh || 1) : 0.84; }

    const c = { plat: true, seed, legs: 0, arrived: 0, layer: null, pad, approach, arrive: arrive2, poof, runOff, drop, keep, openGate, finale, sign, lootX,
      gems: () => st.gemsRun,
      /** the last stretch's bonus seconds (0 after a time-up or a snapped stretch), taken once: the next question's */
      bonus: () => { const b = st.bonus; st.bonus = 0; return b; } };
    c.layer = { draw, front, ground };
    INNER.set(c, {
      tick, st, hero, inp, wd,
      peek: () => ({ mode: st.mode, hero: Object.assign({}, hero), floor: Object.assign({}, st.floor), cam: Object.assign({}, st.cam), legs: c.legs, arrived: c.arrived,
        pick: st.pick.map(p => ({ kind: p.kind, state: p.state, x: p.x })), gems: st.gemsRun, gate: st.gate ? { kind: st.gate.kind, open: st.gate.open } : null,
        pits: st.pits.map(p => ({ x0: p.x0, x1: p.x1, falls: p.falls, bridge: p.bridge })), safe: Object.assign({}, st.safe),
        runT: st.runT, bonus: st.bonus, over: st.over, look: look ? look.name : null, lookOk: lookOk() }),
    });
    return c;
  }

  const api = {
    course, stretch, check, colourOf, landmarkOf, lookOf, LOOKS, hash, prng, K, SIZE,
    dev: { auto: false, landmark: null, look: null }, // developer helpers (dev.js): autoplay, the landmark and the tile look overrides
    test: { World, surf, groundAt, boxHits, tiles: { EMP, SOL, ONE, SU1, SD1, SU2A, SU2B, SD2A, SD2B, CRT, BRG }, inner: c => INNER.get(c) },
  };
  return api;
})();
