/**
 * Reads the monthly statement that NSDL or CDSL sends for all demat accounts and funds of one person together.
 * It lists what is held on one day. Every line prints quantity, price and value, so quantity times price has to
 * give the value. A line that doesn't is named and left out. It runs where the file is opened; nothing personal leaves it.
 */
import { linesOf } from './pdfLines.js';

const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' '), ISIN = /\bIN[EF90][0-9A-Z]{8}\d\b/, NUMBER = /^-?(?:[\d,]+(?:\.\d+)?|\.\d+)$/;
const refuse = message => { throw Object.assign(new Error(message), { status: 400 }); }, valueOf = text => Number(text.replaceAll(',', ''));
const dayText = text => { const parts = /(\d{1,2})[-/ ]([A-Za-z]{3}|\d{1,2})[A-Za-z]*[-/ ,]+(\d{4})/.exec(text ?? ''); if (!parts) return null; const month = Number(parts[2]) || MONTHS.indexOf(parts[2].toLowerCase()) + 1; return month ? `${parts[3]}-${String(month).padStart(2, '0')}-${parts[1].padStart(2, '0')}` : null; };
/** A printed price is rounded, so a large quantity may be off by a little more. */
export const closes = (qty, price, value, places = 2) => Math.abs(qty * price - value) <= qty * 0.51 * 10 ** -places + 0.011;
const placesOf = text => text.split('.')[1]?.length ?? 0;
/** All ways in which three numbers of a line fit together as quantity, price and value. */
function fits(words) {
  const out = []; for (let i = 0; i < words.length; i += 1) for (let j = i + 1; j < words.length; j += 1) for (let k = j + 1; k < words.length; k += 1) {
    const [qty, price, value] = [i, j, k].map(at => valueOf(words[at])); if (qty > 0 && price > 0 && value > 0 && closes(qty, price, value, Math.max(2, placesOf(words[j])))) out.push({ i, j, k, qty, price, value });
  }
  return out;
}
export const isDemat = text => /NSDL\s+Consolidated|About\s+NSDL|Central\s+Depository\s+Services|DP\s*ID\s*:|BO\s*ID\s*:/i.test(text);

export function readDemat(pages) {
  const all = pages.map(linesOf), head = all.slice(0, 3).flat().map(line => line.text).join('\n'); if (!isDemat(all.flat().map(line => line.text).join('\n'))) refuse('That is not a statement from NSDL or CDSL');
  const asOf = dayText(/\bto\s+(\d{1,2}[-/ ]\w{2,9}[-/ ]\d{4})/i.exec(head)?.[1]) ?? dayText(/as\s+on\s*:?\s*(\d{1,2}[-/ ]\w{2,9}[-/ ,]+\d{4})/i.exec(head)?.[1]) ?? refuse('No date was found on that statement');
  const rows = [], unsure = new Map(), seen = new Set(); let broker = 'Demat', moves = false, previous = '';
  for (const lines of all) {
    const starts = lines.map((line, at) => (line.words.some(word => ISIN.test(word.text)) ? at : -1)).filter(at => at >= 0);
    for (let at = 0; at < lines.length; at += 1) {
      const line = lines[at], text = line.text;
      if (/^(?:statement\s+of\s+)?transactions?\b|transactions?\s+(?:for|during)\s+the\s+period/i.test(text)) moves = true; else if (/^(?:statement\s+of\s+)?holdings?\b|holding\s+statement|^mutual\s+fund\s+folios/i.test(text)) moves = false;
      const name = /DP\s*Name\s*:?\s*(.+?)(?=\s+(?:DP\s*ID|BO\s*ID|CLIENT)|$)/i.exec(text)?.[1] ?? (/DP\s*ID\s*:/i.test(text) ? /^(.+?)\s+DP\s*ID/i.exec(text)?.[1] ?? previous : null);
      if (name && !/demat\s+account/i.test(name) && /[a-z]{3}/i.test(name)) { broker = tidyBroker(name); moves = false; } if (/^mutual\s+fund\s+folios/i.test(text)) broker = 'Fund folios'; previous = text;
      if (!starts.includes(at) || moves) continue;
      const isin = ISIN.exec(text)[0], next = starts[starts.indexOf(at) + 1] ?? lines.length, band = [line, ...lines.slice(at + 1, next).filter(other => line.y - other.y < 26 && !/\btotal\b|page\s+\d/i.test(other.text))], numbers = part => part.flatMap(each => each.words).filter(word => NUMBER.test(word.text)).map(word => word.text);
      const own = numbers([line]); let words = own, found = fits(own); if (!found.length) { words = numbers(band); found = fits(words); }
      if (!found.length) { if (words.some(word => valueOf(word) > 0)) unsure.set(isin, nameOf(band, isin)); continue; }
      // The value stands furthest to the right. When a line also prints what was paid, the same quantity fits twice.
      const best = found.reduce((a, b) => (b.k > a.k || (b.k === a.k && b.i > a.i) ? b : a)), cost = found.find(each => each.i === best.i && each.k < best.j), folio = words.slice(0, best.i).join(' '), id = [broker, isin, best.qty, /^INF/.test(isin) ? folio : ''].join('|');
      if (seen.has(id)) continue; seen.add(id); rows.push({ what: nameOf(band, isin), isin, much: String(best.qty), kind: /^INF/.test(isin) ? (broker === 'Fund folios' ? 'fund' : '') : /^INE.{4}0[17]|^INE.{4}08/.test(isin) ? '' : 'share', paid: cost ? String(cost.value) : '', broker, value: best.value });
    }
  }
  for (const row of rows) unsure.delete(row.isin); if (!rows.length) refuse('No holdings could be read from that statement');
  const printed = all.flat().map(line => /(?:grand\s+total|total\s+portfolio\s+value|consolidated\s+portfolio\s+value)\D*([\d,]+\.\d\d)\s*$/i.exec(line.text)?.[1]).filter(Boolean).map(valueOf), sum = rows.reduce((total, row) => total + row.value, 0);
  return { asOf, rows, unsure: [...unsure].map(([isin, name]) => ({ isin, name })), total: { read: Math.round(sum * 100) / 100, printed: printed.length ? Math.max(...printed) : null } };
}
const tidyBroker = text => text.replace(/\b(?:private|pvt|limited|ltd|broking|securities|stock\s*brokers?)\b\.?/gi, ' ').replace(/[^\w &.-]/g, ' ').replace(/\b\d{6,}\b/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase().replace(/\b\w/g, letter => letter.toUpperCase()).slice(0, 40) || 'Demat';
function nameOf(band, isin) { const from = band[0].words.find(word => word.text.includes(isin))?.to ?? 0; const words = band.flatMap((line, at) => line.words.filter(word => word.from > (at ? from - 2 : from) && !NUMBER.test(word.text) && !ISIN.test(word.text))).map(word => word.text); return words.join(' ').replace(/[<>"\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || isin; }
