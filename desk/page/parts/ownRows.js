/** The list under "Add what I own" waits here while other pages are open. */
import { EMPTY_ROW } from '../../../shared/book/ownList.js';

export const filled = row => ['what', 'much', 'kind', 'paid', 'bought', 'broker', 'worth'].some(id => String(row[id] ?? '').trim());
export const blank = count => Array.from({ length: count }, () => ({ ...EMPTY_ROW }));
export const waiting = { kept: null };
/** What a statement of NSDL or CDSL lists, as rows of that page. */
export const fromDemat = ({ rows, asOf, unsure, total }) => ({ rows: rows.map(({ what, isin, much, kind, paid, broker }) => ({ ...EMPTY_ROW, what, isin, much, kind, paid, broker })), asOf, from: { count: rows.length, unsure, total } });
export function offerOwn(found) { const next = fromDemat(found); waiting.kept = { ...next, rows: [...(waiting.kept?.rows ?? []).filter(filled), ...next.rows, ...blank(2)] }; }
