# Back up and restore

Only `npm run backup` and `npm run update` make a backup. Nothing makes one by itself, so do it regularly.

## Back up

```bash
npm run backup
```

It reads the whole database and writes one file into `backups/`, such as `backups/ginnel-2026-12-24T09-30-00.json`. **Copy it to a second place**, but not into the same Cloudflare account: such a backup does not help if the account is lost.

| In the file | Not in the file |
|---|---|
| Every link with all its names and its whole history | `wrangler.jsonc`, with your addresses and the owners. Keep a copy of it too |
| Collections, sources, settings and the design of the QR codes | Your domain, and the login page in Cloudflare |
| All click counts, also the hours, systems, browsers and referring sites of the level Full | The estimate of today's requests |

The file contains your notes, and the email address of everyone who changed a link on the admin page. Keep it private.

`npm run export` is no replacement. Its three CSV files have no history, and old names only where visits used them.

## Restore

**Never restore over a database that still works.** Restore into a new one, then switch:

```bash
npx wrangler d1 create ginnel-2
```

1. Put the new `database_name` and `database_id` into `wrangler.jsonc`.
2. Run `npm run setup`. If it asks whether to open the addresses, answer no. Then run `npm run restore -- backups/<your newest file>.json`. It refuses a database that already has links. Afterwards it reads everything back and compares it with the file.
3. Run `npm run deploy`.

Links created after that backup are missing. If you know them, create them again.

A half-finished restore cannot be repeated in the same database. Start again with another new one.

### Going back in time instead

Cloudflare keeps a [history of the database](https://developers.cloudflare.com/d1/reference/time-travel/): 7 days on the free plan and 30 on the paid one. Going back **removes everything newer**: links that were created, blocks, and new names. So:

1. Run `npm run backup` first, even if the data looks wrong.
2. Go back. Use a time from before the problem, in UTC:

   ```bash
   npx wrangler d1 time-travel restore DB --timestamp=2026-12-24T09:30:00Z
   ```

   It prints a bookmark that undoes this step. Keep it.
3. Run `npm run compare -- backups/<that file>.json`. It lists every link that is missing or different now, and names that are no longer reserved. Rename the link to such a name and back, before another link takes it. Check blocked links first: a dangerous one may work again.

## Practise this

A backup you never restored is only a hope. Try the restore once: do steps 1 and 2 of [the restore](#restore), **but not step 3**, which would switch your links to the practice database. Then put the old `database_name` and `database_id` back into `wrangler.jsonc`, and only then delete the new database.

Restoring uses the same daily limit as your links. It writes about eight rows for each change, two for each link in a collection, one for each click counter, and with the level Full one more for each link and day. It says how many before it starts. Above 50,000 it stops, unless you add `--paid`.
