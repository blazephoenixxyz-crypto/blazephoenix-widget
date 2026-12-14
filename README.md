# BlazePhoenix swap widget

An embeddable swap card for [BlazePhoenix](https://blazephoenix.xyz). One `<script>` tag puts it on any page; an `<iframe>` works too.

- **Your nodes.** Set an RPC endpoint per network. Without one, the widget reads public nodes. Endpoints must be `https://` or `wss://`.
- **Addresses that follow new deployments.** By default the contracts come from the published deployment manifest, the same source as the SDK and the MCP server's `get_deployments`. When a new version is published there, the widget picks it up with no new release. Your own pins always win.
- **Network choice, visible minimum.** The user picks the network. The minimum they will receive is shown before signing and can be set by hand.
- **Your wallet or theirs.** The widget can connect the visitor's browser wallet (EIP-6963), or use the wallet your site already connected (any EIP-1193 provider).
- **Swap only.** The UI is a single swap card, in English.

Built on [`@blazephoenix/sdk`](https://www.npmjs.com/package/@blazephoenix/sdk) and [viem](https://viem.sh). MIT licensed.

## Quick start

```html
<script src="https://blazephoenix.xyz/widget.js" data-chain="base" async></script>
```

The card appears right after the tag. To place it elsewhere, add `data-target="#my-box"`.

The widget renders inside a Shadow DOM, so your page's CSS does not leak in and its CSS does not leak out. The card is up to 440 px wide and fills narrower containers.

## Script attributes

| Attribute | Example | Meaning |
|---|---|---|
| `data-chain` | `base` | Starting network: `base`, `ethereum`, `optimism`, `arbitrum`, `robinhood` or a chain id. Default `base`. |
| `data-chains` | `base,arbitrum` | Networks offered in the selector. Default: all five. |
| `data-in` / `data-out` | `ETH` / `USDC` | Starting tokens, as a symbol from the built-in list or a `0x` address. |
| `data-amount` | `0.1` | Starting amount, in units of the input token. |
| `data-slippage` | `0.5` | Slippage in percent, from 0 to 50. Default `0.5`. |
| `data-theme` | `light` | `dark` (default) or `light`. |
| `data-rpc` | `https://base.example` | Your endpoint for the network in `data-chain`. Comma-separate several. |
| `data-rpc-<chainId>` | `data-rpc-42161="wss://arb.example"` | Your endpoint for one network. |
| `data-rpc-fallback` | `off` | Use only your endpoints, with no public fallback. |
| `data-router-<chainId>`, `data-quoter-<chainId>` | `data-router-8453="0x…"` | Pin the contracts for one network. Router and Quoter are both required. |
| `data-version-<chainId>` | `1.0.0` | The version of the contracts you pinned. |
| `data-hub-<chainId>`, `data-solver-<chainId>`, `data-core-<chainId>` | | Pins for the other contracts of a 2.x set. |
| `data-manifest` | `off` | Do not fetch the manifest. Use only the addresses built into the SDK, plus your pins. |
| `data-target` | `#swap` | CSS selector of the element to mount into. |
| `data-manual` | | Do not mount automatically. Call `BlazePhoenixWidget.mount()` yourself. |

## JavaScript API: use your site's wallet

If your site already has a connected wallet, hand its EIP-1193 provider to the widget. The widget then uses that account and does not show its own wallet picker.

```html
<div id="swap"></div>
<script src="https://blazephoenix.xyz/widget.js" data-manual></script>
<script>
  const widget = BlazePhoenixWidget.mount('#swap', {
    chain: 'base',
    provider: window.ethereum,            // or your wallet library's EIP-1193 provider
    followProviderChain: true,            // follow the wallet when it changes network (default)
    rpc: { 8453: 'https://base.example', 42161: ['https://arb.example', 'wss://arb.example/ws'] },
    contracts: { 8453: { router: '0x…', quoter: '0x…', version: '1.0.0' } },  // optional pins
    slippageBps: 50,
  });
  // Later, after your own connect or disconnect flow:
  // widget.setProvider(newProvider);  widget.setProvider(undefined);
  // widget.destroy();
</script>
```

With `async` on the tag, wait for the `blazephoenix:widget-ready` event on `window` before you call `mount`.

All options of `mount(target, options)`:

| Option | Type | Default |
|---|---|---|
| `chain` | name or chain id | `base` |
| `chains` | list or comma-separated names | all five |
| `rpc` | string, list, or `{ [chainId]: string \| string[] }` | public nodes |
| `rpcFallback` | boolean | `true` |
| `contracts` | `{ [chainId]: { router, quoter, hub?, solver?, core?, version? } }` | from the manifest |
| `manifest` | boolean | `true` |
| `tokenIn`, `tokenOut` | symbol or `0x` address | `ETH`, then `USDC` (`USDG` on Robinhood Chain) |
| `amount` | decimal string | empty |
| `slippageBps` | integer, 0 to 5000 | `50` |
| `theme` | `'dark' \| 'light'` | `'dark'` |
| `provider` | EIP-1193 provider | none: the visitor's own wallet |
| `followProviderChain` | boolean | `true` |
| `tokens` | `{ chainId, address, symbol, decimals, name? }[]` | none: extra tokens for the picker |

Invalid values are ignored with a `console.warn` that starts with `[BlazePhoenix widget]`. The widget then falls back to the default for that value and keeps running.

## iframe

```html
<iframe src="https://blazephoenix.xyz/embed/swap/?chain=base&in=ETH&out=USDC#rpc-8453=https%3A%2F%2Fbase.example"
        title="BlazePhoenix swap" style="width:100%;max-width:440px;height:640px;border:0"></iframe>
```

The query string accepts `chain`, `chains`, `in`, `out`, `amt`, `slippage` (in percent) and `theme`. RPC endpoints go in the fragment (`#rpc-<chainId>=<url>`), which the browser never sends to a server. Whoever writes the link chooses that node, and the node decides the quote and the minimum signed, so the card names it in a red warning: the visitor ticks that they trust it before any swap can be reviewed. To use your node with no warning, use the script tag.

The hosted page sends its height to the parent as `{ type: 'bzp:embed-height', height }` via `postMessage`.

Inside an iframe the widget can only use the visitor's own browser wallet. To use your site's wallet, use the script tag and the `provider` option.

The hosted page never reads contract addresses from its URL. A link to blazephoenix.xyz can therefore never point the swap at other contracts. To pin contracts, use the script tag.

## Where the addresses come from

For each network the widget uses, in order of precedence:

1. **Your pins** (`data-router-<id>` and the rest, or the `contracts` option).
2. **The published manifest** at `https://blazephoenix.xyz/api/deployments`. It is fetched when the widget starts and is served with `Access-Control-Allow-Origin: *`.
3. **The snapshot built into `@blazephoenix/sdk`.** It is used when the manifest is unreachable or turned off.

The manifest cannot move an address that is already built into the SDK. A version that only the manifest supplies is checked on your node before its first use: every address must hold code and, on 2.x, the contracts must report their version and reference each other. That check reads the contracts named in the manifest itself. It confirms a coherent deployment; it cannot tell who deployed it. If you want no runtime dependency on blazephoenix.xyz, pin the addresses or set `data-manifest="off"`.

The card shows which Router it uses, with its version and source: pinned by this site, from the published manifest, or built-in.

## Swaps, step by step

- **Quote.** The SDK reads the BlazePhoenix Quoter on your node. The card shows the rate, the price impact, the route hops and the minimum received.
- **Minimum received.** The default minimum comes from your slippage setting. Users can type their own. The SDK refuses a minimum below what the quote allows at that slippage, and one above what the swap can deliver. The value shown as *signed* is the one in the transaction.
- **Review, then send.** Before each transaction the widget checks that the wallet is on the right network. Approvals are for the exact amount. Right before the swap is sent, it is rebuilt and dry-run from the payer's address. If the dry-run fails, or the minimum would drop below the reviewed one, nothing is sent.
- **Builder code.** On Base, the SDK appends the BlazePhoenix builder code (ERC-8021 data suffix) to the swap calldata, so the swap is attributed to BlazePhoenix.
- **Native ether.** On 1.x deployments the Router takes ERC-20 tokens only. Paying with ETH therefore adds a first transaction that wraps it to WETH. Swaps towards ether deliver WETH, so WETH, not ETH, is offered as the output.

## Tokens

The picker carries the same lists as the BlazePhoenix app, in the same order (`src/tokens.ts`; regenerate it with `npx tsx scripts/sync-tokens.ts <site checkout>`): the curated tokens of each network, the tokenized stocks of the issuers' registries, and the tokens already traded through the Router. Stocks are matched by address, never by ticker, and are marked *Issued by Coinbase* on Base and *Issued by Robinhood Assets (Jersey) Limited* on Robinhood Chain. Typing "stock" lists them.

A name that is not on the list is also looked up on Dexscreener, keeping only pools with at least $50k of liquidity and $50k of 24h volume. Any other token can be added by pasting its address. Either way, the symbol, name and decimals are read on-chain, and the token is marked as not on the list. Integrators can add their own with the `tokens` option.

## Alerts

The bands are the same as in the BlazePhoenix app. From 5 % price impact, an amber warning shows the estimated loss in USD. From 15 %, a red panel appears, and the swap cannot be reviewed until the user ticks that they accept the impact. A token that is not on the list gets its own red warning, with a link to its page on the explorer and the decimals the node reported for it: the user ticks that they checked both. On the hosted page, a node set by the link gets a red warning too. Each red warning has its own tick, and any change to the order clears them all.

## Third-party signals

For tokenized stocks and for tokens that are not on the list, the widget asks two independent services, through the SDK's `thirdPartySignals`. Both are labelled *Third-party data source*: they are run by their own teams, not by BlazePhoenix, and they never block a swap or change the quote.

- [Proof of Stock](https://proofofstock.com) checks the address against the issuer's own list. On the list, the issuer row reads *Issued by Coinbase · ✓ Verified by Proof of Stock*. A token that resembles a listed stock gets a warning with the listed address. Not being on the list does not mean a token is fake.
- [StockGuard](https://stockguard.dev) gives a read-only NAV reference and the gap between the swap price and that reference. It is not advice. When the US market is closed, the row says the reference may lag.

When a service does not answer, its row is not shown. StockGuard currently answers cross-origin requests from blazephoenix.xyz only, so on other sites its row stays hidden.

## Content Security Policy

If your site sets a CSP, allow:

- `script-src https://blazephoenix.xyz`, for the script tag;
- `connect-src https://blazephoenix.xyz https://api.dexscreener.com https://proofofstock.com https://stockguard.dev` (manifest; token search for names not on the list; third-party signals) plus your RPC endpoints, or the public endpoints listed in `src/config.ts`;
- `img-src data: https://blazephoenix.xyz https://raw.githubusercontent.com https://dd.dexscreener.com`, for the inline logo, wallet icons and token logos (a token whose logo cannot load shows a monogram);
- `frame-src https://blazephoenix.xyz`, for the iframe.

## Build from source

```sh
npm ci
npm run check      # typecheck, build dist/widget.js, run the tests
```

`npm test` runs offline. The manifest fetch is stubbed and the SDK's real `Registry` resolves the addresses. The tests cover:

- RPC validation (https/wss only, public fallback, order);
- attribute parsing;
- the rule that the iframe URL never carries contract pins;
- pins against the manifest, a published 2.0.0, and an unreachable manifest;
- the wallet network check;
- the ETH wrap step;
- a scan of the built file.

`examples/` contains a static page that loads a local build. To try it, serve the repository root and open `/examples/`.

## License

[MIT](LICENSE)
