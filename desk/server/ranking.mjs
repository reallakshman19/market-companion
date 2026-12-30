/**
 * The ranking: gathers what is known about each company, and lets the owner's formula count it. Facts come from the tab Facts of
 * the sheet, or are typed here. Prices are closing prices, so the list stands still until the next close or the next fact.
 */
import { ALONE, isAlone, isLender, kindOf, NO_VIEW, reviewWords } from '../../shared/rank/lenders.js';
import { calculate, describeFacts } from '../../shared/rank/financial.js';
import { closeInfo, freezeRun, savedSide, snapshotOf } from './decisions.mjs';
import { ends, PART_NAMES, rank, rate, rateFund, readWeights, START_WEIGHTS, STORED } from '../../shared/rank/formula.js';
import { factName, factNumber, validDay, FIGURES, HAPPENINGS, pageOf, readFacts } from '../../shared/rank/facts.js';
import { lookUpWords, toLookUp } from '../../shared/rank/lookup.js';
import { newId } from '../../shared/vault/format.js';
import { dayNumber, dayText } from './clock.mjs';

const refuse = (message, status = 400) => { throw Object.assign(new Error(message), { status }); }, clean = (text, most) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, most);
const MONEY = new Set(['Banks', 'Finance']), NEWS_DAYS = 10, SOON = 60, IN_SHEET = 40, WORTH = 10;

export function createRanking({ store, clock, live, symbols, history, companies, portfolio, fundBook, archive, announcements, onChange = () => {}, log = () => {} }) {
  const weights = () => readWeights(store.doc('rank', 'weights') ?? {}), trusted = () => new Set(store.doc('rank', 'trusted')?.ids ?? []);
  // ---- facts ----
  const factRows = () => store.all('SELECT * FROM facts ORDER BY id').map(row => ({ ...JSON.parse(row.json), id: row.id, sent: Boolean(row.sent), of: row.isin ?? (row.code ? 'FUND|' + row.code : null) }));
  /** The company or fund a row means, as the ISIN or the fund's key. Null when that isn't clear. */
  function idOf({ name, isin }) {
    const code = clean(isin, 20).toUpperCase(), words = clean(name, 120), named = symbols.bySymbol(words.toUpperCase()), share = symbols.byIsin(code) ?? named;
    if (code && named?.isin && named.isin !== code) return null;
    if (share?.isin) return share.isin;
    const key = portfolio.mean({ name: words, isin: code || null, kind: null }).key, found = key && symbols.get(key); return key?.startsWith('FUND|') ? key : found?.isin ?? null;
  }
  const put = (row, sent) => { const of = idOf(row), code = of?.startsWith('FUND|') ? Number(of.slice(5)) : null; store.run('INSERT INTO facts VALUES (?,?,?,?,?) ON CONFLICT DO UPDATE SET isin=excluded.isin,code=excluded.code,json=excluded.json,sent=excluded.sent', row.id, code ? null : of, code, JSON.stringify(row), sent ? 1 : 0); };
  /** The rows of the sheet, as they are now. One that was taken out there goes here too. True when anything changed. */
  function takeFacts(rows) {
    const kept = new Map(factRows().map(({ sent, of, ...row }) => [row.id, { sent, of, text: JSON.stringify(row) }])), seen = new Set(); let changed = false;
    store.together(() => {
      rows.forEach(({ line, ...said }) => { const row = { ...said, id: clean(said.id, 60) || 'row ' + line }; if (seen.has(row.id)) row.id += ' (row ' + line + ')'; seen.add(row.id); const own = kept.get(row.id), { id, ...rest } = row; if (own?.sent && own.of && own.text === JSON.stringify({ ...rest, id })) return; if (!own || own.text !== JSON.stringify({ ...rest, id })) changed = true; put({ ...rest, id }, true); });
      for (const [id, own] of kept) if (own.sent && !seen.has(id)) { store.run('DELETE FROM facts WHERE id=?', id); changed = true; }
    });
    if (changed) later(); return changed;
  }
  function addFact(said) {
    const name = factName(said.field) ?? refuse('Choose a fact from the list'), page = pageOf(said.link) ?? refuse('Enter the address of the page that says so'), day = String(said.day ?? ''), figure = FIGURES[name], value = figure ? factNumber(said.value ?? '') : null;
    if (!/^\d{4}-\d\d-\d\d$/.test(day) || !validDay(day) || day > clock.today()) refuse('Enter the date of the fact'); if (figure && !Number.isFinite(value)) refuse('Enter the figure');
    if (figure && ALONE.has(figure[0]) && !isAlone(said.period)) refuse('Use the lender\'s own accounts, and write the period with the word standalone, such as Sep 2026, standalone');
    const of = idOf(said) ?? refuse('No company or fund has that name'), fund = of.startsWith('FUND|'), about = fund ? fundBook.asSymbol(of) : symbols.byIsin(of), row = { made: clock.today(), by: 'pc', name: about?.name ?? clean(said.name, 120), isin: about?.isin ?? '', field: name, value: figure ? value : 'yes', unit: figure?.[1] ?? '', period: clean(said.period, 40), points: figure ? '' : HAPPENINGS[name], link: page.href, day, id: newId('F', clock.now()) };
    const inputs = said.useInputs && Array.isArray(said.inputs) ? said.inputs.map(v => String(v ?? '').trim() ? Number(v) : null) : null;
    const derived = inputs && calculate(figure?.[0], inputs);
    if (inputs && (!Number.isFinite(derived) || Math.abs(derived - value) > 1e-8)) refuse('Check the calculation inputs or enter a direct value.');
    const currency = clean(said.currency, 3).toUpperCase();
    const revises = clean(said.revises, 80);
    if (revises && !factRows().some(r => r.id === revises && r.of === of && factName(r.field) === name)) refuse('Choose the original company and measure for a revision.');
    store.together(() => {
      put(row, false);
      store.putDoc('factOrigin', row.id, { inputs, currency, revises, captured: clock.now(), method: inputs ? 'Calculated' : 'Direct entry' });
    });
    later(); onChange(); return row;
  }
  function trust(id) { if (!store.get('SELECT 1 AS x FROM facts WHERE id=?', id)) refuse('That fact is gone', 404); store.putDoc('rank', 'trusted', { ids: [...trusted(), id].slice(-500) }); work.old = true; return { id }; }

  // ---- counting ----
  let current = null, running = null, again = null;
  function later() { work.old = true; clearTimeout(again); again = setTimeout(() => run('Facts changed').catch(error => log('Ranking: ' + error.message)), 4_000); again.unref?.(); }
  /** Lots that count as long-term within two months: selling a few weeks later can save tax. */
  function taxNotes() { const out = new Map(); for (const lot of portfolio.tax(null).open) if (!lot.long && lot.turns && lot.gain > 0 && lot.days <= SOON) { const own = out.get(lot.key) ?? { qty: 0, day: lot.turns }; own.qty += lot.qty; own.day = Math.max(own.day, lot.turns); out.set(lot.key, own); } return new Map([...out].map(([key, { qty, day }]) => [key, `${Number(qty.toFixed(3))} units turn long-term by ${dayText(day)}`])); }
  async function work(trigger) {
    const facts = new Map(), notes = [], today = clock.today(), rows = factRows(), okay = trusted(), said = weights();
    // A safety check before a bank can be a buy, and no view on insurers. Off until the owner says so, and then nothing counts differently.
    const sectors = store.doc('rank', 'sectors')?.on === true;
    const revisions = new Map(store.docs('factOrigin').filter(v => v.revises).map(v => [v.id, v]));
    for (const row of rows) {
      const revision = revisions.get(row.id);
      if (revision) { row.revisedAt = revision.captured; row.revises = revision.revises; }
      if (!row.of) { notes.push({ id: row.id, name: row.name, field: row.field, value: row.value, link: row.link, why: 'names no company or fund that is known here', waits: false }); continue; } (facts.get(row.of) ?? facts.set(row.of, []).get(row.of)).push(row); }
    const tones = archive.tones(), marks = announcements.marks(), groups = new Map(archive.companies.map(row => [row.symbol, row.group])), holdings = portfolio.overview(null).holdings, held = new Set(holdings.map(item => item.key)), shares = new Map();
    for (const share of [...archive.companies.map(row => symbols.bySymbol(row.symbol)), ...holdings.filter(item => item.asset === 'share').map(item => symbols.get(item.key)), ...[...facts.keys()].map(of => symbols.byIsin(of))]) if (share?.isin?.startsWith('INE') && share.segment === 'NSE_EQ') shares.set(share.key, share);
    const expected = clock.latestClose(), news = tones.days >= NEWS_DAYS, tax = taxNotes();
    const inputs = [...shares.values()].map(share => {
      const own = companies.figures(share.isin), stats = history.closedStats(share.key, expected), group = groups.get(share.symbol) ?? null, close = stats?.pc ?? null, read = readFacts(facts.get(share.isin) ?? [], { today, held: own ?? {}, trusted: okay }); notes.push(...read.notes.map(note => ({ ...note, name: share.name })));
      const x = { ...Object.fromEntries(Object.entries(read.figures).map(([field, { value }]) => [field, value])), ...Object.fromEntries(Object.entries(own ?? {}).filter(([, value]) => value !== null && value !== undefined)) };
      // Earnings a share stay the same between two reports, so P/E follows the close.
      if (own?.eps > 0 && close) x.pe = close / own.eps; if (own?.book > 0 && close) x.pb = close / own.book;
      const support = closeInfo(stats, expected, tones.bySymbol.get(share.symbol), news && Boolean(group), tones.byGroup.get(group), news && Boolean(group));
      const kind = sectors ? kindOf(share.symbol, group, own?.sector) : null;
      return { ...x, support, id: share.key, symbol: share.symbol, name: share.name, isin: share.isin, group: group ?? own?.sector ?? null, money: group ? MONEY.has(group) : /bank|financ|nbfc|insurance/i.test(own?.sector ?? ''), ...(kind && { kind, money: isLender(kind) }), ...(kind === 'bank' && read.pendingSafety && { pendingSafety: read.pendingSafety }), close, sma200: stats?.sma200, month6: stats?.month6, high52: stats?.high52, atr: stats?.atr, announced: marks ? marks.of(share.isin) : null, tone: news && group ? tones.bySymbol.get(share.symbol) ?? { count: 0, value: 0, rows: [] } : null, sectorTone: news && group ? tones.byGroup.get(group) ?? { count: 0, value: 0 } : null, web: read.web, facts: read.figures };
    });
    const recentlyChecked = new Set(rows.filter(r => FIGURES[factName(r.field)] && validDay(String(r.made).slice(0, 10)) &&
      Date.parse(today) - Date.parse(r.made.slice(0, 10)) < 30 * 86400000 && r.made.slice(0, 10) <= today).map(r => r.of));
    const by = new Map(inputs.map(x => [x.id, x])), list = rank(inputs, said).map(row => ({ ...row, name: by.get(row.id).name, isin: by.get(row.id).isin, group: by.get(row.id).group, recent: recentlyChecked.has(by.get(row.id).isin), support: by.get(row.id).support, preview: by.get(row.id).tone?.count === 0 ? rate({ ...by.get(row.id), tone: null }, said).data : row.data, wanted: row.noView ? { first: [], more: [], machine: [] } : toLookUp({ missing: row.missing, money: by.get(row.id).money, safety: row.safety, values: by.get(row.id) }, said), held: held.has(row.id), note: tax.get(row.id) ?? '' }));
    // Empty while the sectors are switched off, because no company has a kind then.
    for (const row of ends(list, held, said).review) row.review = reviewWords(row, said.sell);
    // Reports that disagree about a bank wait for the owner, who can confirm one of them.
    for (const row of list) for (const { field, values, ids } of (by.get(row.id).pendingSafety ?? []).filter(item => item.values && row.safety?.conflicts.includes(item.field))) for (const fact of rows.filter(each => ids.includes(each.id))) notes.push({ id: fact.id, name: row.name, field, value: fact.value, link: fact.link, why: `is one of ${values.length} figures for the same day, ${values.map(value => value + '%').join(' and ')}, and they fall on both sides of the limit. The bank is no buy until you confirm one`, waits: true });
    const funds = []; for (const item of holdings.filter(each => each.key.startsWith('FUND|'))) { if (funds.some(row => row.id === item.key)) continue; const about = fundBook.asSymbol(item.key), code = Number(item.key.slice(5)); if (!about) continue; const read = readFacts(facts.get(item.key) ?? [], { today, trusted: okay }), peers = about.plan ? await fundBook.table({ group: about.group, kind: about.fundKind, plan: about.plan, option: about.option }, 'roll3') : null, figures = fundBook.statsOf(code); notes.push(...read.notes.map(note => ({ ...note, name: about.symbol }))); const rated = rateFund({ roll3: figures?.roll3, roll3Low: figures?.roll3Low, fall: figures?.fall, place: peers?.rows.find(row => row.code === code)?.rank ?? null, peers: peers?.ranked ?? 0, cost: read.figures.cost?.value }, said); by.set(item.key, { facts: read.figures, web: read.web });
      funds.push({ navDay: figures?.day ? dayText(figures.day) : null, plan: about.plan, option: about.option, id: item.key, symbol: about.symbol, name: about.name, isin: about.isin, held: true, note: tax.get(item.key) ?? '', ...rated, wanted: toLookUp({ missing: rated.missing, fund: true }, said) }); }
    funds.sort((a, b) => Number(b.ranked) - Number(a.ranked) || b.total - a.total || (a.symbol < b.symbol ? -1 : 1)); const day = dayNumber(expected);
    const next = { day: dayText(day), at: clock.now(), weights: said, rows: list, funds, notes, inputs: by, newsDays: tones.days, announcedSince: marks?.since ?? null, figures: inputs.filter(x => { const own = companies.figures(x.isin); return own && [own.pe, own.roe, own.roce, own.sales3y].some(Number.isFinite); }).length };
    if (work.old) return next;
    store.together(() => {
      if (!store.doc('rankingHistory', 'latest')) {
        const legacy = store.all('SELECT * FROM ranks WHERE day=?', day);
        if (legacy.length) store.putDoc('rankLegacy', String(day), { rows: legacy, provenance: 'Unknown input times' });
      }
      next.run = freezeRun(store, next, trigger);
      next.at = store.doc('rankRun', next.run).at;
      store.run('DELETE FROM ranks WHERE day=?', day);
      for (const row of list) if (row.ranked) store.run('INSERT INTO ranks VALUES (?,?,?,?,?,?,?)', day, row.id, row.place, row.total, row.stored, row.web, row.data);
    });
    current = next;
    live.tell('ranking', {}); onChange(); return current;
  }
  /** One count at a time. What came in meanwhile is counted right after. */
  function run(trigger = 'Open') { running ??= (async () => { let result; do { work.old = false; result = await work(trigger); trigger = 'Inputs changed'; } while (work.old); return result; })().finally(() => { running = null; }); return running; }
  const now = async () => (current && !work.old && current.day === clock.latestClose() && store.doc('rankRun', current.run)?.known === clock.today() ? current : run()), short = ({ measures: _, ...row }) => {
    const input = current.inputs.get(row.id);
    const sources = Object.entries(input?.facts ?? {}).map(([field, fact]) => [row.symbol, fact.id,
      Object.keys(FIGURES).find(name => FIGURES[name][0] === field), fact.value, fact.unit, fact.day, fact.period, fact.link].join(' '));
    return { ...row, sources };
  };
  /** A version of the ranking as it was saved, or null when there is none of that name or it was altered. */
  function savedRun(run) { try { const saved = snapshotOf(store, run); return { ...saved, inputs: new Map(saved.inputs) }; } catch { return null; } }
  /** The facts that counted in a saved version. The rows in the tab Facts may say something else by now. */
  const evidenceOf = x => [...Object.entries(x?.facts ?? {}).map(([field, fact]) => ({ ...fact, field: Object.keys(FIGURES).find(name => FIGURES[name][0] === field) ?? field })), ...(x?.web ?? []).map(({ id, name, day }) => ({ id, field: name, value: 'yes', unit: '', period: '', day }))];
  return {
    invalidate() { current = null; work.old = true; },
    snapshot: run => snapshotOf(store, run),
    run: async (trigger) => { const { rows } = await run(typeof trigger === 'string' ? trigger : 'Scheduled'); return `${rows.filter(row => row.ranked).length} of ${rows.length} companies ranked`; }, takeFacts, addFact, trust, weights, stop() { clearTimeout(again); },
    /** True when a held bank or lender below the line is up for review instead of a sale, so that the rules for assistants say so. */
    reviews: () => store.doc('rank', 'sectors')?.on === true,
    unsent: () => factRows().filter(row => !row.sent).map(({ sent: _, of: __, ...row }) => row), sent(ids) { store.together(() => { for (const id of ids) store.run('UPDATE facts SET sent=1 WHERE id=?', id); }); },
    setWeights(said) { const next = readWeights(said); if (!STORED.some(part => next[part] > 0)) refuse('At least one part needs points'); store.putDoc('rank', 'weights', next); work.old = true; onChange(); return next; },
    async view() {
      const { inputs: _, rows, ...rest } = await now(), before = store.get('SELECT MAX(day) AS day FROM ranks WHERE day<?', dayNumber(rest.day))?.day ?? null, places = new Map(before ? store.all('SELECT id,place FROM ranks WHERE day=?', before).map(row => [row.id, row.place]) : []), { buy, sell, review } = ends(rows, new Set(rows.filter(row => row.held).map(row => row.id)), rest.weights);
      const versions = store.docs('rankRun').sort((a, b) => b.sequence - a.sequence);
      return { ...rest, versions, usual: START_WEIGHTS, parts: PART_NAMES, rows: rows.map(row => ({ ...short(row), was: places.get(row.id) ?? null })), funds: rest.funds.map(short), buy: buy.map(row => row.id), sell: sell.map(row => row.id), ...(review.length && { review: review.map(row => row.id) }), facts: Object.entries(FIGURES).map(([name, [, unit]]) => ({ name, unit })).concat(Object.entries(HAPPENINGS).map(([name, points]) => ({ name, points }))) };
    },
    /** Every measure of one company or fund, and the pages behind it. */
    async one(id) {
      const { rows, funds, inputs, day } = await now(), row = rows.find(each => each.id === id) ?? funds.find(each => each.id === id) ?? refuse('That one is not in the ranking', 404), x = inputs.get(id);
      const version = store.doc('rankRun', current.run);
      const last = store.docs('rankRun').filter(v => v.sequence < version.sequence).sort((a, b) => b.sequence - a.sequence)[0];
      let previous = null;
      if (last) {
        const prior = snapshotOf(store, last.run).rows.find(r => r.id === id);
        if (prior) previous = { day: last.day, run: last.run, total: prior.total, web: prior.web, parts: prior.parts, place: prior.place };
      }
      const reason = row.noView ? 'It gets ' + row.noView : !row.ranked ? 'Below evidence threshold ' + current.weights.ranked + '%' :
        version.buy.some(item => item.key === id) ? 'Eligible for the saved top group' :
        row.review ? (row.kind === 'lender' ? 'Held non-bank lender' : 'Held bank') + ' below the ' + version.floor + ' point line, so up for review and no sale' :
        version.sell.some(item => item.key === id) ? 'Held and below the review threshold' :
        row.total < version.floor ? 'Below the ' + version.floor + ' point threshold' : row.blocked ? 'Kept out of the top group by the safety check' : 'Outside the selected group by place';
      const research = describeFacts(factRows().filter(r => r.of === row.isin), x, key => store.doc('factOrigin', key));
      return { ...row, research, previous, reason, day, run: current.run, headlines: x?.tone?.rows ?? [], announcements: x?.announced?.rows ?? [], happened: x?.web ?? [], facts: Object.entries(x?.facts ?? {}).map(([field, fact]) => ({ name: Object.keys(FIGURES).find(name => FIGURES[name][0] === field), ...fact })) };
    },
    /** What the check of an answer may rely on: points, measures, facts, headlines and the owner's own holding. With `cited`, as they were saved with that version. */
    async known(name, asked, cited = null) {
      const latest = await now(), past = cited && cited !== current.run ? savedRun(cited) : null, { rows, funds, inputs, weights: said } = past ?? latest, of = idOf({ name, isin: '' }), id = of?.startsWith('FUND|') ? of : symbols.byIsin(of)?.key, row = rows.find(each => each.id === id), fund = row ? null : funds.find(each => each.id === id), own = row ?? fund; if (!own) return { known: false };
      const x = inputs.get(id), item = past ? [] : portfolio.overview(null).holdings.filter(each => each.key === id), total = portfolio.overview(null).totals.value, facts = factRows().filter(fact => fact.of === (x?.isin ?? id)), told = x?.tone?.rows ?? [], heard = x?.announced?.rows ?? [];
      // A cited run keeps its original decisions across policy changes.
      const info = past ?? store.doc('rankRun', current.run);
      const accepted = new Set([...Object.values(x?.facts ?? {}), ...(x?.web ?? [])].map(f => f.id));
      const evidence = past ? evidenceOf(x) : facts.filter(f => accepted.has(f.id));
      return { known: true, key: id, symbol: own.symbol, fund: Boolean(fund), ranked: own.ranked, held: own.held, place: own.place ?? null,
        reasons: [...own.good, ...own.bad, ...(own.review ? [own.review] : [])], run: info.run, knownOn: info.known, asked, evidence, eligible: fund ? null : savedSide(info, id),
        stored: row ? row.stored : null, total: own.total, webs: row ? [row.web] : [], sell: said.sell,
        ids: new Set([...accepted, ...told.map(story => story.id), ...heard.map(each => each.id).filter(Boolean)]),
        points: [own.total, own.data, ...Object.values(own.parts ?? {}), ...evidence.map(fact => HAPPENINGS[factName(fact.field)]).filter(Number.isFinite)],
        // Everything that is known, in words, so that a figure is only proved by a record about the same thing.
        texts: [...own.measures.map(each => each.words ?? ''), ...Object.entries(FIGURES).filter(([, [field]]) => Number.isFinite(x?.[field])).map(([name_, [short, unit]]) => `${name_.replace(/,.*/, '')} ${Number(x[short].toFixed(4))}${unit === '%' ? '%' : ''}`), `data there ${own.data}%`, own.note, ...evidence.map(fact => `${String(fact.field).replace(/,/g, '')} ${fact.value}${fact.unit === '%' ? '%' : ''} ${fact.period ?? ''}`),
          ...item.flatMap(each => [`you hold ${each.qty}`, `price ${each.price}`, `worth ${each.value}`, `paid ${each.paid}`, `gain ${each.gain}`, total > 0 && each.value !== null ? `share ${each.value / total * 100}%` : '', each.paid > 0 && each.gain !== null ? `gain ${each.gain / each.paid * 100}%` : '']).filter(words => !/null|undefined/.test(words)), ...told.map(story => story.title), ...heard.map(each => each.text)] };
    },
    /** The tab Ranking: the best, everything held, and why something held has no place. Null until it was counted. */
    sheetRows() {
      if (!current) return null; const line = row => ({ name: row.name, isin: row.isin ?? '', state: row.ranked ? 'ranked' : 'not ranked, too little data', place: row.place ?? '', total: row.total, data: row.data, held: row.held ? 'yes' : 'no', for: row.good.join('; '), against: row.bad.join('; '), why: [row.kind === 'lender' ? 'No proven lender safety check' : row.safety && 'Bank check: ' + row.safety.state, lookUpWords(row.wanted), 'Run ' + current.run].filter(Boolean).join(' · '), note: [row.review, row.note].filter(Boolean).join('. '), day: row.support ? row.support.closeDay ?? '' : row.navDay ?? '' });
      // The best of those that lack data come along, so that an assistant knows where looking up is worth most.
      const worth = new Set(current.rows.filter(row => !row.ranked && !row.held && !row.recent && row.wanted.first.length).slice(0, WORTH).map(row => row.id)), kept = current.rows.filter(row => row.held || worth.has(row.id) || (row.place && row.place <= IN_SHEET)).map(row => (worth.has(row.id) ? { ...row, note: 'worth a look-up' } : row));
      return [...kept.sort((a, b) => Number(b.ranked) - Number(a.ranked) || Number(b.held) - Number(a.held)).map(row => ({ ...line(row), ...(row.noView && { state: 'not ranked, ' + NO_VIEW[row.kind] }), kind: 'share', stored: row.stored, web: row.web, ...row.parts })), ...current.funds.map(row => ({ ...line(row), kind: 'fund' }))];
    },
  };
}
