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
| `source` | no | Where the material comes from (book, pages). |
| `exam` | no | `{ "title", "date": "YYYY-MM-DD" or null, "chapters": [7, 11], "topics": ["…"] }`. While the test is ahead, items from these chapters or topics come first and the home screen counts down. The parent can set or change the date in the app. |
| `daily` | no | `{ "date": "YYYY-MM-DD", "title": "…" }` makes the pack a **daily recap** (see below). A daily recap has no `exam`. |
| `equivalents` | no | Groups of words that count as the same in German answers, e.g. `[["Julia","Iulia"],["Forum","Marktplatz"]]`. One word per entry. |
| `topics` | no | `[{ "id", "title", "sheet" }]`. `sheet` is a short German rule sheet in simple markdown (see below). Topic ids used by items but missing here are added automatically. |
| `fehlerarten` | no | Mistake types: `[{ "id", "title", "rule", "tests", "examples" }]`. `rule` is one or two German sentences (simple markdown). `tests` = how often this mistake happened in the child's real, corrected tests. `examples` = up to 3 examples, each a string or a `{ "wrong", "right" }` pair. Items point to them with `fehler`. The app shows the child's most frequent mistake types and trains them in "Meine Fehler besiegen". |

## Fields every item can have

| Field | Meaning |
|---|---|
| `id` | Required, unique in the pack. |
| `type` | Required: `vocab`, `typed`, `choice`, `kasus`, `cloze`, `fix`, `sentence`, `dictation`. |
| `topics` | List of topic ids. Drives the topic list, the weak-topic logic and the "📖 Regel" button. |
| `chapter` | List of chapter numbers, e.g. `[12]`. |
| `page` | Book page, shown as "Buch S. 172". |
| `explain` | Shown after the answer (why it is right or wrong). |
| `hint` | Optional "💡 Tipp" button before answering. |
| `note` | Small grey note after the answer, e.g. "Übersetzung ist ein Vorschlag". |
| `weak` | `true` = a known weak spot: introduced first. |
| `source` | `buch`, `test`, `claude` … for the parent only. |
| `more` | `true` = a "Gib mir mehr" item: one step deeper than the book (transfer to new words, "why?" questions, error hunting). It is not part of the daily mix: the child gets it under "Gib mir mehr" and as the boss in the fight mode. Aim for about 20 % extra items per pack. |
| `fehler` | List of `fehlerarten` ids this item trains, e.g. `["endung-du"]`. |
| `kind` | Short label shown above the exercise instead of the type name, e.g. `Transfer`, `Warum?`. |

## Item types

### `vocab`: learn a word
`term` (as in the book: `rogare, rogo`), `meanings` (list, the book's wording), optional `gram` (`f`, `Adv.`, `Präp. m. Akk.`), `example` (`{ "la": "…", "de": "…" }`), `hook` (memory aid), `confuse` (ids of look-alike words used as wrong options), `tag`.

The app shows a study card first, then multiple choice, then typing one meaning, and after the 4th repetition all meanings. Brackets in meanings are optional parts: `(vor)bereiten` accepts "bereiten" and "vorbereiten"; `bei (wo?)` accepts "bei". Answers without the article count as right with a note "Artikel mitlernen".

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

## Graphics file (`lernzeit-assets-1`)
Optional, for the fight mode. Imported with *Import pack* like a pack, but stored once per device for all profiles (Cache Storage), not per profile. Without it the fighters are emoji.

| Field | Meaning |
|---|---|
| `format` | Always `"lernzeit-assets-1"`. |
| `title`, `version` | Shown on the parent page. |
| `fighters` | `{ "<id>": { "name", "ranged", "frames": { "idle", "attack", "special", "hurt", "ko", "portrait", "face" } } }`. Each frame is `{ "src", "w", "h" }`; only `idle` is required. Heroes face right, enemies face left. All fight frames of one fighter use the same scale (a taller frame is shown taller). `portrait` is a larger picture for the hero choice and the boss intro; `face` is a square head crop for the avatar and the health bar (without it the app uses `portrait` or `idle`). `ranged: true` marks a fighter who shoots from where he stands instead of running in. |
| `heroes`, `grunts`, `bosses` | Lists of fighter ids. Hero ids should stay stable, because a child's chosen hero is stored by id. |
| `stages` | `[{ "name", "src" }]`: one background per level, in order (2:1 images, ground at the bottom). |
| `islands` | `[{ "id", "src", "w", "h" }]`: pictures for the subject islands. The app gives each subject one island and keeps it. Without islands it shows emoji. |
| `loot` | `{ "<key>": { "src", "w", "h" } }`: pictures for things a defeated enemy drops and for the bag. Keys the app uses: `heal`, `shield`, `zeit`, `klee`, `kristall`, `stern`, `muenzen`, `pokal`, `boom`, `meteor`. A missing key falls back to an emoji. |
| `ui` | `{ "vs": { "src", "w", "h" } }`: the backdrop of the boss intro (hero face vs. boss face). Without it the boss comes in without the intro. |
| `files` | `{ "<path>": "<base64>" }`: the images (WebP, PNG or JPEG) named in `src`. |

Stock images in such a file usually come with a licence for personal use only: keep the file private, like the packs.
