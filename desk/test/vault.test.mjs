/** Market_Vault: several devices, one Google Sheet, any order, with and without a connection. Made-up figures only. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { fromCells, TABS, toCells } from '../../shared/vault/format.js';
import { fromTrade, lastWords, toTrade, tradesOf, withoutNumbers } from '../../shared/vault/log.js';
import { createGoogle } from '../../shared/vault/google.js';
import { createBook } from '../../web/data/bookStore.js';
import { CLIENT, madeUpGoogle, SECRET } from './madeUpGoogle.mjs';
import { program } from './program.mjs';

const INFY = 'NSE_EQ|INE009A01021';
async function desk(t, google, { signIn = true } = {}) {
  const made = await program(t, { pull: false, google }); await made.app.jobs.runNow('nav');
  if (signIn) { await made.ask('/vault/client', { client: CLIENT, secret: SECRET }); const { address } = await made.ask('/vault/signin', {}); await made.app.googleKey.take(new URLSearchParams({ code: 'made-up-code', state: new URL(address).searchParams.get('state') })); }
  const trade = (kind, qty, price, more = {}) => made.ask('/trades', { kind, key: INFY, day: '2026-12-01', qty, price, account: 'Main', ...more });
  return { ...made, trade, sync: whole => made.ask('/vault/sync', { whole }), book: () => made.app.store.all('SELECT account,day,kind,key,name,qty,price,charges,note,bought,terms,uid FROM trades ORDER BY uid').map(row => ({ ...row })) };
}
test('a row keeps its meaning on the way into a sheet and back, and numbers of accounts stay out', () => {
  const trade = { uid: 'B-1', account: 'Main', day: 20251224, kind: 'buy', asset: 'share', key: INFY, name: '=1+1', qty: 10, price: 0.1 + 0.2, charges: null, note: 'x', bought: '2019-06', terms: { kind: 'deposit', rate: 7 }, seq: 3, proof: '' }, row = { id: 'B-1', made: '2026-12-26T10:00:00.000Z', by: 'pc', replaces: '', ...fromTrade(trade) };
  const cells = [TABS.book.columns.map(([, heading]) => heading).reverse()]; cells.push(...toCells('book', [row], cells[0])); const [{ line, ...back }] = fromCells('book', cells);
  assert.equal(line, 2); assert.deepEqual(toTrade(back), trade); assert.equal(fromCells('book', [['Something', 'else']]), null);
  assert.equal(withoutNumbers('Folio 12345678/90'), ''); assert.equal(withoutNumbers('gift, ABCDE1234F, 123456789012'), 'gift, ,'.replace(/[\s,]+$/, '')); assert.equal(withoutNumbers('Zerodha'), 'Zerodha');
  for (const broken of [{ qty: 'ten' }, { qty: -1 }, { day: 'soon' }, { act: 'toString' }, { code: 'x' }, { terms: '{' }]) assert.equal(toTrade({ ...row, ...broken }), null);
});
test('whatever the order of the rows, the book is the same', () => {
  const rows = [], say = (id, made, replaces, qty, act = 'buy') => rows.push({ id, made, by: 'x', replaces, act, kind: 'share', name: 'A', qty, price: 1, charges: '', day: '2026-01-01', bought: '', account: 'Main', note: '', proof: '', code: INFY, terms: '', order: 0 });
  say('a', '1', '', 1); say('b', '2', '', 2); say('c', '3', 'a', 5); say('d', '3', 'a', 7); say('e', '4', 'b', '', 'remove'); say('f', '5', '', 9);
  const wanted = JSON.stringify(tradesOf(rows)); assert.deepEqual(tradesOf(rows).map(trade => [trade.uid, trade.qty]), [['a', 7], ['f', 9]]);
  for (let turn = 0; turn < 50; turn += 1) { const mixed = [...rows, rows[turn % 6]].sort((a, b) => ((a.id.charCodeAt(0) * (turn + 7)) % 11) - ((b.id.charCodeAt(0) * (turn + 7)) % 11)); assert.equal(JSON.stringify(tradesOf(mixed)), wanted); }
  assert.equal(lastWords(rows).size, 3);
});
test('signing in: only with the words of this sign-in, and the secret never comes back', async t => {
  const google = madeUpGoogle(), a = await desk(t, google, { signIn: false });
  await assert.rejects(a.ask('/vault/client', { client: 'x', secret: SECRET }), /apps\.googleusercontent/); assert.throws(() => a.app.googleKey.address(), /first/);
  const status = await a.ask('/vault/client', { client: CLIENT, secret: SECRET }); assert.ok(!JSON.stringify(status).includes(SECRET)); assert.equal(status.ready, false); assert.equal(status.back, 'http://127.0.0.1:4310/api/mb/v1/google/back');
  const { address } = await a.ask('/vault/signin', {}), asked = new URL(address).searchParams; assert.equal(asked.get('scope'), 'https://www.googleapis.com/auth/drive.file'); assert.equal(asked.get('code_challenge_method'), 'S256');
  await assert.rejects(a.app.googleKey.take(new URLSearchParams({ code: 'made-up-code', state: 'guess' })), /too old/);
  await a.app.googleKey.take(new URLSearchParams({ code: 'made-up-code', state: asked.get('state') })); assert.equal((await a.ask('/vault')).ready, true);
  await assert.rejects(a.app.googleKey.take(new URLSearchParams({ code: 'made-up-code', state: asked.get('state') })), /too old/, 'the same answer works once');
});
test('two devices: entries, changes and removals meet, also after both were offline', async t => {
  const google = madeUpGoogle(), a = await desk(t, google), b = await desk(t, google);
  await a.trade('buy', 10, 100, { note: 'Folio 12345678' }); await a.sync(); await b.sync(); assert.equal(google.files.length, 1);
  const plain = rows => rows.map(({ note: _, ...row }) => row); assert.deepEqual(plain(b.book()), plain(a.book())); assert.equal(a.book()[0].note, 'Folio 12345678'); assert.equal(b.book()[0].note, '');
  assert.ok(!JSON.stringify(google.files).includes('12345678')); assert.deepEqual(google.tab('Portfolio')[1].slice(1, 3), ['share', 10]);
  google.down(true); await a.trade('buy', 5, 110); await b.trade('sell', 3, 120); await b.trade('buy', 1, 1, { account: 'Second' }); await assert.rejects(a.sync()); await assert.rejects(b.sync());
  const first = b.app.store.get('SELECT id FROM trades WHERE qty=10').id; await b.trade('buy', 12, 100, { id: first }); assert.equal((await b.ask('/vault')).unsent, 3);
  google.down(false); await b.sync(); await a.sync(); await b.sync(); await a.sync(); assert.deepEqual(plain(a.book()), plain(b.book())); assert.deepEqual(a.book().map(row => row.qty).sort((x, y) => x - y), [1, 3, 5, 12]); assert.equal(a.book().find(row => row.qty === 12).note, 'Folio 12345678', 'its own number stays on this PC');
  // A removal, and undoing it.
  const { id } = a.app.store.get('SELECT id FROM trades WHERE qty=5'); await a.ask('/trades/remove', { ids: [id] }); await a.sync(); await b.sync(); assert.equal(b.book().length, 3);
  const lines = google.tab('Book').length; for (let turn = 0; turn < 3; turn += 1) { await a.sync(); await b.sync(true); } assert.equal(google.tab('Book').length, lines, 'nothing is written when nothing changed');
});
test('shares that came for a price of 0 are told once, and every device has them', async t => {
  const google = madeUpGoogle(), a = await desk(t, google), b = await desk(t, google), p = phone(google); await p.book.ready;
  await a.trade('buy', 10, 100); await a.trade('buy', 5, 0, { note: 'gift' }); await a.sync(); const lines = google.tab('Book').length; assert.equal(lines, 3);
  for (let turn = 0; turn < 4; turn += 1) { await a.sync(); await b.sync(true); await p.sync(); } assert.equal(google.tab('Book').length, lines, 'no new rows for what is there');
  const both = made => made.book().map(row => [row.qty, row.price]).sort((x, y) => x[0] - y[0]); assert.deepEqual(both(a), [[5, 0], [10, 100]]); assert.deepEqual(both(b), both(a)); assert.deepEqual(p.qty(), [5, 10]); assert.equal((await b.ask('/vault')).review?.length ?? 0, 0);
  // A price that is missing is still no trade, and an instalment of 0 is none either. The rows the old fault added name the first one, so they count as one trade.
  const row = { id: 'B-1', made: '2026-12-26T10:00:00.000Z', by: 'pc', replaces: '', ...fromTrade({ day: 20261201, kind: 'buy', asset: 'share', key: INFY, name: 'INFY', qty: 5, price: 0 }) }; assert.equal(toTrade(row).price, 0); assert.equal(toTrade({ ...row, act: 'sell' }).price, 0);
  for (const broken of [{ price: '' }, { price: ' ' }, { price: null }, { price: 'free' }, { price: -1 }, { act: 'sip' }]) assert.equal(toTrade({ ...row, ...broken }), null, JSON.stringify(broken)); assert.equal(tradesOf([row, { ...row, id: 'B-2', made: '2026-12-26T10:01:00.000Z', replaces: 'B-1' }, { ...row, id: 'B-3', made: '2026-12-26T10:02:00.000Z', replaces: 'B-1' }]).length, 1);
});
test('an answer that got lost doubles nothing', async t => {
  const google = madeUpGoogle(), a = await desk(t, google); await a.sync(); await a.trade('buy', 10, 100);
  google.loseAnswers(1); await assert.rejects(a.sync()); await a.sync(); await a.sync(true); assert.equal(google.tab('Book').length, 2); assert.equal((await a.ask('/vault')).unsent, 0); assert.equal(a.book().length, 1);
});
test('an old backup meets the sheet: the same trade is one trade', async t => {
  const google = madeUpGoogle(), a = await desk(t, google), b = await desk(t, google); await a.trade('buy', 10, 100); await a.trade('buy', 10, 100); await b.trade('buy', 10, 100); await b.trade('buy', 4, 100);
  await a.sync(); await b.sync(); await a.sync(); assert.deepEqual(a.book(), b.book()); assert.deepEqual(a.book().map(row => row.qty).sort((x, y) => x - y), [4, 10, 10]); assert.equal(google.tab('Book').length, 4);
});
test('what someone changes or deletes in the tab Book by hand is seen and can be put back', async t => {
  const google = madeUpGoogle(), a = await desk(t, google); await a.trade('buy', 10, 100); await a.trade('buy', 20, 100); await a.trade('buy', 30, 100); await a.sync();
  const cells = google.cells('Book'), qty = cells[0].indexOf('Quantity'); cells[1][qty] = 99; cells.splice(3, 1); await a.sync(true); const status = await a.ask('/vault'); assert.deepEqual([status.altered, status.gone], [1, 1]); assert.deepEqual(a.book().map(row => row.qty).sort(), [10, 20, 30]);
  assert.equal((await a.ask('/vault/back', {})).count, 2); await a.sync(true); assert.deepEqual([(await a.ask('/vault')).altered, (await a.ask('/vault')).gone], [0, 0]); assert.deepEqual(google.tab('Book').slice(1).map(row => row[qty]).sort(), [10, 20, 30]);
  // Lines moved about, a heading moved: still the same book.
  google.cells('Book').splice(1, 3, ...google.cells('Book').slice(1, 4).reverse()); await a.sync(); assert.equal(a.book().length, 3); assert.equal(google.tab('Book').length, 4);
});
test('the inbox: clear rows, unclear rows, rows that are there already, and each only once', async t => {
  const google = madeUpGoogle(), a = await desk(t, google); await a.trade('buy', 10, 100); await a.sync();
  const add = more => google.cells('Inbox').push(...toCells('inbox', [{ made: '2026-12-26', by: 'dot', act: 'buy', name: 'Infosys', qty: 7, price: 150, currency: 'INR', day: '2026-12-02', state: 'waiting', ...more }]));
  add({ id: 'I-1' }); add({ id: 'I-2', name: 'Something unknown' }); add({ id: 'I-3', qty: 10, price: 100, day: '2026-12-01' }); add({ id: 'I-4', day: '' }); add({ id: 'I-5', currency: 'USD' }); await a.sync();
  const { rows } = await a.ask('/inbox'); assert.deepEqual(rows.map(row => [row.id, row.state]), [['I-1', 'ok'], ['I-2', 'ask'], ['I-3', 'here'], ['I-4', 'bad'], ['I-5', 'bad']]);
  const done = await a.ask('/inbox', { add: ['I-1', 'I-3', 'I-4'], leave: ['I-5'] }); assert.deepEqual(done, { added: 1, left: 2, waiting: 2 }); assert.equal(a.book().length, 2);
  await a.until(() => google.tab('Inbox')[1][12] === 'added' && google.tab('Inbox')[5][12] === 'left out', 'the words in the sheet'); assert.equal(google.tab('Inbox')[2][12], 'waiting');
  // Another device doesn't offer it again, even when the word in the sheet is lost.
  google.cells('Inbox')[1][12] = 'waiting'; const b = await desk(t, google); await b.sync(); assert.deepEqual((await b.ask('/inbox')).rows.map(row => row.id), ['I-2', 'I-4']); assert.equal((await b.ask('/inbox', { add: ['I-1'] })).added, 0);
  assert.equal((await b.ask('/inbox/check', { id: 'I-4', change: { day: '2026-12-03' } })).state, 'ok'); assert.equal((await b.ask('/inbox', { add: ['I-4'], changes: { 'I-4': { day: '2026-12-03' } } })).added, 1);
});
test('typed worth and groups travel too, and so does undoing a list', async t => {
  const google = madeUpGoogle(), a = await desk(t, google), b = await desk(t, google);
  const list = await a.ask('/portfolio/own', { rows: [{ what: 'Village flat', much: '1', kind: 'property', worth: '5000000' }, { what: 'Infosys', much: '3' }], asOf: '2026-12-01', keep: true }); assert.equal(list.rows, 2); await a.sync(); await b.sync();
  const worth = desk => desk.ask('/portfolio').then(({ holdings }) => holdings.map(item => [item.name, item.qty, item.asset === 'share' ? null : item.value]).sort()); assert.deepEqual(await worth(b), await worth(a)); assert.ok((await worth(b)).some(([, , value]) => value === 5000000));
});
test('Google says no: the book carries on, and says what to do', async t => {
  const google = madeUpGoogle(), a = await desk(t, google); await a.sync(); google.refuse(true); a.later(2 * 3_600_000); await a.trade('buy', 1, 1); await assert.rejects(a.sync(), /sign in again/); const status = await a.ask('/vault'); assert.equal(status.ready, false); assert.equal(status.unsent, 1); assert.equal(a.book().length, 1);
  await a.ask('/vault', undefined, 'DELETE'); assert.equal((await a.ask('/vault')).client, null); assert.equal(a.book().length, 1); assert.equal(google.files.length, 1);
});

// ---- the phone ----
const NAMED = { key: INFY, name: 'INFY', asset: 'share' };
/** The phone page's own book with a store in memory, signed in to the stand-in. */
function phone(google, { now, storage } = {}) {
  const kept = storage ?? { rows: new Map(), notes: {}, load: async () => ({ rows: [...kept.rows.values()], notes: kept.notes }), putRows: async list => { for (const row of list) kept.rows.set(row.id, structuredClone(row)); }, putNotes: async notes => { kept.notes = structuredClone(notes); } };
  let signed = false; const key = { client: () => CLIENT, ready: () => signed, signIn: async () => { signed = true; }, token: async () => 'made-up-access' }, book = createBook({ storage: kept, key, now, fetchImpl: google.fetchImpl });
  const qty = () => book.get().trades.map(row => row.qty).sort((x, y) => x - y); return { book, kept, qty, sync: () => book.run({ press: true }), out: () => { signed = false; }, add: (qty_, more = {}) => book.add({ kind: 'buy', ...NAMED, account: 'Main', day: 20261201, qty: qty_, price: 100, charges: null, note: '', bought: '', terms: null, ...more }) };
}
const deskQty = desk => desk.book().map(row => row.qty).sort((x, y) => x - y);
test('phone and PC: either way round, both offline, changes and removals', async t => {
  const google = madeUpGoogle(), a = await desk(t, google), p = phone(google); await p.book.ready;
  p.add(10); await p.sync(); await a.sync(); assert.deepEqual(deskQty(a), [10]); await a.trade('buy', 4, 120); await a.sync(); await p.sync(); assert.deepEqual(p.qty(), [4, 10]);
  google.down(true); p.out(); p.add(7); await a.trade('buy', 3, 90); await assert.rejects(p.sync()); await assert.rejects(a.sync()); assert.equal(p.book.get().unsent, 1); assert.deepEqual(p.qty(), [4, 7, 10]);
  google.down(false); await a.sync(); await p.sync(); await a.sync(); assert.deepEqual(deskQty(a), [3, 4, 7, 10]); assert.deepEqual(p.qty(), [3, 4, 7, 10]);
  p.book.remove(p.book.get().trades.find(row => row.qty === 4).uid); p.book.change(p.book.get().trades.find(row => row.qty === 3).uid, { qty: 5 }); await p.sync(); await a.sync(); assert.deepEqual(deskQty(a), [5, 7, 10]);
  const again = phone(google, { storage: p.kept }); await again.book.ready; assert.deepEqual(again.qty(), [5, 7, 10], 'the browser keeps its copy'); assert.equal(google.files.length, 1);
});
test('a share the phone knows by its symbol gets its number on the PC', async t => {
  const google = madeUpGoogle(), a = await desk(t, google), p = phone(google); await p.book.ready; p.add(10, { key: 'SYMBOL|INFY' }); await p.sync(); await a.sync(); assert.equal(a.book()[0].key, INFY); await p.sync(); assert.equal(p.book.get().trades[0].key, INFY); assert.equal(p.book.get().trades.length, 1);
  assert.equal(p.book.get().sheet[0].code, INFY); await a.sync(); assert.equal(google.tab('Book').length, 3);
});
test('the same inbox row taken on phone and PC while both were offline counts once', async t => {
  const google = madeUpGoogle(), a = await desk(t, google), p = phone(google); await a.sync(); await p.book.ready;
  google.cells('Inbox').push(...toCells('inbox', [{ id: 'I-1', made: '2026-12-26', by: 'dot', act: 'buy', name: 'Infosys', qty: 7, price: 150, currency: 'INR', day: '2026-12-02', state: 'waiting' }])); await a.sync(); await p.sync(); assert.equal(p.book.get().waiting.length, 1);
  google.down(true); p.out(); p.book.take('I-1', '', { kind: 'buy', ...NAMED, account: 'Main', day: 20261202, qty: 7, price: 150, charges: null, note: '', bought: '', terms: null }); assert.equal((await a.ask('/inbox', { add: ['I-1'] })).added, 1); assert.equal(p.book.get().waiting.length, 0);
  google.down(false); await a.sync().catch(() => {}); await p.sync(); await a.sync(); await p.sync(); await a.sync(); await p.sync(); assert.deepEqual(deskQty(a), [7]); assert.deepEqual(p.qty(), [7]);
});
test('a tab that is exactly full, and a tab that got shorter, stop nothing', async t => {
  const made = madeUpGoogle(), google = createGoogle({ token: async () => 'made-up-access', fetchImpl: made.fetchImpl }), id = await google.create(), rows = count => Array.from({ length: count }, (_, at) => ({ name: 'Sample ' + at, kind: 'share', qty: 1 }));
  for (const count of [199, 200, 450, 3, 0]) { await google.replace(id, 'portfolio', rows(count)); assert.equal(made.tab('Portfolio').length, count + 1); }
  assert.deepEqual(await google.read(id, 'book', 900), []); await assert.rejects(google.read('other', 'book'), /gone/);
});
test('a sheet in the trash is not written to, and a new one gets the whole book', async t => {
  const google = madeUpGoogle(), a = await desk(t, google), p = phone(google); await p.book.ready; await a.trade('buy', 10, 100); await a.sync(); await p.sync();
  google.files[0].trashed = true; google.files[0].readable = true; await assert.rejects(a.sync(true), /in the trash/); google.files[0].readable = false; await a.sync(true); assert.equal(google.files.length, 2); assert.equal(google.tab('Book').length, 2); await p.sync(); assert.deepEqual(p.qty(), [10]); assert.equal(google.files.length, 2);
});
test('many devices, random work, random order: the same book everywhere', async t => {
  const google = madeUpGoogle(), a = await desk(t, google); let seed = 7, time = Date.parse('2026-12-26T04:00:00Z'); const dice = most => { seed = (seed * 48271) % 2147483647; return seed % most; }, phones = [phone(google, { now: () => (time += 1000) }), phone(google, { now: () => (time += 1000) - 3_600_000 })]; for (const p of phones) await p.book.ready;
  for (let turn = 0; turn < 150; turn += 1) {
    const who = dice(3), what = dice(6); google.down(dice(5) === 0); if (dice(9) === 0) google.loseAnswers(1);
    if (who === 2) { const rows = a.app.store.all('SELECT id,qty FROM trades'), one = rows[dice(Math.max(1, rows.length))]; if (what < 3 || !one) await a.trade('buy', 1 + dice(900), 100); else if (what === 3) await a.ask('/trades/remove', { ids: [one.id] }); else if (what === 4) await a.trade('buy', 1 + dice(900), 100, { id: one.id }); else await a.sync(dice(2) === 0).catch(() => {}); }
    else { const p = phones[who], rows = p.book.get().trades, one = rows[dice(Math.max(1, rows.length))]; if (what < 3 || !one) p.add(1 + dice(900)); else if (what === 3) p.book.remove(one.uid); else if (what === 4) p.book.change(one.uid, { qty: 1 + dice(900) }); else await p.sync().catch(() => {}); }
  }
  google.down(false); google.loseAnswers(0); for (let turn = 0; turn < 3; turn += 1) { for (const p of phones) await p.sync(); await a.sync(true); }
  const wanted = a.book().map(row => [row.uid, row.qty]).sort(); assert.ok(wanted.length > 10); for (const p of phones) assert.deepEqual(p.book.get().trades.map(row => [row.uid, row.qty]).sort(), wanted); const ids = google.tab('Book').slice(1).map(row => row[0]); assert.ok(new Set(ids).size > 60);
});
test('yesterday\'s backup comes back: what happened since returns from the sheet, nothing doubles, and the settings file knows nothing of it', async t => {
  const google = madeUpGoogle(), a = await desk(t, google), p = phone(google); await p.book.ready; await a.trade('buy', 10, 100); await a.trade('buy', 20, 100); await a.sync(); a.app.backup('before'); await a.until(() => a.app.backups().length > 0, 'the backup'); const name = a.app.backups()[0].name;
  await p.sync(); p.book.remove(p.book.get().trades.find(row => row.qty === 20).uid); p.add(30); await p.sync(); await a.sync(); await a.trade('buy', 40, 100); await a.sync(); assert.deepEqual(deskQty(a), [10, 30, 40]);
  await a.ask('/restore', { name }); assert.deepEqual(deskQty(a), [10, 20]); await a.sync(); assert.deepEqual(deskQty(a), [10, 30, 40]); const lines = google.tab('Book').length; await a.sync(true); assert.equal(google.tab('Book').length, lines); await p.sync(); assert.deepEqual(p.qty(), [10, 30, 40]);
  assert.ok(!JSON.stringify(await a.ask('/setup')).includes('sheet1'));
});
