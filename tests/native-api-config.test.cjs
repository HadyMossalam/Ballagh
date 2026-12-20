const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const { execFileSync } = require('node:child_process');

const root = path.join(__dirname, '..');

test('native auth page keeps the configured HTTPS API gateway', () => {
    execFileSync(process.execPath, [path.join(root, 'mobile/prepare-web.mjs')], {
        env: { ...process.env, BALLAGH_MOBILE_ORIGIN: 'https://ballagh.example.org' },
        stdio: 'pipe'
    });
    const html = fs.readFileSync(path.join(root, 'mobile/www/auth.html'), 'utf8');
    const inline = html.match(/<script>\s*(window\.APP_CONFIG[\s\S]*?)<\/script>/)?.[1];
    assert.ok(inline, 'auth configuration script missing');
    const context = { window: {} };
    vm.runInNewContext(fs.readFileSync(path.join(root, 'mobile/www/native-env.js'), 'utf8'), context);
    vm.runInNewContext(inline, context);
    assert.equal(context.window.APP_CONFIG.apiBaseUrl, 'https://ballagh.example.org/api');
});
