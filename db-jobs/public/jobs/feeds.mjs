/**
 * What public offices publish themselves: press releases, policy rates and inflation.
 * News outlets' own feeds are not read here. Mint and BusinessLine refuse this job (403), and that is respected.
 */
import readline from 'node:readline';
import { Readable } from 'node:stream';
import zlib from 'node:zlib';
import { packedOne } from './gdelt.mjs';
import { cleanTitle } from './words/headline.js';
import { INDIA } from './story.mjs';

const RBI = 'https://www.rbi.org.in/pressreleases_rss.xml';
const PIB = ['20', '6', '3'].map(place => `https://www.pib.gov.in/AllRelease.aspx?lang=1&reg=${place}`);
export const OFFICES = Object.freeze({ 'ministry of finance': 'Ministry of Finance', 'ministry of statistics and programme implementation': 'Ministry of Statistics and Programme Implementation' });

const pause = ms => new Promise(done => setTimeout(done, ms));
export async function getText(url, { fetchImpl = fetch, wait = pause, most = 3 * 1024 * 1024 } = {}) {
  for (let turn = 1; ; turn += 1) {
    try {
      const reply = await fetchImpl(url, { signal: AbortSignal.timeout(30_000), headers: { 'User-Agent': 'Market_DB news archive' } });
      if (!reply.ok) throw new Error('answered ' + reply.status);
      const text = await reply.text();
      if (text.length > most) throw new Error('sent too much');
      return text.replace(/^\uFEFF/, '');
    } catch (error) { if (turn >= 3) throw error; await wait(2_000 * turn); }
  }
}

const part = (block, name) => new RegExp(`<${name}(?:\\s[^>]*)?>([\\s\\S]*?)</${name}>`, 'i').exec(block)?.[1].replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, '$1').trim() ?? '';
/** A time without a zone is in India time. */
export const readTime = text => (/(?:GMT|UTC|Z|[+-]\d{2}:?\d{2})\s*$/.test(text) ? Date.parse(text) : Date.parse(text + ' UTC') - INDIA);
export function readFeed(xml) {
  if (!/<rss[\s>]/i.test(xml.slice(0, 600)) || /<!ENTITY/i.test(xml)) throw new Error('is not a feed');
  return [...xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)].map(([item]) => ({ title: cleanTitle(part(item, 'title')), url: cleanTitle(part(item, 'link')), at: readTime(part(item, 'pubDate')) })).filter(row => row.title && /^https?:/.test(row.url) && Number.isFinite(row.at));
}

const MONTHS = 'JanFebMarAprMayJunJulAugSepOctNovDec';
/** The Finance and Statistics ministries in the government's list of releases. */
export function readReleases(html) {
  const found = [];
  for (const block of html.split(/<h3[^>]*>/i).slice(1)) {
    const office = OFFICES[cleanTitle(block.slice(0, block.search(/<\/h3>/i))).toLowerCase().replace(/&/g, 'and')];
    if (!office) continue;
    for (const [, item] of block.matchAll(/<li[\s>]([\s\S]*?)<\/li>/gi)) {
      const id = /PressRele(?:se|ase)Detail\.aspx\?PRID=(\d{6,10})/i.exec(item)?.[1], day = /Posted on:\s*(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})/i.exec(cleanTitle(item));
      const title = cleanTitle(/<a[^>]*\btitle=(["'])([\s\S]*?)\1/i.exec(item)?.[2] || /<a[^>]*>([\s\S]*?)<\/a>/i.exec(item)?.[1]);
      const month = day ? MONTHS.indexOf(day[2][0].toUpperCase() + day[2].slice(1).toLowerCase()) / 3 + 1 : 0;
      if (id && title && Number.isInteger(month) && month > 0) found.push({ id: 'pib' + id, day: `${day[3]}-${String(month).padStart(2, '0')}-${day[1].padStart(2, '0')}`, office, title, url: `https://www.pib.gov.in/PressReleaseDetail.aspx?PRID=${id}&lang=1&reg=20` });
    }
  }
  if (!found.length) throw new Error('shows no release of the two ministries');
  return found;
}
/** These two ministries also announce drug and smuggling cases. */
const CASES = /\b(?:seiz(?:es?|ed|ures?)|smuggl\w*|narcotics?|heroin|cocaine|ganja|mephedrone|methamphetamine|contraband|drug (?:bust|haul|trafficking|syndicate))\b/i;
export const isRelease = row => !CASES.test(row.title);

const indiaDay = at => new Date(at + INDIA).toISOString().slice(0, 10);
export const rbiReleases = xml => readFeed(xml).map(({ title, url, at }) => ({ id: 'rbi' + (/prid=(\d+)/i.exec(url)?.[1] ?? ''), day: indiaDay(at), office: 'Reserve Bank of India', title, url: url.replace(/^http:/, 'https:') })).filter(row => /^rbi\d+$/.test(row.id));

/** Changes only: "day,area,rate". */
export function readPolicyRates(csv) {
  const [head, ...lines] = csv.trim().split(/\r?\n/).map(line => line.split(',')), at = name => head.indexOf(name), area = at('REF_AREA'), day = at('TIME_PERIOD'), value = at('OBS_VALUE');
  if ([area, day, value].includes(-1)) throw new Error('sent another table');
  const rows = lines.filter(line => /^[\d.-]+$/.test(line[value])).map(line => [line[day], line[area], Number(line[value])]).filter(row => Number.isFinite(row[2])).sort((a, b) => (a[1] + a[0] < b[1] + b[0] ? -1 : 1));
  return rows.filter((row, index) => index === 0 || rows[index - 1][1] !== row[1] || rows[index - 1][2] !== row[2]);
}
const AREAS = ['IN', 'US', 'XM', 'GB', 'JP', 'CN'], SINCE = '2016-01-01', BIS = 'https://stats.bis.org/api/v1/data/WS_CBPOL/', BIS_FILE = 'https://data.bis.org/static/bulk/WS_CBPOL_csv_flat.zip';
/** The same from the file BIS offers for download. Unpacked it is very large, so it is read line by line. */
export async function readRatesFile(bytes) {
  const { method, body } = packedOne(bytes), source = Readable.from([body]), text = method === 8 ? source.pipe(zlib.createInflateRaw()) : source, rows = []; let at = null;
  if (method === 8) source.on('error', error => text.destroy(error));
  for await (const line of readline.createInterface({ input: text, crlfDelay: Infinity })) {
    const cells = line.split(',', 12);
    if (!at) { at = ['FREQ', 'REF_AREA', 'TIME_PERIOD', 'OBS_VALUE'].map(name => cells.findIndex(cell => cell.replace(/^\uFEFF/, '').split(':')[0] === name)); if (at.includes(-1)) throw new Error('sent another table'); continue; }
    const [often, area, day, value] = at.map(index => String(cells[index] ?? '').split(':')[0]); if (often === 'D' && AREAS.includes(area) && /^\d{4}-\d\d-\d\d$/.test(day) && day >= SINCE) rows.push([area, day, value].join(','));
  }
  if (!rows.length) throw new Error('has no daily rates in its file'); return readPolicyRates(['REF_AREA,TIME_PERIOD,OBS_VALUE', ...rows].join('\n'));
}
export function readInflation(json) {
  const rows = JSON.parse(json)?.[1];
  if (!Array.isArray(rows)) throw new Error('sent another table');
  return rows.filter(row => typeof row.value === 'number').map(row => [row.date, row.countryiso3code, Math.round(row.value * 100) / 100]).sort((a, b) => (a[1] + a[0] < b[1] + b[0] ? -1 : 1));
}

/** Everything that answered, and a line for each source that didn't. */
export async function readOffices({ now = Date.now(), fetchImpl = fetch, wait, say = console.log } = {}) {
  const releases = [], tables = {}, failed = [];
  const ask = async (name, work) => { try { await work(); } catch (error) { failed.push(name); say(`${name}: ${String(error.message).slice(0, 160)}`); } };
  await Promise.all([
    ask('RBI', async () => { releases.push(...rbiReleases(await getText(RBI, { fetchImpl, wait }))); }),
    ask('PIB', async () => { let last; for (const url of PIB) { try { releases.push(...readReleases(await getText(url, { fetchImpl, wait }))); return; } catch (error) { last = error; } } throw last; }),
    ask('BIS', async () => { 
      try { tables.rates = readPolicyRates(await getText(`${BIS}D.${AREAS.join('+')}?startPeriod=${SINCE}&format=csv`, { fetchImpl, wait })); return; } catch (error) { say(`BIS: ${String(error.message).slice(0, 160)}. Reading its file instead`); }
      const reply = await fetchImpl(BIS_FILE, { signal: AbortSignal.timeout(60_000), headers: { 'User-Agent': 'Market_DB news archive' } }); if (!reply.ok) throw new Error('answered ' + reply.status);
      const bytes = Buffer.from(await reply.arrayBuffer()); if (bytes.length > 40 * 1024 * 1024) throw new Error('sent too much'); tables.rates = await readRatesFile(bytes);
    }),
    ask('World Bank', async () => { tables.inflation = readInflation(await getText('https://api.worldbank.org/v2/country/IND;USA;GBR;JPN;CHN;OMN/indicator/FP.CPI.TOTL.ZG?format=json&per_page=200&date=2010:' + new Date(now).getUTCFullYear(), { fetchImpl, wait })); }),
  ]);
  return { releases: releases.filter(isRelease), tables, failed };
}
