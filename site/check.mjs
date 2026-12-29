// Fails if a built page has a broken link, or would load something from another website.
// Also checks the links from README.md and the other files beside it into docs/.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const DIST = join(import.meta.dirname, "dist");
const HERE = "https://site.invalid";

const built = readdirSync(DIST, { recursive: true }).map((file) => file.replaceAll("\\", "/"));
const pages = new Map(
  built
    .filter((file) => file.endsWith(".html"))
    .map((file) => {
      const html = readFileSync(join(DIST, file), "utf8");
      return [file, { html, ids: new Set([...html.matchAll(/\sid="([^"]*)"/g)].map(([, id]) => id)) }];
    }),
);
const problems = new Set();

/** What is wrong with an address inside the site, or nothing. */
function wrong({ pathname, hash }) {
  const path = decodeURIComponent(pathname).slice(1);
  const file = path === "" || path.endsWith("/") ? `${path}index.html` : path;
  if (!built.includes(file)) return "does not exist";
  const id = decodeURIComponent(hash.slice(1));
  return id === "" || pages.get(file)?.ids.has(id) ? undefined : "has no such heading";
}

for (const [file, { html }] of pages) {
  const from = `${HERE}/${file.replace(/index\.html$/, "")}`;
  // Quoted values are skipped as a whole, because the text of a copy button can contain "<" and ">".
  for (const [tag, name] of html.matchAll(/<([a-z][\w-]*)(?:[^"'>]|"[^"]*"|'[^']*')*>/gi)) {
    // Tells search engines the page's own address, and loads nothing.
    if (tag.includes('rel="canonical"')) continue;
    for (const [, value] of tag.matchAll(/\s(?:href|src|srcset|action|poster)="([^"]*)"/g)) {
      const url = new URL(value.replaceAll("&amp;", "&"), from);
      if (url.origin === HERE) {
        const reason = wrong(url);
        if (reason) problems.add(`${file}: ${value} ${reason}`);
      } else if (name !== "a" && url.protocol !== "data:") problems.add(`${file}: <${name}> loads ${value}`);
    }
  }
}
for (const file of built.filter((name) => name.endsWith(".css"))) {
  if (/(?:url\(|@import)\s*["']?(?:https?:)?\/\//.test(readFileSync(join(DIST, file), "utf8"))) {
    problems.add(`${file} loads something from another website`);
  }
}

for (const file of readdirSync(ROOT).filter((name) => name.endsWith(".md"))) {
  const text = readFileSync(join(ROOT, file), "utf8");
  for (const [, path, anchor = ""] of text.matchAll(/\]\((?!\w+:|#)([^)#]+)(#[^)]*)?\)/g)) {
    const [, page] = /^docs\/([\w-]+)\.md$/.exec(path) ?? [];
    const reason =
      page === undefined
        ? existsSync(join(ROOT, path))
          ? undefined
          : "does not exist"
        : wrong(new URL(`${page === "index" ? "" : `${page}/`}${anchor}`, HERE));
    if (reason) problems.add(`${file}: ${path}${anchor} ${reason}`);
  }
}

if (pages.size === 0) problems.add("No page was built.");
for (const problem of problems) console.error(problem);
if (problems.size > 0) process.exitCode = 1;
else console.log(`${pages.size} pages checked. Every link inside the site works.`);
