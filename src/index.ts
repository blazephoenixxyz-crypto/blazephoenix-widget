// =============================================================================
//  Entry point of widget.js.
//
//  1. <script src="https://blazephoenix.xyz/widget.js" data-chain="base" async></script>
//     mounts a swap card right after the tag (or inside data-target).
//  2. data-manual on the tag skips that; call window.BlazePhoenixWidget.mount()
//     yourself, e.g. to hand over your site's wallet (an EIP-1193 provider).
//  3. The hosted page /embed/swap/ calls mountEmbed(), for an <iframe>.
// =============================================================================

import { SwapWidget, VERSION } from './widget.js';
import { optionsFromAttributes, optionsFromEmbedUrl, type WidgetOptions } from './config.js';

export { SwapWidget, VERSION };
export * from './config.js';

const MSG = 'bzp:embed-height';

function el(target: string | HTMLElement): HTMLElement {
  const t = typeof target === 'string' ? document.querySelector<HTMLElement>(target) : target;
  if (!t) throw new Error(`BlazePhoenix widget: no element matches ${String(target)}`);
  return t;
}

/** Mount a swap card into an element (or a CSS selector). Options set in code may include `provider`. */
export function mount(target: string | HTMLElement, options: WidgetOptions = {}): SwapWidget {
  const t = el(target);
  t.setAttribute('data-bzp-widget', VERSION);
  return new SwapWidget(t, options);
}

/** For the hosted iframe page: options from its URL (never contract pins), height sent to the parent. */
export function mountEmbed(target: string | HTMLElement): SwapWidget {
  const t = el(target);
  const w = mount(t, optionsFromEmbedUrl(location.search, location.hash));
  if (window.parent !== window && typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(() => {
      window.parent.postMessage({ type: MSG, height: Math.ceil(t.getBoundingClientRect().height) }, '*');
    }).observe(t);
  }
  return w;
}

function attrs(s: Element): Record<string, string> {
  const a: Record<string, string> = {};
  for (const x of Array.from(s.attributes)) a[x.name] = x.value;
  return a;
}

function autoMount(script: HTMLScriptElement) {
  if (script.hasAttribute('data-bzp-mounted') || script.hasAttribute('data-manual')) return;
  script.setAttribute('data-bzp-mounted', '1');
  const a = attrs(script);
  const box = document.createElement('div');
  box.style.cssText = 'display:block;width:100%;max-width:440px';
  const target = a['data-target'] ? document.querySelector(a['data-target']) : null;
  if (target) target.appendChild(box);
  else script.parentNode?.insertBefore(box, script.nextSibling);
  mount(box, optionsFromAttributes(a));
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const api = { mount, mountEmbed, version: VERSION };
  (window as unknown as { BlazePhoenixWidget: typeof api }).BlazePhoenixWidget = api;
  const run = () => {
    const cur = document.currentScript as HTMLScriptElement | null;
    if (cur && /\/widget(\.min)?\.js(\?|$)/.test(cur.src)) autoMount(cur);
    document.querySelectorAll<HTMLScriptElement>('script[src$="/widget.js"]').forEach(autoMount);
    window.dispatchEvent(new CustomEvent('blazephoenix:widget-ready', { detail: api }));
  };
  run();
}
