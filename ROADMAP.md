# Ginnel roadmap

What each version contains, what it must pass, and what we promise not to break. [FEATURES.md](FEATURES.md) describes the numbered features. There are no dates: a version is released when its list is done.

| Version | Goal | Where |
|---|---|---|
| 0.1 | A small shortener that works, used on one real domain first | GitHub, marked "early" |
| 0.2 | Other people can install it | GitHub, first version we tell people about |
| 0.3 to 0.7 | The rest of stage 1, safety, developer tools, daily use, reports | GitHub, and a documentation site from 0.3 |
| 1.0.0 | Stable: the promises below hold | GitHub, complete documentation site |
| 1.x | Teams, redirect rules, plugins, apps | GitHub, one group at a time |

[COMPATIBILITY.md](COMPATIBILITY.md) says what we promise not to break. The "never broken" list holds from 0.1.

## 0.1: small, and really used

**Features:** 1, 2, 4, 17, 25, 27, 30, 32, 34, 35, 43, 55, 64, 77. In part: 28 (clicks), 29 (days), 44 (Off and Basic), 51 (JSON, with restore, from the command line).

**Project files**

- `LICENSE` (MIT). The packages are not part of the repository; a check refuses licenses that do not fit
- `README.md`: what it does, pictures, how to install it. The known limits are in `docs/limits.md`
- `COMPATIBILITY.md`, `ROADMAP.md`, and `CHANGELOG.md` in the [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) form
- `SECURITY.md` with private reporting: first answer within 14 days
- `CONTRIBUTING.md`: how to run it, the checks, when to open an issue first, the rules for AI-written code, and that every new feature needs tests
- `AGENTS.md`: the same rules for AI tools

**GitHub settings**

- `main` changes only through a pull request with passing checks
- Outside pull requests run without secrets and with a read-only token
- Actions pinned to exact versions; automatic notices for unsafe packages; secret scanning
- [Immutable releases](https://docs.github.com/en/code-security/concepts/supply-chain-security/immutable-releases), so a published version cannot be swapped

**Released when**

- [x] Every check and every promise for these features passes
- [x] Fresh reviewers tried to break it, and confirmed problems are fixed
- [x] The Git history starts clean, and a scan finds no personal data or keys

## 0.2: other people can install it

**Features:** 6, 33, 45, 51, 52, 75, 79. In part: 29 (days, weeks and months).

**Released when**

- [x] The rules of 0.1 pass again
- [x] Updating from 0.1 keeps every link and number

## 0.3: the rest of stage 1

**Features:** 26, 31, 76, and the rest of 29 and 44. In part: 28 (referring sites).

**Project files:** `CODE_OF_CONDUCT.md` ([Contributor Covenant](https://www.contributor-covenant.org/)), `SUPPORT.md`, issue forms for bugs and ideas, a pull request template, a Traditional Chinese `README`.

**Documentation site, first pages:** what it is, install, first link, update, back up and restore, remove, privacy, limits and costs, problems and fixes.

**Released when**

- [x] The rules of 0.1 pass again
- [x] Updating from 0.1 and 0.2 keeps every link and number, and collects nothing new
- [x] At least two of three QR readers can read every test design that Ginnel 0.3.0 accepts, also in a small and blurred picture

## 0.4 to 0.7: stage 2

| Version | Theme | Features |
|---|---|---|
| 0.4 | Safety | 46, 47, 48, 49, 53 |
| 0.5 | API, command line, MCP, AI skill, documentation for AI | 59, 60, 61, 62, 63 |
| 0.6 | Daily work with links | 5, 7, 8, 9, 10, 11, 12, 13, 16 |
| 0.7 | Sharing, reports, more languages, trying it out | 18, the rest of 28 (visitors), 36, 37, 38, 39, 70, 71, 78, 80, 81 |

The API comes early, so its shape is tested by real use before 1.0.0 fixes it. Each version updates its documentation in the same change as the code.

## 1.0.0: stable

No new features. First 1.0.0-rc.1, used for at least four weeks.

**Documentation site, complete**, in the four kinds of [Diátaxis](https://diataxis.fr/):

| Kind | Pages |
|---|---|
| Learn | First link, first campaign, first QR code |
| Do | Install, update, roll back, restore, move a domain, block a link, connect an AI tool, move from another shortener |
| Look up | API, commands, MCP tools, settings, export format, permissions. Generated from the code, so they cannot be out of date |
| Understand | How it works, what the numbers mean, privacy, security, costs and limits, compatibility |

- Search, light and dark, keyboard use, "copy page for AI", `llms.txt`, an edit link on every page
- English is complete. Traditional Chinese covers Learn and Do
- The admin page can be used in every language of feature 81. A check finds a text that is missing in one of them
- Broken links and examples that do not run fail the checks

**Project**

- The [OpenSSF Best Practices](https://www.bestpractices.dev/en/criteria/0) "passing" list is met and its badge shown
- The command line tool is published from GitHub without a stored key ([trusted publishing](https://docs.npmjs.com/trusted-publishers/)), with [proof of where it was built](https://docs.github.com/en/actions/concepts/security/artifact-attestations)
- `SECURITY.md` says which versions get security fixes
- Project description, topics, social preview image and a release announcement

**Released when**

- [ ] Every promise and every compatibility check passes
- [ ] It ran one real domain for two weeks, and a restore was practised there
- [ ] Setup, update, restore and removal were followed word for word on an empty Cloudflare account
- [ ] One person who did not build it installed it using only the guide
- [ ] The maintainer can explain the redirect, link and login code
- [ ] The contracts are written down, and nothing in them is marked "experimental" by accident
- [ ] No known problem can break a link, lose data or let a stranger in
- [ ] At least one installation run by someone else was updated from an earlier version and still works
- [ ] Final independent review by fresh Claude Code and Codex reviewers, with the reports kept

## After 1.0.0

Order depends on what people ask for.

| Group | Features |
|---|---|
| Teams and moderation | 50, 56, 57, 58 |
| Redirects and domains | 3, 14, 15, 19, 20, 21, 22, 23, 24 |
| Deeper statistics | 40, 41, 42, 67 |
| Connections | 54, 65, 66, 68, 69 |
| Look | 82, 83 |
| Apps | 72, 73, 74 |

## Where the documentation lives

**`ginnel.leorium.com`.** It is built from the `docs/` folder of this repository, so code and documentation change together. It is a separate site from leorium.com, so neither can break the other. If the project gets its own domain one day, the old addresses redirect.

Built with [Starlight](https://starlight.astro.build/) (MIT; search and several languages included) and served as static files, which Cloudflare [does not count or charge](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/). Readers therefore never use up the daily requests of the short links.
