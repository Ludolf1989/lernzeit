/* Lernzeit developer mode (2.5): the parent turns it on on the parent page (App tab, card "Developer mode") with a
   password. Only the password's SHA-256 is in this public file. The switch is kept per device in localStorage 'lzdev'
   (outside "lz.", so no backup carries it). With it on, the home screen shows the extra island "Dooms Day".

   Tapping it starts a TEST RUN: from then on `store` (app.js) writes into the in-memory overlay `sandbox` instead of
   localStorage, and the app runs a made-up profile "Testheld" with three small built-in packs (easy questions of
   every type, short fights, bosses, a test in 2 days, a daily recap). Coins, Home Assistant points, loot, heroes,
   week goals and records of the test run are never written to the phone: ending the test run (or closing or
   reloading the app) throws them away. As a second safety net, `store` refuses to write the test profile to real
   storage even if a late timer tries. Stickers (badges.js) are always on for the test profile; their points stay in
   the sandbox.

   Loaded after game.js and before app.js: it uses app.js's helpers (el, add, go, store, meta, cur …) only inside
   functions, which run after app.js is loaded. */
'use strict';
const DEV_HASH = '9c6bf5cdcf21586160d930c7567802b1843e0af227364e3bc967ed238f3a5778';
const DOOM = 'Dooms Day', DEV_PID = 'dev-testheld';
let sandbox = null;   // Map: storage key -> JSON text (null = deleted in the test run); null = no test run
let devLogOn = false; // the event log over the screen
const devLines = [];  // its last lines
const devOn = () => { try { return localStorage.getItem('lzdev') === '1'; } catch (e) { return false; } };
/** a write to real storage that would put the test profile there (sandbox already ended, a late timer): refused */
function devLeak(k, v) {
  if (k === 'lz.meta') return !!(v && Array.isArray(v.profiles) && v.profiles.some(p => p && p.id === DEV_PID));
  return String(k).endsWith('.' + DEV_PID);
}
async function devHash(text) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}

/* ------------------------------------------------------------------ the parent page card */
function devParentCard() {
  const on = devOn();
  return foldCard({ key: '*par:dev', pic: tileEl('🛠️'), title: 'Developer mode', sub: on ? 'On: the island “Dooms Day” is on the home screen' : 'Off',
    body: () => {
      if (on) return [
        el('p', { class: 'small' }, 'Dooms Day runs a test profile with easy questions. Nothing of a test run is saved: the children’s coins, points and progress are never touched.'),
        el('div', { class: 'row wrap' },
          el('button', { class: 'btn-pri', onclick: () => { leaveParentQuiet(); startTestRun(); } }, '☠️ Start a test run'),
          el('button', { class: 'btn-danger', onclick: () => { try { localStorage.removeItem('lzdev'); } catch (e) { /* none */ } toast('Developer mode off'); go('parent'); } }, 'Turn off'))];
      const pw = el('input', { type: 'password', placeholder: 'Password', autocomplete: 'off' });
      const ok = async () => {
        if (!(window.crypto && crypto.subtle)) { toast('This needs the https address of the app.', 4000); return; }
        let h = ''; try { h = await devHash(pw.value); } catch (e) { toast('Could not check the password here.'); return; }
        if (h !== DEV_HASH) { pw.value = ''; toast('Wrong password'); return; }
        try { localStorage.setItem('lzdev', '1'); } catch (e) { toast('Could not save the switch on this phone.'); return; }
        toast('Developer mode on: the island “Dooms Day” is on the home screen', 4000); go('parent');
      };
      pw.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); });
      return [el('p', { class: 'small muted' }, 'For testing the game. Turns on a hidden test island on this phone only.'), pw, el('p'), el('button', { class: 'btn-pri', onclick: ok }, 'Turn on')];
    } });
}
/** leaving the parent page for the test run: the player who was open stays the one to come back to */
function leaveParentQuiet() { if (typeof parentRestore === 'function') parentRestore(); }

/* ------------------------------------------------------------------ the island on the real home screen */
function doomCard() {
  return el('button', { class: 'card subject doom', onclick: () => startTestRun() }, el('div', { class: 'ico' }, '☠️'),
    el('div', { class: 'spacer' }, el('div', { class: 'row' }, el('b', { class: 'spacer' }, DOOM), el('span', { class: 'pill bad' }, 'Test')),
      el('div', { class: 'small muted' }, 'Developer island · test run with easy questions · nothing is saved')));
}

/* ------------------------------------------------------------------ test run */
function startTestRun() {
  if (!sandbox) { try { G.leave(); G.stopTick(); } catch (e) { /* no fight open */ } S = null; }
  closeModal();
  sandbox = new Map();
  const g0 = G.dev; if (g0) { g0.drop = null; g0.chest = false; }
  devGate(null); // 2.7: the landmark override starts empty
  if (typeof PF !== 'undefined') { PF.dev.auto = false; PF.dev.look = null; } // 2.8: autoplay off, the island's own tile look
  if (typeof RM !== 'undefined') { RM.dev.auto = false; RM.dev.look = null; } // 2.9: the same for Schatzräume
  if (typeof QM !== 'undefined') QM.forget(); // 2.9: the quest maps in memory are the last run's
  // the real parent PIN stays: a test run must not open the parent page or the import without it
  let pin = null; try { pin = (JSON.parse(localStorage.getItem('lz.meta') || 'null') || {}).pin || null; } catch (e) { /* none */ }
  meta = { profiles: [{ id: DEV_PID, name: 'Testheld', emoji: '🧪', avatar: null }], active: DEV_PID, pin };
  saveMeta();
  const packs = {}; for (const p of devPacks()) packs[p.id] = normalizePack(p);
  store.set('lz.packs.' + DEV_PID, packs);
  cur = null; devLines.length = 0;
  devLine('☠️ Test run started: nothing is saved');
  go('subject', DOOM);
}
/** then === false: only reset (the router draws the next screen itself) */
function endTestRun(then) {
  if (!sandbox) return;
  try { G.leave(); G.stopTick(); } catch (e) { /* no fight open */ }
  S = null; closeModal();
  sandbox = null; devLogOn = false; devLines.length = 0;
  if (G.dev) { G.dev.drop = null; G.dev.chest = false; }
  devGate(null);
  if (typeof PF !== 'undefined') { PF.dev.auto = false; PF.dev.look = null; } // 2.8: autoplay and the look override never outlive the test run
  if (typeof RM !== 'undefined') { RM.dev.auto = false; RM.dev.look = null; }
  if (typeof QM !== 'undefined') QM.forget();
  meta = store.get('lz.meta', null) || { profiles: [], active: null, pin: null };
  cur = null;
  devHud();
  toast('Test run ended: nothing was saved');
  stk('holdWelcome'); // the parent still holds the phone: the welcome waits for the child (also via Profil wechseln)
  if (then !== false) go('home');
}
/** the strip at the top of every screen of a test run (not in a fight or its summary: leave those with their own buttons) */
function devBar() {
  return el('div', { class: 'devbar' }, el('span', { class: 'spacer' }, '🧪 Test run – nothing is saved'),
    el('button', { class: 'btn-sm', onclick: () => endTestRun() }, 'End'));
}

/* ------------------------------------------------------------------ event log over the screen */
const DEV_EV = {
  'fight-start': d => d.kind === 'check' ? `📝 Test-Check starts · ${d.n} questions · with the clock, no K.O., no coins or loot`
    : `⚔️ ${d.kind} starts · ${d.n} questions · ${d.R} hits win · K.O. after ${d.n - d.R + 1} wrong · look: ${d.show || 'arena'}`,
  piece: d => d.coin ? '✨ 8/8 → +1 point' : `✨ Goldsplitter ${d.n}/8`, // 2.7
  coin: d => '🪙 coin: ' + d.how + (d.piece ? ' (piece)' : ''),
  chest: d => '🎁 chest: ' + d.how + (d.k ? ' → ' + ((G.LOOT[d.k] || {}).name || d.k) : ''),
  'three-right': () => '🔥 3 right in a row', loot: d => '🎒 loot: ' + ((G.LOOT[d.k] || {}).name || d.k) + (d.chest ? ' (chest)' : ''),
  ko: () => '💥 hero K.O.', dizzy: () => '😵 bad guy dizzy: bonus round',
  item: d => '🎒 used ' + d.k, 'power-up': () => '⚡ power-up won (3 fights in a row)',
  'boss-won': () => '👑 boss beaten', 'fight-won': d => '🏆 won: ' + d.kind, 'hero-unlock': d => '🦸 hero ' + d.rank + ' unlocked',
  // 2.6 stickers
  answer: d => '✏️ ' + d.result + (d.counting ? ' · counts' : ' · does not count (done, calm or Test-Check)'),
  'fight-end': d => `🏁 end · ${d.won ? 'won' : 'not won'} · K.O.s ${d.kosHere} · counting ${d.counting} · misses ${d.miss}${d.wasLost ? ' · was lost before' : ''}`,
  'week-cup': d => '🏆 weekly cup (' + d.n + ' in all)',
  sticker: d => `🏅 sticker: ${d.name}${d.subj ? ' @' + d.subj : ''}${d.retro ? ' (retro)' : d.ha ? ' +' + d.ha : ''}`,
};
function devLine(t) { devLines.push(t); if (devLines.length > 8) devLines.shift(); devHud(); }
if (typeof G !== 'undefined' && G.on) G.on((ev, d) => { if (sandbox && DEV_EV[ev]) devLine(DEV_EV[ev](d || {})); });
/** the small box in the corner: "TEST" during a test run, plus the last events when the log is on. Taps go through it. */
function devHud() {
  if (typeof document === 'undefined' || !document.body) return;
  let h = document.getElementById('devhud');
  if (!sandbox) { if (h) h.classList.add('hidden'); return; }
  if (!h) { h = document.createElement('div'); h.id = 'devhud'; h.setAttribute('aria-hidden', 'true'); document.body.appendChild(h); }
  h.classList.remove('hidden');
  h.textContent = ['🧪 TEST', ...(devLogOn ? devLines.slice(-4) : [])].join('\n');
}

/* ------------------------------------------------------------------ tools on the island page */
// 2.7: the landmarks at the run's gate, in the order "🗼 Gate: next" shows them (run.js names, English for the toast)
const DEV_GATES = [['bogen', 'arch'], ['tempel', 'temple'], ['kristall', 'crystal cave'], ['leuchtturm', 'lighthouse'], ['baumhaus', 'tree house']];
/** the landmark override of a test run (RN.dev.landmark): null resets it, 'next' moves on and returns its name */
function devGate(how) {
  if (typeof RN === 'undefined' || !RN.dev) return null;
  if (how === null) { RN.dev.landmark = null; return null; }
  const k = (DEV_GATES.findIndex(x => x[0] === RN.dev.landmark) + 1) % DEV_GATES.length;
  RN.dev.landmark = DEV_GATES[k][0];
  return DEV_GATES[k][1];
}
const DEV_TEST = 'dev-doom-test'; // the test pack (its test is in 2 days)
function devPanel(subj) {
  const g = G.gs(), bag = g.bag || {};
  const redo = msg => { saveProg(); if (msg) toast(msg); go('subject', subj); };
  const drop = !!(G.dev && G.dev.drop), chest = !!(G.dev && G.dev.chest);
  const rn = typeof RN !== 'undefined', far = cur.prog.exams[DEV_TEST] !== undefined, gate = rn && RN.dev && RN.dev.landmark;
  const tools = el('div', { class: 'row wrap devtools' },
    el('button', { class: 'btn-sm', onclick: () => { g.coins[subj] = (g.coins[subj] || 0) + 50; G.addPoints(50, 'Test: +50 Münzen', 'test'); redo('+50 coins on this island (the hero shows at the end of the next fight)'); } }, '+50 🪙'),
    el('button', { class: 'btn-sm', onclick: () => { g.bag = { heal: G.BAG_MAX, time: G.BAG_MAX, throw: G.BAG_MAX }; redo('Bag full'); } }, '🎒 Fill bag'),
    el('button', { class: 'btn-sm', onclick: () => { g.power = true; redo('Power-up ready for the next fight'); } }, '⚡ Power-up'),
    el('button', { class: 'btn-sm', onclick: () => { if (G.dev) G.dev.drop = drop ? null : 1; redo(drop ? 'Loot: normal' : 'Loot on every right answer'); } }, drop ? '🎒 Loot: always ✓' : '🎒 Loot: always'),
    el('button', { class: 'btn-sm', onclick: () => { if (G.dev) G.dev.chest = !chest; redo(chest ? 'Chests: 1 in 5 questions' : 'Every open question guards a chest'); } }, chest ? '🎁 Chests: all ✓' : '🎁 Chests: all'),
    el('button', { class: 'btn-sm', onclick: () => { devLogOn = !devLogOn; devHud(); go('subject', subj); } }, devLogOn ? '📜 Event log ✓' : '📜 Event log'),
    el('button', { class: 'btn-sm', onclick: () => { devWinAll(); redo('All fights won, their questions done: the bosses are open'); } }, '👑 Open the bosses'),
    // 2.6 stickers: the album again from the start, a row one short of gold, a weekly cup
    el('button', { class: 'btn-sm', onclick: () => { delete cur.prog.badges; stk('onLoad'); redo('Sticker album reset: "Album opened!" comes again'); } }, '🏅 Reset album'),
    el('button', { class: 'btn-sm', onclick: () => { const b = cur.prog.badges; if (b && b.n) { b.n.row = 49; b.n.bestRow = Math.max(b.n.bestRow || 0, 49); } redo('Row 49: one more right answer to an open question makes 50 (gold modal)'); } }, '🔥 Row 49'),
    el('button', { class: 'btn-sm', onclick: () => { const g2 = G.gs(); g2.weeks['dev-' + Date.now()] = 1; G.emit('week-cup', { keys: [], n: Object.keys(g2.weeks).length }); redo('+1 weekly cup'); } }, '🏆 +1 cup'),
    // 2.7 the run look (spec 7): Lauf on this island, the test date, a Goldsplitter set one short, the landmark at the gate
    rn ? el('button', { class: 'btn-sm', onclick: () => { const st = cur.prog.settings, sh = st.show && typeof st.show === 'object' && !Array.isArray(st.show) ? st.show : {};
      st.show = Object.assign({}, sh, { [DOOM]: 'run' }); redo(far ? 'Lauf on this island: the quests start runs' : 'Lauf on this island (the test in 2 days still locks it: "📅 Test in 10 days")'); } }, '🏃 Lauf here') : null,
    rn && typeof RM !== 'undefined' ? el('button', { class: 'btn-sm', onclick: () => { const st = cur.prog.settings, sh = st.show && typeof st.show === 'object' && !Array.isArray(st.show) ? st.show : {};
      st.show = Object.assign({}, sh, { [DOOM]: 'room' }); redo(far ? 'Schatzräume on this island: the quests start dark rooms' : 'Schatzräume on this island (the test in 2 days still locks it: "📅 Test in 10 days")'); } }, '🏰 Rooms here') : null,
    typeof QM !== 'undefined' ? el('button', { class: 'btn-sm', onclick: () => { delete cur.prog.qmaps; QM.forget(); redo('Quest maps reset: every map is dark again, no door found'); } }, '🗺️ Dark maps again') : null,
    el('button', { class: 'btn-sm', onclick: () => {
      if (far) { delete cur.prog.exams[DEV_TEST]; redo('The test is in 2 days again: fights only on this island'); return; }
      const d = new Date(); d.setDate(d.getDate() + 10); cur.prog.exams[DEV_TEST] = dayStr(d); redo('The test is in 10 days now: no lock');
    } }, far ? '📅 Test in 2 days' : '📅 Test in 10 days'),
    el('button', { class: 'btn-sm', onclick: () => { const st = cur.prog.settings; if (st.gsplit === false) delete st.gsplit; g.pieces = 7; g.piecesTotal = Math.max(+g.piecesTotal || 0, 7);
      redo('Goldsplitter 7 of 8: the next right answer to an open question makes a whole point'); } }, '✨ Goldsplitter: 7 of 8'),
    rn ? el('button', { class: 'btn-sm', onclick: () => redo('Gate of the next run: ' + devGate('next')) }, '🗼 Gate: next') : null,
    typeof PF !== 'undefined' ? el('button', { class: 'btn-sm', onclick: () => { const L = PF.LOOKS, k = L.indexOf(PF.dev.look); PF.dev.look = L[(k + 1) % L.length];
      if (typeof RM !== 'undefined' && RM.LOOKS.includes(PF.dev.look)) RM.dev.look = PF.dev.look; // 2.9: the rooms and the quest map too
      const wi = G.assetInfo && G.assetInfo('welt');
      redo('Tiles of the next run and rooms: ' + PF.dev.look + (!(wi && wi.tiles) ? ' (the installed world graphics have no tiles yet: code-drawn)' : !(wi && wi.rooms) ? ' (no room pictures in the installed world graphics: rooms code-drawn)' : '')); } }, PF.dev && PF.dev.look ? '🧱 Tiles: ' + PF.dev.look : '🧱 Tiles: next') : null,
    typeof PF !== 'undefined' ? el('button', { class: 'btn-sm', onclick: () => { PF.dev.auto = !PF.dev.auto; if (typeof RM !== 'undefined') RM.dev.auto = PF.dev.auto; redo(PF.dev.auto ? 'Autoplay on: the hero runs the stretches and walks the rooms by himself (test runs only)' : 'Autoplay off'); } }, PF.dev && PF.dev.auto ? '🤖 Autoplay ✓' : '🤖 Autoplay') : null,
    el('button', { class: 'btn-sm', onclick: () => startTestRun() }, '↺ Start again'),
    el('button', { class: 'btn-sm btn-danger', onclick: () => endTestRun() }, 'End test run'));
  const fc = typeof G.fmtCoin === 'function' ? G.fmtCoin : String;
  const state = `Coins here ${fc(g.coins[subj] || 0)} · points open ${fc(G.pointsOpen())} · bag 🧪${bag.heal || 0} ⏳${bag.time || 0} ☄️${bag.throw || 0} · fights won in a row ${g.winRow || 0}${g.power ? ' · ⚡ power-up ready' : ''} · K.O.s ${g.kos || 0}`
    + ` · Goldsplitter ${+g.pieces || 0}/8${gate ? ' · gate: ' + gate : ''}`;
  const rules = [
    'A fight with n questions: the hero needs R = ⌈0.7·n⌉ hits. Each hit takes 100/R % of the bad guy’s health; each wrong answer takes 100/(n−R+1) % of the hero’s. Here: 4 questions → 3 hits win, K.O. after 2 wrong; 5 questions → 4 hits, K.O. after 2 wrong.',
    'Bad guy at 0 % before the last question: dizzy, the rest is a bonus round.',
    'Coin: right within the time = +1 coin on this island = +1 Home Assistant point (1 cent). Wrong: the bad guy takes it. Too slow: it stays open for the next run.',
    'Chests: 1 in 5 questions (fixed per question, every mode) guard a chest instead of the coin. Right in time = one item for the bag (no points, no hero coin), won once. Wrong or too slow: the bad guy takes it, it stays for next time. Bag full of all three kinds: it stays shut.',
    'Loot (🧪 +10 % health, ⏳ +15 s for the coin or chest, ☄️ a boss throw): from chests, and on every 3rd right answer in a row; at most 5 of each. A throw only dents the boss bar (−10 % of what it shows): the hits he needs stay the same and he never gets dizzy from it.',
    'Stars: won = 1, 85 % right = 2, 95 % right = 3. Three fights won in a row = power-up (+25 % time in the next fight).',
    'Boss: opens when every fight of the quest is won; pays 10 coins once. It asks its extra questions plus up to 2 fight questions still open: with only its 3 extra questions, 1 wrong answer is a K.O. Hero n costs 5·n·(n−1) coins on the island (hero 2 at 10, hero 3 at 30 …).',
    'The test pack has a test in 2 days: after 5 of its questions are right in time, the 📝 Test-Check shows. Answer some questions wrong to see rematches (↻) and “Meine Fehler besiegen”.',
    'Stickers are always on in a test run. Rows count only answers to questions still open; any wrong answer breaks the row, a half-right one keeps it. Flawless, Close Call, Payback and Comeback Kid come at the end of a fight. Gold and legend stickers open a modal after the summary.',
    // 2.7
    'Lauf (2.8, the platformer) is the same fight with the same rules: the child runs, jumps (▲), slides or stomps (▼) through a stretch to each bad guy (laptop: → and Space; there is no way back). The run clock shows at most 20 s: a good run takes about 10 s, a middle one 15 s; 1 s per 3 s left comes on top of the coin or chest time of that question (at most 3 s, 2.13). At 0 the hero is whisked to the bad guy without a bonus. The card with the coin clock appears when the hero reaches him; the coin lies behind him and is picked up on the next stretch (it is booked at the answer). A fall into the water puts the hero back; the third fall into the same pit lays a bridge. Running time is not practice time. On every island after its first won fight (2.11); here “🏃 Lauf here”, and “🤖 Autoplay” runs the stretches for checks.',
    'Schatzräume (2.9) is the same fight in a dark dungeon seen from above: one bad guy per room (the start room is empty), the named bad guy behind bars that open for the last question. The child steers with the round pad (laptop: arrow keys or WASD); a torch lights about 3 tiles, a room lights up when the hero steps in, and what he saw stays dimmer. A bad guy glints through the dark from 6 tiles. Walking into one starts his question on the duel floor. The same 20 s clock and bonus as Lauf; at 0 the hero is brought to the nearest bad guy. Here “🏰 Rooms here”; “🤖 Autoplay” walks to the nearest bad guy. The quest page is a dark map then: one door per fight (the 📖 sign beside it opens the rule sheet), the boss gate opens when every fight is won; only found doors show in the list. “🗺️ Dark maps again” forgets what was explored.',
    'Goldsplitter: 1 piece for every right answer to a new or still-open question, in time or too slow (but at most one slow piece in a row per question); none in calm mode, the Test-Check or times tables. 8 pieces = 1 point.',
    'From 3 days before a dated test on an island it is fights only there until the day after the test. The test pack here has its test in 2 days: “📅 Test in 10 days” moves it.',
  ];
  return el('div', { class: 'card devpanel' }, el('b', null, '🛠️ Developer tools'), el('div', { class: 'small' }, state), tools,
    el('details', { class: 'small' }, el('summary', null, 'How a fight works (the rules in the code)'), rules.map(r => el('p', { class: 'small' }, r))));
}
/** every fight of the Dooms Day packs counts as won (3 stars) and its questions as done (right in time), so the bosses
    can be tried at once and no fight comes back as a rematch; a daily recap gets its 3 stars */
function devWinAll() {
  for (const pk of Object.values(cur.packs)) {
    for (const q of Q.questsOf(pk)) for (const f of q.fights) {
      const k = pk.id + '#' + f.id, fr = cur.prog.fights[k] || (cur.prog.fights[k] = { runs: 0 });
      fr.won = fr.won || Date.now(); fr.stars = Math.max(fr.stars || 0, 3); fr.runs = (fr.runs || 0) + 1; fr.lastAt = Date.now();
      for (const id of f.ids) {
        const r = getRec(pk.id + '/' + id);
        r.seen = Math.max(1, r.seen); r.right = Math.max(1, r.right); r.last = 'right'; r.ok = true; r.lastAt = Date.now();
        r.box = Math.max(1, r.box); r.due = nextDue(r.box, pk);
      }
    }
    if (isDaily(pk)) { cur.prog.dayStars[pk.id] = 3; (cur.prog.dayAt || (cur.prog.dayAt = {}))[pk.id] = cur.prog.dayAt[pk.id] || Date.now(); }
  }
}

/* ------------------------------------------------------------------ the test packs (easy questions of every type) */
function devPacks() {
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = new Date(), inTwo = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 2);
  const base = { format: 'lernpack-1', subject: DOOM, lang: 'de', version: 'dev', source: 'Lernzeit developer mode' };
  const basis = Object.assign({}, base, {
    id: 'dev-doom-basis', title: 'Dooms Day: Probekämpfe', math: true,
    topics: [
      { id: 'doom-zahlen', title: 'Zahlen', sheet: '## Probe-Merkblatt\nSo sieht eine **Regel** im Spiel aus.\n- Plus heißt: dazu.\n- Minus heißt: weg.\n\n| Zeichen | heißt |\n| + | dazu |\n| − | weg |' },
      { id: 'doom-woerter', title: 'Wörter', sheet: '## Probe-Merkblatt\nNomen schreibt man **groß**: der Hund, die Katze.' }],
    fehlerarten: [
      { id: 'doom-plus', title: 'Plus und Minus verwechselt', rule: 'Schau genau auf das Rechenzeichen: **+** heißt dazu, **−** heißt weg.', tests: 1, examples: [{ wrong: '5 − 2 = 7', right: '5 − 2 = 3' }] },
      { id: 'doom-gross', title: 'Nomen klein geschrieben', rule: 'Nomen schreibt man groß: **der Hund**, **die Katze**.', tests: 0, examples: [{ wrong: 'der hund', right: 'der Hund' }] }],
    fights: [
      { id: 'f1', title: 'Aufwärmen', items: ['a1', 'a2', 'a3', 'a4'] },
      { id: 'f2', title: 'Zahlen-Trio', items: ['b1', 'b2', 'b3', 'b4'] },
      { id: 'f3', title: 'Wort-Werkstatt', items: ['c1', 'c2', 'c3', 'c4', 'c5'] },
      { id: 'f4', title: 'Bunte Mischung', items: ['d1', 'd2', 'd3', 'd4', 'd5'] }],
    quests: [
      { id: 'q1', title: 'Erste Schritte', fights: ['f1', 'f2'], boss: ['m1', 'm2', 'm3'] },
      { id: 'q2', title: 'Alle Fragetypen', fights: ['f3', 'f4'], boss: ['m4', 'm5', 'm6'] }],
    items: [
      { id: 'a1', type: 'choice', topics: ['doom-woerter'], prompt: 'Welche Farbe hat der Himmel bei schönem Wetter?', options: ['Blau', 'Grün', 'Lila', 'Schwarz'], answer: 0, hint: 'Schau nach oben!' },
      { id: 'a2', type: 'num', topics: ['doom-zahlen'], fehler: ['doom-plus'], prompt: '2 + 3 = ?', answer: '5', form: 'int', traps: [{ answer: '1', msg: 'Das wäre 3 − 2. Hier steht Plus!', fehler: ['doom-plus'] }], explain: '2 und 3 dazu sind 5.' },
      { id: 'a3', type: 'typed', topics: ['doom-woerter'], fehler: ['doom-gross'], strict: true, prompt: 'Welches Tier sagt „Miau“?', answers: ['Katze', 'die Katze', 'Die Katze', 'eine Katze', 'Eine Katze', 'Kater', 'der Kater', 'Der Kater'] },
      { id: 'a4', type: 'vocab', topics: ['doom-woerter'], term: 'dog', meanings: ['der Hund'], hook: 'Ein Hund sagt „Wuff“.' },
      { id: 'b1', type: 'order', topics: ['doom-zahlen'], seq: ['1', '3', '5', '9'] },
      { id: 'b2', type: 'numline', topics: ['doom-zahlen'], mode: 'read', min: '0', max: '10', step: '1', labels: ['0', '5', '10'], mark: '7', answer: '7', prompt: 'Welche Zahl zeigt der Pfeil?' },
      { id: 'b3', type: 'numline', topics: ['doom-zahlen'], mode: 'place', min: '0', max: '10', step: '1', labels: ['0', '10'], target: '4', prompt: 'Tippe auf die Stelle, an der 4 liegt.' },
      { id: 'b4', type: 'choice', topics: ['doom-zahlen'], prompt: 'Welche Zahlen sind gerade? Es können mehrere richtig sein.', options: ['2', '3', '4', '7'], answer: [0, 2] },
      { id: 'c1', type: 'cloze', topics: ['doom-woerter'], strict: true, prompt: 'Ergänze die Tiere.', text: 'Der ___ bellt. Die ___ miaut.', answers: [['Hund'], ['Katze']], gap_fehler: [['doom-gross'], ['doom-gross']] },
      { id: 'c2', type: 'kasus', topics: ['doom-woerter'], sentence: 'Der Hund schläft.', word: 'Hund', kasus: 'Nominativ', numerus: 'Singular', explain: 'Wer schläft? Der Hund: Nominativ.' },
      { id: 'c3', type: 'fix', topics: ['doom-woerter'], latin: 'The cat is black.', wrong: 'Die Katze ist weiß.', fixed: ['Die Katze ist schwarz.'], explain: 'black = schwarz' },
      { id: 'c4', type: 'sentence', topics: ['doom-woerter'], from: 'I have a dog.', answers: ['Ich habe einen Hund.', 'Ich hab einen Hund.'], answer_lang: 'de' },
      { id: 'c5', type: 'dictation', topics: ['doom-woerter'], say: 'Der Hund ist groß.', answers: ['Der Hund ist groß.'] },
      { id: 'd1', type: 'num', topics: ['doom-zahlen'], prompt: 'Welcher Anteil ist gefärbt? Schreib ihn als Bruch.', figure: { kind: 'circle', parts: 4, shaded: [0] }, answer: '1/4', form: 'frac' },
      { id: 'd2', type: 'typed', topics: ['doom-woerter'], prompt: 'Wie heißt die Hauptstadt von Deutschland?', answers: ['Berlin'] },
      { id: 'd3', type: 'choice', topics: ['doom-woerter'], prompt: 'Tippe auf den Apfel.', options: ['🍌', '🍇', '🍎', '🍐'], answer: 2, grid: true },
      { id: 'd4', type: 'vocab', topics: ['doom-woerter'], term: 'cat', meanings: ['die Katze'], confuse: ['a4'] },
      { id: 'd5', type: 'num', topics: ['doom-zahlen'], fehler: ['doom-plus'], prompt: '10 − 4 = ?', answer: '6', form: 'int', traps: [{ answer: '14', msg: 'Das ist Plus gerechnet. Hier steht Minus!', fehler: ['doom-plus'] }] },
      { id: 'm1', type: 'choice', topics: ['doom-zahlen'], more: true, kind: 'Endgegner', prompt: 'Was ist größer?', options: ['6', '9'], answer: 1 },
      { id: 'm2', type: 'num', topics: ['doom-zahlen'], more: true, prompt: '3 · 3 = ?', answer: '9', form: 'int' },
      { id: 'm3', type: 'typed', topics: ['doom-woerter'], more: true, prompt: 'Welcher Tag kommt nach Montag?', answers: ['Dienstag', 'der Dienstag'] },
      { id: 'm4', type: 'num', topics: ['doom-zahlen'], more: true, prompt: '20 + 20 = ?', answer: '40', form: 'int' },
      { id: 'm5', type: 'choice', topics: ['doom-woerter'], more: true, prompt: 'Welches Tier kann fliegen?', options: ['der Vogel', 'der Fisch', 'der Hund'], answer: 0 },
      { id: 'm6', type: 'typed', topics: ['doom-zahlen'], more: true, prompt: 'Wie viele Tage hat eine Woche? Schreib die Zahl.', answers: ['7', 'sieben'] }],
  });
  const test = Object.assign({}, base, {
    id: 'dev-doom-test', title: 'Dooms Day: Probe-Test',
    exam: { title: 'Probe-Test', date: iso(inTwo), chapters: [1] },
    topics: [{ id: 'doom-test', title: 'Probe-Test' }],
    fights: [{ id: 'tf1', title: 'Rechen-Gauner', items: ['t1', 't2', 't3', 't4', 't5'] }, { id: 'tf2', title: 'Rate-Räuber', items: ['t6', 't7', 't8', 't9', 't10'] }],
    quests: [{ id: 'tq1', title: 'Probe-Test', fights: ['tf1', 'tf2'], boss: ['tm1', 'tm2', 'tm3'] }],
    items: [
      ['t1', '1 + 1 = ?', '2'], ['t2', '4 + 4 = ?', '8'], ['t3', '6 − 1 = ?', '5'], ['t4', '7 + 2 = ?', '9'], ['t5', '8 − 8 = ?', '0'],
    ].map(([id, prompt, answer]) => ({ id, type: 'num', topics: ['doom-test'], chapter: [1], prompt, answer, form: 'int' })).concat([
      { id: 't6', type: 'choice', topics: ['doom-test'], chapter: [1], prompt: 'Welche Zahl ist ungerade?', options: ['3', '4', '8'], answer: 0 },
      { id: 't7', type: 'choice', topics: ['doom-test'], chapter: [1], prompt: 'Wie viele Ecken hat ein Dreieck?', options: ['3', '4', '5'], answer: 0 },
      { id: 't8', type: 'typed', topics: ['doom-test'], chapter: [1], prompt: 'Welche Zahl kommt nach neun? Schreib sie als Wort.', answers: ['zehn'] },
      { id: 't9', type: 'num', topics: ['doom-test'], chapter: [1], prompt: '5 · 2 = ?', answer: '10', form: 'int' },
      { id: 't10', type: 'num', topics: ['doom-test'], chapter: [1], prompt: '12 : 3 = ?', answer: '4', form: 'int' },
      { id: 'tm1', type: 'num', topics: ['doom-test'], chapter: [1], more: true, prompt: '100 − 1 = ?', answer: '99', form: 'int' },
      { id: 'tm2', type: 'choice', topics: ['doom-test'], chapter: [1], more: true, prompt: 'Welche Form ist rund?', options: ['der Kreis', 'das Quadrat', 'das Dreieck'], answer: 0 },
      { id: 'tm3', type: 'num', topics: ['doom-test'], chapter: [1], more: true, prompt: '15 + 5 = ?', answer: '20', form: 'int' }]),
  });
  const day = Object.assign({}, base, {
    id: 'dev-doom-tag', title: 'Dooms Day: Probe-Tagesarbeit', daily: { date: iso(today), title: 'Probe-Tagesarbeit' },
    topics: [{ id: 'doom-tag', title: 'Tagesarbeit' }],
    items: [
      { id: 'g1', type: 'num', topics: ['doom-tag'], prompt: '3 + 4 = ?', answer: '7', form: 'int' },
      { id: 'g2', type: 'choice', topics: ['doom-tag'], prompt: 'Welcher Monat kommt nach Mai?', options: ['Juni', 'Juli', 'April'], answer: 0 },
      { id: 'g3', type: 'typed', topics: ['doom-tag'], prompt: 'Was ist das Gegenteil von „heiß“?', answers: ['kalt'] },
      { id: 'g4', type: 'num', topics: ['doom-tag'], prompt: '9 − 3 = ?', answer: '6', form: 'int' },
      { id: 'g5', type: 'choice', topics: ['doom-tag'], prompt: 'Wie viele Minuten hat eine Stunde?', options: ['60', '100', '30'], answer: 0 },
      { id: 'gm1', type: 'num', topics: ['doom-tag'], more: true, prompt: '2 · 5 = ?', answer: '10', form: 'int' },
      { id: 'gm2', type: 'typed', topics: ['doom-tag'], more: true, prompt: 'Was ist das Gegenteil von „groß“?', answers: ['klein'] },
      { id: 'gm3', type: 'choice', topics: ['doom-tag'], more: true, prompt: 'Welche Jahreszeit ist am kältesten?', options: ['der Sommer', 'der Winter'], answer: 1 }],
  });
  return [basis, test, day];
}
