# What Ginnel is

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="logo-dark.svg">
  <img src="logo.svg" width="180" alt="Ginnel's cat, looking out of a doorway">
</picture>

Ginnel is a link shortener that you run yourself. It turns long addresses into short ones on a domain you own, such as `go.example.com/arch`, and counts how often each one is opened. It runs in your own Cloudflare account, so there is no server to look after.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="link-page-dark.png">
  <img src="link-page-light.png" alt="The page of one link, with its clicks per day, sources, countries and QR code">
</picture>

## What makes it different

- **A printed link keeps working.** You can change where it leads and what it is called. The old name stays, and is never given to another link.
- **Every change is kept.** A link's page shows its earlier names and destinations, with who changed them and when.
- **It does not follow people.** It stores daily totals, not visits. You choose how much it counts, down to nothing. [Privacy](privacy.md) lists everything it stores.

## Is it for you?

| It fits if you | Look for something else if you |
|---|---|
| print links or QR codes and may want to change later where they lead | need roles, or people who may only see some of the links |
| want to know which place brought the clicks | need to know how many different people came |
| are one person, or a few who trust each other. Everyone who can log in can do everything | need an API for your own programs |
| own a domain, or want one for this | cannot use Cloudflare |

Ginnel is young, and few people have used it yet. **Read [Limits and costs](limits.md) before you print anything.**

## Where to start

1. [Install it](setup.md). You need a domain on Cloudflare, and [Node.js](https://nodejs.org) 22.19 or newer and Git on your computer.
2. [Create your first link](first-link.md), with a QR code and a source.
3. [Make a backup](backup.md), and try once to restore it.

If something does not work, see [When something goes wrong](runbook.md).
