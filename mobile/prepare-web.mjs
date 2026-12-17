import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = path.join(root, 'mobile', 'www');
const configured = process.env.BALLAGH_MOBILE_ORIGIN;
let apiBaseUrl = '';
if (configured) {
    const origin = new URL(configured);
    if (origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' ||
        origin.search || origin.hash || ['localhost','127.0.0.1','[::1]'].includes(origin.hostname)) {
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
await mkdir(output, {recursive:true});
for (const file of [...files,'images','locales']) await cp(path.join(root,file),path.join(output,file),{recursive:true});
const init = '<script src="native-env.js"></script>';
for (const file of files.filter(file => file.endsWith('.html'))) {
    const destination = path.join(output,file);
    await writeFile(destination, (await readFile(destination,'utf8')).replace('<head>', '<head>\n    ' + init));
}
await cp(path.join(output,'index2.html'), path.join(output,'index.html'));
await writeFile(path.join(output,'native-env.js'), 'window.APP_CONFIG = ' + JSON.stringify({apiBaseUrl}) + ';\n');
if (!apiBaseUrl) console.warn('Native UI assets are ready. Set BALLAGH_MOBILE_ORIGIN before building a connected app.');
