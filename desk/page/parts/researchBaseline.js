export const storage='mc-daily-brief-baseline';
export function loadBaseline(){
  try{
    const x=JSON.parse(localStorage.getItem(storage));
    if(typeof x?.day==='string'&&Array.isArray(x.positions)&&x.positions.every(r=>Array.isArray(r.rules)&&Array.isArray(r.evidence)))return x;
  }catch{return null;}
  return null;
}
