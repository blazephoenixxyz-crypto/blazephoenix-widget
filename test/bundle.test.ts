// The built file (npm run build first; npm run check does both): no paid-node URL, no key,
// no HTML sink, and the parts the widget promises are in it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';

const DIST = new URL('../dist/widget.js', import.meta.url);
const SRC = new URL('../src/', import.meta.url);

test('bundle: no paid RPC host or key-shaped endpoint', { skip: !existsSync(DIST) && 'run npm run build first' }, () => {
  const js = readFileSync(DIST, 'utf8');
  for (const re of [/alchemy\.com\/v2/i, /g\.alchemy\.com/i, /drpc\.live/i, /infura\.io\/v3/i, /quiknode\.pro/i, /blastapi\.io\/[0-9a-f-]{20,}/i]) {
    assert.equal(re.test(js), false, String(re));
  }
});

test('bundle: carries the manifest path and the footer', { skip: !existsSync(DIST) && 'run npm run build first' }, () => {
  const js = readFileSync(DIST, 'utf8');
  assert.ok(js.includes('/api/deployments'));
  assert.ok(js.includes('"Powered by "') && js.includes('"BlazePhoenix"'), 'footer text');
  assert.ok(js.includes('data:image/png;base64,'), 'inline logo');
  assert.ok(js.includes('https://blazephoenix.xyz'));
});

test('source: text is set through textContent; no HTML sinks', () => {
  for (const f of readdirSync(SRC).filter((n) => n.endsWith('.ts'))) {
    const code = readFileSync(new URL(f, SRC), 'utf8').split('\n').filter((l) => !/^\s*(\/\/|\*)/.test(l)).join('\n');
    assert.equal(/\.innerHTML\s*=|insertAdjacentHTML|outerHTML\s*=|\beval\(|new Function\(|document\.write/.test(code), false, f);
  }
});
