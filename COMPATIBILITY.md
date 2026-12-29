# Compatibility

What a new version of Ginnel may and may not change.

**A change is breaking if someone who did nothing wrong must do something to keep what already worked.**

## Never broken, not even by 2.0

These hold from 0.1, because a printed code cannot be edited.

1. **Links.** An address that worked keeps working, including the QR address `/q/<name>`.
2. **Names.** A new version never takes a name someone uses. All system pages live under `/_/`, which no name can use.
3. **Data.** Updating never loses links, their history or daily totals.
4. **Export files.** Every version can import the export of every earlier version.
5. **A way up.** Any released version can be updated to the newest one. If it must be done in steps, the changelog says which.

## Stable from 1.0.0, changed only in a major version

| Contract | What it covers |
|---|---|
| Redirects | Default status code, how `?…` values are passed on, what `?tag=` does |
| API | Addresses, fields, their types, error codes, meaning of a key's permissions |
| Command line tool | Commands, options, JSON output, exit codes |
| MCP server and AI skill | Tool names and their inputs |
| Settings | Names, meaning and default values |
| Statistics | What counts as a click, visitor, scan or bot, and when a day starts |
| Export format | Existing fields. New ones may be added |
| `/_/health` | Its address and status codes |
| What an owner needs | Cloudflare products, permissions and plan; the supported Node.js versions |

Webhooks and plugins join this list in the version that adds them.

## Not promised

Database tables, source code structure, the look and HTML of admin pages, the wording of messages and logs, and which programs are on the bot list. Anything marked "experimental" is not promised either.

## Changes that look harmless but break people

- Making an optional field required, or checking input more strictly
- Changing a default value
- Adding a new value to a field that had a fixed set, such as a fourth link state
- Changing the order or page size of a list
- Counting something differently under the same name
- Needing a new Cloudflare permission, or a paid feature

## How something is removed

1. A minor version marks it as deprecated in the changelog, the documentation and the admin page, and names the replacement. The API sends the [`Deprecation`](https://www.rfc-editor.org/rfc/rfc9745.html) and [`Sunset`](https://www.rfc-editor.org/rfc/rfc8594.html) headers.
2. Old and new work side by side for at least one minor version and six months.
3. Only a major version removes it. The changelog then says that the last version before it must be installed first.

A security problem can make this faster. The release notes then say so.

**Before 1.0.0** the second table may still change, because [0.x means exactly that](https://semver.org/#spec-item-4). It happens only in 0.2, 0.3 and so on, never in 0.2.1, and the changelog says what to do. The "never broken" list already holds.

## How this is checked on every change

The first three run today. For the next two, the tests make one edit on the new database exactly as the old program writes it. Running the old program itself, and the last two, follow in later versions; those for the API, commands and MCP with the version that adds them.

| Check | Catches |
|---|---|
| A list of addresses with their expected answers. Lines may be added, never edited | A link or QR code that stopped working |
| An export file saved from every release, all imported again | An unreadable old backup |
| Databases from every release, updated to the new code and compared | Lost data, a missing step |
| Update, create and edit links, roll back, edit, block, update again, compare | Edits lost by a rollback |
| The previous release running on the new database | A rollback that fails |
| API description compared with the last release by [oasdiff](https://github.com/oasdiff/oasdiff); saved copies of commands, MCP tools, settings and defaults | An accidental contract change |
| Fixed clicks with fixed expected statistics | A number that changed its meaning |

If a check finds a difference, the change must be marked as breaking (`feat!:`) and explained, or it cannot be merged.
