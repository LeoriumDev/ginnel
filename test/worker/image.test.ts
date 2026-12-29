import * as fc from "fast-check";
import { describe, expect, test, vi } from "vitest";
import { checkDesign } from "../../src/qr/check.ts";
import { cleanImage, LARGEST_FILE, readPixels } from "../../src/qr/image.ts";
import { pack, writePng } from "../../src/qr/png.ts";
import { type Color, drawPng, header, lines } from "../support/png.ts";

const text = (value: string) => new TextEncoder().encode(value);
const toBytes = (base64: string) => Uint8Array.from(atob(base64), (letter) => letter.charCodeAt(0));

/** The parts of a PNG: name and number of bytes. */
function parts(png: Uint8Array): string[] {
  const view = new DataView(png.buffer, png.byteOffset);
  const found: string[] = [];
  for (let at = 8; at < png.length; at += 12 + view.getUint32(at))
    found.push(new TextDecoder().decode(png.subarray(at + 4, at + 8)));
  return found;
}

// Different in every pixel, so a mistake in any place shows.
const colorful = (x: number, y: number): Color => [
  (x * 7 + y) & 255,
  (x * y) & 255,
  (200 - y * 3) & 255,
  (x * 5) & 255,
];
const opaque = (x: number, y: number): Color => colorful(x, y).slice(0, 3);
// Close values, where the fifth filter often has to choose between two equally good neighbors.
const similar = (x: number, y: number): Color => [(x * x * 3 + y * 5) % 7, (x * y) % 5, (x + y * y * 3) % 6];
const small = () => drawPng(9, 6, colorful);

describe("an uploaded image", () => {
  test("keeps every pixel, whatever filter the program that made it used", async () => {
    for (const color of [colorful, opaque, similar]) {
      for (const filter of [0, 1, 2, 3, 4]) {
        const { image, problem } = await cleanImage(await drawPng(40, 30, color, filter));
        expect(problem).toBeUndefined();
        const pixels = await readPixels(image!);
        expect([pixels.width, pixels.height]).toStrictEqual([40, 30]);
        for (let y = 0; y < 30; y++)
          for (let x = 0; x < 40; x++) {
            const [red, green, blue, opacity = 255] = color(x, y);
            const at = (y * 40 + x) * 4;
            expect([...pixels.data.subarray(at, at + 4)]).toStrictEqual([red, green, blue, opacity]);
          }
      }
    }
  });

  test("may be 128 pixels of pure noise", async () => {
    const noise = crypto.getRandomValues(new Uint8Array(65_536));
    const color = (x: number, y: number) => [...noise.subarray((y * 128 + x) * 4, (y * 128 + x) * 4 + 4)];
    const { image } = await cleanImage(await drawPng(128, 128, color));
    // One SQL statement may have 100,000 bytes, and a restored backup writes the image with one.
    expect(image!.length).toBeLessThan(90_000);
    expect((await readPixels(image!)).data).toStrictEqual(noise);
  });

  test("loses everything that is not needed to show it", async () => {
    const packed = await pack(Uint8Array.from(lines(9, 6, opaque)));
    const file = writePng([
      ["IHDR", header(9, 6, [8, 2])],
      ["tEXt", text("Comment\0<script>alert(1)</script>")],
      ["PLTE", Uint8Array.of(1, 2, 3)],
      ["eXIf", text("a place on earth")],
      // The pixels may be spread over several parts.
      ["IDAT", packed.subarray(0, 20)],
      ["IDAT", packed.subarray(20)],
      ["tIME", new Uint8Array(7)],
    ]);
    const hidden = new Uint8Array([...file, ...text("<svg onload='alert(1)'/>")]);
    const { image } = await cleanImage(hidden);
    expect(image).toBe((await cleanImage(await drawPng(9, 6, opaque))).image);
    expect(parts(toBytes(image!))).toStrictEqual(["IHDR", "IDAT", "IEND"]);
  });

  test("is refused with a reason if it does not fit", async () => {
    const packed = await pack(Uint8Array.from(lines(9, 6, colorful)));
    const file = (type: readonly number[], width = 9, height = 6) =>
      writePng([
        ["IHDR", header(width, height, type)],
        ["IDAT", packed],
      ]);
    const problems = {
      nothing: [new Uint8Array(), "not-png"],
      "an SVG named PNG": [text('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), "not-png"],
      "a JPEG": [Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70), "not-png"],
      "too many bytes": [new Uint8Array([...(await small()), ...new Uint8Array(LARGEST_FILE)]), "too-large"],
      "too wide": [await drawPng(129, 1, colorful), "size"],
      "too high": [await drawPng(1, 129, colorful), "size"],
      "a huge size and few bytes": [file([8, 6], 4_000_000_000, 4_000_000_000), "size"],
      "16 bits": [file([16, 6]), "kind"],
      "a color table": [file([8, 3]), "kind"],
      "only gray": [file([8, 0]), "kind"],
      interlaced: [file([8, 6, 1]), "kind"],
    } as const;
    for (const [name, [bytes, problem]] of Object.entries(problems))
      expect(await cleanImage(bytes), name).toStrictEqual({ problem });
  });

  test("is refused if it is damaged", async () => {
    const good = await small();
    const raw = lines(9, 6, colorful);
    const packed = await pack(Uint8Array.from(raw));
    const top = ["IHDR", header(9, 6, [8, 6])] as const;
    const wrongFilter = Uint8Array.from(raw);
    wrongFilter[1 + 9 * 4] = 5;
    const wrongSum = Uint8Array.from(good);
    wrongSum[good.length - 13]! ^= 1; // The last byte before the end part.
    const files = {
      "wrong checksum": wrongSum,
      "no pixels": writePng([top]),
      "no size": writePng([["IDAT", packed]]),
      "two sizes": writePng([top, top, ["IDAT", packed]]),
      "a short header": writePng([
        ["IHDR", top[1].subarray(0, 12)],
        ["IDAT", packed],
      ]),
      "no width": writePng([
        ["IHDR", header(0, 6, [8, 6])],
        ["IDAT", packed],
      ]),
      "a needed part nobody knows": writePng([top, ["ABCD", new Uint8Array(1)], ["IDAT", packed]]),
      "one byte missing": writePng([top, ["IDAT", await pack(Uint8Array.from(raw.subarray(1)))]]),
      "one byte more": writePng([top, ["IDAT", await pack(new Uint8Array([...raw, 0]))]]),
      "something behind the packed pixels": writePng([top, ["IDAT", new Uint8Array([...packed, 1, 2, 3])]]),
      "packed data cut": writePng([top, ["IDAT", packed.subarray(0, -5)]]),
      "not packed at all": writePng([top, ["IDAT", raw]]),
      "a filter that does not exist": writePng([top, ["IDAT", await pack(wrongFilter)]]),
    };
    for (const [name, bytes] of Object.entries(files))
      expect(await cleanImage(bytes), name).toStrictEqual({ problem: "damaged" });
    for (let length = 8; length < good.length; length++)
      expect(await cleanImage(good.subarray(0, length))).toStrictEqual({ problem: "damaged" });
  });

  test("stops unpacking when more comes out than its size allows", async () => {
    const huge = writePng([
      ["IHDR", header(9, 6, [8, 6])],
      ["IDAT", await pack(new Uint8Array(50_000_000))],
    ]);
    expect(huge.length).toBeLessThan(LARGEST_FILE);
    let unpacked = 0;
    const Original = DecompressionStream;
    class Counting {
      readonly writable: WritableStream;
      readonly readable: ReadableStream;
      constructor(format: ConstructorParameters<typeof DecompressionStream>[0]) {
        const real = new Original(format);
        const count = new TransformStream<Uint8Array, Uint8Array>({
          transform(bytes, next) {
            unpacked += bytes.length;
            next.enqueue(bytes);
          },
        });
        this.writable = real.writable;
        this.readable = real.readable.pipeThrough(count);
      }
    }
    vi.stubGlobal("DecompressionStream", Counting);
    try {
      expect(await cleanImage(huge)).toStrictEqual({ problem: "damaged" });
    } finally {
      vi.unstubAllGlobals();
    }
    expect(unpacked).toBeGreaterThan(0);
    expect(unpacked).toBeLessThan(1_000_000);
  });

  test("is either refused or clean, whatever bytes are changed", async () => {
    const good = await small();
    const change = fc.tuple(fc.nat(good.length - 1), fc.integer({ min: 0, max: 255 }));
    await fc.assert(
      fc.property(fc.array(change, { minLength: 1, maxLength: 4 }), async (changes) => {
        const file = Uint8Array.from(good);
        for (const [at, value] of changes) file[at] = value;
        const { image } = await cleanImage(file);
        if (image !== undefined) expect(parts(toBytes(image))).toStrictEqual(["IHDR", "IDAT", "IEND"]);
      }),
      { numRuns: 300 },
    );
  });

  test("can be checked in Cloudflare's runtime", async () => {
    const { image } = await cleanImage(await drawPng(128, 128, (x, y) => [x * 2, y * 2, 90]));
    expect(await checkDesign({ dark: "#000000", light: "#ffffff", image: image! })).toBeNull();
  });
});
