// Token logos, resolved the same way as on blazephoenix.xyz (site src/components/TokenIcon.tsx):
// native ETH mark, then SmolDapp token assets, Trust Wallet (checksummed path), Dexscreener,
// and finally a monogram (a logo the site hosts, as for stocks, is tried first) from the symbol. An <img> that fails moves to the next source.

import { getAddress } from 'viem';

const ETH_LOGO = 'https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/ethereum/info/logo.png';
const TRUST: Record<number, string> = { 1: 'ethereum', 8453: 'base', 10: 'optimism', 42161: 'arbitrum' };
const DEXSCREENER: Record<number, string> = { ...TRUST, 4663: 'robinhood' };

/** Logo URLs to try in order; empty for an address the CDNs cannot know. */
export function logoSources(chainId: number, address: string): string[] {
  if (address.toUpperCase() === 'ETH') return [ETH_LOGO];
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) return [];
  const lower = address.toLowerCase();
  let checksummed = address;
  try { checksummed = getAddress(address); } catch { /* keep as given */ }
  return [
    `https://raw.githubusercontent.com/SmolDapp/tokenAssets/main/tokens/${chainId}/${lower}/logo-128.png`,
    `https://raw.githubusercontent.com/trustwallet/assets/master/blockchains/${TRUST[chainId] ?? 'ethereum'}/assets/${checksummed}/logo.png`,
    `https://dd.dexscreener.com/ds-data/tokens/${DEXSCREENER[chainId] ?? 'ethereum'}/${lower}.png?size=lg`,
  ];
}

/** First letter or digit of the symbol, for the monogram. */
export function monogram(symbol: string): string {
  return symbol.replace(/[^A-Za-z0-9]/g, '').slice(0, 1).toUpperCase() || '?';
}

/** The logo element: an <img> walking the sources, a monogram when none loads. */
export function tokenIcon(chainId: number, address: string, symbol: string, size = 22, logo?: string): HTMLElement {
  const sources = [...(logo ? [logo] : []), ...logoSources(chainId, address)];
  const mono = () => {
    const s = document.createElement('span');
    s.className = 'ticon mono';
    s.style.width = s.style.height = `${size}px`;
    s.style.fontSize = `${Math.round(size * 0.46)}px`;
    s.textContent = monogram(symbol);
    return s;
  };
  if (!sources.length) return mono();
  const img = document.createElement('img');
  let i = 0;
  img.className = 'ticon';
  img.alt = '';
  img.width = img.height = size;
  img.referrerPolicy = 'no-referrer';
  img.decoding = 'async';
  img.loading = 'lazy';
  img.onerror = () => {
    i += 1;
    if (i < sources.length) img.src = sources[i];
    else img.replaceWith(mono());
  };
  img.src = sources[0];
  return img;
}
