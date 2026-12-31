// Interpret only approved claim fields. Keep direct citations separate from hypotheses.
export function analystMemo(row,review,other){
 const claim=k=>review.claims.find(c=>c.metric===k);
 const value=k=>claim(k).value;
 const excerpt=topics=>topics.map(t=>row.primary.sources.find(x=>x.topic===t&&review.refs.includes(x.id))).find(Boolean);
 const main=excerpt(['demand','currency','outlook','caution']);
 const risk=excerpt(['caution','orders','event']);
 const proof=main?.topic==='demand'?'The next test is whether reported orders convert into sales while margins hold.':
   main?.topic==='currency'?'Check whether underlying demand persists without a contribution from exchange rates.':
   main?.topic==='outlook'?'Compare the next reported results with the outlook. Guidance is a forecast.':
   'Look for reported growth that continues after temporary factors unwind.';
 const price=claim('pe');
 const economics=price.relation==='below'?
   (value('growth')>0&&value('cash')>=100?'A discount alongside rising underlying profit and cash backing warrants investigation. Test whether the market is pricing a slowdown that fails to materialize.':
   'The discount may reflect weak profit growth or cash backing. Look for both to improve before treating the multiple as attractive.'):
   price.relation==='above'?'The valuation premium needs sustained earnings growth. Slower growth would leave less room for a margin setback.':
   'The multiple offers no clear relative discount. The case depends on operating execution.';
 const counter=value('growth')<0?'Underlying pre-tax profit declined despite sales growth.':
   value('change')<0?'Margin compression could offset the benefit of sales growth.':
   value('cash')<100?'Operating cash did not fully cover reported group profit.':
   'Sales and accounting profit can grow before collections arrive. Check for slower collections.';
 const drivers=[];
 if(other){
  const names={growth:'profit growth',cash:'cash conversion',margin:'operating margin',pe:'lower P/E',model:'the model’s reading of disclosures'};
  const diffs=Object.keys(names).map(k=>[k,k==='model'?review.model-other.model:review.components[k]-other.components[k]]).sort((a,b)=>b[1]-a[1]);
  const positive=diffs.filter(x=>x[1]>0).map(x=>names[x[0]]);
  const negatives=diffs.filter(x=>x[1]<0).reverse().map(x=>names[x[0]]);
  if(positive.length)drivers.push('Relative strengths against '+other.symbol+' include '+positive.join(', ')+'.');
  if(negatives.length)drivers.push(other.symbol+' has the advantage on '+negatives.join(', ')+'.');
  if(review.assisted===other.assisted)drivers.push('The combined scores tie. The financial rank and then alphabetical order break ties.');
 }
 return {main:main?.id??null,risk:risk?.id??null,proof,economics,counter,drivers};
}
