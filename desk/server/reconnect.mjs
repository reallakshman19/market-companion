import { lastWords, rootOf, sayingOf, toTrade } from '../../shared/vault/log.js';

// Desktop instruments have an exchange key. Enriching a phone symbol locally is not a trade edit.
export function sameInstrument(previous, current, lookup) {
  if (!previous?.code?.startsWith('SYMBOL|') || !toTrade(previous)) return false;
  const share = lookup(previous.code.slice(7));
  return share?.key === current.code && share?.symbol === current.name &&
    sayingOf({ ...previous, code: current.code, name: current.name }) === sayingOf(current);
}

// Retire only unacknowledged, PC-generated code translations with a known predecessor.
// Preserve genuine edits, disputed roots, and anything already present on Google.
export function localAliases(local, remote, disputed, lookup) {
  const remoteIds = new Set(remote.map(row => row.id));
  const roots = lastWords(remote);
  const blocked = new Set([...local, ...remote].filter(r => disputed.has(r.id)).map(rootOf));
  const latest = lastWords(local);
  const prior = lastWords(local.filter(r => latest.get(rootOf(r))?.id !== r.id));
  return [...latest].flatMap(([root, row]) => {
    if (!roots.has(root) || roots.get(root).id === prior.get(root)?.id || blocked.has(root) || row.by !== 'pc' || row.sent || !row.replaces ||
        remoteIds.has(row.id) || !remoteIds.has(prior.get(root)?.id)) return [];
    return sameInstrument(prior.get(root), row, lookup) ? [row] : [];
  });
}
