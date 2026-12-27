// Only cluster named scheduled distributions or essentially identical headlines.
// Retain all sources and use a single mean vote per event.
export function eventKey(row) {
  const title=row.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const notice=/\bdividend\b/.test(title) && /\bconsider|announcement date|board meeting/.test(title)
    && /\bq[1-4]\b/.test(title) && !/\b(approved|declared dividend|cancelled|paid)\b/.test(title);
  return [row.day,[...new Set(row.companies)].sort().join(','),notice && row.companies.length===1 ?
    'proposed dividend '+title.match(/\bq[1-4]\b/)[0] : title].join('/');
}

export function events(rows) {
  const map=new Map();
  for(const row of rows){
    const key=eventKey(row);
    if(!map.has(key))map.set(key,[]);
    map.get(key).push(row);
  }
  return [...map.values()].map(group=>({...group[0],sources:group.map(r=>({url:r.url,title:r.title,tone:r.tone})),
    tone:group.reduce((s,r)=>s+r.tone,0)/group.length}));
}
