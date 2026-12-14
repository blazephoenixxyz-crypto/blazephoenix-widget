// =============================================================================
//  Engine: quotes and swap plans through @blazephoenix/sdk, and the wallet calls.
//
//  What the SDK does (see its client.ts): quote() and buildSwap() resolve the
//  deployment for the chain (manifest + your pins), read the Quoter on the node
//  you configured, and check the route. buildSwap() returns the Router calldata,
//  the signed minimum (plan.minOut) and the approval it needs (exact amount).
//  On 1.x the Router takes ERC-20s only: native ETH is wrapped to WETH first,
//  and a swap to ETH delivers WETH. The widget therefore offers WETH, not ETH,
//  as the output.
// =============================================================================

import { BlazePhoenix, BlazeError, EMBEDDED_DEPLOYMENTS, buildWrapTx, featuresOf, type Quote, type SwapPlan } from '@blazephoenix/sdk';
import { assertWalletChain, sdkOptions, type Address, type ChainId, type Eip1193Provider, type ResolvedConfig } from './config.js';

export interface TxStep {
  kind: 'wrap' | 'approve' | 'swap';
  chainId: number;
  to: Address;
  data: `0x${string}`;
  value: bigint;
}

/** What the user orders: frozen at review, and the only input of the swap that is finally sent. */
export interface Order {
  chainId: ChainId;
  tokenIn: string;
  tokenOut: string;
  amountIn: bigint;
  account: Address;
  slippageBps: number;
  userMinOut?: bigint;
}

/** Same order: same network, tokens, amount, account, slippage and own minimum. */
export function sameOrder(a: Order | undefined, b: Order | undefined): boolean {
  return !!a && !!b && a.chainId === b.chainId && a.tokenIn.toLowerCase() === b.tokenIn.toLowerCase()
    && a.tokenOut.toLowerCase() === b.tokenOut.toLowerCase() && a.amountIn === b.amountIn
    && a.account.toLowerCase() === b.account.toLowerCase() && a.slippageBps === b.slippageBps
    && (a.userMinOut ?? 0n) === (b.userMinOut ?? 0n);
}

export interface Review {
  /** The order as reviewed. */
  order: Order;
  plan: SwapPlan;
  /** Native ETH in on a Router without native entry: wrap first, then swap WETH. */
  wrapFirst: boolean;
  steps: TxStep[];
}

const toHex = (n: bigint) => `0x${n.toString(16)}`;

/** The token the SDK should see: 'ETH' stays native only where the Router takes it. */
export function sdkTokenIn(token: string, nativeEntry: boolean): { ref: string; wrap: boolean } {
  if (token.toUpperCase() === 'ETH' && !nativeEntry) return { ref: 'WETH', wrap: true };
  return { ref: token, wrap: false };
}

/** Plain-language text for the SDK's error codes the user can act on. */
export function explain(e: unknown): string {
  const code = e instanceof BlazeError ? e.code : (e as { code?: string })?.code;
  const msg = (e as Error)?.message ?? String(e);
  switch (code) {
    case 'min_implausible':
      return 'Your minimum is below what this quote allows at the current slippage. To accept less, raise the slippage.';
    case 'min_above_exact':
      return 'Your minimum is above what this swap can deliver right now, so it would revert. Lower it or refresh the quote.';
    case 'no_route':
      return 'No route for this pair and amount on this network.';
    case 'not_deployed':
      return 'BlazePhoenix is not deployed on this network for the selected version.';
    case 'deployment_unverified':
      return 'The published contracts for this network did not pass the on-chain check on your node, so the widget will not use them.';
    case 'rpc_error':
      return 'The network node did not answer. Try again, or set your own node.';
    case 'execution_mismatch':
      return 'The quote and the dry-run of the same route disagree too much. Try again in a moment.';
    case 'not_executable':
      return 'This swap would revert if sent now. Nothing was sent.';
    default:
      if (/user (rejected|denied)|4001/i.test(msg)) return 'Request rejected in the wallet.';
      return msg.split('\n')[0].slice(0, 240);
  }
}

type Deployment = Awaited<ReturnType<BlazePhoenix['resolveDeployment']>>;
const CONTRACT_KEYS = ['core', 'hub', 'solver', 'router', 'quoter'] as const;

/**
 * The deployment a swap may use: the integrator's own pins (source 'override', never read from
 * the hosted page's URL), or a set equal, address by address, to the one pinned in the SDK this
 * widget ships with for that version and chain. Anything else is refused.
 */
export function pinnedDeployment(dep: Deployment): Deployment {
  if (dep.source === 'override') return dep;
  const pin = EMBEDDED_DEPLOYMENTS.versions.find((v) => v.version === dep.version)?.chains[dep.chainId];
  const same = !!pin && CONTRACT_KEYS.every((k) => pin[k].toLowerCase() === dep.contracts[k].toLowerCase());
  if (!same) throw new Error(`The contracts for chain ${dep.chainId} (v${dep.version}) are not the ones built into this widget, so it will not use them.`);
  return dep;
}

export class Engine {
  readonly bp: BlazePhoenix;

  constructor(cfg: ResolvedConfig) {
    this.bp = new BlazePhoenix(sdkOptions(cfg));
  }

  /** Which deployment a chain uses right now (SDK pins or the integrator's), no RPC. */
  async deployment(chainId: ChainId) {
    return pinnedDeployment(await this.bp.resolveDeployment({ chain: chainId }));
  }

  async quote(chainId: ChainId, tokenIn: string, tokenOut: string, amountIn: bigint): Promise<Quote> {
    await this.deployment(chainId);
    return this.bp.quote({ chain: chainId, tokenIn, tokenOut, amountIn });
  }

  /** USD value of `amount` (SDK usdValue: routed into USDC, or USDG on Robinhood Chain, impact
   *  included); null when not measured. */
  async usd(chainId: ChainId, token: string, amount: bigint): Promise<string | null> {
    const v = await this.bp.usdValue({ chain: chainId, token, amountIn: amount });
    return v.usdValue === null ? null : v.usd;
  }

  async tokenInfo(chainId: ChainId, address: string) {
    return this.bp.tokenInfo(chainId, address);
  }

  async balance(chainId: ChainId, token: string, owner: Address): Promise<bigint> {
    const client = await this.bp.rpc.client(chainId);
    if (token.toUpperCase() === 'ETH') return client.getBalance({ address: owner });
    return client.readContract({
      address: token as Address,
      abi: [{ type: 'function', name: 'balanceOf', stateMutability: 'view', inputs: [{ name: 'a', type: 'address' }], outputs: [{ name: '', type: 'uint256' }] }],
      functionName: 'balanceOf',
      args: [owner],
    }) as Promise<bigint>;
  }

  /** Build what the user reviews: the plan with its signed minimum, and every transaction in order. */
  async review(p: Order): Promise<Review> {
    const dep = await this.deployment(p.chainId);
    const { ref, wrap } = sdkTokenIn(p.tokenIn, featuresOf(dep.version).nativeEntry);
    const plan = await this.bp.buildSwap({
      chain: p.chainId, tokenIn: ref, tokenOut: p.tokenOut, amountIn: p.amountIn,
      recipient: p.account, from: p.account, slippageBps: p.slippageBps,
      ...(p.userMinOut !== undefined && p.userMinOut > 0n ? { userMinOut: p.userMinOut } : {}),
    });
    const steps: TxStep[] = [];
    if (wrap) {
      const w = buildWrapTx(p.chainId, p.amountIn);
      steps.push({ kind: 'wrap', chainId: w.chainId, to: w.to, data: w.data, value: w.value });
    }
    if (plan.approval) {
      const a = plan.approval.tx;
      steps.push({ kind: 'approve', chainId: a.chainId, to: a.to, data: a.data, value: a.value });
    }
    steps.push({ kind: 'swap', chainId: plan.tx.chainId, to: plan.tx.to, data: plan.tx.data, value: plan.tx.value });
    return { order: { ...p }, plan, wrapFirst: wrap, steps };
  }

  /**
   * After the wrap or the approval are mined, the swap is rebuilt fresh (new deadline, same
   * block state as the send) and dry-run from the payer. The signed minimum never drops below
   * the one the user reviewed: when the market moved up, the SDK's new floor (higher) applies.
   * Built from the reviewed order only, never from what the card shows now; the rebuilt plan
   * must name the same network, tokens, amount, Router and recipient before the minimums are
   * compared, so they are compared in the same token.
   */
  async finalSwap(r: Review): Promise<SwapPlan> {
    const p = r.order;
    const dep = await this.deployment(p.chainId);
    const { ref } = sdkTokenIn(p.tokenIn, featuresOf(dep.version).nativeEntry);
    const base = {
      chain: p.chainId, tokenIn: ref, tokenOut: p.tokenOut, amountIn: p.amountIn,
      recipient: p.account, from: p.account, slippageBps: p.slippageBps, simulate: true,
    };
    let plan: SwapPlan;
    try {
      plan = await this.bp.buildSwap({ ...base, userMinOut: r.plan.minOut });
    } catch (e) {
      if (!(e instanceof BlazeError) || e.code !== 'min_implausible') throw e;
      plan = await this.bp.buildSwap(base);
    }
    const a = plan.quote;
    const b = r.plan.quote;
    const same = a.chainId === b.chainId && a.tokenIn.toLowerCase() === b.tokenIn.toLowerCase()
      && a.tokenOut.toLowerCase() === b.tokenOut.toLowerCase() && a.amountIn === b.amountIn
      && a.router.toLowerCase() === b.router.toLowerCase() && plan.recipient.toLowerCase() === r.plan.recipient.toLowerCase()
      && plan.tx.chainId === r.plan.tx.chainId && plan.tx.to.toLowerCase() === r.plan.tx.to.toLowerCase();
    if (!same) throw new Error('The swap rebuilt for sending is not the one you reviewed. Nothing was sent for it; review the swap again.');
    if (plan.minOut < r.plan.minOut) throw new Error('The signed minimum would drop below the one you reviewed. Review the swap again.');
    if (plan.simulation && !plan.simulation.ok) throw new BlazeError('not_executable', 'dry-run reverted');
    return plan;
  }

  /**
   * Confirm a reviewed swap: the wallet moves to the reviewed network, the wrap and approval are
   * sent, then the swap is rebuilt from the reviewed order and sent. `live` is what the card shows
   * now; it must equal the reviewed order when the user confirms, and is never read again, so a
   * change made while the approval is pending cannot reach the swap.
   */
  async execute(r: Review, ctx: {
    provider: Eip1193Provider;
    live: () => Order | undefined;
    status: (step: TxStep['kind'] | 'switch' | 'check', plan?: SwapPlan) => void;
  }): Promise<{ hash: `0x${string}`; plan: SwapPlan }> {
    if (!sameOrder(ctx.live(), r.order)) throw new Error('The order changed since you reviewed it. Review the swap again.');
    const from = r.order.account;
    ctx.status('switch');
    await switchChain(ctx.provider, r.order.chainId);
    for (const step of r.steps.filter((s) => s.kind !== 'swap')) {
      ctx.status(step.kind);
      await this.send(ctx.provider, from, step);
    }
    ctx.status('check');
    const plan = await this.finalSwap(r);
    ctx.status('swap', plan);
    const hash = await this.send(ctx.provider, from, { kind: 'swap', chainId: plan.tx.chainId, to: plan.tx.to, data: plan.tx.data, value: plan.tx.value });
    return { hash, plan };
  }

  /** Send one transaction from the wallet, after checking it is on the right chain; wait for it. */
  async send(provider: Eip1193Provider, from: Address, step: TxStep): Promise<`0x${string}`> {
    assertWalletChain(await provider.request({ method: 'eth_chainId' }), step.chainId);
    const hash = (await provider.request({
      method: 'eth_sendTransaction',
      params: [{ from, to: step.to, data: step.data, value: toHex(step.value) }],
    })) as `0x${string}`;
    const client = await this.bp.rpc.client(step.chainId);
    const receipt = await client.waitForTransactionReceipt({ hash, timeout: 180_000 });
    if (receipt.status !== 'success') throw new Error(`Transaction ${hash} reverted.`);
    return hash;
  }
}

/** Ask the wallet to move to a chain; resolves once it reports that chain. */
export async function switchChain(provider: Eip1193Provider, chainId: number): Promise<void> {
  const current = await provider.request({ method: 'eth_chainId' });
  try {
    assertWalletChain(current, chainId);
    return;
  } catch { /* switch below */ }
  await provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: toHex(BigInt(chainId)) }] });
  assertWalletChain(await provider.request({ method: 'eth_chainId' }), chainId);
}
