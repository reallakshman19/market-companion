import {periodOf} from './calc/company.mjs';
const fields=[
 ['income','sales','revenue'],['income','profit','net_profit'],['income','eps','eps'],
 ['balance','assets','total_asset'],['cash','cash','operating'],['quarters','eps','eps']
];
export function statementDiff(r,p,stale=[]){
  if(!r)return [];
  return fields.flatMap(([part,field,key])=>(part==='quarters'?r.quarters:r.annual).map(row=>{
    const file=row[field],feed=p[part]?.[key]?.[periodOf(row.end)],basis=p[part+'Kind'];
    const scope=part==='quarters'?(row.basis??'unspecified'):row.basis;
    const irregular=part!=='quarters'&&row.months!==12;
    const comparable=!irregular&&basis===scope&&Number.isFinite(file)&&Number.isFinite(feed);
    const gap=comparable?feed-file:null;
    return {part,field,period:row.end,scope,basis,file,feed,gap,received:p[part+'At'],
      freshness:!p[part]?'Absent':p[part+'Empty']?'Retained':stale.includes(part)?'Stale':'Cached within TTL',
      result:!basis?'No provider statement':irregular?'Check period length':scope!==basis?'Different scope':!comparable?'Missing value':gap===0?'Equal':'Check units or revision'};
  }));
}
