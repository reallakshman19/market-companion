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
  const tokens = String(period ?? '').trim().split(/[\s,./():–-]+/).filter(Boolean);
  const basis = /^(standalone|unconsolidated)$/i;
  const date = /^(?:\d{1,4}|fy\d{0,4}|q[1-4]|[1-4]q(?:fy\d{2,4})?|quarter|ended|ending|as|of|at|on|year|jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)$/i;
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
/** The two figures the check can't do without: field, and its name in the tab Facts. */
export const CHECKED = Object.freeze({ nnpa: 'Net bad loans', capital: 'Total capital' });
/**
 * { state, words, missing }. 'fails' and 'unchecked' keep a bank from being a buy, and neither makes a sale. 'clear' is only that nothing was
 * found: Yes Bank was clear before its trouble, like a quarter of those in the ten-year test. 'none': another lender, which the check was never tried on.
 */
export function safetyOf(x) {
  if (x.kind === 'lender') return { state: 'none', words: 'no safety check, because it was only tried on banks', missing: [] };
  if (x.kind !== 'bank') return null;
  const least = leastCapital(x), missing = Object.keys(CHECKED).filter(field => !there(x[field])).map(field => CHECKED[field]), found = [];
  if (x.nnpa > LIMITS.nnpa) found.push(`net bad loans of ${say(x.nnpa)}%, and ${LIMITS.nnpa}% is the most`);
  if (there(x.capital) && x.capital < least + LIMITS.room) found.push(`total capital of ${say(x.capital)}%, and it needs ${say(least)}% with ${LIMITS.room} point to spare`);
  const gaps = [missing.length ? `no figure of its own, or only an old one, for ${missing.join(' and ').toLowerCase()}` : ''];
  for (const { field, day, previous } of x.pendingSafety ?? []) {
    if (!missing.includes(field)) missing.push(field);
    gaps.push(`${field} dated ${day} needs review${previous ? ', prior figure dated ' + previous : ''}`);
  }
  if (there(x.capitalLeast) && x.capitalLeast < least) {
    if (!missing.includes('Total capital it needs')) missing.push('Total capital it needs');
    gaps.push(`reported minimum ${say(x.capitalLeast)}% is below the applicable floor of ${say(least)}%`);
  }
  const gap = gaps.filter(Boolean).join('; ');
  if (found.length) return { state: 'fails', words: `no buy: it fails the safety check with ${[...found, ...(gap ? [gap] : [])].join('; ')}`, missing };
  if (gap) return { state: 'unchecked', words: `no buy yet: the safety check couldn't be made${gaps[0] ? ', with ' : '. '}${gap}`, missing };
  return { state: 'clear', words: `the safety check found nothing, with net bad loans of ${say(x.nnpa)}% and total capital of ${say(x.capital)}% where it needs ${say(least)}%. That is no reason to buy`, missing };
}
