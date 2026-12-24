<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-white.svg">
    <img src="docs/logo.svg" width="260" alt="Ginnel">
  </picture>
</h1>

A link shortener on your own domain, running entirely in your own Cloudflare account. A ginnel is a narrow passage between houses: a short way to somewhere else.

> **Early version.** Links, history and backups are tested hard, but few people have used it yet. See the [known limits](#known-limits) before you print anything.

![The page of one link, with its clicks per day, sources, countries and QR code](docs/link-page.png)

## What it does

- Short links with names you choose, such as `/arch` or `/docs/setup`, or random ones.
- **Printed links stay yours.** A renamed link keeps its old names. A name is never given to a second link.
- **Every change is kept**: who changed what, and when. The database itself refuses changes without a history entry.
- QR codes as SVG and PNG. Visits through a code are counted separately.
- Clicks per day, country, kind of device and source, without storing IP addresses, cookies or single visits. Bots and link previews are shown apart.
- A backup command, and a restore command that checks its own result.
- Runs on Cloudflare's free plan.

## What you need

- A domain on Cloudflare, and a free [Zero Trust](https://developers.cloudflare.com/cloudflare-one/) team for the login page
- [Node.js](https://nodejs.org) 22.19 or newer

[docs/setup.md](docs/setup.md) takes you through the installation. To try it on your own computer first, without an account:

```bash
npm ci && npm run dev
```

Then open <http://admin.localhost:8787>.

## Known limits

| Limit | Why |
|---|---|
| Links stop when Cloudflare's database is unavailable. Visitors then see "Try again in a moment" | A second copy could show old addresses, or bring back a blocked link |
| On the free plan, **all links stop when a daily limit of your Cloudflare account is used up**, until midnight UTC: 100,000 requests, 5 million database rows read or 100,000 rows written | Cloudflare's rules, shared with everything else in the account. The admin page estimates Ginnel's own requests and warns at half. Clicks are no longer counted from about 80,000 requests, so that counting does not stop the links. The paid plan has no daily limits |
| On the free plan, an admin page can rarely show Cloudflare's error 1102 | The plan allows 10 ms of computing per request. A redirect needs about 2 ms, but an admin page sometimes needs more, mostly the first time it is opened. Cloudflare allowed this in every test. If it happens, reload the page; links are not affected |
| A backup has to fit into memory: about two million click counters | A very large installation needs [Cloudflare's own export](https://developers.cloudflare.com/d1/best-practices/import-export-data/) |
| Visitors are not counted, only clicks | Counting people needs data about each visit, which this version does not store |
| Bots that pretend to be a person count as people | No shortener can tell them apart for certain |
| No API, no teams, English only | See the [roadmap](ROADMAP.md) |

## More

[Setup](docs/setup.md) · [When something goes wrong](docs/runbook.md) · [How it works](docs/design.md) · [Compatibility](COMPATIBILITY.md) · [Roadmap](ROADMAP.md) · [Contributing](CONTRIBUTING.md) · [Security](SECURITY.md)

MIT license.
