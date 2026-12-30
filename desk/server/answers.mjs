/**
 * Answers of assistants: read from the sheet or pasted, checked once when they arrive, and followed afterwards. The price then and
 * the price later come from this PC's own history, not from the assistant.
 */
import crypto from 'node:crypto';
import { checkAnswer, citedRun, readPasted } from '../../shared/rank/answers.js';
import { newId } from '../../shared/vault/format.js';
import { follow, recordDecision } from './follow.mjs';
import { validDay } from '../../shared/rank/facts.js';

const refuse = message => { throw Object.assign(new Error(message), { status: 400 }); }, clean = (text, most) => String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, most);

export function createAnswers({ store, clock, live, symbols, ranking, onChange = () => {}, log = () => {} }) {
  const textOf = row => JSON.stringify(['asked', 'by', 'question', 'name', 'side', 'points', 'stored', 'web', 'rows', 'for', 'against'].map(field => String(row[field] ?? '')));
  const all = () => store.docs('answer').map(({ savedAt: _, ...row }) => row);
  /** Checked against the ranking it names, which is what the assistant saw, however late the answer comes. Without a name, against today's. */
  async function check(row) {
    const asked = validDay(row.asked) ? row.asked : '', x = await ranking.known(row.name, asked, citedRun(row.rows)), verdict = checkAnswer(row, x);
    if (!asked) { verdict.problems.push('missing or impossible answer date'); verdict.state = 'bad'; }
    const result = { ...row, asked, run: x?.run, key: x?.key ?? null, symbol: x?.symbol ?? clean(row.name, 80), ...verdict, checked: clock.now(), text: textOf(row) };
    return result;
  }
  function save(id, done) {
    store.together(() => {
      recordDecision(store, done);
      store.putDoc('answer', id, done);
    });
  }
  async function take(rows, { whole = false } = {}) {
    const kept = new Map(all().map(row => [row.id, row])), seen = new Set(); let fresh = 0;
    for (const { line, ...said } of rows) {
      const id = clean(said.id, 60) || 'row ' + line; if (seen.has(id)) continue; seen.add(id); const own = kept.get(id); if (own?.text === textOf(said)) continue;
      const done = await check({ ...said, id }); save(id, { ...done, sent: true }); fresh += 1;
    }
    if (whole) for (const row of kept.values()) if (row.sent && !seen.has(row.id)) { store.dropDoc('answer', row.id); fresh += 1; }
    if (fresh) live.tell('answers', {}); return fresh;
  }
  async function paste({ text, by = 'assistant', question = 'Top 3 to buy and what to sell' }) {
    const rows = readPasted(text); if (!rows.length) refuse('No line reads "buy | symbol | total | stored | web | for | against | links". Ask the assistant for its answer in that form');
    if (rows.length > 20) refuse('That is more than 20 names'); const out = []; for (const row of rows) { const done = await check({ ...row, id: newId('A', clock.now()), asked: clock.today(), by: clean(by, 40) || 'assistant', question: clean(question, 200) }); save(done.id, { ...done, sent: false }); out.push(done); }
    live.tell('answers', {}); onChange(); return { ids: out.map(row => row.id), count: out.length, bad: out.filter(row => row.state === 'bad').length };
  }
  return {
    take, paste, unsent: () => all().filter(row => row.sent === false), sent(ids) { for (const id of ids) { const row = store.doc('answer', id); if (row) { const { savedAt: _, ...rest } = row; store.putDoc('answer', id, { ...rest, sent: true }); } } },
    async again(id) { const row = store.doc('answer', id) ?? refuse('That answer is gone'), { savedAt: _, ...rest } = row, done = await check(rest); store.putDoc('answer', id, { ...done, sent: rest.sent }); live.tell('answers', {}); return done; },
    view() {
      const groups = new Map(); for (const row of all()) { const id = crypto.createHash('sha1').update([row.asked, row.by, row.question].join('|')).digest('hex').slice(0, 12); (groups.get(id) ?? groups.set(id, { id, asked: row.asked, by: row.by, question: row.question, rows: [] }).get(id)).rows.push(row); }
      let summary = null; try { summary = follow(store, clock); } catch (error) { log('Answers: ' + error.message); }
      return { groups: [...groups.values()].sort((a, b) => (a.asked === b.asked ? (a.id < b.id ? 1 : -1) : a.asked < b.asked ? 1 : -1)).slice(0, 60).map(group => ({ ...group, figures: group.rows.reduce((sum, row) => sum + row.figures, 0), bad: group.rows.filter(row => row.state === 'bad').length, rows: group.rows.map(({ text: _, ...row }) => row) })), ...summary };
    },
  };
}
