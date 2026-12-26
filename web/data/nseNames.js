/** The archive's companies, for symbol search and for matching news. No prices. Any other valid NSE symbol can still be typed in full. */
import { COMPANIES } from '../../db-jobs/public/jobs/words/match.js';

export const NSE_NAMES = COMPANIES;
const BY_SYMBOL = new Map(NSE_NAMES.map(row => [row.symbol, row]));
export const stockName = symbol => BY_SYMBOL.get(symbol)?.name ?? null;
/** Names a headline may use for this stock. */
export const stockWords = symbol => {
  const row = BY_SYMBOL.get(symbol);
  return row ? [row.name.replace(/\s*\(.*\)$/, ''), ...row.words] : [];
};

const plain = text => text.toLowerCase().replace(/[^a-z0-9&]+/g, ' ').trim();

/** Best matches first: exact symbol, symbol start, name start, then any word. */
export function searchStocks(query, limit = 8) {
  const text = plain(query);
  if (!text) return [];
  const score = row => {
    const symbol = plain(row.symbol), all = [row.name, ...row.words].map(plain);
    if (symbol === text || all.includes(text)) return 0;
    if (symbol.startsWith(text)) return 1;
    if (all.some(name => name.startsWith(text))) return 2;
    if (all.some(name => name.includes(' ' + text))) return 3;
    return 9;
  };
  return NSE_NAMES.map(row => ({ row, rank: score(row) })).filter(item => item.rank < 9)
    .sort((a, b) => a.rank - b.rank || a.row.name.length - b.row.name.length).slice(0, limit).map(item => item.row);
}
