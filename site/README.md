# The documentation site

Shows the pages in [`docs/`](../docs) as a website. **To change a text, change it there.** You do not need this folder to run Ginnel.

```bash
cd site
npm ci
npm run dev
npm run build
```

It needs [Node.js](https://nodejs.org) 22.23.4 or newer.

- `prepare.mjs` turns `docs/*.md` into pages. A new page also needs a line in the sidebar in `astro.config.mjs`.
- `check.mjs` runs after each build. It fails on a broken link, and on anything a page would load from another website.
- `src/look.css` has the colors of the admin pages.
- `wrangler.jsonc` is for the deployment to [ginnel.leorium.com](https://ginnel.leorium.com). Only the owner of that address deploys, by hand and with each release: `npm run build`, then `npx wrangler deploy`.
