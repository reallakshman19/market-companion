/** The programs of Market_DB, with made-up headlines. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import zlib from 'node:zlib';
import { openBook, readCount } from '../public/jobs/book.mjs';
import { problemIn, checkFolder } from '../public/jobs/check.mjs';
import { collect, readDay } from '../public/jobs/collect.mjs';
import { rbiReleases, readOffices, readPolicyRates, readRatesFile, readReleases, readTime } from '../public/jobs/feeds.mjs';
import { readRows, unzipOne } from '../public/jobs/gdelt.mjs';
import { siteOf, wantedOutlet } from '../public/jobs/outlets.mjs';
import { makeStory, plainUrl, recordId } from '../public/jobs/story.mjs';
import { eventsOf, withoutOutlet } from '../public/jobs/words/headline.js';
import { COMPANIES, companiesIn, FUND_HOUSES, fundsIn } from '../public/jobs/words/match.js';
import { toneOf } from '../public/jobs/words/tone.js';

const NOON = Date.parse('2026-12-24T06:30:00Z');
const folder = t => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'archive-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; };
function zip(text, method = 8) {
  const body = Buffer.from(text), packed = method ? zlib.deflateRawSync(body) : body, name = Buffer.from('a.csv'), head = Buffer.alloc(30), entry = Buffer.alloc(46), end = Buffer.alloc(22);
  head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(name.length, 26);
  entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(method, 10); entry.writeUInt32LE(packed.length, 20); entry.writeUInt32LE(body.length, 24); entry.writeUInt16LE(name.length, 28);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt32LE(30 + name.length + packed.length, 16);
  return Buffer.concat([head, name, packed, entry, name, end]);
}
const gkg = (site, title, link, tone = -1.26) => ['id', '20261224', '1', site, link, ...Array(10).fill(''), `${tone},1,2`, ...Array(10).fill(''), `<PAGE_TITLE>${title}</PAGE_TITLE>`].join('\t');

test('a headline gets the same tone every time, and the sense counts', () => {
  const expected = { 'Sample shares surge 8% to record high': 3, 'Sample Bank net profit falls 12% in Q3': -2, 'Inflation eases to a six-month low': 1, 'RBI rate cut lifts banks': 1, 'Sample Ltd bags Rs 900 crore order': 3, 'Firm denies fraud': 0, 'Sample merges three units to cut red tape': 0, 'Loss narrows at Sample Ltd': 1, 'Sensex crashes as investors fear default': -3, 'Annual meeting on Monday': 0 };
  for (const [title, tone] of Object.entries(expected)) assert.equal(toneOf(title), tone, title);
});

test('companies are found by name, and longer names win', () => {
  assert.ok(COMPANIES.length > 600); assert.equal(new Set(COMPANIES.map(row => row.symbol)).size, COMPANIES.length); assert.ok(COMPANIES.every(row => row.group && row.name));
  const cases = { 'Union Bank of India raises funds': ['UNIONBANK'], 'Reserve Bank of India holds rates': [], 'SBI Life and SBI report results': ['SBILIFE', 'SBIN'], 'Tata Motors splits': ['TMPV', 'TMCV'], 'Dr Reddy’s gets approval': ['DRREDDY'], 'M&M sales rise': ['M&M'], 'Phase VI starts': [], 'BSE Sensex gains': [], 'BSE shares jump': ['BSE'], 'PERSISTENT SYSTEMS wins': ['PERSISTENT'], 'Persistent selling by funds': [], 'Zee Business picks': [], 'Titanic returns': [] };
  for (const [title, symbols] of Object.entries(cases)) assert.deepEqual(companiesIn(title), symbols, title);
  assert.equal(new Set(FUND_HOUSES.map(row => row.id)).size, FUND_HOUSES.length); assert.deepEqual(fundsIn('SBI MF and Parag Parikh trim stake'), ['sbi', 'parag-parikh']);
});

test('what happened to a company is told apart', () => {
  assert.deepEqual(eventsOf('Sample wins Rs 200 crore order'), ['order']); assert.deepEqual(eventsOf('Sample gets GST demand order of Rs 2 crore'), ['regulator']);
  assert.ok(eventsOf('CRISIL upgrades Sample outlook to positive').includes('rating')); assert.ok(eventsOf('Sample promoter pledges shares').includes('owners')); assert.ok(eventsOf('Sample CFO resigns').includes('management'));
});

test('a story keeps headline, link and nothing else, and other news stays out', () => {
  const story = makeStory({ title: 'Infosys shares fall 2% | Mint', url: 'http://www.livemint.com/market/infosys-1.html?utm_source=x#top', at: NOON, articleTone: -2.1 });
  assert.deepEqual(story, { id: recordId('https://www.livemint.com/market/infosys-1.html'), at: '2026-12-24T12:00+05:30', title: 'Infosys shares fall 2%', site: 'livemint.com', url: 'https://www.livemint.com/market/infosys-1.html', companies: ['INFY'], topics: ['markets'], tone: -1, article_tone: -2.1 });
  for (const [title, url] of [['Actor seen at Infosys campus with fans', 'https://www.thehindu.com/entertainment/actor-1'], ['Fog covers the city, trains late again', 'https://www.thehindu.com/news/cities/fog-1'], ['Sample Share Price, Sample Stock Price, Live BSE', 'https://www.moneycontrol.com/india/stockpricequote/x/y'], ['Infosys gains', 'ftp://x/y']]) assert.equal(makeStory({ title, url, at: NOON }), null, title);
  assert.equal(plainUrl('https://x.in/a?id=5&utm_medium=b'), 'https://x.in/a?id=5'); assert.equal(siteOf('https://news.webindia123.com/a'), 'webindia123.com');
  assert.equal(withoutOutlet('Crisis at 5 - what now'), 'Crisis at 5 - what now'); assert.equal(withoutOutlet('Rupee gains - The Hindu BusinessLine'), 'Rupee gains');
});

test('one odd headline is left out, so it never holds up the rest of the archive', t => {
  const good = { title: 'Infosys shares fall 2%', url: 'https://www.livemint.com/market/infosys-1.html', at: NOON };
  assert.ok(makeStory(good));
  for (const [why, change] of [
    ['a headline without an end', { title: 'Infosys shares fall ' + 'and fall again '.repeat(20) }], ['a mark of the page', { title: 'Infosys shares fall <b>2%</b> today' }],
    ['a mail address', { title: 'Infosys shares fall, write to someone@example.com' }], ['a mobile number', { title: 'Infosys shares fall, call 9876543210 now' }],
    ['a link without an end', { url: 'https://www.livemint.com/market/' + 'a'.repeat(600) }],
  ]) {
    const story = makeStory({ ...good, ...change });
    // Left out, or cleaned. Never kept in a form that the check refuses.
    if (story) assert.equal(problemIn('news/2026/2026-12-24.jsonl', JSON.stringify(story)), null, why);
  }
  assert.equal(makeStory({ ...good, title: 'Infosys \u0096 shares fall\u0081 2% again' }).title, 'Infosys – shares fall 2% again');
  assert.equal(makeStory({ ...good, title: 'Infosys shares fall, call 9876543210 now' }), null);
  // A part that was read by an older program goes through the same question.
  const root = folder(t), book = openBook(root), kept = makeStory(good);
  assert.equal(book.add([{ ...kept, id: recordId('https://www.livemint.com/x'), title: 'Infosys shares fall, call 9876543210 now' }, kept]), 1);
  book.write(); assert.deepEqual(checkFolder(root), []);
});

test('GDELT: the wanted outlets are read from the ZIP, and a damaged one is refused', () => {
  const text = [gkg('livemint.com', 'Rupee gains &amp; holds', 'https://www.livemint.com/a'), gkg('elsewhere.com', 'No', 'https://elsewhere.com/a'), 'broken\tline'].join('\n');
  for (const method of [0, 8]) assert.deepEqual(readRows(unzipOne(zip(text, method)), wantedOutlet, NOON).map(row => [row.site, row.articleTone]), [['livemint.com', -1.3]]);
  assert.throws(() => unzipOne(Buffer.from('nothing')), /not a ZIP/); assert.throws(() => unzipOne(zip(text), 10), /too large/);
});

test('a day is complete with 96 quarters, and only what is missing is read again', async () => {
  let asked = 0, broken = true;
  const fetchImpl = async url => { asked += 1; const at = /(\d{14})\.gkg/.exec(url)[1]; if (at === '20261223183000') return new Response('', { status: 404 }); if (broken && at === '20261224000000') return new Response('', { status: 500 }); return new Response(zip(gkg('livemint.com', `Rupee gains in part ${at}`, `https://www.livemint.com/market/${at}`))); };
  const wait = async () => {}, first = await readDay('2026-12-24', null, { now: Date.parse('2026-12-24T12:00:00Z'), fetchImpl, wait });
  assert.equal(first.entry.until, '17:00'); assert.deepEqual([first.entry.missing, first.entry.absent], [['05:30'], ['00:00']]); assert.equal(first.stories.length, readCount(first.entry));
  broken = false; asked = 0; const next = await readDay('2026-12-24', first.entry, { now: Date.parse('2026-12-25T12:00:00Z'), fetchImpl, wait });
  assert.equal(asked, 28); assert.deepEqual([next.entry.until, next.entry.missing, next.entry.absent, readCount(next.entry)], ['23:45', [], ['00:00'], 95]);
  assert.equal((await readDay('2026-12-24', next.entry, { now: Date.parse('2026-12-26T12:00:00Z'), fetchImpl, wait })).stories.length, 0); assert.equal(asked, 28);
});

test('official releases, rates and times are read, and other ministries left out', () => {
  const html = `<h3>Ministry of Finance</h3><ul><li><a title='Sample &amp; budget release' href='/PressReleaseDetail.aspx?PRID=2350001&lang=1'>x</a><span>Posted on: 22 Dec 2026</span></li></ul><h3>Ministry of Textiles</h3><li><a title='No' href='/PressReleaseDetail.aspx?PRID=2350003'>x</a>Posted on: 22 Dec 2026</li>`;
  assert.deepEqual(readReleases(html), [{ id: 'pib2350001', day: '2026-12-22', office: 'Ministry of Finance', title: 'Sample & budget release', url: 'https://www.pib.gov.in/PressReleaseDetail.aspx?PRID=2350001&lang=1&reg=20' }]); assert.throws(() => readReleases('<p>'), /no release/);
  assert.deepEqual(rbiReleases('<rss version="2.0"><channel><item><title>Sample release</title><link>http://www.rbi.org.in/scripts/BS_PressReleaseDisplay.aspx?prid=64250</link><pubDate>Fri, 25 Dec 2026 01:00:00</pubDate></item></channel></rss>').map(row => [row.id, row.day, row.url.slice(0, 8)]), [['rbi64250', '2026-12-25', 'https://']]);
  assert.equal(readTime('Fri, 25 Dec 2026 05:30:00'), Date.parse('2026-12-25T00:00:00Z')); assert.equal(readTime('Fri, 25 Dec 2026 05:30:00 +0530'), Date.parse('2026-12-25T00:00:00Z'));
  assert.deepEqual(readPolicyRates('FREQ,REF_AREA,TIME_PERIOD,OBS_VALUE\nD,IN,2026-01-02,6\nD,IN,2026-01-01,6\nD,IN,2026-01-03,5.75\nD,IN,2026-01-04,NaN\n'), [['2026-01-01', 'IN', 6], ['2026-01-03', 'IN', 5.75]]);
});

test('policy rates come from the file of BIS when its service is down', async () => {
  const file = 'STRUCTURE,FREQ:Frequency,REF_AREA:Reference area,TIME_PERIOD:Time period or range,OBS_VALUE:Observation Value,TITLE:Title\nx,D: Daily,IN: India,2026-01-01,6,"a, b"\nx,D: Daily,IN: India,2026-01-02,5.75,t\nx,M: Monthly,IN: India,2026-01,9,t\nx,D: Daily,IN: India,2015-12-31,8,t\nx,D: Daily,BR: Brazil,2026-01-01,15,t\nx,D: Daily,US: United States,2026-01-02,NaN,t\nx,D: Daily,US: United States,2026-01-03,4,t\n', rates = [['2026-01-01', 'IN', 6], ['2026-01-02', 'IN', 5.75], ['2026-01-03', 'US', 4]];
  for (const method of [0, 8]) assert.deepEqual(await readRatesFile(zip(file, method)), rates); await assert.rejects(readRatesFile(zip('a,b\n1,2\n')), /another table/);
  const asked = [], fetchImpl = async url => { asked.push(url); return url.startsWith('https://data.bis.org/') ? new Response(zip(file)) : new Response('', { status: 503 }); }, told = await readOffices({ fetchImpl, wait: async () => {}, say: () => {} });
  assert.deepEqual(told.tables.rates, rates); assert.ok(!told.failed.includes('BIS')); assert.equal(asked.filter(url => url.includes('stats.bis.org')).length, 3);
  const ready = []; await readOffices({ fetchImpl: async url => { ready.push(url); return url.includes('stats.bis.org') ? new Response('REF_AREA,TIME_PERIOD,OBS_VALUE\nIN,2026-01-01,6\n') : new Response('', { status: 503 }); }, wait: async () => {}, say: () => {} }); assert.ok(!ready.some(url => url.startsWith('https://data.bis.org/')), 'the large file is only read when it is needed');
});

test('a whole run: files are written once, checked, and a second run changes nothing', async t => {
  const root = folder(t), fetchImpl = async url => { const at = /(\d{14})\.gkg/.exec(url)?.[1]; return at ? new Response(zip(gkg('livemint.com', `Infosys wins order number ${at}`, `https://www.livemint.com/companies/${at}`))) : new Response('', { status: 503 }); };
  const quiet = { fetchImpl, wait: async () => {}, say: () => {}, now: Date.parse('2026-12-24T12:00:00Z'), days: 2 };
  fs.writeFileSync(path.join(root, 'README.md'), '# x\n'); const first = await collect(root, quiet); assert.equal(first.fresh, 96 + 69); assert.deepEqual(checkFolder(root), []);
  assert.match(fs.readFileSync(path.join(root, 'companies/INFY.md'), 'utf8'), /\| 2026-12 \| 165 \| 165 \| 0 \| 3\.00 \|/); assert.match(fs.readFileSync(path.join(root, 'mood/market.csv'), 'utf8'), /^2026-12-23,96,96,0,3\.00,-1\.30$/m); assert.match(fs.readFileSync(path.join(root, 'mood/sectors.csv'), 'utf8'), /^2026-12-24,IT,69/m);
  assert.ok(JSON.parse(fs.readFileSync(path.join(root, 'news/latest.json'), 'utf8')).items.length === 165); assert.ok(!fs.existsSync(path.join(root, 'official/policy-rates.csv')), 'a source that is down writes nothing');
  assert.deepEqual((await collect(root, quiet)).changed, []); assert.equal(openBook(root).days.get('2026-12-23').length, 96);
});

test('the self-check refuses what has no place in a public archive', () => {
  const row = { id: 'n0123456789', at: '2026-12-24T12:00+05:30', title: 'A sample headline', site: 'livemint.com', url: 'https://www.livemint.com/a/b', tone: 0 }, name = 'news/2026/2026-12-24.jsonl', say = more => problemIn(name, JSON.stringify({ ...row, ...more }) + '\n');
  assert.equal(say({}), null);
  for (const more of [{ text: 'The whole article' }, { price: 100 }, { title: 'x'.repeat(300) }, { title: 'Write to someone@example.com now' }, { title: 'Call 9876543210 for tips' }, { url: 'http://a.in/12345678' }, { at: '2026-12-25T12:00+05:30' }, { tone: 9 }, { companies: [{}] }]) assert.ok(say(more), JSON.stringify(more));
  assert.ok(problemIn(name, JSON.stringify(row) + '\n' + JSON.stringify(row))); for (const other of ['prices.csv', 'news/a.txt', 'portfolio/me.json', 'companies/../x.md']) assert.ok(problemIn(other, ''), other);
});
