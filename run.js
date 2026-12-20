/* Lernzeit 2.7 run look ("Lauf"): the code-drawn course of the fight stage. Between two questions the hero runs one
   leg of 5 s to the right by himself, with low automatic jumps over gaps, steps, logs and ledges, and stops on a flat
   duel floor in front of the next bad guy. The last leg ends at the island's landmark. game.js decides when
   (Course.approach) and what (poof, run off, drops, the gate); this file only draws and moves.
   It reads ST (at call time), matchMedia and document.hidden; never Q, G, cur, prog or S. It has no timer of its own:
   every leg and move advances inside the stage's frame loop (layer.draw), so a hidden app pauses it. No random draws
   and no wall clock: the course comes from its seed, time from the frame time.
   Units: lengths and heights in H (the stage height). A 2:1 stage shows 2 H of the world. */
'use strict';
const RN = (() => {
  const LEG = 8, DUEL = 6, SPOT = 6.4, FOE = 7.6, MARK = 7.45; // per leg (world x from 8i): duel floor, hero, foe, landmark
  const LEG_MS = 5000, FADE_MS = 400, JUMP_V = 1.6, CAM_MS = 120, REST = 0.84;
  const LO = -0.45, HI = 0.9; // the height band, from the start
  const MARKS = ['tempel', 'kristall', 'leuchtturm', 'baumhaus', 'bogen'];
  const own = Object.prototype.hasOwnProperty;

  /* ---------------------------------------------------------------- helpers (copies, so this file loads alone) */
  /** 32-bit FNV-1a over code points: the same as Q.hash in quest.js */
  function hash(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; } return h; }
  /** mulberry32 (as in badges.js): numbers in [0, 1) from a seed */
  function prng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  // the island colours of badges.js
  const ISL = { Mathe: '#3E8E8A', Deutsch: '#4A78A8', Englisch: '#B5553C', Latein: '#C79A3B', Einmaleins: '#7A5BA6', Sachkunde: '#6E9A4B' };
  const HUES = ['#6E9A4B', '#8A6FA8', '#A8706E', '#4F8FA0', '#9A8A4E', '#6F7FA8', '#A0688C', '#5E9A82'];
  const colourOf = subj => (own.call(ISL, subj) && ISL[subj]) || HUES[hash(String(subj)) % HUES.length];
  const LANDMARK = { Latein: 'tempel', Mathe: 'kristall', Englisch: 'leuchtturm', Deutsch: 'baumhaus' };
  const landmarkOf = subj => (own.call(LANDMARK, subj) && LANDMARK[subj]) || 'bogen';
  const rgb = c => { const n = parseInt(String(c).replace('#', '').slice(0, 6), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const hex = a => '#' + a.map(x => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
  const mix = (c1, c2, k) => { const a = rgb(c1), b = rgb(c2); return hex(a.map((x, i) => x + (b[i] - x) * k)); };
  const shade = (c, k) => mix(c, k < 0 ? '#000000' : '#ffffff', Math.abs(k));
  const rgba = (c, al) => { const a = rgb(c); return `rgba(${a[0]},${a[1]},${a[2]},${Math.max(0, Math.min(1, al)).toFixed(3)})`; };
  const clamp01 = k => k < 0 ? 0 : k > 1 ? 1 : k;
  const EPS = 1e-9;
  /** reduced motion (phone setting), asked at each event */
  const rm = () => { try { return !!(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } };
  /** a fighter's height as a share of the stage (stage.js dispH) */
  const tall = a => (a && a.boss ? 0.66 : 0.54) * ((a && a.sz) || 1);

  /* ---------------------------------------------------------------- the generator (pure) */
  const J = (x0, x1, h0, h1, apex, kind) => ({ x0, x1, h0, h1, apex, kind });
  /** leg i of a course: world x from 8i to 8i + 8, starting at height h0. 0-2 features in [8i + 1, 8i + 5], at least
      1 H apart; the duel floor [8i + 6, 8i + 8] is flat. The terrain never depends on the gate. */
  function leg(seed, i, h0) {
    const r = prng(((seed >>> 0) ^ hash('leg' + i)) >>> 0), X = LEG * i;
    h0 = +h0 || 0;
    const u = r(), n = u < 1 / 6 ? 0 : u < 3 / 6 ? 1 : 2;
    const feats = []; let h = h0;
    for (let k = 0; k < n; k++) {
      const v = [r(), r(), r(), r(), r(), r()]; // the same number of draws per feature, whatever it becomes
      let kind = v[0] < 0.28 ? 'gap' : v[0] < 0.56 ? 'step' : v[0] < 0.8 ? 'hop' : 'ledge';
      if (kind === 'ledge' && HI - h < 0.15) kind = 'hop'; // no room above for a ledge: a log or rock instead
      const f = { kind, h };
      if (kind === 'gap') f.w = 0.4 + 0.5 * v[1];
      else if (kind === 'hop') { f.w = 0.3 + 0.2 * v[1]; f.ob = 0.1 + 0.05 * v[2]; f.mat = v[3] < 0.5 ? 'log' : 'rock'; }
      else if (kind === 'step') {
        let d = (0.15 + 0.15 * v[1]) * (v[2] < 0.5 ? 1 : -1);
        if (h + d > HI || h + d < LO) d = -d; // a step that would leave the band goes the other way
        f.d = d; f.w = 0; f.mat = v[3] < 0.5 ? 'rock' : 'plank'; f.L = 0.5 + 0.3 * v[4]; h += d;
      } else { f.w = 1.0 + 0.6 * v[1]; f.up = Math.min(0.15 + 0.15 * v[2], HI - h); f.mat = v[3] < 0.5 ? 'plank' : 'rock'; f.vs = v[4]; }
      feats.push(f);
    }
    // place them in the window [X + 1, X + 5]
    let tot = feats.reduce((s, f) => s + f.w, 0) + Math.max(0, n - 1);
    if (tot > 4) { const ls = feats.filter(f => f.kind === 'ledge'); if (ls.length) { const cut = (tot - 4) / ls.length; for (const f of ls) f.w -= cut; } tot = 4; }
    const p = r(), q = r(), slack = Math.max(0, 4 - tot), a = Math.min(p, q), b = Math.max(p, q);
    let x = X + 1 + slack * (n === 2 ? a : p);
    feats.forEach((f, k) => { f.x0 = x; f.x1 = x + f.w; x = f.x1 + 1 + (k === 0 && n === 2 ? slack * (b - a) : 0); });
    // spans (what he runs on), gaps, bumps (logs and rocks) and the jumps
    const spans = [], gaps = [], bumps = [], jumps = [];
    let sx0 = X, ch = h0;
    const close = (x1, mat, extra) => { if (x1 - sx0 > EPS) spans.push(Object.assign({ x0: sx0, x1, h: ch, mat: mat || 'ground' }, extra || {})); sx0 = x1; };
    for (const f of feats) {
      if (f.kind === 'gap') {
        close(f.x0); gaps.push({ x0: f.x0, x1: f.x1, h: ch }); sx0 = f.x1;
        jumps.push(J(f.x0 - 0.25, f.x1 + 0.25, ch, ch, ch + 0.15, 'gap'));
      } else if (f.kind === 'hop') {
        bumps.push({ x0: f.x0, x1: f.x1, h: ch, top: f.ob, mat: f.mat });
        jumps.push(J(f.x0 - 0.3, f.x1 + 0.3, ch, ch, ch + f.ob + 0.08, 'hop'));
      } else if (f.kind === 'step') {
        const e = f.x0, lo = Math.min(ch, ch + f.d), hiH = Math.max(ch, ch + f.d), plank = f.mat === 'plank';
        if (f.d > 0) { // up: a rock or a plank on posts right after the edge, at the upper height
          const L = Math.min(f.L, X + 5.4 - e);
          close(e); ch += f.d; close(e + L, f.mat, plank ? { base: lo } : null);
        } else {       // down: the rock or plank is the end of the upper side
          const L = Math.max(0, Math.min(f.L, e - (X + 0.6), e - sx0)); // never over the piece of a step just before
          close(e - L); close(e, f.mat, plank ? { base: lo } : null); ch += f.d;
        }
        jumps.push(J(e - 0.35, e + 0.3, ch - f.d, ch, hiH + 0.15, 'step'));
      } else { // ledge: up, along, down; vines hang from it
        close(f.x0);
        const top = ch + f.up, vines = [];
        for (let k = 0, m = 2 + (f.vs > 0.5 ? 1 : 0); k < m; k++) {
          const z = (f.vs * 7.31 * (k + 1)) % 1;
          vines.push({ u: (k + 0.5) / m + (z - 0.5) * 0.15, len: Math.min(f.up - 0.03, 0.06 + 0.08 * z) });
        }
        spans.push(Object.assign({ x0: f.x0, x1: f.x1, h: top, mat: f.mat, vines }, f.mat === 'plank' ? { base: ch } : {}));
        sx0 = f.x1;
        jumps.push(J(f.x0 - 0.35, f.x0 + 0.3, ch, top, top + 0.15, 'step'));
        jumps.push(J(f.x1 - 0.35, f.x1 + 0.3, top, ch, top + 0.15, 'step'));
      }
    }
    close(X + LEG);
    return { i, x0: X, len: LEG, spans, gaps, bumps, jumps, duel: { x0: X + DUEL, x1: X + LEG, h: ch }, h1: ch, n };
  }

  /** the problems of a leg ([] = fine) */
  function check(L) {
    const P = [], X = L.x0, near = (a, b) => Math.abs(a - b) < 1e-6;
    const inWin = (a, b) => a >= X + 1 - 1e-6 && b <= X + 5 + 1e-6;
    if (L.len !== LEG) P.push('length ' + L.len);
    const SP = L.spans || [], GP = L.gaps || [], BU = L.bumps || [];
    if (!SP.length) return P.concat('no ground');
    if (!near(SP[0].x0, X) || !near(SP[SP.length - 1].x1, X + LEG)) P.push('ground does not cover the leg');
    for (const s of SP) {
      if (!['ground', 'rock', 'plank'].includes(s.mat)) P.push('material ' + s.mat);
      if (s.h < LO - 1e-6 || s.h > HI + 1e-6) P.push('out of the height band: ' + s.h.toFixed(2));
      if (!(s.x1 > s.x0)) P.push('empty span');
      if (s.mat === 'plank' && s.base != null && s.base > s.h + 1e-6) P.push('plank below its ground');
    }
    const edges = []; // x of every place where the ground changes, with what
    for (let k = 1; k < SP.length; k++) {
      const a = SP[k - 1], b = SP[k];
      if (near(a.x1, b.x0)) {
        const d = Math.abs(b.h - a.h);
        if (d > 0.3 + 1e-6) P.push('step > 0.3: ' + d.toFixed(2));
        if (d > 1e-6) edges.push({ x0: a.x1, x1: a.x1, what: 'step' });
      } else {
        const g = GP.find(z => near(z.x0, a.x1) && near(z.x1, b.x0));
        if (!g) { P.push('hole in the ground at ' + a.x1.toFixed(2)); continue; }
        if (g.x1 - g.x0 > 0.9 + 1e-6) P.push('gap > 0.9: ' + (g.x1 - g.x0).toFixed(2));
        if (!near(a.h, b.h) || !near(g.h, a.h)) P.push('gap not level');
        edges.push({ x0: g.x0, x1: g.x1, what: 'gap' });
      }
    }
    for (const b of BU) {
      if (b.top > 0.15 + 1e-6) P.push('hop obstacle > 0.15: ' + b.top.toFixed(2));
      edges.push({ x0: b.x0, x1: b.x1, what: 'bump' });
    }
    edges.sort((p, q) => p.x0 - q.x0);
    for (const e of edges) if (!inWin(e.x0, e.x1)) P.push('feature within 1 H of a duel floor at ' + e.x0.toFixed(2));
    // features at least 1 H apart (a ledge is at least 1 H long, so its two edges keep that distance too)
    for (let k = 1; k < edges.length; k++) if (edges[k].x0 - edges[k - 1].x1 < 1 - 1e-6) P.push('features closer than 1 H');
    const surf = x => { if (GP.some(g => x > g.x0 + 1e-6 && x < g.x1 - 1e-6)) return null; const s = SP.find(z => x >= z.x0 - 1e-6 && x <= z.x1 + 1e-6); return s ? s : null; };
    for (const j of L.jumps || []) {
      const s0 = surf(j.x0), s1 = surf(j.x1);
      if (!s0 || !near(s0.h, j.h0)) P.push('take-off not on its ground at ' + j.x0.toFixed(2));
      if (!s1 || !near(s1.h, j.h1)) P.push('landing not on a span at ' + j.x1.toFixed(2));
      else { // at least 0.2 H of the same ground after the landing
        const stop = edges.find(e => e.x0 > j.x1 - 1e-6 && e.x0 < j.x1 + 0.2 - 1e-6);
        if (stop) P.push('less than 0.2 H of ground after the landing at ' + j.x1.toFixed(2));
      }
      const top = Math.max(j.h0, j.h1), bump = BU.find(b => b.x0 > j.x0 && b.x1 < j.x1);
      if (j.apex > top + (bump ? bump.top + 0.08 : 0.15) + 1e-6) P.push('jump too high at ' + j.x0.toFixed(2));
      if (j.apex < top + (bump ? bump.top : 0) - 1e-6) P.push('jump too low at ' + j.x0.toFixed(2));
    }
    for (const e of edges) { // every feature has its jump
      const ok = (L.jumps || []).some(j => j.x0 < e.x0 - 1e-6 && j.x1 > e.x1 + 1e-6);
      if (!ok) P.push('feature without a jump at ' + e.x0.toFixed(2));
    }
    const D = L.duel;
    if (!D || !near(D.x0, X + DUEL) || !near(D.x1 - D.x0, 2)) P.push('duel floor not 2 H at the end');
    else {
      if (SP.some(s => s.x1 > D.x0 + 1e-6 && s.x0 < D.x1 - 1e-6 && !near(s.h, D.h))) P.push('duel floor not flat');
      if (edges.some(e => e.x1 > D.x0 - 1 + 1e-6)) P.push('feature within 1 H of the duel floor');
      if (!near(L.h1, D.h)) P.push('end height is not the duel floor');
    }
    return P;
  }

  /* ---------------------------------------------------------------- the hero's path through one leg */
  /** the motion of one leg: 8 H in 5 s, speed up in 0.3 s and down in 0.5 s; jumps at 1.6 H/s, the runs between them a bit
      faster so the leg still takes 5 s. flat: the hero's jump frames rise by themselves (only the height change is drawn) */
  function planOf(L, start, flat) {
    const end = start + LEG, js = (L.jumps || []).map(j => flat ? Object.assign({}, j, { apex: Math.max(j.h0, j.h1) }) : j);
    const jl = js.reduce((s, j) => s + (j.x1 - j.x0), 0);
    const v = (LEG - jl) / (4.6 - jl / JUMP_V), xa = start + 0.15 * v, xd = end - 0.25 * v, segs = [], ev = [];
    let x = xa, t = 0.3;
    for (const j of js) {
      if (j.x0 > x) { const d = (j.x0 - x) / v; segs.push({ t0: t, t1: t + d, x0: x, x1: j.x0 }); t += d; }
      const d = (j.x1 - j.x0) / JUMP_V; segs.push({ t0: t, t1: t + d, x0: j.x0, x1: j.x1, j }); t += d; x = j.x1;
      ev.push({ x: j.x0, up: true, j }, { x: j.x1, up: false, j });
    }
    segs.push({ t0: t, t1: 4.5, x0: x, x1: xd });
    return { start, end, v, segs, ev, jumps: js };
  }
  /** world x at leg time ts (seconds) */
  function posAt(p, ts) {
    if (ts <= 0) return p.start;
    if (ts < 0.3) return p.start + 0.5 * (p.v / 0.3) * ts * ts;
    if (ts >= 5) return p.end;
    if (ts > 4.5) { const r = 5 - ts; return p.end - 0.5 * (p.v / 0.5) * r * r; }
    for (let k = 0; k < p.segs.length; k++) {
      const s = p.segs[k];
      if (ts <= s.t1 || k === p.segs.length - 1) return s.x0 + (s.x1 - s.x0) * (s.t1 > s.t0 ? clamp01((ts - s.t0) / (s.t1 - s.t0)) : 1);
    }
    return p.end;
  }
  /** where the jump peaks (share of its length): one parabola from h0 through the apex to h1 */
  function apexK(j) {
    const d0 = Math.max(0, j.apex - j.h0), d1 = Math.max(0, j.apex - j.h1);
    return d0 + d1 < EPS ? 0.5 : Math.sqrt(d0) / (Math.sqrt(d0) + Math.sqrt(d1));
  }
  /** the feet's height at share k of jump j */
  function arcY(j, k) {
    const d0 = Math.max(0, j.apex - j.h0), d1 = Math.max(0, j.apex - j.h1);
    if (d0 + d1 < EPS) return j.h0;
    const sp = apexK(j);
    if (k <= sp) { const u = sp > 0 ? 1 - k / sp : 0; return j.apex - d0 * u * u; }
    const u = (k - sp) / (1 - sp); return j.apex - d1 * u * u;
  }

  /* ---------------------------------------------------------------- drawing parts (RN.test.parts wraps them) */
  // v: the view of one frame: { cx, W, Hh, A, camX, camY, rest, col, clock, sx(x) -> px, sy(h) -> px }
  const HEART = 'M12 21 C5.5 16 1 12.2 1 7.4 C1 4 3.5 1.5 6.6 1.5 C8.8 1.5 10.8 2.8 12 4.7 C13.2 2.8 15.2 1.5 17.4 1.5 C20.5 1.5 23 4 23 7.4 C23 12.2 18.5 16 12 21 Z';
  const SHARDS = [[-0.24, 0.3, 0.12, -0.05], [-0.1, 0.35, 0.14, -0.01], [0.04, 0.36, 0.12, 0.02], [0.17, 0.32, 0.12, 0.04], [0.3, 0.24, 0.1, 0.06], [-0.22, 0.04, 0.08, -0.03], [0.23, 0.04, 0.07, 0.03]];
  const CROWN = [[-0.36, 0.29, 0.08], [-0.3, 0.36, 0.1], [-0.14, 0.4, 0.1], [0.06, 0.41, 0.09], [0.24, 0.38, 0.1], [0.34, 0.33, 0.09]];
  const P = {
    /** the whole canvas first (the stage never clears it): the scene's gradient */
    fill(v, sc) {
      const { cx, W, Hh } = v, gr = (sc && sc.grad) || ['#7fb3d5', '#d6c9a8'];
      const g = cx.createLinearGradient(0, 0, 0, Hh); g.addColorStop(0, gr[0]); g.addColorStop(1, gr[1]);
      cx.fillStyle = g; cx.fillRect(-16, -16, W + 32, Hh + 32);
    },
    /** far layer at 0.15 of the camera: the scene picture (cover W x 1.3 Hh, every second copy mirrored), else hills */
    far(v, sc) {
      const { cx, W, Hh } = v, bg = sc && sc.bg;
      if (bg && bg.complete && bg.naturalWidth) {
        const s = Math.max(W / bg.naturalWidth, 1.3 * Hh / bg.naturalHeight), w = bg.naturalWidth * s, h = bg.naturalHeight * s;
        const ox = -0.15 * v.camX * Hh, y = Hh / 2 - h / 2 + 0.15 * v.camY * Hh;
        let k = Math.floor(-ox / w);
        for (let x = ox + k * w; x < W; x += w, k++) {
          if (k % 2 === 0) cx.drawImage(bg, x, y, w + 0.5, h);
          else { cx.save(); cx.translate(x + w + 0.5, y); cx.scale(-1, 1); cx.drawImage(bg, 0, 0, w + 0.5, h); cx.restore(); }
        }
        return;
      }
      const gr = (sc && sc.grad) || ['#7fb3d5', '#d6c9a8'];
      P.hill(v, v.rest - 0.32, 0.07, mix(gr[1], v.col, 0.25), 1.7, 0.4);
      P.hill(v, v.rest - 0.17, 0.06, mix(gr[1], shade(v.col, -0.3), 0.45), 1.1, 2.1);
    },
    /** one soft hill band at 0.3 of the camera; its top fades out (a gradient, no blur) */
    hill(v, y0, amp, colr, freq, ph) {
      const { cx, W, Hh } = v, ox = 0.3 * v.camX, oy = 0.3 * v.camY, step = Math.max(8, W / 40);
      cx.beginPath(); cx.moveTo(-16, Hh + 16);
      for (let x = -16; x <= W + 16 + step; x += step) {
        const wx = x / Hh + ox;
        cx.lineTo(x, (y0 + oy + amp * (0.6 * Math.sin(wx * freq + ph) + 0.4 * Math.sin(wx * freq * 2.3 + ph * 1.7))) * Hh);
      }
      cx.lineTo(W + 16 + step, Hh + 16); cx.closePath();
      const g = cx.createLinearGradient(0, (y0 + oy - amp) * Hh, 0, (y0 + oy + amp + 0.14) * Hh);
      g.addColorStop(0, rgba(colr, 0.15)); g.addColorStop(0.4, rgba(colr, 0.8)); g.addColorStop(1, rgba(colr, 0.95));
      cx.fillStyle = g; cx.fill();
    },
    /** the course: the start floor and the kept legs (ground, rock, planks on posts, vines, logs, water in the gaps) */
    course(v, list) {
      const { cx, Hh } = v, L = v.camX - 0.5, R = v.camX + v.A + 0.5, bottom = Hh + 16, sx = v.sx, sy = v.sy;
      const top = shade(v.col, 0.3), soil = shade(v.col, -0.42), deep = shade(v.col, -0.58);
      const rockC = mix('#8d9096', v.col, 0.22), rockTop = shade(rockC, 0.28), lw = Math.max(1, Hh * 0.008);
      const spans = [{ x0: -60, x1: 0, h: 0, mat: 'ground' }], gaps = [], bumps = [];
      for (const l of list) { for (const s of l.spans) spans.push(s); for (const g of l.gaps) gaps.push(g); for (const b of l.bumps) bumps.push(b); }
      const vis = o => o.x1 > L && o.x0 < R;
      // dark water at the bottom of the gaps (the walls are the ground's own sides)
      for (const g of gaps) if (vis(g)) {
        const y = sy(g.h - 0.1); if (y >= bottom) continue;
        const gr = cx.createLinearGradient(0, y, 0, y + 0.2 * Hh); gr.addColorStop(0, '#3f82b0'); gr.addColorStop(0.12, '#1d4a6e'); gr.addColorStop(1, '#0c2234');
        cx.fillStyle = gr; cx.fillRect(sx(g.x0) - 1, y, sx(g.x1) - sx(g.x0) + 2, bottom - y);
      }
      // solid ground down to the bottom; under a plank the ground below it; neighbours of one kind and height merge
      const cols = [];
      for (const s of spans) {
        if (!vis(s)) continue;
        const kind = s.mat === 'rock' ? 'rock' : 'ground', h = s.mat === 'plank' && s.base != null ? s.base : s.h, c = cols[cols.length - 1];
        if (c && c.kind === kind && Math.abs(c.h - h) < EPS && Math.abs(c.x1 - s.x0) < EPS) c.x1 = s.x1; else cols.push({ x0: s.x0, x1: s.x1, h, kind });
      }
      for (const c of cols) {
        const x0 = sx(c.x0), w = sx(c.x1) - x0 + 0.5, y = sy(c.h);
        if (y >= bottom) continue;
        cx.fillStyle = c.kind === 'rock' ? rockC : soil; cx.fillRect(x0, y, w, bottom - y);
        cx.fillStyle = c.kind === 'rock' ? rockTop : top; cx.fillRect(x0, y, w, 0.05 * Hh);
      }
      cx.fillStyle = deep; cx.beginPath(); // deeper soil, one path for all
      for (const c of cols) if (c.kind === 'ground') { const y = sy(c.h) + 0.15 * Hh; if (y < bottom) cx.rect(sx(c.x0), y, sx(c.x1) - sx(c.x0) + 0.5, bottom - y); }
      cx.fill();
      cx.strokeStyle = shade(rockC, -0.35); cx.lineWidth = lw; cx.beginPath(); // cracks in the rock
      for (const c of cols) if (c.kind === 'rock') { const x = sx(c.x0), w = sx(c.x1) - x, y = sy(c.h); cx.moveTo(x + w * 0.3, y + 0.06 * Hh); cx.lineTo(x + w * 0.38, y + 0.13 * Hh); cx.lineTo(x + w * 0.3, y + 0.2 * Hh); cx.moveTo(x + w * 0.72, y + 0.08 * Hh); cx.lineTo(x + w * 0.66, y + 0.16 * Hh); }
      cx.stroke();
      // planks on posts
      const planks = spans.filter(s => s.mat === 'plank' && vis(s));
      if (planks.length) {
        cx.fillStyle = '#6b4423'; cx.beginPath();
        for (const s of planks) {
          const base = s.base != null ? s.base : s.h - 0.3, n = s.x1 - s.x0 > 1.1 ? 3 : 2;
          for (let k = 0; k < n; k++) { const px = s.x0 + 0.08 + (s.x1 - s.x0 - 0.16) * k / (n - 1); cx.rect(sx(px) - 0.018 * Hh, sy(s.h), 0.036 * Hh, sy(base) - sy(s.h) + 0.02 * Hh); }
        }
        cx.fill();
        cx.fillStyle = '#b07a42'; cx.strokeStyle = '#5c3b1c'; cx.lineWidth = lw; cx.beginPath();
        for (const s of planks) cx.rect(sx(s.x0), sy(s.h), sx(s.x1) - sx(s.x0), 0.05 * Hh);
        cx.fill(); cx.stroke();
      }
      // vines hanging from the ledges
      const ledges = spans.filter(s => s.vines && vis(s));
      if (ledges.length) {
        cx.strokeStyle = '#3b7d34'; cx.lineWidth = Math.max(1.5, Hh * 0.012); cx.beginPath();
        const leaves = [];
        for (const s of ledges) for (const vn of s.vines) {
          const x = sx(s.x0 + (s.x1 - s.x0) * vn.u), y0 = sy(s.h) + (s.mat === 'plank' ? 0.05 : 0.02) * Hh, y1 = y0 + vn.len * Hh;
          cx.moveTo(x, y0); cx.quadraticCurveTo(x + 0.02 * Hh, (y0 + y1) / 2, x, y1);
          leaves.push([x + 0.012 * Hh, y0 + (y1 - y0) * 0.45], [x - 0.01 * Hh, y0 + (y1 - y0) * 0.8], [x, y1]);
        }
        cx.stroke();
        cx.fillStyle = '#5cb04e'; cx.beginPath();
        for (const [x, y] of leaves) { const r = 0.014 * Hh; cx.moveTo(x + r, y); cx.ellipse(x, y, r, r * 0.65, 0, 0, Math.PI * 2); }
        cx.fill();
      }
      // logs and rocks to hop over
      const logs = bumps.filter(b => vis(b) && b.mat === 'log'), rocks = bumps.filter(b => vis(b) && b.mat !== 'log');
      if (logs.length) {
        cx.fillStyle = '#8b5a2b'; cx.strokeStyle = '#4a2c12'; cx.lineWidth = lw; cx.beginPath();
        for (const b of logs) { const x0 = sx(b.x0), x1 = sx(b.x1), yt = sy(b.h + b.top), yb = sy(b.h), r = (yb - yt) / 2; cx.moveTo(x0 + r, yt); cx.lineTo(x1 - r, yt); cx.arc(x1 - r, yt + r, r, -Math.PI / 2, Math.PI / 2); cx.lineTo(x0 + r, yb); cx.arc(x0 + r, yt + r, r, Math.PI / 2, Math.PI * 1.5); cx.closePath(); }
        cx.fill(); cx.stroke();
        cx.fillStyle = '#d2a56c'; cx.beginPath();
        for (const b of logs) { const x0 = sx(b.x0), yt = sy(b.h + b.top), r = (sy(b.h) - yt) / 2; cx.moveTo(x0 + r * 1.6, yt + r); cx.ellipse(x0 + r, yt + r, r * 0.6, r * 0.9, 0, 0, Math.PI * 2); }
        cx.fill(); cx.stroke();
      }
      if (rocks.length) {
        cx.fillStyle = rockC; cx.strokeStyle = shade(rockC, -0.4); cx.lineWidth = lw; cx.beginPath();
        for (const b of rocks) { const w = b.x1 - b.x0; cx.moveTo(sx(b.x0), sy(b.h)); cx.lineTo(sx(b.x0 + 0.08 * w), sy(b.h + 0.75 * b.top)); cx.lineTo(sx(b.x0 + 0.4 * w), sy(b.h + b.top)); cx.lineTo(sx(b.x0 + 0.8 * w), sy(b.h + 0.85 * b.top)); cx.lineTo(sx(b.x1), sy(b.h)); cx.closePath(); }
        cx.fill(); cx.stroke();
      }
    },
    /** the island's landmark at the gate: local units of H, u across (-0.45 .. 0.45), w up (0 .. 0.5); base centre at
        (bx, by) px; its door (0.22 x 0.34) in the base opens with open 0 .. 1 (doors swing, light inside) */
    landmark(v, kind, bx, by, open) {
      const { cx } = v, s = v.Hh, X = u => bx + u * s, Y = w => by - w * s;
      const body = shade(v.col, -0.35), dark = shade(v.col, -0.62), light = shade(v.col, 0.3);
      cx.lineJoin = 'round'; cx.lineWidth = Math.max(1, s * 0.008); cx.strokeStyle = dark;
      const poly = pts => { cx.moveTo(X(pts[0]), Y(pts[1])); for (let k = 2; k < pts.length; k += 2) cx.lineTo(X(pts[k]), Y(pts[k + 1])); cx.closePath(); };
      const box = (u0, w0, u1, w1) => cx.rect(X(u0), Y(w1), (u1 - u0) * s, (w1 - w0) * s);
      const door = () => {
        if (open > 0) { const g = cx.createLinearGradient(0, Y(0.34), 0, Y(0)); g.addColorStop(0, mix('#1e130b', '#fff4c4', open)); g.addColorStop(1, mix('#1e130b', '#f0a93a', open)); cx.fillStyle = g; }
        else cx.fillStyle = '#1e130b';
        cx.beginPath(); box(-0.11, 0, 0.11, 0.34); cx.fill();
        const lw = 0.11 * Math.cos(clamp01(open) * 1.35); // each leaf swings open on its outer hinge
        cx.fillStyle = '#7a4a22'; cx.strokeStyle = '#3d2410'; cx.beginPath(); box(-0.11, 0, -0.11 + lw, 0.34); box(0.11 - lw, 0, 0.11, 0.34); cx.fill(); cx.stroke();
        if (lw > 0.03) { cx.beginPath(); for (const u of [-0.11 + lw / 2, 0.11 - lw / 2]) { cx.moveTo(X(u), Y(0.03)); cx.lineTo(X(u), Y(0.31)); } cx.stroke(); }
        cx.strokeStyle = dark;
      };
      if (kind === 'tempel') { // stepped base, columns, pediment
        cx.fillStyle = body; cx.beginPath(); box(-0.36, 0.07, 0.36, 0.36); cx.fill();
        door();
        cx.fillStyle = light; cx.beginPath();
        box(-0.45, 0, 0.45, 0.035); box(-0.41, 0.035, 0.41, 0.07);
        for (const u of [-0.32, -0.16, 0.16, 0.32]) { box(u - 0.03, 0.07, u + 0.03, 0.34); box(u - 0.042, 0.34, u + 0.042, 0.36); }
        box(-0.42, 0.36, 0.42, 0.4);
        cx.fill(); cx.stroke();
        cx.beginPath(); poly([-0.44, 0.4, 0, 0.5, 0.44, 0.4]); cx.fill(); cx.stroke();
        cx.fillStyle = body; cx.beginPath(); poly([-0.33, 0.415, 0, 0.48, 0.33, 0.415]); cx.fill();
      } else if (kind === 'kristall') { // rock mound, cave mouth, glowing crystal shards
        const rock = shade(mix('#80858c', v.col, 0.3), -0.15);
        cx.fillStyle = rock; cx.beginPath();
        cx.moveTo(X(-0.45), Y(0)); cx.quadraticCurveTo(X(-0.42), Y(0.26), X(-0.2), Y(0.34)); cx.quadraticCurveTo(X(0), Y(0.42), X(0.2), Y(0.33)); cx.quadraticCurveTo(X(0.42), Y(0.25), X(0.45), Y(0)); cx.closePath();
        cx.fill(); cx.stroke();
        door();
        const pulse = 0.5 + 0.25 * Math.sin(v.clock / 500), g = cx.createRadialGradient(X(0), Y(0.38), 0, X(0), Y(0.38), 0.12 * s);
        g.addColorStop(0, rgba('#c8fdff', pulse)); g.addColorStop(1, rgba('#c8fdff', 0));
        cx.fillStyle = g; cx.beginPath(); cx.arc(X(0), Y(0.38), 0.12 * s, 0, Math.PI * 2); cx.fill();
        cx.fillStyle = mix('#a4f2ef', v.col, 0.15); cx.strokeStyle = shade(v.col, -0.45); cx.beginPath();
        for (const [u, w, h, t] of SHARDS) poly([u - 0.025, w, u + t * 0.5 - 0.03, w + h * 0.6, u + t, w + h, u + t * 0.5 + 0.03, w + h * 0.6, u + 0.025, w]);
        cx.fill(); cx.stroke();
      } else if (kind === 'leuchtturm') { // tapered striped tower, lamp room, light beam
        const a = 0.3 + 0.12 * Math.sin(v.clock / 450), g = cx.createRadialGradient(X(0), Y(0.415), 0, X(0), Y(0.415), 0.45 * s);
        g.addColorStop(0, rgba('#fff3b0', a + 0.25)); g.addColorStop(1, rgba('#fff3b0', 0));
        cx.fillStyle = g; cx.beginPath(); poly([0, 0.43, -0.45, 0.47, -0.45, 0.37, 0, 0.4]); poly([0, 0.4, 0.45, 0.37, 0.45, 0.47, 0, 0.43]); cx.fill();
        cx.fillStyle = mix('#7d8288', v.col, 0.2); cx.beginPath();
        cx.moveTo(X(-0.34), Y(0)); cx.quadraticCurveTo(X(-0.3), Y(0.07), X(0), Y(0.07)); cx.quadraticCurveTo(X(0.3), Y(0.07), X(0.34), Y(0)); cx.closePath(); cx.fill();
        const hw = w => 0.2 - 0.08 * (w - 0.04) / 0.32;
        cx.fillStyle = '#f3eee4'; cx.beginPath(); poly([-hw(0.04), 0.04, hw(0.04), 0.04, hw(0.36), 0.36, -hw(0.36), 0.36]); cx.fill(); cx.stroke();
        cx.fillStyle = body; cx.beginPath(); for (const [w0, w1] of [[0.12, 0.19], [0.26, 0.32]]) poly([-hw(w0), w0, hw(w0), w0, hw(w1), w1, -hw(w1), w1]); cx.fill();
        door();
        cx.fillStyle = dark; cx.beginPath(); box(-0.15, 0.36, 0.15, 0.385); poly([-0.11, 0.45, 0.11, 0.45, 0, 0.5]); cx.fill();
        cx.fillStyle = '#ffe58a'; cx.beginPath(); box(-0.075, 0.385, 0.075, 0.45); cx.fill(); cx.stroke();
      } else if (kind === 'baumhaus') { // thick trunk with the door, a hut in the crown, a rope ladder
        cx.fillStyle = '#6b4423'; cx.beginPath(); poly([-0.27, 0, 0.27, 0, 0.2, 0.05, 0.13, 0.36, -0.13, 0.36, -0.2, 0.05]); cx.fill(); cx.stroke();
        door();
        cx.fillStyle = mix(shade(v.col, -0.3), '#3d7a35', 0.55); cx.beginPath();
        for (const [u, w, r] of CROWN) { cx.moveTo(X(u + r), Y(w)); cx.arc(X(u), Y(w), r * s, 0, Math.PI * 2); }
        cx.fill();
        cx.fillStyle = '#9a6a3a'; cx.beginPath(); box(-0.06, 0.33, 0.2, 0.42); cx.fill(); cx.stroke();
        cx.fillStyle = body; cx.beginPath(); poly([-0.09, 0.42, 0.23, 0.42, 0.07, 0.49]); cx.fill(); cx.stroke();
        cx.fillStyle = '#ffe58a'; cx.beginPath(); box(0.03, 0.355, 0.09, 0.395); cx.fill();
        cx.strokeStyle = '#c8a16a'; cx.beginPath();
        for (const u of [0.15, 0.2]) { cx.moveTo(X(u), Y(0.33)); cx.lineTo(X(u), Y(0.01)); }
        for (let w = 0.04; w < 0.32; w += 0.045) { cx.moveTo(X(0.15), Y(w)); cx.lineTo(X(0.2), Y(w)); }
        cx.stroke();
      } else { // bogen: a stone arch gate
        cx.fillStyle = mix('#9a958c', v.col, 0.3); cx.beginPath();
        cx.moveTo(X(-0.34), Y(0)); cx.lineTo(X(-0.34), Y(0.32)); cx.ellipse(X(0), Y(0.32), 0.34 * s, 0.18 * s, 0, Math.PI, 0); cx.lineTo(X(0.34), Y(0)); cx.closePath();
        cx.fill(); cx.stroke();
        cx.fillStyle = '#1e130b'; cx.beginPath();
        cx.moveTo(X(-0.14), Y(0)); cx.lineTo(X(-0.14), Y(0.32)); cx.ellipse(X(0), Y(0.32), 0.14 * s, 0.09 * s, 0, Math.PI, 0); cx.lineTo(X(0.14), Y(0)); cx.closePath();
        cx.fill();
        door();
        cx.beginPath(); for (const w of [0.08, 0.16, 0.24]) { cx.moveTo(X(-0.34), Y(w)); cx.lineTo(X(-0.14), Y(w)); cx.moveTo(X(0.14), Y(w)); cx.lineTo(X(0.34), Y(w)); } cx.stroke();
        cx.fillStyle = light; cx.beginPath(); poly([-0.05, 0.41, 0.05, 0.41, 0.065, 0.5, -0.065, 0.5]); cx.fill(); cx.stroke();
      }
    },
    /** a signpost on the duel floor (a study card: 📖) */
    sign(v, text, x, h) {
      const { cx } = v, s = v.Hh, bx = v.sx(x), by = v.sy(h);
      cx.fillStyle = '#6b4423'; cx.beginPath(); cx.rect(bx - 0.014 * s, by - 0.2 * s, 0.028 * s, 0.2 * s); cx.fill();
      cx.fillStyle = '#e0bb84'; cx.strokeStyle = '#6b4423'; cx.lineWidth = Math.max(1, s * 0.01); cx.beginPath(); cx.rect(bx - 0.1 * s, by - 0.31 * s, 0.2 * s, 0.13 * s); cx.fill(); cx.stroke();
      cx.font = `${Math.round(s * 0.09)}px system-ui, "Noto Color Emoji", sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillStyle = '#3d2410';
      cx.fillText(text, bx, by - 0.245 * s);
    },
    /** a pickup on the path (or on its way there): a gold slice, or the loot picture (else its emoji) */
    pick(v, p) {
      const { cx } = v, s = v.Hh;
      let x = p.x, h = p.h + 0.07;
      if (p.state === 'fly') { const k = clamp01((v.clock - p.t0) / p.dur); x = p.fx + (p.x - p.fx) * k; h = p.fy + (h - p.fy) * k + Math.sin(Math.PI * k) * 0.35; }
      else if (!p.still) h += Math.sin(v.clock / 300 + p.x * 3) * 0.012;
      const X = v.sx(x), Y = v.sy(h);
      if (p.kind === 'loot') {
        const im = p.url && typeof ST !== 'undefined' && ST.image ? ST.image(p.url) : null;
        if (im && im.complete && im.naturalWidth) { const hh = 0.13 * s, ww = hh * im.naturalWidth / im.naturalHeight; cx.drawImage(im, X - ww / 2, Y - hh / 2, ww, hh); }
        else { cx.font = `${Math.round(s * 0.12)}px system-ui, "Noto Color Emoji", sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(p.emoji || '🎁', X, Y); }
        return;
      }
      const r = 0.08 * s, cy = Y + r * 0.45;
      const g = cx.createLinearGradient(0, cy - r, 0, cy); g.addColorStop(0, '#fff1a8'); g.addColorStop(1, '#e0a412');
      cx.fillStyle = g; cx.strokeStyle = '#a86b00'; cx.lineWidth = Math.max(1, s * 0.008);
      cx.beginPath(); cx.moveTo(X, cy); cx.arc(X, cy, r, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45); cx.closePath(); cx.fill(); cx.stroke();
    },
    /** in front of the fighters: smoke, sparkles, the sleeper's 💤 and the fade between two spots */
    front(v, st, sc) {
      const { cx, W, Hh } = v;
      for (const f of st.fx) {
        const k = (v.clock - f.t0) / f.dur; if (k < 0 || k >= 1) continue;
        const X = v.sx(f.x), Y = v.sy(f.h);
        if (f.kind === 'smoke') {
          const g = cx.createRadialGradient(X, Y, 0, X, Y, 0.32 * Hh); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#9aa1aa');
          cx.globalAlpha = 0.9 * (1 - k); cx.fillStyle = g; cx.beginPath();
          for (const p of f.puffs) { const r = p.r * (0.6 + 0.8 * k) * Hh, px = X + p.dx * (0.5 + k) * Hh, py = Y - (p.dy + 0.12 * k) * Hh; cx.moveTo(px + r, py); cx.arc(px, py, r, 0, Math.PI * 2); }
          cx.fill(); cx.globalAlpha = 1;
        } else {
          const r = Hh * 0.07 * Math.sin(Math.PI * k);
          cx.fillStyle = '#fff6b0'; cx.beginPath(); cx.moveTo(X, Y - r);
          for (let i = 1; i < 8; i++) { const a = -Math.PI / 2 + i * Math.PI / 4, rr = i % 2 ? r * 0.3 : r; cx.lineTo(X + Math.cos(a) * rr, Y + Math.sin(a) * rr); }
          cx.closePath(); cx.fill();
        }
      }
      const z = st.sleeper;
      if (z && sc && z === sc.foe && !z.hidden) {
        const D = tall(z) * Hh, ph = st.still ? 0 : (v.clock % 1600) / 1600, fy = z.feet != null ? z.feet * Hh : v.ground * Hh;
        cx.globalAlpha = 1 - ph * 0.7; cx.font = `${Math.round(Hh * 0.1)}px system-ui, "Noto Color Emoji", sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle';
        cx.fillText('💤', (z.x + (z.kb || 0)) * W + 0.2 * D, fy - 0.6 * D - ph * 0.1 * Hh); cx.globalAlpha = 1;
      }
      if (st.run && st.run.fade) { const k = clamp01(st.run.t / st.run.dur); cx.fillStyle = `rgba(12,16,28,${(1 - Math.abs(2 * k - 1)).toFixed(3)})`; cx.fillRect(-16, -16, W + 32, Hh + 32); }
    },
  };

  /* ---------------------------------------------------------------- the course of one stage */
  const INNER = new WeakMap(); // course -> its inner tick and peek (RN.test only)
  /** o: { seed, subj, kind, sound(k) } with k 'hop' | 'pick'. Pass course.layer to ST.mount. */
  function course(o) {
    o = o || {};
    const seed = o.seed >>> 0, subj = String(o.subj == null ? '' : o.subj), col = colourOf(subj);
    const sound = typeof o.sound === 'function' ? o.sound : null;
    const tone = k => { try { if (sound) sound(k); } catch (e) { /* a sound never stops the course */ } };
    const fxr = prng((seed ^ hash('fx')) >>> 0); // smoke and sparkles
    const kept = new Map();                       // leg index -> leg: the last, the current and the next
    const st = {
      clock: 0, last: null, A: 2, Hh: 0, rest: REST,
      heroX: -1.6, camX: -2, camY: 0,             // the world: hero spot, camera (left edge x, height at the rest line)
      run: null, gate: null, sign: null, pick: [], fx: [], anims: [], sleeper: null, still: false,
    };
    const make = i => {
      if (!kept.has(i)) { const prev = i > 0 ? make(i - 1) : null; kept.set(i, leg(seed, i, prev ? prev.h1 : 0)); }
      return kept.get(i);
    };
    const spotOf = i => i < 0 ? -1.6 : LEG * i + SPOT;     // the hero's spot after leg i (-1: the start floor)
    const floorH = i => i < 0 ? 0 : make(i).duel.h;
    const scrY = h => st.rest - (h - st.camY);              // screen share of a world height
    const mine = () => { const s = typeof ST !== 'undefined' && ST && typeof ST.scene === 'function' ? ST.scene() : null; return s && s.layer === c.layer ? s : null; };
    function groundAt(x) {
      if (x <= 0) return 0;
      const L = kept.get(Math.floor(x / LEG)); if (!L) return null;
      for (const g of L.gaps) if (x > g.x0 && x < g.x1) return null;
      for (const s of L.spans) if (x >= s.x0 - EPS && x <= s.x1 + EPS) return s.h;
      return null;
    }
    function spark(x, h) { st.fx.push({ kind: 'spark', x, h, t0: st.clock, dur: 380 }); }
    function smoke(x, h) {
      const puffs = [];
      for (let k = 0; k < 6; k++) puffs.push({ dx: (fxr() - 0.5) * 0.3, dy: fxr() * 0.16, r: 0.05 + 0.05 * fxr() });
      st.fx.push({ kind: 'smoke', x, h, t0: st.clock, dur: 700, puffs });
    }
    /** pickups up to world x vanish (with a sparkle and the 'pick' sound unless silent) */
    function collect(x, silent) {
      for (const p of st.pick) if (p.x <= x + 1e-6) { p.state = 'gone'; if (!silent) { spark(p.x, p.h + 0.07); tone('pick'); } }
      st.pick = st.pick.filter(p => p.state !== 'gone');
    }
    function setAspect(A, sc) {
      if (Math.abs(A - st.A) < 1e-6) return;
      const old = st.A; st.A = A; st.camX = st.heroX - 0.2 * A;
      if (st.run || !sc || c.legs === 0) return;
      // at rest (a turned phone): the bad guy and the coin keep their world spots
      const h0 = 0.2 + 1.2 / old, h1 = 0.2 + 1.2 / A, f = sc.foe;
      if (f && Math.abs(f.home - h0) < 1e-6) { if (Math.abs(f.x - h0) < 1e-6) f.x = h1; f.home = h1; }
      if (sc.coin && Math.abs(sc.coin.x - (0.2 + h0) / 2) < 1e-6) sc.coin.x = (0.2 + h1) / 2;
    }
    /** both fighters during a leg: the hero at share 0.2 on his path, the bad guy at his world spot */
    function place(sc, r, y) {
      const h = sc.hero, f = r.foe;
      h.x = 0.2; h.lift = 0; h.feet = scrY(y);
      const g = groundAt(st.heroX); h.shadow = g == null ? null : scrY(g);
      if (f) { f.x = (LEG * r.i + FOE - st.camX) / st.A; f.lift = 0; f.feet = f.shadow = scrY(floorH(r.i)); }
    }
    /** the arrival picture: camera at rest, hero idle at his home, the bad guy at his (asleep or dizzy if so) */
    function arrivePose(sc, r) {
      st.heroX = spotOf(r.i); st.camY = floorH(r.i); st.camX = st.heroX - 0.2 * st.A;
      const h = sc.hero, f = r.foe;
      h.x = h.home = 0.2; h.feet = null; h.shadow = undefined; h.lift = 0;
      if (h.anim !== 'idle') ST.play(h, 'idle', { loop: true });
      if (f) {
        f.home = f.x = 0.2 + 1.2 / st.A; f.feet = null; f.shadow = undefined; f.lift = 0;
        if (!f.down && !f.dizzy && f.anim !== 'idle') ST.play(f, 'idle', { loop: true });
      }
    }
    function finish(cut) {
      const r = st.run; if (!r) return;
      st.run = null;
      collect(spotOf(r.i), true); // what he did not pass any more (arrive() cut the leg)
      st.heroX = spotOf(r.i); st.camY = floorH(r.i); st.camX = st.heroX - 0.2 * st.A;
      const sc = mine(); if (sc) arrivePose(sc, r);
      c.arrived += 1;
      r.res();
    }
    function jumpAnim(h, j) {
      const an = ST.animOf(h, 'jump'), secs = (j.x1 - j.x0) / JUMP_V;
      if (an && an.key === 'jump') ST.play(h, 'jump', { loop: false, speed: (an.frames.length / (an.fps || 10)) / secs }); // one cycle per jump
      else ST.play(h, 'jump', { loop: true }); // the fallback run or idle loops
    }
    function move(sc, r, dt) {
      const p = r.plan, x = posAt(p, r.t / 1000), h = sc.hero;
      while (r.e < p.ev.length && x >= p.ev[r.e].x - 1e-9) {
        const e = p.ev[r.e++];
        if (e.up) { r.air = e.j; tone('hop'); jumpAnim(h, e.j); }
        else { r.air = null; r.gh = e.j.h1; ST.play(h, 'run', { loop: true }); }
      }
      let y = r.gh, aim = r.gh;
      if (r.air) { const j = r.air, k = clamp01((x - j.x0) / (j.x1 - j.x0)); y = arcY(j, k); aim = k < apexK(j) ? Math.max(j.h0, j.h1) : j.h1; }
      st.heroX = x; st.camX = x - 0.2 * st.A;
      st.camY += (aim - st.camY) * (1 - Math.exp(-dt / CAM_MS));
      // P1: the eased camera never lets him leave the frame (head >= 0.08 H, feet <= 0.95 H; he is 0.54 H tall). This
      // matters on a step down, where the target drops to the lower ground at the apex while he is still high up
      st.camY = Math.min(Math.max(st.camY, y - (st.rest - 0.62)), y - (st.rest - 0.95));
      collect(x, false);
      place(sc, r, y);
    }
    /** one frame: the leg clock (at most 100 ms a frame), the leg, the moves, drops and the gate */
    function tick(t, W, Hh, sc) {
      let dt = st.last == null ? 0 : Math.min(100, Math.max(0, t - st.last)); st.last = t;
      if (typeof document !== 'undefined' && document.hidden) dt = 0;
      if (W >= 40 && Hh >= 20) { st.Hh = Hh; setAspect(W / Hh, sc); } // not the folded 1 px canvas (keyboard open)
      st.clock += dt;
      const r = st.run;
      if (r && sc) {
        r.t += dt;
        if (r.fade) {
          if (r.t >= r.dur / 2 && !r.snapped) { r.snapped = true; collect(spotOf(r.i), false); arrivePose(sc, r); }
          if (!r.snapped) place(sc, r, floorH(r.i - 1));
        } else move(sc, r, dt);
        if (r.t >= r.dur) finish(false);
      }
      for (const m of st.anims) {
        const k = clamp01((st.clock - m.t0) / m.dur), a = m.a;
        if (m.kind === 'poof') {
          if (k >= 0.25 && !m.smoked) { m.smoked = true; smoke(m.x, m.h); }
          a.alpha = k < 0.3 ? 1 : Math.max(0, 1 - (k - 0.3) / 0.45);
        } else if (m.kind === 'run') a.x = m.x0 + (m.x1 - m.x0) * k * k;
        else { a.x = m.x0 + (m.x1 - m.x0) * k; a.lift = Math.abs(Math.sin(k * Math.PI * 7)) * 0.025 * (st.Hh || 0); }
        if (k >= 1) { a.hidden = true; a.alpha = 1; a.lift = 0; m.done = true; m.res(); }
      }
      if (st.anims.length) st.anims = st.anims.filter(m => !m.done);
      const g = st.gate;
      if (g && g.p && g.open < 1) { g.open = clamp01((st.clock - g.t0) / 900); if (g.open >= 1) g.res(); }
      for (const p of st.pick) {
        if (p.state === 'fly' && st.clock - p.t0 >= p.dur) { p.state = 'rest'; p.t1 = st.clock; }
        if (p.state === 'rest' && p.gate && st.clock - p.t1 >= 900) { p.state = 'gone'; spark(p.x, p.h + 0.07); } // no next leg at the gate
      }
      if (st.pick.some(p => p.state === 'gone')) st.pick = st.pick.filter(p => p.state !== 'gone');
      if (st.fx.length) st.fx = st.fx.filter(f => st.clock - f.t0 < f.dur);
    }
    function view(cx, W, Hh) {
      return { cx, W, Hh, A: st.A, camX: st.camX, camY: st.camY, rest: st.rest, col, clock: st.clock, ground: ground(),
        sx: x => (x - st.camX) * Hh, sy: h => (st.rest - (h - st.camY)) * Hh };
    }
    function draw(cx, W, Hh, t, sc) {
      tick(t, W, Hh, sc);
      const v = view(cx, W, Hh), list = [...kept.keys()].sort((a, b) => a - b).map(k => kept.get(k));
      P.fill(v, sc);
      P.far(v, sc);
      P.course(v, list);
      const g = st.gate, L = st.camX - 0.6, R = st.camX + st.A + 0.6;
      if (g && kept.has(g.i)) { const x = LEG * g.i + MARK; if (x > L && x < R) P.landmark(v, g.kind, v.sx(x), v.sy(floorH(g.i)), g.open); }
      if (st.sign) { const f = st.sign.floor, x = f < 0 ? -1.6 + 1.2 : LEG * f + FOE; if (x > L && x < R) P.sign(v, st.sign.text, x, floorH(f)); }
      for (const p of st.pick) if (p.x > L - 1 && p.fx < R + 1) P.pick(v, p);
    }
    function front(cx, W, Hh, t, sc) { P.front(view(cx, W, Hh), st, sc); }
    /** the duel floor's screen line (share): 0.84 at rest */
    function ground() { return scrY(floorH(c.legs - 1)); }

    /* -------------------------------------------- what game.js calls */
    function approach(q) {
      q = q || {};
      if (st.run) arrive();                                   // 1. a leg still running ends in its arrival state
      const i = c.legs; c.legs += 1;
      make(i); make(i + 1);                                   // the next leg is there before it can come into view
      for (const k of [...kept.keys()]) if (k < i - 1) kept.delete(k);
      if (q.gate) { const d = api.dev && api.dev.landmark; st.gate = { i, kind: MARKS.includes(d) ? d : landmarkOf(subj), open: 0, t0: 0, p: null, res: null }; }
      st.sign = null; st.sleeper = null;
      const still = rm(), fade = !!q.calm || still;
      st.still = still;
      st.heroX = spotOf(i - 1); st.camX = st.heroX - 0.2 * st.A;
      const sc = mine();
      if (!sc) { st.heroX = spotOf(i); st.camY = floorH(i); st.camX = st.heroX - 0.2 * st.A; c.arrived += 1; return Promise.resolve(); }
      const h = sc.hero;                                      // 2. the hero stands up and runs (calm, reduced motion: idle)
      Object.assign(h, { down: false, dizzy: false, kb: 0, lift: 0, alpha: 1, dir: 1, feet: null, hidden: false });
      ST.play(h, fade ? 'idle' : 'run', { loop: true });
      if (sc.coin && sc.coin.state !== 'fly') sc.coin = null; // a coin left from the last question does not ride along
      const f = ST.setFoe(q.foe || {}, 0.2 + 1.2 / st.A);    // 3. the next bad guy waits at his spot ahead
      if (f) {
        if (q.calm) { f.down = true; ST.play(f, 'ko'); st.sleeper = f; }
        else if (q.gate && q.dizzy) ST.dizzy(f, true);
      }
      const an = ST.animOf(h, 'jump'), flat = !!(an && an.key === 'jump' && an.frames.some(fr => fr[5] > fr[3] * 1.05));
      return new Promise(res => {                              // 4. the leg runs in the frame loop; 5. arrival resolves
        st.run = { i, t: 0, fade, dur: fade ? FADE_MS : LEG_MS, res, foe: f, plan: fade ? null : planOf(make(i), spotOf(i - 1), flat), e: 0, air: null, gh: floorH(i - 1), snapped: false };
        place(sc, st.run, floorH(i - 1));
      });
    }
    /** ends a running leg at once in its arrival state; no leg: nothing */
    function arrive() { if (st.run) finish(true); }
    /** the bad guy goes up in smoke: K.O. pose, smoke, then hidden (0.7 s) */
    function poof(a) {
      if (!a || typeof a !== 'object') return Promise.resolve();
      const sc = mine();
      if (!sc || rm()) { a.hidden = true; a.dizzy = false; return Promise.resolve(); }
      a.dizzy = false; a.down = true; ST.play(a, 'ko');
      const x = st.camX + (a.x + (a.kb || 0)) * st.A, fh = a.feet != null ? st.camY + (st.rest - a.feet) : floorH(c.legs - 1);
      return new Promise(res => st.anims.push({ kind: 'poof', a, t0: st.clock, dur: 700, res, x, h: fh + 0.45 * tall(a) }));
    }
    /** he runs off to the right (0.7 s), or limps off (1.4 s), then hidden */
    function runOff(a, limp) {
      if (!a || typeof a !== 'object') return Promise.resolve();
      const sc = mine();
      if (!sc || rm()) { a.hidden = true; return Promise.resolve(); }
      a.dizzy = false; a.down = false; a.dir = 1; a.kb = 0;
      ST.play(a, limp ? 'walk' : 'run', { loop: true, speed: limp ? 0.7 : 1.4 });
      return new Promise(res => st.anims.push({ kind: limp ? 'limp' : 'run', a, t0: st.clock, dur: limp ? 1400 : 700, res, x0: a.x, x1: 1.08 + 0.5 * tall(a) / st.A }));
    }
    /** a Goldsplitter ('piece') or loot pops from the bad guy and lands on the path ahead (0.6 s); the hero picks it up
        on the next leg */
    function drop(kind, d) {
      const sc = mine(); if (!sc) return;
      d = d || {};
      const f = sc.foe, here = c.legs - 1, fx = f ? st.camX + (f.x + (f.kb || 0)) * st.A : st.heroX + 1.2;
      const k = st.pick.filter(p => p.floor === here).length;
      let x = Math.min(fx + 1.0, st.camX + st.A - 0.12) - 0.2 * k; // about 1 H ahead, but on the screen
      if (x < st.heroX + 0.4) x = st.heroX + 0.4;
      const gh = groundAt(x), rmNow = rm();
      st.pick.push({ kind: kind === 'loot' ? 'loot' : 'piece', url: d.url || null, emoji: d.emoji || '', x, h: gh == null ? floorH(here) : gh,
        fx, fy: floorH(here) + 0.3, t0: st.clock, dur: 600, t1: st.clock, state: rmNow ? 'rest' : 'fly', still: rmNow, floor: here, gate: !!(st.gate && st.gate.i === here) });
    }
    /** the gate opens (0.9 s, no sound); at once off the gate leg */
    function openGate() {
      const g = st.gate;
      if (!g || g.i !== c.legs - 1 || st.run || !mine()) return Promise.resolve();
      if (g.open >= 1) return Promise.resolve();
      if (rm()) { g.open = 1; if (g.res) g.res(); return Promise.resolve(); }
      if (!g.p) g.p = new Promise(res => { g.t0 = st.clock; g.res = res; });
      return g.p;
    }
    /** a signpost on the duel floor; null removes it (the next approach removes it too) */
    function sign(text) { st.sign = text == null ? null : { text: String(text), floor: c.legs - 1 }; }

    const c = { seed, legs: 0, arrived: 0, layer: null, approach, arrive, poof, runOff, drop, openGate, sign };
    c.layer = { draw, front, ground };
    make(0);
    INNER.set(c, {
      tick, kept,
      peek: () => ({ heroX: st.heroX, camX: st.camX, camY: st.camY, A: st.A, rest: st.rest, clock: st.clock, running: !!st.run, legT: st.run ? st.run.t : null,
        kept: [...kept.keys()].sort((a, b) => a - b), pick: st.pick.map(p => ({ kind: p.kind, state: p.state, x: p.x })), gate: st.gate ? { i: st.gate.i, kind: st.gate.kind, open: st.gate.open } : null,
        sign: st.sign, anims: st.anims.length, sleeper: st.sleeper }),
    });
    return c;
  }

  /* ---------------------------------------------------------------- DOM pieces: hearts and the slice coin */
  const NS = 'http://www.w3.org/2000/svg';
  function sv(tag, attrs) { const e = document.createElementNS(NS, tag); for (const k of Object.keys(attrs || {})) e.setAttribute(k, String(attrs[k])); return e; }
  const num = x => String(+x.toFixed(3));
  /** one heart, filled to p (0..1) from the left */
  function heart(p) {
    p = clamp01(p);
    const s = sv('svg', { viewBox: '0 0 24 22', 'aria-hidden': 'true', 'data-fill': num(p) });
    s.appendChild(sv('path', { d: HEART, fill: 'rgba(0,0,0,.35)', stroke: '#fff', 'stroke-width': 1.8 }));
    if (p > 0) {
      const w = num(24 * p), part = p >= 1 ? s : sv('svg', { x: 0, y: 0, width: w, height: 22, viewBox: `0 0 ${w} 22` });
      part.appendChild(sv('path', { d: HEART, fill: '#ff4d5e', stroke: '#fff', 'stroke-width': 1.8 }));
      if (part !== s) s.appendChild(part);
    }
    return s;
  }
  /** the hero's hearts: up to 5 drawn one by one (the last one part-filled); from 6 one heart and "×N" */
  function hearts(node, heroU, heroMax, U) {
    U = +U || 1;
    const n = Math.max(1, Math.round((+heroMax || 0) / U)), v = Math.max(0, Math.min(n, (+heroU || 0) / U));
    const box = node || document.createElement('span');
    if (node) node.innerHTML = '';
    if (box.classList) box.classList.add('hearts'); else box.className = 'hearts';
    if (n <= 5) for (let k = 0; k < n; k++) box.appendChild(heart(v - k));
    else {
      const N = v > 1e-9 ? Math.ceil(v - 1e-9) : 0;
      box.appendChild(heart(N ? v - (N - 1) : 0));
      const b = document.createElement('b'); b.textContent = '×' + N; box.appendChild(b);
    }
    box.setAttribute('role', 'img');
    box.setAttribute('aria-label', String(Math.round(v * 10) / 10).replace('.', ',') + ' von ' + n + ' Herzen');
    return box;
  }
  /** the slice coin: 8 slices, k of them gold, and the label ("3 von 8") */
  function slices(node, k, label) {
    k = Math.max(0, Math.min(8, Math.floor(+k || 0)));
    const box = node || document.createElement('span');
    if (node) node.innerHTML = '';
    if (box.classList) box.classList.add('slices'); else box.className = 'slices';
    const s = sv('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', 'data-k': k });
    s.appendChild(sv('circle', { cx: 12, cy: 12, r: 11, fill: '#f3e7c4', stroke: '#a86b00', 'stroke-width': 1.5 }));
    for (let j = 0; j < 8; j++) {
      const a0 = -Math.PI / 2 + j * Math.PI / 4, a1 = a0 + Math.PI / 4, p = a => num(12 + 9.5 * Math.cos(a)) + ' ' + num(12 + 9.5 * Math.sin(a));
      s.appendChild(sv('path', { d: `M12 12 L${p(a0)} A9.5 9.5 0 0 1 ${p(a1)} Z`, fill: j < k ? '#f7c531' : 'rgba(0,0,0,.1)', stroke: '#c98a06', 'stroke-width': 0.8, class: j < k ? 'on' : 'off' }));
    }
    box.appendChild(s);
    if (label != null && label !== '') box.appendChild(document.createTextNode(String(label)));
    return box;
  }

  const api = {
    course, hearts, slices, leg, check, landmarkOf, colourOf, hash, prng,
    paint: { landmark: (v, kind, bx, by, open) => P.landmark(v, kind, bx, by, open), sign: (v, text, x, h) => P.sign(v, text, x, h) }, // 2.8: the platformer's gate and signpost
    dev: { landmark: null }, // developer override of the landmark (dev.js resets it)
    test: { parts: P, planOf, posAt, arcY, apexK, MARKS, tick: (c, t, W, Hh, sc) => INNER.get(c).tick(t, W, Hh, sc), peek: c => INNER.get(c).peek(), kept: c => INNER.get(c).kept },
  };
  return api;
})();
