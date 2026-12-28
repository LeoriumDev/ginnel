# When something goes wrong

## Links do not work

Open `/_/health` on your link address.

| Answer | Meaning | What to do |
|---|---|---|
| `{"ok":true}` | Ginnel works | Check the link's name and state on the admin page |
| `{"ok":false}` | The database does not answer, a daily limit is used up, or a table or rule is missing | Follow the steps below |
| Error 1027 | The free plan's 100,000 requests are used up | Wait for midnight UTC, or change to the paid plan, which works again within minutes |
| Something else | The address does not reach Ginnel | Check the domain and `routes` in `wrangler.jsonc` |

**After `{"ok":false}`**, open the Worker in Cloudflare and read its logs. They contain no addresses of visitors.

- *exceeded … daily row read limit* or *row write limit*: the free plan's 5 million rows read or 100,000 rows written are used up. Everything in the account counts. Wait for midnight UTC or change to the paid plan.
- *no such table*: run `npm run setup`. If it finds nothing to apply, the table was lost later, so [restore into a new database](#the-database-is-lost-or-damaged).
- No message, or another one: look at [Cloudflare's status](https://www.cloudflarestatus.com). If it shows no problem, a rule in the database is missing. `npm run setup` does not bring back a rule that it installed before, so [restore into a new database](#the-database-is-lost-or-damaged).

## A new version causes problems

```bash
npx wrangler deployments list
npx wrangler rollback <version id>
```

Take the version that worked last from the list. Without one, Wrangler takes the version uploaded before the newest, which is the wrong one after an earlier rollback. This brings back the old code, not the old data. Old code works with a newer database.

**It also brings back the old settings**: the `database_id` and `OWNER_EMAILS` of that version. If you changed one of them since, do not use it. Get the old code with `git checkout <version>` and `npm ci` instead, and run `npm run deploy`, which uses your current `wrangler.jsonc`. Before the next update, run `git checkout main`.

## A link leads somewhere dangerous

Choose **Block as dangerous** on its page. It stops on the next visit, and its name stays reserved.

## You cannot log in

| What you see | Cause |
|---|---|
| "No access", and that your address is not in `OWNER_EMAILS` | Add it to `wrangler.jsonc`, then run `npm run deploy` |
| "No access", and that the page needs a login | Access does not cover the address, or `ACCESS_AUD` or `ACCESS_TEAM` is wrong |
| "Try again in a moment", again and again | Cloudflare does not hand out the keys to check logins, usually because no team has the name in `ACCESS_TEAM`. The Worker's logs name it |
| "Ginnel is not set up completely" | The settings it names are missing or wrong. The Worker's logs say why |

## You changed or deleted something by mistake

Look at the link's history on its page, and enter the old values again. Nothing is ever really deleted.

## The database is lost or damaged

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

A backup you never restored is only a hope. Try the restore once: do steps 1 and 2 of [the restore](#the-database-is-lost-or-damaged), **but not step 3**, which would switch your links to the practice database. Then put the old `database_name` and `database_id` back into `wrangler.jsonc`, and only then delete the new database.

Restoring uses the same daily limit as your links. It writes about eight rows for each change and one for each click counter, and says how many before it starts. Above 50,000 it stops, unless you add `--paid`.
