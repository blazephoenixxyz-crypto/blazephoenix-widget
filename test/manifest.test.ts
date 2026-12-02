// Addresses: the published manifest by default (so a new deployment reaches the widget with no
// new release), the SDK's embedded snapshot when the manifest is unreachable, the integrator's
// pins over both. Offline: the manifest fetch is a stub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Registry, EMBEDDED_DEPLOYMENTS } from '@blazephoenix/sdk';
import { resolveOptions, sdkOptions, type WidgetOptions } from '../src/config.js';

const Z = '0x0000000000000000000000000000000000000000';
const V2 = {
  core: '0x0000000000000000000000000000000000000c0e', hub: '0x00000000000000000000000000000000000000a1',
  solver: '0x00000000000000000000000000000000000000b2', router: '0x00000000000000000000000000000000000000c3',
  quoter: '0x00000000000000000000000000000000000000d4',
};
const V1_BASE = EMBEDDED_DEPLOYMENTS.versions.find((v) => v.version === '1.0.0')!.chains[8453]!;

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

test('manifest publishes 2.0.0: the widget switches to it with no new release', async () => {
  const r = registryFor({}, ok(manifest(V2)));
  await r.ready();
  const d = r.resolve(8453);
  assert.equal(d.version, '2.0.0');
  assert.equal(d.contracts.router, V2.router);
  assert.equal(d.contracts.quoter, V2.quoter);
  assert.equal(d.source, 'remote');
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
