/* Lernzeit 2.0 fight stage: one canvas with the scene, two fighters animated from sprite atlases, the coin with its
   time ring, hit sparks, speech bubbles, dizzy stars and floating numbers. game.js decides what happens (rules,
   health, coins); this file only shows it. Every move returns a Promise, so game.js can chain the scenes.
   Without the private graphics the fighters are big emoji and the scene a colour gradient.
   2.7: an optional layer (run.js, the run look "Lauf") paints the scene and moves the fighters between two questions. */
'use strict';
const ST = (() => {
  const now = () => performance.now();
  const reduce = () => window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let cv = null, cx = null, raf = 0, W = 0, Hh = 0, dpr = 1, ro = null, lastT = null;
  let sc = null;      // the scene on the canvas
  let gen = 0;        // counts scenes: a move of an old scene never touches a new one
  const imgCache = new Map();
  function image(url) {
    if (!url) return null;
    let im = imgCache.get(url);
    if (!im) { im = new Image(); im.decoding = 'async'; im.src = url; imgCache.set(url, im); if (imgCache.size > 80) imgCache.delete(imgCache.keys().next().value); }
    return im;
  }
  const ready = im => !!(im && im.complete && im.naturalWidth);

  /* ---------------------------------------------------------------- animations with fallbacks */
  const FB = {
    idle: ['idle'], walk: ['walk', 'run', 'idle'], run: ['run', 'walk', 'idle'], jump: ['jump', 'run', 'idle'],
    attack1: ['attack1', 'attack2', 'attack3', 'special', 'throw', 'idle'], attack2: ['attack2', 'attack1', 'attack3', 'special', 'idle'],
    attack3: ['attack3', 'attack2', 'attack1', 'special', 'idle'], special: ['special', 'attack3', 'attack2', 'attack1', 'idle'],
    throw: ['throw', 'attack1', 'idle'], hurt: ['hurt', 'idle'], dizzy: ['dizzy', 'hurt', 'idle'], ko: ['ko', 'hurt', 'idle'],
    slide: ['slide', 'run', 'idle'], taunt: ['taunt', 'idle'], proj: ['proj'],
  };
  function animOf(a, name) {
    const an = a.f && a.f.anims; if (!an) return null;
    for (const k of FB[name] || [name, 'idle']) if (an[k] && an[k].frames && an[k].frames.length) return Object.assign({ key: k }, an[k]);
    return null;
  }
  /** which attack moves this fighter really has (for the rotation in game.js) */
  function moves(f) {
    const an = (f && f.anims) || {};
    return ['attack1', 'attack2', 'attack3', 'special', 'jump', 'throw', 'slide'].filter(k => an[k] && an[k].frames && an[k].frames.length);
  }

  /* ---------------------------------------------------------------- scene */
  /** mount the canvas into `host` and build a new scene.
      o: { bg: url|null, grad: css colours [top, bottom], ground: 0..1, hero: {f, url, emoji, name}, foe: {...}, boss,
           layer } layer (2.7, run.js): { draw(cx, W, Hh, t, sc), ground(), front? } draws the scene instead of the picture */
  function mount(host, o) {
    unmount();
    gen++;
    cv = document.createElement('canvas'); cv.className = 'stagecv'; cv.setAttribute('aria-hidden', 'true');
    host.prepend(cv);
    cx = cv.getContext('2d');
    sc = {
      gen, bg: o.bg ? image(o.bg) : null, grad: o.grad || ['#7fb3d5', '#d6c9a8'], ground: o.ground || 0.86,
      hero: actor(o.hero, 'hero'), foe: actor(o.foe, 'foe', o.boss), fx: [], shakeT: 0, shakeA: 0, coin: null,
      layer: o.layer || null,
    };
    lastT = null;
    const size = () => {
      if (!cv) return;
      const r = cv.getBoundingClientRect(); dpr = Math.min(2.5, window.devicePixelRatio || 1);
      W = Math.max(1, r.width); Hh = Math.max(1, r.height);
      const w = Math.round(W * dpr), h = Math.round(Hh * dpr);
      if (cv.width === w && cv.height === h) return; // setting the size always wipes the canvas
      cv.width = w; cv.height = h;
      // 2.8: the resize comes after this frame was drawn but before it is shown: paint it again at once
      // (same time, so the run layer moves nothing), or every frame of the stage's grow shows an empty box
      if (sc && lastT != null && !document.hidden) paint(lastT);
    };
    size();
    if ('ResizeObserver' in window) { ro = new ResizeObserver(size); ro.observe(cv); }
    loop();
    return sc;
  }
  function unmount() {
    if (raf) cancelAnimationFrame(raf); raf = 0;
    if (ro) ro.disconnect(); ro = null;
    if (cv && cv.parentNode) cv.remove();
    cv = cx = null; sc = null; gen++;
  }
  function actor(o, side, boss) {
    o = o || {};
    return {
      side, f: o.f || null, atlas: o.url ? image(o.url) : null, emoji: o.emoji || (side === 'hero' ? '🦸' : '👾'), boss: !!boss,
      home: side === 'hero' ? 0.2 : 0.8, x: side === 'hero' ? 0.2 : (o.enter === false ? 0.8 : 1.15), dir: side === 'hero' ? 1 : -1,
      lift: 0, anim: 'idle', a: null, t0: now(), loop: true, end: null, alpha: 1, flash: 0, down: false, dizzy: false, kb: 0,
    };
  }
  /** display height of a fighter in css px (2.7: sz scales it, minions of the run look are 0.85) */
  const dispH = a => Hh * (a.boss ? 0.66 : 0.54) * (a.sz || 1);
  /** a run layer that threw once is switched off: the scene falls back to the picture or gradient */
  const layerOn = () => !!(sc.layer && !sc.layerOff);
  function layerFail(e) {
    sc.layerOff = true; sc.layerErr = e;
    try { console.warn('stage layer', e); } catch (x) { /* no console */ }
  }
  /** the scene's ground line in canvas px: the picture is drawn as "cover" anchored at the bottom, so a stage wider
      than the picture shows its lower part bigger and the ground moves down with it.
      2.7: with a run layer, the duel floor's screen line that the layer reports */
  const groundY = () => {
    if (layerOn()) { try { return sc.layer.ground() * Hh; } catch (e) { layerFail(e); } }
    const bg = sc.bg;
    if (!ready(bg)) return Hh * sc.ground;
    const s = Math.max(W / bg.naturalWidth, Hh / bg.naturalHeight);
    return Hh - (1 - sc.ground) * bg.naturalHeight * s;
  };

  /** play an animation; resolves when a one-shot animation ends (a loop resolves at once) */
  function play(a, name, opt = {}) {
    if (!sc) return Promise.resolve();
    const my = sc.gen;
    a.anim = name; a.a = animOf(a, name); a.t0 = now(); a.loop = opt.loop != null ? opt.loop : !!(a.a && a.a.loop); a.speed = opt.speed || 1;
    if (a.loop) { a.end = null; return Promise.resolve(); }
    const n = a.a ? a.a.frames.length : 1, fps = (a.a ? a.a.fps : 10) * a.speed;
    const ms = reduce() ? 1 : Math.max(opt.min || 0, (n / fps) * 1000);
    return new Promise(res => { a.end = res; setTimeout(() => { if (a.end === res) { a.end = null; } res(); }, ms + 30); })
      .then(() => { if (sc && sc.gen === my && opt.then) play(a, opt.then, { loop: true }); });
  }
  /** move a fighter to x (share of the width) in ms, with a moving animation; resolves on arrival */
  function moveTo(a, x, ms, name = 'run') {
    if (!sc) return Promise.resolve();
    const my = sc.gen, x0 = a.x, t0 = now(); ms = reduce() ? 1 : ms;
    play(a, name, { loop: true });
    return new Promise(res => {
      const step = () => {
        if (!sc || sc.gen !== my) { res(); return; }
        const k = Math.min(1, (now() - t0) / ms);
        a.x = x0 + (x - x0) * (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
        if (k < 1) requestAnimationFrame(step); else res();
      };
      step();
    });
  }
  /** a jump towards x: the jump frames, plus an arc when the frames themselves stay on the ground */
  function jumpTo(a, x, ms) {
    if (!sc) return Promise.resolve();
    const my = sc.gen, x0 = a.x, t0 = now(); ms = reduce() ? 1 : ms;
    play(a, 'jump', { loop: true });
    const own = !!(a.a && a.a.key === 'jump' && a.a.frames.some(fr => fr[5] > fr[3] * 1.05)); // frames above their ground line
    return new Promise(res => {
      const step = () => {
        if (!sc || sc.gen !== my) { res(); return; }
        const k = Math.min(1, (now() - t0) / ms);
        a.x = x0 + (x - x0) * k; a.lift = own ? 0 : Math.sin(Math.PI * k) * dispH(a) * 0.45;
        if (k < 1) requestAnimationFrame(step); else { a.lift = 0; res(); }
      };
      step();
    });
  }
  const wait = ms => new Promise(r => setTimeout(r, reduce() ? 1 : ms));
  const alive = my => !!(sc && sc.gen === my);

  /* ---------------------------------------------------------------- effects */
  function addFx(o) { if (sc) sc.fx.push(Object.assign({ t0: now(), dur: 700 }, o)); }
  function spark(x, y, big) { addFx({ kind: 'spark', x, y, big, dur: big ? 520 : 380 }); }
  function float(text, x, y, color, big) { addFx({ kind: 'float', text, x, y, color: color || '#fff', big, dur: 1100 }); }
  /** comic word on a hit: a picture from the graphics, else a drawn burst with the word */
  function bubble(word, x, y, url) { addFx({ kind: 'bubble', text: word, x, y, img: url ? image(url) : null, dur: 950 }); }
  function effect(url, x, y, size, dur) { const im = image(url); if (im) addFx({ kind: 'img', img: im, x, y, size, dur: dur || 600 }); }
  function shake(ms = 380, amp = 6) { if (sc && !reduce()) { sc.shakeT = now() + ms; sc.shakeA = amp; } }
  /** a thrown thing or a shot flies from a to b; resolves on impact */
  function projectile(from, to, o = {}) {
    if (!sc) return Promise.resolve();
    const my = sc.gen, ms = reduce() ? 1 : (o.ms || 420);
    const p = { kind: 'proj', from, to, t0: now(), dur: ms, img: o.url ? image(o.url) : null, frames: o.frames || null, atlas: o.atlas || null, emoji: o.emoji, arc: o.arc || 0, size: o.size || 0.16, dir: to.x > from.x ? 1 : -1 };
    sc.fx.push(p);
    return wait(ms).then(() => alive(my));
  }

  /* ---------------------------------------------------------------- the coin */
  /** the coin drops between the fighters; frac() tells the share of time left (1 = full, 0 = up). kind 'chest' (2.6):
      a chest instead of the coin, the same flight and clock ring. x (2.7, optional): where it drops (share, default 0.5) */
  function coinDrop(frac, kind, x) { if (sc) sc.coin = { x: x != null ? x : 0.5, t0: now(), frac, state: 'drop', y: 0, chest: kind === 'chest' }; }
  function coinHide() { if (sc) sc.coin = null; }
  /** a fighter runs in and takes the coin; it flies to that side's HUD. Resolves when taken */
  async function coinTake(a, run = true) {
    if (!sc || !sc.coin) return;
    const my = sc.gen, c = sc.coin;
    if (run) await moveTo(a, c.x - a.dir * 0.03, Math.abs(a.x - c.x) * 2200, 'run');
    if (!alive(my) || !sc.coin) return;
    c.state = 'fly'; c.to = a.side; c.t1 = now();
    await wait(450);
    if (alive(my)) sc.coin = null;
  }

  /* ---------------------------------------------------------------- drawing */
  function loop() {
    raf = requestAnimationFrame(loop);
    if (!cv || !sc || document.hidden) return;
    paint(now());
  }
  function paint(t) {
    lastT = t;
    cx.setTransform(dpr, 0, 0, dpr, 0, 0);
    let ox = 0, oy = 0;
    if (t < sc.shakeT) { ox = (Math.random() - 0.5) * 2 * sc.shakeA; oy = (Math.random() - 0.5) * sc.shakeA; }
    cx.save(); cx.translate(ox, oy);
    try { // a drawing error must not leave the canvas state pushed (one save per frame would pile up)
      drawBg(t);
      const order = [sc.hero, sc.foe].sort((p, q) => (p.anim.startsWith('attack') || p.anim === 'special' ? 1 : 0) - (q.anim.startsWith('attack') || q.anim === 'special' ? 1 : 0));
      for (const a of order) drawActor(a, t);
      if (layerOn() && sc.layer.front) layerDraw('front', t); // 2.7: smoke, sparkles and fades in front of the fighters
      drawCoin(t);
      sc.fx = sc.fx.filter(f => t - f.t0 < f.dur);
      for (const f of sc.fx) drawFx(f, t);
    } finally { cx.restore(); }
  }
  /** 2.7: one call into the run layer, in its own canvas state; an error switches the layer off for this scene */
  function layerDraw(name, t) {
    cx.save();
    try { sc.layer[name](cx, W, Hh, t, sc); } catch (e) { layerFail(e); } finally { cx.restore(); }
  }
  function drawBg(t) {
    if (layerOn()) { layerDraw('draw', t); if (!sc.layerOff) return; } // 2.7: the run layer paints the whole canvas itself
    const bg = sc.bg;
    if (ready(bg)) {
      // cover, anchored at the bottom (the ground line of the scene stays in view)
      const s = Math.max(W / bg.naturalWidth, Hh / bg.naturalHeight), w = bg.naturalWidth * s, h = bg.naturalHeight * s;
      cx.drawImage(bg, (W - w) / 2, Hh - h, w, h);
    } else {
      const g = cx.createLinearGradient(0, 0, 0, Hh); g.addColorStop(0, sc.grad[0]); g.addColorStop(1, sc.grad[1]);
      cx.fillStyle = g; cx.fillRect(0, 0, W, Hh);
    }
  }
  function frameOf(a, t) {
    const an = a.a; if (!an) return null;
    const n = an.frames.length, k = Math.floor(((t - a.t0) / 1000) * an.fps * (a.speed || 1));
    if (a.loop) return an.frames[((k % n) + n) % n];
    if (k >= n && a.end) { const e = a.end; a.end = null; e(); }
    return an.frames[Math.min(n - 1, Math.max(0, k))];
  }
  function drawActor(a, t) {
    if (a.hidden) return; // 2.7: a minion that went up in smoke or ran off
    // 2.7: feet (share) is the feet line while the run layer moves him; shadow (share, or null over a gap) its own line
    const X = a.x * W + a.kb * W, G = (a.feet != null ? a.feet * Hh : groundY()) - a.lift, D = dispH(a);
    const sy = a.shadow === undefined ? groundY() : a.shadow === null ? null : a.shadow * Hh;
    // shadow
    if (sy != null) {
      cx.globalAlpha = 0.25 * a.alpha; cx.fillStyle = '#000';
      cx.beginPath(); cx.ellipse(X, sy + 2, D * 0.28, D * 0.06, 0, 0, Math.PI * 2); cx.fill();
    }
    cx.globalAlpha = a.alpha;
    const fr = ready(a.atlas) ? frameOf(a, t) : null;
    if (fr) {
      const s = D / a.f.h, [fx, fy, fw, fh, ax, ay] = fr;
      cx.save(); cx.translate(X, G); cx.scale(a.dir, a.sqY || 1); // 2.8: sqY squashes him (a slide without its own frames)
      cx.drawImage(a.atlas, fx, fy, fw, fh, -ax * s, -ay * s, fw * s, fh * s);
      if (a.flash > t) { cx.globalCompositeOperation = 'source-atop'; }
      cx.restore();
      if (a.flash > t) { // white flash on a hit: draw again, brightened
        cx.save(); cx.translate(X, G); cx.scale(a.dir, a.sqY || 1); cx.globalAlpha = 0.55 * a.alpha; cx.filter = 'brightness(2.2)';
        cx.drawImage(a.atlas, fx, fy, fw, fh, -ax * s, -ay * s, fw * s, fh * s); cx.restore();
      }
    } else {
      // emoji fighter: bobbing, tilted on attacks, lying on K.O. (2.7: in the run look he also bobs while he runs or walks)
      cx.save(); cx.translate(X, G);
      const bob = a.anim === 'idle' ? Math.sin(t / 380) * D * 0.02
        : sc.layer && a.anim === 'run' ? -Math.abs(Math.sin(t / 85)) * D * 0.04
        : sc.layer && a.anim === 'walk' ? -Math.abs(Math.sin(t / 130)) * D * 0.03 : 0;
      const tilt = a.down ? Math.PI / 2 * -a.dir : /attack|special|jump/.test(a.anim) ? 0.25 * a.dir : a.anim === 'hurt' ? -0.25 * a.dir : 0;
      cx.rotate(tilt); cx.scale(-a.dir, a.sqY || 1); // emoji look left by default
      cx.font = `${Math.round(D * 0.8)}px system-ui, "Noto Color Emoji", sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'bottom';
      cx.fillText(a.emoji, 0, bob);
      cx.restore();
    }
    cx.globalAlpha = 1;
    if (a.dizzy) { // stars circling over the head
      for (let i = 0; i < 3; i++) {
        const ang = t / 260 + i * 2.1, r = D * 0.2;
        star(X + Math.cos(ang) * r, G - D * 1.02 + Math.sin(ang) * r * 0.3, D * 0.06, '#ffd23f');
      }
    }
  }
  function star(x, y, r, color) {
    cx.save(); cx.translate(x, y); cx.fillStyle = color; cx.strokeStyle = '#8a5a00'; cx.lineWidth = 1.2;
    cx.beginPath();
    for (let i = 0; i < 10; i++) { const rr = i % 2 ? r * 0.45 : r, a = -Math.PI / 2 + i * Math.PI / 5; cx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    cx.closePath(); cx.fill(); cx.stroke(); cx.restore();
  }
  /** the coin: drawn here (no stock picture), a gold coin with a star that spins, and the ring of time left */
  function coinShape(x, y, r, spin) {
    const sx = Math.max(0.12, Math.abs(Math.cos(spin)));
    cx.save(); cx.translate(x, y); cx.scale(sx, 1);
    const g = cx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
    g.addColorStop(0, '#fff3b0'); g.addColorStop(0.55, '#f7c531'); g.addColorStop(1, '#c98a06');
    cx.fillStyle = g; cx.beginPath(); cx.arc(0, 0, r, 0, Math.PI * 2); cx.fill();
    cx.lineWidth = r * 0.14; cx.strokeStyle = '#a86b00'; cx.stroke();
    cx.lineWidth = r * 0.06; cx.strokeStyle = '#ffe58a'; cx.beginPath(); cx.arc(0, 0, r * 0.72, 0, Math.PI * 2); cx.stroke();
    cx.restore();
    if (sx > 0.45) star(x, y, r * 0.45 * sx, '#fff1a8');
  }
  /** 2.6: a wooden chest with gold bands, drawn in code; open = lid up, a glow inside */
  function chestShape(x, y, r, open, t) {
    const w = r * 2.3, top = -0.15 * r, bot = 0.95 * r;
    cx.save(); cx.translate(x, y); if (!open) cx.rotate(Math.sin(t / 260) * 0.05);
    cx.lineJoin = 'round'; cx.lineWidth = Math.max(1.5, r * 0.1); cx.strokeStyle = '#3d2410';
    if (open) {
      const gl = cx.createRadialGradient(0, top, r * 0.1, 0, top, r * 1.7);
      gl.addColorStop(0, 'rgba(255,236,140,.95)'); gl.addColorStop(1, 'rgba(255,236,140,0)');
      cx.fillStyle = gl; cx.beginPath(); cx.arc(0, top, r * 1.7, 0, Math.PI * 2); cx.fill();
      cx.fillStyle = '#6b4220'; cx.beginPath(); // the lid, tipped back
      cx.moveTo(-w / 2, top); cx.lineTo(w / 2, top); cx.lineTo(w * 0.42, top - r * 0.9); cx.lineTo(-w * 0.42, top - r * 0.9); cx.closePath(); cx.fill(); cx.stroke();
      cx.fillStyle = '#ffe066'; cx.beginPath(); cx.ellipse(0, top + r * 0.05, w * 0.44, r * 0.2, 0, 0, Math.PI * 2); cx.fill();
    }
    const body = cx.createLinearGradient(0, top, 0, bot); body.addColorStop(0, '#a8692f'); body.addColorStop(1, '#6e4019');
    cx.fillStyle = body; cx.beginPath(); cx.rect(-w / 2, top, w, bot - top); cx.fill(); cx.stroke();
    if (!open) {
      cx.fillStyle = '#9a5d28'; cx.beginPath(); // the lid, closed: a rounded top
      cx.moveTo(-w / 2, top); cx.lineTo(-w / 2, top - r * 0.35); cx.bezierCurveTo(-w / 2, top - r * 0.95, w / 2, top - r * 0.95, w / 2, top - r * 0.35); cx.lineTo(w / 2, top); cx.closePath(); cx.fill(); cx.stroke();
    }
    cx.fillStyle = '#f7c531'; cx.strokeStyle = '#a86b00'; cx.lineWidth = Math.max(1, r * 0.06);
    for (const bx of [-w * 0.32, w * 0.32 - r * 0.22]) { cx.beginPath(); cx.rect(bx, open ? top : top - r * 0.62, r * 0.22, bot - top + (open ? 0 : r * 0.62)); cx.fill(); cx.stroke(); }
    if (!open) { cx.beginPath(); cx.rect(-r * 0.2, top - r * 0.2, r * 0.4, r * 0.45); cx.fill(); cx.stroke(); cx.fillStyle = '#3d2410'; cx.beginPath(); cx.arc(0, top, r * 0.07, 0, Math.PI * 2); cx.fill(); }
    cx.restore();
    if (open) star(x, y + top - r * 0.5, r * 0.35, '#fff1a8');
  }
  function drawCoin(t) {
    const c = sc.coin; if (!c) return;
    const r = Math.max(9, Hh * 0.075), baseY = groundY() - Hh * 0.33;
    if (c.state === 'fly') {
      const k = Math.min(1, (t - c.t1) / 450), tx = c.to === 'hero' ? 0.08 * W : 0.92 * W, ty = 14;
      const x = c.x * W + (tx - c.x * W) * k, y = baseY + (ty - baseY) * k - Math.sin(Math.PI * k) * Hh * 0.15;
      if (c.chest) chestShape(x, y, r * (1 - 0.4 * k), c.to === 'hero', t); else coinShape(x, y, r * (1 - 0.4 * k), t / 90);
      return;
    }
    const k = Math.min(1, (t - c.t0) / 500), y = k < 1 ? baseY - (1 - k * k) * Hh * 0.5 : baseY + Math.sin(t / 300) * r * 0.25;
    const left = Math.max(0, Math.min(1, c.frac ? c.frac() : 1));
    // ring of time left: green, then orange, red in the last quarter
    cx.lineWidth = Math.max(3, r * 0.3); cx.lineCap = 'round';
    cx.strokeStyle = 'rgba(0,0,0,.35)'; cx.beginPath(); cx.arc(c.x * W, y, r * 1.55, 0, Math.PI * 2); cx.stroke();
    if (left > 0) {
      cx.strokeStyle = left > 0.5 ? '#40c057' : left > 0.25 ? '#fd7e14' : '#fa5252';
      cx.beginPath(); cx.arc(c.x * W, y, r * 1.55, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left); cx.stroke();
    }
    if (c.chest) chestShape(c.x * W, y, r * 0.85, false, t); else coinShape(c.x * W, y, r, t / 420);
  }
  function drawFx(f, t) {
    const k = (t - f.t0) / f.dur;
    if (f.kind === 'spark') {
      const R = Hh * (f.big ? 0.22 : 0.14) * (0.4 + 0.6 * k);
      cx.save(); cx.translate(f.x * W, f.y * Hh); cx.globalAlpha = 1 - k;
      cx.fillStyle = f.big ? '#ffd23f' : '#fff'; cx.strokeStyle = '#ff6b00'; cx.lineWidth = 2;
      cx.beginPath();
      for (let i = 0; i < 16; i++) { const rr = i % 2 ? R * 0.42 : R, a = i * Math.PI / 8 + k; cx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
      cx.closePath(); cx.fill(); cx.stroke(); cx.restore();
    } else if (f.kind === 'float') {
      cx.save(); cx.globalAlpha = Math.min(1, 2 - 2 * k);
      // 2.12: on the tall Lauf / Schatzräume screen the height alone made the text run off both sides: cap by the width too
      let fs = Math.round(Math.min(Hh * (f.big ? 0.15 : 0.11), W * (f.big ? 0.1 : 0.08)));
      cx.font = `900 ${fs}px system-ui, sans-serif`; cx.textAlign = 'center';
      let tw = cx.measureText(f.text).width; const maxW = W * 0.92;
      if (tw > maxW) { fs = Math.max(10, Math.floor(fs * maxW / tw)); cx.font = `900 ${fs}px system-ui, sans-serif`; tw = cx.measureText(f.text).width; }
      cx.lineWidth = 4; cx.strokeStyle = 'rgba(0,0,0,.7)'; cx.fillStyle = f.color;
      const y = f.y * Hh - k * Hh * 0.18, x0 = f.x * W, x = x0 >= 0 && x0 <= W ? Math.min(Math.max(x0, tw / 2 + 4), Math.max(tw / 2 + 4, W - tw / 2 - 4)) : x0; // a text placed on the screen stays on it
      cx.strokeText(f.text, x, y); cx.fillText(f.text, x, y); cx.restore();
    } else if (f.kind === 'bubble') {
      const s = k < 0.15 ? k / 0.15 : 1, a = k > 0.75 ? (1 - k) / 0.25 : 1, x = f.x * W, y = f.y * Hh;
      cx.save(); cx.globalAlpha = a; cx.translate(x, y); cx.scale(s, s); cx.rotate(-0.12);
      if (ready(f.img)) { const h = Hh * 0.34, w = h * f.img.naturalWidth / f.img.naturalHeight; cx.drawImage(f.img, -w / 2, -h / 2, w, h); }
      else {
        const R = Hh * 0.16;
        cx.fillStyle = '#fff'; cx.strokeStyle = '#111'; cx.lineWidth = 3; cx.beginPath();
        for (let i = 0; i < 18; i++) { const rr = i % 2 ? R * 0.78 : R * 1.12, an = i * Math.PI / 9; cx.lineTo(Math.cos(an) * rr * 1.5, Math.sin(an) * rr); }
        cx.closePath(); cx.fill(); cx.stroke();
        cx.font = `900 ${Math.round(R * 0.62)}px system-ui, sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle';
        cx.fillStyle = '#e03131'; cx.lineWidth = 2; cx.strokeStyle = '#111'; cx.strokeText(f.text, 0, 1); cx.fillText(f.text, 0, 1);
      }
      cx.restore();
    } else if (f.kind === 'img') {
      if (!ready(f.img)) return;
      const h = Hh * (f.size || 0.5) * (0.6 + 0.5 * k), w = h * f.img.naturalWidth / f.img.naturalHeight;
      cx.save(); cx.globalAlpha = k > 0.6 ? (1 - k) / 0.4 : 1; cx.drawImage(f.img, f.x * W - w / 2, f.y * Hh - h / 2, w, h); cx.restore();
    } else if (f.kind === 'proj') {
      const kk = Math.min(1, k), x = (f.from.x + (f.to.x - f.from.x) * kk) * W, y = (f.from.y + (f.to.y - f.from.y) * kk) * Hh - Math.sin(Math.PI * kk) * f.arc * Hh;
      const size = Hh * f.size;
      cx.save(); cx.translate(x, y); cx.scale(f.dir, 1);
      if (f.frames && ready(f.atlas)) {
        const fr = f.frames[Math.floor(kk * f.frames.length * 2) % f.frames.length], s = size / Math.max(fr[2], fr[3]);
        cx.drawImage(f.atlas, fr[0], fr[1], fr[2], fr[3], -fr[2] * s / 2, -fr[3] * s / 2, fr[2] * s, fr[3] * s);
      } else if (ready(f.img)) {
        cx.rotate(kk * Math.PI * 4 * (f.arc ? 1 : 0));
        const w = size * f.img.naturalWidth / f.img.naturalHeight; cx.drawImage(f.img, -w / 2, -size / 2, w, size);
      } else if (f.emoji) {
        cx.font = `${Math.round(size)}px system-ui, sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillText(f.emoji, 0, 0);
      } else { // energy ball
        const g = cx.createRadialGradient(0, 0, 1, 0, 0, size / 2); g.addColorStop(0, '#fff'); g.addColorStop(0.4, '#ffd23f'); g.addColorStop(1, 'rgba(255,120,0,0)');
        cx.fillStyle = g; cx.beginPath(); cx.arc(0, 0, size / 2, 0, Math.PI * 2); cx.fill();
      }
      cx.restore();
    }
  }

  /* ---------------------------------------------------------------- moves (what game.js calls) */
  /** where a fighter's body and head are, as shares of the stage (for sparks, bubbles, numbers) */
  const feetY = a => a.feet != null ? a.feet * Hh : groundY(); // 2.7: the run layer's feet line while it moves him
  const bodyOf = a => ({ x: a.x + a.kb, y: (feetY(a) - dispH(a) * 0.55) / Hh });
  const headOf = a => ({ x: a.x + a.kb, y: Math.max(0.12, (feetY(a) - dispH(a) * 1.05) / Hh) });
  /** reach: how close an attacker comes, as a share of the width (bodies touch) */
  const reach = (att, def) => Math.min(0.42, (dispH(att) * 0.42 + dispH(def) * 0.3) / W);
  /** the defender is hit: hurt animation, knock-back, white flash */
  async function takeHit(def, o = {}) {
    if (!sc) return;
    const my = sc.gen;
    def.flash = now() + 160;
    const p = bodyOf(def);
    spark(p.x - def.dir * 0.03, p.y, o.big);
    if (o.big) shake(420, 8); else shake(200, 3);
    if (o.word) bubble(o.word, p.x - def.dir * 0.02, Math.max(0.18, headOf(def).y - 0.08), o.bubbleUrl);
    if (o.text) float(o.text, p.x, headOf(def).y, o.color || '#ff8787', o.big);
    const back = -def.dir * (o.big ? 0.06 : 0.035);
    play(def, 'hurt');
    const t0 = now(), fast = !!sc.layer && !!reduce(); // 2.7 run look, reduced motion: the knock-back is instant (it must not move him in the next leg); Kampf as before
    await new Promise(res => {
      const step = () => {
        if (!alive(my)) { res(); return; }
        const k = Math.min(1, (now() - t0) / (fast ? 1 : 260)); def.kb = back * Math.sin(k * Math.PI / 2);
        if (k < 1) requestAnimationFrame(step); else res();
      };
      step();
    });
    await wait(220);
    if (!alive(my)) return;
    // slide back to the old spot
    const kb0 = def.kb, t1 = now();
    await new Promise(res => {
      const step = () => {
        if (!alive(my)) { res(); return; }
        const k = Math.min(1, (now() - t1) / (fast ? 1 : 300)); def.kb = kb0 * (1 - k);
        if (k < 1) requestAnimationFrame(step); else res();
      };
      step();
    });
    if (alive(my) && !def.down) play(def, def.dizzy ? 'dizzy' : 'idle', { loop: true });
  }
  /** one attack: run in (or jump, or shoot from afar), the move, the hit on the defender, back to the start.
      o: { move: 'attack1'|'attack2'|'attack3'|'special'|'jump'|'throw'|'slide', ranged, big, word, text, color, onHit } */
  async function strike(att, def, o = {}) {
    if (!sc) return;
    const my = sc.gen, move = o.move || 'attack1';
    const stand = def.x - att.dir * reach(att, def);
    if ((o.ranged && move !== 'jump' && move !== 'slide') || move === 'throw') {
      // shooters stay back: aim, shoot, the projectile flies
      await moveTo(att, att.home + att.dir * 0.08, 380, 'walk');
      if (!alive(my)) return;
      const shot = play(att, animOf(att, 'throw') && move === 'throw' ? 'throw' : move);
      await wait(260);
      const pr = att.f && att.f.anims && att.f.anims.proj;
      const ok = await projectile({ x: att.x + att.dir * 0.08, y: (groundY() - dispH(att) * 0.6) / Hh }, bodyOf(def),
        { ms: 380, frames: pr ? pr.frames : null, atlas: pr ? att.atlas : null, size: o.big ? 0.22 : 0.15 });
      if (!ok) return;
      if (o.onHit) o.onHit();
      takeHit(def, o);
      await shot;
    } else if (move === 'jump') {
      await moveTo(att, att.x + (stand - att.x) * 0.45, 420, 'run');
      if (!alive(my)) return;
      await jumpTo(att, stand, 520);
      if (!alive(my)) return;
      const hit = play(att, animOf(att, 'attack2') ? 'attack2' : 'attack1');
      await wait(160);
      if (o.onHit) o.onHit();
      takeHit(def, o);
      await hit;
    } else {
      const run = Math.abs(stand - att.x);
      await moveTo(att, stand, 300 + run * 1500, move === 'slide' ? 'slide' : 'run');
      if (!alive(my)) return;
      const an = animOf(att, move), n = an ? an.frames.length : 4, fps = an ? an.fps : 12;
      const hit = play(att, move);
      // the hit lands a little after the middle of the move
      await wait(Math.max(120, (n / fps) * 1000 * 0.55));
      if (!alive(my)) return;
      if (o.onHit) o.onHit();
      takeHit(def, o);
      await hit;
    }
    if (!alive(my)) return;
    await wait(160);
    // back to the start: hop back facing the enemy
    await moveTo(att, att.home, 620, 'walk');
    if (alive(my) && !att.down) play(att, att.dizzy ? 'dizzy' : 'idle', { loop: true });
  }
  /** a fighter walks onto the stage from the side */
  async function enter(a, ms = 900) { a.x = a.side === 'hero' ? -0.15 : 1.15; await moveTo(a, a.home, ms, 'walk'); if (sc) play(a, 'idle', { loop: true }); }
  function dizzy(a, on) { a.dizzy = on; if (!a.down) play(a, on ? 'dizzy' : 'idle', { loop: true }); }
  async function ko(a) { a.dizzy = false; a.down = true; await play(a, 'ko'); }
  async function cheer(a) { await play(a, 'taunt', { loop: false, min: 600 }); if (sc && !a.down) play(a, 'idle', { loop: true }); }
  /** bad guy runs off (end of a fight that was not decided) */
  async function flee(a) { a.dir = -a.dir; await moveTo(a, a.side === 'hero' ? -0.2 : 1.2, 700, 'run'); }
  /** 2.7 run look: the next bad guy takes the foe's place. o: { f, url, emoji, boss, guard, sz }; he stands at share x
      (also his home) and idles. Returns the new actor (null without a scene) */
  function setFoe(o, x) {
    if (!sc) return null;
    o = o || {};
    const a = actor(o, 'foe', o.boss);
    a.x = a.home = x != null ? x : 0.8;
    if (o.guard) a.guard = true;
    if (o.sz) a.sz = o.sz;
    sc.foe = a;
    play(a, 'idle', { loop: true });
    return a;
  }

  return {
    mount, unmount, moves, play, moveTo, jumpTo, strike, takeHit, enter, dizzy, ko, cheer, flee,
    coinDrop, coinTake, coinHide, spark, float, bubble, effect, shake, projectile, wait,
    scene: () => sc, gen: () => gen, bodyOf, headOf, animOf,
    setFoe, image, // 2.7: the run look (run.js and game.js)
    paint: { coin: (x, y, r, spin) => coinShape(x, y, r, spin), chest: (x, y, r, open, t) => chestShape(x, y, r, open, t) }, // 2.8: the platformer's pickups
  };
})();
