/** Reads files that hold trades: the old Market page's backups and lists, and CSV files from a broker or from here. */
import { createHash } from 'node:crypto';
import { parseMarketLists } from '../../../shared/lists/marketLists.js';
import { normalizeListingIdentity, parsePortfolioPositionKey } from '../../../shared/portfolio/listingIdentity.js';
import { decodeAccountBackup, UNIFIED_FORMAT } from '../../../shared/portfolio/portfolioUnifiedBackup.js';
import { dayNumber } from '../clock.mjs';
import { STATEMENT_FORMAT } from './statement.mjs';
import { NOTE_FORMAT } from '../../../shared/files/contractNote.js';
import { readCsv } from '../../../shared/files/tradeTable.js';

export { COLUMNS, csvRows, joinFills, readDay, readKind, readNumber } from '../../../shared/files/tradeTable.js';

const WORKSPACE_FORMAT = 'nw-market-workspace-backup-v1';
const refuse = message => { throw Object.assign(new Error(message), { status: 400 }); };
export function readFile(name, text) {
  const clean = String(text ?? '').replace(/^\uFEFF/, ''); if (!clean.trim()) refuse('That file is empty');
  if (/^\s*[{[]/.test(clean)) return readJson(clean);
  if (/\0|^PK/.test(clean.slice(0, 400))) refuse('That file has no text in it. Choose the CSV or Excel file itself');
  return { what: 'csv', name, ...readCsv(clean) };
}
function readJson(text) {
  let file; try { file = JSON.parse(text); } catch { refuse('That file is damaged, or is not a file this page knows'); }
  if (file?.format === UNIFIED_FORMAT) return { what: 'account', ...accountsOf([file]) };
  if (file?.format === WORKSPACE_FORMAT) {
    // The old page's own check: nothing in the file may have changed since it was written.
    if (!file.payload || createHash('sha256').update(JSON.stringify(file.payload)).digest('hex') !== file.sha256) refuse('That backup is damaged. Its check number does not match');
    return { what: 'workspace', madeAt: file.payload.createdAt ?? null, ...accountsOf((file.payload.accounts ?? []).map(account => ({ format: UNIFIED_FORMAT, ...account }))) };
  }
  if (file?.schema === 'market-lists-v1') { try { return { what: 'lists', ...parseMarketLists(text) }; } catch (error) { refuse(error.message); } }
  if (file?.format === STATEMENT_FORMAT) return readFunds(file);
  if (file?.format === NOTE_FORMAT) return readTrades(file);
  return refuse('This page knows the files from Settings > Market records and CSV files. This is something else');
}
/** What the page read from a CAMS or KFintech statement. Only trades and fund names come here, not the file and nothing personal. */
function readFunds({ rows, funds, folios, from, to, warnings, opening, undone, tax, stray }) {
  if (!Array.isArray(rows) || rows.length > 100_000) refuse('That statement could not be read');
  const text = value => String(value ?? '').slice(0, 160), list = value => (Array.isArray(value) ? value : []);
  return { what: 'statement', rows: rows.map(row => ({ day: row?.day, seq: Number(row?.seq) || 0, kind: text(row?.kind), qty: row?.qty, price: row?.price, charges: row?.charges, note: text(row?.note), said: { isin: text(row?.said?.isin) || null, symbol: text(row?.said?.symbol) } })),
    about: { funds, folios, from, to, undone, tax, stray, warnings: list(warnings).slice(0, 40).map(item => ({ name: text(item.name), day: item.day, off: item.off })), opening: list(opening).slice(0, 40).map(item => ({ name: text(item.name), units: item.units })) } };
}
/** What the page read from a contract note: the trades and their costs, nothing about you. */
function readTrades({ rows, broker, number, about }) {
  if (!Array.isArray(rows) || rows.length > 20_000) refuse('That contract note could not be read'); const text = value => String(value ?? '').slice(0, 120);
  return { what: 'note', broker: text(broker), rows: rows.map(row => ({ day: row?.day, seq: Number(row?.seq) || 0, kind: row?.kind === 'sell' ? 'sell' : 'buy', qty: Number(row?.qty), price: Number(row?.price), charges: row?.charges === null || row?.charges === undefined ? null : Number(row.charges), note: text(row?.note), said: { isin: text(row?.said?.isin) || null, symbol: text(row?.said?.symbol) } })),
    about: { number: text(number), broker: text(broker), trades: Number(about?.trades) || 0, whole: about?.whole ?? null, charges: about?.charges ?? null, left: Number(about?.left) || 0, bad: (Array.isArray(about?.bad) ? about.bad : []).slice(0, 20).map(text) } };
}
/** The old page's order of a day is kept, because its totals depend on it. */
function accountsOf(files) {
  if (!files.length) refuse('That backup has no accounts in it');
  const rows = [], prices = [];
  for (const file of files) {
    let account; try { account = decodeAccountBackup(file); } catch (error) { refuse(error.message); }
    const { portfolio, events } = account, name = portfolio.name.trim().slice(0, 40);
    const items = [...portfolio.transactions.map(row => ({ ...row, trade: true, sequenceIndex: Number(row.sequenceIndex) || 0 })), ...events].sort((a, b) => a.date.localeCompare(b.date) || a.sequenceIndex - b.sequenceIndex || Number(Boolean(b.trade)) - Number(Boolean(a.trade)) || String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? '')) || String(a.id).localeCompare(String(b.id)));
    let day = null, seq = 0;
    for (const item of items) {
      seq = item.date === day ? seq + 1 : 0; day = item.date;
      const at = { account: name, day: dayNumber(item.date), seq };
      if (item.trade) { const [exchange, ...symbol] = item.instrumentKey.split(':'); rows.push({ ...at, kind: item.type.toLowerCase(), said: { exchange, symbol: symbol.join(':'), isin: normalizeListingIdentity(item.listingIdentity, item.instrumentKey)?.isin ?? null }, qty: Number(item.quantity), price: Number(item.price), charges: item.fee === null || item.fee === undefined || item.fee === '' ? null : Number(item.fee), note: item.notes ?? '' }); continue; }
      const target = item.instrumentKey ? parsePortfolioPositionKey(item.instrumentKey) : null, said = target ? { exchange: target.parsed.exchange, symbol: target.parsed.symbol, isin: target.identity?.isin ?? null } : null, note = item.reference ?? '';
      if (item.type === 'SPLIT' || item.type === 'BONUS') rows.push({ ...at, kind: item.type.toLowerCase(), said, qty: item.numerator / item.denominator, price: null, charges: 0, note });
      else rows.push({ ...at, kind: { DEPOSIT: 'deposit', WITHDRAWAL: 'withdraw', FEE: 'charge', DIVIDEND: 'dividend' }[item.type], said, qty: 1, price: item.amount, charges: 0, note });
    }
    for (const [key, mark] of Object.entries(portfolio.manualPriceMarks ?? {})) { const target = parsePortfolioPositionKey(key); if (target && Number(mark?.price) > 0 && /^\d{4}-\d\d-\d\d$/.test(mark.asOfDate ?? '')) prices.push({ said: { exchange: target.parsed.exchange, symbol: target.parsed.symbol, isin: target.identity?.isin ?? null }, price: Number(mark.price), day: dayNumber(mark.asOfDate) }); }
  }
  return { rows, prices, accounts: [...new Set(rows.map(row => row.account))] };
}
