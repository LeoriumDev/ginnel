import { readFile } from "node:fs/promises";
import jsqr from "jsqr";
import decodeQR from "qr/decode.js";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import { readPixels } from "../../src/qr/image.ts";
import { toRgb } from "../../src/qr/qr.ts";

// Without this, the package would download the file from a server.
const file = await readFile("node_modules/zxing-wasm/dist/reader/zxing_reader.wasm");
prepareZXingModule({ overrides: { wasmBinary: new Uint8Array(file).buffer } });

interface Picture {
  width: number;
  height: number;
  data: Uint8ClampedArray<ArrayBuffer>;
}

/** Pixels per module before the picture is made smaller. */
const SHARP = 6;

/** Draws an SVG made by `toSvg`, from its text alone, so a mistake in that text is seen here. */
async function draw(svg: string): Promise<Picture> {
  const size = Number(/viewBox="0 0 (\d+) /.exec(svg)![1]);
  const width = size * SHARP;
  const data = new Uint8ClampedArray(width * width * 4).fill(255);
  const fill = (
    x: number,
    y: number,
    wide: number,
    high: number,
    color: (x: number, y: number) => readonly number[],
  ) => {
    for (let row = y * SHARP; row < (y + high) * SHARP; row++)
      for (let column = x * SHARP; column < (x + wide) * SHARP; column++) {
        const at = (row * width + column) * 4;
        const [red = 0, green = 0, blue = 0, opacity = 255] = color(column - x * SHARP, row - y * SHARP);
        for (const [part, value] of [red, green, blue].entries())
          data[at + part] = ((data[at + part] ?? 0) * (255 - opacity) + value * opacity) / 255;
      }
  };
  const [light, dark] = [...svg.matchAll(/ fill="(#[0-9a-f]{6})"/g)].map((match) => toRgb(match[1]!));
  fill(0, 0, size, size, () => light!);
  for (const [, x, y, wide] of svg.matchAll(/M(\d+) (\d+)h(\d+)v1/g))
    fill(Number(x), Number(y), Number(wide), 1, () => dark!);
  const found = /<image x="(\d+)" y="(\d+)" width="(\d+)" height="\3" .*base64,([^"]+)"/.exec(svg);
  if (found) {
    const image = await readPixels(found[4]!);
    const side = Number(found[3]);
    const scale = Math.max(image.width, image.height) / (side * SHARP);
    fill(Number(found[1]), Number(found[2]), side, side, (x, y) => {
      const column = Math.floor((x + 0.5) * scale - (Math.max(image.width, image.height) - image.width) / 2);
      const row = Math.floor((y + 0.5) * scale - (Math.max(image.width, image.height) - image.height) / 2);
      if (column < 0 || row < 0 || column >= image.width || row >= image.height) return [0, 0, 0, 0];
      const at = (row * image.width + column) * 4;
      return [...image.data.subarray(at, at + 4)];
    });
  }
  return { width, height: width, data };
}

/**
 * The code as a phone could see it from some distance: only this many pixels per module, and slightly blurred, because
 * each pixel also takes in half of its neighbors.
 */
export async function photograph(svg: string, pixels: number): Promise<Picture> {
  const sharp = await draw(svg);
  const width = Math.round((sharp.width / SHARP) * pixels);
  const scale = sharp.width / width;
  const data = new Uint8ClampedArray(width * width * 4).fill(255);
  const stride = sharp.width + 1;
  for (const part of [0, 1, 2]) {
    // Each number is the sum of everything to the left and above, so the sum of any rectangle takes four of them.
    const sums = new Float64Array(stride * stride);
    for (let y = 1; y < stride; y++)
      for (let x = 1, line = 0; x < stride; x++) {
        line += sharp.data[((y - 1) * sharp.width + x - 1) * 4 + part]!;
        sums[y * stride + x] = sums[(y - 1) * stride + x]! + line;
      }
    const edge = (at: number) => Math.min(sharp.width, Math.max(0, Math.round(at * scale)));
    for (let y = 0; y < width; y++)
      for (let x = 0; x < width; x++) {
        const [left, right, top, bottom] = [edge(x - 0.5), edge(x + 1.5), edge(y - 0.5), edge(y + 1.5)];
        const sum =
          sums[bottom * stride + right]! -
          sums[bottom * stride + left]! -
          sums[top * stride + right]! +
          sums[top * stride + left]!;
        data[(y * width + x) * 4 + part] = sum / ((right - left) * (bottom - top));
      }
  }
  return { width, height: width, data };
}

/** What three programs, written by different people, read in a picture. */
export async function scan(picture: Picture): Promise<{ qr: string; jsqr: string; zxing: string }> {
  let qr = "";
  try {
    qr = decodeQR(picture);
  } catch {
    // Nothing found.
  }
  const { data, width, height } = picture;
  // Without "dontInvert" it would also look for light codes on dark, which not every scanner does.
  const jsqrResult = jsqr(data, width, height, { inversionAttempts: "dontInvert" });
  const found = await readBarcodes({ data, width, height, colorSpace: "srgb" }, { formats: ["QRCode"] });
  return { qr, jsqr: jsqrResult?.data ?? "", zxing: found.map((code) => code.text).join(" and ") };
}
