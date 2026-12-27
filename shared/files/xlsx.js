/**
 * Reads the first useful sheet of an Excel file (.xlsx) as rows of text. It works in a browser and in Node,
 * and takes only what a table needs: texts, numbers and dates. Dates come out as 2026-02-03, or as 2026-02
 * when Excel shows no day.
 */
const say = message => Object.assign(new Error(message), { status: 400 });
const MOST = 60 * 1024 * 1024;

async function inflate(bytes) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader(), parts = []; let size = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > MOST) { await reader.cancel(); throw say('That Excel file is too large'); } parts.push(value); }
  const out = new Uint8Array(size); let at = 0; for (const part of parts) { out.set(part, at); at += part.length; } return out;
}
/** Files in a ZIP, by name. Each is unpacked only when asked for. */
export function unzip(bytes, raw = false) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), files = new Map(); let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1;
  if (end < 0) throw say('That Excel file is damaged');
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0 && at + 46 <= bytes.length && view.getUint32(at, true) === 0x02014b50; left -= 1) {
    const how = view.getUint16(at + 10, true), size = view.getUint32(at + 20, true), long = view.getUint16(at + 28, true), start = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + long)).replace(/^\//, '');
    if (raw && (files.has(name) || ![0, 8].includes(how))) throw say('Repeated name or unsupported ZIP compression');
    files.set(name, async () => { const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true), body = bytes.subarray(from, from + size); const data = how === 0 ? body : await inflate(body); return raw ? data : new TextDecoder().decode(data); });
    at += 46 + long + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return files;
}
const NAMES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = text => text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|(\w+));/gi, (all, hex, number, name) => (hex || number ? String.fromCodePoint(Math.min(0x10ffff, parseInt(hex || number, hex ? 16 : 10))) : NAMES[name] ?? all));
/** The text inside a cell or a shared text. Readings above Japanese words are not part of it. */
const textIn = xml => [...xml.replace(/<(?:\w+:)?rPh\b[\s\S]*?<\/(?:\w+:)?rPh>/g, '').matchAll(/<(?:\w+:)?t(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?t>/g)].map(match => plain(match[1])).join('');
const attribute = (tag, name) => { const found = new RegExp(`\\s${name}="([^"]*)"`).exec(tag); return found ? plain(found[1]) : null; };

/** 'day', 'month' or null for each style of a cell. */
function datesOf(styles) {
  const own = new Map([...styles.matchAll(/<(?:\w+:)?numFmt\s[^>]*>/g)].map(match => [attribute(match[0], 'numFmtId'), attribute(match[0], 'formatCode') ?? '']));
  const kind = id => {
    const number = Number(id); if ([14, 15, 16, 22].includes(number)) return 'day'; if (number === 17) return 'month';
    const code = (own.get(id) ?? '').split(';')[0].replace(/"[^"]*"|\\.|\[[^\]]*\]/g, '').toLowerCase();
    return /y/.test(code) || (/d/.test(code) && /m/.test(code)) ? (/d/.test(code) ? 'day' : /m/.test(code) ? 'month' : 'year') : null;
  };
  const cells = /<(?:\w+:)?cellXfs[\s\S]*?<\/(?:\w+:)?cellXfs>/.exec(styles)?.[0] ?? '';
  return [...cells.matchAll(/<(?:\w+:)?xf\s[^>]*>/g)].map(match => kind(attribute(match[0], 'numFmtId')));
}
function dateText(serial, kind, from1904) {
  const text = new Date(Date.UTC(1899, 11, 30) + (serial + (from1904 ? 1462 : 0)) * 86_400_000).toISOString();
  return text.slice(0, kind === 'day' ? 10 : kind === 'month' ? 7 : 4);
}
/** A number without the noise of the way Excel stores it: 1520.1000000000001 becomes 1520.1. */
const numberText = text => { const value = Number(text); return Number.isFinite(value) ? String(Number(value.toPrecision(14))) : text; };

function rowsOf(sheet, texts, dates, from1904) {
  const rows = [];
  for (const [, inside] of sheet.matchAll(/<(?:\w+:)?row\b[^>]*?(?<!\/)>([\s\S]*?)<\/(?:\w+:)?row>/g)) {
    const row = [];
    for (const [, tag, body = ''] of inside.matchAll(/<(?:\w+:)?c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?c>)/g)) {
      const letters = /\sr="([A-Z]{1,3})\d+"/.exec(tag ?? '')?.[1], at = letters ? [...letters].reduce((all, letter) => all * 26 + letter.charCodeAt(0) - 64, 0) - 1 : row.length;
      const type = attribute(tag ?? '', 't'), value = /<(?:\w+:)?v(?:\s[^>]*)?>([\s\S]*?)<\/(?:\w+:)?v>/.exec(body)?.[1], date = dates[Number(attribute(tag ?? '', 's') ?? 0)];
      while (row.length < at) row.push('');
      row[at] = type === 's' ? texts[Number(value)] ?? '' : type === 'inlineStr' ? textIn(body) : value === undefined ? '' : type === 'str' || type === 'e' ? plain(value) : type === 'd' ? value.slice(0, 10) : type === 'b' ? (value === '1' ? 'yes' : 'no') : date && Number(value) > 0 ? dateText(Number(value), date, from1904) : numberText(value);
    }
    if (row.some(cell => cell.trim())) rows.push(row.map(cell => cell.replace(/\s+/g, ' ').trim()));
    if (rows.length > 100_000) throw say('That Excel sheet has more than 100,000 rows');
  }
  return rows;
}
/** The fullest sheet as rows of text. */
export async function readXlsx(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw say('That is an old Excel file, or one with a password. Open it in Excel and save it as .xlsx without a password, or as CSV');
  // Some brokers call a web page an Excel file.
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    const html = new TextDecoder().decode(bytes);
    const rows = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map(row => [...row[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(cell => plain(cell[1].replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ')).replace(/\s+/g, ' ').trim())).filter(row => row.some(Boolean));
    if (rows.length) return rows;
    throw say('That is not an Excel file');
  }
  const files = unzip(bytes), read = async name => (files.has(name) ? files.get(name)() : '');
  const names = [...files.keys()].filter(name => /^xl\/worksheets\/[^/]+\.xml$/i.test(name)); if (!names.length) throw say('That file has no Excel sheet in it');
  const [shared, styles, book] = await Promise.all([read('xl/sharedStrings.xml'), read('xl/styles.xml'), read('xl/workbook.xml')]);
  const texts = [...shared.matchAll(/<(?:\w+:)?si\b[^>]*?(?:\/>|>([\s\S]*?)<\/(?:\w+:)?si>)/g)].map(match => textIn(match[1] ?? '')), dates = datesOf(styles), from1904 = /date1904="(?:1|true)"/.test(book);
  let best = [];
  for (const name of names.slice(0, 30)) { const rows = rowsOf(await read(name), texts, dates, from1904); if (rows.length > best.length) best = rows; }
  if (!best.length) throw say('That Excel file is empty');
  return best;
}
export const toCsv = rows => rows.map(row => row.map(cell => (/[",\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell)).join(',')).join('\n');
