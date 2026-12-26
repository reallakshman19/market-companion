/** The new book: things held without a date or a price, deposits and loans, lists and Excel files. Made-up figures only. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import zlib from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { kindOf, readAmount, readOwnList, readOwnRow } from '../../shared/book/ownList.js';
import { worthOn } from '../../shared/book/terms.js';
import { monthsBetween, monthsLater, rangeOf, readWhen, sayWhen } from '../../shared/book/when.js';
import { readXlsx, toCsv } from '../../shared/files/xlsx.js';
import { readFile } from '../server/calc/importFile.mjs';
import { replay, worth } from '../../shared/book/ledger.js';
import { partTax } from '../server/calc/tax.mjs';
import { apart } from '../server/ownList.mjs';
import { createStore } from '../server/store.mjs';
import { zip } from '../../checks/pack_desk.mjs';
import { program } from './program.mjs';

const near = (value, wanted, off = 1e-6) => assert.ok(Math.abs(value - wanted) <= off, `${value} is not ${wanted}`);
const INFY = 'NSE_EQ|INE009A01021';
const row = (kind, day, qty, price = null, more = {}) => ({ id: `${kind}${day}${more.bought ?? ''}`, account: 'Main', key: 'NSE_EQ|X', asset: 'share', name: 'X', kind, day, qty, price, charges: 0, ...more });

test('dates that are only partly known', () => {
  assert.deepEqual(['2019', '2019-6', 'Jun 2019', "Jun '19", '06/2019', '14 Jun 2019', '14/06/2019', '2019-06-14', '20190614', '', '-', '2019-13', '31 Feb 2020', 'last summer'].map(text => readWhen(text)), ['2019', '2019-06', '2019-06', '2019-06', '2019-06', '2019-06-14', '2019-06-14', '2019-06-14', '2019-06-14', '', '', null, null, null]);
  assert.deepEqual(rangeOf('2019'), { level: 'year', from: 20190101, to: 20191231 }); assert.deepEqual(rangeOf('2020-02'), { level: 'month', from: 20200201, to: 20200229 }); assert.equal(rangeOf('').level, 'none');
  assert.deepEqual(['2019', '2019-06', '2019-06-04', ''].map(sayWhen), ['2019', 'Jun 2019', '4 Jun 2019', '']); assert.equal(monthsLater(20240131, 1), 20240229); assert.equal(monthsBetween(20240131, 20240228), 0); assert.equal(monthsBetween(20240115, 20250114), 11);
});
test('interest: deposits, monthly money, loans, and what has ended', () => {
  const lot = (terms, qty, more = {}) => ({ qty, asOf: 20250101, from: null, to: null, terms: { rate: 0, ...terms }, ...more }), bought = { from: 20240101, to: 20240101 };
  near(worthOn(lot({ kind: 'deposit', rate: 8 }, 1000, bought), 20241231), 1000 * 1.02 ** 4, 0.01); near(worthOn(lot({ kind: 'deposit', rate: 8, end: '2024-12-31' }, 1000, bought), 20261231), 1000 * 1.02 ** 4, 0.01);
  near(worthOn(lot({ kind: 'deposit', rate: 8, pays: true }, 1000, bought), 20261231), 1000); near(worthOn(lot({ kind: 'lent', rate: 10 }, 1000), 20260101), 1100, 1e-6); near(worthOn(lot({ kind: 'ppf', rate: 7 }, 1000, bought), 20260101), 1070, 1e-6);
  near(worthOn(lot({ kind: 'recurring', rate: 0, monthly: 100 }, 1000), 20250401), 1300); near(worthOn(lot({ kind: 'deposit', rate: 8 }, 1000), 20250101), 1000);
  // Twelve payments that exactly clear a loan at 1% a month.
  const pay = 1000 * 0.01 / (1 - 1.01 ** -12); near(worthOn(lot({ kind: 'loan', rate: 12, monthly: pay }, 1000), 20260101), 0, 1e-6); near(worthOn(lot({ kind: 'loan', rate: 12, monthly: pay }, 1000), 20250201), 1010 - pay, 1e-6); near(worthOn(lot({ kind: 'loan', rate: 9 }, 500), 20270101), 500);
});
test('a list says what was held on a day, and trades that explain it don\'t count twice', () => {
  const [bare] = replay([row('hold', 20260101, 100)]).holdings; assert.deepEqual([bare.qty, bare.cost, bare.lots[0].cost, bare.lots[0].day, bare.flows.length], [100, 0, null, null, 0]);
  // 40 of the 100 are explained by a trade. The rest is older.
  const { holdings: [mixed], sales } = replay([row('buy', 20250601, 40, 10), row('hold', 20260101, 100, 8, { bought: '2019' }), row('sell', 20260201, 70, 20)]); near(mixed.qty, 30); near(mixed.cost, 300); near(sales[0].cost, 60 * 8 + 10 * 10); assert.deepEqual(sales[0].parts.map(part => part.bought), [null, 20250601]);
  const later = replay([row('buy', 20190301, 60, 8), row('buy', 20250601, 40, 10), row('hold', 20260101, 100, 8, { bought: '2019' })]).holdings[0]; near(later.qty, 100); assert.ok(later.lots.every(lot => lot.day), 'the full trades replace the list');
  const two = replay([row('hold', 20260101, 50, 1, { bought: '2021' }), row('hold', 20260101, 70, 2, { bought: '2019' })]).holdings[0]; near(two.qty, 120); assert.deepEqual(two.lots.map(lot => lot.from), [20190101, 20210101]);
  const less = replay([row('buy', 20250601, 40, 10), row('hold', 20260101, 30)]); near(less.holdings[0].qty, 40); assert.match(less.problems[0].text, /has 30, but the trades before it give 40/);
  // A sale without its purchase leaves a gap. The list closes it.
  const closed = replay([row('sell', 20250601, 5, 10), row('hold', 20260101, 30)]); assert.equal(closed.holdings[0].broken, false); near(closed.holdings[0].qty, 30); assert.equal(closed.problems.length, 1);
  // A split after the day of the list counts, one before it doesn't, because the list was made after it.
  near(replay([row('split', 20250101, 2), row('hold', 20250601, 100), row('split', 20260101, 5)]).holdings[0].qty, 500);
  const part = replay([row('hold', 20260101, 10), row('buy', 20260102, 10, 5), row('sell', 20260103, 15, 6)]); assert.equal(part.sales[0].gain, null); near(part.holdings[0].realized, 5 * 6 - 5 * 5);
});
test('the past of a list starts on its day, or on the day of purchase when that is known', () => {
  const days = [20250101, 20250102, 20250103, 20250106], on = () => ({ on: day => ({ 20250101: 10, 20250102: 20, 20250103: 20, 20250106: 30 })[day] });
  const vague = worth([row('hold', 20250102, 5, 1)], days, on); assert.deepEqual(vague.map(item => item.value), [0, 100, 100, 150]); near(vague.at(-1).level, 1.5);
  const exact = worth([row('hold', 20250103, 5, 10, { bought: '2025-01-01' })], days, on); assert.deepEqual(exact.map(item => item.value), [50, 100, 100, 150]); near(exact.at(-1).level, 3);
});
test('tax counts a purchase whose year is known only when every day in it gives the same answer', () => {
  assert.equal(partTax('equity', { bought: null, from: 20190101, to: 20191231 }, 20260101).long, true); assert.equal(partTax('equity', { bought: null, from: 20250101, to: 20251231 }, 20260601), null); assert.equal(partTax('equity', { bought: null, from: null, to: null }, 20260601), null); assert.equal(partTax('coin', { bought: null, from: null, to: null }, 20260601).rate, 30);
});
test('what people write: amounts, kinds and columns', () => {
  assert.deepEqual(['1,62,000', '₹5 lakh', '2.5 cr', 'Rs. 900', '-'].map(text => readAmount(text)?.value ?? null), [162000, 500000, 25000000, 900, null]); assert.deepEqual([readAmount('24 g').value, readAmount('24 g').grams, readAmount('1 kg').value, readAmount('2 sovereigns').value], [24, true, 1000, 16]); assert.equal(readAmount('USD 5,000').currency, 'USD');
  assert.deepEqual(['SBI deposit', 'home loan', 'Money lent to a friend', 'PPF', 'Gold ring', 'Nippon Gold ETF', 'my flat', 'US share', 'Infosys'].map(kindOf), ['deposit', 'loan', 'lent', 'ppf', 'gold', 'etf', 'property', 'abroad', null]);
  const pasted = readOwnList('WHAT\tHOW MUCH\tKind\tPaid\nInfosys\t120\tshare\t1,62,000\nTotal\t\t\t'); assert.deepEqual(pasted.rows, [{ what: 'Infosys', much: '120', kind: 'share', paid: '1,62,000' }]);
  assert.deepEqual(readOwnList('Infosys\t120\nTCS\t5').rows.map(item => [item.what, item.much]), [['Infosys', '120'], ['TCS', '5']]);
  const broker = readOwnList('Client,AB1\nSymbol,ISIN,Sector,Quantity Available,Average Price,Previous Closing Price\nINFY,INE009A01021,IT,10,1500.5,1600\n').rows; assert.deepEqual([broker[0].what, broker[0].isin, broker[0].much, broker[0].each], ['INFY', 'INE009A01021', '10', '1500.5']); assert.equal(readOwnRow(broker[0], 20261226).paid, 15005);
  assert.equal(readOwnList('symbol,trade_date,trade_type,quantity\nINFY,2026-01-01,buy,1').trades, true); assert.throws(() => readFile('h.csv', 'Symbol,ISIN,Quantity,Average Price\nINFY,INE009A01021,10,1500'), /what you own/);
  const terms = text => readOwnRow({ what: 'SBI', much: '5,00,000', kind: text, bought: 'Mar 2024' }, 20261226).terms;
  assert.deepEqual(terms('deposit, 7.1%, until Mar 2027'), { kind: 'deposit', rate: 7.1, end: '2027-03' }); assert.deepEqual(terms('fd 7% 36 months'), { kind: 'deposit', rate: 7, end: '2027-03' }); assert.deepEqual(terms('home loan 8.4%, 25,000 a month'), { kind: 'loan', rate: 8.4, monthly: 25000 }); assert.equal(terms('loan 9%, EMI 1,200').monthly, 1200);
  assert.match(readOwnRow({ what: 'X', much: 'many' }, 20261226).why, /as a quantity/); assert.match(readOwnRow({ what: 'X', much: '1', bought: '2027' }, 20261226).why, /after the day/); assert.equal(apart('relianse', 'reliance'), 1);
});

/** The smallest file Excel would open, with shared texts, dates in two styles and a gap between cells. */
export function madeUpExcel() {
  const texts = ['What', 'How much', 'Paid', 'Bought', 'Infosys &amp; sons', 'x'], sheet = `<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row><row r="2"><c r="A2" t="s"><v>4</v></c><c r="B2"><v>120</v></c><c r="D2" s="1"><v>43630</v></c></row><row r="3"/><row r="4"><c r="A4" t="inlineStr"><is><t>TCS</t></is></c><c r="B4"><v>5.1000000000000005</v></c><c r="C4" t="str"><v>1,000</v></c><c r="D4" s="2"><v>45352</v></c></row></sheetData></worksheet>`;
  return zip([['xl/workbook.xml', '<workbook/>'], ['xl/styles.xml', '<styleSheet><numFmts count="1"><numFmt numFmtId="164" formatCode="mmm\\-yy"/></numFmts><cellXfs count="3"><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="164"/></cellXfs></styleSheet>'], ['xl/sharedStrings.xml', `<sst>${texts.map(text => `<si><t>${text}</t></si>`).join('')}</sst>`], ['xl/worksheets/sheet1.xml', sheet]].map(([name, text]) => [name, Buffer.from(text)]));
}
test('Excel files: texts, numbers, dates and empty cells', async () => {
  assert.deepEqual(await readXlsx(madeUpExcel()), [['What', 'How much', 'Paid', 'Bought'], ['Infosys & sons', '120', '', '2019-06-14'], ['TCS', '5.1', '1,000', '2024-03']]);
  assert.equal(toCsv([['a', '1,0', 'b"c']]), 'a,"1,0","b""c"'); assert.deepEqual(await readXlsx(Buffer.from('<html><table><tr><th>Name</th><th>Qty</th></tr><tr><td>A&nbsp;B</td><td>1</td></tr></table>')), [['Name', 'Qty'], ['A B', '1']]);
  await assert.rejects(readXlsx(Buffer.from([0xd0, 0xcf, 0x11])), /old Excel file/); await assert.rejects(readXlsx(Buffer.from('PK nothing here at all, really nothing')), /damaged/); assert.ok(zlib);
});

test('a list with only names and quantities goes in, says what is missing, and comes out again', async t => {
  const { app, ask } = await program(t), list = [{ what: 'Infosys', much: '120', kind: 'share', paid: '1,62,000', bought: '2019', broker: 'Zerodha' }, { what: 'INFY', much: '10', broker: 'Groww' }, { what: 'SBI deposit', much: '5,00,000', kind: 'deposit, 7.1%, until Mar 2027', bought: 'Mar 2024', broker: 'SBI' }, { what: 'Gold ring', much: '24 g', kind: 'gold, 22K' }, { what: 'Flat', kind: 'property', worth: '50 lakh', paid: '30 lakh' }, { what: 'Home loan', much: '6,10,000', kind: 'loan 8.4%, 25,000 a month' }, { what: 'Relianse', much: '50', paid: '60,000' }, { what: 'Something odd', much: '3' }];
  const seen = await ask('/portfolio/own', { rows: list }); assert.deepEqual(seen.rows.map(item => item.state), ['ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ask', 'ask'], JSON.stringify(seen.rows)); assert.equal(seen.ready, 6); assert.equal(app.portfolio.trades().length, 0, 'looking keeps nothing');
  assert.deepEqual(seen.rows.slice(0, 6).map(item => item.text), ['OK, only the year', 'OK, gain unknown', 'OK, ends Mar 2027', 'OK, gain unknown', 'OK, date unknown', 'OK']); assert.ok(seen.rows[6].options.some(item => item.name.startsWith('RELIANCE')));
  const kept = await ask('/portfolio/own', { rows: list, keep: true }); assert.equal(kept.rows, 6); assert.deepEqual(kept.taken.slice(5), [true, false, false]);
  const all = await ask('/portfolio'), of = name => all.holdings.find(item => item.symbol === name), infy = of('INFY'); assert.equal(infy.qty, 130); assert.deepEqual([infy.paid, infy.gain, infy.xirr], [null, null, null]); assert.ok(infy.value > 0); assert.equal(infy.gaps.paid, true);
  const own = (await ask('/portfolio?account=Zerodha')).holdings[0]; assert.equal(own.paid, 162000); assert.equal(own.since, '2019'); assert.deepEqual(own.gaps, { day: 'year' }); assert.equal(own.xirr, null);
  const fd = of('SBI deposit'); assert.ok(fd.value > 500000 && fd.value < 650000); assert.equal(fd.paid, 500000); assert.equal(fd.mix, 'Deposits'); assert.equal(of('Flat').value, 5000000); assert.equal(of('Flat').mix, 'Property');
  assert.equal(all.loans.length, 1); assert.equal(all.loans[0].owed, 610000); near(all.totals.net, all.totals.value - 610000); assert.ok(!all.holdings.some(item => item.key.startsWith('LOAN'))); assert.ok(!all.mix.some(item => item.name === 'Loans'));
  const again = await ask('/portfolio/own', { rows: list.slice(0, 6) }); assert.ok(again.rows.every(item => item.state === 'here'), JSON.stringify(again.rows)); assert.equal(again.ready, 0);
  const more = await ask('/portfolio/own', { rows: [{ what: 'Infosys', much: '150', broker: 'Zerodha' }, { what: 'Gold ring', much: '4 g', kind: 'gold 22k' }] }); assert.match(more.rows[0].text, /adds 30 to the 120/); assert.equal(more.rows[1].state, 'bad');
  const tax = await ask('/portfolio/tax'); assert.ok(tax.open.some(lot => lot.symbol === 'INFY' && lot.long && lot.about === '2019' && lot.bought === null)); assert.ok(tax.unknown.includes('INFY'));
  assert.equal((await ask('/portfolio/try', { key: INFY, qty: 5, account: 'Groww' })).tax, null); assert.ok((await ask('/portfolio/try', { key: INFY, qty: 5, account: 'Zerodha' })).tax >= 0);
  const past = await ask('/portfolio/returns'); assert.ok(past.undated >= 2); assert.ok(past.line.at(-1).value > 0);
  // A trade up to the day of the list is part of it already, and the answer says so.
  const today = app.clock.today(), added = await ask('/trades', { kind: 'buy', key: INFY, day: today, qty: 5, price: 1500, account: 'Zerodha' }); assert.ok(added.inList); assert.equal((await ask('/portfolio?account=Zerodha')).holdings[0].qty, 120);
  await ask('/trades/remove', { ids: [added.id] }); const [batch] = await ask('/portfolio/imports'); await ask('/portfolio/imports/' + batch.id, {}, 'DELETE'); assert.equal((await ask('/portfolio')).count, 0); assert.equal(app.store.docs('holding').length, 0);
});
test('a company on NSE and BSE is one company, and the page\'s own headings are read from a file', async t => {
  const { app, ask } = await program(t), nse = app.symbols.shares().find(row => row.symbol === 'INFY'), say = async what => (await ask('/portfolio/own', { rows: [{ what, much: '1', kind: 'share' }] })).rows[0];
  const columns = app.store.all('SELECT * FROM instruments WHERE key=?', nse.key)[0], put = row => { const all = { ...columns, ...row }, names = Object.keys(all); app.store.run(`INSERT INTO instruments(${names.join(',')}) VALUES(${names.map(() => '?').join(',')})`, ...Object.values(all)); };
  put({ key: nse.key.replace('NSE_EQ', 'BSE_EQ'), name: 'INFOSYS LTD.' }); put({ key: 'NSE_EQ|INE000X01019', symbol: 'HCL-INSYS', name: 'HCL INFOSYSTEMS LTD' }); app.symbols.load();
  const one = await say('Infosys Limited'); assert.equal(one.state, 'ok', JSON.stringify(one)); assert.equal((await say('Infosys')).state, 'ok'); assert.equal(app.portfolio.mean({ name: 'Infosys Limited', kind: 'share' }).key, nse.key, 'NSE goes first');
  assert.equal(readOwnList('What,How much,Kind,Paid in all,Bought,Broker\nInfosys,20,share,28000,2021,Trial').rows[0].paid, '28000');
});
test('a name that was asked about goes in once it is chosen, and foreign shares follow the rate', async t => {
  const { app, ask } = await program(t), pick = (await ask('/portfolio/own', { rows: [{ what: 'Relianse', much: '50' }] })).rows[0].options[0], result = await ask('/portfolio/own', { rows: [{ what: 'Relianse', much: '50', key: pick.key }, { what: 'Village club', much: '2', key: 'OWN|', worth: '1,000' }, { what: 'Acme Inc', much: '10', kind: 'US share', worth: 'USD 5,000' }], keep: true }); assert.equal(result.rows, 3);
  const all = await ask('/portfolio'); assert.ok(all.holdings.some(item => item.symbol === 'RELIANCE' && item.qty === 50)); assert.equal(all.holdings.find(item => item.symbol === 'Village club').price, 500); const usd = app.live.get('FX|USD/INR')?.ltp, acme = all.holdings.find(item => item.symbol === 'Acme Inc'); assert.equal(acme.mix, 'Overseas'); if (usd) near(acme.value, 5000 * usd, 0.01);
  await assert.rejects(ask('/portfolio/own', { rows: [{ what: 'Nothing' }], keep: true }), /No row is ready/); await assert.rejects(ask('/portfolio/own', { rows: [], asOf: '2030-01-01' }), /today or earlier/);
  assert.equal((await ask('/portfolio/own', { rows: [{ what: '<script>alert(1)</script>', much: '1', kind: 'property' }] })).rows[0].name.includes('<'), false);
});
test('columns chosen once are remembered for that layout', async t => {
  const { app, ask } = await program(t), text = 'Date,Side,Symbol,Quantity,Price,Fee,Other cost\n2026-02-03,buy,INFY,10,1500,1,7\n';
  const first = await ask('/portfolio/open', { name: 'a.csv', text }); assert.equal(first.rows[0].charges, 1); assert.equal(first.remembered, false);
  await ask('/portfolio/import', { id: first.id, map: { charges: 6 } });
  const second = await ask('/portfolio/open', { name: 'b.csv', text: text.replace('02-03', '02-04') }); assert.equal(second.remembered, true); assert.equal(second.rows[0].charges, 7); assert.equal(app.store.docs('layout').length, 0, 'this is no layout of a desk');
});
test('older data is copied before it changes its form', t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'book-')), file = path.join(home, 'market-b.sqlite'); t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  createStore(file).close(); const db = new DatabaseSync(file); db.exec("DROP TABLE archive; DROP TABLE announcements; DROP TABLE facts; DROP TABLE ranks; DROP TABLE contracts; DROP TABLE book_log; DROP INDEX trades_uid; ALTER TABLE trades DROP COLUMN uid; ALTER TABLE trades DROP COLUMN proof; ALTER TABLE trades DROP COLUMN bought; ALTER TABLE trades DROP COLUMN terms; PRAGMA user_version = 3; INSERT INTO trades (account,day,kind,asset,key,name,qty,price) VALUES ('Main',20260101,'buy','share','NSE_EQ|X','X',1,2)"); db.close();
  const store = createStore(file); assert.equal(store.get('SELECT bought FROM trades').bought, ''); store.close(); const copy = new DatabaseSync(path.join(home, 'backups/market-b-before-update-3.sqlite'), { readOnly: true }); assert.equal(copy.prepare('SELECT COUNT(*) AS n FROM trades').get().n, 1); copy.close();
});
