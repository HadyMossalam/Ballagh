import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const app = process.argv[2];
assert.ok(app, 'Pass the compiled App.app directory');
const read = (file, encoding) => readFile(path.join(app, file), encoding);
const config = JSON.parse(await read('capacitor.config.json', 'utf8'));
assert.equal(config.appId, 'com.ballagh.app');
assert.equal(config.server.url, undefined, 'The native UI must load from the app bundle');
assert.equal(config.server.hostname, 'localhost');
assert.equal(config.server.iosScheme, 'capacitor');
assert.equal(config.server.startPath, '/index2.html');
assert.equal(config.plugins?.StatusBar?.overlaysWebView, false, 'iOS content must begin below the status bar');
for (const plugin of ['GeolocationPlugin', 'SecureStorage', 'CAPNetworkPlugin', 'CAPCameraPlugin']) {
    assert.ok(config.packageClassList.includes(plugin), `Missing native plugin ${plugin}`);
}
const build = JSON.parse(await read('public/build-info.json', 'utf8'));
assert.equal(build.commit, process.env.GITHUB_SHA);
assert.equal(build.version, process.env.BALLAGH_RELEASE_VERSION);
assert.equal(build.build, process.env.BALLAGH_RELEASE_BUILD);
for (const [file, expected] of Object.entries(build.hashes)) {
    const bytes = await read(path.join('public', file));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), expected, `Asset differs: ${file}`);
}
for (const [file, marker] of [
    ['index2.html', 'ballagh-startup-mark'], ['session.js', 'Session verification timed out'],
    ['geolocation.js', 'checkPermissions'], ['report-drafts.js', 'pending:'],
    ['pwa.js', 'ballagh-queue'], ['pwa.css', 'ballagh-loading'],
    ['Profile.html', 'profile-pending'], ['navigation.js', 'ballagh-account-menu'],
    ['navigation.css', 'ballagh-sheet-in']
]) {
    assert.ok(build.hashes[file], `Missing asset from manifest: ${file}`);
    assert.ok((await read('public/' + file, 'utf8')).includes(marker), `Missing release feature in ${file}`);
}
const home = await read('public/index2.html', 'utf8');
const profile = await read('public/Profile.html', 'utf8');
assert.ok(home.includes('city-mosque'), 'Mosque illustration missing');
const navigation = await read('public/navigation.js', 'utf8');
for (const feature of ['My Profile', 'Help & Support', 'Sign out', 'System', 'المصري']) {
    assert.ok(navigation.includes(feature), `New account menu missing ${feature}`);
}
assert.ok(!navigation.includes('ballagh-nav-toggle'), 'Old hamburger navigation remains');
const memberCity = await read('public/images/member-city.svg', 'utf8');
assert.ok(memberCity.includes('foreground-east') && memberCity.includes('middle-lane') &&
    memberCity.includes('background-lane'), 'Separated vehicle lanes missing');
assert.ok(memberCity.includes('M594 218c-6 1-9 7-6 12'), 'Mosque crescent missing');
assert.ok(!memberCity.includes('M592 239v-8m-4 5h8'), 'Original mosque cross remains');
for (const text of ['Checking your session', 'Pause animation', 'Illustrative example. Reports shown']) {
    assert.ok(!home.includes(text), `Visible text remains in native home: ${text}`);
}
assert.ok(!profile.includes('profile-build-info'), 'Profile must not display release metadata');
console.log(`Verified ${Object.keys(build.hashes).length} packaged asset hashes for ${build.commit}`);
