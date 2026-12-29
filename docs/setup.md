# Setup

You will use two addresses: one for the links, such as `go.example.com`, and one for you, such as `admin.example.com`. The link address can also be a whole domain, such as `example.link`.

## 1. Start the guided setup

```bash
git clone https://github.com/LeoriumDev/ginnel.git
cd ginnel
npm ci
npx wrangler login
npm run setup
```

It asks for your two addresses and who may use the admin page, creates the database, explains the login page, and opens Ginnel at the end. It says before it opens anything. **You can stop at any time**: run `npm run setup` again and it continues.

Your answers are in `wrangler.jsonc`, which Git ignores. If your login has several Cloudflare accounts, Wrangler lists them and stops: add the right one to that file as `"account_id": "…"`. Both addresses must be free. **If Wrangler asks whether to replace a DNS record or to take an address from another Worker, answer no**, unless you no longer need what is there.

**The order matters.** The login page (step 2) comes before the first deployment, so the admin page is never open to strangers. Ginnel checks every login itself as well, and refuses everyone while this is set up wrongly.

### The region of the database

Cloudflare puts the database near you, but your visitors may enter its network somewhere else, and every redirect asks the database once. In one test, requests from Asia entered in Los Angeles: a redirect took 350 ms with the database in Singapore and 160 ms with it in western North America. To see where yours enter, open `/cdn-cgi/trace` on a hostname that already uses Cloudflare and look at `colo`, an airport code. If it is far from you, answer with the nearest [region](https://developers.cloudflare.com/d1/configuration/data-location/), such as `wnam`. It cannot be changed later without a restore into a new database.

## 2. Protect the admin address

The setup waits here for you. In Cloudflare, open **Zero Trust**. It asks for a way to pay, also for the free plan, which costs nothing. If you have no team yet, choose a name and the free plan. Then:

1. **Access controls → Applications → Create new application → Self-hosted and private.**
2. Select **Add public hostname** and enter your admin address, with an **empty path**, so every page is covered.
3. Add a policy with the action **Allow** that includes only the email addresses of the owners.
4. Choose how owners log in. A new team only offers "Cloudflare", which works for members of your Cloudflare account. For anyone else, first add **One-time PIN** under **Integrations → Identity providers**.
5. Under **Advanced settings → Cookie settings**, turn on **HTTP Only** and set **Same Site** to **Lax**.
6. Save. Edit the application again and copy the **Application Audience (AUD) Tag** from **Additional settings**. The setup asks for it.
7. The setup also asks for your team name, the first part of `<team>.cloudflareaccess.com`.

## 3. Check it

The setup looks at both addresses from outside. To do that again at any time, without changing anything:

```bash
npm run setup -- --check
```

| Open | You should see |
|---|---|
| `https://go.example.com/_/health` | `{"ok":true}` |
| `https://admin.example.com` in a private window | Cloudflare's login page. **If you see anything else, stop and check step 2** |
| `https://admin.example.com` after logging in | The list of links |

If your account has the Workers Paid plan, choose it under **Settings** on the admin page. Otherwise Ginnel stops counting clicks on very busy days, to stay below the free plan's limit.

Create a link, open it, and see its click on the link's page. Then make a first backup:

```bash
npm run backup
```

Keep that file somewhere outside Cloudflare. A backup in the same account does not help if the account is lost.

## Bring your links along

Export your links from the tool you use now as CSV or JSON, then:

```bash
npm run import -- links.csv
```

It guesses which column is which, shows the first links and every line that cannot be added, and asks before it saves anything. If a guess is wrong, name the column: `--name "Short Code" --url "Long URL" --note "Title"`. Bitly writes your own names into a second column, so import its file twice, the first time with `--name "Custom Bitlink"`. You can run it again with the same file: links that are here already are skipped.

Ginnel's names have no capital letters, "_" or full stops. Capital letters do not matter when a link is opened, but two names that differ only by them cannot both be added. Clicks from before are not imported. While Cloudflare saves the links, it can stop answering for a moment, so import at a quiet time.

`npm run export` writes all your links and click counts as CSV into `backups/`. A cell that a spreadsheet would run as a formula gets a `'` in front, which the import takes away again, also in files of other tools.

## Good to know

- **To keep the owners' addresses out of the file**, delete the line `OWNER_EMAILS` after the setup, run `npm run deploy`, then `npx wrangler secret put OWNER_EMAILS`. Nobody can log in between the two.
- **Lock your domain** at the registrar and turn on automatic renewal. If the domain is lost, every link is.
- **Protect your Cloudflare account** with a passkey or a security key. Whoever controls it controls your links.
- **Watch it.** Point any free monitoring service at `/_/health`.
- **Against floods**, add a [rate limiting rule](https://developers.cloudflare.com/waf/rate-limiting-rules/). The free plan includes one, which cannot look at the hostname, so it covers every address of the domain, also your other sites. It slows down a single visitor who asks too often. It cannot promise that the daily limit is never reached.

## Update

Read [CHANGELOG.md](../CHANGELOG.md) first. Then:

```bash
npm run update
```

It makes a backup, gets the newest version, changes the database, deploys, and looks at both addresses from outside. The database changes first. The old code keeps working with the new database, so links do not stop in between. If something fails, it names the command that brings the old version back.

**From 0.1**, which does not have this command yet: run `npm run backup`, `git pull` and `npm ci`, then `npm run setup` and `npm run deploy`.

## Remove

Make a backup, then delete the Worker, the D1 database and the Access application in Cloudflare. The short links stop working at once.
