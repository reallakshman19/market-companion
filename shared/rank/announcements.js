/** What a company told the exchange, as points. Only words decide, so the same text always counts the same. */
const RULES = [
  ['Auditor resigned', -6, /resign[a-z]*[^.,|]{0,60}statutory auditors?|statutory auditors?[^.,|]{0,60}resign/i], ['Fraud or default', -8, /\bfraud\b|default(?:s|ed)? (?:on|in) (?:payment|repayment|interest|loan)|insolvency resolution process|\bcirp\b/i],
  ['Credit rating cut', -5, /rating[^.|]{0,120}(?:downgrad|revised downward|lowered)|downgrad[a-z]*[^.|]{0,60}rating/i], ['Credit rating raised', 4, /rating[^.|]{0,120}(?:upgrad|revised upward|raised)|upgrad[a-z]*[^.|]{0,60}rating/i],
  ['Order or action against it', -1, /action\(?s?\)? (?:initiated|taken)|orders? passed|\bpenalt(?:y|ies)\b|show cause/i], ['Work stopped', -2, /disruption of operations?|strikes?,? lockout|\bfire (?:incident|at|broke)/i],
  ['Chief executive or finance head left', -2, /resignation(?:(?!appointment|secretary)[^|]){0,90}?(?:managing director|chief executive|chief financial|\bceo\b|\bcfo\b)|(?:managing director|chief executive officer|chief financial officer|\bceo\b|\bcfo\b)\)?,?(?: of the company)?,? (?:has |have )?(?:resigned|tendered)/i],
  ['Order won', 2, /(?:bagg(?:ing|ed)|receiving|secur(?:ed|es|ing)|\bwon\b|\bwins\b|receives?|received)[^.|]{0,60}(?:(?:purchase |work )?orders?|contracts?)\b(?! under| from the (?:department|office|commissioner))/i], ['Shares bought back', 2, /buy-?\s?back (?:of|offer)/i], ['New plant at work', 1, /commencement of commercial (?:production|operations?)/i],
];
/** These reports come by the hundred and say nothing about the business. */
const ROUTINE = /trading window|newspaper publication|declaration of nav|regulation 57|certificate under|daily buy-?\s?back|loss of (?:share )?certificate|address change/i;
/** { name, points } or null when it doesn't count. */
export function markOf({ subject = '', text = '' }) {
  const all = `${subject} | ${text}`.replace(/\s+/g, ' '); if (ROUTINE.test(all)) return null;
  const found = RULES.find(([, , pattern]) => pattern.test(all)); return found ? { name: found[0], points: found[1] } : null;
}
/**
 * Points of 90 days, from rows { name, points, at }, the oldest first. Companies send most news twice, as a paper and as data,
 * so the same kind within two days is one. And a kind counts at most twice: ten small orders are no miracle.
 */
export function sumMarks(rows) {
  const kinds = new Map(), counted = []; for (const row of rows) { const own = kinds.get(row.name) ?? { points: row.points, count: 0, at: -Infinity }; if (row.at - own.at > 2 * 86_400_000) { own.count += 1; if (own.count < 3) counted.push(row); } own.at = row.at; kinds.set(row.name, own); }
  const list = [...kinds].sort((a, b) => Math.abs(b[1].points) - Math.abs(a[1].points) || a[0].localeCompare(b[0]));
  return { rows: counted, points: list.reduce((sum, [, { points, count }]) => sum + points * Math.min(2, count), 0), words: list.slice(0, 2).map(([name, { count }]) => name.toLowerCase() + (count > 1 ? `, ${count} times` : '')).join('; ') };
}
/** Items of NSE's feed: [{ id, at, name, symbol, subject, text, link }]. */
export function readFeed(xml) {
  const plain = value => String(value ?? '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, '&').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(), MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
  return [...String(xml).matchAll(/<item>([\s\S]*?)<\/item>/g)].flatMap(([, item]) => {
    const get = name => plain(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`).exec(item)?.[1]), link = get('link'), when = /^(\d{1,2})-([A-Za-z]{3})-(\d{4}) (\d\d):(\d\d)/.exec(get('pubDate')), month = when ? MONTHS.indexOf(when[2].toLowerCase()) : -1; if (month < 0 || !/^https:\/\/[a-z.]*nseindia\.(?:com|in)\//.test(link)) return [];
    const [text, subject = ''] = get('description').split(/\|\s*SUBJECT\s*:/i), at = Date.UTC(Number(when[3]), month, Number(when[1]), Number(when[4]), Number(when[5])) - 19_800_000;
    return [{ id: `${link}|${subject.trim()}`.slice(0, 400), at, name: get('title'), symbol: /\/([A-Z0-9&-]+)_\d{14}_/.exec(link)?.[1] ?? null, subject: subject.trim().slice(0, 200), text: text.trim().slice(0, 600), link }];
  });
}
