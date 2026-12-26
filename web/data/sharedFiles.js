/** Files that Android's share button left for this page. Taken out once: after that only the page holds them. */
const CACHE = () => `market-app-scope-${encodeURIComponent(new URL('./', document.baseURI).pathname)}-shared`;

async function takeOut() {
  if (typeof caches === 'undefined') return [];
  const cache = await caches.open(CACHE()), files = [];
  for (const key of await cache.keys()) { const reply = await cache.match(key); files.push({ name: decodeURIComponent(reply.headers.get('X-Name') ?? ''), bytes: new Uint8Array(await reply.arrayBuffer()) }); await cache.delete(key); }
  return files;
}
let turn = Promise.resolve([]);
export const sharedFiles = () => (turn = turn.then(takeOut, takeOut).catch(() => []));
