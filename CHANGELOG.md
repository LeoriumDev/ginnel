# Changelog

The form follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). [COMPATIBILITY.md](COMPATIBILITY.md) explains the version numbers.

## 0.3.1 - 2026-12-29

### Changed

- Any image can be put in the middle of the QR codes, but do not use one that looks like a QR code. The check before saving refused many ordinary logos, although scanning programs can read codes with them. Colors are still checked

### Fixed

- Saving a QR design with an image needs far less computing time, which Cloudflare's free plan limits

## 0.3.0 - 2026-12-29

### Added

- QR codes in your own two colors, with an image in the middle. Ginnel refuses a design that phones could have trouble reading. Codes that are already printed keep working
- The admin pages in Traditional Chinese. They follow the browser, or the new setting **Language**. The pages that visitors see are still English
- The level **Full** under **Settings → Statistics**. It counts the time of day, system, browser and referring site of each link's clicks. It is off until you choose it. It writes two database rows per click instead of one, so on the free plan, counting stops at about 40,000 requests a day instead of 80,000. The links go on working
- `npm run export` writes these details as a third file, and backups contain them together with the QR design
- A README in Traditional Chinese
- Documentation pages for the first link, updating, backup and restore, removing, and privacy, and [a website](https://ginnel.leorium.com) made from all pages in `docs/`

### Changed

- The warning about the free plan's daily limit also looks at written rows
- **Updating** adds two empty tables and turns nothing on. Links, clicks and settings stay as they are

### Fixed

- On narrow phones, the button that copies a link stays beside its name, and names have more room
- A request with an extremely long browser text is no longer answered late

## 0.2.0 - 2026-12-29

### Added

- A link's clicks can be shown between any two days, by day, week or month, and only for one source, country or device
- A setting allows search engines to list your short links. As before, they are asked not to
- Links can be put into collections, one at a time or many at once, and the list can show one collection
- `npm run setup` guides through the whole installation, can be stopped at any time, and notices a login page that is set up wrongly. On a finished installation it still only updates the tables
- `npm run setup -- --check` looks at a finished installation and changes nothing
- `npm run import -- <file>` adds links from a CSV or JSON file of another tool. It shows what it would add and names every line that cannot be added, before it saves anything
- `npm run export` writes all links and all click counts as CSV
- `npm run update` makes a backup, gets the newest version, and names the way back if something fails

### Changed

- Opening the list of links reads far fewer database rows: with 2,000 links about 2,050 instead of 6,000. In return, creating a link writes 8 rows instead of 5, and changing one 6 instead of 3
- **Updating** writes about three rows per link, once, which counts towards the free plan's daily limit of 100,000. With more than 20,000 links, `npm run setup` and `npm run update` stop before that unless `--paid` is given

## 0.1.0 - 2026-12-29

### Added

- Links with chosen or random names, folders, edit, rename, delete, block, search and bulk actions, and a complete history
- Clicks per day by country, device, source and address type, with bots and link previews apart
- QR codes as SVG and PNG
- Login through Cloudflare Access, and a button to log out
- Dark, with a button to switch to light
- Commands for backup, restore and comparison
- `/_/health` for monitoring

### Fixed

- Opening the page of a busy link could use up the free plan's daily database limit, which stops every link until midnight UTC. Chrome loaded all of its statistics in advance
- After the login ended, Chrome did nothing when a form was sent. The page now says so and keeps what was typed
- An address longer than 4,096 characters was cut off when it was pasted, and the link then led somewhere else. It is refused now, like a name, note or source that is too long
- Sending the form for a random name again, after the link was edited, could create a second link
- The search finds links by `/name` and by their whole short address, and destinations with letters such as é or 中 (in a hostname, only by the whole part between two dots). Long texts are searched for as well
- The numbers on the tabs of the list read half as many database rows
- A page that the browser prepared a while ago is loaded again, so the "Deleted" and "Blocked" tabs show what another tab changed
- After a typing mistake in the time zone, the form keeps the other settings as they were chosen
- The best day shows its year if it was not this year
- A QR code downloads as its page shows it, also if another tab renamed the link in the meantime
- The average per day no longer counts days before the link existed
- `?tag=` counts correctly if a chat app added punctuation to the address, or if it is written in capital letters. An invisible character after a name no longer breaks the link
- The page of a link could show a state that did not match its history, if another tab changed it at that moment
- After a conflict, the page also repeats the choice about values after "?"
- Restoring into a new database where a source was already added no longer says that the data differs
- Restoring notices every missing table, not only those for links
- `npm run compare` notices an old change that was altered
- Restoring accepts a file whose changes are in another order, and reads far fewer rows for a link with many names
- On small phones, the tabs fit with thousands of links
