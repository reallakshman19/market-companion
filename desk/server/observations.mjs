import { addDays, hasPriceSession, istDate, latestPriceSession } from './clock.mjs';
import { follow } from './follow.mjs';
import { readFacts } from '../../shared/rank/facts.js';

/** Counts only. A date entered by a researcher is not evidence of when this PC synced. */
export function observations(store, clock, start, through = clock.today()) {
  const today = through;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !Number.isFinite(Date.parse(start)) ||
      addDays(start, 0) !== start || start > today) {
    throw Object.assign(new Error('Choose a real start date through today.'), { status: 400 });
  }
  const days = new Map(), latest = latestPriceSession(clock);
  for (let day = start; day <= today; day = addDays(day, 1)) {
    const session = hasPriceSession(clock, day);
    days.set(day, { day, session, completed: session && day <= latest,
      attempts: 0, failures: 0, runs: 0, close: null, facts: 0, usable: 0, companies: 0, answers: 0 });
  }
  for (const job of store.docs('jobReceipt')) {
    const row = days.get(istDate(job.started));
    if (row) { row.attempts++; if (!job.ok) row.failures++; }
  }
  for (const run of store.docs('rankRun').sort((a, b) => a.sequence - b.sequence)) {
    const row = days.get(run.known);
    if (row) { row.runs++; row.close = run.day; row.version = run.run; row.ranked = run.ranked; }
  }
  const batches = new Map();
  let undated = 0;
  for (const record of store.all('SELECT json FROM facts')) {
    const fact = JSON.parse(record.json), date = String(fact.made ?? '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || addDays(date, 0) !== date || date > today) { undated++; continue; }
    const row = days.get(date);
    if (!row) continue;
    row.facts++;
    if (!fact.isin || !/^IN[A-Z0-9]{10}$/.test(fact.isin)) continue;
    const key = date + '/' + fact.isin;
    if (!batches.has(key)) batches.set(key, { row, facts: [] });
    batches.get(key).facts.push(fact);
  }
  for (const { row, facts } of batches.values()) {
    const { figures } = readFacts(facts, { today: row.day });
    const n = Object.keys(figures).length;
    if (n) { row.usable += n; row.companies++; }
  }
  for (const answer of store.docs('answer')) {
    const row = days.get(answer.asked);
    if (row) row.answers++;
  }
  const records = [...days.values()];
  const sessions = records.filter(r => r.completed);
  return {
    start, today, records, undated, sessions: sessions.length,
    aligned: sessions.filter(r => r.day === r.close && r.runs).length,
    observed: records.filter(r => r.runs || r.attempts).length,
    inventory: Object.fromEntries(['book_log', 'trades', 'facts', 'candles_day', 'docs'].map(table =>
      [table, store.get('SELECT COUNT(*) AS n FROM ' + table).n])),
    snapshots: store.docs('rankRun').length, lists: store.docs('list').length,
    forward: follow(store, clock),
  };
}
