from statistics import mean,median
from math import isfinite
def clip(x):
 assert isfinite(x)
 return max(-300,min(300,x))
def ratio(a,b):return a/b-1
def signals(c,universe):
 a,b=c['base'],c['previous']
 op=a['op']
 peers=[k for k in universe if k['year']==c['year'] and k['sector']==c['sector'] and c['symbol']!=k['symbol']]
 def sales(k):return ratio(k['base']['revenue'],k['previous']['revenue'])
 p=median(map(sales,peers)) if peers else 0
 rev=a['revenue']
 m=op/rev
 old=b['op']/b['revenue']
 q=a['q']
 last=b['q']
 march=ratio(q['revenue'],last['revenue']) if last['revenue']>0 else sales(c)
 g=c['sector']
 if g in ['Software','IT']:
  growth=mean([march,p])
  margin=m
 elif g in ['Gas','Energy']:
  growth=0
  margin=mean([m,old])
 elif g in ['Defence','Pharma']:
  growth=p
  margin=(op+b['op'])/(rev+b['revenue'])
 elif g in ['EPC','Consumer']:
  growth=median([sales(c),p,march])
  margin=mean([m,q['op']/q['revenue']]) if q['revenue']>0 else m
 else:raise ValueError(g)
 raw=dict(flat=0,trend=100*ratio(op,b['op']),runRate=100*ratio(4*q['op'],op),D=c['guidancePct'],S=100*ratio(rev*(1+growth)*margin,op))
 v={k:clip(x) for k,x in raw.items()}
 v['core']=median([v['flat'],v['trend'],v['runRate']])
 return dict(raw=raw,bounded=v,peers=sorted(k['symbol'] for k in peers),peerGrowth=p,sectorSalesGrowth=growth,sectorMargin=margin)
def blend(features,matched,ai):
 v={**features['bounded'],'AI':clip(ai)}
 use=['core','S','AI']+(['D'] if matched else [])
 for name,drop in [('hybrid',[]),('noAI',['AI']),('noSector',['S']),('noGuide',['D']),('coreGuide',['S','AI']),('noCore',['core'])]:
  v[name]=mean(v[k] for k in use if k not in drop)
 return v
