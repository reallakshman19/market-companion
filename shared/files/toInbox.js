/** Turns a file or a text that someone shares with the phone into rows of the inbox. Everything happens where it is opened. */
import { readPdf } from './pdf.js';
import { csvRows, joinFills, readCsv } from './tradeTable.js';
import { readXlsx, toCsv } from './xlsx.js';
import { withoutNumbers } from '../vault/log.js';

const say = message => { throw new Error(message); }, MOST = 20 * 1024 * 1024, ROWS = 400;
const dayText = day => String(day).replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3'), round = (value, digits) => Number(Number(value).toPrecision(digits));
const starts = (bytes, text) => new TextDecoder().decode(bytes.subarray(0, 1024)).includes(text);
async function markOf(text) { const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))); return [...hash.subarray(0, 9)].map(value => value.toString(16).padStart(2, '0')).join(''); }

/** Trades as rows of the inbox. The fills of one day are one row, and the same trade gets the same number wherever it comes from. */
export async function inboxRows(found, { by = 'file', broker = '', proof = '', now = Date.now() } = {}) {
  const joined = joinFills(found.map(row => ({ ...row, key: row.said ? row.said.isin || row.said.symbol || row.said.key || row.said.code : 'cash' }))), seen = new Map(), rows = [];
  for (const row of joined) {
    const saying = [row.day, row.key, row.kind, round(row.qty, 9), row.price === null ? '' : round(row.price, 7)].join('|').toUpperCase(), turn = (seen.get(saying) ?? 0) + 1; seen.set(saying, turn);
    rows.push({ id: `I-f${await markOf(`${saying}|${turn}`)}`, made: new Date(now).toISOString().slice(0, 10), by, act: row.kind, kind: /^INF/.test(row.said?.isin ?? '') ? 'fund' : '', name: row.said ? String(row.said.symbol || row.said.isin || row.said.code || '') : '', qty: round(row.qty, 12), price: row.price === null ? '' : round(row.price, 12), currency: 'INR', day: dayText(row.day), account: withoutNumbers(row.account || broker), proof, state: 'waiting', charges: row.charges === null || row.charges === undefined ? '' : round(row.charges, 8), isin: row.said?.isin ?? '', number: '' });
  }
  return rows;
}

/** { what, about, rows }. The same trade always gets the same number, so a file that is shared twice counts once. */
export async function readShared({ name = '', bytes, password, now = Date.now() }) {
  if (!bytes?.length) say('That file is empty.'); if (bytes.length > MOST) say('That file is too large.');
  let found, about, broker = '', proof = '', missed = 0;
  if (starts(bytes, '%PDF')) {
    const file = await readPdf(bytes, password); if (file.what !== 'note') say(file.what === 'demat' ? 'That is a list of what you hold. Open it on your PC: Portfolio, Add what I own.' : 'That PDF is not a contract note. A statement of your funds goes in on your PC: Portfolio, Import.');
    found = file.rows; broker = file.broker; proof = file.number ? `Contract note ${file.number}` : 'Contract note'; about = { day: dayText(file.day), broker, options: file.about.left, unread: file.about.bad.length, whole: file.about.whole, costs: file.about.charges !== null };
  } else {
    const text = starts(bytes, 'PK') ? toCsv(await readXlsx(bytes)) : new TextDecoder().decode(bytes); if (/^\s*[{[]/.test(text)) say('That file is a copy made by this app. Open it in Settings.');
    let table; try { table = readCsv(text.replace(/^\uFEFF/, '')); } catch (error) { say(/what you own/.test(error.message) ? 'That is a list of what you hold. Open it on your PC: Portfolio, Add what I own.' : `${error.message}.`); }
    let all; try { all = csvRows(table, { map: table.map, order: table.order, account: '', charges: 'unknown' }); } catch { say('Its columns are not clear. Open it on your PC, where you can say what each one holds.'); }
    found = all.filter(row => !row.why); missed = all.filter(row => row.why && !row.quiet && !row.contract).length; const contracts = all.filter(row => row.contract).length; proof = `File ${withoutNumbers(name).slice(0, 60)}`.trim(); about = { options: contracts, unread: missed, costs: found.some(row => row.charges !== null) };
    if (!found.length) say(contracts ? 'It holds only futures and options. Open it on your PC: Portfolio, Import.' : 'No trades were found in it.');
  }
  const rows = await inboxRows(found, { broker, proof, now }); if (rows.length > ROWS) say(`It holds ${rows.length} rows. Open a file this long on your PC: Portfolio, Import.`);
  return { what: proof.startsWith('Contract') ? 'note' : 'table', about, rows };
}
