/* Lets Market_Web open without a connection. It keeps the page's own files, never figures. A file that you share with
   the app waits here until the page has opened, a moment later. The page then takes it out. */
// CacheStorage is origin-wide, unlike service-worker registration scope.
const SCOPE_PATH = new URL(self.registration.scope).pathname;
const CACHE_PREFIX = 'market-app-scope-' + encodeURIComponent(SCOPE_PATH) + '-';
const CACHE_NAME = CACHE_PREFIX + 'v1';
// Program files carry a hash of their content in their name, so a kept copy can never be out of date.
const PROGRAM_CACHE = CACHE_PREFIX + 'program-v1';
const SHARED_CACHE = CACHE_PREFIX + 'shared';
const PROGRAM_FILE = /\/assets\/[^/]+-[\w-]{8}\.(?:js|css|woff2?)$/;
const PROGRAM_TYPE = /javascript|text\/css|font/i;
const PROGRAM_FILES_KEPT = 300;
const BASE_PATH = './';

const PRECACHE_URLS = [
    BASE_PATH,
    `${BASE_PATH}index.html`,
    `${BASE_PATH}app-icon.svg`,
    `${BASE_PATH}manifest.json`
];

self.addEventListener('install', (event) => {
    self.skipWaiting();
    event.waitUntil((async () => {
        const cache = await caches.open(CACHE_NAME);
        await Promise.all(PRECACHE_URLS.map(async (url) => {
            const response = await fetch(url, { cache: 'reload' });
            if (response.ok) await cache.put(url, response.clone());
        }));
    })());
});

self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        const cacheNames = await caches.keys();
        await Promise.all(cacheNames.map((cacheName) => {
            if (cacheName.startsWith(CACHE_PREFIX) && cacheName !== CACHE_NAME && cacheName !== PROGRAM_CACHE && cacheName !== SHARED_CACHE) {
                return caches.delete(cacheName);
            }
            return Promise.resolve();
        }));
        await self.clients.claim();
    })());
});

async function keepProgramFile(cache, request, response) {
    try {
        await cache.put(request, response);
        // Files of older releases stay until there are too many. The cache lists the oldest first.
        const kept = await cache.keys();
        await Promise.all(kept.slice(0, Math.max(0, kept.length - PROGRAM_FILES_KEPT)).map((old) => cache.delete(old)));
    } catch {
        // No room on the device: the page still has its file from the network.
    }
}

/** From the device when it is there, otherwise from the network once. */
async function programFile(event) {
    const cache = await caches.open(PROGRAM_CACHE);
    const kept = await cache.match(event.request, { ignoreVary: true });
    if (kept) return kept;
    const response = await fetch(event.request);
    // A host can answer a missing file with its start page. Never keep that under a program file's name.
    if (response.ok && PROGRAM_TYPE.test(response.headers.get('Content-Type') || '')) {
        event.waitUntil(keepProgramFile(cache, event.request, response.clone()));
    }
    return response;
}

/** Android's share button sends a file here. Nothing leaves the device: it is put aside, and the page opens. */
async function takeShared(request) {
    try {
        const form = await request.formData();
        const files = form.getAll('files').filter((item) => typeof item !== 'string' && item.size).slice(0, 10);
        const text = ['title', 'text', 'url'].map((name) => form.get(name)).filter((item) => typeof item === 'string' && item.trim()).join('\n');
        if (!files.length && text) files.push(new File([text], 'text.txt', { type: 'text/plain' }));
        const cache = await caches.open(SHARED_CACHE);
        await Promise.all((await cache.keys()).map((old) => cache.delete(old)));
        await Promise.all(files.map((file, index) => cache.put(`${SCOPE_PATH}shared-${index}`, new Response(file, { headers: { 'X-Name': encodeURIComponent(file.name || '') } }))));
    } catch {
        // The page says that nothing arrived.
    }
    return Response.redirect(new URL('./#/shared?from=share', self.registration.scope).href, 303);
}

self.addEventListener('fetch', (event) => {
    const request = event.request;
    const url = new URL(request.url);

    if (request.method === 'POST' && url.origin === self.location.origin && url.pathname === `${SCOPE_PATH}share`) {
        event.respondWith(takeShared(request));
        return;
    }

    if (request.method !== 'GET') return;
    if (/(?:^|\/)(?:\.netlify|api)(?:\/|$)/i.test(url.pathname)) return;

    // Do not proxy or cache third-party requests.
    if (url.origin !== self.location.origin || !url.pathname.startsWith(SCOPE_PATH)) return;

    if (PROGRAM_FILE.test(url.pathname)) {
        event.respondWith(programFile(event));
        return;
    }

    const staticAsset = /\.(?:js|css|svg|png|webp|ico|woff2?|html|json)$/i.test(url.pathname);
    if (request.mode !== 'navigate' && !staticAsset) return;
    event.respondWith((async () => {
        const cache = await caches.open(CACHE_NAME);

        try {
            const response = await fetch(request, { cache: 'no-store' });
            if (response && response.ok && !/no-store|private/i.test(response.headers.get('Cache-Control') || '')) {
                await cache.put(request, response.clone());
            }
            return response;
        } catch {
            const cached = await cache.match(request);
            if (cached) return cached;

            if (request.mode === 'navigate') {
                const fallback = await cache.match(`${BASE_PATH}index.html`);
                if (fallback) return fallback;
            }

            return new Response('Offline', {
                status: 503,
                statusText: 'Offline'
            });
        }
    })());
});
