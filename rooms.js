/* Lernzeit 2.9 Schatzräume: the child-steered dark rooms of the fight stage (notes/rooms-2026-12-23/decisions.md).
   One fight is a small dungeon of chambers seen from above, dark until the child explores it: a torch circle around
   the hero, a chamber lights up when he steps in, what he has seen stays visible (dimmer). One bad guy per question;
   the named bad guy waits behind a barred door that opens for the last question. The child steers with the pad (or
   the arrow keys); walking into a bad guy starts his question on the side-view duel floor, as in Lauf. At most 20 s
   from one bad guy to the next: 1 s per 3 s left is the next question's bonus time, at most 3 s (game.js, 2.13); at 20 s he is brought
   to the nearest bad guy he has not met yet, without a bonus.
   The course has the platformer's interface (plat: true), so game.js runs its Lauf show (SHOWS.plat) unchanged:
   approach, arrive, poof, runOff, drop, keep, openGate, finale, sign, lootX, bonus, gems, legs, arrived, layer.
   It reads ST and RN at call time; never Q, G, cur, prog or S. No random draws: the dungeon comes from the seed.
   Time comes from the stage's frame loop (layer.draw), so a hidden app pauses everything.
   Units: tiles, x to the right, y DOWN (row 0 at the top). A position is the middle of the feet. */
'use strict';
const RM = (() => {
  /* ---------------------------------------------------------------- constants */
  const K = { SPEED: 3.8, TIME: 20, TORCH: 3.3, HW: 0.3, HH: 0.22, TOUCH: 0.95, PICK: 0.65, DIM: 0.6, GLINT: 6, BLEND_MS: 380, BEAT_MS: 320 };
  const SIZE = { hero: 1.5, minion: 1.4, guard: 1.65, boss: 2.3 };   // drawn heights in tiles (top view)
  const CW = 9, CH = 9, GW = 3, GH = 4;                                // the coarse grid of chambers
  const COLS = GW * CW + 2, ROWS = GH * CH + 2;
  const WALL = 0, FLOOR = 1, BARS = 2, DOOR = 3;
  const VIEW_TW = 9, VIEW_TH = 13, TPX = 36;                           // tiles across the screen, cache pixels per tile
  const GROUND = 0.84, HERO_X = 0.28, FOE_X = 0.7, LOOT_X = 0.84, DOOR_X = 0.9; // the duel floor (shares)
  const own = Object.prototype.hasOwnProperty;

  /* ---------------------------------------------------------------- helpers (copies, so this file loads alone) */
  function hash(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; } return h; }
  function prng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const LOOKS = ['grass', 'sand', 'ice', 'castle'];
  const LOOK = { Deutsch: 'grass', Mathe: 'ice', Englisch: 'sand', Latein: 'castle', Einmaleins: 'sand', Sachkunde: 'grass' };
  const lookOf = subj => (own.call(LOOK, subj) && LOOK[subj]) || 'castle';
  /* one palette per look: floor stones, wall bricks, the dark wall tops */
  const PAL = {
    grass: { floor: '#7f8b69', floor2: '#6d7a59', mortar: '#4a543f', wall: '#8b9180', wall2: '#777d6b', mortarW: '#53584a', top: '#262c21', rim: '#5d6b4a', accent: '#5f8a3e' },
    ice: { floor: '#a3b9cb', floor2: '#8ea6bb', mortar: '#5f7487', wall: '#bcd5e7', wall2: '#a0bcd1', mortarW: '#6f8aa0', top: '#202c38', rim: '#7fa2bd', accent: '#e8f6ff' },
    sand: { floor: '#d8bb8b', floor2: '#c8a877', mortar: '#8f7450', wall: '#b5553c', wall2: '#9b4532', mortarW: '#6b3326', top: '#33241d', rim: '#a0724a', accent: '#f0d9a8' },
    castle: { floor: '#d6d0c3', floor2: '#c5bfb0', mortar: '#8d877a', wall: '#a39a8c', wall2: '#8c8375', mortarW: '#5d574d', top: '#29261f', rim: '#8a8174', accent: '#e6c46a' },
  };
  const rgb = c => { const n = parseInt(String(c).replace('#', '').slice(0, 6), 16) || 0; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  const hex = a => '#' + a.map(x => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
  const mix = (c1, c2, k) => { const a = rgb(c1), b = rgb(c2); return hex(a.map((x, i) => x + (b[i] - x) * k)); };
  const clamp01 = k => k < 0 ? 0 : k > 1 ? 1 : k;
  const ease = k => k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
  const lerp = (a, b, k) => a + (b - a) * k;
  const rm = () => { try { return !!(typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch (e) { return false; } };
  const hasDoc = () => typeof document !== 'undefined' && !!document && typeof document.createElement === 'function';

  /* ---------------------------------------------------------------- props (2.12) */
  /** decoration only (painted into the map picture, never in the way, never something to collect): cobwebs in the top
      corners of rooms, old bones and dusty skulls by the walls. Their own random numbers, so the layout of a dungeon
      stays the same with or without them. av: { doorway(x, y), keep: [{x, y}] floor things (bad guys, gems, door
      fronts, signs), wall: [{x, y}] wall things (torches, doors, plaques), torches: those of them that are torches (2.13,
      optional), start: {x, y} }: props keep clear of all of
      them; the start room gets cobwebs only. Used by the fight rooms and the quest map (qmap.js). 2.13: 'wall', a spot
      on the wall face above some rooms for a picture of the world file (painted only with such pictures).
      Returns [{ x, y (tile), kind: 'web' | 'bones' | 'skull' | 'wall', side?, v }] */
  function propsOf(seed, t, cols, rooms, av) {
    const r = prng(hash('props:' + seed)), out = [];
    const at = (x, y) => t[y * cols + x];
    const near = (x, y, list, d) => (list || []).some(p => Math.hypot(p.x - x, p.y - y) < d);
    const busy = (x, y) => av.doorway(x, y) || near(x + 0.5, y + 0.5, av.keep, 1.4) || Math.hypot(x + 0.5 - av.start.x, y + 0.5 - av.start.y) < 2.2 ||
      out.some(p => p.kind !== 'web' && Math.abs(p.x - x) + Math.abs(p.y - y) < 2);
    for (const rr of rooms) {
      const y = rr.y0 - 1;
      for (const [x, side, wx] of [[rr.x0, 'l', rr.x0 - 1], [rr.x0 + rr.w - 1, 'r', rr.x0 + rr.w]]) {
        if (r() < 0.55 && at(x, y) === WALL && at(wx, rr.y0) === WALL && at(wx, y) === WALL && !near(x + 0.5, y + 0.5, av.wall, 1.6)) out.push({ x, y: rr.y0, kind: 'web', side, v: r() });
      }
      if (rr.start || rr.role === 'start') continue;
      const n = r() < 0.6 ? (r() < 0.25 ? 2 : 1) : 0;
      const edge = [];
      for (let yy = rr.y0; yy < rr.y0 + rr.h; yy++) for (let xx = rr.x0; xx < rr.x0 + rr.w; xx++) {
        if (xx === rr.x0 || xx === rr.x0 + rr.w - 1 || yy === rr.y0 || yy === rr.y0 + rr.h - 1) edge.push([xx, yy]);
      }
      for (let k = 0, tries = 0; k < n && tries < 30; tries++) {
        const [x, yy] = edge[Math.floor(r() * edge.length)];
        if (at(x, yy) !== FLOOR || busy(x, yy)) continue;
        out.push({ x, y: yy, kind: r() < 0.35 ? 'skull' : 'bones', v: r() }); k++;
      }
    }
    // 2.13: a wall spot above some rooms (never the start room), its own random numbers so the props above stay as in
    // 2.12; a wall face tile away from the corners, corridors and their walls, beside a torch at most (av.torches: the
    // torches among av.wall), two tiles from doors and plaques
    const rw = prng(hash('wall-props:' + seed)), tor = Array.isArray(av.torches) ? av.torches : [], other = (av.wall || []).filter(w => !tor.includes(w));
    for (const rr of rooms) {
      if (rr.start || rr.role === 'start' || rw() >= 0.85) continue;
      const y = rr.y0 - 1, xs = [];
      for (let x = rr.x0 + 1; x < rr.x0 + rr.w - 1; x++) {
        if (at(x, y) === WALL && at(x - 1, y) === WALL && at(x + 1, y) === WALL && at(x, rr.y0) === FLOOR && !av.doorway(x, rr.y0) &&
          !near(x + 0.5, y + 0.5, tor, 0.9) && !near(x + 0.5, y + 0.5, other, 1.6)) xs.push(x);
      }
      if (xs.length) out.push({ x: xs[Math.floor(rw() * xs.length)], y, kind: 'wall', v: rw() });
    }
    return out;
  }
  /** paints the props into a map picture (T px per tile); a prop that is not known is skipped. art (2.13, propArtOf):
      the pictures of the world file for the floor and wall spots; a spot without a loaded picture: bones and skulls
      are drawn, a wall spot stays empty */
  function paintProps(g, props, T, art) {
    const ink = '#6f6553', bone = '#e9e2cf', shade = '#c9bfa6';
    const boneAt = (cx, cy, len, ang, w) => {
      g.save(); g.translate(cx, cy); g.rotate(ang);
      g.fillStyle = bone; g.strokeStyle = ink; g.lineWidth = Math.max(1, w * 0.18);
      const h = len / 2, kr = w * 0.42;
      g.beginPath(); g.rect(-h, -w * 0.22, len, w * 0.44); g.fill(); g.stroke();
      for (const sx of [-h, h]) for (const sy of [-kr * 0.6, kr * 0.6]) { g.beginPath(); g.arc(sx, sy, kr, 0, Math.PI * 2); g.fill(); g.stroke(); }
      g.fillRect(-h, -w * 0.2, len, w * 0.4); // the stick over the knobs' outlines
      g.restore();
    };
    const skullAt = (cx, cy, s, ang) => {
      g.save(); g.translate(cx, cy); g.rotate(ang);
      g.fillStyle = 'rgba(0,0,0,.22)'; g.beginPath(); g.ellipse(0, s * 0.42, s * 0.5, s * 0.14, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = ink; g.lineWidth = Math.max(1, s * 0.06); g.fillStyle = bone;
      g.beginPath(); g.ellipse(0, -s * 0.08, s * 0.42, s * 0.38, 0, 0, Math.PI * 2); g.fill(); g.stroke();
      g.beginPath(); g.rect(-s * 0.22, s * 0.16, s * 0.44, s * 0.2); g.fill(); g.stroke();
      g.fillStyle = shade; g.beginPath(); g.ellipse(s * 0.12, -s * 0.22, s * 0.16, s * 0.1, 0.4, 0, Math.PI * 2); g.fill(); // dust
      g.fillStyle = '#3a332a';
      for (const ex of [-0.16, 0.16]) { g.beginPath(); g.ellipse(ex * s, -s * 0.02, s * 0.11, s * 0.13, 0, 0, Math.PI * 2); g.fill(); }
      g.beginPath(); g.moveTo(0, s * 0.08); g.lineTo(-s * 0.05, s * 0.16); g.lineTo(s * 0.05, s * 0.16); g.closePath(); g.fill();
      g.lineWidth = Math.max(1, s * 0.035); g.strokeStyle = ink;
      for (const tx of [-0.11, 0, 0.11]) { g.beginPath(); g.moveTo(tx * s, s * 0.17); g.lineTo(tx * s, s * 0.34); g.stroke(); }
      g.restore();
    };
    const webAt = (ax, ay, dir, R, v) => {
      g.save(); g.strokeStyle = 'rgba(232,232,232,.5)'; g.lineWidth = Math.max(1, T * 0.022);
      const ang = [0, 0.4, 0.8, 1.17, Math.PI / 2], pt = (a, rad) => [ax + dir * Math.cos(a) * rad, ay + Math.sin(a) * rad * 1.3];
      g.beginPath(); for (const a of ang) { const [x, y] = pt(a, R); g.moveTo(ax, ay); g.lineTo(x, y); } g.stroke();
      for (const f of [0.3, 0.55, 0.8, 1]) {
        if (f === 1 && v < 0.5) continue; // some webs are smaller
        g.beginPath();
        for (let i = 0; i < ang.length; i++) {
          const [x, y] = pt(ang[i], R * f);
          if (!i) { g.moveTo(x, y); continue; }
          const [mx, my] = pt((ang[i] + ang[i - 1]) / 2, R * f * 0.86); // sags inwards
          g.quadraticCurveTo(mx, my, x, y);
        }
        g.stroke();
      }
      g.restore();
    };
    const pic = (a, cx, by, maxW, maxH) => { // a picture standing on (cx, by), fitted into maxW x maxH
      let h = maxH, w = h * a.ar; if (w > maxW) { w = maxW; h = w / a.ar; }
      g.drawImage(a.img, cx - w / 2, by - h, w, h);
    };
    (props || []).forEach((p, i) => {
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return;
      const X = p.x * T, Y = p.y * T, v = +p.v || 0, a = art && typeof art.of === 'function' ? art.of(i) : null;
      if (p.kind === 'wall') { if (a) pic(a, X + T / 2, Y + T * 0.84, T * 0.8, T * 0.7); return; } // on the wall face
      if (a && (p.kind === 'skull' || p.kind === 'bones')) { // a picture on the floor: a soft shadow, then the picture
        const f = Math.min(1.05, 0.5 + 0.3 * a.ht), cx0 = X + T * (0.4 + v * 0.2);
        g.fillStyle = 'rgba(0,0,0,.2)'; g.beginPath(); g.ellipse(cx0, Y + T * 0.88, T * 0.3 * f, T * 0.09 * f, 0, 0, Math.PI * 2); g.fill();
        pic(a, cx0, Y + T * 0.9, T * f, T * f);
        return;
      }
      if (p.kind === 'web') webAt(p.side === 'r' ? X + T : X, Y - T * 0.88, p.side === 'r' ? -1 : 1, T * (0.8 + v * 0.3), v);
      else if (p.kind === 'skull') { skullAt(X + T * (0.35 + v * 0.3), Y + T * 0.55, T * 0.46, (v - 0.5) * 0.7); if (v > 0.6) boneAt(X + T * 0.3, Y + T * 0.82, T * 0.36, 0.3, T * 0.1); }
      else if (p.kind === 'bones') {
        g.fillStyle = 'rgba(0,0,0,.18)'; g.beginPath(); g.ellipse(X + T / 2, Y + T * 0.62, T * 0.34, T * 0.12, 0, 0, Math.PI * 2); g.fill();
        boneAt(X + T * 0.48, Y + T * 0.5, T * 0.46, -0.5 + v * 1.0, T * 0.12);
        boneAt(X + T * 0.52, Y + T * 0.62, T * 0.38, 0.9 + v * 0.8, T * 0.11);
      }
    });
  }
  /* ---------------------------------------------------------------- the dungeon */
  /** a dungeon of chambers for m bad guys plus the named one (boss: none, only him): one bad guy per chamber (up to
      10), so every walk is a search in the dark; the start chamber stays empty. Returns
      { t: Uint8Array tiles, rooms: [{x0, y0, w, h, gx, gy, start, cap}], start: {x, y}, foes: [{kind, i, x, y, room}],
        bars: [tile index], door: [tile index], torches: [{x, y}], gems: [{x, y}] } */
  function dungeon(seed, m, boss) {
    const r = prng(seed >>> 0), ri = (a, b) => a + Math.floor(r() * (b - a + 1));
    const t = new Uint8Array(COLS * ROWS); // all WALL
    const at = (x, y) => y * COLS + x;
    const k = boss ? 3 : Math.max(3, Math.min(GW * GH, m + 2));
    // the chambers' cells: grown from the start cell (bottom middle) as a tree
    const cells = new Map(), key = (gx, gy) => gx + ',' + gy, edges = [];
    cells.set(key(1, GH - 1), { gx: 1, gy: GH - 1, n: [] });
    let guard = 0;
    while (cells.size < k && guard++ < 500) {
      const list = [...cells.values()], from = list[Math.floor(r() * list.length)];
      const dirs = [[1, 0], [-1, 0], [0, -1], [0, 1]], d = dirs[Math.floor(r() * 4)], gx = from.gx + d[0], gy = from.gy + d[1];
      if (gx < 0 || gy < 0 || gx >= GW || gy >= GH || cells.has(key(gx, gy))) continue;
      const c = { gx, gy, n: [] }; cells.set(key(gx, gy), c); from.n.push(c); c.n.push(from); edges.push([from, c]);
    }
    const list = [...cells.values()], start = list[0];
    // the named bad guy's chamber: a leaf (one way in, so one barred door) near the middle of the dungeon, so the last
    // walk is never across the whole map; of those the one farthest from the start
    const hops = from => { const d = new Map([[from, 0]]), q = [from]; while (q.length) { const c = q.shift(); for (const n of c.n) if (!d.has(n)) { d.set(n, d.get(c) + 1); q.push(n); } } return d; };
    const dist = hops(start), ecc = c => Math.max(...hops(c).values());
    const leaves = list.filter(c => c !== start && c.n.length === 1);
    const cap = (leaves.length ? leaves : list.filter(c => c !== start)).map(c => ({ c, e: ecc(c) })).sort((a, b) => a.e - b.e || dist.get(b.c) - dist.get(a.c) || (a.c.gy - b.c.gy) || (a.c.gx - b.c.gx))[0].c;
    // extra corridors make loops (never into the named bad guy's chamber): more than one way to explore, shorter walks
    const loops = boss ? 0 : list.length >= 8 ? 2 : list.length >= 5 ? 1 : 0;
    for (let l = 0; l < loops; l++) {
      const pairs = [];
      for (const a of list) for (const b of list) if (a !== cap && b !== cap && a !== b && Math.abs(a.gx - b.gx) + Math.abs(a.gy - b.gy) === 1 && !a.n.includes(b) && key(a.gx, a.gy) < key(b.gx, b.gy)) pairs.push([a, b]);
      if (pairs.length) { const [a, b] = pairs[Math.floor(r() * pairs.length)]; a.n.push(b); b.n.push(a); edges.push([a, b]); }
    }
    // a room inside every cell (a wall ring inside the cell keeps neighbours apart)
    const rooms = [];
    for (const c of list) {
      const big = c === start || c === cap;
      const w = big ? 6 : ri(4, 6), h = big ? (c === cap ? 5 : 6) : ri(4, 6);
      const ox = 1 + c.gx * CW, oy = 1 + c.gy * CH;
      const x0 = ox + 1 + ri(0, CW - 2 - w), y0 = oy + 1 + ri(0, CH - 2 - h);
      const rm0 = { x0, y0, w, h, gx: c.gx, gy: c.gy, start: c === start, cap: c === cap, lit: false };
      c.room = rm0; rooms.push(rm0);
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) t[at(x, y)] = FLOOR;
    }
    // corridors, 2 tiles wide: an L from the middle of one room to the middle of the other
    const mid = rr => ({ x: rr.x0 + Math.floor((rr.w - 1) / 2), y: rr.y0 + Math.floor((rr.h - 1) / 2) });
    const carve = (x, y) => { for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const X = x + dx, Y = y + dy; if (X > 0 && Y > 0 && X < COLS - 1 && Y < ROWS - 1) t[at(X, Y)] = FLOOR; } };
    for (const [a, b] of edges) {
      const A = mid(a.room), B = mid(b.room);
      const hFirst = a.gy === b.gy; // side by side: across first; above each other: down first
      if (hFirst) { for (let x = Math.min(A.x, B.x); x <= Math.max(A.x, B.x); x++) carve(x, A.y); for (let y = Math.min(A.y, B.y); y <= Math.max(A.y, B.y); y++) carve(B.x, y); }
      else { for (let y = Math.min(A.y, B.y); y <= Math.max(A.y, B.y); y++) carve(A.x, y); for (let x = Math.min(A.x, B.x); x <= Math.max(A.x, B.x); x++) carve(x, B.y); }
    }
    const inRoom = (rr, x, y) => x >= rr.x0 && x < rr.x0 + rr.w && y >= rr.y0 && y < rr.y0 + rr.h;
    const onRing = (rr, x, y) => x >= rr.x0 - 1 && x <= rr.x0 + rr.w && y >= rr.y0 - 1 && y <= rr.y0 + rr.h && !inRoom(rr, x, y);
    // the barred door: the corridor tiles in the named bad guy's wall ring
    const capR = cap.room, bars = [];
    for (let y = capR.y0 - 1; y <= capR.y0 + capR.h; y++) for (let x = capR.x0 - 1; x <= capR.x0 + capR.w; x++) if (onRing(capR, x, y) && t[at(x, y)] === FLOOR) { t[at(x, y)] = BARS; bars.push(at(x, y)); }
    // the exit door: two wall tiles in a side of his ring without the bars (the north side first)
    const sideFree = side => !bars.some(i => { const x = i % COLS, y = Math.floor(i / COLS); return side === 'n' ? y === capR.y0 - 1 : side === 's' ? y === capR.y0 + capR.h : side === 'w' ? x === capR.x0 - 1 : x === capR.x0 + capR.w; });
    const side = ['n', 'e', 'w', 's'].find(sideFree) || 'n', door = [];
    const dm = mid(capR);
    if (side === 'n' || side === 's') { const y = side === 'n' ? capR.y0 - 1 : capR.y0 + capR.h; for (const x of [dm.x, dm.x + 1]) { t[at(x, y)] = DOOR; door.push(at(x, y)); } }
    else { const x = side === 'w' ? capR.x0 - 1 : capR.x0 + capR.w; for (const y of [dm.y, dm.y + 1]) { t[at(x, y)] = DOOR; door.push(at(x, y)); } }
    const capSpot = side === 'n' ? { x: dm.x + 1, y: capR.y0 + 0.5 } : side === 's' ? { x: dm.x + 1, y: capR.y0 + capR.h - 0.5 } : side === 'w' ? { x: capR.x0 + 0.5, y: dm.y + 1 } : { x: capR.x0 + capR.w - 0.5, y: dm.y + 1 };
    // the hero starts at the bottom middle of the start room
    const sR = start.room, st0 = { x: sR.x0 + Math.floor(sR.w / 2) + 0.5, y: sR.y0 + sR.h - 0.5 };
    // the bad guys: spread over the other rooms (the start room last), never in a doorway, never on top of each other
    const near = (x, y, list2, d) => list2.some(p => Math.hypot(p.x - x, p.y - y) < d);
    const doorway = (x, y) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= COLS || Y >= ROWS) continue; const v = t[at(X, Y)]; if ((v === FLOOR || v === BARS) && !rooms.some(rr => inRoom(rr, X, Y))) return true; } return false; };
    const foes = [];
    const order = rooms.filter(rr => !rr.cap && !rr.start).sort((a, b) => (dist.get(list.find(c => c.room === a)) - dist.get(list.find(c => c.room === b))) || (a.gy - b.gy) || (a.gx - b.gx));
    if (!order.length || m > order.length * 5) order.push(sR);
    for (let i = 0; i < (boss ? 0 : m); i++) {
      const rr = order[i % order.length];
      let spot = null;
      for (let tries = 0; tries < 60 && !spot; tries++) {
        const x = ri(rr.x0, rr.x0 + rr.w - 1), y = ri(rr.y0, rr.y0 + rr.h - 1), px = x + 0.5, py = y + 0.5;
        if (doorway(x, y) || near(px, py, foes, tries < 40 ? 1.9 : 1.2) || Math.hypot(px - st0.x, py - st0.y) < 3.2) continue;
        spot = { x: px, y: py };
      }
      if (!spot) { // a crowded room: the first free floor tile anywhere in it
        for (let y = rr.y0; y < rr.y0 + rr.h && !spot; y++) for (let x = rr.x0; x < rr.x0 + rr.w && !spot; x++) if (!near(x + 0.5, y + 0.5, foes, 0.9) && Math.hypot(x + 0.5 - st0.x, y + 0.5 - st0.y) >= 1.5) spot = { x: x + 0.5, y: y + 0.5 };
      }
      if (!spot) spot = { x: rr.x0 + 0.5, y: rr.y0 + 0.5 };
      foes.push({ kind: 'minion', i, x: spot.x, y: spot.y, room: rooms.indexOf(rr) });
    }
    foes.push({ kind: 'captain', i: -1, x: capSpot.x, y: capSpot.y, room: rooms.indexOf(capR) });
    // a torch on the north wall of every room whose north wall faces it; gems in quiet corners away from the start
    const torches = [], gems = [];
    for (const rr of rooms) {
      const y = rr.y0 - 1;
      const xs = [rr.x0 + 1, rr.x0 + rr.w - 2].filter(x => t[at(x, y)] === WALL);
      if (xs.length) torches.push({ x: xs[Math.floor(r() * xs.length)] + 0.5, y: y + 0.5 });
      if (rr.start || rr.cap || r() < 0.35) continue;
      const corners = [[rr.x0, rr.y0], [rr.x0 + rr.w - 1, rr.y0], [rr.x0, rr.y0 + rr.h - 1], [rr.x0 + rr.w - 1, rr.y0 + rr.h - 1]];
      const [cx0, cy0] = corners[Math.floor(r() * 4)];
      if (!doorway(cx0, cy0) && !near(cx0 + 0.5, cy0 + 0.5, foes, 1.2)) gems.push({ x: cx0 + 0.5, y: cy0 + 0.5, got: false });
    }
    const props = propsOf(seed, t, COLS, rooms, { doorway, keep: foes.concat(gems), wall: torches, torches, start: st0 });
    return { t, rooms, start: st0, foes, bars, door, torches, gems, props };
  }
  const passable = (v, open) => v === FLOOR || (v === BARS && open);
  /** BFS steps from tile (sx, sy) over the floor of a cols x rows grid (bars count only when open); -1 = not reached */
  function bfsOf(t, cols, rows, sx, sy, open) {
    const d = new Int16Array(cols * rows).fill(-1), q = [sy * cols + sx];
    if (sx < 0 || sy < 0 || sx >= cols || sy >= rows) return d;
    d[q[0]] = 0;
    for (let h = 0; h < q.length; h++) {
      const i = q[h], x = i % cols, y = (i - x) / cols;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= cols || Y >= rows) continue;
        const j = Y * cols + X; if (d[j] >= 0 || !passable(t[j], open)) continue;
        d[j] = d[i] + 1; q.push(j);
      }
    }
    return d;
  }
  /** the same over a fight's dungeon */
  const bfs = (t, sx, sy, open) => bfsOf(t, COLS, ROWS, sx, sy, open);
  /** a dungeon's problems (tests): every bad guy reachable, the named one only through the bars, on the floor */
  function check(dg) {
    const errs = [], sx = Math.floor(dg.start.x), sy = Math.floor(dg.start.y);
    const shut = bfs(dg.t, sx, sy, false), open = bfs(dg.t, sx, sy, true);
    if (dg.t[sy * COLS + sx] !== FLOOR) errs.push('start not on the floor');
    for (const f of dg.foes) {
      const i = Math.floor(f.y) * COLS + Math.floor(f.x);
      if (dg.t[i] !== FLOOR) errs.push(`${f.kind} ${f.i} not on the floor`);
      if (f.kind === 'minion' && shut[i] < 0) errs.push(`minion ${f.i} not reachable`);
      if (f.kind === 'captain' && (shut[i] >= 0 || open[i] < 0)) errs.push(`captain ${shut[i] >= 0 ? 'reachable without the bars' : 'not reachable'}`);
    }
    if (dg.bars.length < 2) errs.push('bars ' + dg.bars.length);
    if (dg.door.length !== 2) errs.push('door ' + dg.door.length);
    return errs;
  }

  /* ---------------------------------------------------------------- shared with the quest map (qmap.js) */
  const KEYS = { ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r' };
  /** an arrow or WASD key event into inp (keys held, inp.x/inp.y); false: not a steering key (or typed in a field) */
  function applyKey(inp, e) {
    const k = KEYS[e.code]; if (!k) return false;
    if (e.target && e.target.matches && e.target.matches('input, textarea')) return false;
    e.preventDefault();
    if (e.type === 'keydown') { if (e.repeat) return true; inp.keys.add(k); } else inp.keys.delete(k);
    inp.x = (inp.keys.has('r') ? 1 : 0) - (inp.keys.has('l') ? 1 : 0);
    inp.y = (inp.keys.has('d') ? 1 : 0) - (inp.keys.has('u') ? 1 : 0);
    return true;
  }
  /** the direction held: the pad, else the keys (normalised) */
  function heldOf(inp) {
    const onPad = !!(inp.pad.x || inp.pad.y), x = onPad ? inp.pad.x : inp.x, y = onPad ? inp.pad.y : inp.y;
    const d = Math.hypot(x, y); return d > 0 ? { x: x / d, y: y / d } : { x: 0, y: 0 };
  }
  /** the round pad (8 directions, the last finger wins): sets inp.pad = {x, y}; p.clear() lets go */
  function makePad(inp) {
    const mk = (tag, cls) => { const e = document.createElement(tag); if (cls) e.className = cls; return e; };
    const p = mk('div', 'pad rpad'); p.hidden = true;
    const ring = mk('div', 'pz dpad'); ring.setAttribute('aria-hidden', 'true');
    const arrow = (cls, d) => { const s = mk('span', 'da ' + cls); s.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="currentColor"/></svg>`; ring.appendChild(s); return s; };
    const A = { u: arrow('u', 'M4 16 L12 6 L20 16 Z'), d: arrow('d', 'M4 8 L12 18 L20 8 Z'), l: arrow('l', 'M16 4 L6 12 L16 20 Z'), r: arrow('r', 'M8 4 L18 12 L8 20 Z') };
    p.appendChild(ring);
    const ptr = new Map(); // pointerId -> {x, y} (the direction of that finger)
    const dirOf = e => {
      const b = ring.getBoundingClientRect(), dx = e.clientX - (b.left + b.width / 2), dy = e.clientY - (b.top + b.height / 2), d = Math.hypot(dx, dy);
      if (d < b.width * 0.12) return { x: 0, y: 0 };
      const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4); // snapped to 8 directions
      const x = Math.round(Math.cos(a) * 1000) / 1000, y = Math.round(Math.sin(a) * 1000) / 1000;
      return { x: Math.abs(x) < 0.01 ? 0 : x, y: Math.abs(y) < 0.01 ? 0 : y };
    };
    const sync = () => {
      let x = 0, y = 0; for (const v of ptr.values()) { x = v.x; y = v.y; } // the last finger wins
      inp.pad = { x, y };
      A.u.classList.toggle('on', y < -0.3); A.d.classList.toggle('on', y > 0.3); A.l.classList.toggle('on', x < -0.3); A.r.classList.toggle('on', x > 0.3);
    };
    ring.addEventListener('pointerdown', e => { e.preventDefault(); try { ring.setPointerCapture(e.pointerId); } catch (x) { /* old browser */ } ptr.set(e.pointerId, dirOf(e)); sync(); });
    ring.addEventListener('pointermove', e => { if (ptr.has(e.pointerId)) { ptr.set(e.pointerId, dirOf(e)); sync(); } });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) ring.addEventListener(ev, e => { ptr.delete(e.pointerId); sync(); });
    p.addEventListener('contextmenu', e => e.preventDefault());
    p.clear = () => { ptr.clear(); sync(); };
    return p;
  }
  /** the walking of a hero over a grid: solidAt(x, y) in tiles; returns step(dt in s, v) for that hero
      ({x, y, dir, moving}): axis by axis, a corner nudge (up to 0.45 tile) slides him into a corridor he almost meets */
  function mover(solidAt, hero) {
    const free = (x, y) => !solidAt(x - K.HW, y - K.HH) && !solidAt(x + K.HW, y - K.HH) && !solidAt(x - K.HW, y + K.HH) && !solidAt(x + K.HW, y + K.HH);
    function moveAxis(ax, d, other) {
      if (!d) return;
      const nx = ax === 'x' ? hero.x + d : hero.x, ny = ax === 'y' ? hero.y + d : hero.y;
      if (free(nx, ny)) { hero.x = nx; hero.y = ny; return; }
      if (other) return; // he steers both ways: the wall just stops this axis
      for (const e of [0.1, 0.2, 0.3, 0.45]) for (const sg of [1, -1]) {
        const ox = ax === 'x' ? 0 : sg * e, oy = ax === 'y' ? 0 : sg * e;
        if (free(nx + ox, ny + oy) && free(hero.x + ox, hero.y + oy)) {
          const step = Math.min(e, Math.abs(d) * 1.2);
          if (ax === 'x') hero.y += sg * step; else hero.x += sg * step;
          return;
        }
      }
    }
    return function step(dt, v) {
      const sp = K.SPEED * dt, n = Math.max(1, Math.ceil(sp / 0.04)), h = sp / n;
      for (let k = 0; k < n; k++) { moveAxis('x', v.x * h, Math.abs(v.y) > 0.1); moveAxis('y', v.y * h, Math.abs(v.x) > 0.1); }
      hero.moving = !!(v.x || v.y);
      if (v.x > 0.1) hero.dir = 1; else if (v.x < -0.1) hero.dir = -1;
    };
  }
  /** what a hero sees now (g: {t, cols, rows, rooms, seen, vis}): the room he stands in (index ri, -1 = none) is lit
      with its wall ring, plus the torch circle (walls block it, the wall itself is lit); all of it counts as seen */
  function sight(g, hero, ri) {
    const { t, cols, rows, seen, vis } = g, at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows) ? WALL : t[y * cols + x];
    vis.fill(0);
    const R = K.TORCH, hx = Math.floor(hero.x), hy = Math.floor(hero.y);
    for (let y = hy - 4; y <= hy + 4; y++) for (let x = hx - 4; x <= hx + 4; x++) {
      if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
      const cxp = x + 0.5, cyp = y + 0.5, d = Math.hypot(cxp - hero.x, cyp - hero.y); if (d > R) continue;
      const steps = Math.ceil(d / 0.25); let ok = true;
      for (let s = 1; s < steps; s++) { const px = lerp(hero.x, cxp, s / steps), py = lerp(hero.y, cyp, s / steps), tx = Math.floor(px), ty = Math.floor(py); if ((tx !== x || ty !== y) && !passable(at(tx, ty), true)) { ok = false; break; } }
      if (!ok) continue;
      const i = y * cols + x; seen[i] = 1; vis[i] = Math.max(vis[i], d <= R - 1.3 ? 1 : 1 - (d - (R - 1.3)) / 1.3);
    }
    const rr = ri >= 0 ? g.rooms[ri] : null;
    if (rr) for (let y = rr.y0 - 1; y <= rr.y0 + rr.h; y++) for (let x = rr.x0 - 1; x <= rr.x0 + rr.w; x++) if (x >= 0 && y >= 0 && x < cols && y < rows) { seen[y * cols + x] = 1; vis[y * cols + x] = 1; }
  }
  /* 2.9 the room looks of the private world file (lernzeit-grafik-3-welt, "rooms"): per look one seamless floor and
     one wall picture, { src, tiles } (tiles: how many map tiles one picture spans; it repeats in map coordinates).
     o.rooms is that field, o.src(path) its URL. Null without them: the code-drawn stones (also until both loaded) */
  const imageOf = url => {
    try {
      if (typeof ST !== 'undefined' && ST && typeof ST.image === 'function') return ST.image(url);
      if (typeof Image === 'undefined') return null;
      const im = new Image(); im.src = url; return im;
    } catch (e) { return null; }
  };
  function skinOf(o, subj) {
    try {
      const all = o && o.rooms; if (!all || typeof all !== 'object' || typeof o.src !== 'function') return null;
      const name = (api.dev && api.dev.look && own.call(PAL, api.dev.look) && api.dev.look) || lookOf(subj);
      const m = own.call(all, name) ? all[name] : null; if (!m || typeof m !== 'object') return null;
      const part = p => {
        if (!p || typeof p.src !== 'string') return null;
        const url = o.src(p.src), img = url ? imageOf(url) : null;
        return img ? { img, n: Math.max(1, Math.min(16, Math.round(+p.tiles) || 4)) } : null;
      };
      const floor = part(m.floor), wall = part(m.wall); if (!floor || !wall) return null;
      const ok = im => !!(im && im.complete && im.naturalWidth > 0);
      return { name, floor, wall, ready: () => ok(floor.img) && ok(wall.img) };
    } catch (e) { return null; }
  }
  /* 2.13 the picture props of the private world file ("props": { "wall": [...], "floor": [...], "lauf": [...] }, each
     { src, w, h (px), ht (height in tiles), looks? }): the owner's picks. A look gets the pictures without "looks" and
     those that list it */
  function propList(o, kind, name) {
    try {
      const all = o && o.props; if (!all || typeof all !== 'object' || typeof o.src !== 'function') return [];
      const vs = own.call(all, kind) && Array.isArray(all[kind]) ? all[kind] : [];
      return vs.filter(p => p && typeof p.src === 'string' && +p.w > 0 && +p.h > 0 && (!Array.isArray(p.looks) || p.looks.includes(name)));
    } catch (e) { return []; }
  }
  /** the pictures for a map's props (propsOf): every bones, skull and wall spot gets one of its kind (floor or wall),
      in order and not twice while the list lasts; cobwebs stay drawn. Only the chosen pictures are loaded.
      Returns { of(i): { img, ar, ht } of prop i when loaded (else null), ready(): all chosen ones loaded or failed,
      any } or null without pictures for this look */
  function propArtOf(o, subj, props) {
    try {
      const name = (api.dev && api.dev.look && own.call(PAL, api.dev.look) && api.dev.look) || lookOf(subj);
      const L = { floor: propList(o, 'floor', name), wall: propList(o, 'wall', name) };
      if (!L.floor.length && !L.wall.length) return null;
      const used = { floor: new Set(), wall: new Set() }, art = [];
      (props || []).forEach((p, i) => {
        const kind = p && (p.kind === 'wall' ? 'wall' : (p.kind === 'bones' || p.kind === 'skull') ? 'floor' : null);
        const vs = kind ? L[kind] : null; if (!vs || !vs.length) return;
        let k = Math.floor((+p.v || 0) * 7919) % vs.length;
        for (let n = 0; n < vs.length && used[kind].has(k); n++) k = (k + 1) % vs.length;
        used[kind].add(k);
        const url = o.src(vs[k].src), img = url ? imageOf(url) : null;
        if (img) art[i] = { img, ar: vs[k].w / vs[k].h, ht: Math.max(0.3, Math.min(3, +vs[k].ht || 1)) };
      });
      const any = art.some(Boolean);
      if (!any) return null;
      return { any, of: i => { const a = art[i]; return a && a.img.complete && a.img.naturalWidth > 0 ? a : null; }, ready: () => art.every(a => !a || a.img.complete) };
    } catch (e) { return null; }
  }
  /** a repeating fill of a room picture at k px per map tile (sy < 1 squashes it: the duel floor); null without a canvas */
  function skinPattern(g, part, k, sy) {
    if (!hasDoc() || !part || !g || typeof g.createPattern !== 'function') return null;
    const w = Math.max(1, Math.round(part.n * k)), h = Math.max(1, Math.round(part.n * k * (sy || 1)));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const cg = c.getContext && c.getContext('2d'); if (!cg) return null;
    cg.imageSmoothingEnabled = true; cg.drawImage(part.img, 0, 0, w, h);
    try { return g.createPattern(c, 'repeat'); } catch (e) { return null; }
  }
  /** sets cx.font to the bold hint font at the largest size from px down to min (px) at which text fits maxW; returns it */
  function fitFont(cx, text, maxW, px, min) {
    const f = q => `800 ${q}px system-ui, "Noto Color Emoji", sans-serif`;
    let q = Math.round(px); cx.font = f(q);
    try { while (q > (min || 10) && cx.measureText(String(text)).width > maxW) { q -= 1; cx.font = f(q); } } catch (e) { /* no measuring: the first size */ }
    return q;
  }
  /** cache pixels per tile for a map with room pictures: sharper than the code stones, the picture at most ~4.5 Mpx */
  const tpxFor = (cols, rows) => Math.max(TPX, Math.min(64, Math.floor(Math.sqrt(4.5e6 / Math.max(1, cols * rows)))));
  /** the floors and walls of a tile grid, drawn once into a picture (tpx pixels per tile); null without a canvas.
      Deep rock (no floor next to it) stays black; a soft shadow under every wall face. skin (skinOf, loaded): the
      floors and wall faces from its pictures, the wall tops its wall picture darkened. props (2.12, propsOf): painted
      last, with art (2.13, propArtOf) their pictures. The picture keeps .tpx,
      .skinTried (it was painted with a loaded skin; then it is not painted again for it) and .artTried (the same for
      the prop pictures) */
  function paintTiles(t, cols, rows, pal, seed, tpx, skin, props, art) {
    if (!hasDoc()) return null;
    const at = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows) ? WALL : t[y * cols + x];
    const fl = v => v === FLOOR || v === BARS;
    const cv = document.createElement('canvas'); cv.width = cols * tpx; cv.height = rows * tpx;
    const g = cv.getContext && cv.getContext('2d'); if (!g) return null;
    const T = tpx, hs = T / 2;
    const on = !!(skin && skin.ready && skin.ready());
    const pf = on ? skinPattern(g, skin.floor, T) : null, pw = on ? skinPattern(g, skin.wall, T) : null, sk = pf && pw;
    cv.tpx = T; cv.skinTried = on; cv.artTried = !!(art && typeof art.ready === 'function' && art.ready());
    const floorTile = (X, Y, hh) => {
      if (sk) { g.fillStyle = pf; g.fillRect(X, Y, T, T); return; }
      g.fillStyle = pal.mortar; g.fillRect(X, Y, T, T);
      for (let k = 0; k < 4; k++) {
        const qx = X + (k % 2) * hs, qy = Y + Math.floor(k / 2) * hs, v = ((hh >>> (k * 5)) & 31) / 31;
        g.fillStyle = mix(pal.floor, pal.floor2, v); g.fillRect(qx + 1, qy + 1, hs - 2, hs - 2);
        g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(qx + 1, qy + 1, hs - 2, 2);
      }
      if ((hh & 63) === 7) { g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(X + T * 0.3, Y + T * 0.55, T * 0.25, 2); } // a crack
    };
    const wallFace = (X, Y, hh, door) => {
      const rws = 4, bh = T / rws;
      g.fillStyle = sk ? pw : pal.mortarW; g.fillRect(X, Y, T, T);
      if (sk) { g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(X, Y + T * 0.88, T, T * 0.12); } // the foot of the wall
      else for (let r = 0; r < rws; r++) {
        const off = (r % 2) * (T / 4), by = Y + r * bh;
        for (let bx = -T / 4; bx < T; bx += T / 2) {
          const x0 = Math.max(X, X + bx + off), x1 = Math.min(X + T, X + bx + off + T / 2);
          if (x1 - x0 < 2) continue;
          const v = ((hh >>> ((r * 3 + Math.floor(bx)) & 15)) & 15) / 15;
          g.fillStyle = mix(pal.wall, pal.wall2, v); g.fillRect(x0 + 1, by + 1, x1 - x0 - 2, bh - 2);
        }
      }
      g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(X, Y, T, T * 0.12); // the lip under the wall top
      if (door) {
        g.fillStyle = '#3b2414'; g.fillRect(X + T * 0.08, Y + T * 0.1, T * 0.84, T * 0.9);
        g.fillStyle = '#6b4424'; for (let k = 0; k < 4; k++) g.fillRect(X + T * (0.12 + k * 0.2), Y + T * 0.14, T * 0.16, T * 0.86);
        g.fillStyle = '#2a2a2a'; g.fillRect(X + T * 0.08, Y + T * 0.35, T * 0.84, T * 0.07); g.fillRect(X + T * 0.08, Y + T * 0.7, T * 0.84, T * 0.07);
      }
    };
    const wallTop = (X, Y, nb) => {
      if (sk) { g.fillStyle = pw; g.fillRect(X, Y, T, T); g.fillStyle = 'rgba(0,0,0,.74)'; } else g.fillStyle = pal.top;
      g.fillRect(X, Y, T, T);
      g.fillStyle = pal.rim; const e = Math.max(2, T * 0.09);
      if (nb[0]) g.fillRect(X, Y, e, T); if (nb[1]) g.fillRect(X + T - e, Y, e, T); if (nb[2]) g.fillRect(X, Y, T, e);
    };
    const floorNear = (x, y) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (fl(at(x + dx, y + dy))) return true; return false; };
    g.fillStyle = '#000'; g.fillRect(0, 0, cv.width, cv.height);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const v = t[y * cols + x], X = x * T, Y = y * T, hh = hash(seed + ':' + x + ',' + y);
      if (fl(v)) floorTile(X, Y, hh);
      else {
        const face = fl(at(x, y + 1)), nb = [at(x - 1, y), at(x + 1, y), at(x, y - 1)].map(fl);
        if (!face && !floorNear(x, y)) continue; // deep rock: stays black
        if (face) wallFace(X, Y, hh, v === DOOR); else wallTop(X, Y, nb);
      }
    }
    for (let y = 1; y < rows; y++) for (let x = 0; x < cols; x++) {
      if (!fl(t[y * cols + x]) || fl(at(x, y - 1))) continue;
      const gr = g.createLinearGradient(0, y * T, 0, y * T + T * 0.35); gr.addColorStop(0, 'rgba(0,0,0,.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr; g.fillRect(x * T, y * T, T, T * 0.35);
    }
    if (props && props.length) try { paintProps(g, props, T, art); } catch (e) { /* decoration only: the map stays as it is */ }
    return cv;
  }
  /** a figure of the top view: its atlas frame (anchored at the feet) or its emoji; D = height in px */
  function paintFigure(cx, lk, anim, X, Y, D, dir, alpha, t, still) {
    cx.globalAlpha = 0.28 * alpha; cx.fillStyle = '#000';
    cx.beginPath(); cx.ellipse(X, Y, D * 0.24, D * 0.07, 0, 0, Math.PI * 2); cx.fill();
    cx.globalAlpha = alpha;
    const f = lk && lk.f, im = lk && (lk.atlas || (lk.url && typeof ST !== 'undefined' && ST.image ? ST.image(lk.url) : null));
    const an = f && typeof ST !== 'undefined' && ST.animOf ? ST.animOf({ f }, anim) : null;
    if (an && im && im.complete && im.naturalWidth && f.h) {
      const k = Math.floor((t / 1000) * (an.fps || 8)), fr = an.frames[((k % an.frames.length) + an.frames.length) % an.frames.length];
      const s = D / f.h, [fx, fy, fw, fh, ax, ay] = fr;
      cx.save(); cx.translate(X, Y); cx.scale(dir, 1); cx.drawImage(im, fx, fy, fw, fh, -ax * s, -ay * s, fw * s, fh * s); cx.restore();
    } else {
      const bob = still ? 0 : (anim === 'walk' ? -Math.abs(Math.sin(t / 130)) * D * 0.05 : Math.sin(t / 380) * D * 0.02);
      cx.save(); cx.translate(X, Y + bob); cx.scale(-dir, 1); cx.font = `${Math.round(D * 0.75)}px system-ui, "Noto Color Emoji", sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'bottom';
      cx.fillText((lk && lk.emoji) || '👾', 0, 0); cx.restore();
    }
    cx.globalAlpha = 1;
  }
  /** the dark of a grid: one pixel per tile, stretched smoothly over it (soft edges for free). draw(cx, X, Y, s, dark):
      X, Y = the screen spot of tile (-1, -1), s = pixels per tile, dark(i) = 0 lit .. 1 black (outside: black) */
  function makeFog(cols, rows) {
    let cv = null, img = null;
    return { draw(cx, X, Y, s, dark) {
      if (!hasDoc()) return;
      if (!cv) { cv = document.createElement('canvas'); cv.width = cols + 2; cv.height = rows + 2; const g = cv.getContext && cv.getContext('2d'); if (!g) { cv = null; return; } img = g.createImageData(cols + 2, rows + 2); }
      const d = img.data;
      for (let y = -1; y <= rows; y++) for (let x = -1; x <= cols; x++) {
        const p = ((y + 1) * (cols + 2) + (x + 1)) * 4, a = (x < 0 || y < 0 || x >= cols || y >= rows) ? 1 : dark(y * cols + x);
        d[p] = 4; d[p + 1] = 3; d[p + 2] = 10; d[p + 3] = Math.round(a * 255);
      }
      cv.getContext('2d').putImageData(img, 0, 0);
      cx.imageSmoothingEnabled = true;
      cx.drawImage(cv, X, Y, (cols + 2) * s, (rows + 2) * s); // pixel x+1 covers tile x
    } };
  }
  /** a wall torch of the top view (its flame flickers unless still) */
  function paintTorch(cx, X, Y, s, clock, still) {
    const fl = still ? 1 : 0.85 + 0.15 * Math.sin(clock / 70) * Math.sin(clock / 113);
    cx.fillStyle = '#4a3320'; cx.fillRect(X - s * 0.06, Y - s * 0.05, s * 0.12, s * 0.35);
    const gr = cx.createRadialGradient(X, Y - s * 0.12, 0, X, Y - s * 0.12, s * 0.9 * fl);
    gr.addColorStop(0, 'rgba(255,190,90,.45)'); gr.addColorStop(1, 'rgba(255,190,90,0)');
    cx.fillStyle = gr; cx.beginPath(); cx.arc(X, Y - s * 0.12, s * 0.9 * fl, 0, Math.PI * 2); cx.fill();
    cx.fillStyle = '#ffb347'; cx.beginPath(); cx.ellipse(X, Y - s * 0.16, s * 0.09 * fl, s * 0.17 * fl, 0, 0, Math.PI * 2); cx.fill();
    cx.fillStyle = '#fff2a8'; cx.beginPath(); cx.ellipse(X, Y - s * 0.12, s * 0.04, s * 0.08 * fl, 0, 0, Math.PI * 2); cx.fill();
  }
  /** a twinkle through the dark (r = size, a = alpha) */
  function paintGlint(cx, X, Y, r, a) {
    cx.globalAlpha = Math.max(0, Math.min(1, a)); cx.fillStyle = '#ffe58a'; cx.beginPath(); cx.moveTo(X, Y - r * 2);
    for (let i = 1; i < 8; i++) { const ang = -Math.PI / 2 + i * Math.PI / 4, q = i % 2 ? r * 0.35 : r * 2; cx.lineTo(X + Math.cos(ang) * q, Y + Math.sin(ang) * q); }
    cx.closePath(); cx.fill(); cx.globalAlpha = 1;
  }
  /** a big yellow sign over a figure ("!") */
  function paintMark(cx, text, X, Y, s) {
    cx.font = `900 ${Math.round(s * 0.7)}px system-ui, sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'bottom';
    cx.lineWidth = 4; cx.strokeStyle = 'rgba(0,0,0,.6)'; cx.strokeText(text, X, Y); cx.fillStyle = '#ffd43b'; cx.fillText(text, X, Y);
  }

  /* ---------------------------------------------------------------- the course of one stage */
  const INNER = new WeakMap();
  /** o: { seed, subj, kind, n (questions), host (the stage element), sound(k), float(text, xShare, yShare, colour),
      foeAt(i) (the look of bad guy i: { f, url, emoji }), captain (the named bad guy's look, with boss/guard) }.
      Pass course.layer to ST.mount. */
  function course(o) {
    o = o || {};
    const seed = o.seed >>> 0, subj = String(o.subj == null ? '' : o.subj), host = o.host || null, boss = o.kind === 'boss';
    const n = Math.max(1, Math.floor(+o.n || 1)), m = boss ? 0 : Math.max(0, n - 1);
    const tone = k => { try { if (o.sound) o.sound(k); } catch (e) { /* a sound never stops the course */ } };
    const lookName = (api.dev && api.dev.look && own.call(PAL, api.dev.look) && api.dev.look) || lookOf(subj), pal = PAL[lookName];
    const dg = dungeon(hash(seed + '#rooms'), m, boss), t = dg.t;
    const foes = dg.foes.map(f => Object.assign({}, f, { met: false, look: null, phase: (hash(seed + ':' + f.i) % 628) / 100, dir: -1 }));
    const looks = i => { if (i < 0) return o.captain || { emoji: '👹' }; try { return (o.foeAt && o.foeAt(i)) || { emoji: '👾' }; } catch (e) { return { emoji: '👾' }; } };
    for (const f of foes) { f.look = looks(f.i); try { if (f.look && f.look.url && typeof ST !== 'undefined' && ST.image) ST.image(f.look.url); } catch (e) { /* only a preload */ } }
    const seen = new Uint8Array(COLS * ROWS), vis = new Float32Array(COLS * ROWS);
    const st = {
      clock: 0, last: null, W: 0, Hh: 0, mode: 'duel', blend: null, init: false, cam: { cx: dg.start.x, cy: dg.start.y, s: 40 },
      barsOpen: boss, barsT: -1, gateLeg: false, gateFoe: null, calm: false, dizzy: false, target: null, beat: 0,
      runT: 0, bonus: 0, over: false, hint: null, sign: null, door: { open: 0, t0: 0, p: null, res: null, show: boss },
      pick: [], fx: [], anims: [], gems: dg.gems, gemsRun: 0, room: -1, foe: null, sleeper: null, finale: null, duelSet: true,
      duelH: 0, playH: 0, still: false, path: null, pathFor: null,
    };
    const hero = { x: dg.start.x, y: dg.start.y, dir: 1, moving: false, blink: 0 };
    const inp = { x: 0, y: 0, keys: new Set(), pad: { x: 0, y: 0 } };
    const mine = () => { const s = typeof ST !== 'undefined' && ST && typeof ST.scene === 'function' ? ST.scene() : null; return s && s.layer === c.layer ? s : null; };
    const avail = f => !f.met && (f.kind === 'minion' || st.barsOpen);
    const left = () => foes.filter(f => !f.met).length;

    /* -------------------------------------------- controls: the round pad (8 directions) and the keys */
    const pad = hasDoc() ? makePad(inp) : null;
    if (pad && host) host.appendChild(pad);
    let keysOn = false;
    function onKey(e) {
      if (!mine()) { keysOff(); return; }
      if (st.mode !== 'play' && st.mode !== 'toPlay') return; // a key pressed while the stage grows counts
      applyKey(inp, e);
    }
    const onBlur = () => { if (!mine()) { keysOff(); return; } clearInput(); };
    const onVis = () => { if (!mine()) { keysOff(); return; } if (document.hidden) clearInput(); }; // the app went to the background: no direction stays held
    function keysOnNow() { if (keysOn || typeof window === 'undefined') return; keysOn = true; window.addEventListener('keydown', onKey); window.addEventListener('keyup', onKey); window.addEventListener('blur', onBlur); window.addEventListener('resize', onResize); if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVis); }
    function keysOff() { if (!keysOn) return; keysOn = false; window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKey); window.removeEventListener('blur', onBlur); window.removeEventListener('resize', onResize); if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVis); }
    function clearInput() { inp.x = inp.y = 0; inp.keys.clear(); inp.pad = { x: 0, y: 0 }; if (pad && pad.clear) pad.clear(); }
    function onResize() { if (!mine()) { keysOff(); return; } if (st.mode === 'play') st.resized = true; }
    /** the direction the child holds: the pad, else the keys (normalised) */
    const held = () => heldOf(inp);

    /* -------------------------------------------- sizes and the camera */
    function playHeight() {
      if (!host || typeof window === 'undefined') return st.Hh;
      const top = Math.max(0, host.getBoundingClientRect().top);
      return Math.max(st.duelH || 0, Math.min(window.innerHeight - top - 6, st.W * 1.8));
    }
    function duelHeight() {
      if (!host) return st.Hh;
      const had = host.classList.contains('grow'), hs = host.style.height;
      host.classList.remove('grow'); host.style.height = '';
      const h = host.getBoundingClientRect().height;
      if (had) host.classList.add('grow'); host.style.height = hs;
      return h || st.Hh;
    }
    const playS = () => Math.max(8, Math.min(st.W / VIEW_TW, st.Hh / VIEW_TH));
    const camOk = () => st.init && st.cam.s > 0 && isFinite(st.cam.s) && isFinite(st.cam.cx) && isFinite(st.cam.cy);
    const sx = x => st.W / 2 + (x - st.cam.cx) * st.cam.s;
    const sy = y => st.Hh * 0.46 + (y - st.cam.cy) * st.cam.s; // the hero a little above the middle: the pad covers the bottom
    function camera(dt, snap) {
      const s = playS(), k = snap ? 1 : 1 - Math.exp(-dt / 110);
      st.cam.s = s;
      st.cam.cx += (hero.x - st.cam.cx) * k; st.cam.cy += (hero.y - st.cam.cy) * k;
    }

    /* -------------------------------------------- the hero: steering and walls */
    const tileAt = (x, y) => (x < 0 || y < 0 || x >= COLS || y >= ROWS) ? WALL : t[y * COLS + x];
    const solidAt = (x, y) => !passable(tileAt(Math.floor(x), Math.floor(y)), st.barsOpen);
    const stepHero = mover(solidAt, hero);
    const roomAt = (x, y) => dg.rooms.findIndex(rr => x >= rr.x0 && x < rr.x0 + rr.w && y >= rr.y0 && y < rr.y0 + rr.h);
    const ringOf = (rr, i) => { const x = i % COLS, y = (i - x) / COLS; return x >= rr.x0 - 1 && x <= rr.x0 + rr.w && y >= rr.y0 - 1 && y <= rr.y0 + rr.h; };
    /** what he sees now: the room he stands in (it stays lit in his memory) and the torch circle (walls block it) */
    function look() {
      const ri0 = roomAt(hero.x, hero.y);
      if (ri0 !== st.room) {
        st.room = ri0;
        const rr = ri0 >= 0 ? dg.rooms[ri0] : null;
        if (rr) {
          if (!rr.lit) { rr.lit = true; if (c.legs > 0 && st.mode === 'play') tone('gem'); }
        }
      }
      sight({ t, cols: COLS, rows: ROWS, rooms: dg.rooms, seen, vis }, hero, st.room);
    }
    /** darkness of a tile: 0 lit, DIM seen before, 1 never seen */
    const dark = i => { const v = vis[i]; return v >= 1 ? 0 : seen[i] ? K.DIM * (1 - v) : 1 - v; };

    /* -------------------------------------------- bad guys, pickups, arrival */
    function touch() {
      if (st.mode !== 'play') return;
      for (const f of foes) if (avail(f) && Math.hypot(hero.x - f.x, hero.y - f.y) < K.TOUCH) { arrive(f); return; }
    }
    function collect() {
      for (const gm of st.gems) {
        if (gm.got || Math.hypot(gm.x - hero.x, gm.y - hero.y) > K.PICK) continue;
        gm.got = true; st.gemsRun++; st.fx.push({ kind: 'spark', space: 'map', x: gm.x, y: gm.y - 0.3, t0: st.clock, dur: 380 }); tone('gem');
      }
      for (const p of st.pick) {
        if (p.state === 'gone' || p.state === 'fly' || Math.hypot(p.mx - hero.x, p.my - hero.y) > K.PICK) continue;
        p.state = 'gone'; st.fx.push({ kind: 'spark', space: 'map', x: p.mx, y: p.my - 0.3, t0: st.clock, dur: 420 });
        tone(p.kind === 'coin' ? 'coin' : p.kind === 'chest' ? 'chest' : p.kind === 'piece' ? 'piece' : 'loot');
        if (p.label && o.float && camOk()) try { o.float(p.label, sx(p.mx) / st.W, Math.max(0.15, sy(p.my - 1) / st.Hh), p.kind === 'chest' || p.kind === 'loot' ? '#b2f2bb' : '#ffe066'); } catch (e) { /* a text only */ }
      }
      if (st.pick.some(p => p.state === 'gone')) st.pick = st.pick.filter(p => p.state !== 'gone');
    }
    const secsLeft = () => Math.max(0, Math.ceil((K.TIME * 1000 - st.runT) / 1000 - 1e-9));
    /** he walked into a bad guy: no input any more, a short "!", then the duel floor (toDuel) */
    function arrive(f) {
      if (st.mode !== 'play') return;
      st.mode = 'arrive'; st.target = f; f.met = true; st.beat = st.clock; clearInput();
      st.bonus = st.over ? 0 : secsLeft(); // the whole seconds the clock still showed
      hero.moving = false; if (f.x !== hero.x) hero.dir = f.x > hero.x ? 1 : -1;
      if (pad) pad.hidden = true;
    }
    /** the nearest bad guy he can meet now (by steps through the rooms), or null */
    function nearest() {
      const d = bfs(t, Math.floor(hero.x), Math.floor(hero.y), st.barsOpen);
      let best = null, bd = Infinity;
      for (const f of foes) { if (!avail(f)) continue; const v = d[Math.floor(f.y) * COLS + Math.floor(f.x)], dd = v < 0 ? 9999 + Math.hypot(f.x - hero.x, f.y - hero.y) : v; if (dd < bd) { bd = dd; best = f; } }
      return best;
    }
    /** one more bad guy on a free floor tile of a room, 4 to 12 steps away (the safety net of approach) */
    function spawnExtra() {
      const d = bfs(t, Math.floor(hero.x), Math.floor(hero.y), st.barsOpen);
      let best = null, bs = -Infinity;
      for (let i = 0; i < t.length; i++) {
        if (t[i] !== FLOOR || d[i] < 2) continue;
        const x = i % COLS, y = (i - x) / COLS;
        if (roomAt(x + 0.5, y + 0.5) < 0 || foes.some(g => !g.met && Math.hypot(g.x - x - 0.5, g.y - y - 0.5) < 1.2)) continue;
        const v = (d[i] >= 4 && d[i] <= 12 ? 100 : 0) - Math.abs(d[i] - 7) + (hash(seed + ':x' + i + ':' + foes.length) % 100) / 100;
        if (v > bs) { bs = v; best = { x: x + 0.5, y: y + 0.5 }; }
      }
      if (!best) best = { x: hero.x + (passable(tileAt(Math.floor(hero.x + 1.2), Math.floor(hero.y)), st.barsOpen) ? 1.2 : -1.2), y: hero.y };
      const i = m + foes.filter(g => g.extra).length;
      const f = { kind: 'minion', i, x: best.x, y: best.y, room: roomAt(best.x, best.y), met: false, extra: true, look: looks(i), phase: (hash(seed + ':' + i) % 628) / 100, dir: -1 };
      foes.push(f); return f;
    }
    /** the free spot next to a bad guy (left or right first, so the two stand side by side as in the duel) */
    function besideOf(f) {
      const fx = Math.floor(f.x), fy = Math.floor(f.y);
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, 1], [0, -1], [-1, 1], [1, 1]]) if (passable(tileAt(fx + dx, fy + dy), st.barsOpen) && !foes.some(g => g !== f && !g.met && Math.floor(g.x) === fx + dx && Math.floor(g.y) === fy + dy)) return { x: fx + dx + 0.5, y: fy + dy + 0.5 };
      return { x: f.x - 0.6, y: f.y };
    }
    /** 20 s are up: he is brought to the nearest bad guy he has not met (no bonus) */
    function timeUp() {
      if (st.mode !== 'play') return;
      const f = nearest(); if (!f) { st.runT = 0; return; }
      st.fx.push({ kind: 'smoke', space: 'map', x: hero.x, y: hero.y - 0.5, t0: st.clock, dur: 700 });
      const p = besideOf(f); hero.x = p.x; hero.y = p.y; hero.blink = 600;
      st.fx.push({ kind: 'smoke', space: 'map', x: hero.x, y: hero.y - 0.5, t0: st.clock, dur: 700 });
      st.over = true; st.hint = { text: 'Zeit um – weiter!', until: st.clock + 1800 };
      look(); camera(0, true);
      arrive(f);
    }
    /** the duel's two: the hero at his spot, the met bad guy as the scene's foe (asleep in calm mode, dizzy at the gate) */
    function setupDuel() {
      if (st.duelSet) return; st.duelSet = true;
      const sc = mine(), f = st.target;
      if (!sc) return;
      const h = sc.hero;
      Object.assign(h, { home: HERO_X, x: HERO_X, feet: null, shadow: undefined, sqY: 1, alpha: 1, dir: 1, hidden: false, down: false, dizzy: false, kb: 0, lift: 0 });
      ST.play(h, 'idle', { loop: true });
      if (!f) return;
      const lk = f.kind === 'captain' ? Object.assign({}, st.gateFoe || f.look, { guard: true }) : Object.assign({}, f.look);
      const a = ST.setFoe(lk, FOE_X); st.foe = a; st.sleeper = null;
      if (!a) return;
      a.boss = !!lk.boss; if (f.kind === 'captain') a.guard = true; else a.sz = 0.92;
      if (st.calm) { a.down = true; ST.play(a, 'ko'); st.sleeper = a; }
      else if (f.kind === 'captain' && st.dizzy) ST.dizzy(a, true);
      st.door.show = f.kind === 'captain';
    }
    /** the top view's turn: the two of the duel leave the picture (the room draws its own figures) */
    function hideDuel() {
      const sc = mine(); if (!sc) return;
      sc.hero.x = -9; if (sc.foe) sc.foe.x = -9;
      if (sc.coin && sc.coin.state !== 'fly') sc.coin = null;
    }
    function toDuel() {
      st.duelSet = false;
      if (!host) { finishArrive(); return; }
      host.classList.remove('playing');
      const h0 = st.Hh, h1 = duelHeight(), still = rm();
      st.mode = 'toDuel';
      st.blend = { to: 'duel', t0: st.clock, dur: still ? 0 : K.BLEND_MS, h0, h1, mid: false, done: () => finishArrive(h1) };
    }
    function finishArrive(h1) {
      keysOff(); // the window listeners live only while he walks (approach adds them again): a left fight keeps nothing
      if (host) { host.style.height = ''; host.classList.remove('grow'); }
      st.mode = 'duel'; st.duelH = h1 || st.Hh; st.blend = null;
      setupDuel();
      c.arrived += 1;
      const r = st.run; st.run = null; if (r) r.res();
    }
    /** the next walk: the controls come up and the stage grows; q.gate opens the bars to the named bad guy (the last
        question; a boss from the start). q.foe is used for the named bad guy only: the room has its own bad guys */
    function approach(q) {
      q = q || {};
      if (st.run) arrive2();
      const i = c.legs; c.legs += 1;
      if (q.gate) { st.gateLeg = true; if (q.foe) st.gateFoe = q.foe; if (!st.barsOpen) { st.barsOpen = true; st.barsT = st.clock; tone('bridge'); } }
      if (!foes.some(avail)) spawnExtra(); // never a walk without a bad guy to meet (a question asked twice in one fight)
      st.calm = !!q.calm; st.dizzy = !!q.dizzy;
      st.sign = null; st.finale = null; st.runT = 0; st.bonus = 0; st.over = false; st.target = null; st.path = null;
      st.door.show = false;
      const sc = mine();
      if (!sc) { const f = nearest(); if (f) { f.met = true; st.target = f; } c.arrived += 1; return Promise.resolve(); } // no stage (tests): met at once
      if (sc.coin && sc.coin.state !== 'fly') sc.coin = null;
      st.hint = i === 0 ? { text: boss ? 'Finde den Endgegner im Dunkeln!' : 'Finde die Gegner im Dunkeln!', until: st.clock + 2600 }
        : q.gate && !boss ? { text: 'Das Gitter ist offen!', until: st.clock + 2200 } : null;
      keysOnNow(); clearInput();
      return new Promise(res => {
        st.run = { i, res };
        if (sc.layerOff) { arrive2(); return; } // the layer was switched off by a drawing error: no stage growth
        if (!host) { hideDuel(); st.mode = 'play'; if (pad) pad.hidden = false; return; }
        st.duelH = st.Hh;
        host.classList.add('grow', 'playing');
        const h1 = playHeight(); st.playH = h1;
        st.mode = 'toPlay';
        st.blend = { to: 'play', t0: st.clock, dur: rm() ? 0 : K.BLEND_MS, h0: st.Hh, h1, mid: false, done: () => { hideDuel(); st.mode = 'play'; if (pad) pad.hidden = false; } };
      });
    }
    /** ends a walk at once in its arrival state (a broken layer, or a new approach while one runs): met = the nearest */
    function arrive2() {
      if (!st.run) return;
      st.blend = null; clearInput(); if (pad) pad.hidden = true; st.bonus = 0; // a snapped walk earns nothing
      if (!st.target) { const f = nearest(); if (f) { f.met = true; st.target = f; const p = besideOf(f); hero.x = p.x; hero.y = p.y; } }
      if (host) host.classList.remove('playing');
      st.duelSet = false;
      finishArrive();
    }
    /** he goes up in smoke on the duel floor: K.O. pose, smoke, then hidden (0.7 s) */
    function poof(a) {
      if (!a || typeof a !== 'object') return Promise.resolve();
      if (!mine() || rm()) { a.hidden = true; a.dizzy = false; return Promise.resolve(); }
      a.dizzy = false; a.down = true; ST.play(a, 'ko');
      const x = a.x + (a.kb || 0);
      return new Promise(res => st.anims.push({ kind: 'poof', a, t0: st.clock, dur: 700, res, x, y: GROUND - 0.12 }));
    }
    /** he runs (or limps) off to the right, then hidden */
    function runOff(a, limp) {
      if (!a || typeof a !== 'object') return Promise.resolve();
      if (!mine() || rm()) { a.hidden = true; return Promise.resolve(); }
      a.dizzy = false; a.down = false; a.dir = 1; a.kb = 0;
      ST.play(a, limp ? 'walk' : 'run', { loop: true, speed: limp ? 0.7 : 1.4 });
      return new Promise(res => st.anims.push({ kind: limp ? 'limp' : 'run', a, t0: st.clock, dur: limp ? 1400 : 700, res, x0: a.x, x1: 1.15 }));
    }
    /** where a prize lies in the room: next to the bad guy he just met */
    const spotOf = k => { const f = st.target, b = f ? { x: f.x, y: f.y } : { x: hero.x + 0.8, y: hero.y }; return { mx: b.x + 0.35 * Math.cos(k * 2.1), my: b.y + 0.3 * Math.sin(k * 2.1) }; };
    /** the coin (or chest) of the answer stays behind the bad guy: the child picks it up when he walks on. d: { label, img, chest } */
    function keep(d) {
      d = d || {};
      const sc = mine(), cn = sc && sc.coin;
      const dx = cn && cn.state !== 'fly' ? cn.x : LOOT_X;
      if (sc && cn && cn.state !== 'fly') sc.coin = null;
      st.pick.push(Object.assign({ kind: d.chest ? 'chest' : 'coin', dx, label: d.label || null, img: d.img || null, state: 'rest', t0: st.clock, dur: 0 }, spotOf(st.pick.length)));
    }
    /** a Goldsplitter ('piece') or loot pops from the bad guy and lands behind him (0.6 s) */
    function drop(kind, d) {
      d = d || {};
      const sc = mine(), f = sc && sc.foe, k = st.pick.length;
      const fx = f ? f.x + (f.kb || 0) : FOE_X, still = rm();
      st.pick.push(Object.assign({ kind: kind === 'loot' ? 'loot' : 'piece', url: d.url || null, emoji: d.emoji || '', label: d.label || null, img: null,
        dx: Math.min(0.97, LOOT_X + 0.05 * (k % 3)), fx, t0: st.clock, dur: still ? 0 : 600, state: still ? 'rest' : 'fly' }, spotOf(k)));
    }
    /** the exit door behind the named bad guy opens (0.9 s) */
    function openGate() {
      const g = st.door;
      if (!mine() || g.open >= 1) return Promise.resolve();
      g.show = true;
      if (rm()) { g.open = 1; return Promise.resolve(); }
      if (!g.p) g.p = new Promise(res => { g.t0 = st.clock; g.res = res; });
      return g.p;
    }
    /** the end of the fight: the hero walks over what lies there into the open door, then fades */
    function finale() {
      const sc = mine();
      if (!sc) return Promise.resolve();
      const h = sc.hero;
      st.finale = { alpha: 1 };
      return new Promise(res => {
        if (rm()) { st.pick = []; h.alpha = 0; res(); return; }
        h.dir = 1; ST.play(h, 'walk', { loop: true });
        const walk = () => {
          if (!mine() || !st.finale) { res(); return; }
          if (h.x < DOOR_X - 0.01) {
            h.x = Math.min(DOOR_X, h.x + 0.006); h.home = h.x;
            for (const p of st.pick) if (p.state === 'rest' && Math.abs(p.dx - h.x) < 0.03) { p.state = 'gone'; tone(p.kind === 'coin' ? 'coin' : p.kind === 'chest' ? 'chest' : p.kind === 'piece' ? 'piece' : 'loot'); if (p.label && o.float) try { o.float(p.label, p.dx, 0.55, p.kind === 'chest' || p.kind === 'loot' ? '#b2f2bb' : '#ffe066'); } catch (e) { /* a text only */ } }
          } else { st.finale.alpha = Math.max(0, st.finale.alpha - 0.05); h.alpha = st.finale.alpha; if (h.alpha <= 0) { res(); return; } }
          setTimeout(walk, 16);
        };
        walk();
      });
    }
    /** a signpost on the duel floor (a study card: 📖); null removes it */
    function sign(text) { st.sign = text == null ? null : { text: String(text) }; }
    const lootX = () => LOOT_X;
    /** a dev helper: walks the shortest way to the nearest bad guy it may meet (RM.dev.auto) */
    function autoCtl() {
      const hx = Math.floor(hero.x), hy = Math.floor(hero.y), f = nearest();
      if (!f) return { x: 0, y: 0 };
      if (Math.hypot(f.x - hero.x, f.y - hero.y) < 1.3) { const dx = f.x - hero.x, dy = f.y - hero.y, d = Math.hypot(dx, dy) || 1; return { x: dx / d, y: dy / d }; }
      const tk = hx + ',' + hy + '>' + foes.indexOf(f) + (st.barsOpen ? 'o' : '');
      if (st.pathFor !== tk) {
        st.pathFor = tk;
        const d = bfs(t, Math.floor(f.x), Math.floor(f.y), st.barsOpen); // distances to the bad guy: walk downhill
        let best = null, bv = d[hy * COLS + hx];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const v = d[(hy + dy) * COLS + hx + dx]; if (v >= 0 && (bv < 0 || v < bv)) { bv = v; best = { x: hx + dx + 0.5, y: hy + dy + 0.5 }; } }
        st.path = best;
      }
      const p = st.path || { x: f.x, y: f.y }, dx = p.x - hero.x, dy = p.y - hero.y, d = Math.hypot(dx, dy) || 1;
      return { x: dx / d, y: dy / d };
    }

    /* -------------------------------------------- the frame */
    function tick(t0, W, Hh, sc) {
      let dt = st.last == null ? 0 : Math.min(100, Math.max(0, t0 - st.last)); st.last = t0;
      if (typeof document !== 'undefined' && document.hidden) dt = 0;
      if (W >= 40 && Hh >= 20) { st.W = W; st.Hh = Hh; }
      st.clock += dt; st.still = rm();
      if (!st.init && st.Hh >= 20) { st.init = true; st.duelH = st.Hh; look(); camera(0, true); if (sc) sc.hero.home = sc.hero.x = HERO_X; }
      const b = st.blend;
      if (b) {
        const k = b.dur ? clamp01((st.clock - b.t0) / b.dur) : 1;
        if (host) host.style.height = lerp(b.h0, b.h1, ease(k)) + 'px';
        if (k >= 0.5 && !b.mid) { b.mid = true; if (b.to === 'duel') setupDuel(); else { hideDuel(); look(); camera(0, true); } }
        if (k >= 1) { st.blend = null; b.done(); }
      }
      const m = st.mode;
      if (m === 'play') {
        const v = api.dev.auto ? autoCtl() : held();
        st.runT += dt;
        if (dt > 0) stepHero(dt / 1000, v);
        look(); touch(); collect();
        if (st.mode === 'play' && st.runT >= K.TIME * 1000) timeUp();
        if (st.resized && st.mode === 'play') { st.resized = false; st.playH = playHeight(); if (host) host.style.height = st.playH + 'px'; }
        camera(dt);
      } else if (m === 'arrive') {
        camera(dt);
        if (st.clock - st.beat >= (st.still ? 0 : K.BEAT_MS)) toDuel();
      }
      if (hero.blink > 0) hero.blink = Math.max(0, hero.blink - dt);
      // the duel floor's moves (poof, run off) and the door
      for (const a of st.anims) {
        const k = clamp01((st.clock - a.t0) / a.dur), f = a.a;
        if (a.kind === 'poof') { if (k >= 0.25 && !a.smoked) { a.smoked = true; st.fx.push({ kind: 'smoke', space: 'duel', x: a.x, y: a.y, t0: st.clock, dur: 700, puffs: puffs(a.x) }); } f.alpha = k < 0.3 ? 1 : Math.max(0, 1 - (k - 0.3) / 0.45); }
        else if (a.kind === 'run') f.x = a.x0 + (a.x1 - a.x0) * k * k;
        else { f.x = a.x0 + (a.x1 - a.x0) * k; f.lift = Math.abs(Math.sin(k * Math.PI * 7)) * 0.025 * st.Hh; }
        if (k >= 1) { f.hidden = true; f.alpha = 1; f.lift = 0; a.done = true; a.res(); }
      }
      if (st.anims.length) st.anims = st.anims.filter(a => !a.done);
      const g = st.door;
      if (g.p && g.open < 1) { g.open = clamp01((st.clock - g.t0) / 900); if (g.open >= 1) g.res(); }
      for (const p of st.pick) if (p.state === 'fly' && st.clock - p.t0 >= p.dur) p.state = 'rest';
      if (st.fx.length) st.fx = st.fx.filter(f => st.clock - f.t0 < f.dur);
      if (st.hint && st.clock > st.hint.until) st.hint = null;
    }
    function puffs(x) { const r = prng((seed ^ Math.floor(st.clock) ^ Math.floor(x * 1000)) >>> 0), out = []; for (let k = 0; k < 6; k++) out.push({ dx: (r() - 0.5) * 0.9, dy: r() * 0.5, r: 0.18 + 0.16 * r() }); return out; }
    /** which picture shows: the top view while he walks (and in the second half of the blend into it) */
    const topShown = () => { const b = st.blend; if (b) return (b.to === 'play') === (b.dur ? (st.clock - b.t0) / b.dur >= 0.5 : true); return st.mode === 'play' || st.mode === 'arrive' || st.mode === 'toPlay'; };

    /* -------------------------------------------- drawing: the top view */
    const skin = skinOf(o, subj); // the room pictures of the world file, or null (code stones)
    const art = propArtOf(o, subj, dg.props); // 2.13 the prop pictures of the world file, or null (drawn props)
    let cache = null; const fogger = makeFog(COLS, ROWS);
    const mapCache = () => {
      // the pictures have loaded since: once more with them
      if (cache && ((!cache.skinTried && skin && skin.ready()) || (!cache.artTried && art && art.ready()))) cache = null;
      if (!cache) { const on = !!(skin && skin.ready()); cache = paintTiles(t, COLS, ROWS, pal, seed, on || art ? tpxFor(COLS, ROWS) : TPX, on ? skin : null, dg.props, art); }
      return cache;
    };
    const figure = (cx, lk, anim, X, Y, D, dir, alpha, tt) => paintFigure(cx, lk, anim, X, Y, D, dir, alpha, tt, st.still);
    function drawTop(cx, W, Hh, sc) {
      cx.fillStyle = '#000'; cx.fillRect(0, 0, W, Hh);
      if (!camOk()) return;
      const s = st.cam.s, L = st.cam.cx - W / 2 / s - 1, R = st.cam.cx + W / 2 / s + 1, T = st.cam.cy - Hh * 0.46 / s - 2, B = st.cam.cy + Hh * 0.54 / s + 2;
      const mc = mapCache();
      if (mc) {
        const x0 = Math.max(0, Math.floor(L)), y0 = Math.max(0, Math.floor(T)), x1 = Math.min(COLS, Math.ceil(R)), y1 = Math.min(ROWS, Math.ceil(B));
        const k = mc.tpx || TPX;
        if (x1 > x0 && y1 > y0) { cx.imageSmoothingEnabled = true; cx.drawImage(mc, x0 * k, y0 * k, (x1 - x0) * k, (y1 - y0) * k, sx(x0), sy(y0), (x1 - x0) * s + 0.5, (y1 - y0) * s + 0.5); }
      } else { // no canvas for the picture: plain tiles
        for (let y = Math.max(0, Math.floor(T)); y < Math.min(ROWS, Math.ceil(B)); y++) for (let x = Math.max(0, Math.floor(L)); x < Math.min(COLS, Math.ceil(R)); x++) {
          const v = t[y * COLS + x]; cx.fillStyle = v === FLOOR || v === BARS ? pal.floor : pal.top; cx.fillRect(sx(x), sy(y), s + 0.5, s + 0.5);
        }
      }
      // torches on the walls (their flames flicker)
      for (const tc of dg.torches) if (tc.x > L && tc.x < R && tc.y > T && tc.y < B) torch(cx, sx(tc.x), sy(tc.y), s);
      // what lies about: gems, kept coins and drops
      for (const gm of st.gems) if (!gm.got && gm.x > L && gm.x < R) gem(cx, sx(gm.x), sy(gm.y - 0.35), s);
      for (const p of st.pick) if (p.state !== 'gone' && p.mx > L - 1 && p.mx < R + 1) pickup(cx, p, sx(p.mx), sy(p.my - 0.3), s * 0.8);
      // the figures and the bars, in depth order (feet lower on the screen = in front)
      const items = [];
      for (const i of dg.bars) { const x = i % COLS, y = (i - x) / COLS; items.push({ y: y + 1, draw: () => bars(cx, sx(x), sy(y), s) }); }
      const tt = st.clock;
      for (const f of foes) {
        if (f.met || f.x < L - 1 || f.x > R + 1 || f.y < T - 1 || f.y > B + 1) continue;
        const near = Math.hypot(f.x - hero.x, f.y - hero.y) < 3.2;
        const dir = near ? (hero.x < f.x ? -1 : 1) : f.dir;
        const pace = st.still || st.calm || near ? 0 : Math.sin(tt / 900 + f.phase) * 0.18;
        const size = f.kind === 'captain' ? (boss ? SIZE.boss : SIZE.guard) : SIZE.minion;
        const lk = f.kind === 'captain' ? (st.gateFoe || f.look) : f.look;
        items.push({ y: f.y, draw: () => {
          figure(cx, lk, st.calm ? 'ko' : 'idle', sx(f.x + pace), sy(f.y + 0.3), size * s, dir, 1, tt + f.phase * 1000);
          if (st.calm) zzz(cx, sx(f.x), sy(f.y - size + 0.2), s);
        } });
      }
      if (sc && !st.finale) {
        const h = sc.hero, lk = { f: h.f, atlas: h.atlas, emoji: h.emoji };
        const blink = hero.blink > 0 && Math.floor(st.clock / 90) % 2 ? 0.35 : 1;
        items.push({ y: hero.y, draw: () => figure(cx, lk, hero.moving ? 'walk' : 'idle', sx(hero.x), sy(hero.y + 0.3), SIZE.hero * s, hero.dir, blink, tt) });
      }
      items.sort((a, b) => a.y - b.y);
      for (const it of items) it.draw();
      // the "!" over the bad guy he walked into
      if (st.mode === 'arrive' && st.target) { const f = st.target, size = f.kind === 'captain' ? SIZE.guard : SIZE.minion; paintMark(cx, '!', sx(f.x), sy(f.y - size + 0.1), s); }
      for (const f of st.fx) if (f.space === 'map') fxDraw(cx, f, sx(f.x), sy(f.y), s);
      fogger.draw(cx, sx(-1), sy(-1), s, dark);
      // a glint through the dark where a bad guy waits (guards a coin or a chest), from a few tiles away
      for (const f of foes) {
        if (f.met) continue;
        const i = Math.floor(f.y) * COLS + Math.floor(f.x), d = Math.hypot(f.x - hero.x, f.y - hero.y);
        if (d > K.GLINT || dark(i) < 0.5) continue;
        const ph = st.still ? 0.5 : 0.5 + 0.5 * Math.sin(st.clock / 260 + f.phase * 3);
        paintGlint(cx, sx(f.x), sy(f.y - 0.55), s * (0.12 + 0.08 * ph), 0.35 + 0.45 * ph * (1 - d / (K.GLINT + 1)));
      }
    }
    const torch = (cx, X, Y, s) => paintTorch(cx, X, Y, s, st.clock, st.still);
    function bars(cx, X, Y, s) {
      const k = st.barsT >= 0 ? clamp01((st.clock - st.barsT) / (st.still ? 1 : 700)) : 0;
      if (st.barsOpen && (st.barsT < 0 || k >= 1)) return;
      const up = k * s * 0.9;
      cx.globalAlpha = 1 - k;
      cx.strokeStyle = '#2b2b2f'; cx.lineWidth = Math.max(2, s * 0.09); cx.lineCap = 'round';
      for (let q = 0; q < 4; q++) { const x = X + s * (0.14 + q * 0.24); cx.beginPath(); cx.moveTo(x, Y - s * 0.55 - up); cx.lineTo(x, Y + s * 0.95 - up); cx.stroke(); }
      cx.strokeStyle = '#55555c'; cx.lineWidth = Math.max(2, s * 0.08);
      cx.beginPath(); cx.moveTo(X, Y + s * 0.15 - up); cx.lineTo(X + s, Y + s * 0.15 - up); cx.stroke();
      cx.globalAlpha = 1;
    }
    function gem(cx, X, Y, s) {
      const r = s * 0.2, bob = st.still ? 0 : Math.sin(st.clock / 300 + X) * s * 0.05;
      cx.fillStyle = '#4fc3ff'; cx.strokeStyle = '#1e7fb0'; cx.lineWidth = Math.max(1, s * 0.04);
      cx.beginPath(); cx.moveTo(X, Y - r + bob); cx.lineTo(X + r * 0.8, Y - r * 0.2 + bob); cx.lineTo(X, Y + r + bob); cx.lineTo(X - r * 0.8, Y - r * 0.2 + bob); cx.closePath(); cx.fill(); cx.stroke();
      cx.fillStyle = 'rgba(255,255,255,.7)'; cx.beginPath(); cx.moveTo(X - r * 0.3, Y - r * 0.55 + bob); cx.lineTo(X, Y - r * 0.75 + bob); cx.lineTo(X + r * 0.1, Y - r * 0.3 + bob); cx.closePath(); cx.fill();
    }
    function zzz(cx, X, Y, s) {
      const ph = st.still ? 0 : (st.clock % 1600) / 1600;
      cx.globalAlpha = 1 - ph * 0.7; cx.font = `${Math.round(s * 0.5)}px system-ui, "Noto Color Emoji", sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle';
      cx.fillText('💤', X + s * 0.3, Y - ph * s * 0.4); cx.globalAlpha = 1;
    }
    function pickup(cx, p, X, Y, s) {
      const r = s * 0.32, paint = typeof ST !== 'undefined' && ST.paint;
      if (p.kind === 'coin' && paint && paint.coin) { paint.coin(X, Y, r, st.clock / 420); return; }
      if (p.kind === 'chest' && paint && paint.chest) { paint.chest(X, Y, r * 1.1, false, st.clock); return; }
      if (p.kind === 'loot' && p.url && typeof ST !== 'undefined' && ST.image) { const im = ST.image(p.url); if (im && im.complete && im.naturalWidth) { cx.drawImage(im, X - r * 1.2, Y - r * 1.2, r * 2.4, r * 2.4); return; } }
      if (p.kind === 'loot' && p.emoji) { cx.font = `${Math.round(r * 2)}px system-ui, "Noto Color Emoji", sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(p.emoji, X, Y); return; }
      const g = cx.createLinearGradient(0, Y - r, 0, Y); g.addColorStop(0, '#fff1a8'); g.addColorStop(1, '#e0a412');
      cx.fillStyle = g; cx.strokeStyle = '#a86b00'; cx.lineWidth = Math.max(1, s * 0.04);
      cx.beginPath(); cx.moveTo(X, Y + r * 0.6); cx.arc(X, Y + r * 0.6, r * 1.4, -Math.PI / 2 - 0.45, -Math.PI / 2 + 0.45); cx.closePath(); cx.fill(); cx.stroke();
    }
    function fxDraw(cx, f, X, Y, s) {
      const k = (st.clock - f.t0) / f.dur; if (k < 0 || k >= 1) return;
      if (f.kind === 'smoke') {
        const ps = f.puffs || (f.puffs = puffs(f.x + f.y));
        cx.globalAlpha = 0.9 * (1 - k); cx.fillStyle = '#e9ecef'; cx.beginPath();
        for (const p of ps) { const r = p.r * (0.6 + 0.8 * k) * s * 2, px = X + p.dx * (0.5 + k) * s * 2, py = Y - (p.dy + 0.4 * k) * s * 2; cx.moveTo(px + r, py); cx.arc(px, py, r, 0, Math.PI * 2); }
        cx.fill(); cx.globalAlpha = 1;
      } else {
        const r = s * 0.45 * Math.sin(Math.PI * k);
        cx.fillStyle = '#fff6b0'; cx.beginPath(); cx.moveTo(X, Y - r);
        for (let i = 1; i < 8; i++) { const a = -Math.PI / 2 + i * Math.PI / 4, q = i % 2 ? r * 0.3 : r; cx.lineTo(X + Math.cos(a) * q, Y + Math.sin(a) * q); }
        cx.closePath(); cx.fill();
      }
    }

    /* -------------------------------------------- drawing: the duel floor (a side view of a dungeon room) */
    let duelPat = null; // the room pictures as fills for the duel floor (made again when the stage size changes)
    function duelSkin(cx, Hh) {
      if (!skin || !skin.ready()) return null;
      if (duelPat && duelPat.cx === cx && st.blend) return duelPat.wall && duelPat.floor ? duelPat : null; // the stage grows or shrinks: keep them
      const k = Math.max(8, Math.round((st.duelH || Hh) * 0.26 / 4) * 4); // px per map tile on the duel floor (steps of 4 px)
      if (!duelPat || duelPat.k !== k || duelPat.cx !== cx) duelPat = { k, cx, wall: skinPattern(cx, skin.wall, k), floor: skinPattern(cx, skin.floor, k, 0.42) };
      return duelPat.wall && duelPat.floor ? duelPat : null;
    }
    function drawDuel(cx, W, Hh) {
      const G = GROUND * Hh, bh = Math.max(10, Hh * 0.075), bw = bh * 2.2, ds = duelSkin(cx, Hh);
      cx.fillStyle = ds ? ds.wall : pal.mortarW; cx.fillRect(0, 0, W, G);
      if (!ds) for (let r = 0, y = G - bh; y > -bh; r++, y -= bh) {
        const off = (r % 2) * bw / 2;
        for (let x = -bw + off; x < W; x += bw) { const v = (hash(seed + 'b' + r + ':' + Math.round(x)) & 15) / 15; cx.fillStyle = mix(pal.wall, pal.wall2, v); cx.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3); }
      }
      const top = cx.createLinearGradient(0, 0, 0, G); top.addColorStop(0, 'rgba(0,0,0,.72)'); top.addColorStop(0.65, 'rgba(0,0,0,.15)'); top.addColorStop(1, 'rgba(0,0,0,.05)');
      cx.fillStyle = top; cx.fillRect(0, 0, W, G);
      if (st.door.show) duelDoor(cx, W, Hh, G);
      for (const x of st.door.show ? [0.13, 0.52] : [0.13, 0.52, 0.88]) duelTorch(cx, x * W, G - Hh * 0.42, Hh);
      // the floor: stone flags in perspective (the room's floor picture, squashed, when the world file has one)
      if (ds) { cx.save(); cx.translate(0, G); cx.fillStyle = ds.floor; cx.fillRect(0, 0, W, Hh - G); cx.restore(); }
      else {
        cx.fillStyle = pal.floor; cx.fillRect(0, G, W, Hh - G);
        cx.strokeStyle = pal.mortar; cx.lineWidth = Math.max(1, Hh * 0.006);
        for (const k of [0.25, 0.55, 1]) { const y = G + (Hh - G) * k * k; cx.beginPath(); cx.moveTo(0, y); cx.lineTo(W, y); cx.stroke(); }
        const vx = W / 2, vy = G - Hh * 0.9;
        for (let k = -6; k <= 6; k++) { const xb = vx + k * W * 0.16; cx.beginPath(); cx.moveTo(vx + (xb - vx) * ((G - vy) / (Hh - vy)), G); cx.lineTo(xb, Hh); cx.stroke(); }
      }
      const sh = cx.createLinearGradient(0, G, 0, G + Hh * 0.05); sh.addColorStop(0, 'rgba(0,0,0,.35)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
      cx.fillStyle = sh; cx.fillRect(0, G, W, Hh * 0.05);
      // the dark corners of a dungeon
      const vg = cx.createRadialGradient(W / 2, Hh * 0.6, Math.min(W, Hh) * 0.35, W / 2, Hh * 0.6, Math.max(W, Hh) * 0.8);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)');
      cx.fillStyle = vg; cx.fillRect(0, 0, W, Hh);
      if (st.sign) duelSign(cx, st.sign.text, FOE_X * W, G, Hh);
      for (const p of st.pick) {
        if (p.state === 'gone') continue;
        let x = p.dx, y = G - Hh * 0.05;
        if (p.state === 'fly') { const k = clamp01((st.clock - p.t0) / (p.dur || 1)); x = lerp(p.fx, p.dx, k); y = G - Hh * 0.05 - Math.sin(Math.PI * k) * Hh * 0.25 - (1 - k) * Hh * 0.2; }
        pickup(cx, p, x * W, y, Hh * 0.16);
      }
    }
    function duelTorch(cx, X, Y, Hh) {
      const s = Hh * 0.18, fl = st.still ? 1 : 0.85 + 0.15 * Math.sin(st.clock / 70) * Math.sin(st.clock / 113);
      const gr = cx.createRadialGradient(X, Y, 0, X, Y, s * 2.2 * fl); gr.addColorStop(0, 'rgba(255,190,90,.38)'); gr.addColorStop(1, 'rgba(255,190,90,0)');
      cx.fillStyle = gr; cx.beginPath(); cx.arc(X, Y, s * 2.2 * fl, 0, Math.PI * 2); cx.fill();
      cx.fillStyle = '#4a3320'; cx.fillRect(X - s * 0.08, Y + s * 0.05, s * 0.16, s * 0.55);
      cx.fillStyle = '#2a2a2a'; cx.fillRect(X - s * 0.16, Y + s * 0.02, s * 0.32, s * 0.08);
      cx.fillStyle = '#ffb347'; cx.beginPath(); cx.ellipse(X, Y - s * 0.12, s * 0.13 * fl, s * 0.25 * fl, 0, 0, Math.PI * 2); cx.fill();
      cx.fillStyle = '#fff2a8'; cx.beginPath(); cx.ellipse(X, Y - s * 0.06, s * 0.06, s * 0.12 * fl, 0, 0, Math.PI * 2); cx.fill();
    }
    function duelDoor(cx, W, Hh, G) {
      const X = DOOR_X * W, w = Math.max(30, W * 0.15), h = Hh * 0.5, top = G - h, k = st.door.open;
      cx.fillStyle = mix(pal.wall2, '#000000', 0.35); cx.fillRect(X - w / 2 - w * 0.12, top - w * 0.12, w * 1.24, h + w * 0.12); // the frame
      cx.fillStyle = '#0d0a08'; cx.beginPath(); cx.moveTo(X - w / 2, G); cx.lineTo(X - w / 2, top + w / 2); cx.arc(X, top + w / 2, w / 2, Math.PI, 0); cx.lineTo(X + w / 2, G); cx.closePath(); cx.fill();
      if (k > 0) { const gl = cx.createLinearGradient(0, top, 0, G); gl.addColorStop(0, `rgba(255,229,138,${(0.9 * k).toFixed(3)})`); gl.addColorStop(1, `rgba(255,200,90,${(0.5 * k).toFixed(3)})`); cx.fillStyle = gl; cx.beginPath(); cx.moveTo(X - w / 2, G); cx.lineTo(X - w / 2, top + w / 2); cx.arc(X, top + w / 2, w / 2, Math.PI, 0); cx.lineTo(X + w / 2, G); cx.closePath(); cx.fill(); }
      const up = k * h; // the bars slide up into the wall
      cx.save(); cx.beginPath(); cx.rect(X - w / 2, top - 2, w, h + 2); cx.clip();
      cx.strokeStyle = '#2b2b2f'; cx.lineWidth = Math.max(2, w * 0.07);
      for (let q = 0; q < 4; q++) { const x = X - w / 2 + w * (0.14 + q * 0.24); cx.beginPath(); cx.moveTo(x, top - up); cx.lineTo(x, G - up); cx.stroke(); }
      cx.beginPath(); cx.moveTo(X - w / 2, top + h * 0.35 - up); cx.lineTo(X + w / 2, top + h * 0.35 - up); cx.stroke();
      cx.restore();
    }
    function duelSign(cx, text, X, G, Hh) {
      const s = Hh * 0.12;
      cx.fillStyle = '#6b4424'; cx.fillRect(X - s * 0.07, G - s * 2.2, s * 0.14, s * 2.2);
      cx.fillStyle = '#c8955a'; cx.strokeStyle = '#6b4424'; cx.lineWidth = Math.max(1, s * 0.06);
      cx.fillRect(X - s * 0.75, G - s * 2.6, s * 1.5, s * 0.95); cx.strokeRect(X - s * 0.75, G - s * 2.6, s * 1.5, s * 0.95);
      cx.font = `${Math.round(s * 0.7)}px system-ui, "Noto Color Emoji", sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillStyle = '#000';
      cx.fillText(text, X, G - s * 2.13);
    }

    /* -------------------------------------------- the layer */
    function draw(cx, W, Hh, t1, sc) {
      tick(t1, W, Hh, sc);
      if (W < 40 || Hh < 20 || !st.init) return;
      if (topShown()) drawTop(cx, W, Hh, sc); else drawDuel(cx, W, Hh);
    }
    /** in front of the fighters: the duel's smoke, the sleeper's 💤, the blend's dark, the clock, the hint, the counts */
    function front(cx, W, Hh, t1, sc) {
      if (W < 40 || Hh < 20 || !st.init) return;
      const s = Math.max(14, Math.min(W / VIEW_TW, Hh / VIEW_TH));
      if (!topShown()) {
        for (const f of st.fx) if (f.space === 'duel') fxDraw(cx, f, f.x * W, f.y * Hh, Hh * 0.1);
        const z = st.sleeper;
        if (z && sc && z === sc.foe && !z.hidden) zzz(cx, (z.x + (z.kb || 0)) * W, GROUND * Hh - Hh * 0.6, Hh * 0.14);
      }
      const b = st.blend;
      if (b && b.dur) { const k = clamp01((st.clock - b.t0) / b.dur), a = 1 - Math.abs(2 * k - 1); cx.fillStyle = `rgba(0,0,0,${a.toFixed(3)})`; cx.fillRect(0, 0, W, Hh); }
      if (st.mode === 'play') { // the clock under the coin's time: what is left now comes on top of it
        const lft = secsLeft(), low = lft <= 5, pulse = low && !st.still ? 1 + 0.12 * Math.abs(Math.sin(st.clock / 160)) : 1;
        cx.font = `800 ${Math.round(Math.max(16, s * 0.55) * pulse)}px system-ui, "Noto Color Emoji", sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'top';
        const txt = '⏱ ' + lft; cx.lineWidth = 3; cx.strokeStyle = 'rgba(0,0,0,.55)'; cx.strokeText(txt, W / 2, 52); cx.fillStyle = low ? '#ffc9c9' : '#fff'; cx.fillText(txt, W / 2, 52);
      }
      if (st.hint && (st.mode === 'play' || st.mode === 'arrive' || st.mode === 'toDuel' || st.mode === 'toPlay')) {
        fitFont(cx, st.hint.text, W - 16, Math.max(15, s * 0.5), 11); cx.textAlign = 'center'; cx.textBaseline = 'middle';
        const Y = Hh * 0.27; cx.lineWidth = 4; cx.strokeStyle = 'rgba(0,0,0,.6)'; cx.strokeText(st.hint.text, W / 2, Y); cx.fillStyle = '#fff'; cx.fillText(st.hint.text, W / 2, Y);
      }
      if (st.mode === 'play' || st.mode === 'arrive') { // how many bad guys are still in the dark, and the gems found
        cx.font = `800 ${Math.round(Math.max(13, s * 0.42))}px system-ui, "Noto Color Emoji", sans-serif`; cx.textAlign = 'right'; cx.textBaseline = 'top'; cx.lineWidth = 3; cx.strokeStyle = 'rgba(0,0,0,.6)';
        const txt = '👾 ' + left() + (st.gemsRun ? '   ◆ ' + st.gemsRun : ''); cx.strokeText(txt, W - 10, 56); cx.fillStyle = '#fff'; cx.fillText(txt, W - 10, 56);
      }
    }
    /** the duel floor's screen line (share) */
    const ground = () => GROUND;

    const c = { plat: true, room: true, seed, legs: 0, arrived: 0, layer: null, pad, approach, arrive: arrive2, poof, runOff, drop, keep, openGate, finale, sign, lootX,
      gems: () => st.gemsRun,
      /** the last walk's bonus seconds (0 after a time-up or a snapped walk), taken once: the next question's */
      bonus: () => { const b = st.bonus; st.bonus = 0; return b; },
      /** the stage goes away (game.js unmountStage): no listeners stay, the big map picture goes at once */
      stop: () => { keysOff(); clearInput(); if (cache) { cache.width = cache.height = 0; cache = null; } duelPat = null; } };
    c.layer = { draw, front, ground };
    INNER.set(c, {
      tick, st, hero, inp, dg, foes, seen, vis, look, nearest,
      peek: () => ({ mode: st.mode, hero: Object.assign({}, hero), legs: c.legs, arrived: c.arrived, runT: st.runT, bonus: st.bonus, over: st.over,
        barsOpen: st.barsOpen, left: left(), met: foes.filter(f => f.met).map(f => f.kind === 'captain' ? 'captain' : f.i), target: st.target ? (st.target.kind === 'captain' ? 'captain' : st.target.i) : null,
        seen: seen.reduce((a, v) => a + v, 0), lit: dg.rooms.filter(rr => rr.lit).length, rooms: dg.rooms.length, gems: st.gemsRun, look: lookName,
        pick: st.pick.map(p => ({ kind: p.kind, state: p.state })), door: st.door.open }),
    });
    return c;
  }

  const api = {
    course, dungeon, check, bfs, lookOf, LOOKS, PAL, hash, prng, K, SIZE, COLS, ROWS,
    // 2.9 the quest map (qmap.js) shares these: tiles, walking, sight, dark, pad, keys and the painters
    tiles: { WALL, FLOOR, BARS, DOOR }, passable, bfsOf, mover, sight, makeFog, makePad, applyKey, heldOf, paintTiles, skinOf, tpxFor, propsOf, paintProps, propArtOf, fitFont, paintFigure, paintTorch, paintGlint, paintMark, mix, clamp01, ease, lerp, rm, hasDoc,
    dev: { auto: false, look: null }, // developer helpers (dev.js): autoplay and the look override
    test: { tiles: { WALL, FLOOR, BARS, DOOR }, inner: c => INNER.get(c) },
  };
  return api;
})();
