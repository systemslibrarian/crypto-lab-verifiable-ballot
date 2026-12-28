// Compressed-size budget for the shipped bundle. Keeps the lab's performance
// advantage from silently eroding. Run after `npm run build`.
import { readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

const BUDGETS = {
  lab: { js: 35 * 1024, css: 10 * 1024 }, // gzip bytes
  // The shared student workspace of the Challenge. It is loaded after the first panel, and it is
  // larger than the whole lab, so it has its own limit and cannot hide growth of the lab.
  challenge: { js: 45 * 1024, css: 6 * 1024 },
};
const partOf = (file) => (/^(student-challenge|runtime)-/.test(file) ? 'challenge' : 'lab');
const assetsDir = join('dist', 'assets');

let files;
try {
  files = readdirSync(assetsDir);
} catch {
  console.error('No dist/assets — run `npm run build` first.');
  process.exit(1);
}

const totals = { lab: { js: 0, css: 0 }, challenge: { js: 0, css: 0 } };
for (const f of files) {
  const ext = f.endsWith('.js') ? 'js' : f.endsWith('.css') ? 'css' : null;
  if (!ext) continue;
  const gz = gzipSync(readFileSync(join(assetsDir, f))).length;
  totals[partOf(f)][ext] += gz;
  console.log(`  ${f}: ${(gz / 1024).toFixed(2)} kB gzip`);
}

let failed = false;
for (const [part, sizes] of Object.entries(totals)) {
  for (const [ext, used] of Object.entries(sizes)) {
    const budget = BUDGETS[part][ext];
    const ok = used > 0 && used <= budget; // nothing at all means that a file got another name
    failed ||= !ok;
    console.log(
      `${ok ? 'OK  ' : 'FAIL'} ${part} ${ext.toUpperCase()}: ${(used / 1024).toFixed(2)} kB / ${(budget / 1024).toFixed(0)} kB gzip budget`,
    );
  }
}
process.exit(failed ? 1 : 0);
