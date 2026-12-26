/**
 * A list of what someone owns, as people write it: only the name and the quantity are needed.
 * `readOwnList` finds the columns, `readOwnRow` says what one row means. What a name stands for is looked up elsewhere.
 */
import { parseCatalogueCsv } from '../catalog/instrumentMaster.js';
import { monthsLater, rangeOf, readWhen } from './when.js';

const simple = text => String(text ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** The columns of the list, with the headings that people and brokers use for them. */
export const OWN_COLUMNS = Object.freeze({
  isin: ['isin', 'isin code', 'isin no', 'isin number'],
  what: ['what', 'name', 'symbol', 'trading symbol', 'tradingsymbol', 'holding', 'stock', 'stock name', 'stock symbol', 'scrip', 'scrip name', 'security', 'security name', 'company', 'company name', 'instrument', 'instrument name', 'scheme', 'scheme name', 'fund', 'fund name', 'item', 'asset', 'description'],
  much: ['how much', 'quantity', 'qty', 'units', 'shares', 'quantity available', 'total quantity', 'net quantity', 'holding quantity', 'free quantity', 'quantity held', 'no of shares', 'closing units', 'balance units', 'unit balance', 'balance', 'grams', 'number', 'amount'],
  kind: ['kind', 'type', 'asset type', 'asset class', 'instrument type', 'category'],
  paid: ['paid', 'paid in all', 'invested', 'invested value', 'invested amount', 'investment', 'investment value', 'amount invested', 'cost', 'total cost', 'cost value', 'purchase value', 'buy value', 'holding cost'],
  each: ['paid each', 'average price', 'avg price', 'avg cost', 'average cost', 'average cost price', 'avg cost price', 'average buy price', 'avg buy price', 'buy average', 'buy price', 'purchase price', 'purchase nav', 'average nav', 'avg nav', 'price', 'rate'],
  bought: ['bought', 'bought on', 'date', 'purchase date', 'buy date', 'date bought', 'since', 'start date', 'opened'],
  broker: ['broker', 'account', 'bank', 'where', 'held at', 'demat', 'depository'], portfolio: ['portfolio', 'group', 'goal', 'owner'],
  worth: ['worth now', 'worth', 'value now', 'my value'], note: ['note', 'notes', 'remarks', 'comment'],
});
const ORDER = ['what', 'much', 'kind', 'paid', 'bought', 'broker'];
export const EMPTY_ROW = Object.freeze({ what: '', much: '', kind: '', paid: '', bought: '', broker: '', worth: '' });

/** Rows from pasted cells or from a file turned into text. `trades` is true when the file lists trades, not holdings. */
export function readOwnList(text) {
  const clean = String(text ?? '').replace(/^\uFEFF/, ''); if (!clean.trim()) return { rows: [], trades: false };
  const mark = [['\t', clean.split('\t').length], [';', clean.split(';').length], [',', clean.split(',').length]]; const separator = mark[0][1] > 1 ? '\t' : mark[1][1] > mark[2][1] ? ';' : ',';
  // Cells copied from Excel are apart by tabs, so the commas inside "1,62,000" stay.
  const table = separator === ',' ? parseCatalogueCsv(clean) : clean.split(/\r?\n/).filter(line => line.trim()).map(line => line.split(separator).map(cell => cell.trim().replace(/^"(.*)"$/s, '$1').replaceAll('""', '"')));
  const known = new Map(Object.entries(OWN_COLUMNS).flatMap(([field, words]) => words.map(word => [word, field])));
  const at = table.slice(0, 40).findIndex(row => { const fields = new Set(row.map(cell => known.get(simple(cell))).filter(Boolean)); return fields.size >= 2 && (fields.has('what') || fields.has('isin')); });
  let map = Object.fromEntries(ORDER.map((field, index) => [field, index]));
  if (at >= 0) {
    const names = table[at].map(simple); map = {};
    if (names.some(name => /^(?:trade|transaction|order|execution) (?:type|date|id)$|^buy sell$|^side$/.test(name))) return { rows: [], trades: true };
    const taken = new Set(); for (const [field, words] of Object.entries(OWN_COLUMNS)) { const found = words.map(word => names.indexOf(word)).find(index => index >= 0 && !taken.has(index)); if (found !== undefined) { map[field] = found; taken.add(found); } }
  }
  const rows = table.slice(at + 1).map(cells => Object.fromEntries(Object.entries(map).map(([field, index]) => [field, String(cells[index] ?? '').trim()]))).filter(row => (row.what || row.isin) && !/^(?:grand )?total\b/i.test(row.what ?? ''));
  return { rows: rows.slice(0, 2_000), trades: false };
}

const WEIGHTS = [[/\bkgs?\b|\bkilo/i, 1000], [/\btolas?\b/i, 11.6638], [/\b(?:sovereigns?|pavans?|pawans?)\b/i, 8], [/\d\s*g(?:ms?|rams?|r)?\b|\bgrams?\b/i, 1]];
/** "₹1,62,000", "5 lakh", "24 g", "USD 5,000". Null when there is no number in it. */
export function readAmount(text) {
  const clean = String(text ?? '').replace(/₹|\brs\.?(?=[\s\d])|\binr\b/gi, ' ').trim(), number = /-?\d[\d,]*(?:\.\d+)?|-?\.\d+/.exec(clean); if (!number) return null;
  const value = Number(number[0].replaceAll(',', '')), rest = clean.slice(0, number.index) + ' ' + clean.slice(number.index + number[0].length), times = /\bcr(?:ores?)?\b/i.test(rest) ? 1e7 : /\bla(?:kh|c)s?\b/i.test(rest) ? 1e5 : 1;
  const weight = WEIGHTS.find(([pattern]) => pattern.test(clean)), currency = /\$/.test(rest) ? 'USD' : /\b(USD|OMR|EUR|GBP|AED|SGD|JPY|CHF|AUD|CAD|HKD|SAR|QAR|KWD|BHD)\b/i.exec(rest)?.[1].toUpperCase() ?? null;
  return Number.isFinite(value) ? { value: value * times * (weight?.[1] ?? 1), grams: Boolean(weight), currency } : null;
}
/** Every kind of thing, in the order in which its words are looked for. */
const KINDS = [
  ['lent', /\blent\b|\blending\b|money given|receivable/], ['loan', /\bloans?\b|\bemi\b|\bmortgage\b|\bborrowed\b|\bi owe\b|credit card/],
  ['gold bond', /gold bonds?|\bsgb\w*/], ['etf', /\betfs?\b|\bbees\b/], ['fund', /\bfunds?\b|\bmutual\b|\bmf\b|\bscheme\b|\bsip\b/], ['silver', /\bsilver\b/], ['gold', /\bgold\b|jewel/],
  ['recurring', /\brecurring\b|\brd\b/], ['epf', /\bepf\b|provident fund|\bpf\b/], ['ppf', /\bppf\b/], ['nps', /\bnps\b|pension/], ['post', /post office|\bnsc\b|\bkvp\b|\bscss\b|sukanya|\bssy\b|kisan vikas|savings certificate/],
  ['deposit', /\bdeposits?\b|\bfds?\b|\bfixed\b/], ['bond', /\bbonds?\b|\bncds?\b|debenture/], ['insurance', /\binsurance\b|\bulips?\b|\bpolicy\b|\bendowment\b|\blic\b/],
  ['property', /\bpropert(?:y|ies)\b|\bflat\b|\bhouse\b|\bplot\b|\bland\b|apartment|\bvilla\b/], ['vehicle', /\bvehicles?\b|\bcar\b|\bbike\b|scooter|motorcycle/], ['unlisted', /\bunlisted\b|\bprivate company\b|start ?up/],
  ['abroad', /\babroad\b|\bforeign (?:share|stock|fund)|\bus (?:share|stock|fund|etf)|\boman|\bnasdaq\b|\bnyse\b|\bespp\b|\brsus?\b/], ['coin', /\bcoins?\b|crypto|bitcoin|ethereum/], ['cash', /\bcash\b|currency|foreign money/],
  ['savings', /\bsavings?\b|\bbank\b|current account/], ['share', /\bshares?\b|\bstocks?\b|\bequit(?:y|ies)\b/], ['other', /\bother\b|\banything\b/],
];
export const kindOf = text => { const words = simple(text); return (words && KINDS.find(([, pattern]) => pattern.test(words))?.[0]) || null; };
export const TERM_WORDS = new Set(['lent', 'loan', 'recurring', 'epf', 'ppf', 'post', 'deposit', 'bond', 'savings']);
/** Things without a market price. You say what they are worth. */
export const OWN_WORTH = Object.freeze({ property: { mix: 'Property', tax: 'other' }, vehicle: { mix: 'Other', tax: 'none' }, unlisted: { mix: 'Stocks', tax: 'other' }, nps: { mix: 'Retirement', tax: 'none' }, insurance: { mix: 'Other', tax: 'none' }, abroad: { mix: 'Overseas', tax: 'other' }, other: { mix: 'Other', tax: 'other' } });
/** One of it, when nothing else is said. */
const SINGLE = new Set(['property', 'vehicle', 'nps', 'insurance', 'other']);

/** "deposit, 7.1%, until Mar 2027", "home loan 8.4%, 25,000 a month". */
export function readTerms(kind, text, bought, asOf) {
  const rate = /(\d+(?:\.\d+)?)\s*(?:%|percent|per cent|p\.?a\b)/i.exec(text), end = /\b(?:until|till|ends?|ending|matures?|maturity|to)\s+(?:on\s+|in\s+)?([a-z0-9][a-z0-9 ./-]*?)(?=\s*(?:,|;|$))/i.exec(text), monthly = /(?:\bemi\b(?:\s*of)?|\bmonthly\b)\s*(?:rs\.?|₹)?\s*(\d[\d,]*)|(\d[\d,]*)\s*(?:a|per|\/|each|every)\s*month/i.exec(text), long = /(\d+(?:\.\d+)?)\s*[- ]?(years?|yrs?|months?)\b/i.exec(text.replace(monthly?.[0] ?? '\0', ''));
  let last = end ? readWhen(end[1]) : ''; if (end && last === null) return { why: `can't read the end "${end[1].slice(0, 20)}"` };
  if (!last && long) { const { level, from } = rangeOf(bought), after = monthsLater(from ?? asOf, Math.round(Number(long[1]) * (/^m/i.test(long[2]) ? 1 : 12))), text_ = String(after); last = level === 'day' || level === 'none' ? `${text_.slice(0, 4)}-${text_.slice(4, 6)}-${text_.slice(6)}` : level === 'month' ? `${text_.slice(0, 4)}-${text_.slice(4, 6)}` : text_.slice(0, 4); }
  return { kind, rate: rate ? Number(rate[1]) : 0, ...(monthly ? { monthly: Number((monthly[1] ?? monthly[2]).replaceAll(',', '')) } : {}), ...(last ? { end: last } : {}), ...(/paid out|pays out|payout/i.test(text) ? { pays: true } : {}) };
}

/**
 * What one row says: { name, kind, qty, grams, karat, currency, paid, bought, terms, worth, account }, or { why }.
 * `kind` is null when the row doesn't say and the name has to tell.
 */
export function readOwnRow(row, asOf) {
  const name = String(row.what ?? '').replace(/[<>"\\|]|\p{Cc}/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60), isin = String(row.isin ?? '').trim().toUpperCase(), saidKind = String(row.kind ?? '').trim();
  if (!name && !isin) return { why: 'needs a name' };
  const much = readAmount(row.much), paid = readAmount(row.paid), each = readAmount(row.each), worth = readAmount(row.worth), bought = readWhen(row.bought);
  if (String(row.much ?? '').trim() && !much) return { why: `can't read "${String(row.much).slice(0, 20)}" as a quantity` };
  if (bought === null) return { why: `can't read "${String(row.bought).slice(0, 20)}" as a date` };
  const range = rangeOf(bought); if (range.from && range.from > asOf) return { why: 'was bought after the day of this list' };
  const said = kindOf(saidKind), fromName = kindOf(name), kind = said ?? (much?.grams ? (fromName === 'silver' ? 'silver' : 'gold') : null), account = [row.broker, row.portfolio].map(text => String(text ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean).join(' / ').slice(0, 40);
  const base = { name: name || isin, isin: /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(isin) ? isin : null, kind, hint: fromName, bought, account, currency: paid?.currency ?? each?.currency ?? much?.currency ?? null, worth: worth && worth.value > 0 ? worth : null, note: String(row.note ?? '').slice(0, 280) };
  const single = SINGLE.has(kind ?? fromName) && !base.isin, termed = TERM_WORDS.has(kind ?? '') || (!kind && TERM_WORDS.has(fromName ?? '')), qty = much?.value ?? (single ? 1 : termed ? paid?.value ?? worth?.value ?? null : null);
  if (!(qty > 0)) return { ...base, why: qty === null ? 'needs a quantity' : 'needs a quantity above zero' };
  const total = paid?.value ?? (each ? each.value * qty : null); if (total !== null && !(total >= 0)) return { ...base, why: 'can\'t have cost less than nothing' };
  const terms = termed ? readTerms(kind ?? fromName, `${name}, ${saidKind}`, bought, asOf) : null; if (terms?.why) return { ...base, why: terms.why };
  const karat = /\b(24|22|18)\s*(?:k|kt|ct|carat|karat)\b/i.exec(`${saidKind} ${name}`)?.[1] ?? null;
  return { ...base, qty, grams: Boolean(much?.grams), ...(['gold', 'silver'].includes(kind) || much?.grams ? { karat: karat ?? '24' } : {}), saidKarat: Boolean(karat), paid: total, terms };
}
