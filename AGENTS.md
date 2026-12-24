# Notes for AI tools

Follow [CONTRIBUTING.md](CONTRIBUTING.md). Read [docs/design.md](docs/design.md) before changing links, redirects, counting or login.

- `npm run check` must pass. Run `npm run test:browser` after changing admin pages.
- Links are written only through `saveChanges` in `src/links/store.ts`.
- Never edit an applied file in `migrations/`, or anything in `test/compatibility/`.
- Never turn a check off, or make a test weaker, to make it pass.
- Never deploy, and never run a command with `--remote`, unless the person asked for exactly that.
