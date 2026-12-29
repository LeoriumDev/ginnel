import * as fc from "fast-check";
import { describe, expect, test } from "vitest";
import { parseCsv, toCsv } from "../../src/backup/csv.ts";
import type { Backup } from "../../src/backup/format.ts";
import { checkLinks, clicksToCsv, detailsToCsv, decode, linksToCsv } from "../../src/backup/links-file.ts";

const HOSTS = ["go.example.com", "admin.example.com"];
const check = (text: string, chosen = {}, changes: Backup["changes"] = [], collections: Backup["collections"] = []) =>
  checkLinks(text, chosen, HOSTS, { changes, collections });
const cells = (text: string) => parseCsv(text).map((row) => row.cells);

describe("CSV", () => {
  test("everything that is written can be read again", async () => {
    const value = fc.oneof(
      fc.string(),
      fc.constantFrom(
        '"',
        '""',
        ",",
        ";",
        "\t",
        "\r\n",
        "\n",
        " a ",
        "中文",
        "\uFEFF",
        "=1+1",
        "'=1",
        "''@a",
        "-1",
        "'a",
      ),
    );
    await fc.assert(
      fc.property(fc.array(fc.tuple(fc.constant("x"), value, value), { minLength: 1 }), (rows) => {
        // The first line decides about the separator, so it is a header as in a real file.
        expect(cells(toCsv([["a", "b", "c"], ...rows]))).toStrictEqual([["a", "b", "c"], ...rows]);
      }),
    );
  });

  test("no cell can be run as a formula by a spreadsheet", () => {
    expect(toCsv([["=1+1", "+1", "-1", "@a", "\t=1", "'=1", "'a", "a=1", -1]])).toBe(
      `\uFEFF'=1+1,'+1,'-1,'@a,"'\t=1",''=1,'a,a=1,-1\r\n`,
    );
  });

  test("reads what other programs write, and knows the line of each row", () => {
    expect(cells("a;b\n1;2,5\n")).toStrictEqual([
      ["a", "b"],
      ["1", "2,5"],
    ]);
    expect(cells("a\tb\r\n1\t\r\n")).toStrictEqual([
      ["a", "b"],
      ["1", ""],
    ]);
    expect(cells("")).toStrictEqual([]);
    expect(parseCsv('a,b\n"one\ntwo",2\n\n,\n3,4').map((row) => row.line)).toStrictEqual([1, 2, 6]);
    expect(() => parseCsv('a,b\n1,"open')).toThrow("Line 2 has a quotation mark");
    expect(() => parseCsv('a,b\n1,"x"y')).toThrow("Line 2");
  });
});

describe("checking a file of links", () => {
  test.each([
    ["Shlink", "Short Code,Long URL,Title\nabc,https://example.com/,Hello"],
    ["Bitly", "link,long_url,title\nhttps://bit.ly/abc,https://example.com/,Hello"],
    [
      "Rebrandly",
      '{"links":[{"title":"Hello","slashtag":"abc","shortUrl":"rebrand.ly/x","destination":"https://example.com/"}]}',
    ],
    ["short addresses without https", "Link;Long URL;Title\nbit.ly/abc;https://example.com/;Hello"],
    ["a port and other letters", "Link,Long URL,Title\n例子.公司:8080/abc,https://example.com/,Hello"],
    ["Bitly's export", "Bitlink,Custom Bitlink,Long URL,Clicks,Status\nbit.ly/abc,,https://example.com/,7,active", ""],
    ["quoted headers", 'slug;url;"title, a, b"\nabc;https://example.com/;Hello', ""],
    ["Short.io", "Path;Original URL;Title\nabc;https://example.com/;Hello"],
    ["Dub", "key,url,comments\nabc,https://example.com/,Hello"],
    ["Kutt", '[{"address":"abc","target":"https://example.com/","description":"Hello"}]'],
    ["a tool where the name is a title", "name,slug,url,note\nMy page,abc,https://example.com/,Hello"],
    ["a list in an object", '{"links":[{"slug":"abc","url":"https://example.com/","comment":"Hello","id":7}]}'],
  ])("finds the columns of %s", (_tool, text, note = "Hello") => {
    expect(check(text)).toMatchObject({
      good: [{ name: "abc", url: "https://example.com/", note, state: "active", pass: "utm", collection: "" }],
      problems: [],
    });
  });

  test("names each address it leaves out, because a folder can look like one", () => {
    const { good, hosts } = check(
      "name,url\nbit.ly/a,a.com\nbit.ly/b,a.com\nnode.js/intro,a.com\nउदाहरण.भारत/c,a.com\nd,a.com",
    );
    expect(good.map((link) => link.name)).toStrictEqual(["a", "b", "intro", "c", "d"]);
    expect(hosts).toStrictEqual(["bit.ly/", "node.js/", "उदाहरण.भारत/"]);
  });

  test("a person can name the columns, and learns which ones are not used", () => {
    const text = "Where,url,What\nhttps://example.com/,wrong,abc";
    expect(() => check(text)).toThrow('has: Where, url, What.\nName the right one, for example: --name "Where"');
    const { used, unused, good } = check(text, { name: "What", url: "Where" });
    expect([used, unused]).toStrictEqual([{ name: "What", url: "Where" }, ["url"]]);
    expect(good).toMatchObject([{ name: "abc", url: "https://example.com/" }]);
    expect(() => check(text, { name: "What", url: "Where", note: "Notes" })).toThrow("No column for the note");
  });

  test("names every problem with its line, and keeps the good links", () => {
    const rows = [
      "name,url,note,state,pass",
      "good,example.com",
      ",https://example.com/",
      "a:b,https://example.com/",
      "q/x,https://example.com/",
      `${"a".repeat(101)},https://example.com/`,
      "none,",
      "script,javascript:alert(1)",
      "loop,https://go.example.com/good",
      "login,https://a:b@example.com/",
      `note,https://example.com/,${"n".repeat(1001)}`,
      "state,https://example.com/,,archived",
      "pass,https://example.com/,,,some",
      "GOOD,https://example.com/other",
      "v1.0/notes,https://example.com/",
    ];
    const { good, problems } = check(rows.join("\n"));
    expect(good.map((link) => link.name)).toStrictEqual(["good"]);
    expect(problems.map(({ line }) => line)).toStrictEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
    expect(problems[0]?.text).toBe("(no name): it has no name");
    expect(problems.at(-2)?.text).toContain("line 2 has this name already");
    // Without its first part, it would become another link than the one that was printed.
    expect(problems.at(-1)?.text).toBe("v1.0/notes: a name can only have the letters a to z, digits, “-” and “/”");
  });

  const change = (link: string, version: number, name: string, url: string) =>
    ({ link_id: link, version, name, url, note: "", state: "active", pass: "utm" }) as Backup["changes"][number];

  test("skips links that are there already, and never takes over a name", () => {
    const existing = [
      change("one", 2, "new", "https://example.com/1"),
      change("one", 1, "old", "https://example.com/1"),
      change("two", 1, "two", "https://example.com/2"),
    ];
    const text =
      "name,url\nnew,https://example.com/1\nold,https://example.com/1\ntwo,https://example.com/x\nfree,https://example.com/";
    const { good, known, problems } = check(text, {}, existing);
    expect([good.map((link) => link.name), known]).toStrictEqual([["free"], ["new"]]);
    expect(problems.map(({ line }) => line)).toStrictEqual([3, 4]);

    const other = (values: object) =>
      check(
        text,
        {},
        existing.map((one) => Object.assign({}, one, values)),
      ).problems;
    expect(other({ state: "deleted" })[0]).toStrictEqual({
      line: 2,
      text: "new: it is here already with another state, and stays as it is",
    });
    // The file says nothing about notes, so that is no difference.
    expect(other({ note: "mine" })).toHaveLength(2);
  });

  test("never opens a link that another tool has switched off", () => {
    const problems = (text: string) => check(text).problems.map((problem) => problem.text);
    expect(check("slug,url,Status\na,example.com,blocked").good).toMatchObject([{ state: "blocked" }]);
    expect(problems("slug,url,Status\na,example.com,Archived")).toStrictEqual(['a: the state "Archived" is not known']);
    expect(problems('[{"slug":"a","url":"example.com","state":false}]')).toStrictEqual([
      'a: the state "false" is not known',
    ]);
    expect(() => check("slug,url,state,Status\na,example.com,active,blocked")).toThrow("two columns for the state");
    expect(check("slug,url,state,Status\na,example.com,active,blocked", { state: "Status" }).good).toMatchObject([
      { state: "blocked" },
    ]);
  });

  test("says so if a link is here already, but in another collection", () => {
    const existing = [change("one", 1, "a", "https://example.com/")];
    const again = (text: string, name: string) => check(text, {}, existing, [{ link_id: "one", name }]);
    const [text, plain] = ["slug,url,folder\na,example.com,Summer", "slug,url\na,example.com"];
    expect(again(text, "Summer").known).toStrictEqual(["a"]);
    expect(again(plain, "Summer").known).toStrictEqual(["a"]);
    expect(again(text, "Winter").problems).toStrictEqual([
      { line: 2, text: "a: it is here already with another collection, and stays as it is" },
    ]);
  });

  test("takes over folders, but not a name that is too long", () => {
    const { good, problems } = check(`slug,url,Folder\na,example.com, Summer \nb,example.com,${"x".repeat(51)}`);
    expect(good).toMatchObject([{ name: "a", collection: "Summer" }]);
    expect(problems).toStrictEqual([{ line: 3, text: "b: the name of the collection is longer than 50 characters" }]);
  });

  test("notices cells and letters that would be lost", () => {
    expect(check("slug,url\nabc,https://example.com/a,b,c\ndef,https://example.com/,,").problems).toStrictEqual([
      {
        line: 2,
        text: "abc: the line has more cells than the first one. A comma needs quotation marks around its cell",
      },
    ]);
    const big5 = new Uint8Array([0x61, 0x2c, 0xa4, 0xa4]);
    expect(() => decode(big5)).toThrow("CSV UTF-8");
    expect(decode(new TextEncoder().encode("a,中"))).toBe("a,中");
    expect(check('[{"slug":"a","url":"https://example.com/","state":true}]').problems).toHaveLength(1);
  });

  test("refuses other files", () => {
    expect(() => check('{"a":1}')).toThrow("no list of links");
    expect(() => check('{"format":"ginnel-backup","changes":[]}')).toThrow("npm run restore");
    expect(() => check("[1]")).toThrow("no list of links");
    expect(() => check("")).toThrow("No column for the name");
  });
});

test("an export can be imported again, and a blocked link stays blocked", () => {
  const shared = { previous_id: null, pass: "all", changed_by: "me" } as const;
  const click = { link_id: "one", name: "old", via: "qr", source: "", country: "TW", device: "phone" };
  const backup: Backup = {
    format: "ginnel-backup",
    version: 1,
    created_at: "2026-12-24T00:00:00.000Z",
    settings: {},
    sources: [],
    collections: [{ link_id: "one", name: "Summer, sun" }],
    changes: [
      {
        ...shared,
        link_id: "one",
        version: 1,
        id: "a",
        name: "old",
        url: "https://example.com/",
        note: "",
        state: "active",
        changed_at: "2026-12-01T00:00:00.000Z",
      },
      {
        ...shared,
        link_id: "one",
        version: 2,
        id: "b",
        name: "new",
        url: "https://example.com/",
        note: 'a "b",\n c ',
        state: "blocked",
        changed_at: "2026-12-02T00:00:00.000Z",
      },
    ],
    clicks: [
      { ...click, day: "2026-12-03", kind: "person", count: 3 },
      { ...click, day: "2026-12-04", kind: "person", count: 4 },
      { ...click, day: "2026-12-04", kind: "bot", count: 50 },
    ],
    details: [{ link_id: "one", day: "2026-12-03", counts: '{"hour:09":3,"site:youtube.com":2,"site:":1}' }],
    qr_design: [],
  };
  const wanted = [
    {
      name: "new",
      url: "https://example.com/",
      note: 'a "b",\n c ',
      state: "blocked",
      pass: "all",
      collection: "Summer, sun",
    },
  ];
  expect(check(linksToCsv(backup)).good).toStrictEqual(wanted);
  expect(cells(linksToCsv(backup))[1]?.slice(6)).toStrictEqual([
    "7",
    "2026-12-01T00:00:00.000Z",
    "2026-12-02T00:00:00.000Z",
  ]);
  expect(cells(clicksToCsv(backup))[1]).toStrictEqual([
    "2026-12-03",
    "new",
    "old",
    "qr",
    "person",
    "",
    "TW",
    "phone",
    "3",
  ]);
  expect(cells(detailsToCsv(backup))).toStrictEqual([
    ["day", "link", "part", "value", "count"],
    ["2026-12-03", "new", "hour", "09", "3"],
    ["2026-12-03", "new", "site", "youtube.com", "2"],
    ["2026-12-03", "new", "site", "", "1"],
  ]);
});
