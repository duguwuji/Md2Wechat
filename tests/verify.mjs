import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function loadBrowserEngine() {
  const ctx = { console };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  ctx.self = ctx;
  vm.createContext(ctx);
  for (const rel of ['src/lib/marked.umd.js', 'src/hs-styles.js', 'src/engine.js']) {
    vm.runInContext(readFileSync(join(root, rel), 'utf8'), ctx, { filename: rel });
  }
  return ctx.WXEngine;
}

const engine = loadBrowserEngine();

test('all JS and MJS files pass node --check', () => {
  const files = [
    'src/hs-styles.js',
    'src/engine.js',
    'src/templates.js',
    'src/editor.js',
    'src/lib/marked.umd.js',
    'src/lib/highlight.min.js',
    'src/lib/mammoth.browser.min.js',
    'src/lib/turndown.js',
    'src/lib/turndown-plugin-gfm.js',
    'scripts/build.mjs',
    'scripts/dev.mjs',
    'tests/verify.mjs'
  ];
  for (const rel of files) {
    execFileSync(process.execPath, ['--check', join(root, rel)], { stdio: 'pipe' });
  }
});

test('static security & compatibility checks on source files', () => {
  const engSrc = readFileSync(join(root, 'src/engine.js'), 'utf8');
  const edSrc = readFileSync(join(root, 'src/editor.js'), 'utf8');
  const hsSrc = readFileSync(join(root, 'src/hs-styles.js'), 'utf8');

  assert.equal(/\(\?</.test(engSrc), false, 'engine.js must not contain regex lookbehind');
  assert.equal(/\(\?</.test(edSrc), false, 'editor.js must not contain regex lookbehind');
  assert.equal(/window\.__wx\b/.test(edSrc), false, 'editor.js must not expose window.__wx');

  const fontLines = engSrc.match(/^const (?:FONT|SERIF|MONO) = .*$/gm) || [];
  assert.equal(fontLines.length, 3);
  for (const line of fontLines) {
    assert.equal(line.includes('"'), false, `Font constant must not contain double quotes: ${line}`);
  }

  assert.equal(/background-clip/.test(hsSrc), false, 'hs-styles.js must not use background-clip:text');
  assert.equal(/data:image\/svg\+xml/.test(hsSrc), false, 'hs-styles.js must not use svg data URIs');
  assert.equal(/50% 50%/.test(hsSrc), false, 'hs-styles.js must not crop images into ovals');
});

test('mdToHtml preserves **** and --- inside fenced and inline code', () => {
  const md = [
    '正文开始 **** 结束。',
    '',
    '行内代码 `const mask = "138****1234";` 保留星号。',
    '',
    '```js',
    '/* **** */',
    'const phone = "138****1234";',
    '- - -',
    '```',
    '',
    '````markdown',
    '```',
    '****',
    '```',
    '````',
    '',
    '- - -'
  ].join('\n');

  const html = engine.mdToHtml(md, engine.DEFAULTS);
  assert.match(html, /138\*\*\*\*1234/);
  assert.match(html, /\/\* \*\*\*\* \*\//);
  assert.match(html, /<pre><code class="language-markdown">[\s\S]*\*\*\*\*[\s\S]*<\/code><\/pre>/);
  assert.match(html, /<hr\s*\/?>/);
  assert.match(html, /正文开始\s+结束/);
});

test('mdToHtml handles math without lookbehind and keeps currency literals intact', () => {
  const md = [
    '质能方程 $E=mc^2$ 与矩阵 $a_i$。',
    '',
    '价格是 $100 和 $200，以及带空格的 $a $ 不应转换。',
    '',
    '$$a^2 + b^2 = c^2$$'
  ].join('\n');

  const html = engine.mdToHtml(md, engine.DEFAULTS);
  assert.match(html, /E=mc²/);
  assert.match(html, /a<sub>i<\/sub>/);
  assert.match(html, /\$100 和 \$200/);
  assert.match(html, /\$a \$/);
  assert.match(html, /<em>a² \+ b² = c²<\/em>/);
});

test('mdToHtml handles bold adjacent to Chinese punctuation', () => {
  const md = '增长 **18.27%**；**（标题）**：已完成。';
  const html = engine.mdToHtml(md, engine.DEFAULTS);
  assert.match(html, /<strong>18\.27%<\/strong>；<strong>（标题）<\/strong>：/);
});

test('isSafeImgUrl allows safe image schemes and rejects SVG/script schemes', () => {
  assert.equal(engine.isSafeImgUrl('https://example.com/a.png'), true);
  assert.equal(engine.isSafeImgUrl('http://example.com/a.jpg'), true);
  assert.equal(engine.isSafeImgUrl('//cdn.example.com/a.webp'), true);
  assert.equal(engine.isSafeImgUrl('img://img-abc123'), true);
  assert.equal(engine.isSafeImgUrl('blob:https://md.iotrfid.top/1234'), true);
  assert.equal(engine.isSafeImgUrl('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(engine.isSafeImgUrl('data:image/gif;base64,R0lGODlh'), true);

  assert.equal(engine.isSafeImgUrl('data:image/svg+xml;base64,PHN2Zy8+'), false);
  assert.equal(engine.isSafeImgUrl('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(engine.isSafeImgUrl('javascript:alert(1)'), false);
  assert.equal(engine.isSafeImgUrl('file:///etc/passwd'), false);
});

test('mdToHtml preserves sup/sub inside GFM tables and engine avoids anywhere wrap on wide tables', () => {
  const md = [
    '| 指标 | Q3 | 环比 |',
    '| --- | --- | --- |',
    '| 总营业收入 | 112.11 | +3.4%<sup>1</sup> |',
    '| GAAP 毛利率 | 52.8%<sup>4</sup> | H<sub>2</sub>O |'
  ].join('\n');
  const html = engine.mdToHtml(md, engine.DEFAULTS);
  assert.match(html, /\+3\.4%<sup>1<\/sup>/);
  assert.match(html, /52\.8%<sup>4<\/sup>/);
  assert.match(html, /H<sub>2<\/sub>O/);

  const engSrc = readFileSync(join(root, 'src/engine.js'), 'utf8');
  assert.match(engSrc, /word-break:normal;overflow-wrap:break-word;/);
  assert.equal(/padding:6px 7px !important;word-break:break-word;overflow-wrap:anywhere/.test(engSrc), false);
});

test('dist build artifacts are complete and properly split', () => {
  const distDir = join(root, 'dist');
  const required = [
    'index.html',
    'styles.css',
    'hs-styles.js',
    'engine.js',
    'templates.js',
    'editor.js',
    'favicon.png',
    'robots.txt',
    'sitemap.xml',
    '_headers',
    'LICENSE-huasheng.txt',
    'lib/marked.umd.js',
    'lib/highlight.min.js',
    'lib/mammoth.browser.min.js',
    'lib/turndown.js',
    'lib/turndown-plugin-gfm.js'
  ];
  for (const rel of required) {
    assert.equal(existsSync(join(distDir, rel)), true, `Missing dist artifact: ${rel}`);
  }
  assert.equal(existsSync(join(distDir, 'standalone.html')), false, 'dist/standalone.html must not be deployed');

  const indexHtml = readFileSync(join(distDir, 'index.html'), 'utf8');
  assert.equal(indexHtml.includes('mammoth.browser.min.js'), false, 'index.html must not eagerly load mammoth');
  assert.equal(/<script(?![^>]*\bsrc=)[^>]*>/i.test(indexHtml), false, 'index.html must not contain inline scripts');
  assert.match(indexHtml, /<meta name="description"/);
  assert.match(indexHtml, /<meta property="og:title"/);

  const standalonePath = join(root, 'release/md2wechat-standalone.html');
  assert.equal(existsSync(standalonePath), true, 'Missing release/md2wechat-standalone.html');
  const standaloneHtml = readFileSync(standalonePath, 'utf8');
  assert.match(standaloneHtml, /lib\/mammoth\.browser\.min\.js/);
  assert.match(standaloneHtml, /data:image\/png;base64,/);
});
