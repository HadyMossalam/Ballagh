const version = 'ballagh-public-v16';
const pages = [
    'index2.html', 'auth.html', 'explore.html', 'incident.html', 'report.html', 'help.html',
    'track.html', 'Profile.html', 'support.html', 'policies.html', 'offline.html'
];
const assets = [
    'ballagh.css', 'ballagh.js', 'preferences.js', 'manifest.webmanifest', 'navigation.css',
    'navigation.js', 'pwa.js', 'pwa.css', 'platform.js', 'api-client.js', 'session.js',
    'service.css', 'service.js', 'geolocation.js', 'report.js', 'media.js', 'report-drafts.js',
    'home.js', 'home.css', 'auth1.css', 'auth2.js', 'images/ballagh-192.png',
    'images/ballagh-512.png', 'images/ballagh-maskable.png', 'images/ballagh-touch.png',
    'images/member-city.svg', 'images/auth-neighborhood.svg', 'explore.js', 'explore.css',
    'help.js', 'track.js', 'track.css', 'profile.js', 'profile.css',
    ...['leaflet.js','leaflet.css','images/layers.png','images/layers-2x.png',
        'images/marker-icon.png','images/marker-icon-2x.png','images/marker-shadow.png'].map(name => 'vendor/leaflet/' + name),
    ...['leaflet.markercluster.js','MarkerCluster.css','MarkerCluster.Default.css'].map(name => 'vendor/leaflet.markercluster/' + name),
    ...['en', 'arz', 'ar', 'fr', 'de', 'es', 'it'].map(lang => 'locales/' + lang + '.json')
];
const scope = new URL(self.registration.scope);
const urlFor = path => new URL(path, scope).href;
const fallback = urlFor('offline.html');

self.addEventListener('install', event => {
    const requests = [...pages, ...assets].map(path => new Request(urlFor(path), {cache: 'reload'}));
    event.waitUntil(caches.open(version).then(cache => cache.addAll(requests)));
});

self.addEventListener('message', event => {
    if (event.data?.type === 'BALLAGH_UPDATE') event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', event => {
    event.waitUntil(caches.keys().then(keys => Promise.all(keys
        .filter(key => key.startsWith('ballagh-public-') && key !== version)
        .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
    if (event.request.method !== 'GET') return;
    const url = new URL(event.request.url);
    if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
    const path = url.pathname.slice(scope.pathname.length) || 'index2.html';
    if (path === 'api' || path.startsWith('api/')) return;
    if (event.request.mode === 'navigate') {
        event.respondWith(fetch(event.request).catch(async () => {
            const cache = await caches.open(version);
            // Cached pages are static templates without any account or API payload.
            return (pages.includes(path) && await cache.match(urlFor(path))) || cache.match(fallback);
        }));
        return;
    }
    if (!assets.includes(path)) return;
    event.respondWith(fetch(event.request).catch(async () =>
        (await (await caches.open(version)).match(urlFor(path))) || Response.error()
    ));
});
