# Lernzeit

A small practice app for school languages (Latin, German, English). It drills what the class is doing right now: the chapters and topics for the next test, not a generic course.

- Runs in the browser and installs to the Android home screen. No app store.
- Works offline after the first visit.
- Several children on one device, each with their own profile and progress.
- No accounts, no server, no tracking. Profiles, packs and progress stay on the device (browser storage). Use the backup button.
- Kid screens are in German. The parent page is in English.

## How it works
1. A parent photographs the textbook pages and the teacher's test list and gives them to Claude. Claude transcribes them, lists anything it couldn't read clearly, and after the parent confirms, writes a **pack** (one JSON file). See [PACK-FORMAT.md](PACK-FORMAT.md).
2. The parent imports the pack in the app (⚙︎ Eltern → Import pack) and sets the test date.
3. The child practises "Heute dran" each day, or opens a subject. Items follow the textbook method: five repetitions at growing intervals. A wrong answer starts the item again, and it comes back in the same session. Weak topics stay at the front until they are safe. Close to the test, the intervals shrink.
4. The parent page shows minutes, topics and the most frequent mistakes. "Report for Claude" gives a text to paste back into Claude, which then writes a follow-up pack for the weak spots.
5. **Daily recaps**: the parent photographs what a child did in school that day (exercise book, worksheet). Claude writes one small recap pack per subject (or one file with all of the day's recaps). The child plays each recap as one fight and earns 1–3 stars.

## Subjects are islands
The home screen shows one island per subject ("Deine Inseln"), plus "📅 Tagesarbeit" with the recaps of the last days that still have no stars. A subject page (the island) has:
- **Tagesarbeit**: the timeline of daily recaps, newest first, with their stars. Older days fold away.
- **Tests** with their sections and a *Test-Fit* (share of the test's items the child got right at least twice in a row last time).
- **Grundwissen**: packs without a test date, for basics that should stay fresh.
- **Meine Fehler besiegen**: every item the child got wrong, plus training by mistake type (`fehlerarten` in the pack, e.g. "Fall nach der Präposition"), with the rule and examples from real tests.
- **Gib mir mehr**: extra items (`more: true`) that go one step further, for a child who wants a challenge. They never appear in the daily mix.
- **Frühere Tests**, folded away.

## Fight mode (Kampf)
Optional game layer, switchable per profile (parent page) and by the child (Kampf / Ruhig on the home screen):
- Every question is an enemy. A right answer is a hit; with several gaps or choices, every right part is a hit. A wrong answer costs the hero 25 % health (an almost-right answer 15 %).
- At 0 % the level starts again from its first question. From the second K.O. the child may finish the level in calm mode.
- 3 right answers in a row give a health pack. Bags hold at most 3 of each item.
- **Time is armour.** Each level has a time budget (easy: 1.6 × a normal pace, test-like: 1.15 ×, or off). It runs down while a question is open. Without armour, health drains slowly. Time left at the end becomes a shield against the boss. The child can push up to 3 questions to later, like skipping a hard task in a test.
- **Boss**: 3 "Gib mir mehr" items (or the hardest normal items). Beating it gives loot (health food, jokers, a medal, new special moves) and chore points.
- **Loot**: a defeated enemy sometimes drops something (crystals, health, a shield, extra time, a 50:50 joker). The child taps it to collect it; anything left is collected on *Weiter*. 3 right in a row always drops a health pack. A boss drops 5–10 crystals.
- **Shop**: crystals buy health, extra time and 50:50 jokers on the profile page.
- **Chore points**: 10 per boss by default, with a daily cap. The parent page lists them; add them in your chore app (e.g. Home Assistant) and press *Mark as added*.
- **Graphics**: without extra files the fighters and islands are emoji. Nicer sprites, stages, islands and loot come as a private graphics file (`lernzeit-grafik.json`, format `lernzeit-assets-1`, imported with *Import pack*). It holds licensed stock images and is **not part of this repository**.

## Profile page
Tapping the avatar on the home screen opens the child's own page:
- **Held wechseln**: pick another hero; the hero's face becomes the avatar.
- **Wochenziele** (week from Monday): practise on 5 days (5 minutes or more each), a minutes goal that grows about 10 % on last week (45 to 150 minutes), 3 wins (bosses beaten and calm sessions played to the end both count, so switching the mode in mid-week loses nothing; the label follows the mode) and all of the week's daily recaps. Reaching all goals gives a cup and 10 crystals once per week, shown on the summary screen. If the app was closed before the summary, the cup is paid with a message at the next start, also after a long break (the message then names the week). Weeks before version 1.2 had no weekly goals and are not paid. A daily recap counts for its week only if it was finished by Sunday; a lost fight finished with “Ruhig weiter” counts as neither a boss nor a calm session.
- **Rekorde**: longest streak, best combo, bosses beaten, right answers, minutes, stars.
- In fight mode also the shop and the trophy case.

There is no comparison between siblings: each child competes with their own last week.

Packs hold copyrighted textbook content and a child's mistakes. **Packs are not part of this repository**: keep them private (e.g. Google Drive) and import them on the phone.

## Install on Android
1. Open the app's GitHub Pages address in Chrome.
2. Chrome menu ⋮ → **Add to Home screen** (or **Install app**).
3. Open Lernzeit from the home screen, create a profile, then ⚙︎ Eltern → Import pack → choose the `.json` file.

## Update the app
Change the files and bump `CACHE` in `sw.js` (e.g. `lernzeit-v1.2.1`) plus `VERSION` in `app.js`. Phones pick up the new version the next time the app is opened online (sometimes it takes a second start), or when the app comes back to the screen after 30 minutes or more. To get it at once: ⚙︎ Eltern → **Update now** (wait 1–2 minutes after the upload, because GitHub Pages needs that long to publish).

## Files
`index.html`, `app.js` (learning logic and views, no dependencies), `game.js` (fight mode), `style.css`, `sw.js` (offline cache), `manifest.webmanifest`, `icons/`.

Personal, non-commercial project.
