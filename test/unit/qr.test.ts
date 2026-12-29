import { crc32, inflateSync } from "node:zlib";
import * as fc from "fast-check";
import decodeQR from "qr/decode.js";
import { expect, test } from "vitest";
import { makeCode, toPng, toSvg } from "../../src/qr/qr.ts";

/** Reads a black and white PNG back into pixels, checking each chunk's length and checksum on the way. */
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
  const data = new Uint8ClampedArray(width * width * 4);
  for (let y = 0; y < width; y++) {
    for (let x = 0; x < width; x++) {
      const white = (lines[y * stride + 1 + (x >> 3)]! >> (7 - (x & 7))) & 1;
      data.set([white * 255, white * 255, white * 255, 255], (y * width + x) * 4);
    }
  }
  return { width, height: width, data };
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
