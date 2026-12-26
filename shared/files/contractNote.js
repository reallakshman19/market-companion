/**
 * Reads the contract note that a broker mails after each trading day: every trade, and what it cost.
 * Quantity times rate has to give the printed total, and all trades together the printed obligation. What doesn't
 * fit is named and left out. It runs where the file is opened. Your name, PAN and account number are not read.
 */
import { linesOf } from './pdfLines.js';
import { closes } from './demat.js';

export const NOTE_FORMAT = 'market-contract-note-v1';
const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' '), ISIN = /\bIN[EF90][0-9A-Z]{8}\d\b/, NUMBER = /^\(?-?(?:[\d,]+(?:\.\d+)?|\.\d+)\)?$/, SIDE = /^(?:B|S|BUY|SELL)$/i;
const FUTURE = /\bFUT(?:IDX|STK|CUR|COM)?\b|\bOPT(?:IDX|STK|CUR|FUT)?\b|\d(?:CE|PE)\b|\d\s+(?:CE|PE)\b|\d{2}[A-Z]{3}\d{0,2}FUT/i, DERIVED = /derivative|\bF\s*&\s*O\b|\bNFO\b|\bBFO\b|\bMCX\b|\bCDS\b|commodity|currency/i;
const BROKERS = ['Zerodha', 'Groww', 'Upstox', 'Angel One', 'ICICI', 'HDFC', 'Kotak', '5paisa', 'Dhan', 'Motilal Oswal', 'Sharekhan', 'Axis', 'SBI', 'Paytm Money', 'IIFL', 'Fyers', 'Nuvama', 'Geojit'];
const LEVIES = [['brokerage', /\bbrokerage\b/i], ['exchange', /exchange\s+transaction|transaction\s+charges|turnover\s+charges/i], ['clearing', /\bclearing\b/i], ['gst', /\b(?:CGST|SGST|IGST|UTGST|UTT)\b|goods\s+and\s+services/i], ['stt', /securities\s+transaction\s+tax|\bSTT\b/i], ['sebi', /\bSEBI\b/i], ['stamp', /stamp\s*duty/i], ['ipft', /\bIPFT\b|investor\s+protection/i]];
const refuse = message => { throw Object.assign(new Error(message), { status: 400 }); }, signed = text => { const value = Number(text.replace(/[(),-]/g, '')); return /^[(-]/.test(text) ? -value : value; };
const dayOf = text => { const parts = /(\d{1,2})[-/ ]([A-Za-z]{3}|\d{1,2})[A-Za-z]*[-/ ,]+(\d{4})/.exec(text ?? ''); if (!parts) return null; const month = Number(parts[2]) || MONTHS.indexOf(parts[2].toLowerCase()) + 1; return month >= 1 && month <= 12 ? Number(parts[3]) * 10_000 + month * 100 + Number(parts[1]) : null; };
export const isNote = text => /contract\s+note/i.test(text) && /trade\s+date/i.test(text);

/** A long name can run into the letter for buy or sell behind it. The ISIN shows where the name ends. */
const apart = line => ({ ...line, words: line.words.flatMap(word => { const parts = /^(.*\bIN[EF90][0-9A-Z]{8}\d)(B|S|BUY|SELL)$/i.exec(word.text); if (!parts) return [word]; const cut = word.from + (word.to - word.from) * parts[1].length / word.text.length; return [{ ...word, text: parts[1], to: cut }, { ...word, text: parts[2], from: cut }]; }) });

export function readNote(pages) {
  const lines = pages.flatMap(linesOf).map(apart), text = lines.map(line => line.text).join('\n'); if (!isNote(text)) refuse('That is not a contract note');
  const day = dayOf(/trade\s+date\s*:?\s*([^\n]{8,24})/i.exec(text)?.[1]) ?? refuse('No trade date was found on that contract note'), number = /contract\s+note\s+(?:no|number)\.?\s*:?\s*([\w/-]{3,40})/i.exec(text)?.[1] ?? null, broker = BROKERS.find(name => new RegExp(`\\b${name}\\b`, 'i').test(text)) ?? 'Main';
  const rows = [], bad = [], numbers = new Set(); let derived = false, left = 0;
  lines.forEach((line, at) => {
    if (!line.words.some(word => NUMBER.test(word.text)) || /^(?:NSE|BSE|MCX)\b.*(?:market|derivative|segment|normal)/i.test(line.text)) { if (DERIVED.test(line.text) && /NSE|BSE|MCX|segment/i.test(line.text)) derived = true; else if (/capital\s+market|\bcash\b|\bequity\s+segment/i.test(line.text)) derived = false; }
    const side = line.words.findIndex(word => SIDE.test(word.text));
    // A trade has its time or its ISIN, and several figures. Without a readable side it is named, not passed over.
    if (side < 1) { if ((/\b\d{1,2}:\d{2}:\d{2}\b/.test(line.text) || ISIN.test(line.text)) && line.words.filter(word => /^\(?-?[\d,]*\.\d{2,}\)?$/.test(word.text)).length >= 2) bad.push(line.text.replace(/\b\d{5,}\b\s*/g, '').slice(0, 60)); return; }
    const after = line.words.slice(side + 1).filter(word => NUMBER.test(word.text)).map(word => word.text), figures = after.map(signed).map(Math.abs); if (figures.length < 3) { if (/\b\d{1,2}:\d{2}:\d{2}\b/.test(line.text)) bad.push(line.text.replace(/\b\d{5,}\b\s*/g, '').slice(0, 60)); return; }
    // A description too long for its cell goes on in the lines right above and below, which hold no trade of their own.
    const around = [lines[at - 1], line, lines[at + 1], lines[at + 2]].filter(other => other && Math.abs(other.y - line.y) < 14 && (other === line || !other.words.some(word => SIDE.test(word.text)))).sort((a, b) => b.y - a.y), left_ = line.words[side].from, start = line.words.slice(0, side).findLast(word => /^\d{1,2}:\d{2}(?::\d{2})?$/.test(word.text))?.to ?? 0;
    const said = around.flatMap(other => other.words.filter(word => word.from >= start - 1 && word.to <= left_ + 1)).map(word => word.text).join(' '), isin = ISIN.exec(said)?.[0] ?? ISIN.exec(said.replace(/\s/g, ''))?.[0] ?? null, symbol = said.replace(isin ?? /$^/, '').replace(/\s*[-/]?\s*\b(?:EQ|BE|SM|ST|BZ|A|B|T|X|XT)\b\s*[/-]?\s*$/i, '').replace(/^[\s/-]+|[\s/-]+$/g, '').replace(/\s+/g, ' ').slice(0, 80);
    if (derived || (!isin && FUTURE.test(said))) { left += 1; return; }
    const times = line.words.slice(0, side).filter(word => /^\d{1,2}:\d{2}/.test(word.text)), ids = line.words.slice(0, side).filter(word => /^\d{5,}$/.test(word.text)).map(word => word.text), qty = figures[0], kind = /^b/i.test(line.words[side].text) ? 'buy' : 'sell', total = figures.at(-1);
    // Gross rate first. Its total can be before or after brokerage, so the net rate may be the one that fits.
    const places = Math.max(2, ...after.slice(1).map(word => word.replace(/[()]/g, '').split('.')[1]?.length ?? 0)), rate = figures.slice(1, -1).some(price => closes(qty, price, total, places)) ? figures[1] : null, id = [...ids, times.at(-1)?.text ?? '', kind, qty, figures[1]].join('|');
    if (!(qty > 0) || !(rate > 0) || (!symbol && !isin)) { bad.push(said || line.text.slice(0, 60)); return; } if (ids.length && numbers.has(id)) return; numbers.add(id);
    rows.push({ day, seq: rows.length, kind, qty, price: rate, charges: null, total: kind === 'buy' ? -total : total, said: { isin, symbol: symbol || isin } });
  });
  if (!rows.length) refuse(left ? 'That contract note has only futures and options. They come later' : bad.length ? 'The trades on that contract note could not be read. Use the tradebook of your broker as CSV or Excel' : 'No trades were found on that contract note');
  const amountAt = line => { const found = line.words.filter(word => NUMBER.test(word.text)); return found.length ? signed(found.at(-1).text) : null; }, line = pattern => lines.find(each => pattern.test(each.text) && amountAt(each) !== null);
  const levies = new Map(); for (const each of lines) { if (/taxable|rate|per\s+unit|pay\s*in|net\s+(?:total|amount)|\bB\b|\bS\b/i.test(each.text) && !/taxable\s+value\s+of\s+supply/i.test(each.text)) continue; const name = LEVIES.find(([, pattern]) => pattern.test(each.text))?.[0], amount = amountAt(each); if (name && amount !== null && /\.\d\d\)?$/.test(each.words.at(-1).text)) levies.set(name === 'gst' ? each.words[0].text : name, Math.abs(amount)); }
  const obligation = line(/pay\s*-?in\s*\/?\s*pay\s*-?out\s+obligation/i), net = line(/net\s+amount\s+(?:receivable|payable)/i), sum = rows.reduce((all, row) => all + row.total, 0), owed = obligation ? Math.abs(amountAt(obligation)) : null, cost = [...levies.values()].reduce((all, value) => all + value, 0), paid = net ? Math.abs(amountAt(net)) : null;
  // The charges count only when trades, charges and the amount at the bottom fit together.
  const whole = owed !== null ? Math.abs(Math.abs(sum) - owed) <= 0.02 * rows.length + 0.05 : null, known = !left && !bad.length && whole !== false && paid !== null && [sum - cost, sum + cost].some(value => Math.abs(Math.abs(value) - paid) <= 0.02 * rows.length + 0.06) && Math.abs(Math.abs(sum - cost) - paid) <= 0.02 * rows.length + 0.06, turnover = rows.reduce((all, row) => all + Math.abs(row.total), 0);
  return { format: NOTE_FORMAT, day, number, broker, rows: rows.map(({ total, ...row }) => ({ ...row, charges: known ? Math.round(cost * Math.abs(total) / turnover * 10_000) / 10_000 : null, note: number ? `Contract note ${number}` : '' })), about: { trades: rows.length, whole, charges: known ? Math.round(cost * 100) / 100 : null, left, bad: bad.slice(0, 20) } };
}
