# Features

A self-hosted link shortener that runs entirely on Cloudflare. This is the plan, not a list of what works today.

Compared with [Sink](https://github.com/miantiao-me/Sink), [Shlink](https://github.com/shlinkio/shlink), [YOURLS](https://github.com/YOURLS/YOURLS) and [Kutt](https://github.com/thedevs-network/kutt), and with the public pages of Bitly, Dub, Short.io and Rebrandly, in December 2026. "New" means we didn't find it in any of them.

| Stage | Goal |
|---|---|
| 1 | A complete shortener with QR codes and statistics |
| 2 | Safety, backups, developer tools |
| 3 | Teams, rules, advanced redirects |
| 4 | Extensions and apps |

## Links

| # | Feature | Stage | Found in |
|---|---|---|---|
| 1 | Custom and random names with a chosen length; any letter case and a trailing slash work | 1 | Sink, Shlink, Kutt |
| 2 | Names with folders, such as `/docs/setup` | 1 | Shlink |
| 3 | Optional case-sensitive names | 3 | Sink, Shlink |
| 4 | Edit, delete, restore, search, sort, filter and bulk actions | 1 | most |
| 5 | Tags, and page titles fetched automatically | 2 | Sink, Shlink |
| 6 | Notes, and collections: group the links of one campaign, event, course or video | 1 | Dub (folders) |
| 7 | Several names for one link, each with its own count | 2 | new |
| 8 | Offer the existing link when the same destination is added again | 2 | Shlink, YOURLS |
| 9 | Start and end dates, with automatic clean-up | 2 | Sink, Shlink, Kutt |
| 10 | Stop after a number of clicks | 2 | Shlink |
| 11 | Undo for edits, from the history kept since stage 1 | 2 | new |
| 12 | Preview page that shows the destination before going there | 2 | TinyURL (not checked) |
| 13 | Creating many links at once from a CSV, with their QR codes as one download | 2 | Bitly |
| 14 | Several domains, each with its own home and not-found page | 3 | Sink, Shlink, Kutt |
| 15 | Passwords | 3 | Sink, Kutt |

## Redirects

| # | Feature | Stage | Found in |
|---|---|---|---|
| 16 | Choice of redirect type and caching, temporary by default | 2 | Sink, Shlink |
| 17 | Passing `?…` values on to the destination | 1 | Sink, Shlink |
| 18 | Custom social preview, with image upload and a live preview while editing | 2 | Sink, extended |
| 19 | Passing extra path parts on to the destination | 3 | Shlink |
| 20 | Rules by country, city, language, device, browser, `?…` value or date | 3 | Shlink, partly Sink |
| 21 | Splitting visitors between destinations (A/B test) | 3 | Dub |
| 22 | Links that open a page inside a phone app | 3 | Short.io, Bitly |
| 23 | Showing the destination in a frame (off by default) | 3 | Sink |
| 24 | Serving the destination's content directly (off by default) | 3 | Sink |

## QR codes

| # | Feature | Stage | Found in |
|---|---|---|---|
| 25 | PNG and SVG download | 1 | Sink (PNG) |
| 26 | Colors, with a check that they still scan, and any image in the center | 1 | Sink, extended |
| 27 | Scans counted separately from clicks | 1 | Bitly |

## Statistics

| # | Feature | Stage | Found in |
|---|---|---|---|
| 28 | Clicks and referring sites; number of visitors follows in stage 2 | 1 | most |
| 29 | Trends by hour, day, week and month | 1 | Sink, Shlink, YOURLS |
| 30 | Country; region, city and map follow in stage 2 | 1 | Sink, Shlink |
| 31 | Device, system and browser; language follows in stage 2 | 1 | Sink |
| 32 | Source tags (`?tag=discord`) and standard UTM values | 1 | Sink (UTM) |
| 33 | Filters and date ranges | 1 | Sink |
| 34 | People, bots and likely link previews shown separately | 1 | new |
| 35 | Daily totals kept for good | 1 | Shlink, YOURLS |
| 36 | Heatmap by weekday and hour | 2 | Sink |
| 37 | Comparing links or collections 1, 7 and 28 days after their start | 2 | new |
| 38 | Campaign link builder with saved templates | 2 | Sink, extended |
| 39 | Visits to addresses that don't exist | 2 | Shlink |
| 40 | Live view with a click log and globe | 3 | Sink |
| 41 | Results after the click, such as sign-ups or sales (off by default) | 3 | Dub, Rebrandly |
| 42 | Optional public statistics page | 3 | new |

## Privacy and safety

| # | Feature | Stage | Found in |
|---|---|---|---|
| 43 | The project stores no IP addresses and sets no visitor cookies | 1 | new |
| 44 | Tracking levels: full, basic or off | 1 | Shlink |
| 45 | Control over search engines | 1 | Shlink |
| 46 | Chosen storage time, and deleting statistics | 2 | Shlink, extended |
| 47 | Automatic check for dangerous sites, with a warning page | 2 | Sink |
| 48 | Automatic health checks for destinations, with alerts | 2 | Sink, extended |
| 49 | Rate limits | 2 | Kutt |
| 50 | Reporting a link, and blocking links, users and domains | 3 | Kutt |

## Data

| # | Feature | Stage | Found in |
|---|---|---|---|
| 51 | CSV and JSON export of links and statistics | 1 | Sink |
| 52 | CSV and JSON import, with a preview and error report | 1 | Sink, Shlink |
| 53 | Daily and manual backups, with one-click restore | 2 | Sink, extended |
| 54 | Direct import from Sink, Shlink, YOURLS, Kutt and Bitly | 3 | Shlink, extended |

## People

| # | Feature | Stage | Found in |
|---|---|---|---|
| 55 | Login through Cloudflare Access | 1 | Sink |
| 56 | Teams with admin, editor and viewer roles | 3 | Sink, Kutt, extended |
| 57 | Activity log of who changed what | 3 | Rebrandly |
| 58 | Optional public sign-up (off by default) | 3 | Kutt |

## AI and developers

| # | Feature | Stage | Found in |
|---|---|---|---|
| 59 | API with documentation and limited, revocable keys | 2 | Sink, Shlink, Kutt |
| 60 | "Copy page for AI" button and a plain-text version of the docs | 2 | Dub's docs |
| 61 | Command line tool | 2 | Shlink |
| 62 | MCP server, so AI tools can manage links | 2 | Sink |
| 63 | AI skill | 2 | Sink |
| 64 | Service status address for monitoring | 1 | Shlink |
| 65 | AI suggestions for names and previews | 3 | Sink |
| 66 | Signed webhooks | 3 | Sink |
| 67 | Click goals and weekly reports | 3 | Bitly (weekly) |
| 68 | Plugins | 4 | YOURLS |
| 69 | Sending visits to Matomo | 4 | Shlink |

## Apps

| # | Feature | Stage | Found in |
|---|---|---|---|
| 70 | Bookmark button that shortens the current page | 2 | YOURLS |
| 71 | Admin page that installs on a phone like an app | 2 | Shlink |
| 72 | Browser extension | 4 | Sink, Kutt |
| 73 | iPhone and Android app | 4 | Sink |
| 74 | Launcher and shortcut integrations | 4 | Sink, Shlink |

## Setup and look

| # | Feature | Stage | Found in |
|---|---|---|---|
| 75 | Guided setup that checks each step before it deploys | 1 | new |
| 76 | English and Traditional Chinese, ready for more languages | 1 | Sink, YOURLS |
| 77 | Light and dark, keyboard and screen reader support | 1 | basic requirement |
| 78 | "Deploy to Cloudflare" button | 2 | new |
| 79 | One-command updates with an automatic backup first | 2 | new |
| 80 | Demo mode | 2 | Sink |
| 81 | Nine or more further languages | 2 | Sink |
| 82 | Own name, logo, colors and pages | 3 | Kutt |
| 83 | Public page that shows a collection's links | 3 | Bitly, Rebrandly |

## Left out on purpose

- **Tracking whether someone opened an email** (Shlink has it): it watches people without their knowledge.
- **Advertising pixels** (Rebrandly has them): they let ad companies follow visitors.
- **Selling domains, paying partners, posting to social media**: these are separate products.
- **Copying code from Sink**: its AGPL license would then apply to this project.
