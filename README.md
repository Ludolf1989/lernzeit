# Lernzeit

A small practice app for school languages (Latin, German, English). It drills what the class is doing right now: the chapters and topics for the next test, not a generic course.

- Runs in the browser and installs to the Android home screen. No app store.
- Works offline after the first visit: app, packs and graphics are stored on the phone, so no mobile data is needed (only importing a file and updating the app need internet). The parent page shows "Offline: ready ✓" when the phone is set.
- Android's back gesture (a swipe in from the screen edge) does nothing inside the app, so an accidental swipe never ends a fight. Every screen has its own ← or ✕ button.
- Several children on one device, each with their own profile and progress.
- No accounts, no server, no tracking. Profiles, packs and progress stay on the device (browser storage). Use the backup button.
- Kid screens are in German. The parent page is in English.

## How it works
1. A parent photographs the textbook pages and the teacher's test list and gives them to Claude. Claude transcribes them, lists anything it couldn't read clearly, and after the parent confirms, writes a **pack** (one JSON file). See [PACK-FORMAT.md](PACK-FORMAT.md).
2. The parent imports the pack in the app (⚙︎ Eltern → Import pack) and sets the test date.
   From version 2.2 there is one **update file** for all children (a bundle whose packs carry `"for": ["Name"]`): the parent imports the same file on every phone, and the app puts each pack on the right profile, skips unchanged packs and keeps progress.
3. The child picks an island (subject), a quest and fights. **No double work** (2.3): a question answered right within its time is done and does not come back on its own. Only wrong, half right and too slow questions are asked again: in a rematch ("Sie sind zurück!"), when a lost fight is played again, after a K.O., and (wrong ones) under "Meine Fehler besiegen": one answer right in time beats a mistake (2.4); a question missed twice or more needs two right answers in a row.
4. The parent page has a tab **⚙︎ App** (version and update, import, graphics, storage, profiles, PIN, backup: the same for every child on the phone) and one tab per child (packs and test dates, minutes, topics and the most frequent mistakes grouped by subject, flags, time settings, chore points, "Report for Claude"). Every part is a card that folds open. Looking at another child's tab does not change who plays: leaving the page brings back the child who was playing. "Report for Claude" gives a text to paste back into Claude, which then writes a follow-up pack for the weak spots.
5. **Daily recaps**: the parent photographs what a child did in school that day (exercise book, worksheet). Claude writes one small recap pack per subject (or one file with all of the day's recaps). The child plays each recap as a short quest and earns 1–3 stars.

## Islands, quests, fights
The home screen shows one island per subject ("Deine Inseln"), the bad guys that are back ("Sie sind zurück!"), and "📅 Tagesarbeit" with the recaps of the last days that still have no stars.
- **Quest** = a few fights with one theme (from the pack's `quests`, see [PACK-FORMAT.md](PACK-FORMAT.md)), then its **boss** (end enemy) with the pack's extra items (`more`). The boss opens when every fight of the quest is won.
- **Fight** = 8–15 questions against one bad guy; each question is asked once. With n questions the hero needs 70 % hits (R = ⌈0.7 n⌉): each hit takes 1/R of the bad guy's health, each wrong answer 1/(n − R + 1) of the hero's. Half right = half a hit and half a punch; a cloze counts per gap. A bad guy at 0 before the last question is dizzy: the rest is a bonus round. Both still standing at the end: he escapes (not won). Hero at 0: K.O., the fight starts again with only the questions not yet answered right in time in it (from the second K.O. the child may finish without fighting; it counts as lost, and its answers have no clock, so they change nothing that was done or open). A fight not won yet, or lost before, asks only its open questions (wrong, too slow, never answered). Stars: 1 won, 2 at 85 %, 3 at 95 % right.
- **Rematch**: a won fight with open questions (wrong, too slow, or new in the pack) brings its bad guy back with only those questions. Fights tried and lost (under 70 % right) are listed as "Nicht geschafft". A lost fight whose open questions all get done elsewhere (e.g. in "Meine Fehler besiegen") counts as won with 1 star and is not played again; the same for a boss, with its 10 bonus points only if the child fought it before. *Test-Fit* counts the questions whose last answer was right in time. **Test-Check** (2.4): from 3 days before a test with a date, once a day, 10 questions of the test that are already done are asked again with the clock, once each, like in the test: no coins or points, no items or power-up, no K.O. The ones once wrong, half right or too slow come first; in each group, questions not checked yet come before those checked earlier. A wrong or too slow answer opens the question again; it comes back like any open question. It shows on the home screen and in the test's card (from 5 done questions; not for times tables or daily recaps) and counts as done for the day from its first answer. It is not a fight for the game: no win, win row or weekly fight goal.
- **Coins**: each question carries a coin until it is won once. Right within the time (depends on the kind of question, times the parent's factor) = 1 coin = 1 chore point. Wrong: the bad guy takes it; too slow: he fetches it, the question stays open. A boss pays 10 coins once. No daily cap.
- **Hero ladder**: coins on an island unlock heroes there (hero n at 5·n·(n−1) coins, 21 heroes). The child picks the hero per island.
- **Chests**: 1 in 5 questions (fixed per question, the same in every mode) guard a chest instead of the coin. Right in time opens it: one item for the bag, no points and no hero coin. Like a coin it is won once; wrong or too slow, the bad guy takes it and it is there again next time. With all three kinds full it stays shut. Times tables have no chests.
- **Loot**: a health potion (+10 %), a time potion (+15 s for the coin or chest) or a meteor to throw (bosses only, 3 per fight). It comes from chests and from every 3rd right answer in a row. Bags hold 5 of each. A meteor is a show only: the boss's bar drops, but he still needs the same right answers and never gets dizzy from it.
- **Power-up**: 3 fights won in a row = 25 % more time in the next fight.
- **Stickers** (2.6): a sticker album per child, off until the parent turns it on (parent page → the child's tab → Stickers). Stickers come for answers right in a row (only new or still-open questions count), wins, coins, bosses, weekly cups and each island; most pay a one-time bonus of 5 to 50 points (the island stickers Landed and Treasure Hunter pay none; the parent can turn the points off). The first time it is turned on, stickers already earned unlock at once, with one start bonus of at most 50 points. Any wrong answer breaks a row (also in the Test-Check and in calm mode). Sticker texts are in English. Turning it off hides the album and pauses new stickers (rows and end-of-fight stickers are not counted while off); nothing is deleted. Turned on again, stickers reached meanwhile (coins, cups, wins) unlock and pay their normal points.
- **Island page**: every part is a card that folds open (it remembers which are open), with ❓ open questions / all and 🪙 coins won / all on the right: Nicht geschafft, Sie sind zurück, Tagesarbeit timeline, each test with countdown, *Test-Fit* and its quests, each Grundwissen pack, **Meine Fehler besiegen** (wrong items plus training by mistake type, with the rule and examples from real tests), earlier tests.
- **Helper**: a companion at the bottom of each question gives the tip before answering and the explanation and rule after it.
- **Chore points**: the parent page lists the points; add them in your chore app (e.g. Home Assistant) and press *Mark as added*.
- **Graphics**: without extra files the fighters are emoji and the backgrounds colours. Sprites, scenes, islands and loot come as three private graphics files (format `lernzeit-assets-2`, imported with *Import pack*). They hold licensed stock images and are **not part of this repository**.

## Profile page
Tapping the avatar on the home screen opens the child's own page: profile picture (any fighter's face), helper, the hero of each island, coins (won / too slow / lost), **Wochenziele** (week from Monday: practise on 5 days, a minutes goal about 10 % above last week, win 5 fights, all of the week's daily recaps; all reached = the week's cup) and **Rekorde** (streak, right in a row, fights won, bosses, right answers, minutes).

There is no comparison between siblings: each child competes with their own last week.

Packs hold copyrighted textbook content and a child's mistakes. **Packs are not part of this repository**: keep them private (e.g. Google Drive) and import them on the phone.

## Install on Android
1. Open the app's GitHub Pages address in Chrome.
2. Chrome menu ⋮ → **Add to Home screen** (or **Install app**).
3. Open Lernzeit from the home screen, create a profile, then ⚙︎ Eltern → Import pack → choose the `.json` file.

### The home-screen icon
Chrome builds the icon into the installed app. A new icon reaches the phone only through Chrome's own update: about once a day when the app is opened online, then while the phone is charging on WiFi. To force it: close Lernzeit, *Settings → Apps → Lernzeit → Force stop*, open `chrome://webapks` in Chrome, tap *Update* under Lernzeit, open Lernzeit once, close and force-stop it again, keep the phone charging on WiFi for a few minutes.

## Update the app
Change the files and bump `CACHE` in `sw.js` (e.g. `lernzeit-v2.0.1`) plus `VERSION` in `app.js`. Phones pick up the new version the next time the app is opened online (sometimes it takes a second start), or when the app comes back to the screen after 30 minutes or more. To get it at once: ⚙︎ Eltern → **Update now** (wait 1–2 minutes after the upload, because GitHub Pages needs that long to publish).

## Files
`index.html`, `app.js` (learning logic and views, no dependencies), `quest.js` (islands, quests, fights, coin time), `game.js` (fight rules, coins, loot, graphics files), `stage.js` (the canvas fight stage), `mathe.js` (maths items: number check, stacked fractions, number line, figures), `badges.js` (stickers: the album per child), `dev.js` (developer mode: a test run that saves nothing), `style.css`, `sw.js` (offline cache), `manifest.webmanifest`, `icons/`.

Personal, non-commercial project.
