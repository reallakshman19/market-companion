/**
 * Checks what an assistant answered. It doesn't judge the opinion. It asks: does every figure have a record, do the points add
 * up, and do they match the ranking of that day?
 */
const NUMBER = /[-−+]?\d[\d,]*(?:\.\d+)?/g, toNumber = text => Number(text.replace(/[,+]/g, '').replace('−', '-'));
/** Parts of a text that hold digits but state nothing: links, row numbers, dates, periods, names of tabs and spans of time. */
const NO_FIGURES = [/https?:\/\/\S+/gi, /\b[FIAB]-[\w-]+/g, /\bn[0-9a-f]{10}\b/g, /\brows?\s+[\d–,\- and]+/gi, /\b\d{4}-\d\d(?:-\d\d)?\b/g, /\b\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:,?\s+\d{4})?/gi, /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{4}\b/gi, /\b(?:fy|q[1-4])\s?'?\d{0,4}\b/gi, /\b(?:19|20)\d\d(?:-\d\d)?\b(?!\s*%)/g, /\b\d+[- ]?(?:day|week|month|year|quarter)s?\b/gi, /\b(?:last|past|in|over|for)\s+\d+\s+(?:days|weeks|months|years|quarters)\b/gi, /nifty\s?\d+/gi, /\b52-week\b/gi];
/** What a figure is about, when its part of the sentence says so. Then only a record about the same thing can prove it. */
const ABOUT = Object.freeze({ assets: /\broa\b/i, cash: /cash/i, leverage: /liabilit/i, sector: /sector|industry/i, sales: /\bsales\b|\brevenue/i, profit: /\bprofits?\b|\bearnings\b/i, pe: /\bp\/?e\b/i, pb: /\bp\/?b\b/i, capital: /\broce\b|on its capital/i, own: /\broe\b|on its own money/i, promoters: /\bpromoters?\b/i, foreign: /\bforeign\b|\bfiis?\b/i });
/** [{ text, value, digits, signed, percent, about: [subjects] }] */
export function figuresIn(text) {
  let rest = String(text ?? ''); for (const pattern of NO_FIGURES) rest = rest.replace(pattern, ' ');
  return rest.split(/;|,(?!\d)|\.(?!\d)|\b(?:and|but|while|with)\b/i).flatMap(part => [...part.matchAll(NUMBER)].map(found => ({ text: found[0], value: toNumber(found[0]), digits: /\.(\d+)$/.exec(found[0])?.[1].length ?? 0, signed: /^[-−+]/.test(found[0]), percent: /^\s?(?:%|per\s?cent)/i.test(part.slice(found.index + found[0].length)), about: Object.keys(ABOUT).filter(name => ABOUT[name].test(part)) }))).filter(item => Number.isFinite(item.value));
}
/** A figure may be rounded, and written without its sign: "down 34%" for −34. */
const fits = ({ value, digits, signed }, known) => Math.abs(Math.abs(known) - Math.abs(value)) <= 10 ** -digits / 2 + 1e-9 && (!signed || !known || Math.sign(known) === Math.sign(value));
function hasRecord(figure, records, points) {
  if (figure.about.length) return records.some(record => (record.strict ? figure.about.every(name => record.about.includes(name)) : figure.about.some(name => record.about.includes(name))) && (!figure.percent || record.percent) && fits(figure, record.value));
  return records.some(record => (!figure.percent || record.percent) && fits(figure, record.value)) || (!figure.percent && points.some(value => fits(figure, value)));
}
/** The version of the ranking an answer was given on, from its cell "Rows used". */
export const citedRun = text => /\bRun ([\w-]+)/i.exec(String(text ?? ''))?.[1] ?? null;
/** Row numbers an answer names: facts, inbox, book and headlines. */
export const citedIn = text => [...new Set([...String(text ?? '').matchAll(/\b[FIB]-[\w-]*\w|\bn[0-9a-f]{10}\b/g)].map(([id]) => id))];

/**
 * `row`: one line of the tab Answers. `x`: what the program knows about that company then:
 * { known, ranked, held, stored, webs, sell, place, points: [numbers], texts: [records in words, such as "sales +18% a year"], ids: Set }.
 * Gives { state: 'good' | 'bad', figures, problems: [words] }.
 */
export function checkAnswer(row, x) {
  const problems = [], number = value => (value == null || !String(value).trim() || !Number.isFinite(toNumber(String(value))) ? null : toNumber(String(value))), points = number(row.points), stored = number(row.stored), web = number(row.web), side = String(row.side).toLowerCase().trim();
  if (!x?.known) return { state: 'bad', figures: 0, problems: ['names no company or fund that the ranking has'] };
  if (x.knownOn && x.asked !== x.knownOn) problems.push('no matching dated ranking for this answer');
  if (!x.eligible && !x.fund && side === 'buy' && !(x.place >= 1 && x.place <= 3)) problems.push('outside the top three');
  if (x.eligible === 'review' && side === 'sell') problems.push('says sell, but a bank or other lender you hold below your line is up for review');
  else if (x.eligible && x.eligible !== side) problems.push('outside the saved shortlist');
  if (x.total !== undefined && points !== x.total) problems.push('total differs from this ranking');
  const run = citedRun(row.rows);
  if (run && run !== x.run) problems.push('the cited ranking version differs');
  if (!['buy', 'sell'].includes(side) && !(side === 'review' && x.eligible === 'review')) problems.push('doesn\'t say buy or sell'); if (points === null) problems.push('gives no points');
  if (!x.fund && points !== null && stored !== null && web !== null && Math.abs(stored + web - points) > 0.01) problems.push(`${stored} and ${web} don't make ${points}`);
  if (!x.fund && (stored === null || web === null)) problems.push('leaves out the stored points or the web points');
  if (stored !== null && x.stored !== null && stored !== x.stored && !x.earlier?.includes(stored)) problems.push(`says ${stored} stored points, the ranking has ${x.stored}`); if (x.fund && points !== null && points !== x.total) problems.push(`says ${points} points, the ranking has ${x.total}`);
  if (!x.fund && web !== null && !x.webs.includes(web)) problems.push(`says ${web} web points, the facts give ${x.webs.at(-1)}`);
  if (!x.ranked) problems.push('the ranking gives it no place, because too little is known'); if (side === 'sell' && !x.held) problems.push('says sell, but you don\'t hold it'); if (side === 'sell' && x.ranked && points !== null && points >= x.sell) problems.push(`says sell with ${points} points, your line is ${x.sell}`); if (side === 'buy' && x.ranked && points !== null && points < x.sell) problems.push(`says buy with ${points} points, your line is ${x.sell}`);
  const cited = citedIn(`${row.rows} ${row.for} ${row.against}`), lost = cited.filter(id => !x.ids.has(id)); for (const id of lost) problems.push(`names ${id}, and there is no such row`);
  if (!String(row.for ?? '').trim() || !String(row.against ?? '').trim()) problems.push('leaves out what speaks for it or against it');
  const exactRun = run && run === x.run;
  if (!cited.length && !exactRun) problems.push('cite a source ID for this company');
  const supported = x.evidence?.filter(f => cited.includes(f.id));
  const claims = [row.for, row.against].filter(text => !exactRun || !x.reasons?.includes(text));
  for (const claim of supported ? claims : []) {
    const periods = String(claim).match(/\b(?:FY\s*['’]?\d{2,4}|Q[1-4](?:\s+\d{4})?|\d{4}-\d\d-\d\d)\b/gi) ?? [];
    for (const period of periods) {
      const norm = text => String(text).toUpperCase().replace(/[ ’']/g, '');
      if (!supported?.some(f => norm(f.period).includes(norm(period)) || f.day === period)) problems.push('unconfirmed period ' + period);
    }
  }
  if (supported && claims.some(claim => /\d\s*(?:times|x)\b/i.test(claim)) && !supported.some(f => f.unit === 'times')) problems.push('unit differs from the cited record');
  const records = supported ? supported.flatMap(f => {
    const value = Number(f.value);
    return Number.isFinite(value) && f.value !== '' ? [{ value, strict: true, percent: f.unit === '%', about: Object.keys(ABOUT).filter(key => ABOUT[key].test(f.field)) }] : [];
  }) : x.texts.flatMap(figuresIn), own = [...x.points, points, stored, web, x.sell, x.place].filter(value => value !== null && value !== undefined), figures = claims.flatMap(figuresIn);
  for (const figure of figures) if (!hasRecord(figure, records, supported ? [] : own)) problems.push(`${figure.text}${figure.percent ? '%' : ''} has no record`);
  return { state: problems.length ? 'bad' : 'good', figures: figuresIn(row.for).length + figuresIn(row.against).length, problems };
}

/** An answer pasted as text: lines of the form  buy | INFY | 74 | 56 | 18 | for | against | rows. */
export function readPasted(text) {
  return String(text ?? '').split(/\r?\n/).flatMap(line => { const cells = line.replace(/^\s*\|?|\|?\s*$/g, '').split('|').map(cell => cell.replace(/\*\*|`/g, '').trim()); return cells.length >= 7 && /^(?:buy|sell|review)$/i.test(cells[0]) && cells[1] ? [{ side: cells[0].toLowerCase(), name: cells[1].slice(0, 120), points: cells[2], stored: cells[3], web: cells[4], for: cells[5].slice(0, 1_000), against: cells[6].slice(0, 1_000), rows: (cells[7] ?? '').slice(0, 500) }] : []; });
}
export const SPANS = Object.freeze([['1 month', 1], ['3 months', 3], ['6 months', 6], ['1 year', 12]]);
/** The share's move and the index's over the same days. Null while the span isn't over. */
export function sinceThen(shares, index, day, end) {
  const at = (rows, wanted) => { let found = null; for (const row of rows) { if (row.day > wanted) break; found = row; } return found; }, last = Math.min(shares.at(-1)?.day ?? 0, index.at(-1)?.day ?? 0); if (last < end) return null;
  const [a, b, c, d] = [at(shares, day), at(shares, end), at(index, day), at(index, end)]; return a?.c > 0 && b?.c > 0 && c?.c > 0 && d?.c > 0 && a.day === c.day && b.day === d.day && b.day > a.day ? { own: (b.c / a.c - 1) * 100, index: (d.c / c.c - 1) * 100 } : null;
}
