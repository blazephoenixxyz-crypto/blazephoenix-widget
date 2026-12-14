// =============================================================================
//  The swap card. Plain DOM inside a Shadow Root: the host page's CSS cannot
//  reach in and ours cannot leak out. Every dynamic string (token symbols read
//  from chain included) goes through textContent, never innerHTML.
// =============================================================================

import { formatUnits, parseUnits } from 'viem';
import { minOutFor, thirdPartySignals, type Quote, type ThirdPartySignals } from '@blazephoenix/sdk';
import {
  CHAIN_NAMES, DEFAULT_SLIPPAGE_BPS, EXPLORERS, SITE, resolveOptions, isAddress, linkNodeFor, slippageFromPercent,
  type Address, type ChainId, type Eip1193Provider, type ResolvedConfig, type WidgetOptions,
} from './config.js';
import { Engine, explain, sameOrder, type Order, type Review } from './engine.js';
import { LOGO_DATA_URI } from './logo.js';
import { tokenIcon } from './logos.js';
import { alertsFor, unaccepted, type Alert } from './alerts.js';
import { searchDexscreener } from './dexscreener.js';
import { partnerView, THIRD_PARTY_LABEL, THIRD_PARTY_NOTE } from './partners.js';
import { TOKEN_LIST } from './tokens.js';
import { STYLES } from './styles.js';
import { discoverWallets, requestAccount } from './wallet.js';

export const VERSION = '0.1.0';

interface Tok { symbol: string; name: string; address: string; decimals: number; listed: boolean; issuer?: 'cb' | 'rh'; logo?: string }

const ISSUER = { cb: 'Issued by Coinbase', rh: 'Issued by Robinhood Assets (Jersey) Limited' } as const;
/** Rows drawn before the user types; the search reaches the whole list. */
const FIRST_ROWS = 150;

type Child = Node | string | null | undefined | false;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, string | boolean | ((e: Event) => void)> = {}, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, ''), v as EventListener);
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false) el.setAttribute(k, v);
  }
  for (const c of kids) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

/** Up to 6 significant decimals, never scientific notation. */
export function fmt(v: bigint, decimals: number): string {
  const s = formatUnits(v, decimals);
  const [i, f = ''] = s.split('.');
  if (!f) return i;
  if (i !== '0') return `${i}.${f.slice(0, 6)}`.replace(/\.?0+$/, '');
  const lead = f.match(/^0*/)![0].length;
  return `0.${f.slice(0, lead + 6)}`.replace(/\.?0+$/, '') || '0';
}

/** "≈ $1,234.56" from the SDK's usd string (dollar units); '' when not measured, never "$0". */
export function fmtUsd(usd: string | null | undefined): string {
  const v = usd ? Number(usd) : NaN;
  if (!(v > 0)) return '';
  if (v < 0.01) return '≈ < $0.01';
  return `≈ $${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;

export class SwapWidget {
  private cfg: ResolvedConfig;
  private engine: Engine;
  private root: ShadowRoot;
  private host: HTMLElement;
  private chainId: ChainId;
  private tin!: Tok;
  private tout!: Tok;
  private amount: string;
  private slippageBps: number;
  private customMin = '';
  private quote?: Quote;
  private usdIn: string | null = null;
  private usdOut: string | null = null;
  private review?: Review;
  private seq = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private provider?: Eip1193Provider;
  private hostProvider: boolean;
  private account?: Address;
  private busy = false;
  private status: { kind: 'info' | 'error' | 'ok'; text: string; link?: string } | null = null;
  private picker: 'in' | 'out' | null = null;
  /** Ids of the blocking warnings ticked for the current order; any change clears them. */
  private accepted = new Set<string>();
  private wallets: { name: string; icon?: string; provider: Eip1193Provider }[] | null = null;
  private extra = new Map<string, Tok>();
  /** Third-party signals per chain:address (undefined while loading); fetched once, for stocks and unlisted tokens. */
  private signals = new Map<string, ThirdPartySignals | undefined>();
  private ui = {} as Record<string, HTMLElement>;
  private detach: (() => void)[] = [];

  constructor(target: HTMLElement, options: WidgetOptions = {}) {
    this.cfg = resolveOptions(options);
    for (const w of this.cfg.warnings) console.warn(`[BlazePhoenix widget] ${w}`);
    this.engine = new Engine(this.cfg);
    this.chainId = this.cfg.chainId;
    this.amount = this.cfg.amount;
    this.slippageBps = this.cfg.slippageBps;
    for (const t of this.cfg.tokens) this.extra.set(`${t.chainId}:${t.address.toLowerCase()}`, { symbol: t.symbol, name: t.name ?? t.symbol, address: t.address, decimals: t.decimals, listed: true });
    this.host = target;
    this.root = target.shadowRoot ?? target.attachShadow({ mode: 'open' });
    this.hostProvider = !!this.cfg.provider;
    this.setTokensFor(this.chainId, this.cfg.tokenIn, this.cfg.tokenOut);
    this.render();
    if (this.cfg.provider) void this.useProvider(this.cfg.provider, false);
    this.schedule(0);
  }

  // ── tokens ────────────────────────────────────────────────────────────────

  private list(chainId: ChainId): Tok[] {
    const base = (TOKEN_LIST[chainId] ?? []).map((t) => ({ ...t, listed: true }));
    const mine = [...this.extra.entries()].filter(([k]) => k.startsWith(`${chainId}:`)).map(([, t]) => t);
    return [...base, ...mine.filter((m) => !base.some((b) => b.address.toLowerCase() === m.address.toLowerCase()))];
  }

  private find(chainId: ChainId, ref: string): Tok | undefined {
    const r = ref.toLowerCase();
    return this.list(chainId).find((t) => t.address.toLowerCase() === r || t.symbol.toLowerCase() === r);
  }

  /** Output side: WETH instead of ETH (the Router delivers WETH). */
  private outputs(chainId: ChainId): Tok[] {
    return this.list(chainId).filter((t) => t.address !== 'ETH');
  }

  private setTokensFor(chainId: ChainId, inRef: string, outRef: string) {
    const list = this.list(chainId);
    this.tin = this.find(chainId, inRef) ?? list[0];
    const o = this.find(chainId, outRef);
    this.tout = o && o.address !== 'ETH' ? o : this.outputs(chainId).find((t) => /^(USDC|USDG)$/.test(t.symbol)) ?? this.outputs(chainId)[0];
    if (this.tin.address === this.tout.address) this.tout = this.outputs(chainId).find((t) => t.address !== this.tin.address)!;
    if (isAddress(inRef) && !this.find(chainId, inRef)) void this.importToken(inRef, 'in');
    if (isAddress(outRef) && !this.find(chainId, outRef)) void this.importToken(outRef, 'out');
  }

  private async importToken(address: string, side: 'in' | 'out') {
    try {
      const info = await this.engine.tokenInfo(this.chainId, address);
      const t: Tok = { symbol: info.symbol.replace(/[^\w.\-]/g, '').slice(0, 16) || '???', name: info.name.slice(0, 40), address: info.address, decimals: info.decimals, listed: false };
      this.extra.set(`${this.chainId}:${t.address.toLowerCase()}`, t);
      if (side === 'in') this.tin = t; else this.tout = t;
      this.picker = null;
      this.invalidate();
    } catch (e) {
      this.setStatus('error', `Could not read that token on ${CHAIN_NAMES[this.chainId]}: ${explain(e)}`);
    }
  }

  // ── wallet ────────────────────────────────────────────────────────────────

  /** The host site's wallet, or a later swap of it. */
  async useProvider(p: Eip1193Provider, prompt: boolean) {
    this.detach.forEach((d) => d());
    this.detach = [];
    this.provider = p;
    const onAccounts = (a: string[]) => { this.account = a?.[0] && isAddress(a[0]) ? (a[0] as Address) : undefined; this.invalidate(); };
    const onChain = (c: string) => {
      const id = Number.parseInt(c, 16) as ChainId;
      if (this.hostProvider && this.cfg.followProviderChain && this.cfg.chains.includes(id) && id !== this.chainId) this.setChain(id);
      else this.renderState();
    };
    p.on?.('accountsChanged', onAccounts);
    p.on?.('chainChanged', onChain);
    this.detach.push(() => { p.removeListener?.('accountsChanged', onAccounts); p.removeListener?.('chainChanged', onChain); });
    try {
      this.account = await requestAccount(p, prompt);
      if (this.hostProvider && this.cfg.followProviderChain) onChain(String(await p.request({ method: 'eth_chainId' })));
    } catch (e) {
      this.setStatus('error', explain(e));
    }
    this.invalidate();
  }

  /** Swap the host provider at runtime (e.g. after the host's own connect flow). */
  setProvider(p: Eip1193Provider | undefined) {
    if (!p) { this.provider = undefined; this.account = undefined; this.hostProvider = false; this.invalidate(); return; }
    this.hostProvider = true;
    void this.useProvider(p, false);
  }

  private async connect() {
    if (this.hostProvider && this.provider) { await this.useProvider(this.provider, true); return; }
    const found = await discoverWallets();
    if (!found.length) { this.setStatus('error', 'No browser wallet found. Install one, or open this page in your wallet\'s browser.'); return; }
    if (found.length === 1) { await this.useProvider(found[0].provider, true); return; }
    this.wallets = found;
    this.render();
  }

  private disconnect() {
    this.detach.forEach((d) => d());
    this.detach = [];
    this.provider = undefined;
    this.account = undefined;
    this.invalidate();
  }

  // ── quotes ────────────────────────────────────────────────────────────────

  private amountIn(): bigint | undefined {
    const a = this.amount.trim();
    if (!/^\d*\.?\d*$/.test(a) || !/\d/.test(a)) return undefined;
    try {
      const v = parseUnits(a, this.tin.decimals);
      return v > 0n ? v : undefined;
    } catch { return undefined; }
  }

  private sigKey(t: Tok) { return `${this.chainId}:${t.address.toLowerCase()}`; }

  /** Cached signals for a stock or unlisted token; starts the one fetch the first time it is asked. */
  private signalsFor(t: Tok): ThirdPartySignals | undefined {
    if (t.address === 'ETH' || (t.listed && !t.issuer)) return undefined;
    const k = this.sigKey(t);
    if (!this.signals.has(k)) {
      this.signals.set(k, undefined);
      void thirdPartySignals({ chainId: this.chainId, address: t.address })
        .then((s) => { this.signals.set(k, s); this.renderState(); })
        .catch(() => {});
    }
    return this.signals.get(k);
  }

  private invalidate() {
    this.review = undefined;
    this.accepted.clear();
    this.render();
    this.schedule(350);
  }

  private schedule(ms: number) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.refresh(), ms);
  }

  private async refresh() {
    const n = ++this.seq;
    const amt = this.amountIn();
    this.usdIn = this.usdOut = null;
    if (!amt) { this.quote = undefined; this.renderState(); return; }
    this.ui.out && (this.ui.out.textContent = '…');
    try {
      const q = await this.engine.quote(this.chainId, this.tin.address, this.tout.address, amt);
      if (n !== this.seq) return;
      this.quote = q;
      if (this.status?.kind === 'error') this.status = null;
      void this.refreshUsd(n, amt, q.amountOut);
    } catch (e) {
      if (n !== this.seq) return;
      this.quote = undefined;
      this.status = { kind: 'error', text: explain(e) };
    }
    this.renderState();
    void this.refreshBalance();
  }

  /** Both sides in USD, measured on-chain on the integrator's RPC (SDK usdValue); a failed read shows nothing. */
  private async refreshUsd(n: number, amt: bigint, out: bigint) {
    const usd = (t: Tok, v: bigint) => this.engine.usd(this.chainId, t.address, v).catch(() => null);
    const [a, b] = await Promise.all([usd(this.tin, amt), usd(this.tout, out)]);
    if (n !== this.seq) return;
    this.usdIn = a;
    this.usdOut = b;
    this.renderState();
  }

  private async refreshBalance() {
    if (!this.account || !this.ui.bal) return;
    try {
      const b = await this.engine.balance(this.chainId, this.tin.address, this.account);
      this.ui.bal.textContent = `Balance ${fmt(b, this.tin.decimals)}`;
      this.ui.bal.dataset.raw = b.toString();
    } catch { this.ui.bal.textContent = ''; }
  }

  private customMinRaw(): bigint | undefined {
    const s = this.customMin.trim();
    if (!s) return undefined;
    try { return parseUnits(s, this.tout.decimals); } catch { return undefined; }
  }

  /** The order the card shows right now, or undefined when it is not complete. */
  private liveOrder(): Order | undefined {
    const amountIn = this.amountIn();
    if (!amountIn || !this.account) return undefined;
    const userMinOut = this.customMinRaw();
    return {
      chainId: this.chainId, tokenIn: this.tin.address, tokenOut: this.tout.address, amountIn,
      account: this.account, slippageBps: this.slippageBps, ...(userMinOut !== undefined ? { userMinOut } : {}),
    };
  }

  // ── actions ───────────────────────────────────────────────────────────────

  private setChain(id: ChainId) {
    if (id === this.chainId) return;
    const inSym = this.tin.symbol;
    const outSym = this.tout.symbol;
    this.chainId = id;
    this.quote = undefined;
    this.setTokensFor(id, inSym, outSym);
    this.status = null;
    this.invalidate();
  }

  private flip() {
    if (this.tout.address === 'ETH') return;
    const a = this.tin;
    // ETH cannot be the output: flipping ETH→X gives X→WETH.
    this.tin = this.tout;
    this.tout = a.address === 'ETH' ? this.outputs(this.chainId).find((t) => t.symbol === 'WETH') ?? a : a;
    this.invalidate();
  }

  private async onReview() {
    const order = this.liveOrder();
    if (!order || !this.provider) return;
    if (this.customMin.trim() && this.customMinRaw() === undefined) { this.setStatus('error', 'The minimum is not a number in ' + this.tout.symbol + '.'); return; }
    this.busy = true;
    this.setStatus('info', 'Building the swap on your node…');
    try {
      const r = await this.engine.review(order);
      // A change made while the review was being built leaves no review behind.
      this.review = sameOrder(this.liveOrder(), r.order) ? r : undefined;
      this.status = null;
    } catch (e) {
      this.review = undefined;
      this.status = { kind: 'error', text: explain(e) };
    }
    this.busy = false;
    this.render();
  }

  private async onConfirm() {
    const r = this.review;
    if (!r || !this.provider) return;
    const p = this.provider;
    // What the user reviewed; execute() refuses to start unless the card still shows it.
    const tin = this.tin;
    const tout = this.tout;
    const chainId = r.order.chainId;
    this.busy = true;
    try {
      const { hash } = await this.engine.execute(r, {
        provider: p,
        live: () => this.liveOrder(),
        status: (step, plan) => this.setStatus('info',
          step === 'switch' ? `Switching your wallet to ${CHAIN_NAMES[chainId]}…`
            : step === 'wrap' ? 'Wrap ETH to WETH: confirm in your wallet…'
              : step === 'approve' ? `Approve ${tin.symbol === 'ETH' ? 'WETH' : tin.symbol} for exactly this amount: confirm in your wallet…`
                : step === 'check' ? 'Checking the swap once more on your node…'
                  : `Swap: confirm in your wallet (minimum ${fmt(plan!.minOut, tout.decimals)} ${tout.symbol})…`),
      });
      this.review = undefined;
      this.status = { kind: 'ok', text: 'Swap confirmed.', link: `${EXPLORERS[chainId]}/tx/${hash}` };
      void this.refreshBalance();
    } catch (e) {
      this.status = { kind: 'error', text: explain(e) };
    }
    this.busy = false;
    this.render();
  }

  private setStatus(kind: 'info' | 'error' | 'ok', text: string) {
    this.status = { kind, text };
    this.renderState();
  }

  // ── render ────────────────────────────────────────────────────────────────

  private render() {
    const c = this.cfg;
    const root = this.root;
    root.replaceChildren();
    root.append(h('style', {}, STYLES));
    const card = h('div', { class: `card ${c.theme}`, part: 'card' });

    const chainSel = h('select', { 'aria-label': 'Network', class: 'chain', onchange: (e) => this.setChain(Number((e.target as HTMLSelectElement).value) as ChainId) },
      ...c.chains.map((id) => {
        const o = h('option', { value: String(id) }, CHAIN_NAMES[id]);
        if (id === this.chainId) o.selected = true;
        return o;
      }));
    const walletBtn = this.account
      ? h('button', { class: 'acct', title: this.hostProvider ? 'Wallet of this site' : 'Disconnect', onclick: () => { if (!this.hostProvider) this.disconnect(); } }, short(this.account))
      : null;
    card.append(h('div', { class: 'head' }, h('span', { class: 'title' }, 'Swap'), h('div', { class: 'head-r' }, chainSel, walletBtn)));

    // Pay
    const amountInput = h('input', {
      class: 'amt', inputmode: 'decimal', placeholder: '0.0', 'aria-label': 'Amount to pay', autocomplete: 'off',
      oninput: (e) => { this.amount = (e.target as HTMLInputElement).value.replace(',', '.'); this.review = undefined; this.accepted.clear(); this.renderState(); this.schedule(450); },
    });
    amountInput.value = this.amount;
    const bal = h('button', { class: 'bal', title: 'Use full balance', onclick: () => {
      const raw = this.ui.bal?.dataset.raw;
      if (raw && this.tin.address !== 'ETH') { this.amount = formatUnits(BigInt(raw), this.tin.decimals); this.invalidate(); }
    } });
    this.ui.bal = bal;
    card.append(h('div', { class: 'box' },
      h('div', { class: 'lbl' }, h('span', {}, 'You pay'), bal),
      h('div', { class: 'row' }, amountInput, this.tokenButton('in')),
      (this.ui.usdIn = h('div', { class: 'usd' }))));

    card.append(h('div', { class: 'flip-wrap' }, h('button', { class: 'flip', 'aria-label': 'Switch tokens', onclick: () => this.flip() }, '↓')));

    const out = h('div', { class: 'out', 'aria-live': 'polite' });
    this.ui.out = out;
    card.append(h('div', { class: 'box' },
      h('div', { class: 'lbl' }, h('span', {}, 'You receive')),
      h('div', { class: 'row' }, out, this.tokenButton('out')),
      (this.ui.usdOut = h('div', { class: 'usd' }))));

    // Slippage and minimum
    const presets = [10, 50, 100].map((b) => h('button', {
      class: `chip${this.slippageBps === b ? ' on' : ''}`, onclick: () => { this.slippageBps = b; this.invalidate(); },
    }, `${b / 100}%`));
    const slipInput = h('input', {
      class: 'slip', inputmode: 'decimal', 'aria-label': 'Slippage in percent',
      onchange: (e) => {
        const b = slippageFromPercent((e.target as HTMLInputElement).value);
        if (b !== undefined) { this.slippageBps = b; this.invalidate(); }
      },
    });
    slipInput.value = String(this.slippageBps / 100);
    const minInput = h('input', {
      class: 'min', inputmode: 'decimal', placeholder: 'auto', 'aria-label': 'Your own minimum received',
      onchange: (e) => { this.customMin = (e.target as HTMLInputElement).value.replace(',', '.'); this.invalidate(); },
    });
    minInput.value = this.customMin;
    const details = h('div', { class: 'details' });
    this.ui.details = details;
    card.append(h('div', { class: 'settings' },
      h('div', { class: 'srow' }, h('span', {}, 'Slippage'), h('div', { class: 'chips' }, ...presets, slipInput, h('span', { class: 'pct' }, '%'))),
      h('div', { class: 'srow' }, h('span', {}, `Your minimum (${this.tout.symbol})`), minInput)),
    details);

    const alerts = h('div', { class: 'alerts', 'aria-live': 'polite' });
    this.ui.alerts = alerts;
    const status = h('div', { class: 'status', role: 'status' });
    this.ui.status = status;
    const cta = h('button', { class: 'cta' });
    this.ui.cta = cta;
    card.append(alerts, status, cta);

    card.append(h('a', { class: 'foot', href: SITE, target: '_blank', rel: 'noopener' },
      h('img', { src: LOGO_DATA_URI, alt: '', width: '18', height: '18' }),
      h('span', {}, 'Powered by '), h('b', {}, 'BlazePhoenix')));

    if (this.picker) card.append(this.pickerView(this.picker));
    if (this.wallets) card.append(this.walletView(this.wallets));
    root.append(card);
    this.renderState();
    void this.refreshBalance();
  }

  private tokenButton(side: 'in' | 'out') {
    const t = side === 'in' ? this.tin : this.tout;
    return h('button', { class: 'tok', onclick: () => { this.picker = side; this.render(); } }, tokenIcon(this.chainId, t.address, t.symbol, 22, t.logo), t.symbol, h('span', { class: 'caret' }, '▾'));
  }

  private pickerView(side: 'in' | 'out') {
    const listEl = h('div', { class: 'plist' });
    const dexEl = h('div', { class: 'plist dex' });
    let dexTimer: ReturnType<typeof setTimeout> | undefined;
    let dexAbort: AbortController | undefined;
    const choose = (t: Tok) => {
      if (side === 'in') { this.tin = t; if (t.address === this.tout.address) this.tout = this.outputs(this.chainId).find((x) => x.address !== t.address)!; }
      else { this.tout = t; if (t.address === this.tin.address) this.tin = this.list(this.chainId).find((x) => x.address !== t.address)!; }
      this.picker = null;
      this.invalidate();
    };
    const fill = (q: string) => {
      const s = q.trim().toLowerCase();
      const all = side === 'in' ? this.list(this.chainId) : this.outputs(this.chainId);
      const rows = all.filter((t) => !s || t.symbol.toLowerCase().includes(s) || t.name.toLowerCase().includes(s) || t.address.toLowerCase() === s
        || (!!t.issuer && ISSUER[t.issuer].toLowerCase().includes(s)) || (s === 'stock' && !!t.issuer));
      const shown = s ? rows : rows.slice(0, FIRST_ROWS);
      listEl.replaceChildren(...shown.map((t) => h('button', { class: `prow${t.issuer ? ' stock' : ''}`, onclick: () => choose(t) },
        tokenIcon(this.chainId, t.address, t.symbol, 28, t.logo),
        h('div', { class: 'pname' },
          h('b', {}, t.symbol, t.issuer ? h('i', { class: 'badge' }, 'Stock') : null),
          h('span', {}, t.listed ? t.name : `${t.name} · not on the list`),
          t.issuer ? h('em', { class: 'issuer' }, ISSUER[t.issuer]) : null))));
      if (!s && rows.length > shown.length) listEl.append(h('div', { class: 'pmore' }, `${rows.length - shown.length} more: type to search (try "stock").`));
      if (isAddress(q.trim()) && !rows.length) {
        listEl.append(h('button', { class: 'prow imp', onclick: () => void this.importToken(q.trim(), side) }, h('b', {}, 'Use this address'), h('span', {}, 'Not on the list: check it is the token you mean.')));
      }
      // Dexscreener: only for names the list does not carry, after the user stops typing.
      clearTimeout(dexTimer);
      dexAbort?.abort();
      dexEl.replaceChildren();
      if (s.length < 2 || isAddress(q.trim())) return;
      dexTimer = setTimeout(() => {
        dexAbort = new AbortController();
        const known = new Set(all.map((t) => t.address.toLowerCase()));
        searchDexscreener(this.chainId, s, dexAbort.signal).then((hits) => {
          const fresh = hits.filter((x) => !known.has(x.address.toLowerCase()));
          if (!fresh.length) return;
          dexEl.replaceChildren(h('div', { class: 'phead' }, 'On Dexscreener · not on our list'), ...fresh.map((x) => h('button', { class: 'prow', onclick: () => void this.importToken(x.address, side) },
            tokenIcon(this.chainId, x.address, x.symbol, 28),
            h('div', { class: 'pname' }, h('b', {}, x.symbol), h('span', {}, `${x.name} · liquidity $${Math.round(x.liquidityUsd).toLocaleString('en-US')}`), h('span', { class: 'addr' }, short(x.address))))));
        }).catch(() => { /* search is optional; the list still works */ });
      }, 350);
    };
    const search = h('input', { class: 'search', placeholder: 'Symbol, name, "stock" or 0x address', 'aria-label': 'Search tokens', oninput: (e) => fill((e.target as HTMLInputElement).value) });
    fill('');
    setTimeout(() => search.focus(), 0);
    return h('div', { class: 'sheet', role: 'dialog', 'aria-label': 'Select a token' },
      h('div', { class: 'head' }, h('span', { class: 'title' }, side === 'in' ? 'You pay' : 'You receive'), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => { clearTimeout(dexTimer); dexAbort?.abort(); this.picker = null; this.render(); } }, '×')),
      search, h('div', { class: 'pscroll' }, listEl, dexEl));
  }

  private walletView(list: { name: string; icon?: string; provider: Eip1193Provider }[]) {
    return h('div', { class: 'sheet', role: 'dialog', 'aria-label': 'Choose a wallet' },
      h('div', { class: 'head' }, h('span', { class: 'title' }, 'Choose a wallet'), h('button', { class: 'x', 'aria-label': 'Close', onclick: () => { this.wallets = null; this.render(); } }, '×')),
      h('div', { class: 'plist' }, ...list.map((w) => h('button', { class: 'prow', onclick: () => { this.wallets = null; this.render(); void this.useProvider(w.provider, true); } },
        w.icon ? h('img', { src: w.icon, alt: '', width: '20', height: '20' }) : null, h('b', {}, w.name)))));
  }

  /** Repaint the parts that change with a quote, without rebuilding inputs (keeps focus). */
  private renderState() {
    const { out, details, status, cta } = this.ui;
    if (!out) return;
    const q = this.quote;
    out.textContent = q ? fmt(q.amountOut, this.tout.decimals) : '0.0';
    this.ui.usdIn.textContent = q ? fmtUsd(this.usdIn) : '';
    this.ui.usdOut.textContent = q ? fmtUsd(this.usdOut) : '';
    details.replaceChildren();
    if (q) {
      const est = minOutFor(q.amountOut, this.slippageBps, q.checks.ironFloor.ironFloor);
      const signed = this.review?.plan.minOut;
      const customMin = this.customMinRaw();
      const minRow = signed !== undefined
        ? [`Minimum received (signed)`, `${fmt(signed, this.tout.decimals)} ${this.tout.symbol}`]
        : customMin !== undefined
          ? [`Minimum received (yours)`, `${fmt(customMin, this.tout.decimals)} ${this.tout.symbol}`]
          : [`Minimum received (est.)`, `${fmt(est, this.tout.decimals)} ${this.tout.symbol}`];
      const amt = this.amountIn();
      const rate = amt ? Number(formatUnits(q.amountOut, this.tout.decimals)) / Number(formatUnits(amt, this.tin.decimals)) : 0;
      const impact = q.checks.priceImpact.bps / 100;
      const src = q.deploymentSource === 'override' ? 'pinned by this site' : q.deploymentSource === 'remote' ? 'from the published manifest' : 'built-in';
      const rows: [string, string | Node][] = [
        ['Rate', `1 ${this.tin.symbol} ≈ ${rate.toPrecision(6).replace(/\.?0+$/, '')} ${this.tout.symbol}`],
        ['Price impact', `${impact.toFixed(2)}%`],
        [minRow[0], minRow[1]],
        ['Route', `${q.checks.routeShape.hops} hop${q.checks.routeShape.hops === 1 ? '' : 's'} · protocol fee included`],
        ['Router', h('a', { href: `${EXPLORERS[this.chainId]}/address/${q.router}`, target: '_blank', rel: 'noopener' }, `${short(q.router)} · v${q.version} · ${src}`)],
      ];
      const unit = (usd: string | null, v: bigint | undefined, d: number) => {
        const n = usd === null || !v ? NaN : Number(usd) / Number(formatUnits(v, d));
        return Number.isFinite(n) && n > 0 ? n : null;
      };
      let thirdParty = false;
      for (const [t, price] of [[this.tin, unit(this.usdIn, amt, this.tin.decimals)], [this.tout, unit(this.usdOut, q.amountOut, this.tout.decimals)]] as const) {
        const pv = partnerView(t.symbol, this.signalsFor(t), price, EXPLORERS[this.chainId]);
        if (t.issuer) rows.push([`${t.symbol} issuer`, h('span', { class: 'issuer' }, ISSUER[t.issuer], pv.verifiedBy ? h('i', { class: 'verified' }, ` · ✓ ${pv.verifiedBy}`) : null)]);
        rows.push(...pv.rows);
        thirdParty ||= !!pv.verifiedBy || pv.rows.length > 0;
      }
      if (thirdParty) rows.push(['', h('span', { class: 'tp', title: THIRD_PARTY_NOTE }, `${THIRD_PARTY_LABEL} · ${THIRD_PARTY_NOTE}`)]);
      if (this.review?.wrapFirst) rows.push(['Steps', 'wrap ETH → approve WETH → swap']);
      else if (this.review?.plan.approval) rows.push(['Steps', `approve ${this.tin.symbol} (exact amount) → swap`]);
      details.append(...rows.map(([k, v]) => h('div', { class: 'drow' }, h('span', {}, k), h('span', {}, v))));
    }
    const list: Alert[] = q
      ? alertsFor({
        impactBps: q.checks.priceImpact.bps,
        usdIn: this.usdIn,
        unlisted: [this.tin, this.tout].filter((t) => !t.listed).map((t) => ({ symbol: t.symbol, link: `${EXPLORERS[this.chainId]}/token/${t.address}`, decimals: t.decimals })),
        linkNode: linkNodeFor(this.cfg, this.chainId),
        slippageBps: this.slippageBps,
        defaultSlippageBps: DEFAULT_SLIPPAGE_BPS,
        slippageFromLink: this.cfg.slippageFromLink && this.slippageBps === this.cfg.slippageBps,
      }).alerts
      : [];
    if (q) for (const t of [this.tin, this.tout]) {
      const a = partnerView(t.symbol, this.signals.get(this.sigKey(t)), null, EXPLORERS[this.chainId]).alert;
      if (a) list.push(a);
    }
    this.ui.alerts.replaceChildren(...list.map((a) => h('div', { class: `alert ${a.level}`, role: a.level === 'danger' ? 'alert' : 'note' },
      h('b', {}, `⚠ ${a.title}`), h('p', {}, a.text),
      a.link ? h('a', { href: a.link, target: '_blank', rel: 'noopener' }, 'Check the address ↗') : null,
      a.accept !== undefined ? h('label', { class: 'accept' },
        h('input', { type: 'checkbox', checked: this.accepted.has(a.id), onchange: (e) => { if ((e.target as HTMLInputElement).checked) this.accepted.add(a.id); else this.accepted.delete(a.id); this.renderState(); } }),
        a.accept) : null)));
    status.replaceChildren();
    status.className = `status ${this.status?.kind ?? ''}`;
    if (this.status) {
      status.append(this.status.text);
      if (this.status.link) status.append(' ', h('a', { href: this.status.link, target: '_blank', rel: 'noopener' }, 'View transaction ↗'));
    }
    const amt = this.amountIn();
    let label = 'Enter an amount';
    let on: (() => void) | null = null;
    if (!this.account) { label = this.hostProvider ? 'Connect the site\'s wallet' : 'Connect wallet'; on = () => void this.connect(); }
    else if (this.busy) label = 'Working…';
    else if (!amt) label = 'Enter an amount';
    else if (!q) label = 'No quote yet';
    else if (unaccepted(list, this.accepted).length) label = 'Tick the box under each warning to continue';
    else if (!this.review) { label = 'Review swap'; on = () => void this.onReview(); }
    else { const n = this.review.steps.length; label = n > 1 ? `Confirm · ${n} transactions` : 'Confirm swap'; on = () => void this.onConfirm(); }
    cta.textContent = label;
    (cta as HTMLButtonElement).disabled = !on || this.busy;
    cta.onclick = on;
  }

  destroy() {
    clearTimeout(this.timer);
    this.detach.forEach((d) => d());
    this.root.replaceChildren();
    this.host.removeAttribute('data-bzp-widget');
  }
}
