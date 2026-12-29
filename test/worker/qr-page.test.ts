import { env } from "cloudflare:workers";
import encodeQR from "qr";
import { describe, expect, test } from "vitest";
import { LARGEST_FILE, readPixels } from "../../src/qr/image.ts";
import { makeCode } from "../../src/qr/qr.ts";
import { withFault } from "../support/faults.ts";
import { Page } from "../support/page.ts";
import { type Color, drawPng } from "../support/png.ts";
import { adminGet, adminPost, create, edit } from "../support/site.ts";

// The page is used here as without scripts: the form is read from the HTML and sent as a browser would.

type Row = { dark: string; light: string; image: string | null };
const stored = () => env.DB.prepare("SELECT dark, light, image FROM qr_design").first<Row>();

const disc = (x: number, y: number): Color => (Math.hypot(x - 32, y - 32) < 30 ? [200, 90, 0, 255] : [0, 0, 0, 0]);
/** Like the corner of a code: a square ring around a square. */
const corner = (x: number, y: number): Color => {
  const place = Math.max(Math.abs(x - 34.5), Math.abs(y - 34.5)) / 10;
  return place < 1.5 || (place > 2.5 && place < 3.5) ? [0, 0, 0, 255] : [255, 255, 255, 255];
};
/** 27 squares, each 4 pixels wide. */
const code = encodeQR("https://other.example", "raw", { ecc: "low", border: 1 });
const qr = (x: number, y: number): Color =>
  code[Math.floor(y / 4)]?.[Math.floor(x / 4)] === true ? [0, 0, 0] : [255, 255, 255];

/** Sends the form on this page with a file, and maybe with other values in its fields. */
async function upload(page: Page, file: Uint8Array<ArrayBuffer> | null, values = {}): Promise<Page> {
  const form = new FormData();
  for (const [name, value] of page.fields("Save design", values)) if (name !== "file") form.append(name, value);
  form.append("file", new File(file ? [file] : [], file ? "logo.png" : ""));
  return Page.from(await adminPost("/qr", form), "/qr");
}

const shownImage = (page: Page) => Object.fromEntries(page.fields("Save design"))["image"];
const preview = (page: Page) => decodeURIComponent(page.attribute("img", "src").at(-1) ?? "");

describe("the page for the design", () => {
  test("saves two colors, which every code then has, and goes back to plain black", async () => {
    const link = await create("arch");
    const svg = async (query = "") => (await adminGet(`/links/${link.id}/qr.svg${query}`)).text();
    const before = await svg();
    let page = await Page.open("/qr");
    expect(() => page.fields("Back to plain black")).toThrow("has 0 of");
    page = await page.press("Save design", { dark: "#102040", light: "#FDF3E0" });
    expect(page.message()).toBe("Changes saved.");
    expect(await stored()).toStrictEqual({ dark: "#102040", light: "#fdf3e0", image: null });
    expect(preview(page)).toContain('fill="#102040"');
    expect(await svg()).toBe(before.replace("#fff", "#fdf3e0").replace("<path d", '<path fill="#102040" d'));
    expect(await svg("?plain")).toBe(before);

    page = await page.press("Back to plain black");
    expect(page.message()).toBe("Changes saved.");
    expect(await stored()).toBeNull();
    expect(await svg()).toBe(before);
  });

  test("black on white without an image is no design", async () => {
    await (await Page.open("/qr")).press("Save design", { dark: "#000001" });
    expect(await stored()).not.toBeNull();
    await (await Page.open("/qr")).press("Save design", { dark: "#000000" });
    expect(await stored()).toBeNull();
  });

  test("saves an uploaded PNG, keeps it when only a color changes, and removes it", async () => {
    // Nobody ticks the box away first, so a chosen file counts more than it.
    let page = await upload(await Page.open("/qr"), await drawPng(64, 64, disc));
    expect(page.message()).toBe("Changes saved.");
    const { image } = (await stored())!;
    expect([...(await readPixels(image!)).data.subarray((32 * 64 + 32) * 4)].slice(0, 4)).toStrictEqual([
      200, 90, 0, 255,
    ]);
    expect(preview(page)).toContain(`base64,${image}"`);
    const noImage = () => Object.fromEntries(page.fields("Save design"))["no_image"];
    expect(noImage()).toBeUndefined();

    page = await upload(page, null, { dark: "#102040" });
    expect(await stored()).toStrictEqual({ dark: "#102040", light: "#ffffff", image });
    page = await upload(page, null, { no_image: true });
    expect(await stored()).toStrictEqual({ dark: "#102040", light: "#ffffff", image: null });
    expect(shownImage(page)).toBe("");
    expect(noImage()).toBe("on");
  });

  test("a link's page says how wide its own code has to be printed", async () => {
    const link = await create("a-name-that-needs-a-larger-code-than-most-others");
    const said = async () => (await Page.open(`/links/${link.id}`)).text;
    const wide = async () => {
      const { smallestMillimeters } = makeCode(`https://go.localhost/q/${link.name}`, await stored());
      return `Print it at least ${(smallestMillimeters / 10).toFixed(1)} cm wide`;
    };
    const plain = await wide();
    expect(await said()).toContain(plain);
    await upload(await Page.open("/qr"), await drawPng(64, 64, disc));
    expect(await wide()).not.toBe(plain);
    expect(await said()).toContain(await wide());
  });

  test("saves nothing that phones cannot read, says why, and keeps what was typed", async () => {
    await (await Page.open("/qr")).press("Save design", { dark: "#102040" });
    const old = await stored();
    for (const [values, words] of [
      [{ dark: "#ffffff", light: "#102040" }, "The squares must be darker"],
      [{ dark: "#5a5a5a", light: "#ffffff" }, "The two colors are too similar"],
    ] as const) {
      const page = await (await Page.open("/qr")).press("Save design", values);
      expect([page.status, page.message()]).toStrictEqual([400, expect.stringContaining(`Not saved. ${words}`)]);
      expect(Object.fromEntries(page.fields("Save design"))).toMatchObject(values);
      expect(preview(page)).toContain(`<path fill="${values.dark}"`);
    }
    const page = await upload(await Page.open("/qr"), await drawPng(64, 64, disc), { dark: "#eeeeee" });
    expect([page.status, page.message()]).toStrictEqual([400, expect.stringContaining("too similar")]);
    // The image is still there, so another color can be tried without choosing it again.
    expect(shownImage(page)).not.toBe("");
    expect(await stored()).toStrictEqual(old);
    // A color that is none must not reach the preview, also beside a broken image.
    const broken = await upload(await Page.open("/qr"), new Uint8Array(9), { dark: "red" });
    expect([broken.status, broken.message()]).toStrictEqual([400, expect.stringContaining("Choose two colors")]);
  });

  test("takes any image, also one that looks like a part of a code or is one", async () => {
    const images: (string | null)[] = [];
    for (const drawing of [corner, qr]) {
      const page = await upload(await Page.open("/qr"), await drawPng(108, 108, drawing));
      expect(page.message()).toBe("Changes saved.");
      const { image } = (await stored())!;
      expect(preview(page)).toContain(`base64,${image}"`);
      // The new image replaces the one before.
      expect(images).not.toContain(image);
      images.push(image);
    }
  });

  test("stores only the picture, also of an image that the script sends", async () => {
    const file = String.fromCharCode(...(await drawPng(64, 64, disc)));
    const send = async (image: string) => {
      const form = new FormData();
      for (const [name, value] of (await Page.open("/qr")).fields("Save design")) form.append(name, value);
      form.set("image", btoa(image));
      form.delete("no_image");
      expect((await Page.from(await adminPost("/qr", form), "/qr")).message()).toBe("Changes saved.");
      return (await stored())!.image!;
    };
    const image = await send(`${file}<svg onload='alert(1)'/>`);
    expect(atob(image)).not.toContain("svg");
    expect(await send(file)).toBe(image);
  });

  test("refuses files that are no small PNG, and anything else the script or a stranger could send", async () => {
    await upload(await Page.open("/qr"), await drawPng(64, 64, disc));
    const old = await stored();
    const text = (value: string) => new TextEncoder().encode(value);
    const cut = (await drawPng(64, 64, disc)).slice(0, 200);
    for (const [file, words] of [
      [text('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), "not a PNG"],
      [await drawPng(129, 64, disc), "at most 128 × 128 pixels"],
      [new Uint8Array(LARGEST_FILE + 1), "at most 67,000 bytes"],
      [cut, "damaged"],
    ] as const) {
      const page = await upload(await Page.open("/qr"), file, { dark: "#102040" });
      expect([page.status, page.message()]).toStrictEqual([400, expect.stringContaining(words)]);
      expect(Object.fromEntries(page.fields("Save design"))).toMatchObject({ dark: "#102040", image: old!.image });
      // The script sends its PNG as text in another field, which must not be a way around the check.
      const form = { dark: "#000000", light: "#ffffff", image: btoa(String.fromCharCode(...file.slice(0, 60_000))) };
      const sent = await adminPost("/qr", form);
      expect(sent.status).toBe(400);
      expect(await stored()).toStrictEqual(old);
    }
    const good = { dark: "#000000", light: "#ffffff", image: "" };
    for (const wrong of [
      { image: '"/><script>alert(1)</script>' },
      { dark: "red" },
      { dark: '#000000"/><script>alert(1)</script>' },
      { light: "" },
    ]) {
      const answer = await adminPost("/qr", { ...good, ...wrong });
      expect(answer.status).toBe(400);
      expect(await answer.text()).not.toContain("alert(1)");
    }
    expect((await adminPost("/qr", { dark: "#000000" })).status).toBe(400);
    expect(await stored()).toStrictEqual(old);
  });

  test("a huge file is refused before it is read", async () => {
    const form = { dark: "#102040", light: "#ffffff", image: "" };
    const huge = await adminPost("/qr", form, { headers: { "content-length": "5000000" } });
    expect([huge.status, await huge.text()]).toStrictEqual([400, expect.stringContaining("at most 67,000 bytes")]);
    expect(await stored()).toBeNull();
  });

  test("says nothing about saving if the database failed", async () => {
    const form = { dark: "#102040", light: "#ffffff", image: "" };
    const answer = await adminPost("/qr", form, { db: withFault(env.DB, "fails", /INSERT INTO qr_design/) });
    expect(answer.status).toBe(500);
    expect(await stored()).toBeNull();
  });
});

describe("the page of a link", () => {
  test("loads the picture from its own address and still offers the plain code", async () => {
    const link = await create("arch");
    const address = `/links/${link.id}/qr.svg?change=${link.change_id}`;
    let page = await Page.open(`/links/${link.id}`);
    expect(page.attribute("img", "src").at(-1)).toBe(address);
    expect(page.attribute("a", "href").filter((href) => href.includes("plain"))).toStrictEqual([]);
    expect(page.attribute("a", "data-draw")).toStrictEqual([]);

    await upload(await Page.open("/qr"), await drawPng(64, 64, disc));
    const { image } = (await stored())!;
    const answer = await adminGet(`/links/${link.id}`);
    expect(await answer.text()).not.toContain(image!.slice(0, 100));
    page = await Page.open(`/links/${link.id}`);
    expect(page.attribute("img", "src").at(-1)).toBe(address);
    expect(page.text).toContain("This PNG has the colors but not the image.");
    // The whole code, with its edge, is this many squares wide. The script draws the PNG in a multiple of it.
    const picture = await (await adminGet(address)).text();
    expect(picture).toContain(`base64,${image}"`);
    expect(page.attribute("a", "data-draw")).toStrictEqual([/viewBox="0 0 (\d+)/.exec(picture)![1]]);
    await edit(link, { name: "after" });
    for (const [type, start] of [
      ["svg", "<svg"],
      ["png", "\u{fffd}PNG"],
    ] as const) {
      const plain = `/links/${link.id}/qr.${type}?change=${link.change_id}&plain`;
      expect(page.attribute("a", "href")).toContain(plain);
      const file = await adminGet(plain);
      expect(file.headers.get("content-disposition")).toBe(`attachment; filename="arch-qr.${type}"`);
      const content = new TextDecoder().decode(await file.arrayBuffer());
      expect(content.startsWith(start)).toBe(true);
      expect(content).not.toMatch(/<image|PLTE/);
    }
  });
});
