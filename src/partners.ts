// Third-party signals for stock tokens, read through the SDK (thirdPartySignals): Proof of Stock checks the
// address against the issuer's own list, StockGuard gives a read-only NAV reference. Both are optional:
// they never block a swap and never change the quote. When a provider is unreachable (StockGuard answers
// only blazephoenix.xyz cross-origin) its row is simply not shown. Not being on a list never means fake.
import { THIRD_PARTY_LABEL, THIRD_PARTY_NOTE, navGapBps, type ThirdPartySignals } from '@blazephoenix/sdk';
import type { Alert } from './alerts.js';

export { THIRD_PARTY_LABEL, THIRD_PARTY_NOTE };

export interface PartnerView {
  /** "Verified by Proof of Stock" when the address is on the issuer's list. */
  verifiedBy: string | null;
  /** Detail rows, each labelled as third-party data. */
  rows: [string, string][];
  alert: Alert | null;
}

const pct = (bps: number) => `${bps >= 0 ? '+' : '−'}${(Math.abs(bps) / 100).toFixed(2)}%`;
const usd = (v: number) => `$${v.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

/** What the widget shows for one token, given its signals and our measured USD price (null when unmeasured). */
export function partnerView(symbol: string, s: ThirdPartySignals | undefined, priceUsd: number | null, explorer: string): PartnerView {
  const v: PartnerView = { verifiedBy: null, rows: [], alert: null };
  if (!s) return v;
  const pos = s.proofofstock;
  if (pos.status === 'listed') v.verifiedBy = `Verified by ${pos.provider}`;
  else if (pos.status === 'not_listed') v.rows.push([`${symbol} issuer check`, `${pos.headline} (${pos.provider}); not on the list doesn't mean fake`]);
  else if (pos.status === 'impostor') {
    v.alert = {
      id: `impostor:${symbol}`,
      level: 'caution',
      title: `${symbol} resembles listed ${pos.imitatesSymbol ?? 'stock'}`,
      text: `${pos.provider} (${THIRD_PARTY_LABEL.toLowerCase()}): this address is not on ${pos.issuer ?? 'the issuer'}'s list and resembles ${pos.imitatesSymbol ?? 'a listed token'}. Check the address before you swap.`,
      link: pos.listedAddress ? `${explorer}/token/${pos.listedAddress}` : undefined,
    };
  }
  const nav = s.stockguard;
  if (nav.status === 'ok' && nav.navUsd !== null) {
    // No gap when StockGuard flags the price basis as unverified (navGapBps returns null then).
    const gap = priceUsd !== null ? navGapBps(priceUsd, nav) : nav.basisUnverified ? null : nav.premiumBps;
    v.rows.push([`${symbol} NAV reference`, `${usd(nav.navUsd)}${gap !== null ? ` · gap ${pct(gap)}` : ''} (${nav.provider}, read-only, no advice)`]);
  } else if (nav.status === 'market_closed' || nav.status === 'stale') {
    v.rows.push([`${symbol} NAV reference`, `${nav.headline} (${nav.provider})`]);
  }
  return v;
}
