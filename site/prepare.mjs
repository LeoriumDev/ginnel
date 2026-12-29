// Makes the site's pages from docs/*.md, which stay the only source and stay readable on GitHub.
// Stops at a link to a file that does not exist.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");
const DOCS = join(ROOT, "docs");
const PAGES = join(import.meta.dirname, "src/content/docs");
const PICTURES = join(import.meta.dirname, "public/pictures");
const GITHUB = "https://github.com/LeoriumDev/ginnel";

// Everything in these two folders is made here, so nothing old may stay in them.
for (const folder of [PAGES, PICTURES]) {
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
}
copyFileSync(join(ROOT, "public/_/icon.svg"), join(PICTURES, "icon.svg"));

const files = readdirSync(DOCS);
for (const file of files.filter((name) => /\.(?:png|svg)$/.test(name))) {
  copyFileSync(join(DOCS, file), join(PICTURES, file));
}

/** Links between pages become addresses of the site. Every other file of the project is shown by GitHub. */
function address(page, path, anchor) {
  if (!existsSync(join(DOCS, path))) throw new Error(`docs/${page} links to ${path}, which does not exist.`);
  if (path.startsWith("../")) return `${GITHUB}/blob/main/${path.slice(3)}${anchor}`;
  return path === "index.md" ? `/${anchor}` : `/${path.replace(/\.md$/, "")}/${anchor}`;
}

/** The site has its own switch for light and dark, which a <picture> does not follow. So both are there, and one is hidden. */
function twoImages(dark, light, attributes) {
  const image = (file, hidden) => {
    const data = readFileSync(join(DOCS, file));
    // Bytes 16 to 23 of a PNG are its width and height. With them, the text does not jump when the picture arrives.
    const size = file.endsWith(".png") ? ` width="${data.readUInt32BE(16)}" height="${data.readUInt32BE(20)}"` : "";
    return `<img class="${hidden}" src="/pictures/${file}"${size}${attributes} loading="lazy">`;
  };
  return `${image(dark, "light:sl-hidden")}\n${image(light, "dark:sl-hidden")}`;
}

for (const page of files.filter((name) => name.endsWith(".md"))) {
  const [, title, body] = /^# (.+)\n([^]*)$/.exec(readFileSync(join(DOCS, page), "utf8")) ?? [];
  if (title === undefined) throw new Error(`docs/${page} does not start with a heading.`);
  const text = body
    .replaceAll(/\]\((?!https?:|#)([^)#]+)(#[^)]*)?\)/g, (_, path, anchor = "") => `](${address(page, path, anchor)})`)
    .replaceAll(
      /<picture>\s*<source [^>]*srcset="([^"]+)">\s*<img src="([^"]+)"([^>]*)>\s*<\/picture>/g,
      (_, dark, light, attributes) => twoImages(dark, light, attributes),
    );
  // JSON is also valid YAML, whatever signs a title has.
  const settings = { title, editUrl: `${GITHUB}/edit/main/docs/${page}` };
  writeFileSync(join(PAGES, page), `---\n${JSON.stringify(settings)}\n---\n${text}`);
}
