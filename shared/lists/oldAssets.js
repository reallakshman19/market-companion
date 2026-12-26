/** Gold and foreign cash had a list of their own before the book. Files of that time are still read. */
export const ASSETS_KEY = 'newsapp.market-s.assets.v1';
export const MAX_ASSETS = 20;
const KARATS = ['24', '22', '18'], amount = value => Number.isFinite(value) && value > 0 && value < 1e12;

/** Keeps only entries this page can read back. */
export function cleanAssets(saved) {
  if (!Array.isArray(saved)) return [];
  const seen = new Set();
  return saved.filter(row => {
    if (!row || typeof row.id !== 'string' || seen.has(row.id) || !amount(row.quantity)) return false;
    if (row.paid !== null && !amount(row.paid)) return false;
    if (!(row.kind === 'gold' ? KARATS.includes(String(row.karat)) : row.kind === 'cash' && /^[A-Z]{3}$/.test(row.currency))) return false;
    seen.add(row.id);
    return true;
  }).slice(0, MAX_ASSETS).map(({ id, kind, quantity, paid, karat, currency }) => (kind === 'gold' ? { id, kind, quantity, paid, karat } : { id, kind, quantity, paid, currency }));
}
