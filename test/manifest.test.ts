// Addresses: only the sets pinned in the SDK this widget ships with, or the integrator's own pins.
// The published manifest is an unsigned document: it can neither move a pinned address nor
// introduce a version the SDK does not pin. Offline: the manifest fetch is a stub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Registry, EMBEDDED_DEPLOYMENTS } from '@blazephoenix/sdk';
import { resolveOptions, sdkOptions, CHAIN_IDS, type WidgetOptions } from '../src/config.js';
import { Engine, pinnedDeployment } from '../src/engine.js';

const Z = '0x0000000000000000000000000000000000000000';
const V2 = {
  core: '0x0000000000000000000000000000000000000c0e', hub: '0x00000000000000000000000000000000000000a1',
  solver: '0x00000000000000000000000000000000000000b2', router: '0x00000000000000000000000000000000000000c3',
  quoter: '0x00000000000000000000000000000000000000d4',
};
const V1_BASE = EMBEDDED_DEPLOYMENTS.versions.find((v) => v.version === '1.0.0')!.chains[8453]!;
const isZero = (a: string) => /^0x0{40}$/i.test(a);
/** The newest version whose router and quoter the SDK itself pins on this chain. */
function pinned(chainId: number) {
  const v = EMBEDDED_DEPLOYMENTS.versions
    .filter((x) => { const c = x.chains[chainId as 8453]; return c && !isZero(c.router) && !isZero(c.quoter); })
    .sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }))[0]!;
  return { version: v.version, contracts: v.chains[chainId as 8453]! };
}

function manifest(v2Base: typeof V2 | null, v1Patch: Record<string, string> = {}) {
  return {
    schema: 1,
    updatedAt: '2026-12-02',
    versions: [
      { version: '2.0.0', status: v2Base ? 'live' : 'pending', chains: { 8453: v2Base ?? { core: Z, hub: Z, solver: Z, router: Z, quoter: Z } } },
      { version: '1.0.0', status: 'live', chains: { 8453: { ...V1_BASE, ...v1Patch } } },
    ],
  };
}

function registryFor(opts: WidgetOptions, fetchFn: typeof fetch, warn: string[] = []) {
  const s = sdkOptions(resolveOptions(opts));
  return new Registry({ ...s.registry, fetchFn, onWarning: (m: string) => warn.push(m) } as never, s.contracts as never);
}

const ok = (body: unknown): typeof fetch => (async () => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch;
const down: typeof fetch = (async () => { throw new TypeError('network down'); }) as typeof fetch;

test('manifest still pending on 2.0.0: the live 1.0.0 set is used', async () => {
  const r = registryFor({}, ok(manifest(null)));
  await r.ready();
  const d = r.resolve(8453);
  assert.equal(d.version, '1.0.0');
  assert.equal(d.contracts.router, V1_BASE.router);
});

test('a version only the manifest publishes is not used: the set the SDK pins stays', async () => {
  const warn: string[] = [];
  const r = registryFor({}, ok(manifest(V2)), warn);
  await r.ready();
  const d = r.resolve(8453);
  const p = pinned(8453);
  assert.equal(d.version, p.version);
  assert.equal(d.contracts.router, p.contracts.router);
  assert.equal(d.contracts.quoter, p.contracts.quoter);
  assert.equal(d.source, 'embedded');
});

test('a manifest announcing a newer version on every chain changes no chain', async () => {
  const all = Object.fromEntries(CHAIN_IDS.map((id) => [id, V2]));
  for (const version of ['2.0.0', '2.0.1', '3.0.0']) {
    const r = registryFor({}, ok({ schema: 1, updatedAt: '2026-12-14', versions: [{ version, status: 'live', chains: all }] }));
    await r.ready();
    for (const id of CHAIN_IDS) {
      const p = pinned(id);
      const d = r.resolve(id);
      assert.equal(d.version, p.version, `${version} on ${id}`);
      assert.deepEqual(d.contracts, { ...p.contracts }, `${version} on ${id}`);
    }
  }
});

test('pinnedDeployment: a set that differs from the SDK pins is refused; an integrator override is the integrator\'s', () => {
  for (const id of CHAIN_IDS) {
    const p = pinned(id);
    const ok1 = { chainId: id, version: p.version, status: 'live', contracts: { ...p.contracts }, source: 'embedded' } as const;
    assert.doesNotThrow(() => pinnedDeployment(ok1 as never));
    for (const k of ['router', 'quoter', 'solver', 'hub', 'core'] as const) {
      const bad = { ...ok1, contracts: { ...p.contracts, [k]: '0x00000000000000000000000000000000000000ee' } };
      assert.throws(() => pinnedDeployment(bad as never), /built into/, `${k} on ${id}`);
    }
    assert.throws(() => pinnedDeployment({ ...ok1, version: '2.0.1', contracts: V2 } as never), /built into/);
    assert.doesNotThrow(() => pinnedDeployment({ ...ok1, status: 'custom', source: 'override', contracts: { ...p.contracts, router: V2.router } } as never));
  }
});

test('Engine.deployment and Engine.quote refuse a set the SDK does not pin', async () => {
  const e = new Engine(resolveOptions({}));
  let quoted = 0;
  (e as unknown as { bp: unknown }).bp = {
    resolveDeployment: async () => ({ chainId: 8453, version: '2.0.1', status: 'live', contracts: V2, source: 'remote' }),
    quote: async () => { quoted++; return {}; },
  };
  await assert.rejects(e.deployment(8453), /built into/);
  await assert.rejects(e.quote(8453, 'WETH', 'USDC', 1n), /built into/);
  assert.equal(quoted, 0, 'no quote is read from an unpinned set');
});

test('manifest unreachable: falls back to the embedded snapshot, with a warning', async () => {
  const warn: string[] = [];
  const r = registryFor({}, down, warn);
  await r.ready();
  const d = r.resolve(8453);
  assert.equal(d.version, '1.0.0');
  assert.equal(d.contracts.router, V1_BASE.router);
  assert.ok(warn.length > 0, 'a warning is raised');
});

test('a manifest cannot move a pinned 1.0.0 address', async () => {
  const warn: string[] = [];
  const r = registryFor({}, ok(manifest(null, { router: '0x00000000000000000000000000000000000000ee' })), warn);
  await r.ready();
  assert.equal(r.resolve(8453).contracts.router, V1_BASE.router);
  assert.ok(warn.length > 0, 'a warning is raised');
});

test('the integrator\'s pins win over the manifest, 2.0.0 included', async () => {
  const mine = { router: '0x1111111111111111111111111111111111111111', quoter: '0x2222222222222222222222222222222222222222', version: '1.0.0' } as const;
  const r = registryFor({ contracts: { base: mine } }, ok(manifest(V2)));
  await r.ready();
  const d = r.resolve(8453);
  assert.equal(d.source, 'override');
  assert.equal(d.contracts.router, mine.router);
  assert.equal(d.contracts.quoter, mine.quoter);
  assert.equal(d.version, '1.0.0');
  assert.notEqual(r.resolve(42161).source, 'override', 'other chains keep the manifest');
});

test('manifest off: no fetch at all, embedded snapshot only', async () => {
  let calls = 0;
  const counting = (async () => { calls++; return new Response('{}'); }) as typeof fetch;
  const r = registryFor({ manifest: false }, counting);
  await r.ready();
  assert.equal(calls, 0);
  assert.equal(r.resolve(8453).version, '1.0.0');
});
