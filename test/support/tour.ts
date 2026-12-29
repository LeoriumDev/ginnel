import { env } from "cloudflare:workers";
import encodeQR from "qr";
import { pack, writePng } from "../../src/qr/png.ts";
import { type NewChange, saveChanges } from "../../src/links/store.ts";
import { withFault } from "./faults.ts";
import { OWNER } from "./login.ts";
import { drawPng, header } from "./png.ts";
import { ADMIN, type Options, adminGet, adminPost, open, send, sign } from "./site.ts";

type Fields = Record<string, string> | [string, string][];

const uuid = (number: number): string => `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;

/**
 * Every page of the admin in every state that shows other words, by a short name. IDs, names and the time are fixed, so
 * two tours give the same pages. "language" is what the browser asks for.
 */
export async function tour(language: string): Promise<Map<string, string>> {
  const pages = new Map<string, string>();
  let ids = 1000;
  const world = {
    now: () => new Date("2026-12-24T12:00:00Z"),
    newId: () => uuid(ids++),
    randomBytes: (count: number) => new Uint8Array(count).fill(1),
  };
  const headers = { "accept-language": language };
  const add = async (name: string, status: number, response: Response): Promise<void> => {
    if (response.status !== status) throw new Error(`${name} answered ${response.status}, not ${status}.`);
    if (pages.has(name)) throw new Error(`The name ${name} is used twice.`);
    pages.set(name, await response.text());
  };
  const see = async (name: string, path: string, options: Options = {}, status = 200): Promise<void> =>
    add(name, status, await adminGet(path, { world, headers, ...options }));
  const post = async (path: string, fields: Fields): Promise<Response> => adminPost(path, fields, { world, headers });
  const refused = async (name: string, status: number, path: string, fields: Fields): Promise<void> =>
    add(name, status, await post(path, fields));
  const sql = (text: string) => env.DB.prepare(text).run();

  const link = async (number: number, name: string, note = ""): Promise<string> => {
    const [link_id, change_id] = [uuid(number), uuid(number + 500)];
    await post("/links", { link_id, change_id, name, url: `https://www.example.com/${name}`, note });
    return link_id;
  };
  /** Many changes at once, saved directly because only the pages that show them matter. */
  const save = async (rows: [linkId: string, name: string, change: number, previous: number | null][]) => {
    const all = rows.map(([linkId, name, id, previous]): NewChange => ({
      linkId,
      changeId: uuid(id),
      previousId: previous === null ? null : uuid(previous),
      by: OWNER,
      at: world.now(),
      values: { name, url: `https://www.example.com/${name}`, note: "", state: "active", pass: "utm" },
    }));
    if (!(await saveChanges(env.DB, all)).ok) throw new Error("The links of the tour were not saved.");
  };
  let changes = 5000;
  const change = async (id: string, fields: Record<string, string>, form = ""): Promise<Response> => {
    const now = await env.DB.prepare("SELECT * FROM links WHERE id = ?1").bind(id).first<Record<string, string>>();
    const { name = "", url = "", note = "", change_id: previous_id = "" } = now ?? {};
    const values = form === "" ? { name, url, note } : {};
    return post(`/links/${id}${form}`, { previous_id, change_id: uuid(changes++), ...values, ...fields });
  };

  // --- Who gets in
  await add("no login", 403, await send(new Request(`${ADMIN}/`, { headers })));
  const outsider = { ...headers, "cf-access-jwt-assertion": await sign({ email: "outsider@example.com" }) };
  await add("another person", 403, await send(new Request(`${ADMIN}/`, { headers: outsider })));
  const noKeys = () => () => Promise.reject(new Error("no answer"));
  await see("login not checked", "/", { world: { ...world, keys: noKeys } }, 503);
  const owner = { ...headers, "cf-access-jwt-assertion": await sign() };
  await add("another website", 403, await send(new Request(`${ADMIN}/links`, { method: "POST", headers: owner })));
  await see("no page", "/nothing", {}, 404);
  await see("broken", "/", { db: withFault(env.DB, "fails") }, 500);
  await refused("bad form", 400, "/links", {});

  // --- The list, and a link that is new
  await see("no links", "/");
  await see("no sources", "/sources");
  await see("settings", "/settings");
  const first = await link(1, "alpha", "alpha-note");
  await see("new link", `/links/${first}?done=created&change=${uuid(501)}`);
  await see("nothing deleted", "/?state=deleted");
  await see("nothing blocked", "/?state=blocked");
  await change(first, { state: "deleted" }, "/state");
  await see("nothing active", "/");
  await change(first, { state: "active" }, "/state");
  await see("nothing found", "/?text=omega");
  for (const done of ["repeated", "saved", "active", "deleted", "blocked", "bulk"])
    await see(`message ${done}`, `/?done=${done}`);
  for (const done of ["settings", "merged", "collection", "added", "removed"])
    await see(`message ${done}`, `/?done=${done}`);

  // --- Refused values
  const values = { link_id: uuid(90), change_id: uuid(91), url: "example.com", name: "beta", note: "" };
  for (const [name, wrong] of [
    ["address empty", { url: "" }],
    ["address too long", { url: `example.com/${"a".repeat(4096)}` }],
    ["address invalid", { url: "nowhere" }],
    ["address of a program", { url: "mailto:a" }],
    ["address with a login", { url: "https://me@example.com" }],
    ["address of this site", { url: "https://go.localhost/alpha" }],
    ["name empty", { name: "/" }],
    ["name too long", { name: "a".repeat(101) }],
    ["name with a space", { name: "a b" }],
    ["name reserved", { name: "q/a" }],
    ["note too long", { note: "a".repeat(1001) }],
  ] as const)
    await refused(name, 400, "/links", { ...values, ...wrong });
  await refused("name taken", 409, "/links", { ...values, name: "alpha" });
  await refused("form used twice", 409, "/links", { ...values, link_id: first });
  await link(2, "333333");
  await refused("no random name", 409, "/links", { ...values, name: "" });

  // --- One link with everything
  for (const name of ["discord", "youtube"]) await post("/sources", { name, action: "add" });
  await see("sources", "/sources");
  await refused("bad source", 400, "/sources", { name: "a b", action: "add" });
  await change(first, { name: "alpha-2", pass_all: "on" });
  const clicks = [
    ["2026-12-24", "alpha", "link", "person", "youtube", "TW", "phone"],
    ["2026-12-20", "alpha-2", "qr", "person", "", "", "tablet"],
    ["2026-12-10", "alpha-2", "qr", "person", "?", "T1", "desktop"],
    ["2026-10-01", "alpha-2", "link", "person", "", "JP", "other"],
    ["2025-08-01", "alpha-2", "link", "person", "", "US", "other"],
    ["2026-12-24", "alpha", "link", "bot", "", "TW", "phone"],
    ["2026-12-24", "alpha", "link", "preview", "", "TW", "phone"],
    ["2026-12-24", "alpha", "link", "prefetch", "", "TW", "phone"],
    // More countries than fit into the short list.
    ...["DE", "FR", "GB", "IT", "KR", "NL"].map((code) => ["2026-12-23", "alpha", "link", "person", "", code, "phone"]),
  ];
  for (const [index, click] of clicks.entries())
    await sql(`INSERT INTO clicks VALUES ('${first}', '${click.join("', '")}', ${index + 11})`);
  const page = `/links/${first}`;
  await see("statistics", page);
  await see("statistics by week", `${page}?range=28&unit=Week`);
  await see("statistics by month", `${page}?range=all&unit=Month`);
  await see("weeks of two years", `${page}?range=all&unit=Week`);
  await see("only some clicks", `${page}?source=%3F&country=T1&device=desktop&from=2026-12-01&to=2026-12-24`);
  await see("clicks without a tag", `${page}?source=&country=`);
  await see("no clicks that match", `${page}?country=NZ`);
  await post(`${page}/collection`, { collection: "gamma", was: "" });
  await refused("collection changed since", 409, `${page}/collection`, { collection: "delta", was: "other" });
  await refused("collection too long", 400, `${page}/collection`, { collection: "a".repeat(51), was: "gamma" });
  await add("changed since", 409, await change(first, { previous_id: uuid(501), note: "alpha-mine" }));
  await add("changed since, all values", 409, await change(first, { previous_id: uuid(501), pass_all: "on" }));
  await add("state changed since", 409, await change(first, { previous_id: uuid(501), state: "deleted" }, "/state"));
  await add("name of another link", 409, await change(first, { name: "333333" }));
  await see("saved, then changed", `${page}?done=created&change=${uuid(501)}`);
  await change(first, { state: "blocked" }, "/state");
  await see("a blocked link", page);
  await change(first, { state: "deleted" }, "/state");
  await see("a deleted link", page);
  await save(
    Array.from({ length: 100 }, (_, index) => [
      first,
      "alpha-2",
      6000 + index,
      index === 0 ? changes - 1 : 5999 + index,
    ]),
  );
  await see("a long history", page);

  // --- Many links
  const many = Array.from({ length: 55 }, (_, index) => uuid(100 + index));
  await save(many.map((id, index) => [id, `beta-${100 + index}`, 600 + index, null]));
  await see("the list", "/");
  await see("the second page", "/?page=2&sort=name");
  await see("deleted links", "/?state=deleted&collection=gamma&sort=changed");
  const chosen = (links: string[]): [string, string][] =>
    links.map((id) => ["link", `${id} ${uuid(Number(id.slice(-12)) + 500)}`]);
  for (const action of ["delete", "block", "collect"]) {
    await refused(`${action} one`, 200, "/bulk", [["action", action], ...chosen(many.slice(0, 1))]);
    await refused(`${action} many`, 200, "/bulk", [["action", action], ...chosen(many.slice(0, 7))]);
  }
  await refused("nothing selected", 400, "/bulk", [["action", "delete"]]);
  await refused("one changed meanwhile", 409, "/bulk", [
    ["action", "delete"],
    ["link", `${first} ${uuid(1)}`],
  ]);
  await change(many[0]!, { state: "blocked" }, "/state");
  const blocked = `${many[0]} ${uuid(changes - 1)}`;
  await see("blocked links", "/?state=blocked");
  await refused("restore one", 200, "/bulk", [
    ["action", "restore"],
    ["link", blocked],
  ]);
  await post(`/links/${many[1]}/collection`, { collection: "gamma", was: "" });
  await refused("different collections", 200, "/bulk", [["action", "collect"], ...chosen(many.slice(1, 3))]);
  await refused("bad collection for many", 400, "/bulk/collect", [
    ["collection", "a".repeat(51)],
    ["link", `${many[1]} gamma`],
  ]);

  // --- Settings
  const settings = { random_length: "6", plan: "free", search_engines: "show", language: "auto" };
  await refused("bad time zone", 400, "/settings", { ...settings, statistics: "off", time_zone: "Nowhere" });
  await sql("INSERT INTO requests VALUES ('2026-12-24', 60000)");
  await see("half of the requests", "/");
  await sql("UPDATE requests SET count = 90000");
  await see("most of the requests", "/");
  await post("/settings", { ...settings, plan: "paid", statistics: "off", time_zone: "Asia/Taipei" });
  await see("settings of a paid plan", "/settings");
  await see("statistics turned off", page);

  // --- The design of the QR codes
  await see("no design", "/qr");
  const design = { dark: "#102040", light: "#ffffff", image: "" };
  const inside = (x: number, y: number, wide: number, high: number) =>
    Math.abs(x - 63.5) < wide && Math.abs(y - 63.5) < high;
  const code = encodeQR("https://www.example.com", "raw", { ecc: "low", border: 1 });
  /** A black PNG with holes where this is true. */
  const draw = (hole: (x: number, y: number) => boolean, size = 128) =>
    drawPng(size, size, (x, y) => (hole(x, y) ? [255, 255, 255] : [0, 0, 0]));
  const packed = await pack(new Uint8Array(4));
  const files: Record<string, Uint8Array> = {
    "image-is-code": await draw((x, y) => !code[Math.floor(y / 4)]?.[Math.floor(x / 4)]),
    "image-is-corner": await draw((x, y) => inside(x, y, 45, 45) && !inside(x, y, 27, 27)),
    unreadable: await draw((x, y) => !inside(x, y, 42, 42) || inside(x, y, 28, 11)),
    "too-large": new Uint8Array(67_001),
    "not-png": new Uint8Array(9),
    size: await draw(() => false, 129),
    kind: writePng([
      ["IHDR", header(1, 1, [16, 6])],
      ["IDAT", packed],
    ]),
    damaged: (await draw(() => false)).subarray(0, 50),
  };
  const send64 = (file: Uint8Array) => btoa(Array.from(file, (byte) => String.fromCharCode(byte)).join(""));
  for (const [reason, file] of Object.entries(files))
    await refused(`design ${reason}`, 400, "/qr", { ...design, image: send64(file) });
  await refused("design color", 400, "/qr", { ...design, dark: "alpha" });
  await refused("design light-on-dark", 400, "/qr", { ...design, dark: "#ffffff", light: "#000000" });
  await refused("design contrast", 400, "/qr", { ...design, dark: "#eeeeee" });
  await post("/qr", { ...design, image: send64(await draw(() => false)) });
  await see("a design", "/qr?done=saved");
  await see("a link with a design", page);
  if ((await open("/beta-120")).status !== 302) throw new Error("The links of the tour do not work.");

  // --- The level "Full", on a link that has clicks from before
  const levels = { ...settings, time_zone: "UTC" };
  await post("/settings", { ...levels, statistics: "basic" });
  await see("details never counted", `${page}?range=all`);
  await post("/settings", { ...levels, statistics: "full" });
  await see("details not counted yet", `${page}?range=all`);
  await see("settings with details", "/settings");
  const names = {
    system: ["windows", "ios", "android", "chromeos", "macos", "linux", "other"],
    browser: ["app", "edge", "opera", "samsung", "firefox", "chrome", "safari", "other"],
    // More than the page shows.
    site: ["", "?", ...Array.from({ length: 101 }, (_, index) => `alpha-${index}.example.com`)],
  };
  const counts = Object.entries(names).flatMap(([part, all]) => all.map((name) => [`${part}:${name}`, 2]));
  const text = JSON.stringify({ "hour:09": 4, ...Object.fromEntries(counts) });
  await sql(`INSERT INTO details VALUES ('${first}', '2026-12-24', '${text}')`);
  await see("details", page);
  await see("details of a long range", `${page}?range=all`);
  await see("days without details", `${page}?from=2026-12-01&to=2026-12-12`);
  await see("details with a filter", `${page}?country=TW`);
  await post("/settings", { ...levels, statistics: "basic" });
  await see("details turned off", page);
  await see("settings after counting stopped", "/settings");
  await post("/settings", { ...levels, statistics: "off" });
  await see("requests without counting", "/");
  await see("settings without counting", "/settings");
  return pages;
}
