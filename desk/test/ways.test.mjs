/** Trades that this PC fetches itself: from Zerodha and from contract notes in Gmail. Made-up figures only. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { KITE_KEY, KITE_SECRET, madeUpBroker } from './madeUpBroker.mjs';
import { CLIENT, madeUpGoogle, SECRET } from './madeUpGoogle.mjs';
import { notePages } from './notePdf.mjs';
import { program } from './program.mjs';
import { makePdf } from './statementPdf.mjs';

const TRADES = [['B', 'INFY', 'INE009A01021', 10, 1520.5], ['B', 'INFY', 'INE009A01021', 5, 1521]], DAY = '22/12/2026', notePdf = (trades, options, password) => makePdf(notePages(trades, { day: DAY, ...options }).pages, password), stateIn = address => new URL(address).searchParams.get('state');
const fill = (id, side, symbol, quantity, average_price, more = {}) => ({ trade_id: id, order_id: 'o' + id, exchange: 'NSE', tradingsymbol: symbol, product: 'CNC', average_price, quantity, transaction_type: side, fill_timestamp: '2026-12-22 10:14:33', ...more });
async function start(t) { const google = madeUpGoogle(), broker = madeUpBroker(), made = await program(t, { pull: false, google, broker }); return { ...made, google, broker, rows: async () => (await made.ask('/inbox')).rows }; }
async function zerodha({ ask, app }) { await ask('/zerodha/key', { key: KITE_KEY, secret: KITE_SECRET }); const { address } = await ask('/zerodha/signin', {}), asked = new URL(address); await app.kite.take(new URLSearchParams([...new URLSearchParams(asked.searchParams.get('redirect_params')), ['request_token', 'made-up-request'], ['status', 'success']])); }
async function gmail({ ask, app }, { drive = false } = {}) { await ask('/vault/client', { client: CLIENT, secret: SECRET }); if (drive) await app.googleKey.take(new URLSearchParams({ code: 'made-up-code', state: stateIn((await ask('/vault/signin', {})).address) })); await app.mail.key.take(new URLSearchParams({ code: 'made-up-mail-code', state: stateIn((await ask('/mail/signin', {})).address) })); }

test('Zerodha: the trades of the day come once, without a sign-in nothing is asked, and nothing but reading is possible', async t => {
  const made = await start(t), { ask, app, broker, rows, later } = made; await assert.rejects(ask('/zerodha/trades', {}), /Sign in to Zerodha first/); assert.equal(broker.asked.length, 0); await assert.rejects(ask('/zerodha/key', { key: 'x', secret: 'y' }), /API key/); await zerodha(made);
  broker.state.trades = [fill('1', 'BUY', 'INFY', 10, 1520.5), fill('2', 'BUY', 'INFY', 5, 1521), fill('3', 'BUY', 'NIFTY26DEC24500CE', 75, 120, { exchange: 'NFO' })];
  assert.deepEqual(await ask('/zerodha/trades', {}), { found: 1, fresh: 1, left: 1 }); assert.deepEqual(await ask('/zerodha/trades', {}), { found: 1, fresh: 0, left: 1 }); const [row] = await rows(); assert.deepEqual([row.act, row.shows, row.qty, row.day, row.account, row.state, row.by], ['buy', 'INFY', 15, '2026-12-22', 'Zerodha', 'ok', 'zerodha']); assert.equal(app.portfolio.trades().length, 0);
  assert.deepEqual(await ask('/inbox', { add: [row.id] }), { added: 1, left: 0, waiting: 0 }); assert.equal((await ask('/zerodha/trades', {})).fresh, 0); assert.equal(app.portfolio.trades()[0].charges, null); const text = JSON.stringify(await ask('/zerodha')); assert.ok(!text.includes(KITE_SECRET) && !text.includes('madeupaccess'));
  broker.state.ended = true; await assert.rejects(ask('/zerodha/trades', {}), /sign in again/); assert.equal((await ask('/zerodha')).ready, false); broker.state.ended = false; await zerodha(made); later(20 * 3_600_000); assert.equal((await ask('/zerodha')).ready, false, 'it ends in the morning'); assert.ok(broker.asked.every(line => line.startsWith('GET ') || line === 'POST /session/token'));
  await ask('/zerodha/signin', {}); await assert.rejects(app.kite.take(new URLSearchParams({ state: 'other', request_token: 'made-up-request' })), /too old/); await ask('/zerodha', null, 'DELETE'); assert.equal((await ask('/zerodha')).key, null);
});
test('Zerodha: holdings are compared, never entered', async t => {
  const made = await start(t), { ask, app, broker } = made; await zerodha(made); await ask('/trades', { kind: 'buy', key: 'NSE_EQ|INE009A01021', qty: 15, price: 1500, day: 20261201, account: 'Zerodha' }); await ask('/trades', { kind: 'buy', key: 'NSE_EQ|INE467B01029', qty: 4, price: 3000, day: 20261201, account: 'Zerodha' }); await ask('/trades', { kind: 'buy', key: 'NSE_EQ|INE002A01018', qty: 2, price: 1200, day: 20261201, account: 'Zerodha' });
  const hold = (tradingsymbol, isin, quantity, average_price, more = {}) => ({ tradingsymbol, isin, exchange: 'NSE', quantity, t1_quantity: 0, collateral_quantity: 0, average_price, ...more });
  broker.state.holdings = [hold('INFY', 'INE009A01021', 10, 1500, { t1_quantity: 5 }), hold('TCS', 'INE467B01029', 5, 3000), hold('NEWCO', 'INE999A01011', 7, 10)]; broker.state.funds = null;
  const { account, rows } = await ask('/zerodha/holdings', {}); assert.equal(account, 'Zerodha'); assert.deepEqual(rows.map(row => [row.name, row.there, row.here, row.same]), [['NEWCO', 7, 0, false], ['RELIANCE', 0, 2, false], ['TCS', 5, 4, false], ['INFY', 15, 15, true]]); assert.equal(app.portfolio.trades().length, 3); assert.equal(rows[0].paid, 70);
});
test('Gmail: a contract note fills the inbox once, a locked one waits for its password, other mails do nothing', async t => {
  const made = await start(t), { ask, app, google, rows } = made; google.mails.push({ id: 'm1', from: 'Broker <notes@mail.example>', files: [{ name: 'note.pdf', bytes: notePdf(TRADES) }] }, { id: 'm2', from: 'x@other.example', files: [{ name: 'brochure.pdf', bytes: makePdf([[[20, 700, 'Buy now']]]) }] }, { id: 'm3', from: 'notes@mail.example', files: [{ name: 'locked.PDF', bytes: notePdf([['S', 'TCS', 'INE467B01029', 2, 3900]], { number: 'CNT-2' }, 'ABCDE1234F') }] });
  assert.equal((await ask('/mail')).ready, false); await gmail(made); const first = await ask('/mail/look', {}); assert.deepEqual(first, { mails: 3, trades: 1, locked: 1, unread: 0 }); const [row] = await rows(); assert.match(row.proof, /Contract note CNT-26\/27-1234567, mail from mail\.example/); assert.equal(row.by, 'mail');
  const count = google.asked.length; assert.equal((await ask('/mail/look', {})).mails, 0); assert.ok(google.asked.length - count <= 3, 'mails that were read are not fetched again');
  const after = await ask('/mail/password', { password: 'ABCDE1234F' }); assert.equal(after.last.locked, 0); assert.equal(after.words, 1); assert.equal((await rows()).length, 2); assert.ok(!JSON.stringify([after, await rows()]).includes('ABCDE1234F')); assert.ok(google.asked.filter(line => line.includes('gmail')).every(line => line.startsWith('GET ')));
  google.mailOff(true); await assert.rejects(ask('/mail/look', {}), /not switched on yet/); assert.match((await ask('/mail')).error, /not switched on/); await ask('/mail', null, 'DELETE'); assert.deepEqual([(await ask('/mail')).ready, (await ask('/mail')).words, (await rows()).length], [false, 0, 2]); assert.equal(app.googleKey.status().client, CLIENT, 'the sheet keeps its key');
});
test('the same trade from Zerodha, by mail and on the phone is one row, and the note brings the costs along', async t => {
  const made = await start(t), { ask, app, google, broker, rows } = made; await zerodha(made); await gmail(made, { drive: true }); broker.state.trades = [fill('1', 'BUY', 'INFY', 10, 1520.5), fill('2', 'BUY', 'INFY', 5, 1521)]; await ask('/zerodha/trades', {}); await ask('/vault/sync', {});
  assert.equal(google.tab('Inbox').length, 2, 'the phone sees it too'); await ask('/vault/sync', {}); assert.equal(google.tab('Inbox').length, 2); const [row] = await rows(); await ask('/inbox', { add: [row.id] });
  google.mails.push({ id: 'm1', from: 'notes@mail.example', files: [{ name: 'note.pdf', bytes: notePdf(TRADES) }] }); assert.equal((await ask('/mail/look', {})).trades, 1); const [again] = await rows(); assert.equal(again.state, 'here'); assert.equal(again.costs, 60.24);
  assert.deepEqual(await ask('/inbox', { costs: [again.id] }), { added: 0, left: 0, costly: 1, waiting: 0 }); assert.equal(app.portfolio.trades().length, 1); assert.equal(app.portfolio.trades()[0].charges, 60.24); await ask('/mail/look', { days: 30 }); assert.equal((await rows()).length, 0);
});
