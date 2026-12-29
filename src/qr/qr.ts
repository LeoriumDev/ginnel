import encodeQR from "qr";
import { pack, writePng } from "./png.ts";

/** Empty border that scanners need, in modules (the small squares of a code). */
const MARGIN = 4;

/** How all codes look. Without one they are black on white. */
export interface Design {
  /** Color of the modules, as #rrggbb. */
  dark: string;
  /** Color behind them, as #rrggbb. */
  light: string;
  /** A PNG from `cleanImage`, or null. */
  image: string | null;
}

export interface Code {
  /** True is a dark module. Includes the margin. */
  modules: boolean[][];
  design: Design | null;
  /** Smallest sensible printed width. Half a millimeter per module suits office printers and phones. */
  smallestMillimeters: number;
}

export function makeCode(address: string, design: Design | null = null): Code {
  // An image hides modules. With "high", a scanner can repair almost a third of a code.
  const modules = encodeQR(address, "raw", { ecc: design?.image ? "high" : "medium", border: MARGIN });
  return { modules, design, smallestMillimeters: Math.max(20, Math.ceil(modules.length / 2)) };
}

export const isColor = (text: string): boolean => /^#[0-9a-f]{6}$/i.test(text);

/** Red, green and blue of a color such as #1a2b3c, from 0 to 255. */
export const toRgb = (color: string): [number, number, number] => {
  const value = parseInt(color.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
};

/**
 * The square in the middle that is kept free for the image, in modules. It is at most a quarter as wide as the code,
 * without the margin: wider ones made codes that some scanners could not read.
 */
export function imageField(size: number): { start: number; width: number } {
  const inside = size - 2 * MARGIN;
  let width = Math.floor(inside / 4);
  // Codes have an odd number of modules, so only an odd field is exactly in the middle.
  if (width % 2 === 0) width--;
  return { start: (size - width) / 2, width };
}

export function toSvg({ modules, design }: Code): string {
  const size = modules.length;
  const field = design?.image ? imageField(size) : { start: 0, width: 0 };
  const inField = (at: number) => at >= field.start && at < field.start + field.width;
  let path = "";
  modules.forEach((row, y) => {
    // Neighboring modules become one bar, because printers can leave hairlines between squares.
    for (let x = 0; x < size; x++) {
      let width = 0;
      while (row[x + width] && !(inField(y) && inField(x + width))) width++;
      if (width > 0) path += `M${x} ${y}h${width}v1h-${width}z`;
      x += width;
    }
  });
  // The design is written into the SVG as it is, so nothing but colors and base64 may get there.
  if (design && !(isColor(design.dark) && isColor(design.light) && /^[A-Za-z0-9+/]*={0,2}$/.test(design.image ?? "")))
    throw new Error("Invalid design");
  let [namespace, fill, image] = ["", "", ""];
  if (design) fill = ` fill="${design.dark}"`;
  if (design?.image) {
    // One free module around the image. Programs for print know only the older "xlink:href".
    namespace = ` xmlns:xlink="http://www.w3.org/1999/xlink"`;
    const [at, side] = [field.start + 1, field.width - 2];
    image = `<image x="${at}" y="${at}" width="${side}" height="${side}" xlink:href="data:image/png;base64,${design.image}"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg"${namespace} viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path fill="${design?.light ?? "#fff"}" d="M0 0h${size}v${size}H0z"/><path${fill} d="${path}"/>${image}</svg>`;
}

/**
 * A PNG at least 1000 pixels wide, enough to print 8 cm at 300 dots per inch. It has the colors, but not the image:
 * mixing that in would need more computing time than Cloudflare's free plan allows.
 */
export async function toPng({ modules, design }: Code): Promise<Uint8Array<ArrayBuffer>> {
  const count = modules.length;
  const scale = Math.ceil(1000 / count);
  const size = count * scale;
  const rowBytes = 1 + Math.ceil(size / 8);
  const pixels = new Uint8Array(rowBytes * size);
  modules.forEach((row, moduleY) => {
    const line = new Uint8Array(rowBytes);
    for (let x = 0; x < size; x++) {
      // One bit per pixel, where 1 is white. The first byte of a line is PNG's filter type, 0.
      const byte = 1 + (x >> 3);
      if (!row[Math.floor(x / scale)]) line[byte] = (line[byte] ?? 0) | (0x80 >> (x & 7));
    }
    for (let y = 0; y < scale; y++) pixels.set(line, (moduleY * scale + y) * rowBytes);
  });

  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, size);
  view.setUint32(4, size);
  header[8] = 1; // One bit per pixel; the zeros after it mean grayscale and no interlacing.
  const palette: [string, Uint8Array][] = [];
  if (design) {
    header[9] = 3; // The bit is a place in a list of colors.
    palette.push(["PLTE", Uint8Array.from([...toRgb(design.dark), ...toRgb(design.light)])]);
  }
  return writePng([["IHDR", header], ...palette, ["IDAT", await pack(pixels)]]);
}
