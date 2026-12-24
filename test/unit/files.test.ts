import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { FILES_VERSION } from "../../src/admin/layout.tsx";
import { noticePage } from "../../src/redirect/notice.ts";

test("a changed style or script gets a new address, so no browser keeps the old one", () => {
  const hash = createHash("sha256");
  for (const file of ["admin.css", "admin.js", "theme.js", "icon.svg"]) hash.update(readFileSync(`public/_/${file}`));
  expect(FILES_VERSION, "write this value into src/admin/layout.tsx").toBe(hash.digest("hex").slice(0, 10));
});

test("visitor pages show the same cat as the tab icon", () => {
  const drawing = readFileSync("public/_/icon.svg", "utf8").replace(/^<svg[^>]*>|<\/svg>\s*$/g, "");
  expect(drawing).toContain("<path");
  expect(noticePage("missing")).toContain(drawing);
});
