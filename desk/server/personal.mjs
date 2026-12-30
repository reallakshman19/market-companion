import {dossier} from "./dossier.mjs";
import {receipts} from './receipts.mjs';
import {readWeights} from '../../shared/rank/formula.js';
import {attribution} from '../../shared/rank/attribution.js';
import {benchmarks,history} from './reviewhistory.mjs';
import {retention,savedReview} from './retention.mjs';
import {issuerMention} from '../../shared/rank/context.js';
import { reviewFacts } from './reviewFacts.mjs';
import { randomUUID } from 'node:crypto';
import { COMPANIES, companiesIn } from '../../db-jobs/public/jobs/words/match.js';
import { validDay } from '../../shared/rank/facts.js';
import { dayNumber, dayText, addDays, istDate } from './clock.mjs';
import { marketDay } from './companion.mjs';
import { follow, outcomeReader } from './follow.mjs';

const sectors = new Map(COMPANIES.map(c => [c.symbol, c.group]));
const groups = ['Results','Orders','Regulation','Capital','Management'];
const patterns = [/\b(earnings|quarter|results|profit|revenue|margin|q[1-4])\b/i,
  /\b(deals?|orders?|contracts?|wins?|award(?:ed)?|projects?)\b/i,
  /\b(sebi|rbi|policy|court|penalty|probe|regulator|tax|tariff)\b/i,
  /\b(dividend|bonus|split|merger|acquisition|buyback|rights issue)\b/i,
  /\b(board|ceo|director|resigns?|chairman|cfo)\b/i];
const clean = s => String(s ?? '').trim();
const bad = message => { throw Object.assign(new Error(message), { status: 400 }); };

export function matchStories(items, holdings) {
  const symbols = new Map(), peers = new Map(), indexed = new Map();
  for (const h of holdings) {
    if (h.asset !== 'share') continue;
    symbols.set(h.symbol, h.key);
    if (h.group) {
      if (!peers.has(h.group)) peers.set(h.group, []);
      peers.get(h.group).push(h.key);
    }
  }
  for (const item of items) {
    if (!item.title || !/^https?:\/\//i.test(item.url)) continue;
    const direct = new Set(), related = new Set(), names = new Set([...item.companies].filter(s=>issuerMention(s,item.title)));
    for (const name of names) {
      if (symbols.has(name)) direct.add(symbols.get(name));
      for (const key of peers.get(sectors.get(name)) ?? []) related.add(key);
    }
    if (!direct.size && !related.size) continue;
    const id = item.day + '/' + item.title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const merged = indexed.get(id) ?? { title: item.title, url: item.url, day: item.day, site: item.site,
      category: groups[patterns.findIndex(p => p.test(item.title))] ?? 'Other', direct: [], related: [], names: [] };
    merged.direct = [...new Set([...merged.direct, ...direct])];
    merged.related = [...new Set([...merged.related, ...related])].filter(k => !merged.direct.includes(k));
    merged.names = [...new Set([...merged.names, ...names])];
    indexed.set(id, merged);
  }
  return [...indexed.values()].sort((a,b) => b.day.localeCompare(a.day) || b.direct.length - a.direct.length);
}

function coverage(store, today, holdings) {
  const start = addDays(today,-29);
  const news = store.all('SELECT day,title,site,url,companies FROM archive WHERE day BETWEEN ? AND ?', dayNumber(start),dayNumber(today))
    .map(r => ({ ...r, day: dayText(r.day), companies: r.companies.split(',') }));
  const since = Date.parse(start + 'T00:00:00+05:30');
  const held = new Map(holdings.map(h => [h.key,h.symbol]));
  const local = store.all('SELECT title,url,t,source,keys FROM news WHERE t>=?',since).map(r => ({
    day: istDate(r.t), site:r.source, title:r.title, url:r.url,
    companies:[...companiesIn(r.title), ...String(r.keys ?? '').split(',').map(k => held.get(k)).filter(Boolean)] }));
  const notices = store.all('SELECT isin,subject,at,link FROM announcements WHERE at>=?',since)
    .filter(r => held.has('NSE_EQ|' + r.isin)).map(r => ({ day:istDate(r.at), site:'NSE', title:r.subject,
      url:r.link, companies:[held.get('NSE_EQ|' + r.isin)] }));
  const items = [...notices,...news,...local].filter(s => s.day <= today && s.day >= start);
  const identity=items.flatMap(s=>[...new Set(s.companies)].filter(k=>k&&heldHas(k)).map(k=>[s.day,k,attribution(k,s.title),s.title,s.url]));
  function heldHas(k){return [...held.values()].includes(k);}
  return { identity,start, dates:new Set(items.map(s => s.day)).size, stories:matchStories(items,holdings) };
}

export function personalBrief({store,clock,portfolio}) {
  const today = clock.today(), holdings = portfolio.overview(null).holdings;
  const book = holdings.map(({key,symbol,name,asset,qty,value,gain,vague,broken,sector}) => ({
    key, symbol:symbol || name, asset, qty, value, gain, group:sectors.get(symbol) || sector || '',
    issue:broken ? 'Check transactions' : !Number.isFinite(value) ? 'No valuation' : vague ? 'Check price date' : '' }));
  const daily = marketDay(store, clock, '', holdings);
  const close = new Map(daily.impact.map(x => [x.key,x]));
  const warnings = new Map(daily.attention.map(x => [x.symbol,x.reason]));
  const changes = new Map(daily.changes.map(r => [r.symbol,r]));
  const notes = store.docs('investmentMemo').sort((a,b) => b.savedAt-a.savedAt);
  for (const h of book) {
    const p = close.get(h.key);
    h.impact = p?.change ?? null;
    h.last = p?.was ?? null;
    h.close = p?.close ?? null;
    h.change = changes.get(h.symbol);
    h.flags = [h.issue, warnings.get(h.symbol), h.asset === 'share' && !p && 'Missing paired closes'].filter(Boolean);
    const latest = notes.find(n => n.key === h.key);
    if (latest?.due && latest.due <= today) h.flags.push('Journal review due');
  }
  return { receipts:receipts(store,clock.now()),rankWeights:readWeights(store.doc('rank','weights')),benchmarks:benchmarks(store),...savedReview(store),muscat:new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Muscat'}).format(clock.now()),facts:reviewFacts(store,today),today,day:daily.day,last:daily.last,book,notes, ...coverage(store,today,book), performance:follow(store, clock) };
}

export function personalRoutes(app) {
  const {store,clock,portfolio} = app;
  const position = key => portfolio.overview(null).holdings.find(h => h.key === key) ?? bad('Refresh and select a current holding.');
  return {
    ...retention(store),
    'POST /personal/dossier':({body})=>dossier(app,body),
    'POST /personal/event-series':({body})=>{
      const {keys,start}=body;
      if(!Array.isArray(keys)||keys.some(k=>!/^NSE_EQ[|]IN[A-Z0-9]{10}$/.test(k))||!validDay(start))bad('Check event keys and date');
      const from=dayNumber(addDays(start,-14));
      return Object.fromEntries([...new Set([...keys,'NSE_INDEX|Nifty 50','NSE_INDEX|Nifty 500'])].map(k=>[k,{symbol:store.get('SELECT symbol FROM instruments WHERE key=?',k)?.symbol,prices:store.all('SELECT day,c FROM candles_day WHERE key=? AND day BETWEEN ? AND ? ORDER BY day',k,from,dayNumber(clock.today()))}]));
    },
    'POST /personal/series':({body})=>{
      const {keys,day}=body;
      if(!Array.isArray(keys)||keys.some(k=>!/^NSE_EQ[|]IN[A-Z0-9]{10}$/.test(k))||!validDay(day)||day>clock.today())bad('Check research identifiers and date');
      return Object.fromEntries([...new Set([...keys,'NSE_INDEX|Nifty 50','NSE_INDEX|Nifty 500'])].map(k=>[k,{symbol:store.get('SELECT symbol FROM instruments WHERE key=?',k)?.symbol,prices:store.all('SELECT day,c FROM candles_day WHERE key=? AND day<=? ORDER BY day DESC LIMIT 253',k,dayNumber(day)).reverse()}]));
    },
    'POST /personal/history':({body})=>history(store,portfolio.overview(null).holdings,clock.today(),body),
    'GET /personal': () => personalBrief(app),
    'POST /personal/note': ({body}) => {
      const h = position(body.key);
      const thesis = clean(body.thesis), risk = clean(body.risk), due = clean(body.due), reason = clean(body.reason);
      if (!thesis || !risk || !reason || [thesis,risk,reason].some(s => s.length>2000)) bad('Enter a decision, rationale and risk, up to 2,000 characters each.');
      if (due && !validDay(due)) bad('Check the review date.');
      const source = clean(body.source);
      if (source && (!/^https?:\/\//i.test(source) || source.length>2048)) bad('Use an HTTP or HTTPS source link.');
      const reference=clean(body.reference),when=clean(body.when)||clock.today();
      if(!validDay(when)||when>clock.today())bad('Choose a valid decision date through today.');
      if(reference&&when!==clock.today())bad('Use the current date for a linked snapshot.');
      if(reference&&(!reference.startsWith(h.symbol+'-')||reference.length>150))bad('Choose evidence for this holding.');
      const snapshotId=clean(body.snapshotId);
      if(snapshotId){
        const saved=store.doc('researchArchive',snapshotId)?.packet;
        if(!saved||saved.run!==reference||saved.focus!==h.symbol||saved.asOf!==when)bad('Check the linked snapshot date and holding.');
      }
      const prior=body.parent?store.docs('investmentMemo').find(n=>n.id===body.parent&&n.key===h.key):null;
      if(body.parent&&(!prior||prior.day>when))bad('Check the earlier decision.');
      return store.putDoc('investmentMemo', randomUUID(), {key:h.key, symbol:h.symbol || h.name, day:when, recorded:clock.today(),reference,snapshotId,parent:prior?.id,
        qty:when===clock.today()?h.qty:null, price:when===clock.today()?h.price:null, thesis, risk, reason, due, source});
    },
    'POST /personal/replay': ({body}) => {
      const h = position(body.key);
      if (h.asset !== 'share' || !validDay(body.day) || body.day > clock.today() || !['buy','sell'].includes(body.side))
        bad('Choose a held share, direction and valid date through today.');
      const result = outcomeReader(store,clock)(h.key, Date.parse(body.day+'T12:00:00+05:30'),body.side);
      return { ...result, symbol:h.symbol, day:body.day, side:body.side };
    },
  };
}
