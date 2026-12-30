// Comparative figures retain the release date of the document used. Each row is as reported,
// including changes in the business perimeter. No current secondary series is backdated.
const issuer = 'https://www.tatasteel.com/media/';
const data = [
  [2016,106340,-497,'2017-05-16','1237/tata-steel-limited_q4fy17_press-release.pdf','Consolidated turnover and reported PAT, FY16 comparative'],
  [2017,117420,-4169,'2017-05-16','1237/tata-steel-limited_q4fy17_press-release.pdf','Consolidated turnover and reported PAT, FY17'],
  [2018,133016,17763,'2018-05-16','6828/press-release-fy18q4.pdf','p.1 consolidated FY18 before subsequent perimeter changes'],
  [2019,157669,9098,'2019-04-25','8737/press-release_4qfy19.pdf','p.1 consolidated FY19 including discontinued profit'],
  [2020,148972,1172,'2021-05-05','13667/cover-letter-with-ir-presentation.pdf','p.10 consolidated FY20 comparative'],
  [2021,156294,8190,'2021-05-05','13667/cover-letter-with-ir-presentation.pdf','p.10 consolidated FY21'],
  [2022,243959,41749,'2022-06-28','16098/tata-steel-limited-announcement-1.pdf','p.8 consolidated FY22 highlights',{deliveriesMt:29.52,ebitda:63830}],
  [2023,243353,8075,'2023-05-02','17912/press-release-1.pdf','Consolidated FY23 results, financial highlights',{deliveriesMt:28.79,ebitda:32698}],
  [2024,229171,-4910,'2024-05-29','20666/4qfy24-press-release.pdf','pp.1–2 net debt and consolidated FY24 highlights',{deliveriesMt:29.39,ebitda:23402,netDebt:77550}],
  [2025,218543,3174,'2025-06-06','23971/ir-fy2024-25.pdf','Consolidated highlights and net debt. Owners equity F151, shares note 19, basic EPS F229 and cash flows F156.',
    {deliveriesMt:30.96,ebitda:25802,netDebt:82579,ownerEquity:91169.63,ordinaryShares:12471847611,eps:2.74,cash:23511.81,capex:15670.52}],
];
const isin='INE081A01020';
export function tata(year,steelYears) {
  const annual=data.filter(([y])=>y<=year).map(([y,sales,profit,published,path,location,other])=>({
    end:y+'-03-31',months:12,sales,profit,published,source:issuer+path,location,...other,
  }));
  const input={symbol:'TATASTEEL',isin,kind:'company',basis:'consolidated',unit:'INR crore',annual,steelYears,asOf:annual.at(-1).published};
  if (year===2025) {
    input.asOf='2025-08-01';
    input.quote={isin,epsEnd:'2025-03-31',source:'https://www.equitypandit.com/historical-data/TATASTEEL',price:153.01,day:input.asOf,currency:'INR'};
  }
  return input;
}
