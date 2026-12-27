import { direction } from './context.js';

// Separate the subject's observed price move from speculation and routine notices.
export function reading(title){
  const t=title.toLowerCase();
  const result=(signal,reason)=>({signal,reason});
  const negative=/\b(crash\w*|tanks?|slips?|drop\w*|dip\w*|fall\w*|loses?|plung\w+|slid\w+|tumble\w*|sinks?|down|slump\w*|declin\w+|shed\w*|lower|losers?|weakens?)\b/;
  const positive=/\b(surg\w+|jump\w*|gains?|rall\w+|advance\w*|ris(?:e|es|ing)|zoom\w*|soar\w*|climbs?|higher|rebound\w*|leaps?|spik\w*|52.week high|record high|fresh high|new high|all.time high)\b/;
  if(/gainers and losers|stocks? (?:to watch|in news)|share price live|price today|^(?:nifty|sensex).*stocks in focus/.test(t))return result(0,'Round-up or quote');
  if(/^gift nifty.*(?:;|stocks in focus)|cybersecurity budget|hikes (?:car )?prices|top stocks to trade/.test(t))return result(0,'Context or pricing notice');
  if(/\b(?:losses|duplicate transactions?|trims? .*weight|zero progress|gives? .*a miss|stays? (?:hc|court)|remain on bench|fssai action|cuts? rating|reduce rating|profit warning|chargesheet|defaults?)\b|\(reduce\)|\bshares? (?:fall|slip|sink|drop|tumble)s? as/.test(t))return result(-1,'Adverse development or assessment');
  if(/recognized as a leader|upgrades? .* to outperform|stocks? to buy|buy call|value gainers|services restored|tax relief|discove(?:ry|ries) in|completes? .*acquisition|starts? (?:trial )?production|paves way for|announces? .*dividend|positive trigger|close to signing|reports? .*profit growth|raises? .*guidance|successful trial|wins? .*approval|order inflow hits/.test(t)&&!/fails?|rejects?|denies|not approved|cuts? .*target/.test(t))return result(1,'Favourable development or assessment');
  const price=t.match(/\b(?:stock|shares?|share price|stock price|index|sensex|nifty)\b.{0,38}?(?:%|high\b|low\b|points\b|pts\b)/)?.[0];
  if(price&&negative.test(price)!==positive.test(price))return result(negative.test(price)?-1:1,'Reported price move');
  if(/\b(?:outage|fire|disruption|exposing|breach|irregularities|cyberattack|fraud|cyber incident|shortfall|factory blast|penalty|insider trading|gst evasion|supply shock|prohibition order|data leak|downgrad\w*|slowdown|headwinds?|weigh on|under pressure|recall|challenges? loom)\b/.test(t)&&!/restor|no impact|resolved|resumes/.test(t))return result(-1,'Operational or regulatory risk');
  if(/chairman emeritus|tribute|dies|passes away|legacy|mourns|price (?:hike|increase)|raises? (?:car |vehicle )?prices?|fd rates?|deposit rates?|record date|ipo (?:launch|opens|date)|appointment|resigns?|takeover|stake (?:to|in)|merg(?:e|er)|up to [₹$0-9]|investor meet|allotment|to consider|dividend date|raises? (?:rs|₹)|buyback proposal|loan rates|rupee at/.test(t)&&!positive.test(t)&&!negative.test(t))return result(0,'Announcement without measured impact');
  if(/\b(wins?|bags?|secures?|lands?|awarded|emerges l1|selected|selects|receives?)\b.*\b(orders?|projects?|contracts?|deal|approval|nod|mandate|bid|transformation|rights)\b|(?:launch\w*|opens?|add\w*) (?:a )?new (?:branch|facility|store|plant)|capacity expansion|expands?|approves .*dividend|new partnership|partnership with|funding boost|invests? .* in |joins? (?:hands|.*project)|to build|strong debut|restores? services|order book hits|top (?:stock )?(?:picks?|ideas)|upgrad\w+|to buy today|stocks? to buy|fully subscribed|raises? (?:price )?target|sees .* upside/.test(t)&&!/\?|weak|risk|delay|challenges|misses/.test(t))return result(1,'Contract, expansion or favourable assessment');
  if(/(?:growth|profit|revenue|sales) (?:slows|declines|falls|drops)|loss widens|delay|losing streak|sluggish|cuts? (?:guidance|target)|registers? loss/.test(t))return result(-1,'Growth or outlook pressure');
  if(/\?|ipo|interest rate|bond issue|updates? on|to raise|filing|dividend|proposed|target date|acqui(?:re|sition)|increases? .*stake|buy .*stake|sell .*stake/.test(t))return result(0,'Uncertain direction');
  return result(direction(t),'General headline context');
}
