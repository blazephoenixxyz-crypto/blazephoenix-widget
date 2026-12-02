// Live token search on Dexscreener for tokens the list does not carry, with the site's market-tier
// gates (src/lib/tokenList.ts): pool liquidity ≥ $50k and 24h volume ≥ $50k. A hit only names a
// candidate; picking it reads symbol, name and decimals on-chain (Widget.importToken).

const SLUG: Record<number, string> = { 1: 'ethereum', 8453: 'base', 10: 'optimism', 42161: 'arbitrum', 4663: 'robinhood' };
export const MIN_LIQUIDITY_USD = 50_000;
export const MIN_VOLUME_USD = 50_000;

export interface DexHit { address: string; symbol: string; name: string; liquidityUsd: number }

interface Pair {
  chainId?: string;
  baseToken?: { address?: string; symbol?: string; name?: string };
  quoteToken?: { address?: string; symbol?: string; name?: string };
  liquidity?: { usd?: number };
  volume?: { h24?: number };
}

/** Tokens on `chainId` that match `q`, deepest pool first; each address once, with its deepest gated pool. */
export function parseSearch(json: unknown, chainId: number, q: string, max = 8): DexHit[] {
  const slug = SLUG[chainId];
  const s = q.trim().toLowerCase();
  const pairs = (json as { pairs?: Pair[] } | null)?.pairs;
  if (!slug || !s || !Array.isArray(pairs)) return [];
  const best = new Map<string, DexHit>();
  for (const p of pairs) {
    const liq = Number(p?.liquidity?.usd ?? 0);
    const vol = Number(p?.volume?.h24 ?? 0);
    if (p?.chainId !== slug || !(liq >= MIN_LIQUIDITY_USD) || !(vol >= MIN_VOLUME_USD)) continue;
    for (const t of [p.baseToken, p.quoteToken]) {
      const a = t?.address?.toLowerCase() ?? '';
      if (!/^0x[0-9a-f]{40}$/.test(a)) continue;
      const sym = String(t?.symbol ?? '');
      const name = String(t?.name ?? sym);
      if (!(sym.toLowerCase().includes(s) || name.toLowerCase().includes(s) || a === s)) continue;
      if ((best.get(a)?.liquidityUsd ?? -1) < liq) best.set(a, { address: t!.address!, symbol: sym.slice(0, 16), name: name.slice(0, 40), liquidityUsd: liq });
    }
  }
  return [...best.values()].sort((x, y) => y.liquidityUsd - x.liquidityUsd).slice(0, max);
}

export async function searchDexscreener(chainId: number, q: string, signal?: AbortSignal): Promise<DexHit[]> {
  if (!SLUG[chainId] || q.trim().length < 2) return [];
  const r = await fetch(`https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(q.trim())}`, { signal, referrerPolicy: 'no-referrer' });
  if (!r.ok) return [];
  return parseSearch(await r.json(), chainId, q);
}
