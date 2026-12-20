import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const staticBuild = process.argv.includes('--static');
const gpsDiagnostics = !staticBuild && process.argv.includes('--gps-diagnostics');
const output = staticBuild ? path.join(root, 'dist-cloudflare') : path.join(root, 'mobile', 'www');
const configured = staticBuild ? '' : process.env.BALLAGH_MOBILE_ORIGIN;
if (!staticBuild && process.argv.includes('--require-gateway') && !configured) {
    throw new Error('Set BALLAGH_MOBILE_ORIGIN before packaging a release.');
}
let apiBaseUrl = '';
if (configured) {
    const origin = new URL(configured);
    if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' ||
        origin.search || origin.hash || !origin.hostname.includes('.') ||
        /^(?:127\.|0\.)|(?:^|\.)localhost\.?$/i.test(origin.hostname)) {
        throw new Error('Set BALLAGH_MOBILE_ORIGIN to the HTTPS gateway origin, without a path or credentials.');
    }
    apiBaseUrl = origin.origin + '/api';
}
const files = [
    'index2.html','auth.html','explore.html','incident.html','report.html','help.html','track.html',
    'Profile.html','support.html','policies.html','offline.html','manifest.webmanifest',
    'api-client.js','auth1.css','auth2.js','auth-shared.js','ballagh.css','ballagh.js','explore.css',
    'explore.js','geolocation.js','help.js','home.css','home.js','media.js','navigation.css',
    'navigation.js','platform.js','preferences.js','profile.css','profile.js','pwa.css','pwa.js',
    'report.js','report-drafts.js','service.css','service.js','session.js','sw.js','track.css','track.js'
];
if (staticBuild) await rm(output, {recursive: true, force: true});
await mkdir(output, {recursive:true});
const publicAssets = [
    'images/auth-neighborhood.svg', 'images/ballagh-192.png', 'images/ballagh-512.png',
    'images/ballagh-maskable.png', 'images/ballagh-touch.png', 'images/city-community.webp',
    'images/city.jpg', 'images/member-city.svg',
    ...['leaflet.js','leaflet.css','LICENSE','images/layers.png','images/layers-2x.png',
        'images/marker-icon.png','images/marker-icon-2x.png','images/marker-shadow.png'].map(name => 'vendor/leaflet/' + name),
    ...['leaflet.markercluster.js','MarkerCluster.css','MarkerCluster.Default.css','MIT-LICENCE.txt'].map(name => 'vendor/leaflet.markercluster/' + name),
    ...['en', 'arz', 'ar', 'fr', 'de', 'es', 'it'].map(lang => 'locales/' + lang + '.json')
];
for (const file of [...files, ...publicAssets]) {
    await mkdir(path.dirname(path.join(output, file)), {recursive: true});
    await cp(path.join(root, file), path.join(output, file));
}
await cp(path.join(output,'index2.html'), path.join(output,'index.html'));
if (staticBuild) {
    await writeFile(path.join(output, '_routes.json'), JSON.stringify({
        version: 1, include: ['/', '/api', '/api/*'], exclude: []
    }));
    process.exit(0);
}
const init = '<script src="native-env.js"></script>';
for (const file of files.filter(file => file.endsWith('.html'))) {
    const destination = path.join(output,file);
    await writeFile(destination, (await readFile(destination,'utf8')).replace('<head>', '<head>\n    ' + init));
}
await cp(path.join(output,'index2.html'), path.join(output,'index.html'));
await writeFile(path.join(output,'native-env.js'), 'window.APP_CONFIG = ' + JSON.stringify({
    apiBaseUrl, ...(gpsDiagnostics && {gpsDiagnostics})
}) + ';\n');
for (const file of ['gps-diagnostics.html', 'gps-diagnostics.js']) {
    const destination = path.join(output, file);
    if (gpsDiagnostics) await cp(path.join(root, 'mobile', file), destination);
    else await rm(destination, {force: true});
}
if (gpsDiagnostics) {
    const home = path.join(output, 'index2.html');
    const html = await readFile(home, 'utf8');
    await writeFile(home, html.replace('</main>', '<p><a href="gps-diagnostics.html">GPS Diagnostics</a></p></main>'));
    await cp(home, path.join(output, 'index.html'));
}
if (!apiBaseUrl) console.warn('Native UI assets are ready. Set BALLAGH_MOBILE_ORIGIN before building a connected app.');
