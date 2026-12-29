import { createHash } from "node:crypto";
import { crc32, inflateSync } from "node:zlib";
import * as fc from "fast-check";
import decodeQR from "qr/decode.js";
import { expect, test } from "vitest";
import { cleanImage } from "../../src/qr/image.ts";
import { imageField, makeCode, toPng, toSvg } from "../../src/qr/qr.ts";
import { drawPng } from "../support/png.ts";

/** Reads a PNG with two colors back into pixels, checking each chunk's length and checksum on the way. */
function readPng(png: Uint8Array) {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const chunks = new Map<string, Uint8Array>();
  for (let at = 8; at < png.length;) {
    const length = view.getUint32(at);
    chunks.set(new TextDecoder().decode(png.subarray(at + 4, at + 8)), png.subarray(at + 8, at + 8 + length));
    expect(view.getUint32(at + 8 + length)).toBe(crc32(png.subarray(at + 4, at + 8 + length)));
    at += 12 + length;
  }
  const header = chunks.get("IHDR")!;
  const width = new DataView(header.buffer, header.byteOffset).getUint32(0);
  const lines = inflateSync(chunks.get("IDAT")!);
  const stride = 1 + Math.ceil(width / 8);
  const [dark, light] = chunks.has("PLTE")
    ? [chunks.get("PLTE")!.subarray(0, 3), chunks.get("PLTE")!.subarray(3)]
    : [Uint8Array.of(0, 0, 0), Uint8Array.of(255, 255, 255)];
  const data = new Uint8ClampedArray(width * width * 4);
  for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) {
      const isLight = (lines[y * stride + 1 + (x >> 3)]! >> (7 - (x & 7))) & 1;
      data.set([...(isLight ? light : dark), 255], (y * width + x) * 4);
    }
  }
  return { width, height: width, data, header, lines, names: [...chunks.keys()] };
}

test("every downloaded PNG can be read back", async () => {
  const name = fc.stringMatching(/^[a-z0-9-]{1,40}(\/[a-z0-9]{1,30})?$/);
  await fc.assert(
    fc.property(name, async (value) => {
      const address = `https://go.example.com/q/${value}`;
      const code = makeCode(address);
      const image = readPng(await toPng(code));
      const scale = image.width / code.modules.length;
      // The middle and the edges of every module have its color, so nothing is moved or cut off.
      code.modules.forEach((row, y) =>
        row.forEach((dark, x) => {
          for (const at of [0, scale >> 1, scale - 1])
            if (image.data[((y * scale + at) * image.width + x * scale + at) * 4] !== (dark ? 0 : 255))
              throw new Error(`Wrong color in module ${x}, ${y}`);
        }),
      );
      expect(image.width).toBeGreaterThanOrEqual(1000);
      expect(decodeQR(image)).toBe(address);
    }),
    { numRuns: 25 },
  );
  // Reading 25 pictures of a million pixels takes a few seconds, and longer on a slow computer.
}, 60_000);

test("the SVG draws the same modules, with a margin of four", () => {
  const code = makeCode("https://go.example.com/q/arch");
  const size = code.modules.length;
  const drawn = Array.from({ length: size }, () => Array.from({ length: size }, () => false));
  for (const [, x, y, width] of toSvg(code).matchAll(/M(\d+) (\d+)h(\d+)v1/g)) {
    for (let i = 0; i < Number(width); i++) drawn[Number(y)]![Number(x) + i] = true;
  }
  expect(drawn).toStrictEqual(code.modules);
  for (let i = 0; i < size; i++) {
    for (const edge of [0, 1, 2, 3, size - 4, size - 1])
      expect([code.modules[edge]![i], code.modules[i]![edge]]).toStrictEqual([false, false]);
  }
  expect(code.smallestMillimeters).toBe(20);
  const long = makeCode(`https://go.example.com/q/${"a".repeat(100)}`);
  expect(long.smallestMillimeters).toBe(Math.ceil(long.modules.length / 2));
  expect(long.smallestMillimeters).toBeGreaterThan(20);
});

test("without a design, every code is exactly as in version 0.2", async () => {
  // A printed code and a new download of it must not differ. These sums were made with the code of version 0.2.
  const [svg, png] = [createHash("sha256"), createHash("sha256")];
  for (const length of [15, 30, 60, 120, 364]) {
    const code = makeCode("https://go.example.com/".padEnd(length, "a1b2-c3d4/").slice(0, length));
    svg.update(toSvg(code));
    const file = await toPng(code);
    // How well the pixels are packed depends on the runtime, so the unpacked ones are compared.
    const packed = new DataView(file.buffer).getUint32(33);
    png.update(file.subarray(0, 33)).update(inflateSync(file.subarray(41, 41 + packed)));
    png.update(file.subarray(45 + packed));
  }
  expect(svg.digest("hex")).toBe("21040c135cd3fd96d78a93d2398a55660f312783888e5656e8100a61e70fd67b");
  expect(png.digest("hex")).toBe("c224145209e43e4c34632364936967307efaef324a0f171769fbbc4ea1f4b6c0");
});

const COLORS = { dark: "#102040", light: "#FFF8e0" };

test("a design changes the colors of both files, but not the modules", async () => {
  const address = "https://go.example.com/q/arch";
  const code = makeCode(address, { ...COLORS, image: null });
  expect(code.modules).toStrictEqual(makeCode(address).modules);
  const svg = toSvg(makeCode(address))
    .replace('fill="#fff"', 'fill="#FFF8e0"')
    .replace("<path d", '<path fill="#102040" d');
  expect(toSvg(code)).toBe(svg);

  const image = readPng(await toPng(code));
  expect(image.names).toStrictEqual(["IHDR", "PLTE", "IDAT", "IEND"]);
  expect([...image.data.subarray(0, 4)]).toStrictEqual([0xff, 0xf8, 0xe0, 255]);
  expect(decodeQR(image)).toBe(address);
  const middle = 4.5 * (image.width / code.modules.length);
  const at = (Math.floor(middle) * image.width + Math.floor(middle)) * 4;
  expect([...image.data.subarray(at, at + 4)]).toStrictEqual([0x10, 0x20, 0x40, 255]);
});

test("an image is in the middle of the SVG, with a free edge and nothing under it", async () => {
  const { image } = await cleanImage(await drawPng(20, 20, () => [200, 0, 0]));
  const address = "https://go.example.com/q/arch";
  const code = makeCode(address, { ...COLORS, image: image! });
  const svg = toSvg(code);
  const { start, width } = imageField(code.modules.length);
  expect(svg).toContain(
    `<image x="${start + 1}" y="${start + 1}" width="${width - 2}" height="${width - 2}" xlink:href="data:image/png;base64,${image}"/>`,
  );
  const inside = (at: number) => at >= start && at < start + width;
  const drawn = code.modules.map((row) => row.map(() => false));
  for (const [, x, y, wide] of svg.matchAll(/M(\d+) (\d+)h(\d+)v1/g))
    for (let i = 0; i < Number(wide); i++) drawn[Number(y)]![Number(x) + i] = true;
  expect(drawn).toStrictEqual(code.modules.map((row, y) => row.map((dark, x) => dark && !(inside(x) && inside(y)))));
  // The PNG has no image, so all modules are there.
  expect(decodeQR(readPng(await toPng(code)))).toBe(address);
});

test("nothing but colors and an image can get into the SVG", () => {
  for (const wrong of [
    { ...COLORS, dark: '#000000"/><script>alert(1)</script>' },
    { ...COLORS, light: "red" },
    { ...COLORS, light: "#ffffff\n" },
    { ...COLORS, image: 'AAAA"/><script>alert(1)</script>' },
    { ...COLORS, image: "AAAA\n" },
    { ...COLORS, image: "data:image/svg+xml;base64,AAAA" },
  ])
    expect(() => toSvg(makeCode("https://go.example.com/q/a", { image: null, ...wrong }))).toThrow("Invalid design");
});
