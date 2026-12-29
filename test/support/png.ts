import { pack, writePng } from "../../src/qr/png.ts";

/** Red, green, blue and maybe opacity, from 0 to 255. */
export type Color = readonly number[];

/** The bytes at the start of a PNG that describe it. */
export function header(width: number, height: number, [bits, colors, interlaced]: readonly number[]): Uint8Array {
  const result = new Uint8Array(13);
  new DataView(result.buffer).setUint32(0, width);
  new DataView(result.buffer).setUint32(4, height);
  result.set([bits ?? 8, colors ?? 6, 0, 0, interlaced ?? 0], 8);
  return result;
}

/** The lines of a PNG. `filter` says how each line is written: 0 to 4, as the PNG standard numbers them. */
export function lines(width: number, height: number, color: (x: number, y: number) => Color, filter = 0): Uint8Array {
  const step = color(0, 0).length;
  const pixels = Uint8Array.from(
    Array.from({ length: width * height }, (_unused, at) => color(at % width, Math.floor(at / width))).flat(),
  );
  const byte = (at: number, y: number) => (at < 0 || y < 0 ? 0 : pixels[y * width * step + at]!);
  const result: number[] = [];
  for (let y = 0; y < height; y++) {
    result.push(filter);
    for (let at = 0; at < width * step; at++) {
      const [left, up, corner] = [byte(at - step, y), byte(at, y - 1), byte(at - step, y - 1)];
      const guess = left + up - corner;
      const closest = [left, up, corner].toSorted((a, b) => Math.abs(guess - a) - Math.abs(guess - b))[0] ?? 0;
      const expected = [0, left, up, Math.floor((left + up) / 2), closest][filter] ?? 0;
      result.push((byte(at, y) - expected) & 255);
    }
  }
  return Uint8Array.from(result);
}

/** A PNG with this color at each place. */
export async function drawPng(
  width: number,
  height: number,
  color: (x: number, y: number) => Color,
  filter = 0,
): Promise<Uint8Array<ArrayBuffer>> {
  const packed = await pack(Uint8Array.from(lines(width, height, color, filter)));
  return writePng([
    ["IHDR", header(width, height, [8, color(0, 0).length === 3 ? 2 : 6])],
    ["IDAT", packed],
  ]);
}
