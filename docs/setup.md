# Setup

You will use two addresses: one for the links, such as `go.example.com`, and one for you, such as `admin.example.com`. The link address can also be a whole domain, such as `example.link`.

**The order matters.** The login page (step 4) comes before the first deployment (step 6), so the admin page is never open to strangers. Ginnel checks every login itself as well, and refuses everyone while this is set up wrongly.

## 1. Get the code

```bash
git clone https://github.com/LeoriumDev/ginnel.git
cd ginnel
npm ci
npx wrangler login
```

## 2. Create the database

```bash
npx wrangler d1 create ginnel
```

Cloudflare shows a `database_id`. Keep it for the next step.

Cloudflare puts the database near you, but your visitors may enter its network somewhere else, and every redirect asks the database once. In one test, requests from Asia entered in Los Angeles: a redirect took 350 ms with the database in Singapore and 160 ms with it in western North America. To see where yours enter, open `/cdn-cgi/trace` on a hostname that already uses Cloudflare and look at `colo`, an airport code. If it is far from you, add [`--location`](https://developers.cloudflare.com/d1/configuration/data-location/) with the nearest region. It cannot be changed later without a restore into a new database.

## 3. Write your settings

Copy `wrangler.example.jsonc` to `wrangler.jsonc`. Git ignores the copy. Fill in:

- `database_id` from step 2
- your two hostnames, both under `routes` and under `vars`
- `OWNER_EMAILS`: who may use the admin page. To keep the addresses out of the file, delete this line and run `npx wrangler secret put OWNER_EMAILS` after step 6

Both addresses must be free: Cloudflare refuses an address that already has a CNAME record.

## 4. Protect the admin address

In Cloudflare, open **Zero Trust**. If you have no team yet, choose a name and the free plan. Then:

1. **Access controls → Applications → Create new application → Self-hosted and private.**
2. Select **Add public hostname** and enter your admin address, with an **empty path**, so every page is covered.
3. Add a policy with the action **Allow** that includes only the email addresses of the owners.
4. Choose how owners log in. A new team only offers "Cloudflare", which works for members of your Cloudflare account. For anyone else, first add **One-time PIN** under **Integrations → Identity providers**.
5. Under **Advanced settings → Cookie settings**, turn on **HTTP Only** and set **Same Site** to **Lax**.
6. Save. Edit the application again and copy the **Application Audience (AUD) Tag** from **Additional settings** into `ACCESS_AUD`.
7. Put your team name, the first part of `<team>.cloudflareaccess.com`, into `ACCESS_TEAM`.

## 5. Create the tables

```bash
npm run setup
```

## 6. Deploy

```bash
npm run deploy
```

Cloudflare creates the DNS records of both addresses. A new address can take a few minutes to work.

## 7. Check it

| Open | You should see |
|---|---|
| `https://go.example.com/_/health` | `{"ok":true}` |
| `https://admin.example.com` in a private window | Cloudflare's login page. **If you see anything else, stop and check step 4** |
| `https://admin.example.com` after logging in | The list of links |

If your account has the Workers Paid plan, choose it under **Settings** on the admin page. Otherwise Ginnel stops counting clicks on very busy days, to stay below the free plan's limit.

Create a link, open it, and see its click on the link's page. Then make a first backup:

```bash
npm run backup
```

Keep that file somewhere outside Cloudflare. A backup in the same account does not help if the account is lost.

## Good to know

- **Lock your domain** at the registrar and turn on automatic renewal. If the domain is lost, every link is.
- **Protect your Cloudflare account** with a passkey or a security key. Whoever controls it controls your links.
- **Watch it.** Point any free monitoring service at `/_/health`.
- **Against floods**, add a [rate limiting rule](https://developers.cloudflare.com/waf/rate-limiting-rules/). The free plan includes one, which cannot look at the hostname, so it covers every address of the domain, also your other sites. It slows down a single visitor who asks too often. It cannot promise that the daily limit is never reached.

## Update

Read [CHANGELOG.md](../CHANGELOG.md) first. Git does not update your `wrangler.jsonc`, so compare it with `wrangler.example.jsonc`. Then:

```bash
npm run backup
git pull
npm ci
npm run setup
npm run deploy
```

`npm run setup` changes the database first. The old code keeps working with the new database, so links do not stop in between.

## Remove

Make a backup, then delete the Worker, the D1 database and the Access application in Cloudflare. The short links stop working at once.
