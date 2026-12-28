import test from 'node:test';
import assert from 'node:assert/strict';
import {timeline,materiality,scoreNews,replay,receiptChanges} from '../../shared/rank/decisionReview.js';
const check=(title,fn,expected)=>test(title,()=>assert.deepEqual(fn(),expected));
const reject=(title,fn)=>test(title,()=>assert.throws(fn));
const annual={end:'Mar 2026',basis:'consolidated',months:12,year:2026,roe:10};
const prev={...annual,year:2025,end:'Mar 2025',roe:15};
const point=(a={},b={})=>timeline([{inputs:{history:[{...prev,...a},{...annual,...b}]},thesis:[{metric:'roe',limit:12,op:'<'},{metric:'price'}]}],1)[0].checks[0].status;
for(const patch of [{months:15},{basis:'standalone'},{year:2023},{end:'Jun 2025'},{roe:null}])
  check('136 no transition '+JSON.stringify(patch),()=>point(patch),'Below standard');
check('136 scope',()=>point({},{basis:'standalone'}),'Missing');
check('136 crossing',()=>point(),'New breach');
check('136 recovered at limit',()=>point({roe:8},{roe:12}),'Recovered');

const base={symbol:'BPCL',end:'2026-03-31',profit:25843,cash:50769,basis:'consolidated',bank:false,source:'https://www.screener.in/company/BPCL/consolidated/'};
const scale=(x={})=>materiality([{symbol:'BPCL',day:'2026-11-30',change:-1653.01}],[],[{...base,...x}])[0];
for(const patch of [{profit:0},{profit:-1},{end:'2027-03-31'},{basis:'standalone'},{symbol:'OTHER'}])
  check('137 unavailable '+JSON.stringify(patch),()=>scale(patch).earnings,null);
check('137 bank',()=>scale({bank:true}).operating,null);
check('137 percent',()=>scale().earnings,-1653.01*100/25843);
check('137 cash',()=>scale().operating,-1653.01*100/50769);

const url=base.source,vote={url,rules:-1,tone:0},ref={url,adverse:true};
for(const [idx,a,b] of [[1,[],[]],[2,[vote,vote],[ref,ref]],[3,[vote],[]],[4,[vote],[{...ref,url:'other'}]],[5,[{...vote,tone:2}],[ref]],[6,[vote],[{url,adverse:1}]]])
  reject('138 malformed '+idx,()=>scoreNews(a,b));
check('138 perfect',()=>scoreNews([vote],[ref])[0].precision,100);
check('138 abstain',()=>scoreNews([vote],[ref])[1].miss,1);

const prices=[10,8,9].map((c,i)=>({day:20261221+i,c}));
const held={symbol:'X',inputs:{prices,value:90,day:'2026-12-23'},metrics:{price:9}};
const run=(bars=prices)=>replay([{...held,inputs:{...held.inputs,prices:bars}}],1,1,1).rounds;
for(const [i,patch] of [{day:20261222},{day:20260230},{c:0},{c:-1},{c:NaN}].entries())
  reject('139 invalid '+i,()=>run([{...prices[0],...patch},...prices.slice(1)]));
check('139 pending',()=>run().at(-1).uncovered,null);
check('139 history only',()=>Math.round(run()[0].picks[0].score),16);
check('139 no loss',()=>run()[0].losses.length,0);
const first={symbol:'X',name:'quarters',at:1,basis:'consolidated',status:'Changed'};
const receipt=x=>receiptChanges([{checks:[first]},{checks:[{...first,at:2,...x}]}])[0].result;
for(const status of ['Disconnected','Missing','Cached','Refresh failed','No mapping'])
  check('140 '+status,()=>receipt({status}),'Unverified');
check('140 same time',()=>receipt({at:1}),'No newer receipt');
check('140 basis',()=>receipt({basis:'standalone'}),'Check scope');
check('140 revision',()=>receipt({}),'Component changed');
check('140 unchanged',()=>receipt({status:'Checked, same values'}),'Same');
