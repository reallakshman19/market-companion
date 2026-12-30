// Public issuer releases and CARE disclosures, as printed in the annual comparison columns.
// Do not use today's adjusted prices, private holdings or reconstructed publisher dates.
function pair(symbol, isin, kind, unit, basis, published, source, location, previous, current) {
  const row = (year, values) => ({ end: year + '-03-31', months: 12, published, source, location, ...values });
  const year = Number(published.slice(0,4));
  return { symbol, isin, kind, unit, basis, asOf:published, annual:[row(year-1,previous),row(year,current)] };
}
const cr = 'INR crore', group = 'consolidated', own = 'standalone';
export const tcs = pair('TCS','INE467B01029','company',cr,group,'2025-04-10',
  'https://www.tcs.com/content/dam/tcs/investor-relations/financial-statements/2024-25/q4/IND%20AS/Consolidated.pdf', 'Balance sheet, profit and loss, note 18 and operating cash flows',
  {sales:240893,profit:46099,assets:146449,equity:91319,cash:44338,eps:125.88},
  {sales:255324,profit:48797,assets:159629,equity:95771,cash:48908,eps:134.19});
tcs.asOf = '2025-04-11';
tcs.quote = { price:3231.50,day:tcs.asOf,isin:tcs.isin,currency:'INR',epsEnd:'2025-03-31',source:'https://www.equitypandit.com/historical-data/TCS' };
export const infy = pair('INFY','INE009A01021','company','USD million',group,'2025-04-17',
  'https://www.infosys.com/investors/reports-filings/quarterly-results/2024-2025/q4/documents/ifrs-usd-press-release.pdf', 'p. 6, IFRS statement of income before minority interest and balance sheet',
  {sales:18562,profit:3169,op:3834,assets:16523,equity:10605,liabilities:5918,eps:0.77},
  {sales:19277,profit:3162,op:4071,assets:17419,equity:11255,liabilities:6164,eps:0.76});
export const bank = pair('HDFCBANK','INE040A01034','bank',cr,own,'2025-04-19',
  'https://www.hdfc.bank.in/tamil/content/dam/hdfcbankpws/in/en/pdf/financial-results/2024-2025/quarter-4/financial-results-for-the-quarter-and-year-ended-March-31-2025.pdf', 'Standalone income rows 3, 14, capital adequacy and balance sheet. Merger affected FY24 comparability.',
  {sales:307581.55,profit:60812.27,capital:18.8,assets:3617623.06,deposits:2397986.28,advances:2484861.52,debt:662153.07},
  {sales:346149.32,profit:67347.36,capital:19.55,assets:3910198.94,deposits:2744714.90,advances:2619608.61,debt:547930.90});
export const itc = pair('ITC','INE154A01025','company',cr,group,'2025-05-22',
  'https://itcportal.com/content/dam/itc-corporate/stock-exchange-/2025/lodr-22may25.pdf', 'pp. 10–11, revenue, continuing and total profit, hotels demerger note 5. Operating cash on p. 14.',
  {sales:73891.43,profit:20751.36,continuing:20190.82,cash:17178.86},
  {sales:81612.78,profit:35052.48,continuing:20036.47,cash:17627.04});
export const steel = pair('TATASTEEL','INE081A01020','company',cr,group,'2025-05-12',
  'https://www.tatasteel.com/media/newsroom/press-releases/india/2025/tata-steel-reports-consolidated-ebitda-of-rs-25-802-crores-for-fy2025/', 'Financial Highlights, consolidated turnover, reported EBITDA, PAT and group net debt',
  {sales:229171,profit:-4910,ebitda:23402}, {sales:218543,profit:3174,ebitda:25802,netDebt:82579});
export const dhfl = pair('DHFL','INE202B01012','lender',cr,own,'2018-05-08',
  'https://www.careratings.com/upload/CompanyFiles/PR/Dewan%20Housing%20Finance%20Corporation%20Ltd.-05-08-2018.pdf', 'CARE pp. 1 and 3, asset quality, capital adequacy and brief financials. FY17 includes a one-off.',
  {sales:10827,profit:2896,assets:92298,capital:19.12,gnpa:0.94,nnpa:0.58},
  {sales:10465,profit:1172,assets:107572,capital:15.29,gnpa:0.96,nnpa:0.56});
export const srei = pair('SREINFRA','INE872A01014','lender',cr,group,'2020-07-28',
  'https://www.srei.com/storage/app/uploads/public/5f2/901/204/5f2901204a50c083921439.pdf', 'FY20 release, p. 1, total consolidated income and profit',
  {sales:6516.87,profit:486.78}, {sales:5974.44,profit:88.75});
// The September delay was known at this release. This is a retrospective comparison only.
export const reliance = pair('RELCAPITAL','INE013A01015','lender',cr,own,'2019-09-20',
  'https://www.careratings.com/upload/CompanyFiles/PR/Reliance%20Capital%20Limited-09-20-2019.pdf', 'CARE p. 2, operating income, PAT and assets. Payment delay on p. 1 already known.',
  {sales:2583,profit:-5760,assets:32346}, {sales:2312,profit:157,assets:29745});
export const history = [tcs,infy,bank,itc,steel,dhfl,srei,reliance];
