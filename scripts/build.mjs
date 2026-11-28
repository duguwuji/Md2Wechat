import { cpSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(root, 'src');
const pubDir = join(root, 'public');
const distDir = join(root, 'dist');
const releaseDir = join(root, 'release');

rmSync(distDir, { recursive: true, force: true });
mkdirSync(join(distDir, 'lib'), { recursive: true });
mkdirSync(releaseDir, { recursive: true });

// 1. Copy static assets & modular app files
cpSync(pubDir, distDir, { recursive: true });
cpSync(join(root, 'LICENSE-huasheng.txt'), join(distDir, 'LICENSE-huasheng.txt'));

for (const file of ['index.html', 'styles.css', 'hs-styles.js', 'engine.js', 'templates.js', 'editor.js']) {
  cpSync(join(srcDir, file), join(distDir, file));
}
for (const lib of ['marked.umd.js', 'highlight.min.js', 'mammoth.browser.min.js', 'turndown.js', 'turndown-plugin-gfm.js']) {
  cpSync(join(srcDir, 'lib', lib), join(distDir, 'lib', lib));
}

// 2. Build standalone single-file offline HTML (including mammoth & inline favicon)
const html = readFileSync(join(srcDir, 'index.html'), 'utf8');
const css = readFileSync(join(srcDir, 'styles.css'), 'utf8');
const faviconDataUri = 'data:image/png;base64,' + readFileSync(join(pubDir, 'favicon.png')).toString('base64');

const scriptOrder = [
  'lib/marked.umd.js',
  'lib/highlight.min.js',
  'lib/mammoth.browser.min.js',
  'lib/turndown.js',
  'lib/turndown-plugin-gfm.js',
  'hs-styles.js',
  'engine.js',
  'templates.js',
  'editor.js'
];
const inlinedScripts = scriptOrder
  .map(rel => `<script>\n/* ---- ${rel} ---- */\n${readFileSync(join(srcDir, rel), 'utf8').replace(/<\/script/gi, '<\\/script')}\n</script>`)
  .join('\n');

let standalone = html
  .replace(/href="\.\/favicon\.png"/g, `href="${faviconDataUri}"`)
  .replace(/src="\.\/favicon\.png"/g, `src="${faviconDataUri}"`)
  .replace('<link rel="stylesheet" href="./styles.css">', `<style>\n${css}\n</style>`)
  .replace(/(\s*<script defer src="\.\/[^"]+"><\/script>)+/, '')
  .replace('</body>', `${inlinedScripts}\n</body>`);

writeFileSync(join(releaseDir, 'md2wechat-standalone.html'), standalone, 'utf8');

// 3. Report bundle sizes
const kb = bytes => `${(bytes / 1024).toFixed(1)} KB`;
const initialAssets = [
  'index.html',
  'styles.css',
  'favicon.png',
  'lib/marked.umd.js',
  'lib/highlight.min.js',
  'lib/turndown.js',
  'lib/turndown-plugin-gfm.js',
  'hs-styles.js',
  'engine.js',
  'templates.js',
  'editor.js'
];
const initialTotal = initialAssets.reduce((sum, rel) => sum + statSync(join(distDir, rel)).size, 0);
const mammothSize = statSync(join(distDir, 'lib/mammoth.browser.min.js')).size;
const standaloneSize = statSync(join(releaseDir, 'md2wechat-standalone.html')).size;

console.log(`Built dist/ successfully:`);
console.log(`  Initial load assets (without mammoth):    ${kb(initialTotal)}`);
console.log(`  Lazy-loaded mammoth.browser.min.js:       ${kb(mammothSize)}`);
console.log(`  Offline release/md2wechat-standalone.html:${kb(standaloneSize)}`);
