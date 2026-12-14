// The swap that is finally sent is the one the user reviewed: same network, tokens, amount and
// account, and a signed minimum at least the reviewed one, in the same token. Offline: the SDK
// client and the wallet are stubs; the change the user makes while the approval is pending is
// simulated by the wallet stub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EMBEDDED_DEPLOYMENTS } from '@blazephoenix/sdk';
import { resolveOptions } from '../src/config.js';
import { Engine, sameOrder, type Order, type Review } from '../src/engine.js';

const ACCOUNT = '0x00000000000000000000000000000000000000a0' as const;
const USDC = '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913';
const WETH = '0x4200000000000000000000000000000000000006';
const THIN = '0x00000000000000000000000000000000000000ff';
const V1 = EMBEDDED_DEPLOYMENTS.versions.find((v) => v.version === '1.0.0')!.chains[8453]!;

const ORDER: Order = { chainId: 8453, tokenIn: USDC, tokenOut: WETH, amountIn: 1_000_000n, account: ACCOUNT, slippageBps: 50 };

interface Call { tokenIn: string; tokenOut: string; amountIn: bigint; chain: number; recipient: string }

/** A stub SDK client: buildSwap answers with a plan for what it was asked, minOut from `minOut`. */
function harness(opts: { minOut?: (c: Call) => bigint; quoteTokenOut?: (c: Call) => string } = {}) {
  const e = new Engine(resolveOptions({}));
  const calls: Call[] = [];
  const plan = (c: Call) => ({
    quote: { chainId: c.chain, tokenIn: c.tokenIn, tokenOut: opts.quoteTokenOut?.(c) ?? c.tokenOut, amountIn: c.amountIn, router: V1.router },
    recipient: c.recipient, minOut: opts.minOut?.(c) ?? 500n,
    tx: { chainId: c.chain, to: V1.router, data: `0x${c.tokenOut.slice(2)}` as `0x${string}`, value: 0n },
    approval: { tx: { chainId: c.chain, to: c.tokenIn, data: '0x095ea7b3', value: 0n } },
    simulation: { ok: true },
  });
  (e as unknown as { bp: unknown }).bp = {
    resolveDeployment: async () => ({ chainId: 8453, version: '1.0.0', status: 'live', contracts: { ...V1 }, source: 'embedded' }),
    buildSwap: async (c: Call) => { calls.push(c); return plan(c); },
    rpc: { client: async () => ({ waitForTransactionReceipt: async () => ({ status: 'success' }) }) },
  };
  return { e, calls };
}

/** A wallet stub on Base that runs `onApprove` when the approval is sent. */
function wallet(onApprove: () => void = () => {}) {
  const sent: { to: string; data: string }[] = [];
  return {
    sent,
    provider: {
      request: async ({ method, params }: { method: string; params?: unknown }) => {
        if (method === 'eth_chainId') return '0x2105';
        if (method === 'eth_sendTransaction') {
          const tx = (params as { to: string; data: string }[])[0];
          sent.push(tx);
          if (tx.data === '0x095ea7b3') onApprove();
          return `0x${String(sent.length).padStart(64, '0')}`;
        }
        throw new Error(`unexpected ${method}`);
      },
    },
  };
}

test('sameOrder: any field changed is another order', () => {
  assert.equal(sameOrder(ORDER, { ...ORDER }), true);
  assert.equal(sameOrder(ORDER, { ...ORDER, tokenOut: WETH.toLowerCase(), account: ACCOUNT.toUpperCase().replace('0X', '0x') as never }), true);
  for (const change of [{ chainId: 10 }, { tokenIn: THIN }, { tokenOut: THIN }, { amountIn: ORDER.amountIn + 1n }, { account: '0x00000000000000000000000000000000000000a1' }, { slippageBps: 51 }, { userMinOut: 1n }]) {
    assert.equal(sameOrder(ORDER, { ...ORDER, ...change } as Order), false, JSON.stringify(change, (_k, v) => typeof v === 'bigint' ? `${v}` : v));
  }
  assert.equal(sameOrder(undefined, ORDER), false);
});

test('a token changed while the approval is pending does not reach the swap', async () => {
  const { e, calls } = harness();
  const r = await e.review(ORDER);
  let live: Order = { ...ORDER };
  const w = wallet(() => { live = { ...ORDER, tokenOut: THIN }; });
  const { plan } = await e.execute(r, { provider: w.provider, live: () => live, status: () => {} });
  const final = calls.at(-1)!;
  assert.equal(final.tokenOut, WETH);
  assert.equal(final.tokenIn, USDC);
  assert.equal(final.amountIn, ORDER.amountIn);
  assert.equal(final.chain, 8453);
  assert.equal(final.recipient, ACCOUNT);
  assert.equal(plan.quote.tokenOut, WETH);
  assert.equal(w.sent.at(-1)!.data, `0x${WETH.slice(2)}`, 'the swap sent is the reviewed one');
});

test('a card that no longer shows the reviewed order sends nothing', async () => {
  const { e, calls } = harness();
  const r = await e.review(ORDER);
  const before = calls.length;
  for (const live of [{ ...ORDER, tokenOut: THIN }, { ...ORDER, chainId: 10 as const }, { ...ORDER, amountIn: 2n }, undefined]) {
    const w = wallet();
    await assert.rejects(e.execute(r, { provider: w.provider, live: () => live, status: () => {} }), /changed since you reviewed/);
    assert.equal(w.sent.length, 0);
  }
  assert.equal(calls.length, before, 'no swap was rebuilt');
});

test('the final minimum is compared in the reviewed token only', async () => {
  // The rebuilt plan names another output token with a larger minimum: refused, not compared.
  let n = 0;
  const { e } = harness({ quoteTokenOut: (c) => (n++ === 0 ? c.tokenOut : THIN), minOut: () => (n <= 1 ? 500n : 10n ** 30n) });
  const r = await e.review(ORDER);
  const w = wallet();
  await assert.rejects(e.execute(r, { provider: w.provider, live: () => ({ ...ORDER }), status: () => {} }), /not the one you reviewed/);
  assert.equal(w.sent.some((t) => t.data === `0x${WETH.slice(2)}` || t.data === `0x${THIN.slice(2)}`), false, 'no swap sent');
});

test('the final minimum never drops below the reviewed one; equal or above is sent', async () => {
  for (const [final, ok] of [[499n, false], [500n, true], [501n, true]] as const) {
    let n = 0;
    const { e } = harness({ minOut: () => (n++ === 0 ? 500n : final) });
    const r = await e.review(ORDER);
    const w = wallet();
    const run = e.execute(r, { provider: w.provider, live: () => ({ ...ORDER }), status: () => {} });
    if (ok) await run; else await assert.rejects(run, /drop below/);
    assert.equal(w.sent.length, ok ? 2 : 1, `final ${final}`);
  }
});

test('Review keeps the order it was built for', async () => {
  const { e } = harness();
  const r: Review = await e.review(ORDER);
  assert.equal(sameOrder(r.order, ORDER), true);
});
