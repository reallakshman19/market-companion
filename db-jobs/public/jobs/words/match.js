/** Finds the companies and fund houses a headline names. */
import { COMPANY_ROWS } from './companies.js';

const rows = [];
let group = '';
for (const line of COMPANY_ROWS.trim().split('\n')) {
  if (line.startsWith('[')) { group = line.slice(1, -1); continue; }
  const [symbol, name, words = ''] = line.split('|');
  rows.push(Object.freeze({ symbol, name, group, words: Object.freeze(words.split(',').map(word => word.trim()).filter(Boolean)) }));
}
/** [{ symbol, name, group, words }] */
export const COMPANIES = Object.freeze(rows);

const HOUSES = `
360-one|360 ONE Mutual Fund
aditya-birla-sun-life|Aditya Birla Sun Life Mutual Fund|ABSL Mutual Fund, Aditya Birla Sun Life AMC, Aditya Birla Sun Life
angel-one|Angel One Mutual Fund
axis|Axis Mutual Fund|Axis AMC
bajaj-finserv|Bajaj Finserv Mutual Fund|Bajaj Finserv AMC
bandhan|Bandhan Mutual Fund|Bandhan AMC
bank-of-india|Bank of India Mutual Fund
baroda-bnp-paribas|Baroda BNP Paribas Mutual Fund|Baroda BNP Paribas
canara-robeco|Canara Robeco Mutual Fund|Canara Robeco
capitalmind|Capitalmind Mutual Fund
dsp|DSP Mutual Fund|DSP Asset Managers
edelweiss|Edelweiss Mutual Fund|Edelweiss AMC
franklin-templeton|Franklin Templeton Mutual Fund|Franklin Templeton India, Franklin Templeton, Franklin India
groww|Groww Mutual Fund
hdfc|HDFC Mutual Fund|HDFC AMC, HDFC Flexi Cap, HDFC Mid Cap
helios|Helios Mutual Fund|Helios Capital
hsbc|HSBC Mutual Fund
icici-prudential|ICICI Prudential Mutual Fund|ICICI Prudential AMC, ICICI Pru AMC, ICICI Pru MF
invesco|Invesco Mutual Fund|Invesco India
iti|ITI Mutual Fund
jio-blackrock|Jio BlackRock Mutual Fund|Jio BlackRock, JioBlackRock
jm-financial|JM Financial Mutual Fund
kotak|Kotak Mutual Fund|Kotak Mahindra AMC, Kotak AMC
lic|LIC Mutual Fund
mahindra-manulife|Mahindra Manulife Mutual Fund|Mahindra Manulife
mirae-asset|Mirae Asset Mutual Fund|Mirae Asset
motilal-oswal|Motilal Oswal Mutual Fund|Motilal Oswal AMC
navi|Navi Mutual Fund
nippon-india|Nippon India Mutual Fund|Nippon Life India, Nippon India
nj|NJ Mutual Fund
old-bridge|Old Bridge Mutual Fund
parag-parikh|PPFAS Mutual Fund|Parag Parikh, PPFAS
pgim-india|PGIM India Mutual Fund|PGIM India
quant|quant Mutual Fund|Quant Mutual Fund, Quant MF
quantum|Quantum Mutual Fund
samco|Samco Mutual Fund
sbi|SBI Mutual Fund|SBI Funds Management, SBI Funds
shriram|Shriram Mutual Fund
sundaram|Sundaram Mutual Fund
tata|Tata Mutual Fund|Tata Asset Management
taurus|Taurus Mutual Fund
trust|Trust Mutual Fund|TRUSTMF
unifi|Unifi Mutual Fund
union|Union Mutual Fund
uti|UTI Mutual Fund|UTI AMC
wealth-company|The Wealth Company Mutual Fund
whiteoak|WhiteOak Capital Mutual Fund|WhiteOak Capital, WhiteOak
zerodha|Zerodha Mutual Fund|Zerodha Fund House
`;
/** [{ id, name, words }] */
export const FUND_HOUSES = Object.freeze(HOUSES.trim().split('\n').map(line => {
  const [id, name, words = ''] = line.split('|');
  return Object.freeze({ id, name, words: Object.freeze([name.replace(/ Mutual Fund$/, ' MF'), ...words.split(',').map(word => word.trim()).filter(Boolean)]) });
}));

/** Longer names that hold a company's name but are something else. */
const OTHERS = ['Reserve Bank of India', 'Export-Import Bank of India', 'Zee Business', 'Zee News', 'Zee Media', 'SBI Research', 'SBI Securities', 'SBI Capital', 'SBI Caps', 'SBI Ecowrap', 'ICICI Securities',
  'ICICI Direct', 'HDFC Securities', 'Axis Securities', 'Kotak Securities', 'Kotak Institutional Equities', 'PNB MetLife', 'LIC Mutual Fund', 'LIC MF', 'SBI MF', 'Siemens Energy AG', 'Siemens Healthineers', 'Hyundai Motor Group',
  'Tata Group', 'ITC claims', 'Trent Boult', 'Trent Alexander', 'Trent Bridge', 'Titan submersible', 'NCC cadets', 'NCC Cadets', 'BEML Layout', 'Oil India Company', 'IndiGo Airlines crash'];

const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
/** As written, or all in capitals. Names of up to three letters only as written, so that VI doesn't become Vodafone Idea. */
const forms = word => (word.length > 3 && word !== word.toUpperCase() ? [word, word.toUpperCase()] : [word]);
function finder(entries) {
  const meant = new Map();
  for (const [word, value] of entries) for (const form of forms(word)) { const list = meant.get(form) ?? []; if (value && !list.includes(value)) list.push(value); meant.set(form, list); }
  // Longest first: "Union Bank of India" must not count as "Bank of India".
  const words = [...meant.keys()].sort((a, b) => b.length - a.length || (a < b ? -1 : 1));
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}&])(?:${words.map(escape).join('|')})(?![\\p{L}\\p{N}&])`, 'gu');
  return title => [...new Set([...title.normalize('NFKC').replace(/[’‘]/g, "'").matchAll(pattern)].flatMap(([word]) => meant.get(word.replace(/\s+/g, ' ')) ?? []))];
}
const others = OTHERS.map(name => [name, null]);
export const companiesIn = finder([...COMPANIES.flatMap(row => [row.name.replace(/\s*\(.*\)$/, ''), ...row.words].map(word => [word, row.symbol])), ...others]);
export const fundsIn = finder(FUND_HOUSES.flatMap(row => [row.name, ...row.words].map(word => [word, row.id])));
