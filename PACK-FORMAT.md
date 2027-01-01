# Lernzeit pack format (`lernpack-1`)

A pack is one JSON file with the material for one test or topic. The parent imports it in the app (Eltern → Import pack). Kid-facing text (prompts, hints, explanations, sheets) is in German.

Re-importing a pack with the same `id` replaces its content and keeps progress for every item `id` that still exists. So keep item ids stable when you fix a pack, and give new items new ids.

## Pack fields

| Field | Required | Meaning |
|---|---|---|
| `format` | yes | Always `"lernpack-1"`. |
| `id` | yes | Lowercase letters, digits and `-`, e.g. `latein-c1-l7-12`. |
| `title` | yes | Shown in the app. |
| `items` | yes | The exercises (see below). |
| `version` | no | Free text, e.g. a date. |
| `subject` | no | `Latein`, `Deutsch`, `Englisch` … shown above each exercise. |
| `lang` | no | Language of the answers: `la`, `de` or `en`. Default `de`. |
| `spelling` | no | `lenient` (default): case and umlaut slips count as right with a note. `strict`: they count as wrong (use for spelling and dictation). |
| `article` | no | Version 2.10: `"half"` = a German noun typed without its article is **half right** ("Artikel fehlt: der Vogel"), in `vocab` and `typed` items. A wrong article ("die Vogel") is wrong, with the message "Falscher Artikel – richtig: der Vogel." Without the field a missing article only adds the note "Artikel mitlernen!". |
| `meanings` | no | Version 2.10: `"one"` = the `meanings` of a `vocab` item are alternatives (fast, quick): one is always enough, also after many repetitions, and a multiple-choice question shows only the first meaning (no card that shares a meaning is offered as a wrong choice). Made for word packs. |
| `source` | no | Where the material comes from (book, pages). |
| `math` | no | Version 2.1: `true` draws fractions in texts stacked (`3/4`, mixed numbers `2 3/4`). On by default when `subject` starts with "Mathe"; `false` turns it off. Numbers after `S.`, `Seite` or `Nr.` stay flat (`S. 6/7`); write other ranges as `6–7`. |
| `exam` | no | `{ "title", "date": "YYYY-MM-DD" or null, "chapters": [7, 11], "topics": ["…"] }`. While the test is ahead, items from these chapters or topics come first and the home screen counts down. The parent can set or change the date in the app. |
| `daily` | no | `{ "date": "YYYY-MM-DD", "title": "…" }` makes the pack a **daily recap** (see below). A daily recap has no `exam`. |
| `equivalents` | no | Groups of words that count as the same in German answers, e.g. `[["Julia","Iulia"],["Forum","Marktplatz"]]`. One word per entry. |
| `topics` | no | `[{ "id", "title", "sheet" }]`. `sheet` is a short German rule sheet in simple markdown (see below). Topic ids used by items but missing here are added automatically. |
| `fights` | no | Version 2.0: `[{ "id", "title", "items": [item ids] }]`. A fight is one bad guy: its questions are asked once each, 70 % right wins. 8–15 normal items per fight (not `more`), each item in one fight. Items in no fight get fights from their first topic automatically (ids `t:<topic>`). Keep fight ids stable across versions: a child's won fights are stored by id. |
| `quests` | no | Version 2.0: `[{ "id", "title", "fights": [fight ids], "boss": [ids of more items], "noBoss": true }]`. Quest ids are unique in the pack, without `#`, and not `mehr` (the app's own quest of loose fights). A quest is a few fights (up to 6) with one theme, then its boss (end enemy). The boss fight takes the `boss` items (at most 10 per run) and opens when every fight of the quest is won; it pays 10 coins once. Fewer than 3 boss items: no boss, they join the last fight. Without `quests` the app makes quests of up to 6 fights (a pack with a test ahead: the test's fights first). |
| `coins` | no | Version 2.2: `"fight"` = no coin per question; instead each fight pays **1 coin when every question is right within its time**, once per fight per day (the boss too, plus its 10 coins at the first win). Fights of such a pack never come back as rematches and their questions come in a new order every run. Made for times tables: one fight = one table. The parent page gets a time setting per child for such a pack. |
| `for` | no | Version 2.2: first names of the children the pack is for, e.g. `["Anna"]` or `["Anna", "Ben"]`. Used by the update file (see "Several packs in one file"). |
| `fehlerarten` | no | Mistake types: `[{ "id", "title", "rule", "tests", "examples" }]`. `rule` is one or two German sentences (simple markdown). `tests` = how often this mistake happened in the child's real, corrected tests. `examples` = up to 3 examples, each a string or a `{ "wrong", "right" }` pair. Items point to them with `fehler`. The app shows the child's most frequent mistake types and trains them in "Meine Fehler besiegen". |

## Fields every item can have

| Field | Meaning |
|---|---|
| `id` | Required, unique in the pack. |
| `type` | Required: `vocab`, `typed`, `choice`, `kasus`, `cloze`, `fix`, `sentence`, `dictation`, and from version 2.1 `num`, `order`, `numline`. |
| `topics` | List of topic ids. Drives the topic list, the weak-topic logic and the "📖 Regel" button. |
| `chapter` | List of chapter numbers, e.g. `[12]`. |
| `page` | Book page, shown as "Buch S. 172". |
| `explain` | Shown after the answer (why it is right or wrong). |
| `hint` | Optional "💡 Tipp" button before answering. |
| `note` | Small grey note after the answer, e.g. "Übersetzung ist ein Vorschlag". |
| `weak` | `true` = a known weak spot: introduced first. |
| `source` | `buch`, `test`, `claude` … for the parent only. |
| `more` | `true` = an extra item: one step deeper than the book (transfer to new words, "why?" questions, error hunting). It is not in the normal fights: extra items are the questions of the quest's **boss**. At least 3 per quest (else there is no boss); aim for about 20 % extra items per pack. |
| `time` | Optional: seconds for the coin of this question (5–240), when the app's own estimate is wrong (a long text, a hard calculation). For `vocab` and `sentence` it can be per form, e.g. `{ "typed": 60, "tiles": 40 }` (vocab forms: `mc`, `one`, `all`); a plain number there is a minimum. The parent's time factor applies on top. |
| `level` | Optional (2.13): how hard the question is, 1 to 5. The level sets the coin's worth (1 ¼ · 2 ½ · 3 1 · 4 2 · 5 3 points) and the thinking time the app adds (2, 3, 5, 7, 10 s). It can be per form, e.g. `{ "mc": 1, "one": 2 }`. Without it the app rates the question: by kind and form (a word picked 1, typed 2, all meanings 3; a sentence from tiles 3–4, typed 4–5; a gap text by its gaps), +1 for `more`, +1 for `dir`. Its time is reading (15 letters a second) + typing (2 letters a second) + the thinking time, e.g. 5–10 s for a picked word (with its 4 options), 7–17 s for a typed one. |
| `dir` | Optional: `"de-la"`, `"de-en"` … marks a question where the child writes the foreign language from German. Hidden until the parent switches "German → Latin/English questions" on for that subject and child. Put such items into their own fights (they vanish when the switch is off). |
| `fehler` | List of `fehlerarten` ids this item trains, e.g. `["endung-du"]`. |
| `kind` | Short label shown above the exercise instead of the type name, e.g. `Transfer`, `Warum?`. |

## Item types

### `vocab`: learn a word
`term` (as in the book: `rogare, rogo`), `meanings` (list, the book's wording), optional `gram` (`f`, `Adv.`, `Präp. m. Akk.`), `example` (`{ "la": "…", "de": "…" }`), `hook` (memory aid), `confuse` (ids of look-alike words used as wrong options), `tag`.

The app shows a study card first, then multiple choice, then typing one meaning, and after the 4th repetition all meanings. Brackets in meanings are optional parts: `(vor)bereiten` accepts "bereiten" and "vorbereiten"; `bei (wo?)` accepts "bei". Answers without the article count as right with a note "Artikel mitlernen". Version 2.10: a `vocab` item with `"lang": "en"` is answered in English (only the item's own `lang` counts: a `vocab` item without it is answered in German, also in a Latin or an English pack): "to" in front may be there or not where the meaning starts with "to" (`go` = `to go`), "a", "an", "the" where it does not (`a dog` = `dog`); "to can" for `can` stays wrong, the input says "Bedeutung auf Englisch", wrong choices come only from items answered in the same language, and a 🔊 button reads the answer aloud.

### `typed`: short free answer
`prompt`, `answers` (all accepted answers), optional `context` (shown in a grey box), `lang` (overrides the pack language).

### `choice`: pick one (or several)
`prompt`, `options`, `answer` (index of the right option, from 0), optional `context`, `mark` (a word in `context` to highlight), `grid: true` (2 columns, fixed order, for e.g. 8 person forms), `keepOrder: true`.

Several right options: make `answer` a list of indexes, e.g. `[2, 4]`, and say so in the prompt ("Es können mehrere richtig sein."). The child ticks all and presses "Prüfen". All right and nothing wrong = right. If at most half of the right options are missed or wrong ones ticked, it counts as half right; otherwise wrong. In the fight mode every right tick is still a hit.

### `kasus`: case and number of a word in a sentence
`sentence`, `word` (exactly as in the sentence), `kasus` (`Nominativ`, `Genitiv`, `Dativ`, `Akkusativ`, `Ablativ`, `Vokativ`), `numerus` (`Singular`, `Plural`).

### `cloze`: fill the gaps
`text` with `___` (three underscores) for each gap, `answers` = one list of accepted answers per gap, e.g. `[["nt"], ["t"], ["o"]]`. Optional `prompt`, `context`, `lang`, and `gap_fehler` = one list of `fehlerarten` ids per gap, so the app knows exactly which mistake was made. A line break (`\n`) in `text` starts a new line (good for dialogues).

### `fix`: find the one mistake (Fehlerjagd)
`latin` (or any source sentence), `wrong` (the translation with exactly one mistake, pre-filled for editing), `fixed` (accepted corrected versions). Put the mistake in a word (spelling, ending, word choice, word order). The app ignores punctuation, quotation marks and hyphens when it compares, so an item whose mistake is only one of those is rejected on import.

### `sentence`: translate or write a sentence
`latin` or `from` (the sentence to translate, any language) **or** `prompt` (a writing task), and `answers` (several good versions). Optional `extra` (wrong words added as distractor tiles), `tiles: false` (always typed), `tiles: true` (word tiles for a `prompt` task too), `answer_lang` (`de`/`en`, for the read-aloud button).

New sentences are built from word tiles; from the 2nd repetition they are typed. If a typed answer isn't one of the `answers`, the child compares it with the model answer and grades it (right / one mistake / several mistakes). So give 3–6 natural versions.

### `dictation`: listen and write
`say` (the text the phone reads aloud), `answers`, optional `lang` (default pack language), `strict` (default `true`). Needs a German voice on the phone (Android: Settings → Text-to-speech).

### `num`: type a number (version 2.1)
`prompt`, `answer` (the number as the child should see it: `"−3"`, `"3/4"`, `"−1 3/4"`, `"0,75"`, `"15 %"`), optional `context`, `figure`, `unit` (shown after the field, e.g. `"kg"`; the answer is the number only), `form`, `traps`, `between`.

The app reads the child's number with dot or comma, `−` or `-`, brackets (`(−3)`, `(−3)/4`), `3/4`, `1 3/4` (whole number, space, fraction), `15 %` and `33 1/3 %`, and compares the **value** exactly. Big numbers may be typed `12000`, `12 000` or the German way `12.000` (counted as twelve thousand when that is the answer). In the pack, write decimals with a comma and big numbers with a space: `"3,058"`, `"12 000"` (a single dot like `"12.000"` is rejected as ambiguous). A row of keys under the field gives − / , space and %. `form` says which written form counts as fully right:

| `form` | Fully right | Right value, other form |
|---|---|---|
| `any` (default) | any equal value: 3/4 = 0,75 = 75 % = 6/8 | – |
| `int` | a whole number | half right |
| `dec` | a decimal (or a whole number) | half right |
| `pct` | a percent; the field shows "%" after it, so `"15"` means 15 % | – |
| `frac` | a fully reduced fraction (a whole number may stay whole) | half right ("noch nicht vollständig gekürzt") |
| `improper` | a fully reduced improper fraction | half right |
| `mixed` | a fully reduced mixed number (below 1: a reduced fraction) | half right |
| `exact` | exactly the fraction in `answer` (same numerator and denominator), e.g. "Erweitere 3/4 mit 7" → `21/28` | wrong, with the reason |

`answer` may be a list of equally right answers (also with `exact`, e.g. `["5/4", "1 1/4"]`). `traps`: a list `[{ "answer": "64", "msg": "…", "fehler": ["potenz-minus"] }]` = typical wrong answers with a targeted message and mistake types (`fehler` is a list). Without a matching trap the app still says "Achte auf das Vorzeichen!" when only the sign is wrong, "Achte auf das Prozentzeichen!" when only the % is missing or extra, "Das ist nur der Zähler" when only the numerator of a fraction answer was typed, and points at the place value when only the comma or the zeros are wrong (for answers written as whole numbers or decimals). A mixed number whose fraction part still holds a whole (`2 7/5`) is half right with its own message. `between`: `["1/11", "1/9"]` = any number strictly between the two counts; `answer` is then required as one example. With `form: "pct"` the bounds, like the answer, may be written without "%".

`keys: false` (version 2.2, only with `form: "int"` and answers that are whole numbers from 0 up): the phone's digit pad without the extra key row (− / , ␣ %), for plain whole-number drills such as times tables.

### `order`: put numbers in order (version 2.1)
`seq` = 3–8 numbers **in the right order** (rising or falling), all different in value, optional `prompt`. The default prompt follows the direction of `seq`: "… Beginne mit der kleinsten Zahl." or "… mit der größten Zahl.". Entries the app cannot read as one number (terms like `2³`) need a `prompt` that says the direction. The child taps them in order. Right order = right; one pair of neighbours swapped = half right.

### `numline`: number line (version 2.1)
`min`, `max`, `step` (strings like `"−2"`, `"1/3"`, `"0,1"`; at most 40 steps), `labels` (required: at least two values on different ticks, printed under them: the scale the child reads), `mode`:
- `read`: a red arrow points at `mark`; the child types the value. Give `answer` (= `mark`) and optional `form`, `traps` as for `num`.
- `place`: the child taps the tick of `target` (◀ ▶ move the point one tick). `target` must be on a tick. Write the number in `prompt` ("Tippe auf die Stelle, an der −5/4 liegt.") or ask to work it out ("Berechne … und tippe das Ergebnis an."); only without a `prompt` does the app show "Gesucht: …" itself.

### `figure` (on `num`, `choice` and `typed`, version 2.1)
`{ "kind": "grid", "rows": 3, "cols": 8, "shaded": [0, 5, 9] }` (cells counted row by row from the top left) or `{ "kind": "circle", "parts": 12, "shaded": [0, 1, 2] }` (sectors clockwise from 12 o'clock). For "Welcher Anteil ist gefärbt?" and pictures of Erweitern and Kürzen.

Version 2.2, a Hundertertafel (10 columns): `{ "kind": "hundred", "start": 301, "rows": [3, 5], "show": [331, 335, 341], "mark": 347, "shaded": [] }`. `start` = the number in the top left cell of the whole table, `rows` = [first, last] row to draw, both included (0–9, default [0, 9]; `[3, 5]` draws rows 3, 4 and 5), `show` = the numbers printed (default: all), `hide` = numbers left empty, `mark` = the cell with a yellow "?" (say "das gelbe Feld" in the prompt), `shaded` = light yellow cells. All numbers must be inside the drawn rows.

## Daily recaps (`daily`)
A daily recap is a small pack about what one child did in school on one day in one subject, made from photos of that day's exercise book, worksheet or board. It tests the day's work, so 8–15 items is plenty.

- `id`: `tag-<subject>-<YYYY-MM-DD>` with only a–z, 0–9 and `-`, e.g. `tag-mathe-2026-12-04`, `tag-nut-2026-12-04` (Natur und Technik). Two recaps of the same subject on one day get `-2`, `-3` at the end.
- `subject` is required in practice: it decides the island the recap belongs to (without it, the recap lands on the island "Sonstiges").
- `daily.date` is the school day (a real date, not in the future). `daily.title` is a short German line about the content, e.g. `"Brüche erweitern"`; it is shown in the timeline.
- No `exam`: the app drops it. Use the same item types as any pack.
- 3 or more `more` items in the recap become its boss questions (unless the parent set *Boss questions: Normal*). With fewer, the boss takes extra items of the same subject; if the subject has none, or with *Normal*, the boss repeats the recap's hardest questions. Questions of a recap the child has not seen yet are never the boss of another fight.

In the app each subject is an **island**. Inside the island, the recaps form a timeline by day (newest first). The child plays one recap as one fight. The share of right answers to the recap's own items (boss questions not counted) gives 1–3 stars: 95 % or more 3, 75 % or more 2, else 1. The best run counts. New recap items do not appear in "Heute dran" until the recap has been played; after that they come back for repetition like any item. Recaps from the last 7 days without stars are shown on the home screen.

The parent page can archive recaps older than 60 days: their items and answers are deleted, the timeline keeps date, title and stars.

## Several packs in one file
*Import pack* also takes a list of packs, e.g. all recaps of one day:
- a JSON array `[ {pack}, {pack} ]`, or
- `{ "format": "lernpack-bundle-1", "packs": [ {pack}, {pack} ] }`.

Each pack is checked on its own; the file is refused if any pack has an error or two packs share an `id`. The parent picks the profiles once for all packs in the file.

**The update file** (version 2.2): a bundle in which **every** pack has `for`, e.g. `{ "format": "lernpack-bundle-1", "title": "Lernzeit-Update", "version": "2026-12-06", "packs": [ … ] }`. It holds the current packs of all children, so the parent always imports the same one file on every phone. The app sends each name to the profile of that name on this phone (first name, case ignored; the parent can pick another profile or "not on this phone", and the choice is remembered). Per profile it shows what is new, updated, unchanged, archived, removed or older, imports only new and changed packs (progress is kept) and never deletes anything. Daily recaps the parent archived and packs the parent removed stay away; a tick ("bring back") imports them again. Every file whose packs all carry `for` takes this route, also a single pack: then "bring back" is ticked already. The app remembers the `version` of the update file each pack came from; a file with an older `version` does not overwrite newer packs unless the parent ticks "import anyway". A file in which only some packs have `for` is refused.

## Import checks (version 2.5)

A pack is refused on import (the app lists the reasons) when:
- a text field (`prompt`, `explain`, `hint`, `context`, `title`, a topic `sheet` …) is not text, or a yes/no field (`more`, `weak`, `tiles` …) is not `true`/`false`;
- `answers`, `meanings`, `options` or `fixed` is not a list of texts, or a sentence's `extra` is not a list of texts (`[]` is fine: no extra tiles); a `mark` is not a text or a number;
- `equivalents` is not a list of word groups, or `exam` has an impossible date (`null` or `""` = date open; a daily recap's `exam` is ignored);
- a `fehler`, `gap_fehler` or trap `fehler` id is not in the pack's `fehlerarten`;
- a `vocab` item's `confuse` points to something that is not another `vocab` item;
- the `kasus` word is not in its sentence;
- an id is not text, longer than 100 characters, or `__proto__`, `constructor` or `prototype`;
- the pack has more than 3,000 items or a text longer than 20,000 characters.

A pack already on the phone that is so broken that no screen could use it is set aside at the start (parent page → the child's tab → "Packs and test dates" → "Set aside"). If a screen still cannot be drawn, the app shows a rescue screen instead of a white page: "Zum Start", "Neu laden", the other children's profiles ("Weiter als …"), and behind the parent PIN "Download backup", "Restore backup" and "Set aside" for each pack. A pack set aside there stays away when the same version comes again in the update file; a changed (fixed) version is ticked to come back.

## Sheet markdown
`## Heading`, paragraphs, `**bold**`, `- ` bullet lists, `1. ` numbered lists and `| a | b |` tables. Nothing else (no HTML, no links, no images).

## Minimal example
```json
{
  "format": "lernpack-1",
  "id": "englisch-unit3",
  "title": "Englisch: Unit 3",
  "subject": "Englisch",
  "lang": "en",
  "exam": { "title": "Englisch-Test", "date": null, "chapters": [3], "topics": ["u3-vocab"] },
  "topics": [{ "id": "u3-vocab", "title": "Unit 3 Wörter", "sheet": "## Tipp\nLerne jedes Wort mit einem Beispielsatz." }],
  "items": [
    { "id": "v-library", "type": "vocab", "topics": ["u3-vocab"], "chapter": [3], "term": "library", "meanings": ["die Bücherei", "die Bibliothek"] },
    { "id": "t-1", "type": "typed", "topics": ["u3-vocab"], "prompt": "Auf Englisch: die Bücherei", "answers": ["library", "the library"] },
    { "id": "s-1", "type": "sentence", "topics": ["u3-vocab"], "from": "Ich gehe in die Bücherei.", "answers": ["I go to the library.", "I am going to the library."], "answer_lang": "en" }
  ]
}
```

## Graphics files (`lernzeit-assets-2`)
Optional, for the fights. Three files, imported with *Import pack* like a pack, stored once per device for all profiles (Cache Storage), not per profile: `lernzeit-grafik-1-helden.json` (heroes and helpers), `-2-gegner.json` (bad guys and bosses), `-3-welt.json` (scenes, islands, VS backgrounds, loot, since 2.8 the platformer's tiles, since 2.9 the treasure rooms' floors and walls, since 2.13 picture props). Each part works alone; a missing part means emoji fighters or colour backgrounds. A new version of a part replaces the old one only when all its images are stored (a failed or interrupted import keeps the old one). The version-1 file (`lernzeit-assets-1`) is not used any more.

| Field | Meaning |
|---|---|
| `format` | Always `"lernzeit-assets-2"`. |
| `part` | `helden`, `gegner` or `welt`. |
| `title`, `version` | Shown on the parent page. |
| `fighters` (helden, gegner) | `{ "<id>": { "name", "role": "hero"|"bad"|"boss", "rank" (heroes: 1–21, the order of the hero ladder), "ranged" (shoots every attack from afar), "h", "atlas", "anims": { "<name>": { "fps", "loop", "frames": [[x, y, w, h, ax, ay], …] } }, "portrait", "face" } }`. Frames are rectangles in the atlas image, all facing right; `ax, ay` is the point between the feet. Animations: `idle`, `walk`, `run`, `jump`, `attack1`–`attack3`, `special`, `throw`, `proj` (the projectile), `hurt`, `dizzy`, `ko`, `slide`, `taunt`; missing ones fall back to similar ones. A bad guy or boss needs at least one attack. Ids must stay stable: a child's chosen hero and profile picture are stored by id. |
| `helpers` (helden) | Same shape as fighters, with poses (`idle`, `wave`, `talk`, `think`, `point`, `thumbs`, `cheer`, `sad`) instead of fight animations. |
| `scenes` (welt) | `[{ "id", "letter": "A"–"D", "src", "ground" }]`: 2:1 fight backgrounds; `ground` = height of the feet line (0–1). A quest's last fights use D, C, B (the boss D), the others A. |
| `islands` (welt) | `[{ "id", "src", "w", "h" }]`: pictures for the subject islands. |
| `vs` (welt) | List of image paths: backgrounds of the VS screen before a fight. |
| `loot` (welt) | `{ "heal", "time", "throw", "pokal" }`: image paths for the potions, the throwable and the weekly cup. |
| `tiles` (welt, since 2.8) | `{ "grass"|"sand"|"ice"|"castle": { "atlas", "cell", "cells": [names], "decor": { "tree"|"bush"|"flowers"|"rock": [{ "src", "h" }] } } }`: the platformer's tile looks. `atlas` is one row of `cell`-pixel squares (default 128) named by `cells` in order: the code's tile names (`fillA`, `top`, `topL`, `edgeL`, `slabM`, `su1`, `crate`, `plank`, …), optional `underL`/`underM`/`underR` (hung under platforms) and `gemA`/`gemB`. A name the atlas lacks is drawn by the code; `h` is the decor height in tiles. Each island has a fixed look (Deutsch and Sachkunde grass, Mathe ice, Englisch and Einmaleins sand, Latein castle). Older apps ignore the field. |
| `rooms` (welt, since 2.9) | `{ "grass"|"sand"|"ice"|"castle": { "floor": { "src", "tiles" }, "wall": { "src", "tiles" } } }`: the looks of the treasure rooms (Schatzräume) and the quest map, seen from above. Each picture is one seamless square that repeats over the map; `tiles` says how many map tiles it spans (1–16). The floor fills the floors (squashed: the floor where the question is asked), the wall the wall faces and the back wall there (darkened: the wall tops). A look without both pictures is drawn by the code; the looks per island are those of `tiles`. Older apps ignore the field. |
| `props` (welt, since 2.13) | `{ "wall": [...], "floor": [...], "lauf": [...] }`, each entry `{ "src", "w", "h", "ht", "looks" }`: decoration pictures (transparent background). `wall`: on the wall face above some treasure rooms and quest-map rooms; `floor`: by the room walls (in place of the drawn bones and skulls); `lauf`: by the Lauf path (on extra spots of flat open ground, on the skull and bones spots and on some bushes, flowers and rocks). `w`/`h` are the picture's pixels, `ht` its height in tiles in Lauf (0.4–2.2; in the rooms it sets the size within a tile), `looks` the looks it fits (`grass`, `sand`, `ice`, `castle`; left out: every look). The same picture may be in several lists. Older apps ignore the field. |
| `files` | `{ "<path>": "<base64>" }`: the images (WebP, PNG or JPEG). |

Stock images in such a file usually come with a licence for personal use only: keep the files private, like the packs.
