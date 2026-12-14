// Configuration rules: RPC endpoints https/wss only, public nodes by default,
// contract pins honoured from the host page and never from the hosted page's URL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CHAIN_IDS, DEFAULT_SLIPPAGE_BPS, PUBLIC_RPCS, assertWalletChain, chainIdOf, isRpcUrl, linkNodeFor, optionsFromAttributes, slippageOk,
  optionsFromEmbedUrl, resolveOptions, sdkOptions, slippageFromPercent,
} from '../src/config.js';
import { sdkTokenIn } from '../src/engine.js';
import { BlazePhoenix, minOutFor } from '@blazephoenix/sdk';

const ROUTER = '0x1111111111111111111111111111111111111111';
const QUOTER = '0x2222222222222222222222222222222222222222';

test('isRpcUrl accepts https and wss only', () => {
  for (const ok of ['https://node.example', 'wss://node.example/ws', 'https://n.example:8545/path?x=1']) assert.equal(isRpcUrl(ok), true, ok);
  for (const bad of ['http://node.example', 'ws://node.example', 'javascript:alert(1)', 'data:text/plain,x', 'ftp://x.example',
    'file:///etc/passwd', '//node.example', 'node.example', '', ' ', 'https://', undefined, 42]) {
    assert.equal(isRpcUrl(bad as never), false, String(bad));
  }
});

test('an http endpoint is dropped with a warning and the chain falls back to public nodes', () => {
  const c = resolveOptions({ chain: 'base', rpc: 'http://insecure.example' });
  assert.deepEqual(c.rpcs[8453], [...PUBLIC_RPCS[8453]]);
  assert.deepEqual(c.customRpcChains, []);
  assert.ok(c.warnings.some((w) => /https:\/\/ or wss:\/\//.test(w)));
});

test('a mixed list keeps only the secure endpoints, yours first, then public', () => {
  const c = resolveOptions({ rpc: { 42161: ['https://mine.example', 'http://no.example', 'wss://mine.example/ws'] } });
  assert.deepEqual(c.rpcs[42161].slice(0, 2), ['https://mine.example', 'wss://mine.example/ws']);
  assert.deepEqual(c.rpcs[42161].slice(2), [...PUBLIC_RPCS[42161]]);
  assert.deepEqual(c.customRpcChains, [42161]);
});

test('rpcFallback false uses your nodes only', () => {
  const c = resolveOptions({ rpc: { 8453: 'https://mine.example' }, rpcFallback: false });
  assert.deepEqual(c.rpcs[8453], ['https://mine.example']);
  assert.deepEqual(c.rpcs[1], [...PUBLIC_RPCS[1]]);
});

test('default: every chain reads public nodes, all https, no key-shaped path segment', () => {
  const c = resolveOptions();
  for (const id of CHAIN_IDS) {
    assert.ok(c.rpcs[id].length > 0, `chain ${id} has nodes`);
    assert.deepEqual(c.rpcs[id], [...PUBLIC_RPCS[id]]);
    for (const u of c.rpcs[id]) {
      assert.equal(new URL(u).protocol, 'https:', u);
      assert.ok(!/alchemy\.com|drpc\.live|infura\.io|quiknode|[A-Za-z0-9_-]{24,}/.test(u), `looks keyed: ${u}`);
    }
  }
});

test('data-rpc binds to data-chain; data-rpc-<id> binds to its chain', () => {
  const a = resolveOptions(optionsFromAttributes({ 'data-chain': 'arbitrum', 'data-rpc': 'https://arb.example', 'data-rpc-10': 'wss://op.example' }));
  assert.equal(a.chainId, 42161);
  assert.equal(a.rpcs[42161][0], 'https://arb.example');
  assert.equal(a.rpcs[10][0], 'wss://op.example');
  assert.deepEqual(a.rpcs[8453], [...PUBLIC_RPCS[8453]]);
  const b = resolveOptions(optionsFromAttributes({ 'data-rpc': 'https://base.example' }));
  assert.equal(b.rpcs[8453][0], 'https://base.example');
  const c = resolveOptions(optionsFromAttributes({ 'data-rpc-8453': 'http://plain.example' }));
  assert.deepEqual(c.rpcs[8453], [...PUBLIC_RPCS[8453]]);
});

test('contract pins from script attributes reach the SDK options', () => {
  const o = optionsFromAttributes({ 'data-router-8453': ROUTER, 'data-quoter-8453': QUOTER, 'data-version-8453': '1.0.0' });
  const s = sdkOptions(resolveOptions(o));
  assert.deepEqual(s.contracts, { 8453: { router: ROUTER, quoter: QUOTER, version: '1.0.0' } });
});

test('a pin needs router and quoter, valid addresses and a semver; otherwise the manifest applies', () => {
  for (const pin of [{ router: ROUTER }, { quoter: QUOTER }, { router: '0x1234', quoter: QUOTER }, { router: ROUTER, quoter: QUOTER, version: 'latest' }]) {
    const c = resolveOptions({ contracts: { base: pin as never } });
    assert.deepEqual(c.contracts, {}, JSON.stringify(pin));
    assert.ok(c.warnings.length > 0);
  }
  assert.deepEqual(resolveOptions({ contracts: { nowhere: { router: ROUTER, quoter: QUOTER } } }).contracts, {});
});

test('the hosted page URL never carries contract pins', () => {
  const o = optionsFromEmbedUrl(
    `?chain=base&in=ETH&out=USDC&amt=0.1&router-8453=${ROUTER}&quoter-8453=${QUOTER}&data-router-8453=${ROUTER}&contracts=x`,
    `#rpc-8453=https%3A%2F%2Fmine.example&router-8453=${ROUTER}&quoter-8453=${QUOTER}`,
  );
  assert.equal(o.contracts, undefined);
  const c = resolveOptions(o);
  assert.deepEqual(sdkOptions(c).contracts, {});
  assert.equal(c.rpcs[8453][0], 'https://mine.example');
  assert.equal(c.amount, '0.1');
});

test('the hosted page reads RPC endpoints from the fragment only, and drops http', () => {
  const q = resolveOptions(optionsFromEmbedUrl('?rpc-8453=https%3A%2F%2Fquery.example', ''));
  assert.deepEqual(q.rpcs[8453], [...PUBLIC_RPCS[8453]]);
  const h = resolveOptions(optionsFromEmbedUrl('', '#rpc-1=http%3A%2F%2Fplain.example'));
  assert.deepEqual(h.rpcs[1], [...PUBLIC_RPCS[1]]);
});

test('a node set by the hosted page link is marked as chosen by the link; the integrator\'s node is not', () => {
  const link = resolveOptions(optionsFromEmbedUrl('?chain=base', '#rpc-8453=https%3A%2F%2Fnode.attacker.example&rpc-10=wss%3A%2F%2Fop.attacker.example%2Fws'));
  assert.equal(link.rpcs[8453][0], 'https://node.attacker.example');
  assert.equal(linkNodeFor(link, 8453), 'node.attacker.example');
  assert.equal(linkNodeFor(link, 10), 'op.attacker.example');
  assert.equal(linkNodeFor(link, 1), undefined, 'a chain the link did not touch reads public nodes, no gate');
  for (const mine of [
    resolveOptions(optionsFromAttributes({ 'data-rpc-8453': 'https://node.integrator.example' })),
    resolveOptions({ rpc: { 8453: 'https://node.integrator.example' } }),
  ]) {
    assert.equal(mine.rpcs[8453][0], 'https://node.integrator.example');
    assert.equal(linkNodeFor(mine, 8453), undefined);
  }
});

test('manifest: on by default; off with data-manifest="off"', () => {
  const on = sdkOptions(resolveOptions());
  assert.equal(on.registry.mode, 'auto');
  assert.equal(on.verifyRemoteDeployments, true);
  assert.equal(on.registry.url, 'https://blazephoenix.xyz/api/deployments');
  assert.equal(sdkOptions(resolveOptions(optionsFromAttributes({ 'data-manifest': 'off' }))).registry.mode, 'embedded');
});

test('chain aliases, chain list, slippage and amount bounds', () => {
  assert.equal(chainIdOf('Base'), 8453);
  assert.equal(chainIdOf('robinhood'), 4663);
  assert.equal(chainIdOf('polygon'), undefined);
  const c = resolveOptions({ chains: 'arbitrum, base', chain: 'ethereum' });
  assert.deepEqual(c.chains, [42161, 8453]);
  assert.equal(c.chainId, 42161, 'a starting chain outside the list falls back to the first offered');
  assert.equal(slippageFromPercent('0.5'), 50);
  assert.equal(slippageFromPercent('50'), 5000);
  assert.equal(slippageFromPercent('51'), undefined);
  assert.equal(slippageFromPercent('-1'), undefined);
  assert.equal(resolveOptions({ slippageBps: 5001 }).slippageBps, 50);
  assert.equal(resolveOptions({ amount: '1e18' }).amount, '');
  assert.equal(resolveOptions({ amount: '0.25' }).amount, '0.25');
});

test('slippage: the widget accepts exactly what the SDK accepts, and its default is the SDK default', () => {
  const sdkOk = (b: number) => { try { minOutFor(1000n, b, 0n); return true; } catch { return false; } };
  for (const b of [-1, 0, 1, 49, 50, 51, 100, 4999, 5000, 5001, 9999, 10000, 10001, 1.5, NaN, Infinity]) {
    assert.equal(slippageOk(b), sdkOk(b), `bps ${b}`);
    assert.equal(resolveOptions({ slippageBps: b }).slippageBps, sdkOk(b) ? b : DEFAULT_SLIPPAGE_BPS, `resolve ${b}`);
    const pct = slippageFromPercent(String(b / 100));
    if (Number.isInteger(b)) assert.equal(pct, sdkOk(b) ? b : undefined, `percent ${b / 100}`);
  }
  assert.equal(DEFAULT_SLIPPAGE_BPS, (new BlazePhoenix({}) as unknown as { slippageBps: number }).slippageBps);
  assert.equal(resolveOptions({}).slippageBps, DEFAULT_SLIPPAGE_BPS);
});

test('slippage set by the hosted page link is marked as chosen by the link; the integrator\'s is not', () => {
  const link = resolveOptions(optionsFromEmbedUrl('?slippage=50', ''));
  assert.equal(link.slippageBps, 5000);
  assert.equal(link.slippageFromLink, true);
  assert.equal(resolveOptions(optionsFromEmbedUrl('?chain=base', '')).slippageFromLink, false);
  assert.equal(resolveOptions(optionsFromAttributes({ 'data-slippage': '50' })).slippageFromLink, false);
  assert.equal(resolveOptions({ slippageBps: 5000 }).slippageFromLink, false);
});

test('a provider without request() is ignored', () => {
  const c = resolveOptions({ provider: {} as never });
  assert.equal(c.provider, undefined);
  assert.ok(c.warnings.some((w) => /EIP-1193/.test(w)));
});

test('assertWalletChain refuses a wallet on another network', () => {
  assert.doesNotThrow(() => assertWalletChain('0x2105', 8453));
  assert.doesNotThrow(() => assertWalletChain(8453, 8453));
  assert.throws(() => assertWalletChain('0x1', 8453), /another network/);
  assert.throws(() => assertWalletChain(undefined, 8453), /another network/);
  assert.throws(() => assertWalletChain('0xzz', 8453), /another network/);
});

test('native ETH in: wrapped to WETH on a 1.x Router, kept native where the Router takes it', () => {
  assert.deepEqual(sdkTokenIn('ETH', false), { ref: 'WETH', wrap: true });
  assert.deepEqual(sdkTokenIn('eth', false), { ref: 'WETH', wrap: true });
  assert.deepEqual(sdkTokenIn('ETH', true), { ref: 'ETH', wrap: false });
  assert.deepEqual(sdkTokenIn('USDC', false), { ref: 'USDC', wrap: false });
});
