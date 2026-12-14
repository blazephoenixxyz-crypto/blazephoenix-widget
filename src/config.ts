// =============================================================================
//  Configuration: everything the integrator can set, parsed and validated here
//  with no DOM and no network, so every rule has a unit test.
//
//  Rules:
//   • RPC endpoints are https:// or wss:// only. Anything else is dropped and
//     reported as a warning; the chain then uses public nodes.
//   • An endpoint read from the hosted page's URL was chosen by whoever wrote the
//     link, not by BlazePhoenix nor by the visitor. It is kept apart (linkRpc) so
//     the card can make the visitor accept that node before any review.
//   • Without an endpoint of yours, a chain reads public nodes only. The widget
//     ships no API keys.
//   • Contract addresses are the ones pinned in the @blazephoenix/sdk release this
//     widget ships with. The deployment manifest BlazePhoenix publishes is an
//     unsigned document: it can neither move a pinned address nor add a version
//     the SDK does not pin. Addresses you pin win, chain by chain.
//   • Pins are accepted from the host page only (script attributes or the
//     JavaScript API), never from the URL of the hosted iframe page.
// =============================================================================

import { minOutFor } from '@blazephoenix/sdk';

export const SITE = 'https://blazephoenix.xyz';
export const MANIFEST_URL = `${SITE}/api/deployments`;
export const REPO_URL = 'https://github.com/blazephoenixxyz-crypto/blazephoenix-widget';

export type ChainId = 1 | 8453 | 10 | 42161 | 4663;
export const CHAIN_IDS: readonly ChainId[] = [8453, 1, 10, 42161, 4663];

export const CHAIN_NAMES: Record<ChainId, string> = {
  8453: 'Base',
  1: 'Ethereum',
  10: 'Optimism',
  42161: 'Arbitrum',
  4663: 'Robinhood Chain',
};

export const EXPLORERS: Record<ChainId, string> = {
  8453: 'https://basescan.org',
  1: 'https://etherscan.io',
  10: 'https://optimistic.etherscan.io',
  42161: 'https://arbiscan.io',
  4663: 'https://robinhoodchain.blockscout.com',
};

const ALIASES: Record<string, ChainId> = {
  '1': 1, eth: 1, ethereum: 1, mainnet: 1,
  '8453': 8453, base: 8453,
  '10': 10, op: 10, optimism: 10,
  '42161': 42161, arb: 42161, arbitrum: 42161, 'arbitrum-one': 42161,
  '4663': 4663, rh: 4663, robinhood: 4663, 'robinhood-chain': 4663,
};

/** Public nodes, no keys: the same public list the BlazePhoenix app uses. */
export const PUBLIC_RPCS: Record<ChainId, readonly string[]> = {
  8453: ['https://mainnet.base.org', 'https://base-rpc.publicnode.com', 'https://base.llamarpc.com', 'https://base.drpc.org', 'https://1rpc.io/base'],
  1: ['https://ethereum-rpc.publicnode.com', 'https://eth.llamarpc.com', 'https://cloudflare-eth.com', 'https://rpc.ankr.com/eth', 'https://1rpc.io/eth', 'https://eth.drpc.org'],
  10: ['https://mainnet.optimism.io', 'https://optimism-rpc.publicnode.com', 'https://optimism.llamarpc.com', 'https://optimism.drpc.org', 'https://1rpc.io/op'],
  42161: ['https://arb1.arbitrum.io/rpc', 'https://arbitrum-one-rpc.publicnode.com', 'https://arbitrum.llamarpc.com', 'https://arbitrum.drpc.org', 'https://1rpc.io/arb'],
  4663: ['https://rpc.mainnet.chain.robinhood.com'],
};

const ADDR = /^0x[0-9a-fA-F]{40}$/;
const SEMVER = /^\d+\.\d+\.\d+$/;
const AMOUNT = /^\d{1,30}(\.\d{1,18})?$/;
const SYMBOL = /^[A-Za-z][A-Za-z0-9.]{0,15}$/;

export type Address = `0x${string}`;

export interface ContractPin {
  router?: Address;
  quoter?: Address;
  hub?: Address;
  solver?: Address;
  core?: Address;
  /** Protocol version these contracts speak, e.g. "1.0.0" or "2.0.0". */
  version?: string;
}

/** A token the integrator adds to the picker. */
export interface ExtraToken {
  chainId: number;
  address: string;
  symbol: string;
  decimals: number;
  name?: string;
}

/** EIP-1193: the one method the widget needs, plus optional events. */
export interface Eip1193Provider {
  request(args: { method: string; params?: unknown[] | object }): Promise<unknown>;
  on?(event: string, listener: (...args: any[]) => void): unknown;
  removeListener?(event: string, listener: (...args: any[]) => void): unknown;
}

export interface WidgetOptions {
  /** Starting network: an id (8453) or a name (base, ethereum, optimism, arbitrum, robinhood). */
  chain?: string | number;
  /** Networks offered in the selector (default: all five). */
  chains?: (string | number)[] | string;
  /** Your node(s). A string or list binds to `chain`; a map is per chain ({ 8453: 'https://…' }). */
  rpc?: string | string[] | Record<string, string | string[]>;
  /** Endpoints that came from a link (the hosted page's URL fragment). Used like `rpc`, but the
   *  visitor must accept the node before reviewing a swap: whoever wrote the link chose it. */
  linkRpc?: Record<string, string | string[]>;
  /** Fall back to public nodes when yours fail (default true). */
  rpcFallback?: boolean;
  /** Your contract addresses per chain: they win over the manifest. Router and Quoter together. */
  contracts?: Record<string, ContractPin>;
  /** Read the published deployment manifest (default true). false: only the SDK's embedded snapshot. */
  manifest?: boolean;
  tokenIn?: string;
  tokenOut?: string;
  amount?: string;
  /** Default slippage in basis points (default 50 = 0.5%). */
  slippageBps?: number;
  /** Set by optionsFromEmbedUrl: the slippage came from a link, so above the default it must be accepted. */
  slippageFromLink?: boolean;
  theme?: 'dark' | 'light';
  /** The host site's wallet (EIP-1193). When set, the widget uses it instead of its own connect button. */
  provider?: Eip1193Provider;
  /** With a host provider: follow its network (default true). */
  followProviderChain?: boolean;
  tokens?: ExtraToken[];
}

export interface ResolvedConfig {
  chainId: ChainId;
  chains: ChainId[];
  /** Per chain, in the order they are tried: yours first, then public unless rpcFallback is false. */
  rpcs: Record<ChainId, string[]>;
  customRpcChains: ChainId[];
  /** Per chain, the endpoints that came from a link (subset of rpcs). */
  linkRpcs: Partial<Record<ChainId, string[]>>;
  contracts: Partial<Record<ChainId, ContractPin>>;
  manifest: boolean;
  tokenIn: string;
  tokenOut: string;
  amount: string;
  slippageBps: number;
  /** The slippage was chosen by the link that opened the hosted page. */
  slippageFromLink: boolean;
  theme: 'dark' | 'light';
  provider?: Eip1193Provider;
  followProviderChain: boolean;
  tokens: ExtraToken[];
  warnings: string[];
}

export function chainIdOf(v: unknown): ChainId | undefined {
  if (v === undefined || v === null) return undefined;
  const k = String(v).trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(ALIASES, k) ? ALIASES[k] : undefined;
}

/** https:// or wss:// only. */
export function isRpcUrl(v: unknown): boolean {
  if (typeof v !== 'string') return false;
  try {
    const u = new URL(v.trim());
    return (u.protocol === 'https:' || u.protocol === 'wss:') && u.hostname.length > 0;
  } catch {
    return false;
  }
}

/** Valid endpoints from a string (comma or space separated) or a list; the rest go to warnings. */
export function rpcList(v: unknown, warnings: string[], where: string): string[] {
  const raw = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[\s,]+/) : [];
  const out: string[] = [];
  for (const r of raw) {
    if (typeof r !== 'string' || !r.trim()) continue;
    if (isRpcUrl(r)) out.push(r.trim());
    else warnings.push(`${where}: ignored an endpoint that is not https:// or wss://`);
  }
  return out;
}

export function isAddress(v: unknown): v is Address {
  return typeof v === 'string' && ADDR.test(v);
}

/** A token reference: a 0x address or a symbol (resolved against the list later). */
export function tokenRef(v: unknown): string | undefined {
  if (typeof v !== 'string') return undefined;
  const s = v.trim();
  return ADDR.test(s) || SYMBOL.test(s) ? s : undefined;
}

export function amountOk(v: unknown): v is string {
  return typeof v === 'string' && AMOUNT.test(v.trim());
}

/** The SDK's default slippage (its client uses 50 bps when none is given). A test pins the two together. */
export const DEFAULT_SLIPPAGE_BPS = 50;

/** A slippage in bps the SDK accepts: the bound is the SDK's own rule (minOutFor), not a second copy here. */
export function slippageOk(bps: unknown): bps is number {
  if (typeof bps !== 'number') return false;
  try { minOutFor(1n, bps, 0n); return true; } catch { return false; }
}

/** "0.5" (percent) → 50 bps, when the SDK accepts it. */
export function slippageFromPercent(v: unknown): number | undefined {
  if (typeof v !== 'string' && typeof v !== 'number') return undefined;
  const s = String(v).trim();
  if (!s) return undefined;
  const bps = Math.round(Number(s) * 100);
  return slippageOk(bps) ? bps : undefined;
}

function pinOf(p: unknown, key: string, warnings: string[]): ContractPin | undefined {
  if (!p || typeof p !== 'object') return undefined;
  const o = p as Record<string, unknown>;
  const pin: ContractPin = {};
  for (const k of ['router', 'quoter', 'hub', 'solver', 'core'] as const) {
    if (o[k] === undefined || o[k] === '') continue;
    if (!isAddress(o[k])) {
      warnings.push(`contracts.${key}.${k} is not a 0x address: pin ignored`);
      return undefined;
    }
    pin[k] = o[k] as Address;
  }
  if (o.version !== undefined && o.version !== '') {
    if (typeof o.version !== 'string' || !SEMVER.test(o.version)) {
      warnings.push(`contracts.${key}.version must look like 1.0.0: pin ignored`);
      return undefined;
    }
    pin.version = o.version;
  }
  if (!pin.router || !pin.quoter) {
    warnings.push(`contracts.${key} needs both router and quoter: pin ignored, the manifest applies`);
    return undefined;
  }
  return pin;
}

export function resolveOptions(o: WidgetOptions = {}): ResolvedConfig {
  const warnings: string[] = [];
  let chains: ChainId[] = [...CHAIN_IDS];
  if (o.chains !== undefined) {
    const list = Array.isArray(o.chains) ? o.chains : String(o.chains).split(/[\s,]+/);
    const picked = list.map(chainIdOf).filter((x): x is ChainId => x !== undefined);
    if (picked.length) chains = [...new Set(picked)];
    else warnings.push('chains: no supported network named, all five offered');
  }
  let chainId = chainIdOf(o.chain) ?? chains[0];
  if (o.chain !== undefined && chainIdOf(o.chain) === undefined) warnings.push('chain: unknown network, using the first offered');
  if (!chains.includes(chainId)) chainId = chains[0];

  const mine: Partial<Record<ChainId, string[]>> = {};
  const rpc = o.rpc;
  if (typeof rpc === 'string' || Array.isArray(rpc)) {
    const l = rpcList(rpc, warnings, 'rpc');
    if (l.length) mine[chainId] = l;
  } else if (rpc && typeof rpc === 'object') {
    for (const [k, v] of Object.entries(rpc)) {
      const id = chainIdOf(k);
      if (!id) { warnings.push(`rpc: unknown network "${k}"`); continue; }
      const l = rpcList(v, warnings, `rpc.${k}`);
      if (l.length) mine[id] = [...(mine[id] ?? []), ...l];
    }
  }
  const linkRpcs: Partial<Record<ChainId, string[]>> = {};
  for (const [k, v] of Object.entries(o.linkRpc ?? {})) {
    const id = chainIdOf(k);
    if (!id) { warnings.push(`rpc: unknown network "${k}"`); continue; }
    const l = rpcList(v, warnings, `rpc-${k}`);
    if (!l.length) continue;
    linkRpcs[id] = [...(linkRpcs[id] ?? []), ...l];
    mine[id] = [...(mine[id] ?? []), ...l];
  }
  const fallback = o.rpcFallback !== false;
  const rpcs = {} as Record<ChainId, string[]>;
  const customRpcChains: ChainId[] = [];
  for (const id of CHAIN_IDS) {
    const m = mine[id] ?? [];
    if (m.length) customRpcChains.push(id);
    rpcs[id] = m.length ? (fallback ? [...new Set([...m, ...PUBLIC_RPCS[id]])] : m) : [...PUBLIC_RPCS[id]];
  }

  const contracts: Partial<Record<ChainId, ContractPin>> = {};
  for (const [k, p] of Object.entries(o.contracts ?? {})) {
    const id = chainIdOf(k);
    if (!id) { warnings.push(`contracts: unknown network "${k}"`); continue; }
    const pin = pinOf(p, k, warnings);
    if (pin) contracts[id] = pin;
  }

  const slip = o.slippageBps;
  const slippageBps = slippageOk(slip) ? slip : DEFAULT_SLIPPAGE_BPS;
  if (slip !== undefined && slippageBps !== slip) warnings.push(`slippageBps is outside what the SDK accepts: using ${DEFAULT_SLIPPAGE_BPS}`);

  const tokens = (o.tokens ?? []).filter((t) =>
    t && chainIdOf(t.chainId) !== undefined && isAddress(t.address)
    && typeof t.symbol === 'string' && SYMBOL.test(t.symbol)
    && Number.isInteger(t.decimals) && t.decimals >= 0 && t.decimals <= 36);
  if (o.tokens && tokens.length !== o.tokens.length) warnings.push('tokens: entries without a valid chainId, address, symbol and decimals were ignored');

  const provider = o.provider && typeof o.provider.request === 'function' ? o.provider : undefined;
  if (o.provider && !provider) warnings.push('provider: not an EIP-1193 provider (no request method), ignored');

  return {
    chainId,
    chains,
    rpcs,
    customRpcChains,
    linkRpcs,
    contracts,
    manifest: o.manifest !== false,
    tokenIn: tokenRef(o.tokenIn) ?? 'ETH',
    tokenOut: tokenRef(o.tokenOut) ?? 'USDC',
    amount: amountOk(o.amount) ? o.amount.trim() : '',
    slippageBps,
    slippageFromLink: o.slippageFromLink === true && slippageBps === slip,
    theme: o.theme === 'light' ? 'light' : 'dark',
    ...(provider ? { provider } : {}),
    followProviderChain: o.followProviderChain !== false,
    tokens,
    warnings,
  };
}

/**
 * Options from a <script> tag's attributes. The attribute names are the ones the
 * hosted loader has accepted since it went live (data-chain, data-in, data-out,
 * data-amount, data-theme, data-rpc, data-rpc-<chainId>), plus the new ones.
 */
export function optionsFromAttributes(a: Record<string, string>): WidgetOptions {
  const o: WidgetOptions = {};
  if (a['data-chain']) o.chain = a['data-chain'];
  if (a['data-chains']) o.chains = a['data-chains'];
  if (a['data-in']) o.tokenIn = a['data-in'];
  if (a['data-out']) o.tokenOut = a['data-out'];
  if (a['data-amount']) o.amount = a['data-amount'];
  const slip = slippageFromPercent(a['data-slippage']);
  if (slip !== undefined) o.slippageBps = slip;
  if (a['data-theme'] === 'light' || a['data-theme'] === 'dark') o.theme = a['data-theme'];
  if (a['data-rpc-fallback'] === 'off' || a['data-rpc-fallback'] === 'false') o.rpcFallback = false;
  if (a['data-manifest'] === 'off' || a['data-manifest'] === 'false') o.manifest = false;
  const rpc: Record<string, string> = {};
  // data-rpc binds to data-chain (Base when data-chain is absent).
  if (a['data-rpc']) rpc[String(chainIdOf(a['data-chain']) ?? 8453)] = a['data-rpc'];
  const contracts: Record<string, ContractPin> = {};
  for (const [name, value] of Object.entries(a)) {
    let m = /^data-rpc-(\d{1,10})$/.exec(name);
    if (m) { rpc[m[1]] = rpc[m[1]] ? `${rpc[m[1]]},${value}` : value; continue; }
    m = /^data-(router|quoter|hub|solver|core|version)-(\d{1,10})$/.exec(name);
    if (m) ((contracts[m[2]] ??= {}) as Record<string, string>)[m[1]] = value.trim();
  }
  if (Object.keys(rpc).length) o.rpc = rpc;
  if (Object.keys(contracts).length) o.contracts = contracts;
  return o;
}

/**
 * Options for the hosted page /embed/swap/. Query: chain, chains, in, out, amt|amount,
 * slippage, theme. Fragment (never sent to a server): rpc-<chainId>=<url>.
 * Contract pins are NOT read here: a link to our own domain must never be able to
 * point the swap at other contracts.
 */
export function optionsFromEmbedUrl(search: string, hash: string): WidgetOptions {
  const q = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const h = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  const o: WidgetOptions = {};
  const chain = q.get('chain');
  if (chain) o.chain = chain;
  const chains = q.get('chains');
  if (chains) o.chains = chains;
  const tin = q.get('in');
  if (tin) o.tokenIn = tin;
  const tout = q.get('out');
  if (tout) o.tokenOut = tout;
  const amt = q.get('amt') ?? q.get('amount');
  if (amt) o.amount = amt;
  const slip = slippageFromPercent(q.get('slippage') ?? undefined);
  if (slip !== undefined) { o.slippageBps = slip; o.slippageFromLink = true; }
  const theme = q.get('theme');
  if (theme === 'light' || theme === 'dark') o.theme = theme;
  const rpc: Record<string, string> = {};
  for (const [k, v] of h.entries()) {
    const m = /^rpc-(\d{1,10})$/.exec(k);
    if (m) rpc[m[1]] = rpc[m[1]] ? `${rpc[m[1]]},${v}` : v;
  }
  // Whoever wrote the link chose these nodes: the card asks the visitor to accept them.
  if (Object.keys(rpc).length) o.linkRpc = rpc;
  return o;
}

/** Hosts of the nodes a link chose for this chain, or undefined when the link chose none. */
export function linkNodeFor(cfg: ResolvedConfig, chainId: ChainId): string | undefined {
  const urls = cfg.linkRpcs[chainId] ?? [];
  if (!urls.length) return undefined;
  return [...new Set(urls.map((u) => new URL(u).host))].join(', ');
}

/** The SDK client options for a resolved config: reads on these nodes, addresses pinned in the SDK. */
export function sdkOptions(cfg: ResolvedConfig) {
  const rpc: Record<string, string[]> = {};
  for (const id of CHAIN_IDS) rpc[String(id)] = cfg.rpcs[id];
  const contracts: Record<string, ContractPin> = {};
  for (const [id, pin] of Object.entries(cfg.contracts)) if (pin) contracts[id] = pin;
  return {
    rpc,
    contracts,
    registry: {
      mode: cfg.manifest ? ('auto' as const) : ('embedded' as const),
      url: MANIFEST_URL,
      // Only versions whose Router and Quoter the SDK pins are used. A version that only the
      // manifest supplies (an unsigned JSON) would let whoever can write it choose the
      // contracts every embedded widget approves and swaps through, so a new deployment
      // reaches the widget with a new SDK and widget release.
      remoteVersions: false,
    },
    verifyRemoteDeployments: true,
    slippageBps: cfg.slippageBps,
  };
}

/** Before every transaction: the wallet must be on the chain the transaction was built for. */
export function assertWalletChain(walletChainId: unknown, txChainId: number): void {
  const n = typeof walletChainId === 'string' ? Number.parseInt(walletChainId, walletChainId.startsWith('0x') ? 16 : 10)
    : typeof walletChainId === 'number' ? walletChainId : NaN;
  if (!Number.isFinite(n) || n !== txChainId) {
    throw new Error(`Your wallet is on another network (${Number.isFinite(n) ? n : 'unknown'}); this swap is for chain ${txChainId}.`);
  }
}
