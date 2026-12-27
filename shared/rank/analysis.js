import { COMPANIES } from '../../db-jobs/public/jobs/words/match.js';

const sectors=new Map(COMPANIES.map(c=>[c.symbol,c.group]));
const number=Number.isFinite;
const ratio=(a,b,k=1)=>number(a)&&number(b)&&b>0?k*a/b:null;
const sum=(a,b)=>number(a)&&number(b)?a+b:null;
const eq=r=>sum(r?.['Equity Capital'],r?.Reserves);
const median=list=>{
  const a=list.filter(number).sort((x,y)=>x-y);
  return a.length?(a[Math.floor(a.length/2)]+a[Math.floor((a.length-1)/2)])/2:null;
};
const pe=x=>x.price>0?ratio(x.price,x.eps):null;
const link=s=>typeof s==='string' && /^https?:\/\/[^/\s]+\//i.test(s);

export function statements(text,asOf){
  const list=JSON.parse(text), seen=new Set();
  if(!Array.isArray(list)||!list.length)throw Error('Expected an array of companies');
  for(const x of list){
    if(typeof x?.symbol!=='string'||!/^[A-Z0-9&.-]+$/.test(x?.symbol||'')||seen.has(x.symbol)||!link(x.source)||!link(x.quote)||
       !/^\d{4}-\d\d-\d\d$/.test(x.day)||x.day>asOf||new Date(x.day).toISOString().slice(0,10)!==x.day||
       !number(x.price)||x.price<=0||![x.eps,x.book].every(v=>v===null||number(v))||
       !Object.keys(x.years).length||Object.entries(x.years).some(([y,r])=>!/^\d{4}$/.test(y)||y+'-03-31'>x.day||
         !r||Object.values(r).some(v=>!number(v))))throw Error('Check identifiers, dates, sources and numeric fields for '+x?.symbol);
    seen.add(x.symbol);
  }
  return list.map(({symbol,day,price,eps,book,source,quote,years,quarters,comparison,bases})=>({symbol,day,price,eps,book,source,quote,years,
    bases:Array.isArray(bases)?bases.map(({symbol,day,price,eps,pe,currency,basis,source})=>({symbol,day,price,eps,pe,currency,basis,source})):undefined,
    comparison:Array.isArray(comparison)?comparison.map(({end,eps,currency,source,basic,basis})=>({end,eps,currency,source,basic,basis})):undefined,
    quarters:Array.isArray(quarters)?quarters.map(({end,eps,currency,source})=>({end,eps,currency,source})):undefined}));
}

export function analyse(x,list,scenarios=[]){
  const sector=sectors.get(x.symbol), lender=['Banks','Finance'].includes(sector);
  const years=x.years,y=Math.max(...Object.keys(years)),r=years[y],prev=years[y-1];
  const metrics=[];
  function add(name,value,unit,formula,period='FY'+y){
    if(number(value))metrics.push({id:x.symbol+'/'+period+'/'+name,name,value,unit,formula,period});
  }
  const sales=r.Sales??r.Revenue, profit=r['Net Profit'],assets=r['Total Assets'],cash=r['Cash from Operating Activity'];
  for(const [field,value] of Object.entries(r)){
    if(['Sales','Revenue','Expenses','Operating Profit','Profit before tax','Net Profit','Other Income','Interest','Depreciation',
      'Borrowings','Reserves','Total Assets','Investments','Fixed Assets','Free Cash Flow','Net Cash Flow','Cash from Operating Activity',
      'Cash from Investing Activity','Cash from Financing Activity','Equity Capital'].includes(field))
      add(field,value,'₹ crore','Statement / '+field);
    if(['ROCE %','Tax %','Dividend Payout %'].includes(field))add(field,value,'%','Statement / '+field);
  }
  for(const field of ['Sales','Revenue','Net Profit','EPS in Rs'])for(const n of [1,3,5]){
    const a=years[y-n]?.[field],b=r[field];
    if(a>0&&b>=0)add(field+' '+n+'y CAGR',100*((b/a)**(1/n)-1),'%',field+' FY'+y+' / FY'+(y-n)+' raised to 1/'+n+', less one × 100');
  }
  const pct=(name,a,b,desc)=>add(name,ratio(a,b,100),'%',desc+' × 100');
  pct('Net margin',profit,sales,'Net profit / sales or revenue');
  pct('ROE',profit,ratio(sum(eq(r),eq(prev)),2),'Net profit / mean opening and closing capital plus reserves');
  pct('ROA',profit,ratio(sum(assets,prev?.['Total Assets']),2),'Net profit / mean assets');
  if(!lender){
    pct('Operating margin',r['Operating Profit'],sales,'Operating profit / sales');
    pct('Cash conversion',cash,profit,'Operating cash / net profit');
    pct('FCF margin',r['Free Cash Flow'],sales,'Free cash flow / sales');
    pct('Debt to assets',r.Borrowings,assets,'Borrowings / assets');
    add('Debt to equity',ratio(r.Borrowings,eq(r)),'x','Borrowings / (equity capital + reserves)');
    add('Interest cover',ratio(sum(r['Profit before tax'],r.Interest),r.Interest),'x','(PBT + interest) / interest');
  }
  const peers=list.filter(p=>sector&&p.symbol!==x.symbol&&sectors.get(p.symbol)===sector&&p.day===x.day&&pe(p)>0);
  const mid=median(peers.map(pe)),multiple=pe(x);
  const val=(name,v,desc,unit='x')=>add(name,v,unit,desc,x.day);
  val('Close',x.price,'Quote','₹');val('Trailing EPS',x.eps,'Imported trailing EPS','₹');
  val('P/E',multiple,'Price / positive trailing EPS');
  val('P/B',ratio(x.price,x.book),'Price / book per share');
  val('Earnings yield',ratio(x.eps,x.price,100),'EPS / price × 100','%');
  val('Book to price',ratio(x.book,x.price,100),'Book / price × 100','%');
  val('Peer P/E',mid,'Median positive P/E excluding self, same day and sector');
  if(mid&&multiple)val('Peer premium',100*(multiple/mid-1),'(P/E / peer median − 1) × 100','%');
  if(mid&&multiple){
    val('Peer implied price',mid*x.eps,'Median × trailing EPS','₹');
    val('Peer implied change',100*(mid/multiple-1),'(Median / P/E − 1) × 100','%');
  }
  if(x.eps>0)for(const [name,g,m] of scenarios)if(number(g)&&g>=-100&&number(m)&&m>0)
    val(name,x.eps*(1+g/100)*m,'Assumption: EPS × (1 + '+g+'/100) × '+m,'₹');
  return {company:x,sector,peers:peers.map(p=>({symbol:p.symbol,price:p.price,eps:p.eps,source:p.source,quote:p.quote})),metrics};
}
