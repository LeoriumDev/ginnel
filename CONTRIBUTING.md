# Contributing

Thank you for helping. Small fixes are welcome as a pull request. **For a new feature, open an issue first**, so nobody builds something that does not fit. The [roadmap](ROADMAP.md) shows what is planned.

There is a [form](https://github.com/LeoriumDev/ginnel/issues/new/choose) for a bug and one for an idea. For a question, see [SUPPORT.md](SUPPORT.md). Report security problems [privately](SECURITY.md). Everyone here follows the [code of conduct](CODE_OF_CONDUCT.md).

## Run it

```bash
npm ci
npm run dev
```

Open <http://admin.localhost:8787>. You are logged in as a test owner. No Cloudflare account is needed.

```bash
npm run check
npm run test:browser
```

The browser tests use the Chrome on your computer.

## Rules

1. **Do not break links.** Read [COMPATIBILITY.md](COMPATIBILITY.md). Files in `test/compatibility/` may be added, never edited.
2. **Every change of behaviour has a test** that fails without it.
3. **Applied migrations are never edited.** Add a new file. The previous release must still work with the new database.
4. **Redirect code stays small.** It may not import admin code.
5. **New packages need a reason** in the pull request.
6. Comments explain how the code works and why, to someone who does not know its past. One or two lines.
7. Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/). Breaking changes are marked with `!`.

## Changing the database

1. Add `migrations/<next number>_….sql`. Installations already have links, so a new column needs a default value. If it writes rows for every link, such as a new index, raise `LAST_LARGE` in `scripts/guide.ts`.
2. End it with `UPDATE settings SET value = '<next number>' WHERE key = 'schema';` and raise `SCHEMA` in `src/health.ts`.
3. For a new value of a link, start in `src/links/values.ts`: the type check then names most other places. The triggers copy and compare values too, so replace those as well.
4. Rebuilding a table drops its triggers. Create them again; new ones also belong in `src/complete.ts`.
5. `npm test` updates a database of every earlier release and makes one edit in it exactly as that release writes it. Before a release, add its `backup-….json` and `database-….sql` to `test/compatibility/`.

## Changing the admin pages

1. Every text goes into `src/admin/texts/`, in all languages. For a new language, copy `en.tsx` and add it to `index.ts`.
2. A new page, or a new state of one, gets a visit in `test/support/tour.ts`. The tests then look for forgotten and unused texts there.
3. The pages have to work without JavaScript, at a width of 320 pixels, and in light and dark.

After changing `wrangler.example.jsonc`, run `npx wrangler types --config=wrangler.example.jsonc`.

## Releasing a version

1. `README.md` with its pictures, everything in `docs/`, `ROADMAP.md` and `CHANGELOG.md` describe the new version.
2. Someone who did not write the change has tried to break it, and all checks pass.
3. Save an example of the new version in `test/compatibility/`, as described above.
4. Set the version in `package.json` and `package-lock.json`, and the date in the changelog. Merge, then tag that commit.
5. Build the site in `site/` and deploy it, so that it describes the new version.

## AI-written code

Allowed. You are responsible for it: you have read it, you can explain it, and you ran the checks yourself. Say in the pull request that you used AI. Pull requests whose author cannot answer questions about them are closed.
