# How Ginnel works

One small program (a Cloudflare Worker) and one database (D1). Nothing else.

```
visitor ──▶ go.example.com ──────────────▶ Worker ──▶ D1 ──▶ 302 to the destination
                                              └─ nobody waits for it: add 1 to a counter
owner ────▶ admin.example.com ─▶ Access ─▶ Worker (checks the login again) ──▶ D1
```

## What must never break

| Promise | How it is kept | Where it is tested |
|---|---|---|
| A name never leads to someone else's link | `names` has one row per name, forever. The database refuses to change or delete it | `test/worker/database.test.ts` |
| No change without history | Code only writes to `changes`. Triggers copy each change into `links` and refuse every other write | `database.test.ts` |
| An old browser tab cannot overwrite a newer change to a link | Every edit names the change it was based on | `admin.test.ts`, `test/browser/` |
| "Saved" is only shown when it is saved | After an error, the program asks the database whether the change arrived | `admin.test.ts` |
| A broken database never looks like "link does not exist" | 503 with "try again", never 404 | `redirect.test.ts` |
| Counting cannot make a redirect fail | It happens after the link was looked up, nobody waits for it, and its errors are only logged. Near the free plan's limit it stops. A very busy database can still get slower through it | `redirect.test.ts` |
| Strangers cannot open the admin page | Access, and a second check in the code. Anything unclear is refused | `access.test.ts` |
| Nothing about a single visit is stored | There is no table for it, only counts per day. Everything a visitor sends becomes one of a few fixed words. The one exception is the hostname of the referring site, and only with the level Full | `redirect.test.ts`, `details.test.ts` |
| A backup can really be restored | The restore reads everything back, compares it, and checks that every link and name matches its history | `test/unit/backup.test.ts` |
| A saved QR design can be scanned | The two colors need enough contrast, or nothing is saved. An image covers so little that the code can repair what is hidden. Its look is not checked | `test/unit/design.test.ts`, `qr-page.test.ts` |
| Old links and old backups work with new versions | Files in `test/compatibility/` that are never edited | `compatibility.test.ts` |

## Links

**A change is an insert.** Creating, editing, renaming, deleting and blocking all add one row to `changes`. Triggers then update `links` (the current state) and `names`. The rules therefore hold for every program that writes to the database, also for someone typing SQL by hand. `RAISE(ABORT)` is used because `INSERT OR REPLACE` and `INSERT OR IGNORE` can silence ordinary constraints.

**Changes have random IDs, made before sending.** Sending the same form twice has one effect. An edit names the previous change by that ID. A plain version number could match again after a restored backup; a random ID cannot.

**Names** are `a-z`, `0-9` and `-`, with `/` for folders, at most 100 characters. Capital letters, a slash at the end and punctuation that a chat app added do not matter. System pages live under `/_/`, which no name can use, so a new version never takes a name away. Only `q` and `cdn-cgi` are reserved besides.

**Redirects** answer 302 with `no-store`, so every edit or block works on the next visit. A deleted link answers 404 like one that never existed, and a blocked one 410.

**Values after "?"**: only `utm_…` reach the destination, unless the owner allows all for a link. A visitor can never replace a value the owner set. Otherwise `/video?v=other` would show a stranger's video under the owner's name. This is checked for the ways common servers read such values, including PHP's. With "all" allowed, no check can cover every server. The saved address is never rewritten, because one changed character breaks signed addresses. It is saved the way a browser would send it: `/a/../b` becomes `/b`, and `'` in a value becomes `%27`.

**Collections** are kept apart from `changes`, because they do not change where a link leads. A redirect never reads them, and an older version of Ginnel works without knowing them.

## QR codes

All codes share one design: two colors and an image, in one row of `qr_design`. It only changes how a code looks, never the address inside, so printed codes keep working.

- **Scanning comes first.** The contrast is at least 7:1, dark on light. The image covers at most a quarter of the width, and the code can repair what is hidden. So any image is accepted. Tests put logos, photos, noise and rings there, and at least one of three scanning programs reads the address of each. The [exception](limits.md) is an image that looks like a QR code.
- **The image** is made small by the browser and checked again by the Worker, which keeps only its size and pixels. It takes no SVG.
- **A PNG with the image** is drawn by the browser, because that takes more computing time than the free plan allows. Without JavaScript, a PNG has only the colors. The SVG is always complete.

## Statistics

One counter per link, day, name, address type, kind of visitor, source, country and device. A click adds one to it: one written row, on a free plan with 100,000 a day. [Privacy](privacy.md) lists every value.

- **Kinds:** person, link preview, bot, page loaded in advance. Only people count as clicks. The others are shown below the numbers.
- **Sources** must be registered by the owner. Unknown ones are counted together, so a stranger cannot write text, or somebody's personal data, into the database.
- **The level Full** adds one row per link and day in `details`, with the hours, systems, browsers and referring sites as JSON. That is a second written row per click. More columns in the first table would need only one, but then most rows would hold a single click with all its values: a log of visits. The price is that these numbers cannot be combined with each other or with a filter.
- **Referring sites** are the only text from outside. Only an ordinary hostname is kept, and a day's row stops taking new ones at 3,000 characters. The page shows them as text, never as a link.
- **In the settings**, Full is stored as `basic` with a second key, `details`. Version 0.2 reads any level it does not know as "off", so after a rollback it would stop counting.
- **Days and hours** follow the owner's time zone when the click happens. Changing it later does not move old clicks.
- **Days, filters and units** are calculated when the page is opened. Browsers never load these pages in advance, because each one reads many rows, and those count towards the daily limit.

## Login

Cloudflare Access shows the login page. The program checks the signed proof again: signature, team, application, expiry, kind of login, and that the address is in `OWNER_EMAILS`. This covers an Access rule that is missing or too generous. Forms are only accepted if the browser says they came from the admin address, so another website cannot press the buttons. **Log out** ends the login at Cloudflare, which covers every application of the same Zero Trust team.

## Languages

Every word on the admin pages is in one file per language, in `src/admin/texts/`. The setting **Language** decides, or else the browser. Each language has the same type as English, so a missing text does not compile. A test opens every page with marks in place of the texts, and finds words that somebody wrote directly into a page.

## What was left out, and why

| Idea | Why not |
|---|---|
| A fast copy of all links in KV | A second truth. It could bring back a blocked link, and it needs a repair job. The database answers fast enough |
| Cloudflare Analytics Engine | It estimates from samples when busy, and keeps data for three months only. Counting in the database is exact and simpler |
| Counting visitors | Needs a mark per person. Planned for 0.7, as an option |
| Deleting for good | A freed name could later lead a printed code to a stranger's page |
| A QR design for each link | More to check and to keep the same. One for all links can be extended later |
| Permanent redirects (301) | Browsers keep them, so an edit would not reach everyone |

## Checks

`npm run check` runs formatting, the linter with type information, four type checks, a search for unused code, and all tests. Tests run in Cloudflare's own runtime with a real database, not with stand-ins. Some build random inputs or random orders of actions. `npm run test:browser` clicks through the real pages on a wide screen, a 320 pixel phone, in light mode and without JavaScript, and checks accessibility. `npm run test:mutation` damages the logic for names, addresses, visitors and days on purpose and fails if too few tests notice. It does not cover the pages: their tests read each page's HTML and can only use the fields and buttons that are really on it.

`src/redirect`, `src/clicks` and `src/links` may not import anything from the admin pages. The linter enforces it.
