// Swap alerts, the same bands as blazephoenix.xyz (site SwapCard.tsx CAUTION_BPS / DANGER_BPS):
// from 5 % price impact an amber warning with the estimated loss in USD, from 15 % a red panel
// whose checkbox must be ticked before the swap can be reviewed. A token that is not on the list
// gets its own warning with the explorer link, so the user checks the address before signing.
// Blocking warnings (each with its own checkbox, accepted one by one) are the ones where a
// quantity that shapes what is signed or shown was not set by BlazePhoenix: extreme impact,
// a node chosen by the link that opened the hosted page, and decimals read from the node for
// a token that is not on the list.

export const CAUTION_BPS = 500;
export const DANGER_BPS = 1500;

export interface Alert {
  /** Stable for the same warning on the same order: the key of its acceptance. */
  id: string;
  level: 'caution' | 'danger';
  title: string;
  text: string;
  /** Explorer page of the token, for the "not on the list" warning. */
  link?: string;
  /** Present on a blocking warning: the label of the checkbox that must be ticked to continue. */
  accept?: string;
}

export interface AlertInput {
  impactBps: number;
  /** USD value of the amount paid (decimal string), null when not measured. */
  usdIn: string | null;
  /** Tokens of the pair that are not on the widget's list, with their explorer links and the
   *  decimals the node reported for them. */
  unlisted: { symbol: string; link: string; decimals: number }[];
  /** Hosts of the node(s) the link that opened the hosted page chose for this chain. */
  linkNode?: string;
  /** Slippage of the order and the default it is compared with (both in bps). */
  slippageBps?: number;
  defaultSlippageBps?: number;
  /** The slippage was set by the link that opened the hosted page. */
  slippageFromLink?: boolean;
}

/** The blocking warnings not yet accepted; the swap cannot be reviewed while any is left. */
export function unaccepted(alerts: readonly Alert[], accepted: ReadonlySet<string>): Alert[] {
  return alerts.filter((a) => a.accept !== undefined && !accepted.has(a.id));
}

/** Estimated loss to impact in USD, or null when the input value is not measured. */
export function impactCostUsd(usdIn: string | null, impactBps: number): number | null {
  const v = usdIn === null ? NaN : Number(usdIn);
  return Number.isFinite(v) && v > 0 ? (v * Math.max(0, impactBps)) / 10_000 : null;
}

export function alertsFor({ impactBps, usdIn, unlisted, linkNode, slippageBps, defaultSlippageBps, slippageFromLink }: AlertInput): { alerts: Alert[]; needsAccept: boolean } {
  const alerts: Alert[] = [];
  const cost = impactCostUsd(usdIn, impactBps);
  const loss = `${cost === null ? '' : `−$${cost.toLocaleString('en-US', { maximumFractionDigits: 2 })} · `}−${(Math.max(0, impactBps) / 100).toFixed(2)}%`;
  if (linkNode) {
    alerts.push({
      id: `link-node:${linkNode}`,
      level: 'danger',
      title: 'This link chose the network node',
      text: `The quote, the route, the minimum you sign and the decimals of tokens that are not on our list are read from ${linkNode}. That node was set by the link that opened this page, not by BlazePhoenix. A node you do not trust can show a fair-looking quote while the minimum you sign is far below the market. Continue only if you trust whoever gave you this link; otherwise open the swap on blazephoenix.xyz.`,
      accept: `I trust ${linkNode} to price this swap.`,
    });
  }
  if (impactBps >= DANGER_BPS) {
    alerts.push({
      id: 'impact',
      level: 'danger',
      title: 'Extreme price impact',
      text: `Estimated immediate loss: ${loss}. This order is far larger than the pool's usable liquidity, so executing it will destroy most of its value. The contract fills exactly what you sign. All figures are estimates read from on-chain state and may understate the real impact: verify the expected output and your minimum received before signing.`,
      accept: 'I understand the usable liquidity is thin for this order and I accept its price impact.',
    });
  } else if (impactBps >= CAUTION_BPS) {
    alerts.push({ id: 'impact', level: 'caution', title: 'Significant price impact', text: `Estimated loss to impact for this order size: ${loss}.` });
  }
  if (slippageBps !== undefined && defaultSlippageBps !== undefined && slippageBps > defaultSlippageBps) {
    const pct = `${slippageBps / 100}%`;
    const text = `Slippage is ${pct}, above the default ${defaultSlippageBps / 100}%. The minimum you sign can be up to ${pct} below the quote, and anyone who sees the transaction before it is mined can take that difference.`;
    alerts.push(slippageFromLink
      ? { id: `slippage:${slippageBps}`, level: 'danger', title: 'This link set a high slippage', text: `${text} This value came from the link that opened this page.`, accept: `I accept a minimum up to ${pct} below the quote.` }
      : { id: `slippage:${slippageBps}`, level: 'caution', title: 'High slippage', text });
  }
  for (const t of unlisted) {
    alerts.push({
      id: `unlisted:${t.link}:${t.decimals}`,
      level: 'danger',
      title: `${t.symbol} is not on our list`,
      text: `Anyone can create a token with any name. Its name and its decimals (${t.decimals}) were read from the network node, not from our list, and every amount of it on this card is shown with those decimals. Check the address and the decimals on the explorer before you swap.`,
      link: t.link,
      accept: `I checked on the explorer that ${t.symbol} has ${t.decimals} decimals and is the token I mean.`,
    });
  }
  return { alerts, needsAccept: alerts.some((a) => a.accept !== undefined) };
}
