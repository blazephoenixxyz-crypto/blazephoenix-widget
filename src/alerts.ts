// Swap alerts, the same bands as blazephoenix.xyz (site SwapCard.tsx CAUTION_BPS / DANGER_BPS):
// from 5 % price impact an amber warning with the estimated loss in USD, from 15 % a red panel
// whose checkbox must be ticked before the swap can be reviewed. A token that is not on the list
// gets its own warning with the explorer link, so the user checks the address before signing.

export const CAUTION_BPS = 500;
export const DANGER_BPS = 1500;

export interface Alert {
  level: 'caution' | 'danger';
  title: string;
  text: string;
  /** Explorer page of the token, for the "not on the list" warning. */
  link?: string;
}

export interface AlertInput {
  impactBps: number;
  /** USD value of the amount paid (decimal string), null when not measured. */
  usdIn: string | null;
  /** Tokens of the pair that are not on the widget's list, with their explorer links. */
  unlisted: { symbol: string; link: string }[];
}

/** Estimated loss to impact in USD, or null when the input value is not measured. */
export function impactCostUsd(usdIn: string | null, impactBps: number): number | null {
  const v = usdIn === null ? NaN : Number(usdIn);
  return Number.isFinite(v) && v > 0 ? (v * Math.max(0, impactBps)) / 10_000 : null;
}

export function alertsFor({ impactBps, usdIn, unlisted }: AlertInput): { alerts: Alert[]; needsAccept: boolean } {
  const alerts: Alert[] = [];
  const cost = impactCostUsd(usdIn, impactBps);
  const loss = `${cost === null ? '' : `−$${cost.toLocaleString('en-US', { maximumFractionDigits: 2 })} · `}−${(Math.max(0, impactBps) / 100).toFixed(2)}%`;
  const needsAccept = impactBps >= DANGER_BPS;
  if (needsAccept) {
    alerts.push({
      level: 'danger',
      title: 'Extreme price impact',
      text: `Estimated immediate loss: ${loss}. This order is far larger than the pool's usable liquidity, so executing it will destroy most of its value. The contract fills exactly what you sign. All figures are estimates read from on-chain state and may understate the real impact: verify the expected output and your minimum received before signing.`,
    });
  } else if (impactBps >= CAUTION_BPS) {
    alerts.push({ level: 'caution', title: 'Significant price impact', text: `Estimated loss to impact for this order size: ${loss}.` });
  }
  for (const t of unlisted) {
    alerts.push({ level: 'caution', title: `${t.symbol} is not on our list`, text: 'Anyone can create a token with any name. Check the address is the one you mean before you swap.', link: t.link });
  }
  return { alerts, needsAccept };
}
