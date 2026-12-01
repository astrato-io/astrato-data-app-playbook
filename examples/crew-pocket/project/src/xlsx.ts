/**
 * A minimum .xlsx writer.
 *
 * An xlsx file is a zip of a few XML parts. Writing it by hand rather than adding SheetJS keeps the
 * example free of a megabyte-sized dependency for one menu item, and the format needed here is
 * small: one sheet, inline strings, numbers as numbers so Excel sums them.
 *
 * The zip entries are *stored* rather than deflated — no compression, which costs file size and
 * saves needing a deflate implementation. Excel reads stored entries happily; the only real work is
 * the CRC-32 every entry carries.
 */

export interface Table {
  readonly columns: readonly string[];
  readonly rows: readonly (readonly unknown[])[];
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    table[index] = value >>> 0;
  }
  return table;
})();

const crc32 = (bytes: Uint8Array): number => {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
};

const xmlEscape = (text: string): string =>
  [...text]
    .filter((character) => {
      const code = character.codePointAt(0) ?? 0;
      // XML 1.0 cannot carry a control character at all — only tab, newline and carriage return.
      // Dropping them beats writing a file Excel refuses to open.
      return code > 31 || code === 9 || code === 10 || code === 13;
    })
    .join('')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');

/** 0 → A, 25 → Z, 26 → AA. Excel refuses a cell whose reference it cannot parse. */
const columnName = (index: number): string => {
  let name = '';
  let value = index;
  do {
    name = String.fromCharCode(65 + (value % 26)) + name;
    value = Math.floor(value / 26) - 1;
  } while (value >= 0);
  return name;
};

const isNumeric = (value: unknown): boolean =>
  typeof value === 'number'
    ? Number.isFinite(value)
    : typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value));

const sheetXml = (table: Table): string => {
  const cell = (value: unknown, column: number, row: number): string => {
    const reference = `${columnName(column)}${row}`;
    if (value === null || value === undefined || value === '') return '';
    if (isNumeric(value)) return `<c r="${reference}"><v>${Number(value)}</v></c>`;
    return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(String(value))}</t></is></c>`;
  };

  const header = `<row r="1">${table.columns
    .map((column, index) => cell(column.split('.').at(-1) ?? column, index, 1))
    .join('')}</row>`;

  const body = table.rows
    .map((row, rowIndex) => {
      const cells = row.map((value, index) => cell(value, index, rowIndex + 2)).join('');
      return `<row r="${rowIndex + 2}">${cells}</row>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${header}${body}</sheetData></worksheet>`;
};

const PARTS = {
  '[Content_Types].xml':
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
  '_rels/.rels':
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
  'xl/workbook.xml':
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Data" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels':
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
} as const;

interface Entry {
  readonly name: Uint8Array;
  readonly body: Uint8Array;
  readonly crc: number;
  offset: number;
}

const write32 = (view: DataView, at: number, value: number): void => view.setUint32(at, value, true);
const write16 = (view: DataView, at: number, value: number): void => view.setUint16(at, value, true);

/** A zip with one stored entry per part: local headers, then the central directory, then the end. */
const zip = (files: readonly (readonly [string, string])[]): Blob => {
  const encoder = new TextEncoder();
  const entries: Entry[] = files.map(([name, text]) => {
    const body = encoder.encode(text);
    return { name: encoder.encode(name), body, crc: crc32(body), offset: 0 };
  });

  const localSize = entries.reduce((total, entry) => total + 30 + entry.name.length + entry.body.length, 0);
  const centralSize = entries.reduce((total, entry) => total + 46 + entry.name.length, 0);
  const buffer = new ArrayBuffer(localSize + centralSize + 22);
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  let at = 0;
  for (const entry of entries) {
    entry.offset = at;
    write32(view, at, 0x04034b50);
    write16(view, at + 4, 20); // version needed
    write16(view, at + 6, 0); // flags
    write16(view, at + 8, 0); // stored
    write16(view, at + 10, 0); // time
    write16(view, at + 12, 0x21); // date: 1980-01-01, so the file is byte-identical between runs
    write32(view, at + 14, entry.crc);
    write32(view, at + 18, entry.body.length);
    write32(view, at + 22, entry.body.length);
    write16(view, at + 26, entry.name.length);
    write16(view, at + 28, 0); // extra
    at += 30;
    bytes.set(entry.name, at);
    at += entry.name.length;
    bytes.set(entry.body, at);
    at += entry.body.length;
  }

  const centralStart = at;
  for (const entry of entries) {
    write32(view, at, 0x02014b50);
    write16(view, at + 4, 20); // version made by
    write16(view, at + 6, 20); // version needed
    write16(view, at + 8, 0);
    write16(view, at + 10, 0);
    write16(view, at + 12, 0);
    write16(view, at + 14, 0x21);
    write32(view, at + 16, entry.crc);
    write32(view, at + 20, entry.body.length);
    write32(view, at + 24, entry.body.length);
    write16(view, at + 28, entry.name.length);
    write16(view, at + 30, 0); // extra
    write16(view, at + 32, 0); // comment
    write16(view, at + 34, 0); // disk
    write16(view, at + 36, 0); // internal attributes
    write32(view, at + 38, 0); // external attributes
    write32(view, at + 42, entry.offset);
    at += 46;
    bytes.set(entry.name, at);
    at += entry.name.length;
  }

  write32(view, at, 0x06054b50);
  write16(view, at + 4, 0);
  write16(view, at + 6, 0);
  write16(view, at + 8, entries.length);
  write16(view, at + 10, entries.length);
  write32(view, at + 12, at - centralStart);
  write32(view, at + 16, centralStart);
  write16(view, at + 20, 0);

  return new Blob([bytes], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
};

export const toXlsx = (table: Table): Blob =>
  zip([...Object.entries(PARTS), ['xl/worksheets/sheet1.xml', sheetXml(table)]]);
