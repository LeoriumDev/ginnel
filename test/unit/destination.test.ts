import { describe, expect, test } from "vitest";
import { parseDestination } from "../../src/links/destination.ts";

const check = (input: string) => parseDestination(input, ["go.example.com", "admin.example.com"]);

describe("destinations", () => {
  test.each([
    ["https://example.com", "https://example.com/"],
    [" example.com/page ", "https://example.com/page"],
    ["example.com:8080/x", "https://example.com:8080/x"],
    ["http://example.com/a?b=c#d", "http://example.com/a?b=c#d"],
    ["HTTPS://EXAMPLE.com/Path", "https://example.com/Path"],
    // Signed and old-encoding addresses must not change by a single character after the hostname.
    [
      "https://files.example.com/f?name=my%20file.pdf&sig=a/b~c==",
      "https://files.example.com/f?name=my%20file.pdf&sig=a/b~c==",
    ],
    ["https://old.example.tw/?kw=%A4%A4%A4%E5", "https://old.example.tw/?kw=%A4%A4%A4%E5"],
    ["https://中文.tw/頁", "https://xn--fiq228c.tw/%E9%A0%81"],
    ["https://other.example.com/", "https://other.example.com/"],
    ["https://[2606:4700::1111]/", "https://[2606:4700::1111]/"],
  ])("%j leads to %j", (input, url) => expect(check(input)).toStrictEqual({ url }));

  test("the longest address allowed is 4,096 characters", () => {
    const url = "https://example.com/".padEnd(4096, "a");
    expect(check(url)).toStrictEqual({ url });
    expect(check(url + "a")).toStrictEqual({ problem: "long" });
  });

  test.each([
    ["", "empty"],
    ["   ", "empty"],
    ["javascript:alert(1)", "scheme"],
    ["JaVaScRiPt:alert(1)", "scheme"],
    ["data:text/html,x", "scheme"],
    ["mailto:a@example.com", "scheme"],
    ["ftp://example.com/", "scheme"],
    ["file:///etc/passwd", "scheme"],
    ["https://", "invalid"],
    ["hello", "invalid"],
    ["localhost:3000", "invalid"],
    ["https://bank.example@evil.example/", "login"],
    ["https://a:b@example.com/", "login"],
    ["https://:b@example.com/", "login"],
    ["https://go.example.com/x", "loop"],
    ["go.example.com", "loop"],
    ["https://GO.example.com./x", "loop"],
    ["https://go.example.com:444/", "loop"],
    ["https://admin.example.com/", "loop"],
    ["https://example.com/" + "a".repeat(4100), "long"],
    ["java\nscript:alert(1)", "invalid"],
  ])("%j is refused: %s", (input, problem) => expect(check(input)).toStrictEqual({ problem }));
});
