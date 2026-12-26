/**
 * Zerodha directly, through its free access for one's own account. It reads: the trades of today, and what is held.
 * There is no way in this program to place an order. Zerodha wants a sign-in every day, so nothing here runs by itself.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { inboxRows } from '../../shared/files/toInbox.js';
import { API, HOST } from './config.mjs';
import { readPrivate, writePrivate } from './auth.mjs';
import { dayNumber } from './clock.mjs';

const LOGIN = 'https://kite.zerodha.com/connect/login', ROOT = 'https://api.kite.trade', LINKS = { start: 'https://developers.kite.trade/', about: 'https://zerodha.com/products/api/' };
const refuse = (message, status = 400) => { throw Object.assign(new Error(message), { status }); }, CASH = new Set(['NSE', 'BSE']), near = value => Number(Number(value ?? 0).toPrecision(8));

export function createKite({ folder, port, clock, symbols, portfolio, vault, live, fetchImpl = fetch }) {
  const file = path.join(folder, 'zerodha'); let kept = {}, asked = null;
  try { kept = JSON.parse(readPrivate(file) || '{}'); } catch { kept = {}; }
  const keep = patch => { kept = { ...kept, ...patch }; writePrivate(file, JSON.stringify(kept)); }, back = () => `http://${HOST}:${port}${API}/zerodha/back`;
  const ready = () => Boolean(kept.access) && clock.now() < kept.until, hide = text => [kept.secret, kept.access].filter(Boolean).reduce((all, word) => all.replaceAll(word, '[key]'), String(text));
  /** Zerodha ends every sign-in at six in the morning, Indian time. */
  const morning = () => { const six = Date.parse(`${clock.today()}T06:00:00+05:30`); return six > clock.now() ? six : six + 86_400_000; };
  async function ask(route, body = null) {
    const reply = await fetchImpl(ROOT + route, { method: body ? 'POST' : 'GET', headers: { 'X-Kite-Version': '3', ...(body ? { 'Content-Type': 'application/x-www-form-urlencoded' } : { Authorization: `token ${kept.key}:${kept.access}` }) }, body: body ? new URLSearchParams(body).toString() : undefined, signal: AbortSignal.timeout(20_000) }), said = await reply.json().catch(() => ({}));
    if (reply.ok && said.status !== 'error') return said.data;
    if (said.error_type === 'TokenException' || reply.status === 403) { if (!body) { keep({ access: null }); live.tell('vault', {}); } refuse(body ? 'Zerodha did not accept this sign-in. Check the key and the secret' : 'Zerodha wants you to sign in again', 401); }
    return refuse(reply.status === 429 ? 'Zerodha asks to wait a moment. Try again shortly' : `Zerodha answered ${reply.status}${said.message ? ': ' + hide(said.message).slice(0, 160) : ''}`, 502);
  }
  const need = () => { if (!ready()) refuse('Sign in to Zerodha first', 401); };
  const isinOf = (symbol, given) => given || symbols.bySymbol(symbol)?.key.split('|')[1] || '';
  return {
    back, hide, asks: () => Boolean(asked) && clock.now() < asked.until,
    status: () => ({ key: kept.key ?? null, ready: ready(), until: ready() ? kept.until : null, back: back(), links: LINKS, at: kept.at ?? null }),
    save(key, secret) { const [id, word] = [key, secret].map(value => String(value ?? '').trim()); if (!/^[a-z0-9]{6,40}$/i.test(id)) refuse('That does not look like an API key'); if (!/^[a-z0-9]{10,80}$/i.test(word)) refuse('That does not look like an API secret'); kept = {}; keep({ key: id, secret: word }); },
    address() { if (!kept.key) refuse('Enter the API key and the secret first'); asked = { state: crypto.randomBytes(18).toString('hex'), until: clock.now() + 10 * 60_000 }; return `${LOGIN}?${new URLSearchParams({ v: '3', api_key: kept.key, redirect_params: `state=${asked.state}` })}`; },
    /** Only while a sign-in that started here is open. Zerodha hands its words back; other words than those don't count. */
    async take(query) {
      const waiting = asked; if (!waiting || clock.now() > waiting.until || (query.get('state') ?? waiting.state) !== waiting.state) refuse('This sign-in is too old. Start it again in Market_Desk', 403); asked = null;
      const token = query.get('request_token'); if (query.get('status') === 'error' || !token) refuse('Zerodha did not finish the sign-in');
      const said = await ask('/session/token', { api_key: kept.key, request_token: token, checksum: crypto.createHash('sha256').update(kept.key + token + kept.secret).digest('hex') });
      if (!said?.access_token) refuse('Zerodha gave no key', 502); keep({ access: said.access_token, until: morning() });
    },
    /** Today's trades go to the inbox. Zerodha lists only today, and without the costs: those are on the contract note. */
    async trades() {
      need(); const list = await ask('/trades'), cash = list.filter(row => CASH.has(row.exchange) && row.quantity > 0 && row.average_price > 0), found = cash.map((row, at) => ({ day: dayNumber(String(row.fill_timestamp ?? row.exchange_timestamp ?? '').slice(0, 10) || clock.today()), seq: at, kind: /^s/i.test(row.transaction_type) ? 'sell' : 'buy', qty: row.quantity, price: row.average_price, charges: null, said: { symbol: row.tradingsymbol, isin: isinOf(row.tradingsymbol) } }));
      const rows = await inboxRows(found, { by: 'zerodha', broker: 'Zerodha', proof: 'Zerodha, trades of the day', now: clock.now() }), fresh = vault.receive(rows); keep({ at: clock.now() }); return { found: rows.length, fresh, left: list.length - cash.length };
    },
    /**
     * What Zerodha holds, beside this book. Shares on their way and pledged ones stand in figures of their own there, and
     * whether the first figure includes them isn't said clearly. So a holding fits when any of these sums does.
     */
    async holdings() {
      need(); const shares = await ask('/portfolio/holdings'); let funds = []; try { funds = await ask('/mf/holdings'); } catch (error) { if (error.status === 401) throw error; }
      const there = new Map(), keyOf = isin => portfolio.find({ isin }) ?? 'ISIN|' + isin, put = (isin, name, sums, paid) => { const key = keyOf(isin), old = there.get(key); there.set(key, old ? { ...old, sums: [...new Set(old.sums.flatMap(one => sums.map(two => one + two)))], paid: old.paid + paid } : { isin, name, sums, paid }); };
      for (const row of shares) { const own = Number(row.quantity) || 0, coming = Number(row.t1_quantity) || 0, pledged = Number(row.collateral_quantity) || 0, sums = [...new Set([own + coming + pledged, own + coming, own + pledged, own])].filter(sum => sum > 0); if (sums.length) put(isinOf(row.tradingsymbol, row.isin), row.tradingsymbol, sums, sums[0] * (Number(row.average_price) || 0)); }
      for (const row of funds) if (row.quantity > 0) put(row.tradingsymbol, row.fund, [Number(row.quantity)], row.quantity * (Number(row.average_price) || 0));
      const account = portfolio.tradeRows().find(row => /^zerodha$/i.test(row.account))?.account ?? null, here = new Map(portfolio.overview(account).holdings.map(item => [item.key, item])), rows = [];
      for (const [key, item] of there) { const own = here.get(key), qty = own?.qty ?? 0; rows.push({ isin: item.isin, name: own?.symbol ?? item.name, there: near(item.sums[0]), here: near(qty), paid: Math.round(item.paid * 100) / 100, fund: item.isin.startsWith('INF'), same: item.sums.some(sum => Math.abs(sum - qty) < 0.001) }); }
      if (account) for (const [key, item] of here) if (/^(?:NSE_EQ|BSE_EQ|FUND)\|/.test(key) && !there.has(key)) rows.push({ isin: '', name: item.symbol, there: 0, here: near(item.qty), same: false });
      return { account, day: clock.today(), rows: rows.sort((a, b) => Number(a.same) - Number(b.same) || a.name.localeCompare(b.name)) };
    },
    remove() { kept = {}; asked = null; fs.rmSync(file, { force: true }); },
  };
}
