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
3. The child practises "Heute üben" each day. Items follow the textbook method: five repetitions at growing intervals. A wrong answer starts the item again, and it comes back in the same session. Weak topics stay at the front until they are safe. Close to the test, the intervals shrink.
4. The parent page shows minutes, topics and the most frequent mistakes. "Report for Claude" gives a text to paste back into Claude, which then writes a follow-up pack for the weak spots.

Packs hold copyrighted textbook content and a child's mistakes. **Packs are not part of this repository**: keep them private (e.g. Google Drive) and import them on the phone.

## Install on Android
1. Open the app's GitHub Pages address in Chrome.
2. Chrome menu ⋮ → **Add to Home screen** (or **Install app**).
3. Open Lernzeit from the home screen, create a profile, then ⚙︎ Eltern → Import pack → choose the `.json` file.

## Update the app
Change the files and bump `CACHE` in `sw.js` (e.g. `lernzeit-v1.0.1`) plus `VERSION` in `app.js`. Phones pick up the new version the next time the app is opened online (sometimes it takes a second start).

## Files
`index.html`, `app.js` (all logic and views, no dependencies), `style.css`, `sw.js` (offline cache), `manifest.webmanifest`, `icons/`.

Personal, non-commercial project.
