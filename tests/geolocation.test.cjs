const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const vm = require('node:vm');

const source = readFileSync(require('node:path').join(__dirname, '../geolocation.js'), 'utf8');
const point = {latitude: 0, longitude: 31, accuracy: 22};

function load(plugin, native = true, browser = {}) {
    const window = {
        isSecureContext: true,
        APP_CONFIG: {gpsDiagnostics: true},
        BallaghPlatform: {native, plugins: {Geolocation: plugin}},
        Capacitor: {getPlatform: () => native ? 'ios' : 'web', isPluginAvailable: () => !!plugin},
        addEventListener() {}
    };
    vm.runInNewContext(source, {window, document: {}, navigator: {geolocation: browser},
        AbortController, performance, setTimeout, clearTimeout});
    return {geo: window.BallaghGeo, diagnostics: window.BallaghGpsDiagnostics};
}

test('native consent precedes acquisition and timeout permits a fresh high accuracy attempt', async () => {
    const events = [];
    const {geo, diagnostics} = load({
        async checkPermissions() { events.push('check'); return {location: 'prompt'}; },
        async requestPermissions() { events.push('request'); return {location: 'granted'}; },
        async watchPosition(options, receive) {
            events.push(options.enableHighAccuracy);
            if (options.enableHighAccuracy) receive({coords: point});
            else receive(null, {code: 'OS-PLUG-GLOC-0010', message: 'Native timeout'});
            return String(events.length);
        },
        async clearWatch() {}
    });
    const first = geo.find();
    assert.equal(geo.find(), first);
    assert.equal(await first, point);
    assert.deepEqual(events, ['check', 'request', false, true]);
    assert.equal(diagnostics().fix.accuracy, 22);
    assert.equal(diagnostics().firstAttemptError.message, 'Native timeout');
});

test('disabled location services retain the exact native error and do not start a watch', async () => {
    const {geo, diagnostics} = load({
        async checkPermissions() {
            throw {code: 'OS-PLUG-GLOC-0007', message: 'Location services are not enabled.'};
        },
        watchPosition() { assert.fail('Unexpected watch'); }
    });
    await assert.rejects(geo.find(), reason => reason.includes('Location Services'));
    assert.equal(diagnostics().services, 'disabled');
    assert.equal(diagnostics().error.code, 'OS-PLUG-GLOC-0007');
    assert.equal(diagnostics().error.message, 'Location services are not enabled.');
});

test('manual selection cancels a browser request and ignores a late GPS result', async () => {
    let receive;
    let cleared;
    const {geo} = load(null, false, {
        watchPosition(callback) { receive = callback; return 17; },
        clearWatch(id) { cleared = id; }
    });
    const realLocation = geo.find();
    await Promise.resolve();
    geo.cancel();
    receive({coords: point});
    await assert.rejects(realLocation, {name: 'AbortError'});
    assert.equal(cleared, 17);
});
