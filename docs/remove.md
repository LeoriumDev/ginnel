# Remove

**The short links stop working at once**, also the printed ones. To stop only some of them, [delete those links](first-link.md#change-it-later) instead.

1. Make a [backup](backup.md), and keep it outside the project folder. With it you can start again later.
2. To move to another tool, run `npm run export`. It writes three CSV files into `backups/`: your links, the click counts, and the details of the level Full.
3. In Cloudflare, delete the Worker, the D1 database and the Access application. The first two are called `ginnel`, unless you changed `name` or `database_name` in `wrangler.jsonc`.

Keep the domain if printed links lead to it. Whoever owns it next decides where they go.
