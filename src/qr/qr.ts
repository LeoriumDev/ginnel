import encodeQR from "qr";

/** Empty border that scanners need, in modules (the small squares of a code). */
const MARGIN = 4;

export interface Code {
  /** True is a dark module. Includes the margin. */
  modules: boolean[][];
  /** Smallest sensible printed width. Half a millimeter per module suits office printers and phones. */
  smallestMillimeters: number;
}

export function makeCode(address: string): Code {
  const modules = encodeQR(address, "raw", { ecc: "medium", border: MARGIN });
  return { modules, smallestMillimeters: Math.max(20, Math.ceil(modules.length / 2)) };
}

export function toSvg(code: Code): string {
  const size = code.modules.length;
  let path = "";
  code.modules.forEach((row, y) => {
    // Neighboring modules become one bar, because printers can leave hairlines between squares.
    for (let x = 0; x < size; x++) {
      let width = 0;
      while (row[x + width]) width++;
      if (width > 0) path += `M${x} ${y}h${width}v1h-${width}z`;
      x += width;
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><path fill="#fff" d="M0 0h${size}v${size}H0z"/><path d="${path}"/></svg>`;
}

/** A black and white PNG at least 1000 pixels wide, enough to print 8 cm at 300 dots per inch. */
export async function toPng(code: Code): Promise<Uint8Array<ArrayBuffer>> {
  const count = code.modules.length;
  const scale = Math.ceil(1000 / count);
  const size = count * scale;
  const rowBytes = 1 + Math.ceil(size / 8);
  const pixels = new Uint8Array(rowBytes * size);
  code.modules.forEach((row, moduleY) => {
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
  const compressed = new Response(new Blob([pixels]).stream().pipeThrough(new CompressionStream("deflate")));
  return join([
    Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
    chunk("IHDR", header),
    chunk("IDAT", new Uint8Array(await compressed.arrayBuffer())),
    chunk("IEND", new Uint8Array()),
  ]);
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const body = join([new TextEncoder().encode(type), data]);
  const result = new Uint8Array(body.length + 8);
  const view = new DataView(result.buffer);
  view.setUint32(0, data.length);
  result.set(body, 4);
  view.setUint32(body.length + 4, crc32(body));
  return result;
}

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_unused, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value;
});

/** The checksum PNG requires after every chunk. */
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ (CRC_TABLE[(crc ^ byte) & 0xff] ?? 0);
  return ~crc >>> 0;
}

function join(parts: readonly Uint8Array[]): Uint8Array<ArrayBuffer> {
  const result = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}
