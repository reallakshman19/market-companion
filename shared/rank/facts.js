/** What a row of the tab Facts means: a figure of a company, or something that happened. The same on phone and PC. */
/** Figures by name: [field, unit, least, most, days until it is too old]. */
export const FIGURES = Object.freeze({
  'Sales growth, 3 years, a year': ['sales3y', '%', -60, 200, 460], 'Profit growth, 3 years, a year': ['profit3y', '%', -90, 400, 460], ROCE: ['roce', '%', -100, 200, 460], ROE: ['roe', '%', -100, 200, 460], ROA: ['roa', '%', -50, 80, 460],
  'Operating cash to profit': ['cashToProfit', '%', -1_000, 2_000, 460], 'Liabilities to assets': ['liabilityRatio', '%', 0, 300, 460], 'P/E': ['pe', 'times', 0, 2_000, 45], 'P/E, usual in 5 years': ['peMiddle', 'times', 0, 2_000, 400], 'P/E of its sector': ['sectorPe', 'times', 0, 1_000, 120],
  'P/B': ['pb', 'times', 0, 500, 45], 'P/B, usual in 5 years': ['pbMiddle', 'times', 0, 500, 400], 'Promoters, change in a year': ['promotersChange', 'points', -80, 80, 200], 'Foreign funds, change in a year': ['foreignChange', 'points', -80, 80, 200], 'Cost of the fund': ['cost', '%', 0, 4, 400],
});
/** What each figure means, so that everyone who looks it up brings the same one. */
export const MEANINGS = Object.freeze({
  'Sales growth, 3 years, a year': 'Average yearly growth of sales over the last three full years', 'Profit growth, 3 years, a year': 'Average yearly growth of net profit over the last three full years', ROCE: 'Return on capital employed, last full year. Not for banks and lenders', ROE: 'Return on equity, last full year', ROA: 'Return on assets, last full year. For banks and lenders',
  'Operating cash to profit': 'Cash from operations divided by net profit, times 100, last full year', 'Liabilities to assets': 'All liabilities without the shareholders\' own money, divided by total assets, times 100, last balance sheet. Many pages count that money under Total liabilities: take off equity capital and reserves first', 'P/E': 'Price divided by the profit a share of the last 12 months. The date is the day you saw it', 'P/E, usual in 5 years': 'The middle or average P/E of the last 5 years', 'P/E of its sector': 'P/E of its industry, as the page gives it',
  'P/B': 'Price divided by the book value a share. The date is the day you saw it', 'P/B, usual in 5 years': 'The middle or average P/B of the last 5 years', 'Promoters, change in a year': 'Their holding in the newest quarter minus the one four quarters before, in percentage points', 'Foreign funds, change in a year': 'Holding of foreign institutions (FII) in the newest quarter minus the one four quarters before, in percentage points', 'Cost of the fund': 'Expense ratio (TER) of exactly this plan',
});
/** Happenings by name, with the points each is worth. Nobody can give another number. */
export const HAPPENINGS = Object.freeze({
  'Credit rating raised': 6, 'Credit rating cut': -6, 'Large order won': 3, 'Large order lost': -3, 'Owners bought shares': 4, 'Owners sold shares': -4, 'Owners pledged shares': -4, 'Auditor resigned': -8, 'Penalty from a regulator or a court': -5, 'Fraud or default reported': -12,
  'Chief executive or finance head left': -2, 'Results above what was expected': 4, 'Results below what was expected': -4, 'Outlook raised by the company': 3, 'Outlook cut by the company': -3, 'Plant or service stopped': -3, 'Shares bought back': 2,
});
export const HAPPENED_DAYS = 180;
const simple = text => String(text ?? '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, ' ').trim();
const FIGURE_BY = new Map(Object.keys(FIGURES).map(name => [simple(name), name])), HAPPENING_BY = new Map(Object.keys(HAPPENINGS).map(name => [simple(name), name]));
export const factName = text => FIGURE_BY.get(simple(text)) ?? HAPPENING_BY.get(simple(text)) ?? null;
/** A page that anyone can open. An address inside the own network, or one with a name and password, is none. */
export function pageOf(link) { try { const url = new URL(String(link).trim()); return /^https?:$/.test(url.protocol) && !url.username && /\.[a-z]{2,}$/i.test(url.hostname) && !/^example\.|\.example\.|\.(?:local|internal)$/i.test(url.hostname) ? url : null; } catch { return null; } }
export const factNumber = value => (typeof value === 'number' ? value : /^\s*[-−+]?[\d,]*\.?\d+\s*(?:%|x|times|points)?\s*$/i.test(String(value)) ? Number(String(value).replace(/[,%+\s]|x|times|points/gi, '').replace('−', '-')) : null);
const daysOf = text => Date.parse(String(text).slice(0, 10) + 'T00:00:00Z') / 86_400_000;
export function validDay(text) {
  return /^\d{4}-\d\d-\d\d$/.test(String(text)) && Number.isFinite(daysOf(text)) &&
    new Date(daysOf(text) * 86_400_000).toISOString().slice(0, 10) === text;
}
const normalized = value => String(value ?? '').trim().toLowerCase().replace(/^(?:x|×)$/, 'times').replace(/^percent$/, '%');
/**
 * All facts about one company, given by its rows. `today` is a date such as 2026-12-26, `held` what the PC has from its own
 * source, and `trusted` the rows the owner has looked at.
 * { figures: { field: { value, id, link, day, single } }, web: [{ name, points, id, link, day }], notes: [{ id, why, waits }] }
 */
export function readFacts(rows, { today, held = {}, trusted = new Set() } = {}) {
  const now = daysOf(today), figures = {}, web = [], notes = [], note = (row, why, waits = false) => { notes.push({ id: row.id, field: row.field, value: row.value, link: row.link, why, waits }); }, good = [];
  for (const row of rows) {
    const name = factName(row.field), figure = FIGURES[name], day = validDay(row.day) ? row.day : null, page = pageOf(row.link);
    if (!name) { if (row.points !== '' && row.points !== null && row.points !== undefined) note(row, 'has points, but no name from the list of facts'); continue; }
    if (!page) { note(row, 'has no link, so it doesn\'t count'); continue; } if (!day || daysOf(day) > now || (row.made && (!validDay(String(row.made).slice(0, 10)) || daysOf(row.made) > now))) { note(row, 'has no date, or one that is still to come'); continue; }
    if (now - daysOf(day) > (figure ? figure[4] : HAPPENED_DAYS)) { if (figure) note(row, 'is out of date'); continue; }
    if (!figure) { good.push({ row, name, day, page }); continue; }
    const suffix = /(%|times|x|points)\s*$/i.exec(String(row.value))?.[1];
    if (normalized(row.unit || suffix) !== figure[1] || (suffix && normalized(suffix) !== figure[1])) {
      note(row, 'needs the unit ' + figure[1]); continue;
    }
    const value = factNumber(row.value); if (!Number.isFinite(value)) { note(row, 'is not a number'); continue; }
    if ((value < figure[2] || value > figure[3]) && !trusted.has(row.id)) { note(row, 'is far from anything usual. It waits until you have looked at it', true); continue; }
    good.push({ row, name, day, page, figure, value });
  }
  const close = (a, b) => Math.abs(a - b) <= Math.max(0.5, Math.abs(b) * 0.08), order = (a, b) => (a.day === b.day ? (a.row.revisedAt || 0) - (b.row.revisedAt || 0) || (a.row.id < b.row.id ? -1 : 1) : a.day < b.day ? -1 : 1);
  for (const [name, [field]] of Object.entries(FIGURES)) {
    const own = good.filter(item => item.figure && item.name === name).sort(order); let last = null;
    for (const item of own) {
      const against = last?.value ?? held[field] ?? null, far = against !== null && !close(item.value, against) && (Math.sign(item.value) !== Math.sign(against) || item.value / against > 2 || item.value / against < 0.5), same = own.some(other => other !== item && other.page.hostname !== item.page.hostname && close(other.value, item.value));
      if (far && !same && !trusted.has(item.row.id)) { note(item.row, `is far from the last one, ${Number(against.toFixed(2))}. It waits until you have looked at it`, true); continue; }
      last = { value: item.value, id: item.row.id, link: item.page.href, day: item.day, period: item.row.period, unit: item.figure[1], added: item.row.made, single: !same };
    }
    if (last) figures[field] = last;
  }
  // The same thing told twice within a month is one happening.
  for (const item of good.filter(each => !each.figure).sort(order)) {
    const twin = web.find(other => other.name === item.name && daysOf(item.day) - daysOf(other.day) <= 30); if (twin) { twin.pages.add(item.page.hostname); continue; }
    const said = factNumber(item.row.points ?? ''); if (said !== null && item.row.points !== '' && said !== HAPPENINGS[item.name]) note(item.row, `counts ${HAPPENINGS[item.name]} points, not ${said}`);
    web.push({ name: item.name, points: HAPPENINGS[item.name], id: item.row.id, link: item.page.href, day: item.day, pages: new Set([item.page.hostname]) });
  }
  return { figures, web: web.map(({ pages, ...item }) => ({ ...item, single: pages.size < 2 })), notes };
}
