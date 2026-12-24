import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("the example settings keep the admin page behind Access and visitors' addresses out of the logs", () => {
  const text = readFileSync("wrangler.example.jsonc", "utf8")
    .replaceAll(/^\s*\/\/.*$/gm, "")
    .replaceAll(/,(\s*[}\]])/g, "$1");
  expect(JSON.parse(text)).toMatchObject({
    workers_dev: false,
    preview_urls: false,
    observability: { logs: { invocation_logs: false } },
  });
});
