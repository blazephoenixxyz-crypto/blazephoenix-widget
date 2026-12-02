// Bundle src/index.ts into one self-contained file: dist/widget.js (IIFE, minified).
import { build } from 'esbuild';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const result = await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['es2020'],
  minify: true,
  legalComments: 'none',
  outfile: 'dist/widget.js',
  metafile: true,
  banner: { js: `/*! BlazePhoenix swap widget v${pkg.version} | MIT | ${pkg.repository.url.replace(/^git\+|\.git$/g, '')} */` },
});
const bytes = Object.values(result.metafile.outputs)[0].bytes;
console.log(`dist/widget.js ${bytes} bytes`);
