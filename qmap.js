/* Lernzeit 2.9 Schatzräume: the quest map (notes/rooms-2026-12-23/decisions.md, points 5 and 7–9).
   A quest is a dark floor plan seen from above: one door per fight, the boss's barred gate, a 📖 sign beside each door
   whose fight has a rule sheet, a few empty side rooms. The child explores it with the pad (no clock); what he has seen
   stays (saved per child and quest, so the map remembers across days). A door counts as found once it was in the
   light: only found doors show in the quest page's list. Walking into a door (or into the comeback bad guy waiting in
   front of it) starts that fight; the gate opens when every fight is won, then the boss waits inside.
   Three parts: layout (the plan from the quest's seed), world (the rules without a screen: tests drive it) and map
   (the canvas, the pad, the frame loop). Uses RM's shared parts (rooms.js) and ST.image/ST.animOf for the figures;
   never Q, G, cur or prog: app.js passes in what it needs and gets the found doors and the state to save back.
   Units: tiles, x to the right, y DOWN. A position is the middle of the feet. */
'use strict';
// without rooms.js (a failed upload) QM is undefined, so typeof QM checks stay safe; the quest page shows the plain list
const QM = typeof RM === 'undefined' ? undefined : (() => {
  const { WALL, FLOOR, BARS } = RM.tiles;
  const CW = 9, CH = 9, GW = 3, TPX = 36, VIEW_TW = 10, VIEW_TH = 12;
  const R = { wall: 0.45, wallIn: 0.45, door: 0.7, back: 0.9, sign: 0.55, gate: 1.05, boss: 1.25, arm: 0.35 }; // touches (tiles): wall = half width of a door or plaque, wallIn = how close to the wall; round radii; arm = step away first
  const SIZE = { hero: 1.5, foe: 1.45, boss: 2.3 };
  const own = Object.prototype.hasOwnProperty;

  /* ---------------------------------------------------------------- the plan */
  /** the floor plan of a quest with nF fights (boss: a barred boss room). Chambers on a coarse grid (3 wide), grown as a
      tree from the start at the bottom; the boss room is the farthest dead end; fight 1's room the nearest; about one
      side room per two fights; one or two extra corridors make loops (never into the boss room). Returns
      { t, cols, rows, rooms: [{x0, y0, w, h, role, i}], start, doors: [{i, tx, ty, fx, fy, sx, sy, bx, by, free}],
        gate: { bars: [tile index], x, y, room } | null, torches: [{x, y}], props: [RM.propsOf] } */
  function layout(seed, nF, boss) {
    nF = Math.max(1, Math.floor(+nF || 1));
    const r = RM.prng(seed >>> 0), ri = (a, b) => a + Math.floor(r() * (b - a + 1));
    const side = nF <= 2 ? 1 : Math.ceil(nF / 2), k = 1 + nF + (boss ? 1 : 0) + side;
    const GH = Math.max(3, Math.ceil(k / GW) + 1), cols = GW * CW + 2, rows = GH * CH + 2;
    const t = new Uint8Array(cols * rows), at = (x, y) => y * cols + x;
    const tile = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows) ? WALL : t[at(x, y)];
    const cells = new Map(), key = (gx, gy) => gx + ',' + gy, edges = [];
    cells.set(key(1, GH - 1), { gx: 1, gy: GH - 1, n: [] });
    for (let guard = 0; cells.size < k && guard < 20000; guard++) {
      const list = [...cells.values()], from = list[Math.floor(r() * list.length)];
      const d = [[1, 0], [-1, 0], [0, -1], [0, 1]][Math.floor(r() * 4)], gx = from.gx + d[0], gy = from.gy + d[1];
      if (gx < 0 || gy < 0 || gx >= GW || gy >= GH || cells.has(key(gx, gy))) continue;
      const c = { gx, gy, n: [] }; cells.set(key(gx, gy), c); from.n.push(c); c.n.push(from); edges.push([from, c]);
    }
    const list = [...cells.values()], start = list[0];
    const hops = from => { const d = new Map([[from, 0]]), q = [from]; while (q.length) { const c = q.shift(); for (const n of c.n) if (!d.has(n)) { d.set(n, d.get(c) + 1); q.push(n); } } return d; };
    const dist = hops(start);
    let bossC = null;
    if (boss) {
      const leaves = list.filter(c => c !== start && c.n.length === 1);
      bossC = (leaves.length ? leaves : list.filter(c => c !== start)).sort((a, b) => dist.get(b) - dist.get(a) || a.gy - b.gy || a.gx - b.gx)[0];
    }
    const rest = list.filter(c => c !== start && c !== bossC).sort((a, b) => dist.get(a) - dist.get(b) || b.gy - a.gy || a.gx - b.gx);
    const pool = rest.slice(1), sideSet = new Set();
    for (let s = 0; s < Math.min(side, rest.length - nF); s++) sideSet.add(pool.splice(Math.floor(r() * pool.length), 1)[0]);
    let fi = 0;
    for (const c of rest) { if (sideSet.has(c)) c.role = 'side'; else { c.role = 'fight'; c.i = fi++; } }
    start.role = 'start'; if (bossC) bossC.role = 'boss';
    const loops = k >= 10 ? 2 : k >= 6 ? 1 : 0;
    for (let l = 0; l < loops; l++) {
      const pairs = [];
      for (const a of list) for (const b of list) if (a !== bossC && b !== bossC && a !== b && Math.abs(a.gx - b.gx) + Math.abs(a.gy - b.gy) === 1 && !a.n.includes(b) && key(a.gx, a.gy) < key(b.gx, b.gy)) pairs.push([a, b]);
      if (pairs.length) { const [a, b] = pairs[Math.floor(r() * pairs.length)]; a.n.push(b); b.n.push(a); edges.push([a, b]); }
    }
    const rooms = [];
    for (const c of list) {
      const sz = { start: [6, 5], boss: [7, 6] }[c.role], w = sz ? sz[0] : c.role === 'fight' ? ri(5, 7) : ri(4, 6), h = sz ? sz[1] : c.role === 'fight' ? ri(4, 6) : ri(4, 5);
      const ox = 1 + c.gx * CW, oy = 1 + c.gy * CH;
      const rr = { x0: ox + 1 + ri(0, CW - 2 - w), y0: oy + 1 + ri(0, CH - 2 - h), w, h, gx: c.gx, gy: c.gy, role: c.role, i: c.role === 'fight' ? c.i : -1 };
      c.room = rr; rooms.push(rr);
      for (let y = rr.y0; y < rr.y0 + h; y++) for (let x = rr.x0; x < rr.x0 + w; x++) t[at(x, y)] = FLOOR;
    }
    const mid = rr => ({ x: rr.x0 + Math.floor((rr.w - 1) / 2), y: rr.y0 + Math.floor((rr.h - 1) / 2) });
    const carve = (x, y) => { for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) { const X = x + dx, Y = y + dy; if (X > 0 && Y > 0 && X < cols - 1 && Y < rows - 1) t[at(X, Y)] = FLOOR; } };
    for (const [a, b] of edges) {
      const A = mid(a.room), B = mid(b.room);
      if (a.gy === b.gy) { for (let x = Math.min(A.x, B.x); x <= Math.max(A.x, B.x); x++) carve(x, A.y); for (let y = Math.min(A.y, B.y); y <= Math.max(A.y, B.y); y++) carve(B.x, y); }
      else { for (let y = Math.min(A.y, B.y); y <= Math.max(A.y, B.y); y++) carve(A.x, y); for (let x = Math.min(A.x, B.x); x <= Math.max(A.x, B.x); x++) carve(x, B.y); }
    }
    const inRoom = (rr, x, y) => x >= rr.x0 && x < rr.x0 + rr.w && y >= rr.y0 && y < rr.y0 + rr.h;
    let gate = null;
    if (bossC) {
      const br = bossC.room, bars = [];
      for (let y = br.y0 - 1; y <= br.y0 + br.h; y++) for (let x = br.x0 - 1; x <= br.x0 + br.w; x++) if (!inRoom(br, x, y) && t[at(x, y)] === FLOOR) { t[at(x, y)] = BARS; bars.push(at(x, y)); }
      gate = { bars, x: br.x0 + br.w / 2, y: br.y0 + br.h / 2 + 0.3, room: rooms.indexOf(br) };
    }
    // a door in the north wall of every fight room (a wall tile with wall on both sides, near the middle)
    const doors = [];
    for (const rr of rooms.filter(x => x.role === 'fight').sort((a, b) => a.i - b.i)) {
      const y = rr.y0 - 1, m = rr.x0 + (rr.w - 1) / 2;
      let best = null, bs = Infinity;
      for (let x = rr.x0 + 1; x <= rr.x0 + rr.w - 2; x++) {
        if (tile(x, y) !== WALL) continue;
        const v = (tile(x - 1, y) === WALL && tile(x + 1, y) === WALL ? 0 : 10) + Math.abs(x - m);
        if (v < bs) { bs = v; best = x; }
      }
      const free = best == null, dx = free ? Math.floor(m) : best;
      const d = { i: rr.i, tx: dx, ty: free ? rr.y0 : y, fx: dx + 0.5, fy: free ? rr.y0 + 1.5 : rr.y0 + 0.5, free, room: rooms.indexOf(rr) };
      // the 📖 plaque on the wall beside it (two tiles away if it can, else next to it); a door standing free (no wall):
      // a sign post on the floor. The comeback bad guy waits one step in front of the door
      const wx = free ? null : [dx + 2, dx - 2, dx + 1, dx - 1].find(x => x >= rr.x0 && x < rr.x0 + rr.w && tile(x, y) === WALL && tile(x, y + 1) === FLOOR);
      if (wx != null) { d.sx = wx + 0.5; d.sy = y + 0.5; d.sWall = true; }
      else { const sp = [d.fx + 1.5, d.fx - 1.5].find(x => inRoom(rr, Math.floor(x), Math.floor(d.fy))); d.sx = sp != null ? sp : d.fx + 0.01; d.sy = sp != null ? d.fy : d.fy + 1.6; d.sWall = false; }
      d.bx = d.fx; d.by = d.fy + 1;
      doors.push(d);
    }
    // a torch on the north wall of every room (never on a door or right beside it)
    const torches = [];
    for (const rr of rooms) {
      const y = rr.y0 - 1, dr = doors.find(d => d.room === rooms.indexOf(rr) && !d.free);
      const xs = [];
      for (let x = rr.x0; x < rr.x0 + rr.w; x++) if (tile(x, y) === WALL && tile(x, y + 1) === FLOOR && (!dr || Math.abs(x - dr.tx) > 1)) xs.push(x);
      if (xs.length) torches.push({ x: xs[Math.floor(r() * xs.length)] + 0.5, y: y + 0.5 });
    }
    const sR = start.room, st = { x: sR.x0 + Math.floor(sR.w / 2) + 0.5, y: sR.y0 + sR.h - 0.5 };
    // 2.12: cobwebs, bones and skulls (RM.propsOf: decoration only, own random numbers, so the plan stays the same);
    // they keep clear of corridors, doors and what stands in front of them, plaques, signs, the gate and torches
    const doorway = (x, y) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const v = tile(x + dx, y + dy); if ((v === FLOOR || v === BARS) && !rooms.some(rr => inRoom(rr, x + dx, y + dy))) return true; } return false; };
    const keep = doors.flatMap(d => [{ x: d.fx, y: d.fy }, { x: d.bx, y: d.by }].concat(d.sWall ? [{ x: d.sx, y: d.sy + 1 }] : [{ x: d.sx, y: d.sy }], d.free ? [{ x: d.tx + 0.5, y: d.ty + 0.5 }] : [])).concat(gate ? [{ x: gate.x, y: gate.y }] : []);
    const wall = torches.concat(doors.filter(d => !d.free).map(d => ({ x: d.tx + 0.5, y: d.ty + 0.5 })), doors.filter(d => d.sWall).map(d => ({ x: d.sx, y: d.sy })));
    const props = RM.propsOf ? RM.propsOf(seed >>> 0, t, cols, rooms, { doorway, keep, wall, torches, start: st }) : [];
    return { t, cols, rows, rooms, start: st, doors, gate, torches, props };
  }
  /** a plan's problems (tests): every door reachable before the gate opens, the boss only through it, all on the floor */
  function check(L) {
    const errs = [], { t, cols } = L, ti = (x, y) => Math.floor(y) * cols + Math.floor(x);
    const bf = o => RM.bfsOf(t, cols, L.rows, Math.floor(L.start.x), Math.floor(L.start.y), o), shut = bf(false), open = bf(true), sI = ti(L.start.x, L.start.y);
    if (t[sI] !== FLOOR) errs.push('start not on the floor');
    const fl = (x, y) => t[ti(x, y)] === FLOOR;
    L.doors.forEach((d, k) => {
      if (d.i !== k) errs.push(`door ${k} has number ${d.i}`);
      if (!d.free && t[d.ty * cols + d.tx] !== WALL) errs.push(`door ${k} not in a wall`);
      if (!fl(d.fx, d.fy) || !fl(d.bx, d.by)) errs.push(`door ${k}: front or comeback spot not on the floor`);
      if (d.sWall ? t[ti(d.sx, d.sy)] !== WALL || !fl(d.sx, d.sy + 1) : !fl(d.sx, d.sy)) errs.push(`door ${k}: the sign not on a wall face or the floor`);
      if (shut[ti(d.fx, d.fy)] < 0) errs.push(`door ${k} not reachable`);
      if (d.sWall ? Math.abs(d.sx - d.fx) < 0.99 : Math.hypot(d.sx - d.fx, d.sy - d.fy) < R.door + R.sign + 0.1) errs.push(`door ${k}: sign too close`);
      for (const e of L.doors) if (e !== d && Math.hypot(e.fx - d.fx, e.fy - d.fy) < 2) errs.push(`doors ${k} and ${e.i} too close`);
    });
    if (L.gate) {
      const g = ti(L.gate.x, L.gate.y);
      if (t[g] !== FLOOR) errs.push('boss spot not on the floor');
      if (shut[g] >= 0) errs.push('boss reachable without the gate'); if (open[g] < 0) errs.push('boss not reachable');
      if (L.gate.bars.length < 2) errs.push('gate bars ' + L.gate.bars.length);
    }
    L.rooms.forEach((rr, k) => { if (rr.role !== 'boss' && shut[(rr.y0) * cols + rr.x0] < 0) errs.push(`room ${k} (${rr.role}) not reachable`); });
    return errs;
  }

  /* ---------------------------------------------------------------- what was seen: a bit string, saved as text */
  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  function pack(bits) { let s = ''; for (let i = 0; i < bits.length; i += 6) { let v = 0; for (let k = 0; k < 6; k++) if (bits[i + k]) v |= 1 << k; s += B64[v]; } return s.replace(/A+$/, ''); }
  function unpack(s, into) { s = typeof s === 'string' ? s : ''; for (let j = 0; j < s.length && j * 6 < into.length; j++) { const v = B64.indexOf(s[j]); if (v < 0) continue; for (let k = 0; k < 6 && j * 6 + k < into.length; k++) into[j * 6 + k] = (v >> k) & 1; } return into; }

  /* ---------------------------------------------------------------- the world: the rules without a screen */
  /** o: { seed, fights: [{ id, title, won, stars, back, sheet }], boss: { open, won, need } | null, saved }.
      step(dt ms, direction) moves him, lights what he sees and returns the events of this frame:
      { kind: 'found', id } | { kind: 'enter', what: 'fight' | 'rematch' | 'boss', id } | { kind: 'sheet', id } | { kind: 'locked' } */
  function world(o) {
    o = o || {};
    const fights = Array.isArray(o.fights) ? o.fights : [], boss = o.boss || null, seed = o.seed >>> 0;
    const L = layout(seed, fights.length, !!boss), { t, cols, rows } = L;
    const sig = 'q1-' + RM.hash([seed, fights.length, boss ? 1 : 0, cols, rows].join('|'));
    const sv = o.saved && typeof o.saved === 'object' ? o.saved : null;
    const seen = new Uint8Array(cols * rows), vis = new Float32Array(cols * rows);
    const ids = new Set(fights.map(f => String(f.id)).concat(boss ? ['boss'] : []));
    const found = new Set((sv && Array.isArray(sv.found) ? sv.found : []).map(String).filter(id => ids.has(id)));
    const gateOpen = !!(boss && boss.open);
    const tileAt = (x, y) => (x < 0 || y < 0 || x >= cols || y >= rows) ? WALL : t[y * cols + x];
    const solidAt = (x, y) => !RM.passable(tileAt(Math.floor(x), Math.floor(y)), gateOpen);
    const standable = (x, y) => !solidAt(x - RM.K.HW, y - RM.K.HH) && !solidAt(x + RM.K.HW, y - RM.K.HH) && !solidAt(x - RM.K.HW, y + RM.K.HH) && !solidAt(x + RM.K.HW, y + RM.K.HH);
    const hero = { x: L.start.x, y: L.start.y, dir: 1, moving: false };
    if (sv && sv.sig === sig) {
      unpack(sv.seen, seen);
      // the saved place only when he can walk from there to the start (not shut in behind bars that closed again)
      const x = +sv.x, y = +sv.y, reach = () => RM.bfsOf(t, cols, rows, Math.floor(L.start.x), Math.floor(L.start.y), gateOpen)[Math.floor(y) * cols + Math.floor(x)] >= 0;
      if (isFinite(x) && isFinite(y) && standable(x, y) && reach()) { hero.x = x; hero.y = y; }
    }
    const news = gateOpen && !!sv && sv.gate === false && found.has('boss'); // the gate was shut when he was here last
    const step0 = RM.mover(solidAt, hero), sightG = { t, cols, rows, rooms: L.rooms, seen, vis };
    const roomAt = (x, y) => L.rooms.findIndex(rr => x >= rr.x0 && x < rr.x0 + rr.w && y >= rr.y0 && y < rr.y0 + rr.h);
    const w = { L, sig, hero, seen, vis, found, gateOpen, news, mode: 'walk', room: -1, fights, boss, v: { x: 0, y: 0 } }; // v: the direction held this frame
    // what can be touched: doors and plaques in the wall (walk up into the wall under them, pushing up: passing by
    // along the wall or cutting a corner beside them does nothing), the comebacks in front of the doors, the shut gate and the boss (come near them)
    const spots = [];
    // (only from the floor row right under the wall tile: a hero further north in the same column is somewhere else)
    const wallSpot = (key, x, wy, ev) => spots.push({ key, ev, hit: () => w.v.y < -0.3 && Math.abs(hero.x - x) < R.wall && hero.y > wy + 1 && hero.y < wy + 1 + R.wallIn, away: () => Math.abs(hero.x - x) > R.wall + R.arm || hero.y > wy + 1 + R.wallIn + R.arm || hero.y < wy });
    const roundSpot = (key, pts, r, ev) => { const d = () => Math.min(...pts.map(p => Math.hypot(hero.x - p.x, hero.y - p.y))); spots.push({ key, ev, hit: () => d() < r, away: () => d() > r + R.arm }); };
    L.doors.forEach((d, k) => {
      const f = fights[k]; if (!f) return;
      const ev = { kind: 'enter', what: f.back ? 'rematch' : 'fight', id: String(f.id) };
      if (d.free) roundSpot('d' + k, [{ x: d.fx, y: d.fy }], R.door, ev); else wallSpot('d' + k, d.fx, d.ty, ev);
      if (f.back) roundSpot('b' + k, [{ x: d.bx, y: d.by }], R.back, { kind: 'enter', what: 'rematch', id: String(f.id) });
      if (f.sheet) { const ev2 = { kind: 'sheet', id: String(f.id) }; if (d.sWall) wallSpot('s' + k, d.sx, Math.floor(d.sy), ev2); else roundSpot('s' + k, [{ x: d.sx, y: d.sy }], R.sign, ev2); }
    });
    if (L.gate && boss) {
      if (gateOpen) roundSpot('B', [{ x: L.gate.x, y: L.gate.y }], R.boss, { kind: 'enter', what: 'boss', id: 'boss' });
      else roundSpot('g', L.gate.bars.map(i => ({ x: i % cols + 0.5, y: Math.floor(i / cols) + 0.5 })), R.gate, { kind: 'locked' });
    }
    const armed = new Map();
    const arm = () => { for (const s of spots) armed.set(s.key, !s.hit() && s.away()); };
    arm();
    const look = () => { w.room = roomAt(hero.x, hero.y); RM.sight(sightG, hero, w.room); };
    const lit = i => vis[i] >= 0.5;
    /** one frame: dt in ms, v the direction held ({x, y}, length 0 or 1) */
    w.step = (dt, v) => {
      const ev = []; w.v = v && (v.x || v.y) ? v : { x: 0, y: 0 };
      if (w.mode === 'walk' && dt > 0 && v && (v.x || v.y)) step0(Math.min(100, dt) / 1000, v); else hero.moving = false;
      look();
      L.doors.forEach((d, k) => {
        const f = fights[k]; if (!f || found.has(String(f.id))) return;
        if (lit(d.ty * cols + d.tx) || lit(Math.floor(d.fy) * cols + Math.floor(d.fx))) { found.add(String(f.id)); ev.push({ kind: 'found', id: String(f.id) }); }
      });
      if (L.gate && boss && !found.has('boss') && (L.gate.bars.some(lit) || lit(Math.floor(L.gate.y) * cols + Math.floor(L.gate.x)))) { found.add('boss'); ev.push({ kind: 'found', id: 'boss' }); }
      if (w.mode === 'walk') for (const s of spots) {
        if (!armed.get(s.key)) { if (s.away()) armed.set(s.key, true); continue; }
        if (s.hit()) { armed.set(s.key, false); ev.push(Object.assign({}, s.ev)); if (s.ev.kind === 'enter') { w.mode = 'enter'; w.at = s; break; } }
      }
      return ev;
    };
    /** after a door: he stands one step in front of it (so the map shows him there when the fight is over) */
    w.backOff = () => {
      const s = w.at; if (!s) return;
      const d = s.key[0] === 'd' || s.key[0] === 'b' ? L.doors[+s.key.slice(1)] : null;
      if (d && standable(d.fx, d.by + 0.25)) { hero.x = d.fx; hero.y = d.by + 0.25; }
      if (s.key === 'B' && L.gate) { // after the boss: in front of his gate, outside the bars (they may shut again one day)
        const br = L.rooms[L.gate.room], inB = (x, y) => !!br && x >= br.x0 && x < br.x0 + br.w && y >= br.y0 && y < br.y0 + br.h;
        out: for (const i of L.gate.bars) for (const [ax, ay] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
          const nx = i % cols + ax, ny = Math.floor(i / cols) + ay;
          if (tileAt(nx, ny) === FLOOR && !inB(nx, ny) && standable(nx + 0.5, ny + 0.5)) { hero.x = nx + 0.5; hero.y = ny + 0.5; break out; }
        }
      }
      arm();
    };
    /** walking again (the fight did not start, e.g. the hero picker was closed) */
    w.resume = () => { w.mode = 'walk'; w.at = null; };
    w.state = () => ({ sig, seen: pack(seen), found: [...found], x: Math.round(hero.x * 100) / 100, y: Math.round(hero.y * 100) / 100, gate: gateOpen });
    look(); // what he sees where he stands counts at once (found doors come with the first step)
    return w;
  }

  /* ---------------------------------------------------------------- the screen: canvas, pad, keys, frame loop */
  const MEM = new Map(), LIVE = new Map(); // per key (child + quest): the last state, and the map on screen
  let okCache = null;
  /** can this browser draw the map? (no canvas: app.js shows every fight in the list, as before) */
  function ok() {
    if (okCache != null) return okCache;
    try { okCache = RM.hasDoc() && !!(document.createElement('canvas').getContext || null) && typeof requestAnimationFrame === 'function'; } catch (e) { okCache = false; }
    return okCache;
  }
  /** o: world's o plus { key, subj, hero (look), save(state), onFound(id), onEnter(what, id), onSheet(id), sound(k), busy(),
      rooms + src (the world file's room pictures and their URLs: RM.skinOf) }
      Returns { el, found, stop, world } or null (no canvas). The map stops itself when its element leaves the page. */
  function map(o) {
    if (!ok()) return null;
    o = o || {};
    const key = String(o.key || '');
    const old = LIVE.get(key); if (old) old.stop(); // its state goes to MEM first: the new one goes on from there
    const mem = MEM.get(key);
    const w = world(Object.assign({}, o, { saved: mem || o.saved }));
    const cv = document.createElement('canvas'), g = cv.getContext('2d');
    if (!g) return null;
    const el = document.createElement('div'); el.className = 'qmap'; el.setAttribute('role', 'img'); el.setAttribute('aria-label', 'Karte der Quest. Steuere den Helden mit dem Steuerkreuz.');
    el.appendChild(cv);
    const inp = { x: 0, y: 0, keys: new Set(), pad: { x: 0, y: 0 } }, pad = RM.makePad(inp);
    pad.hidden = false; el.appendChild(pad);
    const L = w.L, lookName = (RM.dev && RM.dev.look && own.call(RM.PAL, RM.dev.look) && RM.dev.look) || RM.lookOf(o.subj), pal = RM.PAL[lookName];
    const tone = k => { try { if (o.sound) o.sound(k); } catch (e) { /* a sound never stops the map */ } };
    const st = { clock: 0, last: null, started: false, alive: true, raf: 0, saveAt: 0, moved: false, hint: null, fade: null, cam: { x: w.hero.x, y: w.hero.y }, W: 0, H: 0, dpr: 1, still: RM.rm(), gateT: w.news ? 0 : -1 };
    let cache = null; const fog = RM.makeFog(L.cols, L.rows);
    const skin = typeof RM.skinOf === 'function' ? RM.skinOf(o, o.subj) : null; // the room pictures of the world file, or null
    const art = typeof RM.propArtOf === 'function' ? RM.propArtOf(o, o.subj, L.props) : null; // 2.13 the prop pictures, or null
    const dark = i => { const v = w.vis[i]; return v >= 1 ? 0 : w.seen[i] ? RM.K.DIM * (1 - v) : 1 - v; };
    for (const lk of [o.hero, o.boss && o.boss.look].concat((o.fights || []).map(f => f && f.foe))) try { if (lk && lk.url && typeof ST !== 'undefined' && ST.image) ST.image(lk.url); } catch (e) { /* only a preload */ }
    const hint = (text, ms) => { st.hint = { text, until: st.clock + (ms || 2200) }; };
    if (w.news) { hint('👑 Das Tor ist offen!', 2600); tone('loot'); }
    else if (!w.found.size) hint('🔦 Erkunde die Karte: Finde die Türen!', 3200);

    function save() {
      st.saveAt = st.clock; st.moved = false;
      const s = w.state(); MEM.set(key, s);
      try { if (o.save) o.save(s); } catch (e) { /* saving never stops the map */ }
    }
    const clearInput = () => { inp.x = inp.y = 0; inp.keys.clear(); inp.pad = { x: 0, y: 0 }; if (pad.clear) pad.clear(); };
    const busy = () => { try { return !!(o.busy && o.busy()); } catch (e) { return false; } };
    // a laptop's arrow keys steer only while the map is on screen (else they scroll the page); letting go always counts
    const inView = () => { try { const r = el.getBoundingClientRect(), vh = window.innerHeight || 0; return r.bottom > 60 && r.top < vh - 60; } catch (e) { return true; } };
    function onKey(e) { if (!st.alive || busy() || w.mode !== 'walk') return; if (e.type === 'keydown' && !inView()) return; RM.applyKey(inp, e); }
    const onBlur = () => clearInput();
    const onVis = () => { if (document.hidden) { clearInput(); save(); } };
    function keysOn() { window.addEventListener('keydown', onKey); window.addEventListener('keyup', onKey); window.addEventListener('blur', onBlur); document.addEventListener('visibilitychange', onVis); }
    function keysOff() { window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onKey); window.removeEventListener('blur', onBlur); document.removeEventListener('visibilitychange', onVis); }
    function stop() {
      if (!st.alive) return;
      st.alive = false; if (st.raf) cancelAnimationFrame(st.raf); keysOff(); save();
      if (cache) { cache.width = cache.height = 0; cache = null; } // the big picture goes at once (phones keep canvases long)
      if (LIVE.get(key) === api) LIVE.delete(key);
    }
    const connected = () => (typeof el.isConnected === 'boolean' ? el.isConnected : document.body.contains(el));
    function frame(ts) {
      if (!st.alive) return;
      if (!connected()) { if (st.started) { stop(); return; } st.raf = requestAnimationFrame(frame); return; }
      if (!st.started) { st.started = true; keysOn(); }
      try { // one bad frame never stops the map (the next frame still notices when it left the page)
        let dt = st.last == null ? 0 : Math.min(100, Math.max(0, ts - st.last)); st.last = ts;
        if (document.hidden) dt = 0;
        st.clock += dt; st.still = RM.rm();
        const b = busy(); if (b) clearInput();
        const v = b || w.mode !== 'walk' ? { x: 0, y: 0 } : RM.heldOf(inp);
        for (const e of w.step(dt, v)) handle(e);
        if (w.hero.moving) st.moved = true;
        if (st.moved && st.clock - st.saveAt > 15000) save(); // also on a door found, entering, hiding the app and leaving
        if (st.fade && !st.fade.fired && st.clock - st.fade.t0 >= (st.still ? 0 : 280)) enter();
        draw(dt);
      } catch (e) { if (!st.err) { st.err = true; console.warn('quest map', e); } }
      st.raf = requestAnimationFrame(frame);
    }
    function handle(e) {
      if (e.kind === 'found') {
        const k = (w.fights || []).findIndex(f => String(f.id) === e.id), f = w.fights[k];
        hint(e.id === 'boss' ? '👑 Tor des Endgegners gefunden!' : `🚪 Tür ${k + 1} gefunden: ${f ? f.title : ''}`);
        tone('piece'); save();
        try { if (o.onFound) o.onFound(e.id); } catch (x) { /* the list only */ }
      } else if (e.kind === 'sheet') { clearInput(); try { if (o.onSheet) o.onSheet(e.id); } catch (x) { /* a sheet only */ } }
      else if (e.kind === 'locked') { const n = w.boss && w.boss.need; hint(n === 1 ? '🔒 Erst den Kampf gewinnen!' : `🔒 Erst alle ${n || ''} Kämpfe gewinnen!`.replace('  ', ' ')); }
      else if (e.kind === 'enter') { clearInput(); tone('hop'); st.fade = { t0: st.clock, e }; }
    }
    function enter() {
      const e = st.fade.e; st.fade.fired = true;
      w.backOff(); save();
      try { if (o.onEnter) o.onEnter(e.what, e.id); } catch (x) { /* the fight start shows its own error */ }
      // still here (the hero picker was closed, or no fight started): he walks on
      setTimeout(() => { if (st.alive) { st.fade = null; w.resume(); } }, 700);
    }

    /* ---------------- drawing */
    const sx = x => st.W / 2 + (x - st.cam.x) * st.s, sy = y => st.H * 0.5 + (y - st.cam.y) * st.s;
    function size() {
      const W = el.clientWidth || 0, H = el.clientHeight || 0, dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
      if (W !== st.W || H !== st.H || dpr !== st.dpr) { st.W = W; st.H = H; st.dpr = dpr; cv.width = Math.max(1, Math.round(W * dpr)); cv.height = Math.max(1, Math.round(H * dpr)); }
      return W >= 40 && H >= 40;
    }
    function draw(dt) {
      if (!size()) return;
      const W = st.W, H = st.H, cx = g;
      cx.setTransform(st.dpr, 0, 0, st.dpr, 0, 0);
      st.s = Math.max(12, Math.min(W / VIEW_TW, H / VIEW_TH));
      const k = dt ? 1 - Math.exp(-dt / 110) : (st.camInit ? 0 : 1); st.camInit = true;
      st.cam.x += (w.hero.x - st.cam.x) * k; st.cam.y += (w.hero.y - st.cam.y) * k;
      const s = st.s, Lf = st.cam.x - W / 2 / s - 1, Rt = st.cam.x + W / 2 / s + 1, Tp = st.cam.y - H * 0.5 / s - 2, Bt = st.cam.y + H * 0.5 / s + 2;
      cx.fillStyle = '#000'; cx.fillRect(0, 0, W, H);
      // the pictures have loaded since: once more with them
      if (cache && ((!cache.skinTried && skin && skin.ready()) || (!cache.artTried && art && art.ready()))) cache = null;
      if (!cache) { const on = !!(skin && skin.ready()); cache = RM.paintTiles(L.t, L.cols, L.rows, pal, o.seed >>> 0, on || art ? RM.tpxFor(L.cols, L.rows) : TPX, on ? skin : null, L.props, art); }
      if (cache) {
        const x0 = Math.max(0, Math.floor(Lf)), y0 = Math.max(0, Math.floor(Tp)), x1 = Math.min(L.cols, Math.ceil(Rt)), y1 = Math.min(L.rows, Math.ceil(Bt)), q = cache.tpx || TPX;
        if (x1 > x0 && y1 > y0) { cx.imageSmoothingEnabled = true; cx.drawImage(cache, x0 * q, y0 * q, (x1 - x0) * q, (y1 - y0) * q, sx(x0), sy(y0), (x1 - x0) * s + 0.5, (y1 - y0) * s + 0.5); }
      }
      for (const tc of L.torches) if (tc.x > Lf && tc.x < Rt && tc.y > Tp && tc.y < Bt) RM.paintTorch(cx, sx(tc.x), sy(tc.y), s, st.clock, st.still);
      L.doors.forEach((d, i) => { const f = w.fights[i]; if (f && d.tx > Lf - 2 && d.tx < Rt + 2 && d.ty > Tp - 1 && d.ty < Bt + 1) { door(cx, d, f, i, s); if (f.sheet && d.sWall) plaque(cx, sx(d.sx), sy(d.sy), s); } });
      // the figures and the gate, in depth order (feet lower on the screen = in front)
      const items = [], tt = st.clock;
      if (L.gate && w.boss) {
        const gk = st.gateT >= 0 ? RM.clamp01(st.gateT / (st.still ? 1 : 900)) : (w.gateOpen ? 1 : 0);
        if (gk < 1) for (const i of L.gate.bars) { const x = i % L.cols, y = Math.floor(i / L.cols); items.push({ y: y + 1, draw: () => bars(cx, sx(x), sy(y), s, gk) }); }
        const bl = (o.boss && o.boss.look) || { emoji: '🐉' };
        items.push({ y: L.gate.y, draw: () => { RM.paintFigure(cx, bl, 'idle', sx(L.gate.x), sy(L.gate.y + 0.3), SIZE.boss * s, w.hero.x < L.gate.x ? -1 : 1, 1, tt, st.still); if (w.boss.won) stars(cx, sx(L.gate.x), sy(L.gate.y - SIZE.boss + 0.1), s, 3, 3); } });
      }
      L.doors.forEach((d, i) => {
        const f = w.fights[i]; if (!f) return;
        if (f.sheet && !d.sWall) items.push({ y: d.sy, draw: () => sign(cx, sx(d.sx), sy(d.sy), s) });
        if (f.back) items.push({ y: d.by, draw: () => { RM.paintFigure(cx, f.foe || { emoji: '👹' }, 'idle', sx(d.bx), sy(d.by + 0.3), SIZE.foe * s, w.hero.x < d.bx ? -1 : 1, 1, tt + i * 700, st.still); RM.paintMark(cx, '↻', sx(d.bx), sy(d.by - SIZE.foe + 0.15), s); } });
      });
      const hk = st.fade ? 1 - RM.clamp01((st.clock - st.fade.t0) / 280) * 0.6 : 1;
      items.push({ y: w.hero.y, draw: () => RM.paintFigure(cx, o.hero || { emoji: '🦸' }, w.hero.moving ? 'walk' : 'idle', sx(w.hero.x), sy(w.hero.y + 0.3), SIZE.hero * s, w.hero.dir, hk, tt, st.still) });
      items.sort((a, b) => a.y - b.y);
      for (const it of items) it.draw();
      fog.draw(cx, sx(-1), sy(-1), s, dark);
      if (st.gateT >= 0 && st.gateT < 900) st.gateT += dt;
      hud(cx, W, H, s);
      if (st.fade) { const a = RM.clamp01((st.clock - st.fade.t0) / 280) * 0.85; cx.fillStyle = `rgba(0,0,0,${a.toFixed(3)})`; cx.fillRect(0, 0, W, H); }
    }
    /** a fight's door in the north wall: shut (wood, its number), open after a win (warm light, the stars), a ↻ glow
        while its bad guy is back */
    function door(cx, d, f, i, s) {
      const X = sx(d.tx), Y = sy(d.ty), T = s, l = X + T * 0.12, r = X + T * 0.88, rad = (r - l) / 2, top = Y + T * 0.05, bot = Y + T * (d.free ? 1 : 1.02);
      const arch = () => { cx.beginPath(); cx.moveTo(l, bot); cx.lineTo(l, top + rad); cx.arc(l + rad, top + rad, rad, Math.PI, 0); cx.lineTo(r, bot); cx.closePath(); };
      cx.fillStyle = RM.mix(pal.wall2, '#000000', 0.45); cx.fillRect(X + T * 0.04, Y - T * 0.08, T * 0.92, bot - Y + T * 0.08); // the frame
      if (f.won && !f.back) {
        arch(); cx.fillStyle = '#120c08'; cx.fill();
        const gl = cx.createLinearGradient(0, top, 0, bot); gl.addColorStop(0, 'rgba(255,229,138,.85)'); gl.addColorStop(1, 'rgba(255,190,90,.35)');
        arch(); cx.fillStyle = gl; cx.fill();
      } else {
        arch(); cx.fillStyle = '#7a4f2a'; cx.fill();
        cx.save(); arch(); cx.clip();
        cx.strokeStyle = '#563619'; cx.lineWidth = Math.max(1, T * 0.04);
        for (let q = 1; q < 4; q++) { const x = l + (r - l) * q / 4; cx.beginPath(); cx.moveTo(x, top); cx.lineTo(x, bot); cx.stroke(); }
        cx.fillStyle = '#2f2f33'; cx.fillRect(l, top + (bot - top) * 0.38, r - l, T * 0.07); cx.fillRect(l, top + (bot - top) * 0.75, r - l, T * 0.07);
        cx.restore();
        if (f.back) { // a pulsing orange glow: his bad guy is back
          const ph = st.still ? 0.6 : 0.5 + 0.5 * Math.sin(st.clock / 240);
          cx.save(); arch(); cx.lineWidth = Math.max(2, T * 0.08); cx.strokeStyle = `rgba(255,146,43,${(0.45 + 0.5 * ph).toFixed(3)})`; cx.stroke(); cx.restore();
        }
      }
      // the number plate over the door
      const px = X + T / 2, py = Y - T * 0.12, pr = T * 0.2;
      cx.beginPath(); cx.arc(px, py, pr, 0, Math.PI * 2); cx.fillStyle = f.won ? '#ffd43b' : '#e6c46a'; cx.fill(); cx.lineWidth = Math.max(1, T * 0.04); cx.strokeStyle = '#6b4f1d'; cx.stroke();
      cx.fillStyle = '#3d2a08'; cx.font = `900 ${Math.round(T * 0.26)}px system-ui, sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(String(i + 1), px, py + T * 0.01);
      if (f.won) stars(cx, px, py - T * 0.34, s, f.stars || 1, 3);
    }
    function stars(cx, X, Y, s, n, of) {
      cx.font = `900 ${Math.round(s * 0.26)}px system-ui, sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle';
      const txt = '★'.repeat(Math.max(0, Math.min(of, n))), off = '★'.repeat(Math.max(0, of - n)), wAll = cx.measureText(txt + off).width;
      cx.lineWidth = 3; cx.strokeStyle = 'rgba(0,0,0,.55)'; cx.strokeText(txt + off, X, Y);
      cx.textAlign = 'left'; cx.fillStyle = '#ffd43b'; cx.fillText(txt, X - wAll / 2, Y); cx.fillStyle = '#868e96'; cx.fillText(off, X - wAll / 2 + cx.measureText(txt).width, Y);
    }
    function sign(cx, X, Y, s) {
      cx.fillStyle = '#6b4424'; cx.fillRect(X - s * 0.05, Y - s * 0.75, s * 0.1, s * 0.75);
      cx.fillStyle = '#c8955a'; cx.strokeStyle = '#6b4424'; cx.lineWidth = Math.max(1, s * 0.04);
      cx.fillRect(X - s * 0.36, Y - s * 1.02, s * 0.72, s * 0.5); cx.strokeRect(X - s * 0.36, Y - s * 1.02, s * 0.72, s * 0.5);
      cx.font = `${Math.round(s * 0.34)}px system-ui, "Noto Color Emoji", sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillStyle = '#000';
      cx.fillText('📖', X, Y - s * 0.77);
    }
    /** the 📖 plaque on the wall face beside a door (X, Y = the middle of its wall tile) */
    function plaque(cx, X, Y, s) {
      cx.fillStyle = '#c8955a'; cx.strokeStyle = '#6b4424'; cx.lineWidth = Math.max(1, s * 0.05);
      cx.fillRect(X - s * 0.34, Y - s * 0.26, s * 0.68, s * 0.52); cx.strokeRect(X - s * 0.34, Y - s * 0.26, s * 0.68, s * 0.52);
      cx.font = `${Math.round(s * 0.34)}px system-ui, "Noto Color Emoji", sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillStyle = '#000';
      cx.fillText('📖', X, Y + s * 0.01);
    }
    function bars(cx, X, Y, s, k) {
      const up = k * s * 0.9;
      cx.globalAlpha = 1 - k;
      cx.strokeStyle = '#2b2b2f'; cx.lineWidth = Math.max(2, s * 0.09); cx.lineCap = 'round';
      for (let q = 0; q < 4; q++) { const x = X + s * (0.14 + q * 0.24); cx.beginPath(); cx.moveTo(x, Y - s * 0.55 - up); cx.lineTo(x, Y + s * 0.95 - up); cx.stroke(); }
      cx.strokeStyle = '#55555c'; cx.lineWidth = Math.max(2, s * 0.08);
      cx.beginPath(); cx.moveTo(X, Y + s * 0.15 - up); cx.lineTo(X + s, Y + s * 0.15 - up); cx.stroke();
      cx.globalAlpha = 1;
    }
    /** the doors found (top left) and the hint of the moment */
    function hud(cx, W, H, s) {
      const n = w.fights.length, f = w.fights.filter(x => w.found.has(String(x.id))).length;
      const txt = `🚪 ${f}/${n}` + (w.boss ? (w.found.has('boss') ? '  👑 ✓' : '  👑 ?') : '');
      cx.font = `800 ${Math.round(Math.max(14, s * 0.42))}px system-ui, "Noto Color Emoji", sans-serif`; cx.textAlign = 'left'; cx.textBaseline = 'top';
      cx.lineWidth = 3; cx.strokeStyle = 'rgba(0,0,0,.65)'; cx.strokeText(txt, 12, 10); cx.fillStyle = '#fff'; cx.fillText(txt, 12, 10);
      if (st.hint && st.clock > st.hint.until) st.hint = null;
      if (st.hint) {
        RM.fitFont(cx, st.hint.text, W - 16, Math.max(15, s * 0.46), 11); cx.textAlign = 'center'; cx.textBaseline = 'middle'; // long titles get smaller
        const Y = H * 0.2; cx.lineWidth = 4; cx.strokeStyle = 'rgba(0,0,0,.65)'; cx.strokeText(st.hint.text, W / 2, Y); cx.fillStyle = '#fff'; cx.fillText(st.hint.text, W / 2, Y);
      }
    }
    const api = { el, found: w.found, stop, world: w, save };
    LIVE.set(key, api);
    st.raf = requestAnimationFrame(frame);
    return api;
  }
  /** forget the maps in memory (dev: the maps are reset) */
  function forget() { for (const m of [...LIVE.values()]) m.stop(); MEM.clear(); }

  return { layout, check, world, map, ok, forget, pack, unpack, R, test: { MEM, LIVE } };
})();
