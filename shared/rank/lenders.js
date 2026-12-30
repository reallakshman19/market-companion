/**
 * Not every company of the group Finance lends, and one check on a bank before it can be a buy.
 * All of this is switched off until the owner turns it on: without a `kind`, nothing counts differently. Switched on, no point of a bank or
 * another lender moves, the companies of Finance that don't lend are counted like any other company, and insurers and holdings get no place.
 * The check gives and takes no points. Tried on ten years of 44 banks, a scorecard for bad loans, margins and capital raised three times its false alarms.
 */
const list = text => new Set(text.split(' '));
/** The group Finance, sorted by what each company lives on. A name that is in none of these gets no view, rather than a wrong one. */
export const FINANCE = Object.freeze({
  lender: list('BAJFINANCE IRFC IREDA PFC RECLTD CHOLAFIN SHRIRAMFIN MUTHOOTFIN MANAPPURAM LICHSGFIN M&MFIN BAJAJHFL SBICARD HUDCO AADHARHFC AAVAS APTUS CANFINHOME CGCL CREDITACC FIBE FIVESTAR HDBFS HOMEFIRST IFCI IIFL INCRDFIN INDIASHLTR LTF MONEYVIEW PAISALO PIRAMALFIN PNBHOUSING POONAWALLA SAMMAANCAP SBFC SUNDARMFIN SVATANTRA TATACAP'),
  company: list('ICICIAMC PAYTM POLICYBZR HDFCAMC NAM-INDIA BSE MCX CDSL CAMS KFINTECH ANGELONE MOTILALOFS GROWW 360ONE ABSLAMC ANANDRATHI CHOICEIN CRISIL IEX MOBIKWIK NUVAMA PINELABS SBIFUNDS UTIAMC ZAGGLE'),
  insurer: list('SBILIFE HDFCLIFE ICICILIFE ICICIGI LICI GICRE GODIGIT NIACL NIVABUPA STARHEALTH MFSL'),
  holding: list('BAJAJFINSV JIOFIN TATAINVEST ABCAPITAL AIIL BAJAJHLDNG CHOLAHLDNG EDELWEISS JMFINANCIL RELIGARE'),
});
/** Why a kind gets no place in the ranking. */
export const NO_VIEW = Object.freeze({
  insurer: 'no view: an insurer needs a scorecard of its own', holding: 'no view: a holding or mixed group has to be valued by its parts', unsorted: 'no view: this finance company isn\'t sorted yet',
});
/** 'bank', 'lender', 'company', or one of NO_VIEW. `sector` is the word of the accounts, for a share the news archive doesn't know. */
export function kindOf(symbol, group, sector) {
  if (group === 'Banks') return 'bank';
  if (group === 'Finance') return Object.keys(FINANCE).find(kind => FINANCE[kind].has(symbol)) ?? 'unsorted';
  if (group) return 'company';
  const text = String(sector ?? ''); return /insur/i.test(text) ? 'insurer' : /bank/i.test(text) ? 'bank' : /financ|nbfc/i.test(text) ? 'unsorted' : 'company';
}
export const isLender = kind => kind === 'bank' || kind === 'lender';

/** Only the lender's own accounts give these. The accounts of its group often show them as 0. */
export const ALONE = Object.freeze(new Set(['gnpa', 'nnpa', 'nnpaBefore', 'creditCost', 'nim', 'casa', 'cet1', 'capital', 'loanGrowth']));
/** True when the period of a row says that a figure is the company's own. */
export function isAlone(period) {
  const tokens = String(period ?? '').trim().split(/[\s,;./()[\]:'’–—-]+/).filter(Boolean);
  const basis = /^(standalone|unconsolidated)$/i;
  // Quarters, halves and nine months as banks write them: Q2 FY27, Q2FY27, 2QFY27, H1FY27, 9MFY27, FY27Q2. Then dates: 30th, Sep26, September.
  const date = /^(?:\d{1,4}|\d{1,2}(?:st|nd|rd|th)|fy\d{0,4}(?:q[1-4]|h[12])?|(?:q[1-4]|[1-4]q|h[12]|[12]h|9m)(?:fy\d{2,4})?|quarter|half|months?|ended|ending|as|of|at|on|to|for|year|(?:un)?audited|(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\d{2}|\d{4})?)$/i;
  return tokens.filter(word => basis.test(word)).length === 1 && tokens.every(word => basis.test(word) || date.test(word));
}

const there = Number.isFinite, say = value => String(value).replace('-', '−');
/** The most net bad loans, and the least room above the total capital that the Reserve Bank asks for. Owner's decision of 29 December 2026. */
export const LIMITS = Object.freeze({ nnpa: 3, room: 1 });
/** Total capital the Reserve Bank asks for, buffers included: 9% and 2.5% of most banks, more of the three largest (its list of November 2026), 15% of a small finance bank. A fact may raise the current floor. See https://rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid=64025 for the increments. */
const LARGEST = Object.freeze({ SBIN: 12.3, HDFCBANK: 11.9, ICICIBANK: 11.7 }), SMALL = list('AUBANK CAPITALSFB EQUITASBNK ESAFSFB JSFB SURYODAY UJJIVANSFB UTKARSHBNK');
export function leastCapital(x) {
  // Dated historical replays supply their contemporary floor separately from imported facts.
  const floor = there(x.historicalFloor) && !x.symbol ? x.historicalFloor
    : LARGEST[x.symbol] ?? (SMALL.has(x.symbol) || /small fin/i.test(x.name ?? '') ? 15 : 11.5);
  return there(x.capitalLeast) ? Math.max(floor, x.capitalLeast) : floor;
}
/**
 * What another lender says in place of a check. On 30 December 2026 one was tried on 55 of them, failed ones included, in the yearly reviews of
 * 2014 to 2024: two or more of five signs (leverage, thin earnings, a sprint in assets, dear funding, a falling share). It caught 6 of 19 reviews
 * that trouble followed, at 5 of 10 lenders, with 41 false alarms, under the pass mark set before. At their last review before it, the bank check caught 4 of the 10, and not DHFL.
 */
export const NO_LENDER_CHECK = 'none is proven for finance companies that lend. The one tried on 55 of them warned of trouble at only 5 of the 10 that got into it, and most of its alarms were false';
/** The two figures the check can't do without: field, and its name in the tab Facts. */
export const CHECKED = Object.freeze({ nnpa: 'Net bad loans', capital: 'Total capital' });
/**
 * { state, words, missing, conflicts }. 'fails' and 'unchecked' keep a bank from being a buy, and neither moves a point. 'clear' is only that nothing was
 * found: Yes Bank was clear before its trouble, like a quarter of those in the ten-year test. 'none': another lender, for which no check is proven.
 */
export function safetyOf(x) {
  if (x.kind === 'lender') return { state: 'none', words: NO_LENDER_CHECK, missing: [], conflicts: [] };
  if (x.kind !== 'bank') return null;
  // Where reports of the same day disagree, each of their figures is tried. They only matter when some would block the bank and others not.
  const pending = x.pendingSafety ?? [], told = field => pending.find(item => item.values && item.field === field)?.values, conflicts = [];
  const over = value => value > LIMITS.nnpa, short = (capital, least) => there(capital) && capital + 1e-9 < least + LIMITS.room, split = list => list.some(Boolean) && !list.every(Boolean);
  const capitals = told(CHECKED.capital) ?? [x.capital], floors = (told('Total capital it needs') ?? [x.capitalLeast]).map(value => leastCapital({ ...x, capitalLeast: value }));
  if (split((told(CHECKED.nnpa) ?? [x.nnpa]).map(over))) conflicts.push(CHECKED.nnpa);
  if (split(capitals.flatMap(capital => floors.map(least => short(capital, least))))) conflicts.push(...[CHECKED.capital, 'Total capital it needs'].filter(told));
  const least = leastCapital(x), missing = Object.keys(CHECKED).filter(field => !there(x[field])).map(field => CHECKED[field]), found = [];
  if (over(x.nnpa) && !conflicts.includes(CHECKED.nnpa)) found.push(`net bad loans of ${say(x.nnpa)}%, and ${LIMITS.nnpa}% is the most`);
  if (short(x.capital, least) && !conflicts.some(field => field !== CHECKED.nnpa)) found.push(`total capital of ${say(x.capital)}%, and it needs ${say(least)}% with ${LIMITS.room} point to spare`);
  const gaps = [missing.length ? `no figure of its own, or only an old one, for ${missing.join(' and ').toLowerCase()}` : ''];
  for (const { field, day, previous, values } of pending) {
    if (values && !conflicts.includes(field)) continue;
    if (!missing.includes(field)) missing.push(field);
    gaps.push(values ? `${field} dated ${day} is given as ${values.map(value => say(value) + '%').join(' and ')}, on both sides of the limit` : `${field} dated ${day} needs review${previous ? ', prior figure dated ' + previous : ''}`);
  }
  if (there(x.capitalLeast) && x.capitalLeast < least) {
    if (!missing.includes('Total capital it needs')) missing.push('Total capital it needs');
    gaps.push(`reported minimum ${say(x.capitalLeast)}% is below the applicable floor of ${say(least)}%`);
  }
  const gap = gaps.filter(Boolean).join('; ');
  if (found.length) return { state: 'fails', words: `no buy: it fails the safety check with ${[...found, ...(gap ? [gap] : [])].join('; ')}`, missing, conflicts };
  if (gap) return { state: 'unchecked', words: `no buy yet: the safety check couldn't be made${gaps[0] ? ', with ' : '. '}${gap}`, missing, conflicts };
  return { state: 'clear', words: `the safety check found nothing, with net bad loans of ${say(x.nnpa)}% and total capital of ${say(x.capital)}% where it needs ${say(least)}%. That is no reason to buy`, missing, conflicts };
}
const priority = row => row.safety?.state === 'fails' ? 0 : row.safety?.state === 'unchecked' ? 1 : 2;
/** The more serious first: a bank that fails the check, then one that couldn't be checked, then the fewest points. */
export const byConcern = (a, b) => priority(a) - priority(b) || a.total - b.total;
/**
 * What a held bank or other lender below the owner's line says in place of a sale. Owner's decision of 30 December 2026: in the ten-year test 163 of 210
 * bank reviews and 126 of 136 non-bank lender reviews had no trouble within two years.
 */
export function reviewWords({ total, safety }, line) {
  if (safety.state === 'none') {
    return `Review this lender. It has ${total} points, below your line of ${line}. No safety check is proven for non-bank lenders`;
  }
  const words = safety.words.replace(/^no buy(?: yet)?: /, '').replace(/\. That is no reason to buy$/, ''), points = `${total} points, and your line is ${line}`;
  if (safety.state === 'fails') return `Review this one first: ${words}. It has ${points}`;
  if (safety.state === 'unchecked') return `Review, and complete the safety check first: ${words}. It has ${points}`;
  return `Review, no sale on points alone: ${points}. T${words.slice(1)}`;
}
