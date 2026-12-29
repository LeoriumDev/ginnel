import { describe, expect, test } from "vitest";
import { checkColors } from "../../src/qr/check.ts";
import { cleanImage } from "../../src/qr/image.ts";
import { type Design, imageField, makeCode, toSvg } from "../../src/qr/qr.ts";
import { type Color, drawPng } from "../support/png.ts";
import { photograph, scan } from "../support/scan.ts";

const CLEAR = [0, 0, 0, 0];
const BLACK = [0, 0, 0, 255];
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

const plain = { dark: "#000000", light: "#ffffff", image: null };

test("the two colors need enough contrast, dark on light", () => {
  for (const wrong of ["", "red", "#fff", "#12345g", "#1234567", '#000000"/><script>', "#000000\n"]) {
    expect(checkColors(wrong, "#ffffff"), wrong).toBe("color");
    expect(checkColors("#000000", wrong), wrong).toBe("color");
  }
  expect(checkColors("#ffffff", "#000000")).toBe("light-on-dark");
  expect(checkColors("#777777", "#666666")).toBe("light-on-dark");
  expect(checkColors("#000000", "#000000")).toBe("contrast");
  // WCAG gives 7.00 and 6.90 for these grays on white.
  expect(checkColors("#595959", "#ffffff")).toBeNull();
  expect(checkColors("#5a5a5a", "#ffffff")).toBe("contrast");
  expect(checkColors("#0000FF", "#ffffff")).toBeNull();
  expect(checkColors("#ff0000", "#ffffff")).toBe("contrast");
});

/**
 * Lengths of addresses, each for another size of code, up to a name of 100 letters under the longest hostname there can
 * be (253). Two neighboring sizes have an equally wide place for the image, so one of them is enough.
 */
const LENGTHS = [24, 44, 64, 98, 137, 177, 364];

/** The number of modules on each side of the codes for these address lengths. */
const sizeOf = (length: number) => makeCode("a".repeat(length), { ...plain, image: "AAAA" }).modules.length;
const EVERY_LENGTH = Array.from({ length: 350 }, (_unused, index) => index + 15);

describe("every size of code", () => {
  test("has an image field as wide as in one of the codes that are read below, up to 177 letters and at the end", () => {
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

/** Pairs of rings with a dot, which look like the corners of a code. */
const rings = [0.2, 0.33, 0.5].flatMap((radius) =>
  [0.12, 0.35].flatMap((width) =>
    [0.16, 0.5].map((dot, index): [string, Drawing] => {
      const [left, right] = [radius, 1 - radius].map((x) => ring(x, 0.5, radius, width, dot, BLACK, index === 1));
      return [`rings ${radius} ${width} ${dot}`, together(left!, right!)];
    }),
  ),
);

const HARD: Record<string, Drawing> = {
  "the corner of a code": ring(0.5, 0.5, 0.5, 2 / 7, 3 / 7, BLACK, true),
  "a black square with a slot": (x, y) => (Math.abs(x - 0.5) < 0.22 && Math.abs(y - 0.5) < 0.09 ? CLEAR : BLACK),
};

test("all three programs read codes with the least contrast that is allowed", async () => {
  for (const [dark, light] of COLORS) {
    expect(checkColors(dark, light)).toBeNull();
    for (const address of ["https://go.example.com/q/a", `https://go.example.com/q/${"long-name/".repeat(9)}`]) {
      const svg = toSvg(makeCode(address, { dark, light, image: null }));
      const seen = await scan(await photograph(svg, 3));
      expect(seen, `${dark} on ${light}`).toStrictEqual({ qr: address, jsqr: address, zxing: address });
    }
  }
});

test("whatever the image shows, a program reads the address in a small and blurred picture", async () => {
  const images = [...Object.entries(ORDINARY), ...noise, ...rings, ...Object.entries(HARD)];
  let [read, two, turn] = [0, 0, 0];
  for (const [index, [name, drawing]] of images.entries()) {
    const [dark, light] = COLORS[index % COLORS.length]!;
    const design: Design = { dark, light, image: await toImage(drawing, 128, name === "photo" ? 50 : 128) };
    for (const length of LENGTHS) {
      turn++;
      const address = "https://go.example.com/q/".slice(0, length - 4).padEnd(length, `${turn}-abcdefg`);
      const seen = await scan(await photograph(toSvg(makeCode(address, design)), turn % 2 === 0 ? 4 : 3));
      const readers = Object.values(seen).filter((text) => text === address).length;
      expect(readers, `${name}, ${length} letters, ${dark} on ${light}`).toBeGreaterThan(0);
      read++;
      if (readers > 1) two++;
    }
  }
  expect(two / read).toBeGreaterThan(0.95);
}, 120_000);
