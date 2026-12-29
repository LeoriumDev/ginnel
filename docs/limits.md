# Limits and costs

Ginnel runs on Cloudflare's free plan. This page lists what that plan allows, and what Ginnel cannot do.

## Cloudflare's daily limits

The free plan sets these limits for your **whole Cloudflare account**, not only for Ginnel. They start again at midnight UTC.

| Per day | Free plan | What uses it |
|---|---|---|
| Requests | 100,000 | Every opened link and every admin page |
| Database rows read | 5 million | Mostly the statistics and the list of links on the admin page |
| Database rows written | 100,000 | One per counted click, or two with the level Full. About 8 per new link |

**When one of them is used up, all links stop until midnight UTC.** To keep that from happening:

- The admin page estimates Ginnel's own requests and written rows, and warns at half of the limit.
- Clicks are no longer counted once Ginnel has written about 80,000 rows, so that counting does not stop the links:

| Level under **Settings** | Rows per click | Counting stops at about |
|---|---|---|
| Basic | 1 | 80,000 requests a day |
| Full | 2 | 40,000 requests a day |

If you change the level during a day, the limit is somewhere between the two. The settings page says where.

The [Workers Paid plan](https://developers.cloudflare.com/workers/platform/pricing/) has no daily limits. If you have it, choose it under **Settings** on the admin page.

## Known limits

| Limit | Why |
|---|---|
| Links stop when Cloudflare's database is unavailable. Visitors then see "Try again in a moment" | A second copy could show old addresses, or bring back a blocked link |
| On the free plan, an admin page can rarely show Cloudflare's error 1102 | The plan allows 10 ms of computing per request. A redirect needs about 2 ms, but an admin page sometimes needs more, mostly the first time it is opened. Reload the page. Links are not affected |
| On the free plan, saving a QR design with an image can fail with error 1102 too | Reading the test codes takes several times the 10 ms. Cloudflare allows that now and then, but not always. Nothing is saved then. Wait a moment and try again, or use only colors, which need no test codes |
| A backup has to fit into memory: about two million click counters | A very large installation needs [Cloudflare's own export](https://developers.cloudflare.com/d1/best-practices/import-export-data/) |
| About a third of ordinary app icons cannot be used inside QR codes | Most of them have a ring, which scanners confuse with the corners of a code. Use an icon without one, or only colors |
| Only clicks are counted, not visitors | Counting people needs data about each visit, which this version does not store |
| With the level Full, a stranger can put invented sites into your statistics, and with many of them hide the real ones of that day | A browser can claim any site. A day's list has room for about 40 sites with very long names, or 100 with ordinary ones. Further ones are counted as "Not recognized" |
| Many iPads count as macOS, and Brave and some other browsers as Chrome | That is what they say about themselves |
| Hours, systems, browsers and referring sites cannot be filtered or combined, and are shown for at most 366 days at once | Combined, they would describe [single visits](privacy.md#the-level-full) |
| Bots that pretend to be a person count as people | No shortener can tell them apart for certain |
| Visitors see the pages for missing, blocked and busy links in English only | The admin pages are in English and Traditional Chinese. More languages, also for visitors, are planned for 0.7 |
| No API and no teams | The API is planned for 0.5, teams for after 1.0.0. See the [roadmap](../ROADMAP.md) |
