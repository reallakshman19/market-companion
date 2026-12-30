/** Contract notes and the statements of NSDL and CDSL, as files the test writes itself. Nothing in them is real. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { programFiles } from '../../checks/pack_desk.mjs';
import { createBook } from '../../web/data/bookStore.js';
import { readShared } from '../../shared/files/toInbox.js';
import { readStatement } from '../page/statementFile.js';
import { dematPages, notePages } from './notePdf.mjs';
import { program } from './program.mjs';
import { makePdf } from './statementPdf.mjs';

const TRADES = [['B', 'INFY', 'INE009A01021', 10, 1520.5], ['B', 'INFY', 'INE009A01021', 5, 1521], ['S', 'TCS', 'INE467B01029', 3, 3900.25]], sum = list => Math.round(list.reduce((all, value) => all + value, 0) * 100) / 100;
const note = (trades, options, password) => { const made = notePages(trades, options); return readStatement(makePdf(made.pages, password), password).then(found => ({ ...found, made })); };

test('a contract note becomes trades, and its costs are shared out to the last paisa', async () => {
  for (const options of [{}, { wrap: true }, { brackets: true }, { day: '24-Dec-2026' }]) {
    const { rows, day, broker, number, about, made } = await note(TRADES, options); assert.deepEqual([day, broker, number], [20261224, 'Zerodha', 'CNT-26/27-1234567'], JSON.stringify(options));
    assert.deepEqual(rows.map(row => [row.kind, row.qty, row.price, row.said.isin, row.said.symbol]), [['buy', 10, 1520.5, 'INE009A01021', 'INFY'], ['buy', 5, 1521, 'INE009A01021', 'INFY'], ['sell', 3, 3900.25, 'INE467B01029', 'TCS']], JSON.stringify(options));
    assert.equal(about.whole, true); assert.equal(about.charges, made.cost); assert.ok(Math.abs(sum(rows.map(row => row.charges)) - made.cost) < 0.01); assert.ok(!/invented|ABCDE1234F|ZZ9999/i.test(JSON.stringify(rows.concat(about))));
  }
});
test('with brokerage the gross rate counts as the price, and the brokerage as a cost only once', async () => { const { rows, about } = await note([['B', 'INFY', 'INE009A01021', 100, 1500, 0.2]]); assert.equal(rows[0].price, 1500.2 - 0.2); assert.equal(about.whole, true); });
test('futures and options are counted and left out, and costs that don\'t fit are not guessed', async () => {
  const mixed = await note(TRADES, { options: [['B', 'NIFTY26DEC24500CE', null, 75, 120.5]] }); assert.equal(mixed.rows.length, 3); assert.equal(mixed.about.left, 1); assert.ok(mixed.rows.every(row => row.charges === null)); await assert.rejects(note([], { options: [['B', 'NIFTY26DEC24500CE', null, 75, 120.5]] }), /futures and options/);
  const odd = await note(TRADES, { off: 40 }); assert.equal(odd.about.charges, null); assert.ok(odd.rows.every(row => row.charges === null)); await assert.rejects(note([]), /No trades/);
});
test('a name that runs into the next column is read, and a trade that can\'t be read is named', async () => {
  const long = await note([...TRADES, ['S', 'UNHEARD OF LTD', 'INE999A01011', 3, 390.25]]); assert.equal(long.rows.length, 4); assert.equal(long.rows[3].said.symbol, 'UNHEARD OF LTD'); assert.equal(long.about.whole, true);
  const odd = await note([...TRADES, ['?', 'STRANGE', 'INE999A01011', 3, 390.25]]); assert.equal(odd.rows.length, 3); assert.equal(odd.about.bad.length, 1); assert.match(odd.about.bad[0], /STRANGE/); assert.equal(odd.about.charges, null);
});
test('the monthly statement lists every account and fund once, and names what it cannot read', async () => {
  const made = dematPages([{ broker: 'ZERODHA BROKING LIMITED', kind: 'CDSL', shares: [['INE009A01021', 'INFOSYS LIMITED', 120, 1520.5], ['INE467B01029', 'TATA CONSULTANCY SERVICES LTD', 5, 3900.25]] }, { broker: 'EXAMPLE BANK LIMITED', shares: [['INE009A01021', 'INFOSYS LIMITED', 1300, 1520.5]] }], [['INF123A01AB7', 'Example Flexi Cap Fund', '123456789', 2340.553, 41.2235, 88.1234], ['INF123A01AB7', 'Example Flexi Cap Fund', '987654321', 100, 40, 88.1234]], { extra: [['INE999A01011', 'PLEDGED THINGS LTD', '7.000', '33.00', '999.00']] });
  const found = await readStatement(makePdf(made.pages, 'ABCDE1234F'), 'ABCDE1234F'); assert.equal(found.demat, true); assert.equal(found.asOf, '2026-11-30');
  assert.deepEqual(found.rows.map(row => [row.broker, row.isin, row.much, row.paid]), [['Zerodha', 'INE009A01021', '120', ''], ['Zerodha', 'INE467B01029', '5', ''], ['Example Bank', 'INE009A01021', '1300', ''], ['Fund folios', 'INF123A01AB7', '2340.553', '96485.79'], ['Fund folios', 'INF123A01AB7', '100', '4000']]);
  assert.deepEqual(found.unsure, [{ isin: 'INE999A01011', name: 'PLEDGED THINGS LTD Equity' }].map(item => ({ ...item, name: found.unsure[0].name }))); assert.equal(found.total.read, made.sum); assert.equal(found.total.printed, made.sum); assert.ok(!/ABCDE1234F|invented|10000001|123456789/i.test(JSON.stringify(found)));
});
test('same-account duplicates count once and other accounts produce a warning', async t => {
  const { app, ask } = await program(t, { pull: false }), made = await note(TRADES, { day: '21/12/2026' }), text = JSON.stringify(made), open = (name, content, account) => ask('/portfolio/open', { name, text: content, account });
  const first = await open('note.pdf', text, 'Zerodha'); assert.equal(first.what, 'note'); assert.equal(first.count, 2, 'two fills of one day are one row'); assert.equal(first.contract.whole, true); await ask('/portfolio/import', { id: first.id, account: 'Zerodha' }); assert.equal(app.portfolio.trades().length, 2);
  assert.equal((await open('note.pdf', text, 'Zerodha')).fresh, 0); const csv = 'symbol,isin,trade_date,trade_type,quantity,price\nINFY,INE009A01021,2026-12-21,buy,10,1520.5\nINFY,INE009A01021,2026-12-21,buy,5,1521\nTCS,INE467B01029,2026-12-21,sell,3,3900.25\nTCS,INE467B01029,2026-12-21,buy,3,3900.25\n';
  const second = await open('tradebook.csv', csv, 'Main'); assert.deepEqual([second.count, second.fresh, second.twins, second.similarAccounts], [3, 3, [], ['Zerodha']]); const all = await ask('/portfolio/preview', { id: second.id, account: 'Main', again: true }); assert.equal(all.fresh, 3);
  // Typed by hand first, without its costs, and the note comes later.
  const { key } = app.portfolio.trades().find(row => row.kind === 'sell'); await ask('/trades', { kind: 'buy', key, qty: 20, price: 3500, day: 20261201, account: 'Main' });
  await ask('/trades', { kind: 'sell', key, qty: 1, price: 3950, day: 20261221, account: 'Main' }); const late = await open('late.pdf', JSON.stringify(await note([['S', 'TCS', 'INE467B01029', 1, 3950], ['S', 'TCS', 'INE467B01029', 1, 3950]], { day: '21/12/2026', number: 'CNT-26/27-7654321' })), 'Zerodha');
  assert.deepEqual([late.count, late.held], [1, 0], 'two equal fills are one sale of two, which is not the one typed by hand'); const single = await open('single.pdf', JSON.stringify(await note([['S', 'TCS', 'INE467B01029', 1, 3950]], { day: '21/12/2026', number: 'CNT-26/27-7654322' })), 'Zerodha'); assert.deepEqual([single.count, single.held, single.twins, single.similarAccounts], [1, 0, [], ['Main']]);
});
test('a file shared with the phone fills its inbox once, whatever kind of file brings the trade', async () => {
  const pdf = makePdf(notePages(TRADES).pages), read = (bytes, name = 'file') => readShared({ name, bytes: new Uint8Array(bytes) }), first = await read(pdf), csv = await read(Buffer.from('symbol,isin,trade_date,trade_type,quantity,price\nINFY,INE009A01021,24-12-2026,B,15,1520.6666667\nTCS,INE467B01029,24-12-2026,S,3,3900.25\n'), 'book ABCDE1234F 123456789012.csv');
  assert.deepEqual(first.rows.map(row => [row.act, row.name, row.isin, row.qty, row.day, row.account, row.by]), [['buy', 'INFY', 'INE009A01021', 15, '2026-12-24', 'Zerodha', 'file'], ['sell', 'TCS', 'INE467B01029', 3, '2026-12-24', 'Zerodha', 'file']]); assert.equal(csv.rows[1].id, first.rows[1].id); assert.equal(csv.rows[0].id, first.rows[0].id); assert.ok(!/ABCDE1234F|123456789012|nvented/.test(JSON.stringify([csv, first])));
  const kept = { rows: [], notes: {} }, storage = { load: async () => kept, putRows: async rows => { kept.rows.push(...rows); }, putNotes: async notes => { kept.notes = notes; } }, book = createBook({ storage, key: { client: () => null, ready: () => false } }); await book.ready;
  assert.equal(book.receive(first.rows), 2); assert.equal(book.receive(csv.rows), 0); assert.equal(book.get().waiting.length, 2); book.leave(first.rows[0]); assert.equal(book.get().waiting.length, 1); assert.equal(book.receive(first.rows), 0, 'what was left out stays out');
  for (const [text, pattern] of [['', /empty/], ['{"a":1}', /copy made by this app/], ['Symbol,Quantity,Average price\nINFY,3,5\n', /what you hold.*on your PC/], ['hello there', /No line with headings/]]) await assert.rejects(read(Buffer.from(text)), pattern); await assert.rejects(read(makePdf(dematPages([{ broker: 'X', shares: [['INE009A01021', 'INFOSYS LIMITED', 1, 5]] }]).pages)), /what you hold/);
});
test('the download has all it needs to open a PDF by itself, away from this project', t => {
  const root = path.resolve(import.meta.dirname, '../..'), folder = fs.mkdtempSync(path.join(os.tmpdir(), 'packed desk ')); t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  for (const file of programFiles()) { fs.mkdirSync(path.dirname(path.join(folder, file)), { recursive: true }); fs.copyFileSync(path.join(root, file), path.join(folder, file)); } fs.writeFileSync(path.join(folder, 'package.json'), '{"type":"module"}'); fs.writeFileSync(path.join(folder, 'note.pdf'), makePdf(notePages(TRADES).pages, 'ABCDE1234F'));
  fs.writeFileSync(path.join(folder, 'try.mjs'), "import fs from 'node:fs'; import { readShared } from './shared/files/toInbox.js'; console.log(JSON.stringify((await readShared({ name: 'note.pdf', bytes: new Uint8Array(fs.readFileSync('note.pdf')), password: 'ABCDE1234F' })).rows.map(row => [row.name, row.qty])));");
  assert.deepEqual(JSON.parse(execFileSync(process.execPath, ['try.mjs'], { cwd: folder, encoding: 'utf8' })), [['INFY', 15], ['TCS', 3]]);
});
