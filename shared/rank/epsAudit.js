export function epsAudit(company,bridge){
  const rows=company?.comparison;
  if(!bridge||!Array.isArray(rows)||rows.length!==4)return [];
  return rows.map((r,i)=>{
    const other=bridge.rows[i],warning=[other.end,other.eps,null,null,null,null,'Check period, basis, source or currency',null];
    if(!r||r.end!==other.end||r.currency!=='INR'||!Number.isFinite(r.basic)||!Number.isFinite(r.eps)||
      r.basis!=='consolidated diluted'||!/^https:\/\/[^/\s]+\//.test(r.source))return warning;
    const equal=v=>Math.abs(other.eps-v)<0.005;
    const note=equal(r.eps)&&equal(r.basic)?'Both':equal(r.basic)?'Basic':equal(r.eps)?'Diluted':'Neither';
    return [r.end,other.eps,r.basic,r.eps,other.eps-r.basic,other.eps-r.eps,note,r.source];
  });
}
