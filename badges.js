/* 2.6 stickers: a sticker album per child (design 2, notes/games-2026-12-17). Off by default per child; always on in a
   developer test run. Rules as data, checked at fight end, profile load and the weekly cup; never while a question clock
   runs. All sticker text English.

   Safety: the listener only changes cur.prog.badges, the points (G.addPoints) and the in-memory list `fresh`; it never
   touches the fight. Every UI function returns a node or null and catches its own errors (app.js calls them through
   stk()). Nothing here draws random numbers: the fight's random sequence is the same with the switch on or off.
   Loaded after game.js and quest.js, before dev.js and app.js: their helpers (cur, S, view, sandbox, el, add, go, modal,
   foldCard, tileEl, toast, saveProg, packsOf, subjectOf …) are used only inside functions. */
'use strict';
const B = (() => {
  const HA = { B: 5, S: 10, G: 20, L: 50, X: 0 }; // a def's own `ha` wins (template stickers 0, island-liberator 20)
  const TIER = { B: { c: '#B07D4F', r: 1 }, S: { c: '#9FA7AF', r: 2 }, G: { c: '#D4A23A', r: 3 }, L: { c: null, r: 4 }, X: { c: '#6B4A7A', r: 0 } };
  const FAM = { streak: { t: 'Streaks', c: '#C8693A' }, fight: { t: 'Fights', c: '#A84B4B' }, coin: { t: 'Coins', c: '#8C7A3E' }, cup: { t: 'Cups', c: '#8A5E7A' }, island: { t: null, c: null } };
  const ISL = { Mathe: '#3E8E8A', Deutsch: '#4A78A8', Englisch: '#B5553C', Latein: '#C79A3B', Einmaleins: '#7A5BA6', Sachkunde: '#6E9A4B' };
  const HUES = ['#6E9A4B', '#8A6FA8', '#A8706E', '#4F8FA0', '#9A8A4E', '#6F7FA8', '#A0688C', '#5E9A82'];
  const NOTE = { // one small line under the rule in the sheet, per family
    streak: 'Only new or still-open questions count. Any wrong answer breaks your row; a half-right one does not.',
    fight: 'Works in every fight, but not in the Test-Check.',
    coin: 'All islands together. Boss bonuses count too.',
    cup: 'You get a cup for every week with all your weekly goals done.',
    island: 'Only on this island.',
  };
  // kind: count | state | moment · stat/n: see LABEL · isl: one per island · lvl: the I–III tab · ha: overrides HA[tier]
  // 2.7: note (the sheet's small line, wins over NOTE[fam]) · avail() (the album lists it only when true, or earned) ·
  // live (its data starts with its own catalogue version: a later scan pays it like a new sticker, not as retro)
  // ids are stable forever (stored): never rename one, only add new ones with since = CAT_V + 1
  const DEFS = [
    // Streaks
    { id: 'warmed-up', fam: 'streak', tier: 'B', kind: 'count', stat: 'row', n: 5, glyph: '👟', since: 1, name: 'Warmed Up', line: "I'm stretched. Now the fun part.", rule: 'Get 5 answers right in a row.', goal: '5 in a row' },
    { id: 'on-fire', fam: 'streak', tier: 'B', kind: 'count', stat: 'row', n: 10, glyph: '🔥', since: 1, name: 'On Fire', line: 'Hot streak. Marshmallows, anyone?', rule: 'Get 10 answers right in a row.', goal: '10 in a row' },
    { id: 'unstoppable', fam: 'streak', tier: 'S', kind: 'count', stat: 'row', n: 20, glyph: '🚀', since: 1, name: 'Unstoppable', line: 'Brakes? I left them at home.', rule: 'Get 20 answers right in a row.', goal: '20 in a row' },
    { id: 'big-brain', fam: 'streak', tier: 'G', kind: 'count', stat: 'row', n: 50, glyph: '🧠', since: 1, name: 'Big Brain', line: 'I may need a bigger hat.', rule: 'Get 50 answers right in a row.', goal: '50 in a row' },
    { id: 'living-legend', fam: 'streak', tier: 'L', kind: 'count', stat: 'row', n: 100, glyph: '🌟', since: 1, name: 'Living Legend', line: "I don't sign autographs. Okay, one.", rule: 'Get 100 answers right in a row.', goal: '100 in a row' },
    // Fights
    { id: 'first-win', fam: 'fight', tier: 'B', kind: 'count', stat: 'wins', n: 1, glyph: '🥄', since: 1, name: 'First Win', line: 'Tiny trophy. Big plans.', rule: 'Win your first fight.', goal: 'Win a fight' },
    { id: 'flawless', fam: 'fight', tier: 'B', kind: 'moment', test: 'flawless', glyph: '🛡️', since: 1, name: 'Flawless', line: 'Not a scratch. I checked twice.', rule: 'Win a fight with no wrong or half-right answers and no K.O. (at least 5 new or still-open questions).', goal: 'No mistakes' },
    { id: 'close-call', fam: 'fight', tier: 'B', kind: 'moment', test: 'closeCall', glyph: '😅', since: 1, name: 'Close Call', line: "That was close. I'm fine. Totally fine.", rule: 'Win a fight when one more mistake would have knocked you out.', goal: 'Win on the edge' },
    { id: 'payback', fam: 'fight', tier: 'S', kind: 'moment', test: 'payback', glyph: '🥊', since: 1, name: 'Payback', line: 'Ding ding. I asked for a rematch.', rule: 'Win a fight you lost before.', goal: 'Win a lost fight' },
    { id: 'comeback-kid', fam: 'fight', tier: 'B', kind: 'moment', test: 'comeback', glyph: '💤', since: 1, name: 'Comeback Kid', line: 'K.O.? I was just resting my eyes.', rule: 'Get knocked out, tap "Nochmal" and win that same fight.', goal: 'Win after a K.O.' },
    { id: 'boss-slayer', fam: 'fight', tier: 'S', kind: 'count', stat: 'bosses', n: 1, glyph: '👑', since: 1, name: 'Boss Slayer', line: "Nice crown. I'll keep it.", rule: 'Beat your first boss.', goal: 'Beat a boss' },
    // 2.7 (catalogue version 2): the run look. Shown in the album only where a run is possible (app.js runAvail)
    { id: 'finish-line', fam: 'fight', tier: 'B', ha: 0, kind: 'moment', test: 'finish', glyph: '🏁', since: 2, name: 'Finish Line', line: "I broke the tape. Where's the water?", rule: 'Win your first run (Lauf).', goal: 'Win a run',
      note: 'Only in the Lauf look. Any won run counts, a boss too.', avail: () => typeof runAvail === 'function' && !!runAvail() },
    // Coins
    { id: 'piggy-bank', fam: 'coin', tier: 'B', kind: 'count', stat: 'coins', n: 100, glyph: '🐷', since: 1, name: 'Piggy Bank', line: "Coin on my nose. Don't make me sneeze.", rule: 'Collect 100 coins.', goal: '100 coins' },
    { id: 'treasure-chest', fam: 'coin', tier: 'S', kind: 'count', stat: 'coins', n: 500, glyph: '💰', since: 1, name: 'Money Mountain', line: 'The pile got bigger.', rule: 'Collect 500 coins.', goal: '500 coins' },
    { id: 'golden-goose', fam: 'coin', tier: 'G', kind: 'count', stat: 'coins', n: 1000, glyph: '🥚', since: 1, name: 'Golden Goose', line: 'I only lay the shiny ones.', rule: 'Collect 1,000 coins.', goal: '1,000 coins' },
    // 2.7 (catalogue version 2): Goldsplitter. live: its data starts with 2.7.0, so a later scan pays it (never retro)
    { id: 'fraction-pilot', fam: 'coin', tier: 'B', kind: 'count', stat: 'pieces', n: 8, live: true, glyph: '✈️', since: 2, name: 'Fraction Pilot', line: "Eight slices, one coin. I'm landing.", rule: 'Turn 8 Goldsplitter into your first whole coin.', goal: '8 Goldsplitter',
      note: 'Every right answer to a new or still-open question gives 1 Goldsplitter. 8 of them make one whole coin, worth 1 point.', avail: () => typeof G.gsplitOn !== 'function' || !!G.gsplitOn() },
    // Cups
    { id: 'cup-collector-1', fam: 'cup', tier: 'B', kind: 'count', stat: 'cups', n: 1, lvl: 1, glyph: '🏆', since: 1, name: 'Cup Collector I', line: 'This cup is heavier than me.', rule: 'Win 1 weekly cup.', goal: '1 weekly cup' },
    { id: 'cup-collector-2', fam: 'cup', tier: 'S', kind: 'count', stat: 'cups', n: 5, lvl: 2, glyph: '🏆', since: 1, name: 'Cup Collector II', line: 'I need a bigger shelf.', rule: 'Win 5 weekly cups.', goal: '5 weekly cups' },
    { id: 'cup-collector-3', fam: 'cup', tier: 'G', kind: 'count', stat: 'cups', n: 10, lvl: 3, glyph: '🏆', since: 1, name: 'Cup Collector III', line: 'My shelf needs its own shelf.', rule: 'Win 10 weekly cups.', goal: '10 weekly cups' },
    // Island template (key = id + '@' + subject)
    { id: 'landed', fam: 'island', isl: true, tier: 'B', ha: 0, kind: 'count', stat: 'islWins', n: 1, glyph: '🧳', since: 1, name: 'Landed', line: "I've unpacked. Where's the ice cream?", rule: 'Win your first fight on this island.', goal: 'Win a fight here' },
    { id: 'treasure-hunter-1', fam: 'island', isl: true, tier: 'B', ha: 0, kind: 'count', stat: 'islCoins', n: 50, lvl: 1, glyph: '🗺️', since: 1, name: 'Treasure Hunter I', line: 'X marks the spot. I hope.', rule: 'Collect 50 coins on this island.', goal: '50 coins here' },
    { id: 'treasure-hunter-2', fam: 'island', isl: true, tier: 'S', ha: 0, kind: 'count', stat: 'islCoins', n: 200, lvl: 2, glyph: '⛏️', since: 1, name: 'Treasure Hunter II', line: 'I dug deeper. The hole got bigger.', rule: 'Collect 200 coins on this island.', goal: '200 coins here' },
    { id: 'treasure-hunter-3', fam: 'island', isl: true, tier: 'G', ha: 0, kind: 'count', stat: 'islCoins', n: 500, lvl: 3, glyph: '💎', since: 1, name: 'Treasure Hunter III', line: 'I may have dug to the other side.', rule: 'Collect 500 coins on this island.', goal: '500 coins here' },
    { id: 'island-liberator', fam: 'island', isl: true, tier: 'G', ha: 20, kind: 'state', stat: 'islClear', glyph: '🚩', since: 1, name: 'Island Liberator', line: 'Flag up. The bad guys packed their bags.', rule: 'Have every quest on this island cleared at the same time.', goal: 'Clear every quest' },
  ];
  const CAT_V = Math.max(...DEFS.map(d => d.since)); // catalogue version: a new wave scans only its own defs
  const LABEL = { row: 'Best row', wins: 'Fights won', bosses: 'Bosses beaten', coins: 'Coins', cups: 'Weekly cups', islWins: 'Fights won here', islCoins: 'Coins here', islClear: 'Quests cleared here', pieces: 'Goldsplitter' };
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  // moment tests on one fight-end payload (game.js book); never retro
  const MOMENT = {
    flawless: d => d.won && d.kosHere === 0 && d.miss === 0 && d.counting >= 5,
    closeCall: d => d.won && d.heroU <= d.U && d.heroMax >= 2 * d.U, // one more full mistake would have been the K.O.
    payback: d => d.won && d.wasLost,
    comeback: d => d.won && d.kosHere >= 1,
    finish: d => d.won && d.show === 'run', // 2.7: any won run (a settled win sends no fight-end)
  };
  let fresh = [];  // keys unlocked since the last fight-start: the summary card
  const wait = []; // the modal queue (later/pump)
  let pumpT = 0;

  /* ---------------------------------------------------------------- state */
  const plain = o => !!o && typeof o === 'object' && !Array.isArray(o);
  function enabled() {
    if (typeof cur === 'undefined' || !cur || !cur.prog) return false;
    if (typeof sandbox !== 'undefined' && sandbox && typeof DEV_PID !== 'undefined' && cur.pid === DEV_PID) return true; // developer test run: always on
    return !!(cur.prog.settings && cur.prog.settings.stickers === true);
  }
  /** prog.badges, repaired (never throws). Called only when enabled. Data that was there but broken is scanned again
      (fixed): its stickers come back as retro and nothing is paid a second time. */
  function state() {
    const p = cur.prog;
    if (!plain(p.badges)) p.badges = p.badges == null ? {} : { fixed: Date.now() };
    const b = p.badges;
    if (!plain(b.got)) { if (b.got != null) { b.fixed = Date.now(); delete b.v; } b.got = {}; }
    for (const k of Object.keys(b.got)) if (!plain(b.got[k])) b.got[k] = { at: 0, ha: 0 }; // stays earned
    if (!Array.isArray(b.q)) b.q = [];
    if (!plain(b.n)) b.n = {};
    b.n.row = +b.n.row || 0; b.n.bestRow = +b.n.bestRow || 0;
    b.bonus = b.bonus !== false;
    return b;
  }
  const keyOf = (d, subj) => d.isl ? d.id + '@' + subj : d.id;
  const haOf = d => d.ha != null ? d.ha : HA[d.tier] || 0;
  /** a stored key → its def and island ('landed@Mathe' → landed, Mathe); unknown ids (a newer catalogue) → d null */
  function defOf(key) { const k = String(key), i = k.indexOf('@'), id = i < 0 ? k : k.slice(0, i); return { d: DEFS.find(x => x.id === id) || null, subj: i < 0 ? null : k.slice(i + 1) }; }
  const gotKeys = b => Object.keys(b.got).filter(k => defOf(k).d);
  const islandsWithPacks = () => [...new Set(Object.values(cur.packs).map(p => subjectOf(p)))].sort();

  /* ---------------------------------------------------------------- rules */
  /** the number a count def compares with its n (islClear: { have, need }); all from stored data, settled wins count */
  function stat(d, subj) {
    const g = G.gs(), pr = cur.prog, won = o => Object.values(o || {}).filter(r => r && r.won).length;
    switch (d.stat) {
      case 'row': return state().n.bestRow;
      case 'wins': return Math.max(+g.fightWins || 0, won(pr.fights) + won(pr.bosses));
      case 'bosses': return Math.max(+g.bossWins || 0, won(pr.bosses));
      case 'coins': return Object.values(g.coins || {}).reduce((a, x) => a + (+x || 0), 0);
      case 'cups': return Object.keys(g.weeks || {}).length;
      case 'pieces': return +g.piecesTotal || 0; // 2.7: every Goldsplitter ever (8 = the first whole point)
      case 'islCoins': return +(g.coins || {})[subj] || 0;
      case 'islWins': {
        let n = 0;
        for (const pk of packsOf(subj)) for (const q of Q.questsOf(pk)) { for (const f of q.fights) if ((Q.fightRec(pk, f.id) || {}).won) n++; if ((Q.bossRec(pk, q.id) || {}).won) n++; }
        return n;
      }
      case 'islClear': {
        let have = 0, need = 0;
        for (const pk of packsOf(subj)) for (const q of Q.questsOf(pk)) { need++; if (Q.questState(pk, q).cleared) have++; }
        return { have, need };
      }
    }
    return 0;
  }
  function progress(d, subj) { const v = stat(d, subj); return d.kind === 'state' ? v : { have: v, need: d.n }; }
  function met(d, subj) {
    if (d.kind === 'moment') return false;
    const p = progress(d, subj);
    return d.kind === 'state' ? p.need >= 1 && p.have === p.need : p.have >= p.need;
  }
  /** writes the sticker first, then pays (a crash in between can never pay twice). No saveProg: every caller is followed
      by one (onAnswer, book, checkWeek, loadProfile) or saves itself. o: { subj (globals: the fight's island), retro } */
  function unlock(d, subj, o = {}) {
    const b = state(), key = keyOf(d, subj);
    if (b.got[key]) return null;
    const e = { at: Date.now(), ha: 0 }, s = d.isl ? subj : o.subj;
    if (s) e.subj = s;
    if (o.retro) e.retro = 1;
    b.got[key] = e;
    const ha = Math.round(haOf(d));
    if (!o.retro && b.bonus && ha > 0) { G.addPoints(ha, 'Sticker: ' + d.name + (d.isl ? ' (' + subj + ')' : ''), 'badge'); e.ha = ha; }
    if (!o.retro) { b.q.push(key); if (b.q.length > 50) b.q.splice(0, b.q.length - 50); fresh.push(key); }
    G.emit('sticker', { key, id: d.id, name: d.name, tier: d.tier, ha: e.ha, subj: e.subj || null, retro: !!o.retro });
    return { key, def: d };
  }
  /** global stickers in catalogue order; moments only with a fight-end payload */
  function checkGlobals(subj, end) {
    const b = state(), out = [];
    for (const d of DEFS) {
      if (d.isl || b.got[d.id]) continue;
      const hit = d.kind === 'moment' ? !!(end && MOMENT[d.test] && MOMENT[d.test](end)) : met(d, null);
      if (hit) { const u = unlock(d, null, { subj }); if (u) out.push(u); }
    }
    return out;
  }
  /** island stickers, only for islands with packs (earned ones stay when the packs go) */
  function checkIslands(list) {
    const b = state(), out = [];
    for (const subj of list) {
      if (!packsOf(subj).length) continue;
      for (const d of DEFS) if (d.isl && !b.got[keyOf(d, subj)] && met(d, subj)) { const u = unlock(d, subj); if (u) out.push(u); }
    }
    return out;
  }
  /** global count stickers and every island now (no moments) */
  function check() { if (!enabled()) return []; ensure(); return checkGlobals(null, null).concat(checkIslands(islandsWithPacks())); }
  /** the first scan (retro): what the child earned before unlocks at once, marked retro, without a "new" card; its points
      come as one capped start bonus. A later catalogue version scans only its new defs and pays nothing, except a live
      def (2.7): its data is newer than the sticker, so it is paid as a new one (stickers on or off at the update alike). */
  function scan() {
    const b = state(), from = +b.v || 0, first = !from, found = [];
    if (first) b.n.bestRow = Math.max(b.n.bestRow, +G.gs().bestRow || 0); // later rows are live (only counting answers)
    for (const d of DEFS) if (d.since > from && d.kind !== 'moment')
      for (const subj of d.isl ? islandsWithPacks() : [null]) if (!b.got[keyOf(d, subj)] && met(d, subj)) { const u = unlock(d, subj, { retro: first || !d.live }); if (u) found.push(u); }
    let bonus = 0;
    if (first && !b.fixed) {
      const sum = found.reduce((a, u) => a + haOf(u.def), 0);
      bonus = b.bonus ? Math.min(50, Math.round(sum)) : 0;
      if (bonus > 0) G.addPoints(bonus, 'Sticker: start bonus', 'badge');
      b.retroPaid = bonus; b.at = Date.now(); b.welcome = 1;
    } else if (first) { b.retroPaid = +b.retroPaid || 0; b.at = b.at || Date.now(); }
    b.v = CAT_V;
    return { n: found.length, bonus };
  }
  function ensure() { const b = state(); if ((+b.v || 0) < CAT_V) scan(); return b; }
  /** profile load (loadProfile, before its saveProg) and switching on: the first scan if needed, then the checks */
  function onLoad() {
    if (!enabled()) return null;
    fresh = [];
    const r = (+state().v || 0) < CAT_V ? scan() : null;
    checkGlobals(null, null);
    checkIslands(islandsWithPacks());
    return r;
  }
  /** game events: data only (no modal, sound or DOM: a question clock may be running) */
  function onEvent(ev, d) {
    if (ev === 'fight-start') fresh = [];
    if (!enabled() || !d) return;
    if (ev === 'answer') {
      // any wrong answer breaks the row, also one to a done question, in calm mode or in the Test-Check: it opens the
      // question again, and its next right answer counts (review 2.6.0). Right or half-right answers that do not count: neutral
      if (!d.counting) { if (d.result === 'wrong') state().n.row = 0; return; }
      const n = state().n;
      if (d.result === 'right') { n.row++; n.bestRow = Math.max(n.bestRow, n.row); } // too slow counts too
      else if (d.result === 'wrong') n.row = 0;                                        // half right: neutral
    } else if (ev === 'fight-end') {
      ensure();
      checkGlobals(d.subj || null, d.kind !== 'check' && !d.calm ? d : null);
      // Landed: a won "Meine Fehler besiegen" fight is a fight won here too, but it writes no fight record (islWins)
      if (d.won && d.kind === 'fehler' && !d.calm && d.subj && packsOf(d.subj).length) unlock(DEFS.find(x => x.id === 'landed'), d.subj);
      if (d.subj) checkIslands([d.subj]);
    } else if (ev === 'week-cup') { ensure(); checkGlobals(null, null); }
  }
  if (typeof G !== 'undefined' && G.on) G.on((ev, d) => { try { onEvent(ev, d); } catch (e) { /* a sticker bug never breaks a fight */ } });
  /** the parent's switch. On: the first scan (once ever) and the checks. Returns { n: stickers earned, bonus }.
      Off → on breaks the row: answers while off were not watched (a wrong one there would have ended it); bestRow stays.
      Save failed (storage full): store.set shows the error; the change is thrown away (cur = null: the next render
      loads the saved state again), so a start bonus is never shown or paid without being stored. Returns { failed } */
  function setOn(on) {
    if (!cur || !cur.prog) return null;
    const st = cur.prog.settings || (cur.prog.settings = {}), was = st.stickers === true;
    st.stickers = !!on;
    if (!on) { if (!saveProg()) { cur = null; return { failed: true }; } return null; }
    const r0 = cur.prog.badges; if (!was && plain(r0) && plain(r0.n)) r0.n.row = 0;
    const r = onLoad();
    if (!saveProg()) { cur = null; return { failed: true }; }
    return { n: gotKeys(state()).length, bonus: (r && r.bonus) || 0 }; // all the child's stickers (a v1 album scanned for v2 counts only the new ones)
  }
  function setBonus(on) { if (!enabled()) return; state().bonus = !!on; saveProg(); }

  /* ---------------------------------------------------------------- the sticker: code-drawn SVG */
  const NS = 'http://www.w3.org/2000/svg';
  function sv(tag, attrs, ...kids) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) if (v != null) e.setAttribute(k, String(v));
    for (const k of kids) if (k != null) e.appendChild(typeof k === 'string' ? document.createTextNode(k) : k);
    return e;
  }
  /** mulberry32: the worn print is the same for a sticker every time (seeded by its key) */
  function prng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function specks(key) {
    const rnd = prng(Q.hash(key)), g = sv('g', { fill: '#EFE3C8', opacity: 0.5 });
    for (let i = 0; i < 12; i++) { const a = rnd() * 2 * Math.PI, r = 64 + rnd() * 26, s = 1 + rnd() * 1.8; g.appendChild(sv('circle', { cx: (100 + r * Math.cos(a)).toFixed(1), cy: (100 + r * Math.sin(a)).toFixed(1), r: s.toFixed(2) })); }
    return g;
  }
  const baseOf = (d, subj) => d.isl ? (Object.prototype.hasOwnProperty.call(ISL, subj) && ISL[subj]) || HUES[Q.hash(String(subj)) % HUES.length] : (FAM[d.fam] || {}).c || '#8C7A3E';
  let artN = 0; // own ids per drawing: a shared id breaks when the first SVG sits in a closed fold card
  /** o: { size: xs | sm | md | lg, locked, subj, pop, deco } → span.stk (or null). deco: a visible name follows, so the
      picture is hidden from screen readers (no name read twice) */
  function art(d, o = {}) {
    try {
      const n = ++artN, size = o.size || 'md', lg = size === 'lg', locked = !!o.locked, subj = o.subj || null;
      const svg = sv('svg', { viewBox: '0 0 200 200', 'aria-hidden': 'true', focusable: 'false' }), defs = sv('defs');
      let ring = (TIER[d.tier] || TIER.S).c;
      if (d.tier === 'L' && !locked) {
        defs.appendChild(sv('linearGradient', { id: 'lzg' + n, x1: 0, y1: 0, x2: 1, y2: 1 },
          ...['#C96F6F', '#D9A55B', '#8DB07A', '#6F9EC9', '#9A7FC0'].map((c, i) => sv('stop', { offset: i / 4, 'stop-color': c }))));
        ring = `url(#lzg${n})`;
      }
      if (locked) defs.appendChild(sv('filter', { id: 'lzk' + n }, sv('feColorMatrix', { type: 'matrix', values: '0 0 0 0 0.17  0 0 0 0 0.16  0 0 0 0 0.2  0 0 0 0.2 0' })));
      svg.appendChild(defs);
      svg.appendChild(sv('circle', { cx: 100, cy: 100, r: 98, fill: '#fff', stroke: 'rgba(0,0,0,.14)', 'stroke-width': 2 })); // die-cut border
      svg.appendChild(locked ? sv('circle', { cx: 100, cy: 100, r: 86, fill: 'none', stroke: '#B9B2A3', 'stroke-width': 8, 'stroke-dasharray': '12 9' })
        : sv('circle', { cx: 100, cy: 100, r: 91, fill: ring }));
      svg.appendChild(sv('circle', { cx: 100, cy: 100, r: 80, fill: locked ? '#E9E2D3' : baseOf(d, subj) }));
      svg.appendChild(sv('circle', { cx: 100, cy: 100, r: 62, fill: locked ? '#F3EEE3' : '#EFE3C8' }));
      if (!locked) svg.appendChild(specks(keyOf(d, subj)));
      svg.appendChild(sv('text', { class: 'glyph', x: 100, y: lg ? 112 : 104, 'font-size': lg ? 76 : 90, 'text-anchor': 'middle', 'dominant-baseline': 'central', filter: locked ? `url(#lzk${n})` : null }, d.glyph));
      if (d.lvl) svg.appendChild(sv('g', null, sv('rect', { x: 82, y: 168, width: 36, height: 22, rx: 11, fill: '#2B2A33' }),
        sv('text', { x: 100, y: 180, fill: '#fff', 'font-size': 15, 'font-weight': 800, 'text-anchor': 'middle', 'dominant-baseline': 'central' }, ['I', 'II', 'III'][d.lvl - 1] || '')));
      if (lg) {
        const name = d.name.toUpperCase();
        defs.appendChild(sv('path', { id: 'lza' + n, d: 'M 34 100 A 66 66 0 0 1 166 100', fill: 'none' }));
        svg.appendChild(sv('text', { 'font-weight': 800, 'letter-spacing': 1, fill: locked ? '#8A8272' : '#EFE3C8', 'font-size': Math.max(10, Math.min(15, Math.floor(270 / name.length))), 'text-anchor': 'middle' },
          sv('textPath', { href: '#lza' + n, startOffset: '50%', 'text-anchor': 'middle' }, name)));
      }
      const deco = !!o.deco;
      return el('span', { class: 'stk ' + size + (locked ? ' locked' : '') + (o.pop ? ' stk-pop' : ''), role: deco ? null : 'img', 'aria-hidden': deco ? 'true' : null,
        'aria-label': deco ? null : locked ? d.goal + ' (locked)' : d.name, lang: deco ? null : 'en' }, svg);
    } catch (e) { return null; }
  }

  /* ---------------------------------------------------------------- UI (every sticker string English) */
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  function sinceText(e, subj) {
    if (!e || !e.at) return null;
    const t = new Date(e.at), y = t.getFullYear() !== new Date().getFullYear() ? ' ' + t.getFullYear() : '';
    return `Since ${t.getDate()} ${MON[t.getMonth()]}${y}` + (subj ? ` · on the ${subj} island` : '');
  }
  /** the bottom sheet of a sticker: big sticker, name, line (only once earned), how to get it, progress or since when */
  function sheet(key) {
    try {
      if (!enabled()) return;
      const { d, subj } = defOf(key); if (!d) return;
      const b = state(), e = b.got[key], locked = !e;
      const box = el('div', { class: 'center stk-sheet' }, art(d, { size: 'lg', locked, subj }), el('h2', null, d.name),
        e ? el('p', { class: 'stk-line' }, '“' + d.line + '”') : null,
        el('p', null, el('b', null, locked ? 'How to get it: ' : 'How you got it: '), d.rule),
        d.note || NOTE[d.fam] ? el('p', { class: 'small muted' }, d.note || NOTE[d.fam]) : null);
      if (locked && d.kind !== 'moment') {
        const p = progress(d, subj);
        add(box, el('div', { class: 'bar' }, el('div', { style: `width:${Math.round(100 * Math.min(1, p.need ? p.have / p.need : 0))}%` })),
          el('p', { class: 'small' }, `${LABEL[d.stat]}: ${/oins$/.test(d.stat) && typeof G.fmtCoin === 'function' ? G.fmtCoin(p.have) : p.have} of ${p.need}`)); // 2.13: coins in quarters
      }
      // "Start bonus" only for a sticker of the paid first scan that has points of its own (b.at: set right after that
      // scan; a later catalogue wave or a repair finds stickers after it and pays nothing). Locked: no price tags
      const sb = e && e.retro && haOf(d) > 0 && b.retroPaid > 0 && (e.at || 0) <= (b.at || 0);
      if (e) add(box, el('p', { class: 'small' }, sinceText(e, d.isl ? subj : e.subj)),
        e.ha > 0 ? el('p', { class: 'pts' }, `+${e.ha} points`) : sb ? el('p', { class: 'pts' }, 'Start bonus') : null);
      modal(box, { close: 'Close ✕', lang: 'en' });
    } catch (e) { /* no sheet */ }
  }
  /** one tappable sticker with its name (earned) or goal (locked); a screen reader says the name once ("… (locked)") */
  function cell(d, subj, b) {
    const key = keyOf(d, subj), got = !!b.got[key];
    return el('button', { class: 'stk-cell' + (got ? '' : ' locked'), 'aria-label': got ? null : d.goal + ' (locked)', onclick: () => sheet(key) },
      art(d, { size: 'md', locked: !got, subj, deco: true }), el('span', { class: 'nm' }, got ? d.name : d.goal));
  }
  /** stickers of an island: its earned template stickers plus global ones won in its fights (shelf and home chip) */
  function countHere(b, subj) { return DEFS.filter(d => d.isl ? b.got[keyOf(d, subj)] : b.got[d.id] && b.got[d.id].subj === subj).length; }
  /** the island page card: this island's 5 template stickers (locked ones as silhouettes) and the globals won here */
  function shelf(subj) {
    if (!enabled()) return null;
    try {
      const n = countHere(state(), subj);
      const card = foldCard({ key: 'isl:' + subj + ':stickers', open0: true, pic: tileEl('🏅'), title: 'Stickers on this island',
        sub: n ? `${plural(n, 'sticker', 'stickers')} here` : 'Your first one is waiting', stats: n ? ['🏅 ' + n] : [],
        body: () => {
          try {
            const b = state();
            return [el('div', { class: 'stk-grid' }, DEFS.filter(d => d.isl).map(d => cell(d, subj, b)), DEFS.filter(d => !d.isl && b.got[d.id] && b.got[d.id].subj === subj).map(d => cell(d, subj, b))),
              el('button', { class: 'btn-sm', onclick: () => go('album', { back: 'subject', subj }) }, 'All stickers ›')];
          } catch (e) { return el('p', { class: 'small muted' }, 'The stickers could not be drawn.'); }
        } });
      card.setAttribute('lang', 'en'); // English on a German page: read with the English voice
      return card;
    } catch (e) { return null; }
  }
  /** home: the island card's chip (no "/total" outside the album); not class "stk", which sizes a sticker */
  function chip(subj) {
    if (!enabled()) return null;
    try { const n = countHere(state(), subj); return n ? el('span', { class: 'pill stk-chip', role: 'img', lang: 'en', 'aria-label': plural(n, 'sticker', 'stickers') }, '🏅 ' + n) : null; } catch (e) { return null; }
  }
  /** keys earned and not shown yet (b.q), newest last; only known stickers */
  const queued = b => b.q.filter(k => b.got[k] && defOf(k).d);
  /** home: "New stickers!" while some are not seen yet; tap = the album (never a modal on home) */
  function homeCard() {
    if (!enabled()) return null;
    try {
      const q = queued(state()); if (!q.length) return null;
      return el('button', { class: 'card stk-new', lang: 'en', onclick: () => go('album', { back: 'home' }) }, el('b', null, '🏅 New stickers!'),
        el('div', { class: 'small muted' }, 'Tap to see them in your album.'),
        el('div', { class: 'row' }, q.slice(-3).reverse().map(k => { const x = defOf(k); return art(x.d, { size: 'xs', subj: x.subj }); })));
    } catch (e) { return null; }
  }
  const newest = (b, n) => gotKeys(b).sort((a, c) => (b.got[c].at || 0) - (b.got[a].at || 0)).slice(0, n);
  /** home: the newest sticker in the "Mein Profil" teaser */
  function newestMini() {
    if (!enabled()) return null;
    try { const k = newest(state(), 1)[0]; if (!k) return null; const x = defOf(k); return art(x.d, { size: 'xs', subj: x.subj }); } catch (e) { return null; }
  }
  /** Mein Profil: the album card */
  function profileCard() {
    if (!enabled()) return null;
    try {
      const b = state(), n = gotKeys(b).length;
      return el('div', { class: 'card stk-card', lang: 'en' }, el('h3', null, '🏅 Sticker album'),
        el('p', null, n ? plural(n, 'sticker', 'stickers') : 'No stickers yet. Win a fight to get your first one.'),
        n ? el('div', { class: 'row' }, newest(b, 3).map(k => { const x = defOf(k); return el('button', { class: 'stk-cell', 'aria-label': x.d.name, onclick: () => sheet(k) }, art(x.d, { size: 'sm', subj: x.subj })); })) : null,
        el('button', { class: 'btn-pri', onclick: () => go('album', { back: 'me' }) }, 'Open album'));
    } catch (e) { return null; }
  }
  /** the album view (view "album"): totals only here. arg.back: 'me' (default), 'home' or 'subject' (arg.subj) */
  function viewAlbum(arg) {
    if (!enabled()) return null;
    const a = arg || {};
    const back = () => a.back === 'home' ? go('home') : a.back === 'subject' && a.subj && packsOf(a.subj).length ? go('subject', a.subj) : go('me');
    const top = el('div', { class: 'topbar' }, el('button', { class: 'btn-ghost', onclick: back }, '← Back'), el('h1', { class: 'spacer', style: 'font-size:1.2rem' }, 'Sticker album'));
    try {
      const b = state(), n = gotKeys(b).length;
      if (b.q.length) { b.q = []; saveProg(); } // opening the album shows everything
      const box = el('div', { lang: 'en' }, top, el('p', { class: 'muted' }, `${plural(n, 'sticker', 'stickers')} so far`));
      // 2.7: a sticker that cannot be earned here stays hidden (its avail()), unless it was earned; the count follows
      const can = d => { try { return !d.avail || !!d.avail(); } catch (e) { return false; } };
      const section = (title, all, subj) => {
        const defs = all.filter(d => b.got[keyOf(d, subj)] || can(d));
        return el('div', { class: 'card' },
          el('div', { class: 'row' }, el('h3', { class: 'spacer' }, title), el('span', { class: 'small muted' }, `${defs.filter(d => b.got[keyOf(d, subj)]).length}/${defs.length}`)),
          el('div', { class: 'stk-grid' }, defs.map(d => cell(d, subj, b))));
      };
      for (const fam of ['streak', 'fight', 'coin', 'cup']) add(box, section(FAM[fam].t, DEFS.filter(d => d.fam === fam), null));
      const isl = DEFS.filter(d => d.isl), withPacks = islandsWithPacks();
      const earnedOn = Object.keys(b.got).map(defOf).filter(x => x.d && x.d.isl).map(x => x.subj);
      for (const subj of [...new Set(withPacks.concat(earnedOn))].sort())
        add(box, section(`${subj} island`, withPacks.includes(subj) ? isl : isl.filter(d => b.got[keyOf(d, subj)]), subj));
      add(box, el('p', { class: 'small muted' }, 'Tap a sticker to see how to get it.'));
      return box;
    } catch (e) { return el('div', { lang: 'en' }, top, el('div', { class: 'card' }, 'The album could not be drawn.')); }
  }
  const rank = d => (TIER[d.tier] || {}).r || 0;
  /** the summary: the stickers of this fight (a cup from finishSession too). Test-Check: one quiet line only */
  const shownFor = new WeakSet(); // sound and modal once per session, also when the summary is drawn again
  function summaryCard(Sx) {
    if (!enabled() || !Sx) return null;
    try {
      const b = state(), keys = fresh.filter(k => b.got[k] && defOf(k).d);
      if (!keys.length) return null;
      const left = b.q.filter(k => !keys.includes(k));
      if (left.length !== b.q.length) { b.q = left; saveProg(); }
      if (Sx.mode === 'check') return el('p', { class: 'small muted center', lang: 'en' }, keys.length === 1 ? 'New sticker in your album.' : `${keys.length} new stickers in your album.`);
      const first = !shownFor.has(Sx); shownFor.add(Sx);
      const card = el('div', { class: 'card stk-new', lang: 'en' }, el('h3', null, keys.length === 1 ? '🏅 New sticker' : `🏅 New stickers (${keys.length})`),
        el('div', { class: 'stk-grid' }, keys.map(k => { const x = defOf(k), ha = b.got[k].ha;
          return el('button', { class: 'stk-cell', onclick: () => sheet(k) }, art(x.d, { size: 'sm', subj: x.subj, pop: first, deco: true }), el('span', { class: 'nm' }, x.d.name), ha > 0 ? el('span', { class: 'small' }, `+${ha} points`) : null); })));
      if (first) {
        G.sfx('pop');
        const big = keys.map(k => Object.assign({ k }, defOf(k))).filter(x => (x.d.tier === 'G' || x.d.tier === 'L') && !b.got[x.k].retro)
          .sort((p, q) => rank(q.d) - rank(p.d) || DEFS.indexOf(p.d) - DEFS.indexOf(q.d))[0];
        const res = Sx.game && Sx.game.res;
        if (big) later(() => bigModal(big.k), () => view === 'summary' && S === Sx, res && res.unlock ? 1500 : 700); // after the hero modal (900 ms)
      }
      return card;
    } catch (e) { return null; }
  }
  /** gold and legend: a modal after the summary (never during a question clock: the queue drops it on "practice") */
  function bigModal(key) {
    const { d, subj } = defOf(key), e = state().got[key]; if (!d || !e) return;
    modal(el('div', { class: 'center' }, el('h2', null, '🎉 New sticker!'), art(d, { size: 'lg', subj, pop: true }),
      el('p', null, el('b', null, d.name)), el('p', { class: 'stk-line' }, '“' + d.line + '”'), e.ha > 0 ? el('p', { class: 'pts' }, `+${e.ha} points`) : null,
      el('button', { class: 'btn-pri btn-big', onclick: () => { closeModal(); if (view === 'summary') S = null; go('album', { back: 'me' }); } }, 'Open album'),
      el('p'), el('button', { class: 'btn-big', onclick: closeModal }, 'Nice!')), { close: 'Close ✕', lang: 'en' });
    G.sfx('win');
  }
  const CALM_VIEWS = ['home', 'subject', 'me'];
  /** leaving the parent page (app.js leaveParent): the parent still holds the phone, so the first calm screen after it
      shows no "Album opened!"; the child gets it on the next one. In memory only (a reload clears it) */
  let hold = false;
  function holdWelcome() { hold = true; }
  /** "Album opened!" once after switching on (b.welcome), on home, an island or Mein Profil */
  function welcomeMaybe() {
    if (hold) { hold = false; return null; }
    if (!enabled()) return null;
    try {
      if (!state().welcome || !CALM_VIEWS.includes(view)) return null;
      if (wait.some(w => w.tag === 'welcome')) { schedule(500); return null; } // queued once; make sure the queue runs
      const pid = cur.pid;
      later(showWelcome, () => !!cur && cur.pid === pid && enabled() && CALM_VIEWS.includes(view) && !!state().welcome, 500, 'welcome');
    } catch (e) { /* nothing */ }
    return null;
  }
  function showWelcome() {
    const b = state();
    // used up when the child closes it (a button, ✕ or a tap outside), not when it opens: an update reload or closing the
    // app while it is on screen shows it again next time (review 2.6.0)
    const seen = () => { try { const s = state(); if (s.welcome) { delete s.welcome; saveProg(); } } catch (e) { /* none */ } };
    const retro = gotKeys(b).filter(k => b.got[k].retro).map(k => Object.assign({ k }, defOf(k)))
      .sort((p, q) => rank(q.d) - rank(p.d) || haOf(q.d) - haOf(p.d) || DEFS.indexOf(p.d) - DEFS.indexOf(q.d));
    const n = retro.length, have = gotKeys(b).length, backArg = view === 'home' ? { back: 'home' } : view === 'subject' ? { back: 'subject', subj: viewArg } : { back: 'me' };
    modal(el('div', { class: 'center' }, el('h2', null, '🏅 Album opened!'),
      el('p', null, n ? `You already earned ${plural(n, 'sticker', 'stickers')}!` : 'Your sticker album is open.'),
      n ? el('div', { class: 'stk-grid' }, retro.slice(0, 5).map(x => el('div', { class: 'stk-cell' }, art(x.d, { size: 'sm', subj: x.subj, deco: true }), el('span', { class: 'nm' }, x.d.name)))) : null,
      b.retroPaid > 0 ? el('p', { class: 'pts' }, `+${b.retroPaid} points start bonus`) : null,
      el('p', { class: 'small muted' }, n ? 'New stickers come from now on: streaks, wins, coins and cups.'
        : have ? `You already have ${plural(have, 'sticker', 'stickers')}. More come from streaks, wins, coins and cups.` // shown late: won before it showed
        : 'Win a fight to get your first one.'),
      el('button', { class: 'btn-pri btn-big', onclick: () => { seen(); closeModal(); go('album', backArg); } }, 'Open album'),
      el('p'), el('button', { class: 'btn-big', onclick: () => { seen(); closeModal(); } }, 'Later')), { close: 'Close ✕', lang: 'en', onClose: seen });
    G.sfx('pop');
  }
  /** parent page, child tab: the switch, the points switch, the last stickers and the start bonus (English) */
  function parentCard(p) {
    try {
      const on = enabled(), b = on ? state() : null, keys = on ? gotKeys(b) : [];
      const pts = on ? keys.reduce((a, k) => a + (+b.got[k].ha || 0), 0) + (+b.retroPaid || 0) : 0;
      const dm = t => { const x = new Date(t); return `${x.getDate()}.${x.getMonth() + 1}.`; };
      return foldCard({ key: 'par:stickers', pic: tileEl('🏅'), title: 'Stickers', sub: on ? `On · ${plural(keys.length, 'sticker', 'stickers')} · ${pts} ${pts === 1 ? 'point' : 'points'} from stickers` : 'Off',
        body: () => {
          const out = [el('p', { class: 'small muted' }, `A sticker album for ${p.name}: stickers for answers right in a row, wins, coins and weekly cups. Most stickers pay a one-time bonus of 5 to 50 points; the island stickers Landed and Treasure Hunter and the Finish Line sticker pay none (Island Liberator 20 per island).`),
            el('label', { class: 'row check' }, el('input', { type: 'checkbox', checked: on, onchange: e => {
              if (e.target.checked) {
                if (!(cur.prog.badges && cur.prog.badges.v) && !confirm(`Turn stickers on for ${p.name}? Stickers already earned unlock at once. Their points come as one "Sticker: start bonus" line of at most 50 points.`)) { e.target.checked = false; return; }
                const p0 = G.gs().points.earned, r = setOn(true) || { n: 0, bonus: 0 };
                const paid = !r.failed && cur ? G.gs().points.earned - p0 - (r.bonus || 0) : 0; // switched on again: stickers reached meanwhile pay their own points
                if (!r.failed) toast(`Stickers on: ${r.n} already earned${r.bonus ? ' · start bonus +' + r.bonus + ' points' : ''}${paid > 0 ? ' · +' + paid + ' points' : ''}`); // failed: the save error stays
              } else { const r = setOn(false); if (!(r && r.failed)) toast('Stickers off. Nothing is deleted.'); }
              go('parent');
            } }), el('span', null, `Stickers on for ${p.name}`))];
          if (on) {
            out.push(el('label', { class: 'row check' }, el('input', { type: 'checkbox', checked: b.bonus, onchange: e => { setBonus(e.target.checked); toast('Saved'); go('parent'); } }), el('span', null, 'Pay points for new stickers')));
            const last = keys.sort((x, y) => (b.got[y].at || 0) - (b.got[x].at || 0)).slice(0, 10);
            if (last.length) out.push(el('table', { class: 'mist' }, last.map(k => { const x = defOf(k), e = b.got[k];
              return el('tr', null, el('td', null, e.at ? dm(e.at) : ''), el('td', null, x.d.name + (x.subj || e.subj ? ' · ' + (x.subj || e.subj) : '')), el('td', null, e.ha > 0 ? '+' + e.ha : e.retro ? 'retro' : '–')); })));
            if (b.retroPaid) out.push(el('p', { class: 'small' }, `Start bonus: +${b.retroPaid} points (${b.at ? dm(b.at) : ''})`));
          }
          out.push(el('p', { class: 'small muted' }, 'Points show in "Chore points and coins" as "Sticker: …" lines. Turning stickers off hides the album and pauses new stickers (rows and end-of-fight stickers are not counted while off); nothing is deleted. Turned on again, stickers reached meanwhile (coins, cups, wins) unlock and pay their normal points.'));
          return out;
        } });
    } catch (e) { return null; }
  }

  /* ---------------------------------------------------------------- the modal queue: one at a time, never over another */
  /** fn runs after delay ms when ok() still holds; while a modal is open (the hero modal) it waits. No polling when empty. */
  function later(fn, ok, delay, tag) { wait.push({ fn, ok, at: Date.now() + (delay || 0), tag }); schedule(delay || 0); }
  function schedule(ms) { if (pumpT) return; pumpT = setTimeout(pump, Math.max(0, ms)); }
  function pump() {
    pumpT = 0;
    try {
      for (let i = wait.length - 1; i >= 0; i--) { let keep = false; try { keep = !!wait[i].ok(); } catch (e) { /* dropped */ } if (!keep) wait.splice(i, 1); }
      if (!wait.length) return;
      const m = document.getElementById('modal');
      if (m && !m.classList.contains('hidden')) { schedule(600); return; }
      const now = Date.now(), i = wait.findIndex(w => w.at <= now);
      if (i < 0) { schedule(Math.min(...wait.map(w => w.at)) - now); return; }
      const w = wait.splice(i, 1)[0];
      try { w.fn(); } catch (e) { /* no modal */ }
      if (wait.length) schedule(600);
    } catch (e) { /* the queue stops; the stickers are in the album anyway */ }
  }

  return { HA, DEFS, CAT_V, enabled, state, stat, check, scan, onLoad, setOn, setBonus, art, sheet, shelf, chip, homeCard, newestMini,
    profileCard, viewAlbum, summaryCard, welcomeMaybe, holdWelcome, parentCard, fresh: () => fresh.slice(), waiting: () => wait.length };
})();
