import { crc32, join, SIGNATURE, unpack, writePng } from "./png.ts";

/** The admin page draws a chosen picture this wide and high. */
const LARGEST_SIDE = 128;
/** Even pure noise of that size fits. As text it stays below the 100 KB that one SQL statement may have. */
export const LARGEST_FILE = 67_000;

export type ImageProblem =
  /** More than `LARGEST_FILE` bytes. */
  | "too-large"
  | "not-png"
  /** Wider or higher than `LARGEST_SIDE`. */
  | "size"
  /** A PNG, but not with 8 bits of red, green, blue and maybe opacity, line by line. */
  | "kind"
  | "damaged";

interface Opened {
  width: number;
  height: number;
  /** Bytes per pixel: 3, or 4 with opacity. */
  step: 3 | 4;
  header: Uint8Array;
  packed: Uint8Array;
  /** Each line starts with a byte that says how it was filtered. */
  lines: Uint8Array;
}

/**
 * Checks an uploaded PNG and keeps only its size and its pixels, as base64. Everything else in the file, such as the
 * place where a photo was taken, is dropped.
 */
export async function cleanImage(
  file: Uint8Array,
): Promise<{ image: string; problem?: never } | { image?: never; problem: ImageProblem }> {
  const opened = await open(file);
  if (typeof opened === "string") return { problem: opened };
  const clean = writePng([
    ["IHDR", opened.header],
    ["IDAT", opened.packed],
  ]);
  let text = "";
  // One call with all bytes would have more arguments than a function may get.
  for (let at = 0; at < clean.length; at += 8192) text += String.fromCharCode(...clean.subarray(at, at + 8192));
  return { image: btoa(text) };
}

async function open(file: Uint8Array): Promise<Opened | ImageProblem> {
  if (file.length > LARGEST_FILE) return "too-large";
  if (SIGNATURE.some((byte, index) => file[index] !== byte)) return "not-png";
  const view = new DataView(file.buffer, file.byteOffset, file.length);
  const packed: Uint8Array[] = [];
  let header: Uint8Array | undefined;
  let ended = false;
  for (let at = SIGNATURE.length; !ended;) {
    if (at + 12 > file.length) return "damaged";
    const end = at + 8 + view.getUint32(at);
    if (end + 4 > file.length || view.getUint32(end) !== crc32(file.subarray(at + 4, end))) return "damaged";
    const type = String.fromCharCode(...file.subarray(at + 4, at + 8));
    const data = file.subarray(at + 8, end);
    // The header must come first, and only once.
    if ((type === "IHDR") !== (header === undefined)) return "damaged";
    if (type === "IHDR") {
      if (data.length !== 13) return "damaged";
      header = data;
    } else if (type === "IDAT") packed.push(data);
    else if (type === "IEND") ended = true;
    // A capital first letter marks a part that is needed to show the picture. A palette is only a hint here.
    else if (/^[A-Z]/.test(type) && type !== "PLTE") return "damaged";
    at = end + 4;
  }
  if (!header) return "damaged";

  const sizes = new DataView(header.buffer, header.byteOffset);
  const [width, height] = [sizes.getUint32(0), sizes.getUint32(4)];
  if (width === 0 || height === 0) return "damaged";
  if (width > LARGEST_SIDE || height > LARGEST_SIDE) return "size";
  // 8 bits per color; 2 is RGB and 6 is RGBA; the zeros are the only packing and filtering there is, and no interlacing.
  const [bits, colors, ...rest] = header.subarray(8);
  if (bits !== 8 || (colors !== 2 && colors !== 6) || rest.some((byte) => byte !== 0)) return "kind";
  const step = colors === 2 ? 3 : 4;
  const stride = 1 + width * step;
  const joined = join(packed);
  const lines = await unpack(joined, stride * height);
  if (!lines) return "damaged";
  for (let at = 0; at < lines.length; at += stride) if ((lines[at] ?? 0) > 4) return "damaged";
  return { width, height, step, header, packed: joined, lines };
}

export interface Pixels {
  width: number;
  height: number;
  /** Red, green, blue and opacity of each pixel. */
  data: Uint8Array;
}

/** Reads an image that `cleanImage` made. */
export async function readPixels(image: string): Promise<Pixels> {
  const opened = await open(Uint8Array.from(atob(image), (letter) => letter.charCodeAt(0)));
  if (typeof opened === "string") throw new Error(`The saved image cannot be read: ${opened}`);
  const { width, height, step, lines } = opened;
  const stride = width * step;
  const data = new Uint8Array(width * height * 4).fill(255);
  // PNG saves the difference between a byte and what its neighbors to the left and above make likely. A line starts with
  // one empty pixel, because the first real one has nothing to its left.
  let above = new Uint8Array(step + stride);
  let line = new Uint8Array(step + stride);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    const filter = lines[start];
    line.set(lines.subarray(start + 1, start + 1 + stride), step);
    for (let x = step; x < line.length; x++) {
      const left = line[x - step] ?? 0;
      const up = above[x] ?? 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) guess = nearest(left, up, above[x - step] ?? 0);
      line[x] = (line[x] ?? 0) + guess;
    }
    for (let x = 0; x < width; x++)
      for (let part = 0; part < step; part++) data[(y * width + x) * 4 + part] = line[(x + 1) * step + part] ?? 0;
    [above, line] = [line, above];
  }
  return { width, height, data };
}

/** PNG's "Paeth" filter: the neighbor that is closest to left + up - corner. */
function nearest(left: number, up: number, corner: number): number {
  const toLeft = Math.abs(up - corner);
  const toUp = Math.abs(left - corner);
  const toCorner = Math.abs(left + up - 2 * corner);
  if (toLeft <= toUp && toLeft <= toCorner) return left;
  return toUp <= toCorner ? up : corner;
}
