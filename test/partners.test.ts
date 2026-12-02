// Third-party signals as shown in the widget: verified-by line only on 'listed', impostor alert with the
// listed address, "not on the list doesn't mean fake", NAV gap only on a verified basis, quiet when unavailable.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { ThirdPartySignals } from '@blazephoenix/sdk';
import { partnerView } from '../src/partners.js';

const X = 'https://basescan.org';
const tag = (provider: string) => ({ label: 'Third-party data source', note: 'n', provider, providerUrl: 'u' });
const sig = (pos: Record<string, unknown>, nav: Record<string, unknown> = {}): ThirdPartySignals => ({
  chainId: 8453, about: '',
  proofofstock: { ...tag('Proof of Stock'), status: 'unavailable', headline: 'Issuer check unavailable', chainId: 8453, chain: 'base', issuer: 'Coinbase', symbol: null, imitatesSymbol: null, listedAddress: null, checkedAt: null, ...pos },
  stockguard: { ...tag('StockGuard'), status: 'unavailable', headline: 'NAV reference unavailable', chainId: 8453, symbol: null, navUsd: null, premiumBps: null, basisUnverified: false, checkedAt: null, providerDisclaimer: null, ...nav },
} as ThirdPartySignals);

test('partners: nothing before the signals arrive, nothing when both are unavailable', () => {
  assert.deepEqual(partnerView('AAPLc', undefined, 200, X), { verifiedBy: null, rows: [], alert: null });
  assert.deepEqual(partnerView('AAPLc', sig({}), 200, X), { verifiedBy: null, rows: [], alert: null });
});

test('partners: verified only when the address is on the issuer list', () => {
  assert.equal(partnerView('AAPLc', sig({ status: 'listed' }), null, X).verifiedBy, 'Verified by Proof of Stock');
  const n = partnerView('FOO', sig({ status: 'not_listed', headline: "Not on Coinbase's list" }), null, X);
  assert.equal(n.verifiedBy, null);
  assert.equal(n.alert, null);
  assert.match(n.rows[0][1], /not on the list doesn't mean fake/);
});

test('partners: impostor warns, names the imitated stock and links the listed address', () => {
  const L = '0x' + '1'.repeat(40);
  const v = partnerView('AAPLc', sig({ status: 'impostor', imitatesSymbol: 'AAPLc', listedAddress: L }), null, X);
  assert.equal(v.verifiedBy, null);
  assert.equal(v.alert?.level, 'caution');
  assert.match(v.alert!.title, /resembles listed AAPLc/);
  assert.equal(v.alert!.link, `${X}/token/${L}`);
  assert.match(v.alert!.text, /third-party data source/);
});

test('partners: NAV gap from our price, else the provider premium, never on an unverified basis', () => {
  const ok = { status: 'ok', navUsd: 200, premiumBps: 35 };
  assert.match(partnerView('A', sig({}, ok), 202, X).rows[0][1], /^\$200 · gap \+1\.00% \(StockGuard/);
  assert.match(partnerView('A', sig({}, ok), 198, X).rows[0][1], /gap −1\.00%/);
  assert.match(partnerView('A', sig({}, ok), null, X).rows[0][1], /gap \+0\.35%/);
  assert.doesNotMatch(partnerView('A', sig({}, { ...ok, basisUnverified: true }), 202, X).rows[0][1], /gap/);
  assert.doesNotMatch(partnerView('A', sig({}, { ...ok, basisUnverified: true }), null, X).rows[0][1], /gap/);
  assert.match(partnerView('A', sig({}, { status: 'market_closed', headline: 'US market closed; the NAV reference may lag' }), 1, X).rows[0][1], /market closed/);
  assert.match(partnerView('A', sig({}, { status: 'stale', headline: 'NAV reference is stale' }), 1, X).rows[0][1], /stale/);
  assert.deepEqual(partnerView('A', sig({}, { status: 'no_nav' }), 1, X).rows, []);
});
