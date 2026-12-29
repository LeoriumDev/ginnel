<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-dark.svg">
  <img src="docs/logo.svg" width="220" alt="Ginnel">
</picture>

**The link shortener that keeps your printed links working.**

Your own domain, your own Cloudflare account, no server to run.

[![Release](https://img.shields.io/github/v/release/LeoriumDev/ginnel)](https://github.com/LeoriumDev/ginnel/releases) [![Check](https://github.com/LeoriumDev/ginnel/actions/workflows/check.yml/badge.svg?branch=main)](https://github.com/LeoriumDev/ginnel/actions/workflows/check.yml) [![License: MIT](https://img.shields.io/github/license/LeoriumDev/ginnel)](LICENSE)

[Install](docs/setup.md) · [Documentation](https://ginnel.leorium.com) · [Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md)

English · [正體中文](README.zh-TW.md)

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/link-page-dark.png">
  <img src="docs/link-page-light.png" alt="The page of one link, with its clicks per day, sources, countries and QR code">
</picture>

Ginnel turns long addresses into short ones on a domain you own, such as `go.example.com/arch`. It shows how often each link is used, without following the people who use it. A *ginnel* is a narrow passage between houses: a short way to somewhere else.

> [!NOTE]
> Ginnel is young. Links, history and backups are tested thoroughly, but few people have used it yet. On Cloudflare's free plan, all links pause until midnight UTC if a daily limit is used up. Read the [limits](docs/limits.md) before you print anything.

## Why Ginnel

- **A printed link never breaks.** Rename a link and its old names keep working. A name is never given to another link, not even after you delete the first one.
- **Nothing is lost.** Every change to a link's name, destination, note or state is kept, with who made it and when. The database itself refuses such a change without a history entry.
- **Private by design.** No IP addresses, no cookies and no record of single visits. Only daily totals are stored, and you choose how detailed they are.
- **Free to run.** One small Worker and one D1 database, on Cloudflare's free plan.

## Features

**Links**

- Names you choose, such as `/arch` or `/docs/setup`, or random ones
- Collections, notes, search, and changes to many links at once
- Import from the CSV or JSON file of another shortener, and export as CSV
- Blocking of dangerous links, which works from the next visit

**QR codes**

- SVG for print and PNG for screens
- Your own colors, and an image in the middle. Ginnel refuses a design that phones could have trouble reading
- Visits through a code are counted separately

**Statistics**

- Clicks by day, week or month, between any two days
- By country, kind of device and source, such as YouTube or a newsletter
- By time of day, system, browser and referring site, if you choose the level **Full**
- Bots and link previews are shown apart from people

**Operation**

- Admin pages in English and Traditional Chinese
- Guided setup that checks each step
- Updates with one command, which makes a backup first
- Restore with a check of its own result
- Login through [Cloudflare Access](https://developers.cloudflare.com/cloudflare-one/), checked a second time by Ginnel

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/links-dark.png">
  <img src="docs/links-light.png" alt="The list of links, with their collections, notes and clicks of the last 7 days">
</picture>

With the level **Full**, a link's page also shows this:

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/details-dark.png">
  <img src="docs/details-light.png" width="600" alt="Clicks by time of day, system, browser and referring site">
</picture>

## Try it

You need [Node.js](https://nodejs.org) 22.19 or newer. This runs on your own computer, without a Cloudflare account:

```bash
git clone https://github.com/LeoriumDev/ginnel.git
cd ginnel
npm ci
npm run dev
```

Then open <http://admin.localhost:8787>.

## Install

You need a domain on Cloudflare, and a free [Zero Trust](https://developers.cloudflare.com/cloudflare-one/) team for the login page. Cloudflare asks for a way to pay when you create the team, also for its free plan. In the same folder:

```bash
npx wrangler login
npm run setup
```

The setup asks for your addresses, creates the database, explains the login page, and checks the result. You can stop it at any time and continue later. The [setup guide](docs/setup.md) describes every step.

To update later, run `npm run update`.

## Documentation

All pages are also at [ginnel.leorium.com](https://ginnel.leorium.com), with a search.

| Page | What it covers |
|---|---|
| [Setup](docs/setup.md) | Install, and bring your links along |
| [Your first link](docs/first-link.md) | Create it, count it, print it, change it |
| [Update](docs/update.md), [back up and restore](docs/backup.md), [remove](docs/remove.md) | Looking after an installation |
| [Limits and costs](docs/limits.md) | What the free plan allows, and what Ginnel cannot do |
| [Privacy](docs/privacy.md) | Everything that is stored, and what is not |
| [When something goes wrong](docs/runbook.md) | Links that do not work, going back to an old version |
| [How it works](docs/design.md) | The design, its promises, and how each one is tested |
| [Compatibility](COMPATIBILITY.md) | What a new version may and may not change |
| [Features](FEATURES.md) and [roadmap](ROADMAP.md) | What is planned, and in which order |

## Contributing

Bug reports and small fixes are welcome. For a new feature, please [open an issue](https://github.com/LeoriumDev/ginnel/issues) first. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to run the checks. If you need help, see [SUPPORT.md](SUPPORT.md). Please report security problems [privately](SECURITY.md).

## License

[MIT](LICENSE)
