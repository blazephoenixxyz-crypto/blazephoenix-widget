// Regenerates src/tokens.ts from a checkout of the BlazePhoenix site:
//   npx tsx scripts/sync-tokens.ts ../Blaze-Phoenix-Site
// Same sources and order as the site's token picker (src/lib/tokenList.ts merge()):
//   1. curated tokens (src/config/tokens.ts TOKENS);
//   2. registry stocks: Base from Coinbase's list (src/config/baseStocks.ts, issuer 'cb'),
//      Robinhood Chain from Robinhood's registry (ROBINHOOD_STOCK_TOKENS, issuer 'rh'),
//      with the logo the site bundles for them;
//   3. tokens already traded through the Router (src/data/tradedTokens.json).
// Keeps symbol, name, address, decimals, plus issuer and logo for stocks.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

type Meta = { symbol: string; name: string; address: string; decimals: number; logoURI?: string };
const site = process.argv[2];
if (!site) { console.error('usage: npx tsx scripts/sync-tokens.ts <site checkout>'); process.exit(2); }
const load = async (p: string) => import(pathToFileURL(resolve(site, p)).href);
const { TOKENS, ROBINHOOD_STOCK_TOKENS } = (await load('src/config/tokens.ts')) as { TOKENS: Record<string, Meta[]>; ROBINHOOD_STOCK_TOKENS: Meta[] };
const { BASE_STOCK_TOKENS } = (await load('src/config/baseStocks.ts')) as { BASE_STOCK_TOKENS: Meta[] };
const TRADED = JSON.parse(readFileSync(resolve(site, 'src/data/tradedTokens.json'), 'utf8')) as { chains: Record<string, Meta[]> };

const SITE = 'https://blazephoenix.xyz';
// Base stocks: the site's bundled copy of the issuer icon (the issuer's host serves octet-stream + nosniff,
// which a browser will not draw cross-origin). Robinhood stocks: the same company's Base icon, else the generic one.
const cbLogo = (t: Meta) => (t.logoURI ? `${SITE}/tokens/cb/${t.address.toLowerCase()}.webp` : undefined);
const cbByTicker = new Map(BASE_STOCK_TOKENS.filter((t) => t.logoURI).map((t) => [t.symbol, cbLogo(t)!]));
const rhLogo = (t: Meta) => cbByTicker.get(`${t.symbol}c`) ?? `${SITE}/tokens/rh/stock.webp`;

const out = resolve(import.meta.dirname, '../src/tokens.ts');
const head = readFileSync(out, 'utf8').split('export const TOKEN_LIST')[0];
// The site marks native ether with the 0xEeee… sentinel; the widget uses the 'ETH' symbol.
const q = (s: string) => (/^0xe{40}$/i.test(s) ? "'ETH'" : `'${s}'`);
const row = (t: Meta, extra = '') =>
  `    { symbol: ${JSON.stringify(t.symbol)}, name: ${JSON.stringify(t.name)}, address: ${q(t.address)}, decimals: ${t.decimals}${extra} },\n`;

let body = 'export const TOKEN_LIST: Record<number, readonly ListedToken[]> = {\n';
let n = 0;
const chains = [...new Set([...Object.keys(TOKENS), '8453', '4663'])].sort((a, b) => order(a) - order(b));
for (const cid of chains) {
  const curated = TOKENS[cid] ?? [];
  // Curated rows keep ETH and WETH both (same address, different symbol); later tiers skip any address already in.
  const seenRow = new Set<string>();
  const seenAddr = new Set<string>();
  const add = (t: Meta, extra = '', curatedRow = false) => {
    const a = t.address.toLowerCase();
    const k = `${a}:${t.symbol.toLowerCase()}`;
    if (curatedRow ? seenRow.has(k) : seenAddr.has(a)) return '';
    seenRow.add(k); seenAddr.add(a); n++;
    return row(t, extra);
  };
  // Stocks are marked by ADDRESS, as on the site: a clone can share the ticker, never the address.
  const stocks = cid === '8453' ? BASE_STOCK_TOKENS : cid === '4663' ? ROBINHOOD_STOCK_TOKENS : [];
  const issuer = cid === '8453' ? 'cb' : 'rh';
  const stockExtra = new Map(stocks.map((t) => {
    const logo = cid === '8453' ? cbLogo(t) : rhLogo(t);
    return [t.address.toLowerCase(), `, issuer: '${issuer}'${logo ? `, logo: '${logo}'` : ''}`];
  }));
  body += `  ${cid}: [\n`;
  for (const t of curated) body += add(t, stockExtra.get(t.address.toLowerCase()) ?? '', true);
  for (const t of stocks) body += add(t, stockExtra.get(t.address.toLowerCase()));
  for (const t of TRADED.chains[cid] ?? []) body += add({ ...t, name: t.name ?? t.symbol });
  body += '  ],\n';
}
body += '};\n';
writeFileSync(out, head + body);
console.log(`src/tokens.ts: ${n} tokens on ${chains.length} networks`);

function order(cid: string) { const i = [8453, 1, 10, 42161, 4663].indexOf(Number(cid)); return i < 0 ? 99 : i; }
