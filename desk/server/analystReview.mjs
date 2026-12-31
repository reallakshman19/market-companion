import {analystMemo} from './analystMemo.mjs';
import {hash} from './ideaEvidence.mjs';
import {verifiedPlan,verifiedReview} from './verifiedAnalyst.mjs';
import {screen,reviewCompany,rankReviews} from './investmentReview.mjs';

export function analystRequest(rows,cutoff){
 const plan=verifiedPlan(rows,cutoff);
 return {cases:[],comparisons:plan.tasks.flatMap(x=>x.queries)};
}
export function analystReview(rows,cutoff,request,answer){
 if(hash(analystRequest(rows,cutoff))!==hash(request)||answer?.runtime!=='0.20.0'||
    !Array.isArray(answer.votes)||answer.votes.length!==request.comparisons.length||
    !answer.votes.every(Number.isFinite)||Object.keys(answer.cases??{}).length)
   throw Error('Model output is incomplete or the evidence changed');
 const plan=verifiedPlan(rows,cutoff);
 const votes=new Map(request.comparisons.map((q,i)=>[q.id,answer.votes[i]]));
 const verified=verifiedReview(rows,cutoff,plan,votes);
 for(const r of verified.reviews){
   const rival=verified.assisted.find(s=>s!==r.symbol);
   r.memo=analystMemo(rows.find(x=>x.symbol===r.symbol),r,verified.reviews.find(x=>x.symbol===rival));
 }
 // Research status stays with the existing rules. A failed verification
 // cannot be presented as a research lead, even if financial checks pass.
 const reviews=screen(rows).map(base=>{
   const row=rows.find(x=>x.symbol===base.symbol);
   const item=reviewCompany(base,row);
   const check=verified.reviews.find(x=>x.symbol===base.symbol);
   if(!check){
     item.decision='withheld';
     item.conditions.push(verified.excluded.find(x=>x.symbol===base.symbol)?.reason||'Verification incomplete');
   }else{
     item.analysis=check.opinions[0].interpretation;
     item.challenge=check.opinions[1].interpretation;
   }
   return item;
 });
 return {...rankReviews(reviews),verified};
}
