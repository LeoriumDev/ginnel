# Privacy

Ginnel counts how often a link is opened. It does not record who opened it.

## What is stored about visits

Under **Settings → Statistics** you choose one of three levels. A new installation starts with **Basic**.

| Level | What it stores |
|---|---|
| Off | Nothing about visits to a link |
| Basic | The counters below |
| Full | The same, and [four more lists of numbers](#the-level-full) |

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

**Never stored, at any level:** the network (IP) address, the browser's own description, the address of the page someone came from, the exact time, and any number that stands for a person. Ginnel sets no cookies for visitors.

One more counter estimates all requests of a day, to warn you before the [free plan's limit](limits.md#cloudflares-daily-limits).

### The level "Full"

For each link and day, it also counts these four, only for people:

| Part | Example | Possible values |
|---|---|---|
| Hour | 14 | 00 to 23, in your time zone |
| System | iOS | Windows, macOS, iOS, Android, ChromeOS, Linux or other, without a version |
| Browser | Safari | Chrome, Safari, Edge, Firefox, Opera, Samsung Internet, inside an app, or other, without a version |
| Referring site | youtube.com | The hostname of the website with the link, if the browser names it. Never the rest of its address |

Each of the four is added up on its own. The database knows that 3 clicks came between 14:00 and 15:00 and that 2 came from an iPhone, but not whether they are the same ones. That is why a link's page hides them while you filter by country, source or device.

**The referring site is the only text from outside.** A browser can claim any site, so a stranger can put the name of one into your statistics. It has to look like an ordinary hostname of at most 60 characters. Anything else is stored as "not recognized". So is every further site once a day already names very many. The admin page shows these names as text, never as links.

### On a link that is rarely opened

**A count can still describe one visit.** If a link is opened once on a day, all numbers of that day are about that visit. With Basic they say, for example, "phone, Taiwan". With Full they add "between 14:00 and 15:00, iOS, Safari, youtube.com". If you gave the address to one person only, that is about this person.

## Turn it off

Under **Settings → Statistics**, choose **Off**, or **Basic** to stop only the four lists. With **Off**, nothing about visits to a link is stored from then on. Only the estimate of all requests goes on. Numbers you already have stay, and there is no button that deletes them.

## What others see

- **Cloudflare** answers every visit, so it sees the visitor's network address, as for every website it serves. Its [privacy policy](https://www.cloudflare.com/privacypolicy/) applies. Ginnel's settings keep Cloudflare's log of single requests off for this Worker, because it would contain those addresses.
- **The destination** gets the visit as if someone had followed any link. It also gets campaign values (`utm_…`) from the short address. It gets the other values only if you allowed that for the link, and never the `tag`.
- **Search engines** are asked not to list your short links, unless you allow it under **Settings**.
- **Anyone** can open a short link who knows or guesses its name. Do not use one to hide something.

## What is stored about owners

The history keeps the email address of whoever made each change, with the time. It cannot be changed or deleted, and neither can the notes in it, so **write nothing private into a note**. [Backups](backup.md) contain all of it.

[How Ginnel works](design.md#statistics) explains how the counting is built.
