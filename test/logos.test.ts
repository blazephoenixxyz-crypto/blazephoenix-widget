// Token logos follow the site's order; anything that is not an address never hits a CDN.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { logoSources, monogram } from '../src/logos.js';

test('logos: native ETH uses the ether mark only', () => {
  assert.deepEqual(logoSources(8453, 'ETH'), ['https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/info/logo.png']);
});

test('logos: SmolDapp lowercase, Trust Wallet checksummed, Dexscreener last', () => {
  const s = logoSources(8453, '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913');
  assert.equal(s.length, 3);
  assert.match(s[0], /SmolDapp\/tokenAssets\/main\/tokens\/8453\/0x833589fcd6edb6e08f4c7c32d4f71b54bda02913\/logo-128\.png$/);
  assert.match(s[1], /blockchains\/base\/assets\/0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913\/logo\.png$/);
  assert.match(s[2], /dexscreener\.com\/ds-data\/tokens\/base\/0x833589fcd6edb6e08f4c7c32d4f71b54bda02913\.png/);
  assert.match(logoSources(4663, '0x833589fcd6edb6e08f4c7c32d4f71b54bda02913')[2], /tokens\/robinhood\//);
});

test('logos: not an address, no request', () => {
  for (const a of ['', 'USDC', '0x12', 'javascript:alert(1)']) assert.deepEqual(logoSources(8453, a), []);
});

test('logos: monogram from the first letter or digit', () => {
  assert.equal(monogram('cbBTC'), 'C');
  assert.equal(monogram('$1INCH'), '1');
  assert.equal(monogram('—'), '?');
});
