/** What a row of the tab Facts means: a figure of a company, or something that happened. The same on phone and PC. */
import { ALONE, isAlone } from './lenders.js';

/** Figures by name: [field, unit, least, most, days until it is too old]. */
export const FIGURES = Object.freeze({
  'Sales growth, 3 years, a year': ['sales3y', '%', -60, 200, 460], 'Profit growth, 3 years, a year': ['profit3y', '%', -90, 400, 460], ROCE: ['roce', '%', -100, 200, 460], ROE: ['roe', '%', -100, 200, 460], ROA: ['roa', '%', -50, 80, 460],
  'Operating cash to profit': ['cashToProfit', '%', -1_000, 2_000, 460], 'Liabilities to assets': ['liabilityRatio', '%', 0, 300, 460], 'P/E': ['pe', 'times', 0, 2_000, 45], 'P/E, usual in 5 years': ['peMiddle', 'times', 0, 2_000, 400], 'P/E of its sector': ['sectorPe', 'times', 0, 1_000, 120],
  'P/B': ['pb', 'times', 0, 500, 45], 'P/B, usual in 5 years': ['pbMiddle', 'times', 0, 500, 400], 'Promoters, change in a year': ['promotersChange', 'points', -80, 80, 200], 'Foreign funds, change in a year': ['foreignChange', 'points', -80, 80, 200], 'Cost of the fund': ['cost', '%', 0, 4, 400],
  // For banks: two for the safety check, the rest for a judgment in words. None gives points. The least is above 0 where a 0 in a filing mostly means that the field was left blank.
  'Gross bad loans': ['gnpa', '%', 0.05, 60, 160], 'Net bad loans': ['nnpa', '%', 0.01, 40, 160], 'Net bad loans a year ago': ['nnpaBefore', '%', 0.01, 40, 160], 'Credit cost': ['creditCost', '%', -5, 30, 160],
  'Net interest margin': ['nim', '%', 0.3, 30, 160], 'Low-cost deposits': ['casa', '%', 1, 95, 160], 'Core capital': ['cet1', '%', 3, 100, 160], 'Total capital': ['capital', '%', 3, 120, 160], 'Total capital it needs': ['capitalLeast', '%', 11.5, 25, 460],
  'Loan growth in a year': ['loanGrowth', '%', -60, 200, 160], 'Profit a share growth, 3 years, a year': ['eps3y', '%', -90, 400, 460], 'Bad loans the Reserve Bank added': ['foundBad', '%', 0, 2_000, 730],
});
/** What each figure means, so that everyone who looks it up brings the same one. */
export const MEANINGS = Object.freeze({
  'Sales growth, 3 years, a year': 'Average yearly growth of sales over the last three full years', 'Profit growth, 3 years, a year': 'Average yearly growth of net profit over the last three full years', ROCE: 'Return on capital employed, last full year. Not for banks and lenders', ROE: 'Return on equity, last full year', ROA: 'Return on assets, last full year. For banks and lenders',
  'Operating cash to profit': 'Cash from operations divided by net profit, times 100, last full year', 'Liabilities to assets': 'All liabilities without the shareholders\' own money, divided by total assets, times 100, last balance sheet. Many pages count that money under Total liabilities: take off equity capital and reserves first', 'P/E': 'Price divided by the profit a share of the last 12 months. The date is the day you saw it', 'P/E, usual in 5 years': 'The middle or average P/E of the last 5 years', 'P/E of its sector': 'P/E of its industry, as the page gives it',
  'P/B': 'Price divided by the book value a share. The date is the day you saw it', 'P/B, usual in 5 years': 'The middle or average P/B of the last 5 years', 'Promoters, change in a year': 'Their holding in the newest quarter minus the one four quarters before, in percentage points', 'Foreign funds, change in a year': 'Holding of foreign institutions (FII) in the newest quarter minus the one four quarters before, in percentage points', 'Cost of the fund': 'Expense ratio (TER) of exactly this plan',
  'Gross bad loans': 'Gross NPA, or gross stage 3, as a share of all loans, newest quarter. Standalone, and say so under Period', 'Net bad loans': 'Net NPA, or net stage 3, as a share of net loans, newest quarter. Standalone, and say so under Period', 'Net bad loans a year ago': 'The same share four quarters before. The date is that of the newest quarter. Standalone, and say so under Period', 'Credit cost': 'Provisions for bad loans in the newest quarter times four, divided by average loans. Standalone, and say so under Period',
  'Net interest margin': 'As the lender reports it, newest quarter. Standalone, and say so under Period', 'Low-cost deposits': 'Current and savings deposits (CASA) as a share of all deposits, newest quarter. Banks only. Standalone, and say so under Period', 'Core capital': 'CET1 ratio, newest quarter. Banks only. Standalone, and say so under Period', 'Total capital': 'Total capital adequacy ratio (CRAR), newest quarter. Standalone, and say so under Period', 'Total capital it needs': 'The least total capital that the Reserve Bank asks of this bank, buffers included. Only needed where it isn\'t the usual 11.5%, or 15% for a small finance bank',
  'Loan growth in a year': 'Loans now against four quarters before. Standalone, and say so under Period', 'Profit a share growth, 3 years, a year': 'Average yearly growth of profit a share over the last three full years, corrected for bonus issues and splits', 'Bad loans the Reserve Bank added': 'Bad loans the Reserve Bank found beyond those reported (divergence), divided by those reported, times 100, from the notes of the annual report. 0 only if the report says there were none',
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
  const safetyFields = new Set(['nnpa', 'capital', 'capitalLeast']), rejected = [];
  const now = daysOf(today), figures = {}, web = [], notes = [], note = (row, why, waits = false) => {
    const name = factName(row.field), spec = FIGURES[name];
    if (spec && safetyFields.has(spec[0]) && validDay(row.day) && row.day <= today && now - daysOf(row.day) <= spec[4]
      && (!row.made || daysOf(row.made) <= now)) rejected.push({ name, field: spec[0], row });
    notes.push({ id: row.id, field: row.field, value: row.value, link: row.link, why, waits }); }, good = [];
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
    if (ALONE.has(figure[0]) && !isAlone(row.period)) { note(row, 'has to be the lender\'s own figure, with the word standalone under Period'); continue; }
    const value = factNumber(row.value); if (!Number.isFinite(value)) { note(row, 'is not a number'); continue; }
    if (value === 0 && figure[2] > 0 && ALONE.has(figure[0]) && !trusted.has(row.id)) { note(row, 'is 0, which in a filing mostly means blank. It waits until you have looked at it', true); continue; }
    if ((value < figure[2] || value > figure[3]) && !trusted.has(row.id)) { note(row, 'is far from anything usual. It waits until you have looked at it', true); continue; }
    good.push({ row, name, day, page, figure, value });
  }
  const close = (a, b) => Math.abs(a - b) <= Math.max(0.5, Math.abs(b) * 0.08), order = (a, b) => (a.day === b.day ? (a.row.revisedAt || 0) - (b.row.revisedAt || 0) || (a.row.id < b.row.id ? -1 : 1) : a.day < b.day ? -1 : 1);
  const corrected = new Set(), rivals = [];
  for (const [name, [field]] of Object.entries(FIGURES)) {
    const own = good.filter(item => item.figure && item.name === name).sort(order), taken = []; let last = null;
    for (const item of own) {
      const against = last?.value ?? held[field] ?? null, far = against !== null && !close(item.value, against) && (Math.sign(item.value) !== Math.sign(against) || item.value / against > 2 || item.value / against < 0.5), same = own.some(other => other !== item && other.page.hostname !== item.page.hostname && (safetyFields.has(field) ? other.day === item.day && other.value === item.value : close(other.value, item.value)));
      if (far && !same && !trusted.has(item.row.id)) { note(item.row, `is far from the last one, ${Number(against.toFixed(2))}. It waits until you have looked at it`, true); continue; }
      if (item.row.revises) corrected.add(item.row.revises);
      last = { value: item.value, id: item.row.id, link: item.page.href, day: item.day, period: item.row.period, unit: item.figure[1], added: item.row.made, single: !same }; taken.push(last);
    }
    // Of two reports of the same day the order of the rows decides nothing for a bank's check. One that the owner confirmed counts, or one that corrects the other.
    if (last && safetyFields.has(field)) {
      const open = taken.filter(item => item.day === last.day && !corrected.has(item.id)), sure = open.filter(item => trusted.has(item.id)), left = sure.length ? sure : open;
      if (left.length && !left.includes(last)) last = left.at(-1);
      const values = [...new Set(left.map(item => item.value))]; if (values.length > 1) rivals.push({ field: name, id: last.id, day: last.day, values, ids: left.map(item => item.id) });
    }
    if (last) figures[field] = last;
  }
  // The same thing told twice within a month is one happening.
  for (const item of good.filter(each => !each.figure).sort(order)) {
    const twin = web.find(other => other.name === item.name && daysOf(item.day) - daysOf(other.day) <= 30); if (twin) { twin.pages.add(item.page.hostname); continue; }
    const said = factNumber(item.row.points ?? ''); if (said !== null && item.row.points !== '' && said !== HAPPENINGS[item.name]) note(item.row, `counts ${HAPPENINGS[item.name]} points, not ${said}`);
    web.push({ name: item.name, points: HAPPENINGS[item.name], id: item.row.id, link: item.page.href, day: item.day, pages: new Set([item.page.hostname]) });
  }
  // Keep the prior observation for comparison, but never use it to clear a newer disputed report.
  const pendingSafety = rejected.filter(({ field, row }) => !corrected.has(row.id) && (!figures[field] || row.day >= figures[field].day))
    .map(({ name, field, row }) => ({ field: name, id: row.id, day: row.day, previous: figures[field]?.day })).concat(rivals);
  return { figures, ...(pendingSafety.length && { pendingSafety }), web: web.map(({ pages, ...item }) => ({ ...item, single: pages.size < 2 })), notes };
}
