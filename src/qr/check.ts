import { isColor, toRgb } from "./qr.ts";

export type ColorProblem =
  /** Not two colors written as #rrggbb. */
  | "color"
  /** The modules are lighter than the background. Many scanners cannot read that. */
  | "light-on-dark"
  /** Less than 7:1 between the two colors. */
  | "contrast";

const LEAST_CONTRAST = 7;

/**
 * Says why codes in these colors could be hard to scan, or null if they are fine. Images need no check: the field for
 * them is so small that scanners can repair the code. Only one that looks like a QR code itself can mislead them, which
 * the page says.
 */
export function checkColors(dark: string, light: string): ColorProblem | null {
  if (!isColor(dark) || !isColor(light)) return "color";
  const [darker, lighter] = [brightness(dark), brightness(light)];
  if (darker > lighter) return "light-on-dark";
  return (lighter + 0.05) / (darker + 0.05) < LEAST_CONTRAST ? "contrast" : null;
}

/** Relative luminance as WCAG defines it for contrast, from 0 to 1. */
function brightness(color: string): number {
  const [red, green, blue] = toRgb(color).map((value) => {
    const share = value / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}
