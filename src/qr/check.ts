import decodeQR from "qr/decode.js";
import { type Pixels, readPixels } from "./image.ts";
import { type Design, imageField, isColor, makeCode, toRgb } from "./qr.ts";

export type DesignProblem =
  /** Not two colors written as #rrggbb. */
  | "color"
  /** The modules are lighter than the background. Many scanners cannot read that. */
  | "light-on-dark"
  /** Less than 7:1 between the two colors. */
  | "contrast"
  /** The image is a QR code itself, so a scanner could open that one. */
  | "image-is-code"
  /** The image has a ring with a dot, like the three corners of every code. Scanners would search there. */
  | "image-is-corner"
  /** A test code with this design could not be read. */
  | "unreadable";

const LEAST_CONTRAST = 7;

/**
 * Lengths of the test addresses. Each gives a code of another size, up to a name of 100 letters under the longest hostname
 * there can be (253), so a saved design still works when the links move to another hostname. Two neighboring sizes have an
 * equally wide place for the image, so one of them is enough. Between 177 and 364 no image ever made a difference.
 */
export const LENGTHS = [24, 44, 64, 98, 137, 177, 364];

/** Pixels per module in the test codes. A single miss can be bad luck, so a size fails only if all of these do. */
const SCALES = [2, 3, 4];

/** Says why codes with this design could be hard to scan, or null if it is fine. */
export async function checkDesign(design: Design): Promise<DesignProblem | null> {
  if (!isColor(design.dark) || !isColor(design.light)) return "color";
  const [dark, light] = [brightness(design.dark), brightness(design.light)];
  if (dark > light) return "light-on-dark";
  if ((light + 0.05) / (dark + 0.05) < LEAST_CONTRAST) return "contrast";
  if (!design.image) return null;
  const image = toGray(await readPixels(design.image), design.light);
  if (isCode(image)) return "image-is-code";
  if (hasCorner(image)) return "image-is-corner";
  return LENGTHS.every((length) => canBeRead(length, design, image)) ? null : "unreadable";
}

/** Relative luminance as WCAG defines it for contrast, from 0 to 1. */
function brightness(color: string): number {
  const [red, green, blue] = toRgb(color).map((value) => {
    const share = value / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** One byte per pixel, 0 is black. */
interface Gray {
  width: number;
  height: number;
  data: Uint8Array;
}

const gray = (red: number, green: number, blue: number): number => red * 0.299 + green * 0.587 + blue * 0.114;

/** The image as a scanner sees it: without color, on the background of the code. */
function toGray({ width, height, data }: Pixels, light: string): Gray {
  const behind = gray(...toRgb(light));
  const result = new Uint8Array(width * height);
  for (let i = 0; i < result.length; i++) {
    const at = i * 4;
    const value = gray(data[at] ?? 0, data[at + 1] ?? 0, data[at + 2] ?? 0);
    result[i] = behind + ((value - behind) * (data[at + 3] ?? 0)) / 255;
  }
  return { width, height, data: result };
}

/** The decoder takes a gray picture as "I420", a video format that starts with the brightness of every pixel. */
const read = ({ width, height, data }: Gray): string | null => {
  try {
    return decodeQR({ width, height, data }, { format: "I420" });
  } catch {
    return null; // This is how the decoder says that it found nothing.
  }
};

/**
 * Reads the image on its own, with the free edge that a code needs around it. Some scanners read a pale code that this
 * decoder misses, also beside something black. So it gets the image in pure black and white too, split at many limits.
 */
function isCode(image: Gray): boolean {
  const edge = 16;
  const [width, height] = [image.width + 2 * edge, image.height + 2 * edge];
  const framed = new Uint8Array(width * height).fill(255);
  for (let y = 0; y < image.height; y++)
    framed.set(image.data.subarray(y * image.width, (y + 1) * image.width), (y + edge) * width + edge);
  if (read({ width, height, data: framed }) !== null) return true;

  let before = 0;
  for (let limit = 8; limit < 256; limit += 16) {
    const data = framed.map((value) => (value < limit ? 0 : 255));
    const dark = data.reduce((sum, value) => sum + (value === 0 ? 1 : 0), 0);
    // Reading takes long, and a limit that turns hardly any more pixels dark cannot show a code that was not there.
    if (dark - before < image.data.length / 50) continue;
    before = dark;
    if (read({ width, height, data }) !== null) return true;
  }
  return false;
}

/** How dark a pixel must be to count as dark. Each scanner decides that in its own way, so three limits are tried. */
const LIMITS = [64, 128, 192];
/** Rings with a unit (a seventh of their width) below this share of the image are too small to disturb a scanner. */
const SMALLEST_UNIT = 2.5 / 128;

/**
 * Scanners find a code by its corners: a dark ring around a dark dot, which is dark, light, dark, light, dark in the
 * widths 1:1:3:1:1 in every direction. This looks for a place in the image where that crosses in a row and a column.
 */
function hasCorner(image: Gray): boolean {
  const { width, height } = image;
  const smallest = SMALLEST_UNIT * Math.max(width, height);
  return LIMITS.some((limit) => {
    for (let y = 0; y < height; y++) {
      const found = findRing(image, limit, y * width, 1, width, smallest, (x, unit) =>
        findRing(image, limit, Math.floor(x), width, height, smallest, (center, other) => {
          const sameSize = Math.max(unit, other) <= 2 * Math.min(unit, other);
          return sameSize && Math.abs(center - y) <= unit;
        }),
      );
      if (found) return true;
    }
    return false;
  });
}

/**
 * Follows a line of pixels and asks `accept` about every ring with a dot: where its middle is, and its unit, about a
 * seventh of its width. Scanners forgive a lot, so this does too. The limits come from codes with 2,300 images, most of
 * them rings: no code with an accepted image was missed by two of three programs. One side of the ring may have any
 * width, because rings that touch look like that. If both are wide, it is a light shape on a dark square, which is fine.
 */
function findRing(
  { data }: Gray,
  limit: number,
  start: number,
  step: number,
  length: number,
  smallest: number,
  accept: (center: number, unit: number) => boolean,
): boolean {
  // Where the last five changes between light and dark were: ring, gap, dot, gap, ring.
  let [ring, gap, dot, gap2, ring2] = [0, 0, 0, 0, 0];
  let changes = 0;
  let before = false;
  for (let at = 0; at <= length; at++) {
    const dark = at < length && (data[start + at * step] ?? 255) < limit;
    if (dark === before) continue;
    before = dark;
    changes++;
    const unit = (ring2 - gap) / 5;
    const thinner = Math.min(gap - ring, at - ring2);
    if (
      !dark &&
      changes >= 6 &&
      unit >= smallest &&
      Math.max(dot - gap, ring2 - gap2) <= 2.15 * unit &&
      thinner >= unit / 4 &&
      thinner <= unit * 2.5 &&
      accept((dot + gap2) / 2, unit)
    )
      return true;
    [ring, gap, dot, gap2, ring2] = [gap, dot, gap2, ring2, at];
  }
  return false;
}

function canBeRead(length: number, design: Design, image: Gray): boolean {
  const address = "https://".padEnd(length, "a1b2-c3d4/");
  const { modules } = makeCode(address, design);
  return SCALES.some((scale) => read(drawCode(modules, scale, design, image)) === address);
}

function drawCode(modules: boolean[][], scale: number, design: Design, image: Gray): Gray {
  const width = modules.length * scale;
  const [dark, light] = [gray(...toRgb(design.dark)), gray(...toRgb(design.light))];
  const data = new Uint8Array(width * width).fill(light);
  modules.forEach((row, moduleY) => {
    const start = moduleY * scale * width;
    for (let x = 0; x < width; x++) if (row[Math.floor(x / scale)]) data[start + x] = dark;
    for (let y = 1; y < scale; y++) data.copyWithin(start + y * width, start, start + width);
  });
  const field = imageField(modules.length);
  for (let y = 0; y < field.width * scale; y++) {
    const at = (field.start * scale + y) * width + field.start * scale;
    data.fill(light, at, at + field.width * scale);
  }
  drawImage(image, data, width, (field.start + 1) * scale, (field.width - 2) * scale);
  return { width, height: width, data };
}

/** Draws the image into a square, as wide as possible and in the middle, as the SVG does. */
function drawImage(image: Gray, picture: Uint8Array, pictureWidth: number, start: number, side: number): void {
  const scale = Math.max(image.width, image.height) / side;
  const [width, height] = [Math.round(image.width / scale), Math.round(image.height / scale)];
  const [left, top] = [start + ((side - width) >> 1), start + ((side - height) >> 1)];
  for (let y = 0; y < height; y++) {
    const [fromY, toY] = part(y, scale, image.height);
    for (let x = 0; x < width; x++) {
      const [fromX, toX] = part(x, scale, image.width);
      let sum = 0;
      for (let row = fromY; row < toY; row++)
        for (let column = fromX; column < toX; column++) sum += image.data[row * image.width + column] ?? 0;
      picture[(top + y) * pictureWidth + left + x] = sum / ((toY - fromY) * (toX - fromX));
    }
  }
}

/** The pixels of the image that one pixel of the picture covers: at least one. */
function part(at: number, scale: number, end: number): [number, number] {
  const from = Math.min(Math.floor(at * scale), end - 1);
  return [from, Math.max(from + 1, Math.min(Math.floor((at + 1) * scale), end))];
}
