# Privacy

Ginnel counts how often a link is opened. It does not record who opened it.

## What is stored about visits

For each link and day, Ginnel keeps counters. Opening a link adds one to one of them. A counter has these parts, and each comes from a short list of possible values:

| Part | Example | Possible values |
|---|---|---|
| Day | 2026-12-24 | The day in your time zone, without the time |
| Name | arch | The link's own names |
| Address | QR code | The plain one, or the one inside the QR code |
| Visitor | person | Person, link preview, bot, or a page that a browser loaded in advance |
| Source | youtube | One you added under **Sources**, none, or "unknown". Text that a stranger puts there is not stored |
| Country | TW | Two letters from Cloudflare, or none |
| Device | phone | Phone, tablet, desktop or other |
| **Count** | 17 | How often all of this came together |

**Not stored:** the network (IP) address, the browser's own description, the page someone came from, the time of day, and any number that stands for a person. Ginnel sets no cookies for visitors.

One more counter estimates all requests of a day, to warn you before the [free plan's limit](limits.md#cloudflares-daily-limits).

**On a link that is rarely opened, a count can still describe one visit.** If you gave an address to one person only, "1 click, phone, Taiwan" is about that person.

## Turn it off

Under **Settings → Statistics**, choose **Off**. From then on, nothing about visits to a link is stored. Only the estimate of all requests goes on. Numbers you already have stay, and there is no button that deletes them.

## What others see

- **Cloudflare** answers every visit, so it sees the visitor's network address, as for every website it serves. Its [privacy policy](https://www.cloudflare.com/privacypolicy/) applies. Ginnel's settings keep Cloudflare's log of single requests off for this Worker, because it would contain those addresses.
- **The destination** gets the visit as if someone had followed any link. It also gets campaign values (`utm_…`) from the short address. It gets the other values only if you allowed that for the link, and never the `tag`.
- **Search engines** are asked not to list your short links, unless you allow it under **Settings**.
- **Anyone** can open a short link who knows or guesses its name. Do not use one to hide something.

## What is stored about owners

The history keeps the email address of whoever made each change, with the time. It cannot be changed or deleted, and neither can the notes in it, so **write nothing private into a note**. [Backups](backup.md) contain all of it.

[How Ginnel works](design.md#statistics) explains how the counting is built.
