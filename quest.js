/* Lernzeit 2.0 structure: island (subject) → quest → fights → boss.
   A pack is one quest, or several when it has "quests". A fight is a fixed group of the pack's normal items
   ("fights" in the pack, else one per topic in pack order, split above 15 questions). The boss fight takes the
   quest's extra-mile items ("more") and unlocks when every fight of the quest is won.
   Loaded after game.js and before app.js; uses app.js helpers (cur, allEntries …) only inside functions. */
'use strict';
const Q = (() => {
  const MAXF = 15, MINF = 5, BOSS_N = 10;
  function hash(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; } return h; }

  /* ---------------------------------------------------------------- which items a child sees */
  /** German → foreign-language items (dir "de-la", "de-en"): only when the parent switched them on for the subject */
  function dirOn(subj) { return !!((cur.prog.settings.dirOn || {})[subj]); }
  function visible(pack, item) { return !(item.dir && /^de-/.test(item.dir) && !dirOn(subjectOf(pack))); }
  const hasDir = pack => pack.items.some(i => i.dir && /^de-/.test(i.dir));

  /* ---------------------------------------------------------------- fights */
  const cache = new WeakMap();
  /** fights over ALL normal items (before the language filter), so ids stay the same when a filter changes:
      "fights" from the pack, then one per topic in pack order (a group under 5 joins the next, the last one the
      previous; above 15 split into equal chunks). Ids: the pack's own, or "t:<topic>", "t:<topic>-2" … */
  function baseFights(pack) {
    const hit = cache.get(pack); if (hit && hit.base) return hit.base;
    const normal = pack.items.filter(i => !i.more), byId = new Map(normal.map(i => [i.id, i]));
    const out = [], used = new Set();
    const topicName = t => { const o = (pack.topics || []).find(x => x.id === t); return o ? o.title : t; };
    for (const f of pack.fights || []) {
      const ids = (f.items || []).filter(id => byId.has(id) && !used.has(id));
      ids.forEach(id => used.add(id));
      if (ids.length) out.push({ id: String(f.id), title: f.title || topicName((byId.get(ids[0]).topics || [])[0]), ids, topic: (byId.get(ids[0]).topics || [])[0],
        topics: [...new Set(ids.map(id => (byId.get(id).topics || [])[0]).filter(Boolean))] });
    }
    const groups = [];
    for (const it of normal) {
      if (used.has(it.id)) continue;
      const t = (it.topics || ['allgemein'])[0];
      let g = groups.find(x => x.topic === t);
      if (!g) { g = { topic: t, items: [], names: [t] }; groups.push(g); }
      g.items.push(it);
    }
    for (let i = 0; i < groups.length && groups.length > 1; i++) {
      if (groups[i].items.length >= MINF) continue;
      const g = groups[i];
      if (i + 1 < groups.length) { const to = groups[i + 1]; to.items = g.items.concat(to.items); to.names = g.names.concat(to.names); to.topic = g.topic; }
      else { const to = groups[i - 1]; to.items = to.items.concat(g.items); to.names = to.names.concat(g.names); }
      groups.splice(i, 1); i--;
    }
    // a daily recap: one group is named after the day's title; a topic without a title never shows its id
    const dayT = pack.daily && pack.daily.date ? (pack.daily.title || pack.title || '') : '';
    const known = t => (pack.topics || []).some(x => x.id === t && x.title && x.title !== t);
    for (const g of groups) {
      const named = g.names.filter(known).map(topicName).join(' & ');
      const title = dayT && (groups.length === 1 || !named) ? dayT : (named || g.names.map(topicName).join(' & '));
      const k = Math.ceil(g.items.length / MAXF), size = Math.ceil(g.items.length / k);
      for (let j = 0; j < k; j++) {
        const part = g.items.slice(j * size, (j + 1) * size);
        if (part.length) out.push({ id: 't:' + g.topic + (j ? '-' + (j + 1) : ''), title: title + (k > 1 ? ` (${j + 1})` : ''), ids: part.map(i => i.id), topic: g.topic, topics: g.names.slice() });
      }
    }
    cache.set(pack, Object.assign(hit || {}, { base: out }));
    return out;
  }
  /** the fights with only the items this child sees (empty fights left out) */
  function fightsOf(pack) {
    const vis = new Set(pack.items.filter(i => visible(pack, i)).map(i => i.id));
    return baseFights(pack).map(f => Object.assign({}, f, { ids: f.ids.filter(id => vis.has(id)) })).filter(f => f.ids.length);
  }
  const MAXQ = 6; // fights per quest: bigger material becomes several quests
  /** the quests of a pack: [{ id, title, fights, boss: [more item ids], test }]. "quests" in the pack, else blocks of
      at most 6 fights; a pack with a test ahead: the test's fights first (with the boss), the rest as
      "Weitere Abschnitte" without a boss. A boss needs 3 extra items; fewer join the quest's last fight. */
  function questsOf(pack) {
    const dk = dirOn(subjectOf(pack)) ? 1 : 0, ex = activeExam(pack), exk = ex ? 'x' + (ex.date || '') : '-';
    const hit = cache.get(pack);
    if (hit && hit.qk === dk + exk && hit.day === dayStr()) return hit.quests;
    const fights = fightsOf(pack), more = pack.items.filter(i => i.more && visible(pack, i));
    const title0 = isDaily(pack) ? (pack.daily.title || pack.title) : pack.title;
    let quests = [];
    if (pack.quests && pack.quests.length) {
      const usedF = new Set();
      for (const q of pack.quests) {
        const fs = (q.fights || []).map(id => fights.find(f => f.id === String(id))).filter(f => f && !usedF.has(f.id));
        fs.forEach(f => usedF.add(f.id));
        if (fs.length) quests.push({ id: String(q.id), title: q.title || title0, fights: fs, bossList: q.boss || null, noBoss: !!q.noBoss });
      }
      const loose = fights.filter(f => !usedF.has(f.id));
      if (loose.length) quests.push({ id: 'mehr', title: 'Weitere Übungen', fights: loose, bossList: null });
    } else {
      const focus = ex && pack.exam && ((pack.exam.chapters || []).length || (pack.exam.topics || []).length);
      const inF = f => { const items = f.ids.map(id => pack.items.find(i => i.id === id)); return items.filter(it => inFocus({ pack, item: it })).length * 2 >= items.length; };
      const testFs = focus ? fights.filter(inF) : [];
      const parts = testFs.length ? [{ fs: testFs, test: true }, { fs: fights.filter(f => !inF(f)), other: true }] : [{ fs: fights }];
      for (const part of parts) {
        const k = Math.ceil(part.fs.length / MAXQ);
        for (let j = 0; j < k; j++) {
          const fs = part.fs.slice(Math.round(j * part.fs.length / k), Math.round((j + 1) * part.fs.length / k));
          if (!fs.length) continue;
          const base = part.other ? 'Weitere Abschnitte' : part.test ? (pack.exam.title || 'Test') : title0;
          // the id follows the first fight: it changes when a test date comes or goes (the boss bonus is paid per boss
          // question in game.js, so a new id pays nothing twice)
          quests.push({ id: 'q:' + fs[0].id, title: base + (k > 1 ? ` – Teil ${j + 1}` : ''), fights: fs, bossList: null, noBoss: !!part.other, test: !!part.test });
        }
      }
    }
    // extra items: the quest's own list, else by topic; the rest goes to the first quest that may have a boss
    const usedB = new Set();
    for (const q of quests) {
      if (q.noBoss) { q.boss = []; continue; }
      const ids = q.bossList ? q.bossList : (() => { const tops = new Set(q.fights.flatMap(f => f.topics || [f.topic])); return more.filter(i => (i.topics || []).some(t => tops.has(t))).map(i => i.id); })();
      q.boss = ids.filter(id => more.some(i => i.id === id) && !usedB.has(id));
      q.boss.forEach(id => usedB.add(id));
    }
    const left = more.filter(i => !usedB.has(i.id)).map(i => i.id), host = quests.find(q => !q.noBoss);
    if (host) host.boss = host.boss.concat(left);
    for (const q of quests) {
      // a fight left with 1–2 questions joins its neighbour
      for (let i = 0; i < q.fights.length && q.fights.length > 1; i++) if (q.fights[i].ids.length < 3) {
        const to = q.fights[i + 1] || q.fights[i - 1]; q.fights[i + 1] ? (to.ids = q.fights[i].ids.concat(to.ids)) : (to.ids = to.ids.concat(q.fights[i].ids));
        q.fights.splice(i, 1); i--;
      }
      // fewer than 3 extra items make no boss: they join the last fight
      if (q.boss.length && q.boss.length < 3) { const last = q.fights[q.fights.length - 1]; last.ids = last.ids.concat(q.boss); q.boss = []; }
      delete q.bossList;
    }
    cache.set(pack, Object.assign(hit || {}, { qk: dk + exk, day: dayStr(), quests }));
    return quests;
  }
  const fkey = (pack, fid) => pack.id + '#' + fid;
  const fightRec = (pack, fid) => (cur.prog.fights || {})[fkey(pack, fid)] || null;
  const bossRec = (pack, qid) => (cur.prog.bosses || {})[fkey(pack, qid)] || null;

  /* ---------------------------------------------------------------- state */
  const recOf = (pack, id) => cur.prog.items[pack.id + '/' + id];
  /** 2.3, the parent's rule: a question answered right in time is done and never comes back on its own; only wrong,
      half right and too slow ones are asked again. rec.ok (2.3) = the last answer was right in time. Older answers:
      right with its coin is done; right without a coin is done only from before the coins came (1.x, before
      prog.migDays), else it was too slow or given without fighting after a K.O. */
  function doneRec(r) {
    if (!r || !r.seen) return false;
    if (r.ok != null) return !!r.ok;
    if (r.last !== 'right') return false;
    return !!r.coin || (r.lastAt || 0) < (cur.prog.migDays || 0);
  }
  /** the questions of a list that are not done yet (wrong, too slow, or never answered) */
  const openOf = (pack, ids) => ids.filter(id => !doneRec(recOf(pack, id)));
  const openIds = (pack, f) => openOf(pack, f.ids);
  /* a pack with coins: "fight" (times tables): a fight pays 1 coin when every question is right in time, once per day.
     Its questions pay no coin of their own, and its fights never come back as rematches (daily practice is the repeat). */
  const perfectPack = pack => !!pack && pack.coins === 'fight';
  const coinKey = (pack, fid) => pack.id + '#' + fid; // a boss: 'boss:' + quest id
  const coinToday = (pack, fid) => ((cur.prog.fightCoin || {})[coinKey(pack, fid)] === dayStr());
  /** a won fight's bad guy is back while one of its questions is still open (wrong or too slow); the rematch asks only those */
  function isBack(pack, f) { if (perfectPack(pack)) return false; const r = fightRec(pack, f.id); if (!r || !r.won) return false; return openIds(pack, f).length > 0; }
  /** a fight tried and lost (under 70 % right, K.O., given up): its next try asks only the questions still open.
      Nothing open any more: it is no lost fight (G.settle counts it as won) */
  function isLost(pack, f) { if (perfectPack(pack)) return false; const r = fightRec(pack, f.id); return !!(r && !r.won && r.runs) && openIds(pack, f).length > 0; }
  /* 2.6 chests (the parent's rule 17.12): 1 in 5 questions guard a chest instead of the coin, fixed per question and the
     same in every mode. A chest holds one item for the bag (no points); it is won once, like a coin. A question whose coin
     was won before the chests came stays a coin question. Times tables (coins: "fight") have no chests. */
  const chestKey = key => (typeof G !== 'undefined' && G.dev && G.dev.chest) || hash('truhe|' + key) % 5 === 0; // G.dev.chest: a developer test run
  const isChest = (pack, id) => { if (perfectPack(pack)) return false; const r = recOf(pack, id); return !(r && r.coin) && chestKey(pack.id + '/' + id); };
  const prizeWon = r => !!(r && (r.coin || r.chest));
  const coinsLeft = (pack, ids) => ids.filter(id => !prizeWon(recOf(pack, id)) && !isChest(pack, id)).length;
  const chestsLeft = (pack, ids) => perfectPack(pack) ? 0 : ids.filter(id => !prizeWon(recOf(pack, id)) && isChest(pack, id)).length;
  function questState(pack, q) {
    const pf = perfectPack(pack);
    const fights = q.fights.map(f => { const r = fightRec(pack, f.id) || {}; return Object.assign({}, f, { won: !!r.won, stars: r.stars || 0, coins: pf ? (coinToday(pack, f.id) ? 0 : 1) : coinsLeft(pack, f.ids), chests: chestsLeft(pack, f.ids), back: isBack(pack, f), lost: isLost(pack, f), open: pf ? f.ids.length : openIds(pack, f).length }); });
    const allWon = fights.every(f => f.won), br = bossRec(pack, q.id) || {};
    return { fights, allWon, hasBoss: q.boss.length > 0, bossOpen: allWon && q.boss.length > 0, bossWon: !!br.won, perfect: pf,
      bossCoins: pf ? (coinToday(pack, 'boss:' + q.id) ? 0 : 1) : coinsLeft(pack, q.boss), bossChests: chestsLeft(pack, q.boss),
      cleared: allWon && (!q.boss.length || !!br.won), won: fights.filter(f => f.won).length };
  }
  /** the boss's questions: at most 10 extra items, unseen and due ones first, then the weakest */
  function bossIds(pack, q) {
    const t = Date.now(), rec = id => recOf(pack, id);
    const fresh = q.boss.filter(id => !(rec(id) && rec(id).seen));
    const due = q.boss.filter(id => rec(id) && rec(id).seen && rec(id).due <= t).sort((a, b) => rec(a).box - rec(b).box);
    const rest = q.boss.filter(id => rec(id) && rec(id).seen && rec(id).due > t).sort((a, b) => (rec(a).box - rec(b).box) || (rec(a).due - rec(b).due));
    return due.concat(fresh, rest).slice(0, BOSS_N);
  }
  /** every won fight of a subject whose bad guy is back: { pack, q, f, open: the question ids still open } */
  function rematches(subj) {
    const out = [];
    for (const pack of packsOf(subj)) for (const q of questsOf(pack)) for (const f of q.fights) if (isBack(pack, f)) out.push({ pack, q, f, open: openIds(pack, f) });
    return out;
  }
  /** every fight of a subject that was tried and lost and still has open questions: { pack, q, f, open } */
  function lostFights(subj) {
    const out = [];
    for (const pack of packsOf(subj)) for (const q of questsOf(pack)) for (const f of q.fights) if (isLost(pack, f)) out.push({ pack, q, f, open: openIds(pack, f) });
    return out;
  }
  function find(pid, qid, fid) {
    const pack = cur.packs[pid]; if (!pack) return null;
    const q = questsOf(pack).find(x => x.id === qid); if (!q) return null;
    return { pack, q, f: fid ? q.fights.find(x => x.id === fid) || null : null };
  }

  /* ---------------------------------------------------------------- 2.13: level, coin and time per question
     level 1-5 (1 = quick recognition, 5 = a long translation) from the kind of question and the form shown now
     (vocab mc/one/all, sentence tiles/typed). A pack may set item.level (a number, or { mode: level }); else a boss
     question ("more") and a question in the foreign-language direction (dir) are one level harder than the formula.
     The coin is COIN[level] (1/4 ... 3 coins; 1 coin = 1 point). The time is reading + typing or tapping + THINK[level],
     in whole seconds (no more rounding up to 5). item.time from the pack wins (for vocab and sentence a plain number is
     only a minimum, as before). The child's factor on the parent page comes on top (game.js). */
  const COIN = [0, 0.25, 0.5, 1, 2, 3], THINK = [0, 2, 3, 5, 7, 10];
  const sl = s => String(s == null ? '' : s).length;
  const rd = s => sl(s) / 15;   // reading: about 15 letters a second
  const ty = s => sl(s) / 2;    // typing on a phone: about 2 letters a second
  const bare = s => String(s || '').replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
  const nWords = s => String(s || '').trim().split(/\s+/).filter(Boolean).length;
  function baseLevel(item, mode) {
    const a0 = (item.answers || [])[0];
    switch (item.type) {
      case 'vocab': return mode === 'mc' ? 1 : mode === 'all' ? 3 : 2;
      case 'choice': return Array.isArray(item.answer) ? 3 : (item.options || []).length <= 2 || sl(item.prompt) + sl(item.context) <= 40 ? 1 : 2;
      case 'kasus': return 2;
      case 'typed': return sl(a0) <= 12 ? 2 : 3;
      case 'cloze': { const n = (item.answers || []).length; return n <= 1 ? 2 : n === 2 ? 3 : 4; }
      case 'fix': return 3;
      case 'sentence': { const w = nWords(a0); return mode === 'tiles' ? (w <= 6 ? 3 : 4) : (w <= 6 ? 4 : 5); }
      case 'dictation': return sl(a0) <= 12 ? 2 : 3;
      case 'num': return sl(item.prompt) > 80 ? 3 : 2;
      case 'order': return (item.seq || []).length <= 4 ? 2 : 3;
      default: return 2;
    }
  }
  function itemLevel(item, mode) {
    const L = item.level, fit = v => Math.max(1, Math.min(5, Math.round(+v) || 1));
    if (L && typeof L === 'object') { if (L[mode] != null) return fit(L[mode]); }
    else if (L != null) return fit(L);
    // a pack's own long time says the question is hard: 30 s or more at least level 3, 60 s or more at least 4
    const t = item.time && typeof item.time === 'object' ? item.time[mode] : item.time, floor = +t >= 60 ? 4 : +t >= 30 ? 3 : 1;
    return Math.min(5, Math.max(floor, baseLevel(item, mode) + (item.more ? 1 : 0) + (item.dir ? 1 : 0)));
  }
  /** the form a question will most likely be shown in (for sums before it is drawn: the VS screen). app.js decides the real one */
  function guessMode(item, rec, pack) {
    const box = (rec && rec.box) || 0;
    if (item.type === 'vocab') return box === 0 ? 'mc' : box >= 4 && (item.meanings || []).length > 1 && !(pack && pack.meanings === 'one') ? 'all' : 'one';
    if (item.type === 'sentence') return item.tiles !== false && (item.latin || item.tiles === true) && box < 2 ? 'tiles' : 'typed';
    return undefined;
  }
  /** the coin a question pays right in time: 0.25, 0.5, 1, 2 or 3 */
  const coinOf = (item, mode) => COIN[itemLevel(item, mode)];
  /** seconds for the coin. mode: the form shown now (vocab mc/one/all, sentence tiles/typed) */
  function itemTime(item, mode) {
    const f = formula(item, mode), t = item.time, clamp = v => Math.max(4, Math.min(240, +v || 0));
    if (t && typeof t === 'object') return t[mode] ? clamp(t[mode]) : f;
    if (t) return item.type === 'vocab' || item.type === 'sentence' ? Math.max(clamp(t), f) : clamp(t);
    return f;
  }
  function formula(item, mode) {
    const th = THINK[itemLevel(item, mode)], a0 = (item.answers || [])[0], ctxT = rd(item.context);
    let t;
    switch (item.type) {
      case 'vocab': {
        const ms = (item.meanings || []).map(bare).filter(Boolean), short = ms.reduce((a, m) => (!a || m.length < a.length ? m : a), '');
        // mc: 4 options, each about as long as this card's meanings: skimmed for the match (40 letters a second, at most 4 s)
        t = mode === 'mc' ? 2.5 + rd(item.term) + Math.min(4, 4 * sl(ms.join(', ')) / 40) : mode === 'all' ? 2 + rd(item.term) + ty(ms.join(', ')) : 2 + rd(item.term) + ty(short);
        break;
      }
      case 'choice': {
        const oc = (item.options || []).reduce((a, o) => a + sl(o), 0);
        t = 1 + rd(item.prompt) + ctxT + oc / (Array.isArray(item.answer) ? 15 : 20);
        break;
      }
      case 'kasus': t = 1 + rd(item.sentence) + 5; break; // two picks: the case (of 6) and the number
      case 'typed': t = 1 + rd(item.prompt) + ctxT + ty(a0); break;
      case 'cloze': t = 1 + rd(item.prompt) + rd(item.text) + ctxT + (item.answers || []).reduce((a, g) => a + 1 + ty((g || [])[0]), 0); break;
      case 'fix': t = 1 + rd(item.latin) + rd(item.prompt) + rd(item.wrong) + 7; break;
      case 'sentence': {
        const lead = 1 + rd(item.latin || item.prompt) + ctxT;
        t = mode === 'tiles' ? lead + 1.2 * (nWords(a0) + (item.extra || []).length) : lead + ty(a0);
        break;
      }
      case 'dictation': t = 3 + 1.2 * ty(a0); break;
      case 'num': t = 10 + rd(item.prompt); break;
      case 'order': t = 2 + rd(item.prompt) + 2 * (item.seq || []).length; break;
      case 'numline': t = item.mode === 'place' ? 10 : 13; break;
      default: t = 10;
    }
    return Math.max(4, Math.min(180, Math.ceil(t + th - 1e-9)));
  }

  /* ---------------------------------------------------------------- hero ladder: hero n costs 5·n·(n−1) coins on that island */
  const heroCost = n => 5 * n * (n - 1);
  function heroRank(coins) { let n = 1; while (n < 21 && heroCost(n + 1) <= coins) n++; return n; }

  /* ---------------------------------------------------------------- bad guys and scenes */
  /** scene letters for a quest: the boss is its last fight; from the end D, C, B, the rest A */
  function letterOf(idx, total) { const back = total - 1 - idx; return back === 0 ? 'D' : back === 1 ? 'C' : back === 2 ? 'B' : 'A'; }
  /** stable picks without repeats inside a quest: index i of a quest gets the i-th of a list shuffled by the quest's hash */
  function spread(list, seed, i) {
    if (!list.length) return null;
    const order = list.map((x, k) => ({ x, h: hash(seed + '|' + k) })).sort((a, b) => a.h - b.h).map(o => o.x);
    return order[i % order.length];
  }
  function sceneFor(pack, q, idx, total) {
    const letter = letterOf(idx, total), list = G.sceneIds(letter);
    const same = []; for (let i = 0; i < total; i++) if (letterOf(i, total) === letter) same.push(i);
    return spread(list, pack.id + '#' + q.id + '#' + letter, same.indexOf(idx)) || G.sceneIds('')[idx % Math.max(1, G.sceneIds('').length)] || null;
  }
  const foeFor = (pack, q, idx) => spread(G.roster('bad'), pack.id + '#' + q.id, idx);
  const bossFor = (pack, q) => spread(G.roster('boss'), pack.id + '#' + q.id + '#boss', 0);
  /** rematch / mistakes fights: a stable bad guy per fight id */
  const foeOf = seed => { const l = G.roster('bad'); return l.length ? l[hash(seed) % l.length] : null; };

  return { perfectPack, coinKey, coinToday, fightsOf, questsOf, questState, bossIds, rematches, lostFights, find, doneRec, openOf, openIds, isBack, isLost, coinsLeft, fightRec, bossRec, fkey, itemTime, itemLevel, coinOf, guessMode, COIN,
    heroCost, heroRank, letterOf, sceneFor, foeFor, bossFor, foeOf, visible, hasDir, dirOn, hash, MAXF, BOSS_N,
    chestKey, isChest, prizeWon, chestsLeft };
})();
