export interface Row {
  /** Where the row starts in the file, to find it again. */
  line: number;
  cells: string[];
}

/** Spreadsheets run a cell that starts like this as a formula, which could send the other cells to a stranger. */
const FORMULA = /^'*[=+\-@\t\r]/;

/** Reads CSV as spreadsheets and other link shorteners write it: with commas, semicolons or tabs. */
export function parseCsv(text: string): Row[] {
  const input = text.replace(/^\uFEFF/, "");
  const [first = ""] = input.split(/\r?\n/, 1);
  const headers = first.replaceAll(/"[^"]*"/g, "");
  const count = (sign: string) => headers.split(sign).length;
  const separator = [",", ";", "\t"].reduce((best, sign) => (count(sign) > count(best) ? sign : best));
  const rows: Row[] = [];
  let row: Row = { line: 1, cells: [] };
  let line = 1;
  // One cell and the sign after it. A cell in quotes can contain every sign, and "" for a quote.
  const cell = new RegExp(
    `(?:"([^"]*(?:""[^"]*)*)"|([^"${separator}\\r\\n][^${separator}\\r\\n]*)?)(${separator}|\\r?\\n|$)`,
    "y",
  );
  while (cell.lastIndex < input.length || row.cells.length > 0) {
    const found = cell.exec(input);
    if (!found) throw new Error(`Line ${line} has a quotation mark in the wrong place.`);
    const [whole, quoted, plain, end] = found;
    const value = quoted === undefined ? (plain ?? "") : quoted.replaceAll('""', '"');
    // Takes away the "'" that keeps a cell from being run as a formula.
    row.cells.push(value.startsWith("'") && FORMULA.test(value) ? value.slice(1) : value);
    line += whole.split("\n").length - 1;
    if (end === separator) continue;
    if (row.cells.some((one) => one !== "")) rows.push(row);
    row = { line, cells: [] };
  }
  return rows;
}

/** Writes CSV that Excel opens with every letter intact, which needs the invisible sign at the start. */
export function toCsv(rows: readonly (readonly (string | number)[])[]): string {
  const quote = (cell: string | number) => {
    const value = typeof cell === "string" && FORMULA.test(cell) ? `'${cell}` : String(cell);
    return /[",;\t\r\n]|^\s|\s$/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
  };
  return "\uFEFF" + rows.map((row) => row.map(quote).join(",") + "\r\n").join("");
}
