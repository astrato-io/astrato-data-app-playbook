/**
 * A minimum multi-sheet .xlsx writer: a zip of a few XML parts with stored (uncompressed) entries,
 * inline strings and real numbers. No library; the only real work is the CRC-32 every entry carries.
 */

export interface Sheet {
  readonly name: string;
  readonly columns: readonly string[];
  readonly rows: readonly (readonly unknown[])[];
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let v = i;
    for (let b = 0; b < 8; b += 1) v = v & 1 ? 0xedb88320 ^ (v >>> 1) : v >>> 1;
    table[i] = v >>> 0;
  }
  return table;
})();

const crc32 = (bytes: Uint8Array): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};

const esc = (text: string): string =>
  [...text]
    .filter((c) => {
      const code = c.codePointAt(0) ?? 0;
      return code > 31 || code === 9 || code === 10 || code === 13;
    })
    .join('')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');

const colName = (index: number): string => {
  let name = '';
  let v = index;
  do {
    name = String.fromCharCode(65 + (v % 26)) + name;
    v = Math.floor(v / 26) - 1;
  } while (v >= 0);
  return name;
};

const isNumeric = (v: unknown): boolean => (typeof v === 'number' ? Number.isFinite(v) : false);

const sheetXml = (sheet: Sheet): string => {
  const cell = (value: unknown, c: number, r: number, style = 0): string => {
    const ref = `${colName(c)}${r}`;
    if (value === null || value === undefined || value === '' || (typeof value === 'number' && !Number.isFinite(value))) return '';
    if (isNumeric(value)) return `<c r="${ref}"${style ? ` s="${style}"` : ''}><v>${Number(value)}</v></c>`;
    return `<c r="${ref}"${style ? ` s="${style}"` : ''} t="inlineStr"><is><t xml:space="preserve">${esc(String(value))}</t></is></c>`;
  };
  const header = `<row r="1">${sheet.columns.map((c, i) => cell(c, i, 1, 1)).join('')}</row>`;
  const body = sheet.rows.map((row, ri) => `<row r="${ri + 2}">${row.map((v, ci) => cell(v, ci, ri + 2)).join('')}</row>`).join('');
  const cols = `<cols>${sheet.columns.map((_, i) => `<col min="${i + 1}" max="${i + 1}" width="${i === 0 ? 30 : 18}" customWidth="1"/>`).join('')}</cols>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${cols}<sheetData>${header}${body}</sheetData></worksheet>`;
};

const STYLES =
  '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><color rgb="FF002B5B"/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFDF7F"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/></cellXfs></styleSheet>';

interface Entry {
  readonly name: Uint8Array;
  readonly body: Uint8Array;
  readonly crc: number;
  offset: number;
}

const w32 = (v: DataView, at: number, x: number): void => v.setUint32(at, x, true);
const w16 = (v: DataView, at: number, x: number): void => v.setUint16(at, x, true);

const zip = (files: readonly (readonly [string, string])[]): Blob => {
  const enc = new TextEncoder();
  const entries: Entry[] = files.map(([name, text]) => {
    const body = enc.encode(text);
    return { name: enc.encode(name), body, crc: crc32(body), offset: 0 };
  });
  const localSize = entries.reduce((t, e) => t + 30 + e.name.length + e.body.length, 0);
  const centralSize = entries.reduce((t, e) => t + 46 + e.name.length, 0);
  const buffer = new ArrayBuffer(localSize + centralSize + 22);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  let at = 0;
  for (const e of entries) {
    e.offset = at;
    w32(view, at, 0x04034b50);
    w16(view, at + 4, 20);
    w16(view, at + 6, 0);
    w16(view, at + 8, 0);
    w16(view, at + 10, 0);
    w16(view, at + 12, 0x21);
    w32(view, at + 14, e.crc);
    w32(view, at + 18, e.body.length);
    w32(view, at + 22, e.body.length);
    w16(view, at + 26, e.name.length);
    w16(view, at + 28, 0);
    at += 30;
    bytes.set(e.name, at);
    at += e.name.length;
    bytes.set(e.body, at);
    at += e.body.length;
  }
  const centralStart = at;
  for (const e of entries) {
    w32(view, at, 0x02014b50);
    w16(view, at + 4, 20);
    w16(view, at + 6, 20);
    w16(view, at + 8, 0);
    w16(view, at + 10, 0);
    w16(view, at + 12, 0);
    w16(view, at + 14, 0x21);
    w32(view, at + 16, e.crc);
    w32(view, at + 20, e.body.length);
    w32(view, at + 24, e.body.length);
    w16(view, at + 28, e.name.length);
    w16(view, at + 30, 0);
    w16(view, at + 32, 0);
    w16(view, at + 34, 0);
    w16(view, at + 36, 0);
    w32(view, at + 38, 0);
    w32(view, at + 42, e.offset);
    at += 46;
    bytes.set(e.name, at);
    at += e.name.length;
  }
  w32(view, at, 0x06054b50);
  w16(view, at + 4, 0);
  w16(view, at + 6, 0);
  w16(view, at + 8, entries.length);
  w16(view, at + 10, entries.length);
  w32(view, at + 12, at - centralStart);
  w32(view, at + 16, centralStart);
  w16(view, at + 20, 0);
  return new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
};

export const toXlsx = (sheets: readonly Sheet[]): Blob => {
  const names = sheets.map((s, i) => esc(s.name.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || `Sheet${i + 1}`));
  const types =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('') +
    '</Types>';
  const workbook =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
    names.map((nm, i) => `<sheet name="${nm}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') +
    '</sheets></workbook>';
  const rels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('') +
    `<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  return zip([
    ['[Content_Types].xml', types],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', workbook],
    ['xl/_rels/workbook.xml.rels', rels],
    ['xl/styles.xml', STYLES],
    ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)] as const),
  ]);
};
