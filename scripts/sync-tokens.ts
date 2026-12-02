// Regenerates src/tokens.ts from a checkout of the BlazePhoenix site:
//   npx tsx scripts/sync-tokens.ts ../Blaze-Phoenix-Site
// Reads TOKENS from <site>/src/config/tokens.ts and keeps symbol, name, address and decimals.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const site = process.argv[2];
if (!site) { console.error('usage: npx tsx scripts/sync-tokens.ts <site checkout>'); process.exit(2); }
const { TOKENS } = (await import(pathToFileURL(resolve(site, 'src/config/tokens.ts')).href)) as {
  TOKENS: Record<string, { symbol: string; name: string; address: string; decimals: number }[]>;
};
const out = resolve(import.meta.dirname, '../src/tokens.ts');
const head = readFileSync(out, 'utf8').split('export const TOKEN_LIST')[0];
// The site marks native ether with the 0xEeee… sentinel; the widget uses the 'ETH' symbol.
const q = (s: string) => (/^0xe{40}$/i.test(s) ? "'ETH'" : `'${s}'`);
let body = 'export const TOKEN_LIST: Record<number, readonly ListedToken[]> = {\n';
for (const [cid, list] of Object.entries(TOKENS).sort((a, b) => order(a[0]) - order(b[0]))) {
  body += `  ${cid}: [\n`;
  for (const t of list) body += `    { symbol: ${JSON.stringify(t.symbol)}, name: ${JSON.stringify(t.name)}, address: ${q(t.address)}, decimals: ${t.decimals} },\n`;
  body += '  ],\n';
}
body += '};\n';
writeFileSync(out, head + body);
console.log(`src/tokens.ts: ${Object.values(TOKENS).reduce((n, l) => n + l.length, 0)} tokens on ${Object.keys(TOKENS).length} networks`);

function order(cid: string) { const i = [8453, 1, 10, 42161, 4663].indexOf(Number(cid)); return i < 0 ? 99 : i; }
