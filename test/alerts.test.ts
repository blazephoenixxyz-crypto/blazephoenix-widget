// Alert bands (site parity: 5 % amber, 15 % red with acceptance), unlisted-token warning,
// Dexscreener parsing with the market-tier gates, and the stock rows of the generated list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { alertsFor, impactCostUsd, CAUTION_BPS, DANGER_BPS } from '../src/alerts.js';
import { parseSearch } from '../src/dexscreener.js';
import { TOKEN_LIST } from '../src/tokens.js';

const none = { usdIn: '1000', unlisted: [] };

test('alerts: bands at the site thresholds, edges included', () => {
  assert.equal(CAUTION_BPS, 500);
  assert.equal(DANGER_BPS, 1500);
  assert.deepEqual(alertsFor({ ...none, impactBps: 499 }), { alerts: [], needsAccept: false });
  const c = alertsFor({ ...none, impactBps: 500 });
  assert.equal(c.needsAccept, false);
  assert.deepEqual(c.alerts.map((a) => a.level), ['caution']);
  assert.match(c.alerts[0].text, /−\$50 · −5\.00%/);
  assert.equal(alertsFor({ ...none, impactBps: 1499 }).needsAccept, false);
  const d = alertsFor({ ...none, impactBps: 1500 });
  assert.equal(d.needsAccept, true);
  assert.deepEqual(d.alerts.map((a) => a.level), ['danger']);
  assert.match(d.alerts[0].text, /−\$150 · −15\.00%/);
});

test('alerts: loss in USD only when the input value is measured', () => {
  assert.equal(impactCostUsd(null, 800), null);
  assert.equal(impactCostUsd('0', 800), null);
  assert.equal(impactCostUsd('2500', 800), 200);
  assert.equal(impactCostUsd('2500', -30), 0);
  const a = alertsFor({ usdIn: null, unlisted: [], impactBps: 800 });
  assert.doesNotMatch(a.alerts[0].text, /\$/);
});

test('alerts: every unlisted token warns with its explorer link', () => {
  const r = alertsFor({ usdIn: null, impactBps: 0, unlisted: [{ symbol: 'ABC', link: 'https://basescan.org/token/0x1' }] });
  assert.equal(r.alerts.length, 1);
  assert.equal(r.alerts[0].link, 'https://basescan.org/token/0x1');
  assert.match(r.alerts[0].title, /ABC is not on our list/);
});

const A = '0x' + 'a'.repeat(40);
const B = '0x' + 'b'.repeat(40);
const pair = (o: Record<string, unknown>) => ({
  chainId: 'base', baseToken: { address: A, symbol: 'FOO', name: 'Foo Token' }, quoteToken: { address: B, symbol: 'WETH', name: 'Wrapped Ether' },
  liquidity: { usd: 80_000 }, volume: { h24: 90_000 }, ...o,
});

test('dexscreener: chain, query and both gates', () => {
  assert.deepEqual(parseSearch({ pairs: [pair({})] }, 8453, 'foo').map((x) => x.address), [A]);
  assert.deepEqual(parseSearch({ pairs: [pair({ chainId: 'ethereum' })] }, 8453, 'foo'), []);
  assert.deepEqual(parseSearch({ pairs: [pair({ liquidity: { usd: 49_999 } })] }, 8453, 'foo'), []);
  assert.deepEqual(parseSearch({ pairs: [pair({ volume: { h24: 49_999 } })] }, 8453, 'foo'), []);
  assert.deepEqual(parseSearch({ pairs: [pair({})] }, 8453, 'zzz'), []);
  assert.deepEqual(parseSearch(null, 8453, 'foo'), []);
  assert.deepEqual(parseSearch({ pairs: [pair({})] }, 999, 'foo'), []);
});

test('dexscreener: one row per address, deepest pool, sorted', () => {
  const C = '0x' + 'c'.repeat(40);
  const r = parseSearch({ pairs: [
    pair({ liquidity: { usd: 60_000 } }),
    pair({ liquidity: { usd: 300_000 } }),
    pair({ baseToken: { address: C, symbol: 'FOOX', name: 'Foo X' }, liquidity: { usd: 100_000 } }),
  ] }, 8453, 'foo');
  assert.deepEqual(r.map((x) => [x.address, x.liquidityUsd]), [[A, 300_000], [C, 100_000]]);
});

test('list: stocks carry their issuer by chain, with a logo', () => {
  const cb = TOKEN_LIST[8453].filter((t) => t.issuer);
  const rh = TOKEN_LIST[4663].filter((t) => t.issuer);
  assert.ok(cb.length >= 400, `Base stocks ${cb.length}`);
  assert.ok(rh.length >= 100, `Robinhood stocks ${rh.length}`);
  assert.ok(cb.every((t) => t.issuer === 'cb'));
  assert.ok(rh.every((t) => t.issuer === 'rh' && t.logo));
  for (const c of [1, 10, 42161]) assert.ok(!TOKEN_LIST[c].some((t) => t.issuer), `no stock issuer on ${c}`);
  for (const c of Object.keys(TOKEN_LIST)) {
    const seen = new Set<string>();
    for (const t of TOKEN_LIST[Number(c)]) {
      const k = `${t.address.toLowerCase()}:${t.symbol}`;
      assert.ok(!seen.has(k), `duplicate ${k} on ${c}`);
      seen.add(k);
    }
  }
});
