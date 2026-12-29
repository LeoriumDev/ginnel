# Update

Read [CHANGELOG.md](../CHANGELOG.md) first. Then:

```bash
npm run update
```

It makes a backup, gets the newest version, changes the database, deploys, and looks at both addresses from outside. The database changes first. The old code keeps working with the new database, so links do not stop in between. If something fails, it says whether to run it again, or names the command that brings the old version back.

It asks questions, so run it in a terminal. It stops before changing anything if you edited Ginnel's own files. Your `wrangler.jsonc` is not one of them.

**With more than 20,000 links**, an update that rewrites every link, such as the one from 0.1 to 0.2, could use up the free plan's [daily limit](limits.md#cloudflares-daily-limits). It then stops and says so. If your account has the Workers Paid plan, run `npm run update -- --paid`.

**From 0.1**, which does not have this command yet: run `npm run backup`, `git pull` and `npm ci`, then `npm run setup` and `npm run deploy`.

## If the new version causes problems

[Go back to the version before](runbook.md#a-new-version-causes-problems). Old code works with a newer database, so your links and numbers stay.
