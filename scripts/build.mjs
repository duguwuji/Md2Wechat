import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(root, 'src');
const pubDir = join(root, 'public');
const distDir = join(root, 'dist');
const assetsDir = join(distDir, 'assets');
const releaseDir = join(root, 'release');

rmSync(distDir, { recursive: true, force: true });
mkdirSync(assetsDir, { recursive: true });
mkdirSync(releaseDir, { recursive: true });

// 1. Copy public static files and legal notices
cpSync(pubDir, distDir, { recursive: true });
for (const docFile of ['LICENSE', 'LICENSE-huasheng.txt', 'THIRD_PARTY_NOTICES.md']) {
  const srcPath = join(root, docFile);
  if (existsSync(srcPath)) cpSync(srcPath, join(distDir, docFile));
}

function writeHashedAsset(relName, contentBufOrStr) {
  const buf = Buffer.isBuffer(contentBufOrStr) ? contentBufOrStr : Buffer.from(contentBufOrStr, 'utf8');
  const hash = createHash('sha256').update(buf).digest('hex').slice(0, 8);
  const ext = extname(relName);
  const base = basename(relName, ext);
  const fileName = `${base}.${hash}${ext}`;
  writeFileSync(join(assetsDir, fileName), buf);
  return `./assets/${fileName}`;
}

// 2. Emit content-hashed CSS & JS assets into dist/assets/
const assetMap = new Map();
const mammothRel = writeHashedAsset('mammoth.browser.min.js', readFileSync(join(srcDir, 'lib/mammoth.browser.min.js')));
assetMap.set('./lib/mammoth.browser.min.js', mammothRel);

for (const lib of ['marked.umd.js', 'highlight.min.js', 'turndown.js', 'turndown-plugin-gfm.js']) {
  assetMap.set(`./lib/${lib}`, writeHashedAsset(lib, readFileSync(join(srcDir, 'lib', lib))));
}
for (const file of ['styles.css', 'hs-styles.js', 'engine.js', 'templates.js']) {
  assetMap.set(`./${file}`, writeHashedAsset(file, readFileSync(join(srcDir, file))));
}
const rawEditor = readFileSync(join(srcDir, 'editor.js'), 'utf8');
if (!rawEditor.includes("'./lib/mammoth.browser.min.js'")) {
  throw new Error("Expected './lib/mammoth.browser.min.js' in src/editor.js");
}
const hashedEditor = rawEditor.replace("'./lib/mammoth.browser.min.js'", `'${mammothRel}'`);
assetMap.set('./editor.js', writeHashedAsset('editor.js', hashedEditor));

// Rewrite asset URLs in dist/index.html
const srcHtml = readFileSync(join(srcDir, 'index.html'), 'utf8');
let distHtml = srcHtml;
for (const [origUrl, hashedUrl] of assetMap.entries()) {
  distHtml = distHtml.split(`"${origUrl}"`).join(`"${hashedUrl}"`);
}
writeFileSync(join(distDir, 'index.html'), distHtml, 'utf8');

// 3. Build standalone single-file offline HTML (including mammoth & inline favicon)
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

const standalone = srcHtml
  .replace(/href="\.\/favicon\.png"/g, `href="${faviconDataUri}"`)
  .replace(/src="\.\/favicon\.png"/g, `src="${faviconDataUri}"`)
  .replace('<link rel="stylesheet" href="./styles.css">', `<style>\n${css}\n</style>`)
  .replace(/(\s*<script defer src="\.\/[^"]+"><\/script>)+/, '')
  .replace('</body>', `${inlinedScripts}\n</body>`);

writeFileSync(join(releaseDir, 'md2wechat-standalone.html'), standalone, 'utf8');

// 4. Report bundle sizes
const kb = bytes => `${(bytes / 1024).toFixed(1)} KB`;
const initialFiles = [
  'index.html',
  'favicon.png',
  ...[...assetMap.entries()].filter(([k]) => k !== './lib/mammoth.browser.min.js').map(([, v]) => v.slice(2))
];
const initialTotal = initialFiles.reduce((sum, rel) => sum + statSync(join(distDir, rel)).size, 0);
const mammothSize = statSync(join(distDir, mammothRel.slice(2))).size;
const standaloneSize = statSync(join(releaseDir, 'md2wechat-standalone.html')).size;

console.log(`Built dist/ successfully:`);
console.log(`  Initial load assets (without mammoth):     ${kb(initialTotal)}`);
console.log(`  Lazy-loaded ${mammothRel}: ${kb(mammothSize)}`);
console.log(`  Offline release/md2wechat-standalone.html: ${kb(standaloneSize)}`);
