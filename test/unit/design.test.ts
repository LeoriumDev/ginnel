import encodeQR from "qr";
import { describe, expect, test } from "vitest";
import { checkDesign, LENGTHS } from "../../src/qr/check.ts";
import { cleanImage } from "../../src/qr/image.ts";
import { type Design, imageField, makeCode, toSvg } from "../../src/qr/qr.ts";
import { type Color, drawPng } from "../support/png.ts";
import { photograph, scan } from "../support/scan.ts";

const CLEAR = [0, 0, 0, 0];
const BLACK = [0, 0, 0, 255];
const GRAY = [90, 90, 90, 255];
const GREEN = [0, 110, 60, 255];
const ORANGE = [200, 90, 0, 255];

/** Gives the color at a place, both from 0 to 1. */
type Drawing = (x: number, y: number) => Color;

/** An image as the admin page would send it. Four samples per pixel make soft edges, as a browser does. */
async function toImage(drawing: Drawing, width = 128, height = 128): Promise<string> {
  const file = await drawPng(width, height, (x, y) => {
    const samples = [0.25, 0.75].flatMap((a) => [0.25, 0.75].map((b) => drawing((x + a) / width, (y + b) / height)));
    const opacity = samples.reduce((sum, color) => sum + color[3]!, 0);
    const mix = (part: number) => samples.reduce((sum, color) => sum + color[part]! * color[3]!, 0) / (opacity || 1);
    return [mix(0), mix(1), mix(2), opacity / 4].map(Math.floor);
  });
  const { image, problem } = await cleanImage(file);
  if (problem) throw new Error(problem);
  return image;
}

/** A dot with a ring around it. The width of the ring and the size of the dot are parts of the radius. */
const ring =
  (
    centerX: number,
    centerY: number,
    radius: number,
    width: number,
    dot: number,
    color: Color,
    square = false,
  ): Drawing =>
  (x, y) => {
    const [across, down] = [Math.abs(x - centerX) / radius, Math.abs(y - centerY) / radius];
    const distance = square ? Math.max(across, down) : Math.hypot(across, down);
    return distance < dot || (distance > 1 - width && distance <= 1) ? color : CLEAR;
  };
const together =
  (...drawings: Drawing[]): Drawing =>
  (x, y) =>
    drawings.map((drawing) => drawing(x, y)).find((color) => color[3] !== 0) ?? CLEAR;

const code = encodeQR("https://other.example", "raw", { ecc: "low", border: 1 });
const isDark = (x: number, y: number) => code[Math.floor(y * code.length)]?.[Math.floor(x * code.length)] === true;

const plain = { dark: "#000000", light: "#ffffff", image: null };

// Drawing the images takes a few seconds on a slow computer.
describe("the check before saving", { timeout: 30_000 }, () => {
  test("wants two colors with enough contrast, dark on light", async () => {
    const check = (dark: string, light: string) => checkDesign({ dark, light, image: null });
    for (const wrong of ["", "red", "#fff", "#12345g", "#1234567", '#000000"/><script>', "#000000\n"]) {
      expect(await check(wrong, "#ffffff"), wrong).toBe("color");
      expect(await check("#000000", wrong), wrong).toBe("color");
    }
    expect(await check("#ffffff", "#000000")).toBe("light-on-dark");
    expect(await check("#777777", "#666666")).toBe("light-on-dark");
    expect(await check("#000000", "#000000")).toBe("contrast");
    // WCAG gives 7.00 and 6.90 for these grays on white.
    expect(await check("#595959", "#ffffff")).toBeNull();
    expect(await check("#5a5a5a", "#ffffff")).toBe("contrast");
    expect(await check("#0000FF", "#ffffff")).toBeNull();
    expect(await check("#ff0000", "#ffffff")).toBe("contrast");
  });

  test("refuses an image that is a code, dark on light or the other way around", async () => {
    const dark = await toImage((x, y) => (isDark(x, y) ? BLACK : CLEAR));
    const light = await toImage((x, y) => (isDark(x, y) ? [255, 255, 255, 255] : BLACK));
    for (const image of [dark, light]) expect(await checkDesign({ ...plain, image })).toBe("image-is-code");
  });

  test("refuses a pale code, which some scanners read although others do not", async () => {
    for (const shade of [200, 215, 230, 245]) {
      const pale: Drawing = (x, y) => (isDark(x, y) ? [shade, shade, shade, 255] : CLEAR);
      const dot: Drawing = (x, y) => (x < 0.01 && y < 0.01 ? BLACK : pale(x, y));
      const caption: Drawing = (x, y) => {
        if (y < 0.85) return x < 0.85 ? pale(x / 0.85, y / 0.85) : CLEAR;
        return y > 0.9 && Math.floor(x * 20) % 2 === 0 ? BLACK : CLEAR;
      };
      for (const [name, drawing] of Object.entries({ pale, dot, caption }))
        expect(await checkDesign({ ...plain, image: await toImage(drawing) }), `${name} ${shade}`).toBe(
          "image-is-code",
        );
    }
    const onBlack = await toImage((x, y) => {
      if (x > 0.98 && y > 0.98) return [255, 255, 255, 255];
      return isDark(x, y) ? BLACK : [60, 60, 60, 255];
    });
    expect(await checkDesign({ ...plain, image: onBlack })).toBe("image-is-code");
  });

  test("refuses rings with a dot in all common shapes", async () => {
    const rings: Record<string, Drawing> = {
      "like the corner of a code": ring(0.5, 0.5, 0.5, 2 / 7, 3 / 7, BLACK, true),
      "round, not in the middle": ring(0.35, 0.6, 0.3, 0.28, 0.43, BLACK),
      "thin with a small dot": ring(0.5, 0.5, 0.45, 0.1, 0.3, BLACK),
      "fat with a large dot": ring(0.5, 0.5, 0.45, 0.3, 0.5, GREEN),
      "two side by side": together(ring(0.25, 0.5, 0.24, 0.3, 0.4, BLACK), ring(0.75, 0.5, 0.24, 0.3, 0.4, BLACK)),
      "two that touch": together(
        ring(0.25, 0.5, 0.25, 0.3, 0.4, GRAY, true),
        ring(0.75, 0.5, 0.25, 0.3, 0.4, GRAY, true),
      ),
      "with three rings": (x, y) =>
        [0, 2, 4].includes(Math.floor(Math.hypot(x - 0.5, y - 0.5) * 10)) ? ORANGE : CLEAR,
      "like a record": ring(0.3, 0.3, 0.25, 0.42, 0.25, BLACK),
      "gray with a very wide edge": ring(0.35, 0.35, 0.3, 0.47, 0.34, GRAY, true),
      "light gray": ring(0.5, 0.5, 0.45, 0.28, 0.43, [170, 170, 170, 255]),
    };
    const [dark, onDark] = [ring(0.5, 0.5, 0.45, 0.28, 0.43, BLACK), [100, 100, 100, 255]];
    rings["black on dark gray"] = (x, y) => (dark(x, y)[3] === 0 ? onDark : BLACK);
    for (const [name, drawing] of Object.entries(rings))
      expect(await checkDesign({ ...plain, image: await toImage(drawing) }), name).toBe("image-is-corner");
  });

  test("refuses an image that keeps a code of some size from being read", async () => {
    const box = (x: number, y: number, wide: number, high: number) =>
      Math.abs(x - 0.5) < wide && Math.abs(y - 0.5) < high;
    const image = await toImage((x, y) => (box(x, y, 0.33, 0.33) && !box(x, y, 0.22, 0.09) ? BLACK : CLEAR));
    expect(await checkDesign({ ...plain, image })).toBe("unreadable");
  });

  test("measures the image on the chosen background", async () => {
    // A light gray ring shows on white, but not on a gray background.
    const image = await toImage(ring(0.5, 0.5, 0.45, 0.28, 0.43, [185, 185, 185, 255]));
    expect(await checkDesign({ ...plain, image })).toBe("image-is-corner");
    expect(await checkDesign({ ...plain, light: "#bbbbbb", image })).toBeNull();
    // Half transparent black is gray on white.
    const glass = await toImage(ring(0.5, 0.5, 0.45, 0.28, 0.43, [0, 0, 0, 120]));
    expect(await checkDesign({ ...plain, image: glass })).toBe("image-is-corner");
  });
});

/** The number of modules on each side of the codes for these address lengths. */
const sizeOf = (length: number) => makeCode("a".repeat(length), { ...plain, image: "AAAA" }).modules.length;
const EVERY_LENGTH = Array.from({ length: 350 }, (_unused, index) => index + 15);

describe("every size of code", () => {
  test("has an image field as wide as in one of the codes that are checked, up to 177 letters and at the end", () => {
    const checked = new Set(LENGTHS.map((length) => imageField(sizeOf(length)).width));
    for (const length of EVERY_LENGTH.filter((value) => value <= 177 || value > 338))
      expect(checked, String(length)).toContain(imageField(sizeOf(length)).width);
    for (const length of EVERY_LENGTH) {
      const size = sizeOf(length);
      const { start, width } = imageField(size);
      expect([start * 2 + width, width % 2]).toStrictEqual([size, 1]);
      expect(width / (size - 8)).toBeLessThanOrEqual(0.25);
    }
  });

  test("can be repaired even if each module under the image is wrong", async () => {
    const lengths = new Map(EVERY_LENGTH.map((length) => [sizeOf(length), length]));
    expect(lengths.size).toBe(18);
    for (const length of lengths.values()) {
      const address = "https://".padEnd(length, "a1b2-c3d4/");
      const wrong = makeCode(address, { ...plain, image: "AAAA" });
      const { start, width } = imageField(wrong.modules.length);
      for (let y = start; y < start + width; y++)
        for (let x = start; x < start + width; x++) wrong.modules[y]![x] = !wrong.modules[y]![x];
      const { jsqr, zxing } = await scan(await photograph(toSvg({ ...wrong, design: plain }), 4));
      expect([jsqr, zxing], String(length)).toContain(address);
    }
  }, 30_000);
});

const COLORS = [
  ["#000000", "#ffffff"],
  ["#102040", "#ffffff"],
  ["#5a0f1e", "#fdf3e0"],
  ["#000000", "#ffd400"],
  ["#3a1470", "#e8f0ff"],
  ["#595959", "#ffffff"],
  ["#0000ff", "#ffffff"],
] as const;

const letter = (x: number, y: number) => {
  // A bold "A": two slanted lines and a bar.
  const slant = Math.abs(Math.abs(x - 0.5) - (y - 0.1) * 0.45);
  return (y > 0.1 && y < 0.9 && slant < 0.09) || (y > 0.55 && y < 0.7 && Math.abs(x - 0.5) < y * 0.4);
};
/** Always the same "random" value for a square of the image. */
const chance = (x: number, y: number, part: number) =>
  ((Math.sin(x * 127.1 + y * 311.7 + part * 74.7) * 43758.5) % 1) ** 2;
const ORDINARY: Record<string, Drawing> = {
  letter: (x, y) => (letter(x, y) ? BLACK : CLEAR),
  "light letter on a dark square": (x, y) => (letter(x * 1.5 - 0.25, y * 1.5 - 0.25) ? [255, 255, 255, 255] : GREEN),
  disc: (x, y) => (Math.hypot(x - 0.5, y - 0.5) < 0.5 ? ORANGE : CLEAR),
  "black square": () => BLACK,
  heart: (x, y) => {
    const [a, b] = [(x - 0.5) * 2.6, (0.55 - y) * 2.6];
    return (a * a + b * b - 1) ** 3 - a * a * b ** 3 < 0 ? [200, 20, 40, 255] : CLEAR;
  },
  stripes: (x) => (Math.floor(x * 7) % 2 === 0 ? BLACK : CLEAR),
  checks: (x, y) => ((Math.floor(x * 4) + Math.floor(y * 4)) % 2 === 0 ? BLACK : CLEAR),
  photo: (x, y) => [x * 255, y * 255, Math.abs(Math.sin(x * 9 + y * 5)) * 255, 255],
  "empty ring": ring(0.5, 0.5, 0.5, 0.2, 0, BLACK),
};

const noise = [4, 9, 16, 24, 40].map((count): [string, Drawing] => [
  `noise ${count}`,
  (x, y) => [0, 1, 2].map((part) => chance(Math.floor(x * count), Math.floor(y * count), part) * 255).concat(255),
]);

/** Pairs of rings from thin to fat with dots from small to large. Many are refused; the others must be readable. */
const rings = [0.2, 0.33, 0.5].flatMap((radius) =>
  [0.06, 0.12, 0.2, 0.35].flatMap((width) =>
    [0.08, 0.16, 0.3, 0.5, 0.75].map((dot, index): [string, Drawing] => {
      const [color, square] = [[BLACK, GRAY, GREEN, ORANGE][index % 4]!, index % 2 === 1];
      const [left, right] = [radius, 1 - radius].map((x) => ring(x, 0.5, radius, width, dot, color, square));
      return [`rings ${radius} ${width} ${dot}`, together(left!, right!)];
    }),
  ),
);

test("all three programs read codes with the least contrast that is allowed", async () => {
  for (const [dark, light] of COLORS) {
    expect(await checkDesign({ dark, light, image: null })).toBeNull();
    for (const address of ["https://go.example.com/q/a", `https://go.example.com/q/${"long-name/".repeat(9)}`]) {
      const svg = toSvg(makeCode(address, { dark, light, image: null }));
      const seen = await scan(await photograph(svg, 3));
      expect(seen, `${dark} on ${light}`).toStrictEqual({ qr: address, jsqr: address, zxing: address });
    }
  }
});

test("what the check accepts can be read by at least two of three programs in a small and blurred picture", async () => {
  const images = [...Object.entries(ORDINARY), ...noise, ...rings];
  const misses = { qr: 0, jsqr: 0, zxing: 0 };
  let [accepted, read, turn] = [0, 0, 0];
  for (const [index, [name, drawing]] of images.entries()) {
    const [dark, light] = COLORS[index % COLORS.length]!;
    const design: Design = { dark, light, image: await toImage(drawing, 128, name === "photo" ? 50 : 128) };
    const problem = await checkDesign(design);
    if (name in ORDINARY) expect(problem, name).toBeNull();
    if (problem) continue;
    accepted++;
    for (const length of LENGTHS) {
      turn++;
      const address = "https://go.example.com/q/".slice(0, length - 4).padEnd(length, `${turn}-abcdefg`);
      const seen = await scan(await photograph(toSvg(makeCode(address, design)), turn % 2 === 0 ? 4 : 3));
      const missed = (["qr", "jsqr", "zxing"] as const).filter((reader) => seen[reader] !== address);
      for (const reader of missed) misses[reader]++;
      expect(missed.length, `${name}, ${length} letters, ${dark} on ${light}: missed by ${missed.join()}`).toBeLessThan(
        2,
      );
      read++;
    }
  }
  expect(accepted).toBeGreaterThan(20);
  // One program alone may miss a code now and then.
  for (const [reader, count] of Object.entries(misses)) expect(count / read, reader).toBeLessThan(0.02);
}, 120_000);
