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
- *no such table*: run `npm run setup`. If it finds nothing to apply, the table was lost later, so [restore into a new database](backup.md#restore).
- No message, or another one: look at [Cloudflare's status](https://www.cloudflarestatus.com). If it shows no problem, a rule in the database is missing. `npm run setup` does not bring back a rule that it installed before, so [restore into a new database](backup.md#restore).

## A new version causes problems

```bash
npx wrangler deployments list
npx wrangler rollback <version id>
```

Take the version that worked last from the list. Without one, Wrangler takes the version uploaded before the newest, which is the wrong one after an earlier rollback. This brings back the old code, not the old data. Old code works with a newer database.

**It also brings back the old settings**: the `database_id` and `OWNER_EMAILS` of that version. If you changed one of them since, do not use it. Get the old code with `git checkout <version>` and `npm ci` instead, and run `npm run deploy`, which uses your current `wrangler.jsonc`. Before the next update, run `git checkout main`.

### Back to 0.2 with the level "Full"

0.2 does not know this level. It counts like Basic, and your links and numbers stay. Three things need care:

- **On the free plan, the same day can become too much for the database.** Full writes two rows per click, but 0.2 believes it was one and goes on counting. If there were more than about 15,000 requests today, choose **Off** under **Settings → Statistics** until midnight UTC, before or after going back. Otherwise all links could stop.
- **0.2 makes incomplete backups.** Its `npm run backup` leaves out what only 0.3 knows: the numbers of the level Full and the design of the QR codes. Make a backup with 0.3 before `git checkout`. The database itself keeps both.
- **Full can come back by itself.** 0.2 leaves this choice in the database, so Full counts again after the next update. If you do not want that, choose **Off** or **Basic** before you go back. If you no longer could, look at the settings right after that update.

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

**Never restore over a database that still works.** [Restore](backup.md#restore) your newest backup into a new one, or [go back in time](backup.md#going-back-in-time-instead).
