/** Headlines: plain text, what they are about, and what doesn't belong here. */
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = text => text
  .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Math.min(0x10ffff, Number(code))))
  .replace(/&#x([0-9a-f]+);/gi, (_, code) => String.fromCodePoint(Math.min(0x10ffff, parseInt(code, 16))))
  .replace(/&(amp|lt|gt|quot|apos|nbsp);/g, (_, name) => ENTITIES[name]);

/** Marks that old Windows pages send where others expect a control character. */
const WINDOWS = Object.freeze({ '\u0085': '…', '\u0091': '‘', '\u0092': '’', '\u0093': '“', '\u0094': '”', '\u0095': '•', '\u0096': '–', '\u0097': '—' });
/** Plain text only. Decoded twice because some feeds escape their markup. */
export function cleanTitle(raw) {
  const text = decode(decode(String(raw ?? ''))).replace(/<[^>]*>/g, '').replace(/[\u0085\u0091-\u0097]/g, mark => WINDOWS[mark]).replace(/\p{Cc}/gu, ' ');
  return text.replace(/\s+/g, ' ').trim().slice(0, 240);
}
/** Many pages add the outlet's name behind the headline: "Rupee gains | Mint". */
export const withoutOutlet = title => title.replace(/\s+(?:[|•–—-]|::)\s+(?:[^|•–—-]{0,30}\b(?:News|Mint|Today|Times|Hindu|Moneycontrol|BusinessLine|Business Line|Standard|Express|NDTV|Profit|Trak\.in|Zee|Journal|India|Economy|Markets?|Business)\b[^|]{0,60})$/i, '').replace(/\s*\|\s*[^|]{1,40}$/, '').trim() || title;

const TOPIC_WORDS = Object.freeze({
  markets: /\b(stocks?|shares?|sensex|nifty|markets?|ipos?|smallcap|midcap|small-cap|mid-cap|bulls?|bears?|f&o|futures|options|rally|dividends?|buybacks?|q[1-4]|results|earnings|listing|brokerages?|fiis?|diis?|fpis?|investors?|bonds?|yields?)\b/i,
  economy: /\b(rbi|repo|inflation|cpi|wpi|gdp|gst|budget|econom(?:y|ic)|fiscal|deficit|exports?|imports?|trade|tariffs?|rupee|forex|jobs|employment|unemployment|monetary|interest rates?|fed|federal reserve|ecb|tax(?:es)?|labour force|industrial production)\b/i,
  gold: /\b(gold|silver|platinum|bullion|crude|oil|brent|opec|natural gas|copper|commodit(?:y|ies))\b/i,
  funds: /\b(mutual funds?|sips?|nav|nfos?|amfi|etfs?|fund houses?|elss|flexi[- ]cap|index funds?)\b/i,
});
/** What happened to a company. Read together with the company the headline names. */
const EVENT_WORDS = Object.freeze({
  results: /\b(q[1-4]|quarter(?:ly)?|results|earnings|net profit|net loss|pat|ebitda|revenue|topline|margins?)\b/i,
  rating: /\b(credit rating|(?:crisil|icra|care ratings?|ind-ra|moody'?s|fitch|s&p global)\b.*\b(?:rat(?:ing|es|ed)|outlook|upgrad\w+|downgrad\w+|affirm\w+)|rating (?:cut|raised|upgraded|downgraded))\b/i,
  target: /\b(target price|price target|raises? target|cuts? target|(?:buy|sell|hold|accumulate|reduce|overweight|underweight) (?:rating|call)|initiates? coverage|brokerages?|upgrades?|downgrades?)\b/i,
  order: /(?<!\b(?:demand|tax|gst|court|sebi|sat|nclt|penalty|interim|refund|assessment)\s)\b(orders?|contracts?|letter of (?:award|intent)|lowest bidder|l1 bidder|work order)\b(?!.{0,12}\b(?:tax|gst|court|penalty|sebi|demand)\b)/i,
  deal: /\b(acqui(?:re|res|red|sition)|merger|amalgamation|demerger|stake|joint venture|divest\w*|takeover|open offer|slump sale)\b/i,
  owners: /\b(promoters?|pledge[ds]?|block deals?|bulk deals?|offloads?|insider)\b/i,
  management: /\b(ceo|cfo|managing director|chairman|chairperson|resign\w*|steps? down|appoint\w*|auditors?)\b/i,
  regulator: /\b(sebi|show[- ]cause|penalty|fined?|tax demand|gst demand|raids?|probe|cbi|enforcement directorate|usfda|form 483|warning letter|import alert|nclt|insolvency|tribunal|court|lawsuit|ban(?:ned|s)?)\b/i,
  payout: /\b(dividends?|bonus (?:issue|shares?)|stock split|share split|buybacks?|rights issue|record date|ex-date)\b/i,
  capital: /\b(qip|preferential|fund ?rais\w+|raises? (?:rs|₹|\$)|ipo|fpo|ncds?|bond issue|commercial papers?|debt)\b/i,
});
const OFF_TOPIC_PATH = /\/(entertainment|sports?|cricket|ipl|lifestyle|life-style|bollywood|movies|astrology|horoscope|education|health|travel|food|web-stories|photos?|videos?|elections?|trends|viral|religion|technology\/gadgets|advertorial|brand-?connect|stockpricequote|mutual-funds\/nav)(\/|$)/i;
const OFF_TOPIC_WORDS = /\b(bigg boss|bollywood|cricket|ipl|horoscope|box office|web series|trailer|seiz(?:ed|es|ure)|smuggl\w*|narcotics?|heroin|cocaine|contraband|arrest(?:ed|s)?|murder\w*|rape\w*|suicide|movie|actress|actor|share price live|stock price, )\b/i;

export function topicsOf({ title, url, official }) {
  const topics = Object.keys(TOPIC_WORDS).filter(name => TOPIC_WORDS[name].test(title));
  if (/\/markets?\//i.test(url) && !topics.includes('markets')) topics.push('markets');
  if (/\/economy\//i.test(url) && !topics.includes('economy')) topics.push('economy');
  if (official) topics.push('official');
  return topics;
}
export const eventsOf = title => Object.keys(EVENT_WORDS).filter(name => EVENT_WORDS[name].test(title));
export const isOffTopic = ({ title, url }) => OFF_TOPIC_WORDS.test(title) || OFF_TOPIC_PATH.test(new URL(url).pathname);
