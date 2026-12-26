/**
 * Answers of assistants: read from the sheet or pasted, checked once when they arrive, and followed afterwards. The price then and
 * the price later come from this PC's own history, not from the assistant.
 */
import crypto from 'node:crypto';
import { checkAnswer, readPasted, sinceThen, SPANS } from '../../shared/rank/answers.js';
import { newId } from '../../shared/vault/format.js';
import { addMonths } from './calc/tax.mjs';
import { addDays, dayNumber, dayText } from './clock.mjs';

const INDEX = 'NSE_INDEX|Nifty 50', refuse = message => { throw Object.assign(new Error(message), { status: 400 }); }, clean = (text, most) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, most), isDay = text => /^\d{4}-\d\d-\d\d/.test(text) && !Number.isNaN(Date.parse(text.slice(0, 10)));

export function createAnswers({ store, clock, live, symbols, ranking, onChange = () => {}, log = () => {} }) {
  const textOf = row => JSON.stringify(['asked', 'by', 'question', 'name', 'side', 'points', 'stored', 'web', 'rows', 'for', 'against'].map(field => String(row[field] ?? '')));
  const all = () => store.docs('answer').map(({ savedAt: _, ...row }) => row);
  /** Checked against what is known now. An answer comes a minute after it was given, so that is what the assistant saw. */
  async function check(row) {
    const asked = isDay(String(row.asked)) ? String(row.asked).slice(0, 10) : clock.today(), x = await ranking.known(row.name, asked), verdict = checkAnswer(row, x);
    return { ...row, asked, key: x?.key ?? null, symbol: x?.symbol ?? clean(row.name, 80), ...verdict, checked: clock.now(), text: textOf(row) };
  }
  async function take(rows, { whole = false } = {}) {
    const kept = new Map(all().map(row => [row.id, row])), seen = new Set(); let fresh = 0;
    for (const { line, ...said } of rows) {
      const id = clean(said.id, 60) || 'row ' + line; if (seen.has(id)) continue; seen.add(id); const own = kept.get(id); if (own?.text === textOf(said)) continue;
      const done = await check({ ...said, id }); store.putDoc('answer', id, { ...done, sent: true }); fresh += 1;
    }
    if (whole) for (const row of kept.values()) if (row.sent && !seen.has(row.id)) { store.dropDoc('answer', row.id); fresh += 1; }
    if (fresh) live.tell('answers', {}); return fresh;
  }
  async function paste({ text, by = 'assistant', question = 'Top 3 to buy and what to sell' }) {
    const rows = readPasted(text); if (!rows.length) refuse('No line reads "buy | symbol | total | stored | web | for | against | links". Ask the assistant for its answer in that form');
    if (rows.length > 20) refuse('That is more than 20 names'); const out = []; for (const row of rows) { const done = await check({ ...row, id: newId('A', clock.now()), asked: clock.today(), by: clean(by, 40) || 'assistant', question: clean(question, 200) }); store.putDoc('answer', done.id, { ...done, sent: false }); out.push(done); }
    live.tell('answers', {}); onChange(); return { ids: out.map(row => row.id), count: out.length, bad: out.filter(row => row.state === 'bad').length };
  }
  const daysOf = (key, from) => store.all('SELECT day,c FROM candles_day WHERE key=? AND day>=? ORDER BY day', key, from);
  /** What the formula alone would have named: its first three on the first counted day of each month. */
  function byFormula() {
    const days = store.all('SELECT MIN(day) AS day FROM ranks GROUP BY day/100 ORDER BY day').map(row => row.day); return days.flatMap(day => store.all('SELECT id,total FROM ranks WHERE day=? AND place<=3 ORDER BY place', day).map(row => ({ id: `formula ${day} ${row.id}`, by: 'The formula alone', side: 'buy', asked: dayText(day), key: row.id, symbol: symbols.get(row.id)?.symbol ?? row.id, points: row.total })));
  }
  /** Each suggestion against NIFTY 50 over the same days. For a sale, falling behind the index is a hit. */
  function followed() {
    const rows = [...all().filter(row => row.key && !row.key.startsWith('FUND|') && row.state === 'good'), ...byFormula()], first = Math.min(...rows.map(row => dayNumber(row.asked))), index = rows.length ? daysOf(INDEX, dayNumber(addDays(dayText(first), -10))) : [], held = new Map(), out = [];
    for (const row of rows) { if (!held.has(row.key)) held.set(row.key, daysOf(row.key, dayNumber(addDays(dayText(first), -10)))); const day = dayNumber(row.asked), moves = SPANS.map(([, months]) => sinceThen(held.get(row.key), index, day, addMonths(day, months))); out.push({ id: row.id, by: row.by, side: row.side, asked: row.asked, symbol: row.symbol, key: row.key, moves }); }
    const score = [...new Set(out.map(row => row.by))].sort().map(by => ({ by, count: out.filter(row => row.by === by).length, spans: SPANS.map((_, at) => { const own = out.filter(row => row.by === by && row.moves[at]), ahead = row => (row.moves[at].own - row.moves[at].index) * (row.side === 'sell' ? -1 : 1); return { count: own.length, hits: own.filter(row => ahead(row) > 0).length, ahead: own.length ? own.reduce((sum, row) => sum + ahead(row), 0) / own.length : null }; }) }));
    return { rows: out.filter(row => row.moves.some(Boolean)).slice(-200).reverse(), score, spans: SPANS.map(([name]) => name) };
  }
  return {
    take, paste, unsent: () => all().filter(row => row.sent === false), sent(ids) { for (const id of ids) { const row = store.doc('answer', id); if (row) { const { savedAt: _, ...rest } = row; store.putDoc('answer', id, { ...rest, sent: true }); } } },
    async again(id) { const row = store.doc('answer', id) ?? refuse('That answer is gone'), { savedAt: _, ...rest } = row, done = await check(rest); store.putDoc('answer', id, { ...done, sent: rest.sent }); live.tell('answers', {}); return done; },
    view() {
      const groups = new Map(); for (const row of all()) { const id = crypto.createHash('sha1').update([row.asked, row.by, row.question].join('|')).digest('hex').slice(0, 12); (groups.get(id) ?? groups.set(id, { id, asked: row.asked, by: row.by, question: row.question, rows: [] }).get(id)).rows.push(row); }
      let follow = null; try { follow = followed(); } catch (error) { log('Answers: ' + error.message); }
      return { groups: [...groups.values()].sort((a, b) => (a.asked === b.asked ? (a.id < b.id ? 1 : -1) : a.asked < b.asked ? 1 : -1)).slice(0, 60).map(group => ({ ...group, figures: group.rows.reduce((sum, row) => sum + row.figures, 0), bad: group.rows.filter(row => row.state === 'bad').length, rows: group.rows.map(({ text: _, ...row }) => row) })), ...follow };
    },
  };
}
