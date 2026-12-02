// Browser wallets, found through EIP-6963 (every injected wallet announces itself),
// with window.ethereum as the fallback for wallets that predate it.

import type { Eip1193Provider } from './config.js';

export interface WalletChoice {
  name: string;
  icon?: string;
  provider: Eip1193Provider;
}

export function discoverWallets(timeoutMs = 300): Promise<WalletChoice[]> {
  const found = new Map<string, WalletChoice>();
  return new Promise((resolve) => {
    const on = (ev: Event) => {
      const d = (ev as CustomEvent).detail as { info?: { uuid?: string; name?: string; icon?: string }; provider?: Eip1193Provider } | undefined;
      if (!d?.provider || typeof d.provider.request !== 'function') return;
      const id = d.info?.uuid ?? d.info?.name ?? String(found.size);
      const icon = typeof d.info?.icon === 'string' && /^data:image\/(png|svg\+xml|webp|jpeg);/.test(d.info.icon) ? d.info.icon : undefined;
      found.set(id, { name: String(d.info?.name ?? 'Browser wallet').slice(0, 40), ...(icon ? { icon } : {}), provider: d.provider });
    };
    window.addEventListener('eip6963:announceProvider', on);
    window.dispatchEvent(new Event('eip6963:requestProvider'));
    setTimeout(() => {
      window.removeEventListener('eip6963:announceProvider', on);
      const list = [...found.values()];
      const legacy = (window as unknown as { ethereum?: Eip1193Provider }).ethereum;
      if (!list.length && legacy && typeof legacy.request === 'function') list.push({ name: 'Browser wallet', provider: legacy });
      resolve(list);
    }, timeoutMs);
  });
}

export async function requestAccount(provider: Eip1193Provider, prompt: boolean): Promise<`0x${string}` | undefined> {
  const accounts = (await provider.request({ method: prompt ? 'eth_requestAccounts' : 'eth_accounts' })) as string[] | undefined;
  const a = accounts?.[0];
  return typeof a === 'string' && /^0x[0-9a-fA-F]{40}$/.test(a) ? (a as `0x${string}`) : undefined;
}
