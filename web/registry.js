/**
 * Market_Web tabs, sub-tabs and addresses.
 * An address looks like #/market-s?tab=funds&sub=find&key=122639
 */
export const MARKET_S_PATH = '/market-s';

export const MARKET_S_TABS = Object.freeze([
  { id: 'today', label: 'Today', subs: [] },
  { id: 'indices', label: 'Indices', subs: [
    { id: 'india', label: 'India' },
    { id: 'sectors', label: 'Sectors' },
    { id: 'world', label: 'World' },
  ] },
  { id: 'stocks', label: 'Stocks', subs: [
    { id: 'list', label: 'My list' },
    { id: 'research', label: 'Research' },
    { id: 'screener', label: 'Screener' },
  ] },
  { id: 'funds', label: 'Funds', subs: [
    { id: 'mine', label: 'My funds' },
    { id: 'find', label: 'Find' },
    { id: 'compare', label: 'Compare' },
  ] },
  { id: 'currency', label: 'Currency', subs: [
    { id: 'rates', label: 'Rates' },
    { id: 'gold', label: 'Gold and energy', short: 'Gold' },
    { id: 'economy', label: 'Crypto and economy', short: 'Crypto' },
  ] },
  { id: 'news', label: 'News', subs: [
    { id: 'headlines', label: 'Headlines' },
    { id: 'ipo', label: 'IPO' },
    { id: 'calendar', label: 'Calendar' },
  ] },
  { id: 'portfolio', label: 'Portfolio', subs: [
    { id: 'holdings', label: 'Holdings' },
    { id: 'inbox', label: 'Inbox' },
    { id: 'calculators', label: 'Calculators' },
  ] },
].map(tab => Object.freeze({ ...tab, subs: Object.freeze(tab.subs.map(Object.freeze)) })));

const tabById = new Map(MARKET_S_TABS.map(tab => [tab.id, tab]));

/** Unknown or missing parts fall back to the first tab or sub-tab. Never throws. */
export function parseMarketSAddress(search = '') {
  const params = search instanceof URLSearchParams ? search : new URLSearchParams(search);
  const tab = tabById.get(params.get('tab')) ?? MARKET_S_TABS[0];
  const sub = tab.subs.find(item => item.id === params.get('sub')) ?? tab.subs[0] ?? null;
  const key = (params.get('key') ?? '').trim().slice(0, 120) || null;
  return { tab: tab.id, sub: sub?.id ?? null, key, status: params.get('status') === '1' };
}

export function marketSSearch({ tab = 'today', sub = null, key = null, status = false } = {}) {
  const known = tabById.get(tab) ?? MARKET_S_TABS[0];
  const params = new URLSearchParams();
  if (known.id !== 'today') params.set('tab', known.id);
  if (sub && known.subs.some((item, index) => item.id === sub && (index > 0 || key))) params.set('sub', sub);
  if (key) params.set('key', key);
  if (status) params.set('status', '1');
  const text = params.toString();
  return text ? '?' + text : '';
}

export const marketSPath = target => MARKET_S_PATH + marketSSearch(target);
