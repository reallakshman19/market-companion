/**
 * Reads GDELT's list of news pages: https://www.gdeltproject.org/. A new file comes every 15 minutes.
 * Only the headline, link, outlet, time and GDELT's own tone figure are taken.
 */
import zlib from 'node:zlib';

const AT = 'https://data.gdeltproject.org/gdeltv2/';
export const QUARTER = 15 * 60_000;
const digits = at => new Date(at).toISOString().replace(/[-:T]/g, '').slice(0, 14);
export const fileAt = at => `${AT}${digits(at)}.gkg.csv.zip`;

/** Where the one file inside a ZIP lies: { method, size, body }, still packed. */
export function packedOne(bytes) {
  const end = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (end < 0) throw new Error('This is not a ZIP file');
  const entry = bytes.readUInt32LE(end + 16);
  if (bytes.readUInt32LE(entry) !== 0x02014b50) throw new Error('The ZIP file is damaged');
  const method = bytes.readUInt16LE(entry + 10), packed = bytes.readUInt32LE(entry + 20), size = bytes.readUInt32LE(entry + 24), head = bytes.readUInt32LE(entry + 42);
  const start = head + 30 + bytes.readUInt16LE(head + 26) + bytes.readUInt16LE(head + 28); return { method, size, body: bytes.subarray(start, start + packed) };
}
/** The one file inside a ZIP, as text. */
export function unzipOne(bytes, most = 200 * 1024 * 1024) {
  const { method, size, body } = packedOne(bytes); if (size > most) throw new Error('The file in the ZIP is too large');
  const text = method === 0 ? body : method === 8 ? zlib.inflateRawSync(body, { maxOutputLength: most }) : null;
  if (!text || text.length !== size) throw new Error('The ZIP file is damaged');
  return text.toString('utf8');
}

/** [{ title, url, at, site, articleTone }] for the wanted outlets. */
export function readRows(text, wanted, at) {
  const found = [];
  for (const line of text.split('\n')) {
    const from = nth(line, 3), to = line.indexOf('\t', from);
    if (from <= 0 || to < 0 || !wanted(line.slice(from, to).toLowerCase())) continue;
    const part = line.split('\t'), title = /<PAGE_TITLE>(.*?)<\/PAGE_TITLE>/.exec(part.at(-1))?.[1];
    if (!title || part.length < 16) continue;
    const tone = Number.parseFloat(part[15]);
    found.push({ title, url: part[4], at, site: part[3].toLowerCase(), articleTone: Number.isFinite(tone) ? Math.round(tone * 10) / 10 : null });
  }
  return found;
}
function nth(line, count) { let at = 0; for (let turn = 0; turn < count; turn += 1) { at = line.indexOf('\t', at) + 1; if (!at) return -1; } return at; }

const pause = ms => new Promise(done => setTimeout(done, ms));
/** The rows of one quarter of an hour, or null when GDELT has no file for it. */
export async function readQuarter(at, wanted, { fetchImpl = fetch, tries = 4, wait = pause } = {}) {
  for (let turn = 1; ; turn += 1) {
    try {
      const reply = await fetchImpl(fileAt(at), { signal: AbortSignal.timeout(60_000) });
      if (reply.status === 404) return null;
      if (!reply.ok) throw new Error('GDELT answered ' + reply.status);
      return readRows(unzipOne(Buffer.from(await reply.arrayBuffer())), wanted, at);
    } catch (error) { if (turn >= tries) throw error; await wait(1_000 * 3 ** turn); }
  }
}
