import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function loadBrowserContext() {
  const ctx = { console };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  ctx.self = ctx;
  vm.createContext(ctx);
  for (const rel of ['src/lib/marked.umd.js', 'src/hs-styles.js', 'src/engine.js', 'src/templates.js']) {
    vm.runInContext(readFileSync(join(root, rel), 'utf8'), ctx, { filename: rel });
  }
  return ctx;
}

const browserCtx = loadBrowserContext();
const engine = browserCtx.WXEngine;
const templates = browserCtx.WX_TEMPLATES;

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
    'scripts/build-ext.mjs',
    'scripts/dev.mjs',
    'extension/background.js',
    'extension/content-mp.js',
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

  const fontLines = engSrc.match(/^const (?:FONT|SERIF|CLAUDE_SERIF|MONO) = .*$/gm) || [];
  assert.equal(fontLines.length, 4);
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

test('parseImgAgeMs parses timestamped image IDs for multi-tab GC protection', () => {
  const now = 1795858713671;
  const recentTs = now - 5 * 60 * 1000;
  const oldTs = now - 30 * 60 * 60 * 1000;

  const recentId = `img-${recentTs.toString(36)}-a1b2`;
  const oldId = `img-${oldTs.toString(36)}-c3d4`;

  assert.equal(engine.parseImgAgeMs(recentId, now), 5 * 60 * 1000);
  assert.equal(engine.parseImgAgeMs(oldId, now), 30 * 60 * 60 * 1000);
  assert.equal(engine.parseImgAgeMs('img-unknown', now), Infinity);
});

test('splitTrailingNote handles nested parentheses and preserves standalone values', () => {
  assert.deepEqual(
    { ...engine.splitTrailingNote('$112.11M（▲ YoY +16.6% (固定汇率)）') },
    { val: '$112.11M', note: '▲ YoY +16.6% (固定汇率)' }
  );
  assert.deepEqual(
    { ...engine.splitTrailingNote('99.5% (3 家试点门店均值)') },
    { val: '99.5%', note: '3 家试点门店均值' }
  );
  assert.deepEqual(
    { ...engine.splitTrailingNote('¥0.18～0.22') },
    { val: '¥0.18～0.22', note: '' }
  );
});

test('Callout header and body stay separated when breaks is false, and 3 vertical templates render cleanly', () => {
  assert.equal(engine.DEFAULTS.skipH1, false, 'DEFAULTS should expose skipH1: false');

  const calloutMd = [
    '> [!预期差] 市场一致预期 vs 本次拆解结论',
    '> 市场普遍担忧后段晶圆产能受限，但高毛利新品放量对冲了成本压力。'
  ].join('\n');
  const htmlNoBreaks = engine.mdToHtml(calloutMd, { ...engine.DEFAULTS, breaks: false });
  assert.match(htmlNoBreaks, /<p>\[!预期差\] 市场一致预期 vs 本次拆解结论<\/p>\s*<p>市场普遍担忧后段晶圆产能受限/);

  assert.deepEqual(Object.keys(templates), ['rfid', 'earnings', 'benchmark']);
  for (const [key, tpl] of Object.entries(templates)) {
    assert.equal(tpl.theme, 'rfid-research', `Template ${key} should use rfid-research theme`);
    assert.ok(tpl.name && tpl.md.length > 300, `Template ${key} should have non-trivial markdown`);
    const rendered = engine.mdToHtml(tpl.md, engine.DEFAULTS);
    assert.match(rendered, /<h1>/, `Template ${key} should render H1`);
    assert.match(rendered, /<table>/, `Template ${key} should render comparison/financial table`);
  }

  const engSrc = readFileSync(join(root, 'src/engine.js'), 'utf8');
  assert.match(engSrc, /font-variant-numeric:tabular-nums/);
  assert.match(engSrc, /word-break:keep-all/);
  assert.match(engSrc, /const noteCol = \/\^▲\/\.test\(it\.note\)/);
});

test('latepost-depth uses authentic LatePost crimson editorial styles, supports fontSize scaling, and guards justify bleed', () => {
  const lp = engine.THEMES['latepost-depth'];
  assert.ok(lp, 'latepost-depth theme should exist');
  assert.equal(lp.group, '精选样式');
  assert.equal(lp.fixedColor, true);
  assert.equal(lp.color, '#c8161d');

  const s15 = lp.build('#c8161d', 15);
  const s17 = lp.build('#c8161d', 17);
  assert.match(s15.h2, /font-size:19px/);
  assert.match(s17.h2, /font-size:21px/);
  assert.equal(/background-color:\s*#d32f2f/i.test(s15.h2), false, 'h2 must not be a full red banner');
  assert.equal(s15.strong, 'font-weight:700;color:#c8161d;', 'strong should be dark crimson without background or padding');
  assert.equal(/max-height/i.test(s15.img), false, 'img must not lock max-height');
  assert.equal(/border:\s*2px/i.test(s15.img), false, 'img must not wrap in red border');
  assert.match(s15.td, /text-align:left/);
  assert.match(s15.table, /border-top:2px solid #c8161d/);

  const engSrc = readFileSync(join(root, 'src/engine.js'), 'utf8');
  assert.match(engSrc, /const ensureLeft =/);
  assert.match(engSrc, /CODE\|STRONG\|MARK/);

  const cl = engine.THEMES['wechat-anthropic'];
  assert.ok(cl, 'wechat-anthropic theme should exist');
  assert.equal(cl.group, '精选样式');
  assert.equal(cl.fixedColor, true);
  assert.equal(cl.color, '#d97757');
  const cl16 = cl.build('#d97757', 16);
  assert.match(cl16.rootExtra, /Georgia,'Noto Serif SC'/);
  assert.match(cl16.rootExtra, /background-color:#faf9f5/);
  assert.equal(cl16.strong, 'font-weight:700;color:#c6613f;');
  assert.match(cl16.blockquote, /font-style:normal/);
  assert.match(cl16.pre, /background-color:#191918/);
  assert.equal(/max-height/i.test(cl16.img), false);

  const wd = engine.THEMES['wechat-default'];
  assert.equal(wd.group, '精选样式');
  assert.equal(wd.fixed, undefined, 'wechat-default should unlock both color and fontSize');
  assert.equal(wd.color, '#07c160');
  const wd16 = wd.build('#07c160', 16);
  assert.equal(wd16.strong, 'font-weight:700;color:#111;');
  assert.equal(/max-height/i.test(wd16.img), false);

  const wt = engine.THEMES['wechat-tech'];
  assert.equal(wt.group, '精选样式');
  assert.equal(wt.fixedColor, true);
  assert.equal(wt.color, '#0969da');
  const wt16 = wt.build('#0969da', 16);
  assert.equal(wt16.strong, 'font-weight:700;color:#0f172a;');
  assert.match(wt16.code, /color:#0550ae/);
  assert.match(wt16.pre, /background-color:#161b22/);
  assert.equal(/max-height/i.test(wt16.img), false);
});

test('all 29 themes pass WeChat safety, CJK fallback, contrast, and font-size unlock invariants', () => {
  const allEntries = Object.entries(engine.THEMES);
  assert.equal(allEntries.length, 29, 'Should expose all 29 themes');

  for (const [k, t] of allEntries) {
    assert.equal(Boolean(t.fixed), false, `Theme ${k} should unlock fontSize adjustment`);
    assert.match(t.color || '', /^#[0-9a-f]{6}$/i, `Theme ${k} must have a valid 6-digit hex color`);
  }

  const engSrc = readFileSync(join(root, 'src/engine.js'), 'utf8');
  assert.equal(/font-family:[^;`"]*"/.test(engSrc), false, 'engine.js must not use double quotes inside font-family');
  assert.match(engine.THEMES.purple.build('#7c4dff', 16).h2Inner, /background-color:#7c4dff/);

  const hsSrc = readFileSync(join(root, 'src/hs-styles.js'), 'utf8');
  assert.equal(/max-height\s*:/i.test(hsSrc), false, 'hs-styles.js must not clamp image max-height');
  assert.equal(/\bwavy\b/i.test(hsSrc), false, 'hs-styles.js must not use invalid wavy border style');
  assert.equal(/border-image\s*:/i.test(hsSrc), false, 'hs-styles.js must not use WeChat-stripped border-image');
  assert.equal(/\d+%\s*\/\s*\d+%/.test(hsSrc), false, 'hs-styles.js must not use blob/egg slash border-radius');
  assert.equal(/font-weight\s*:\s*[123]00\b/.test(hsSrc), false, 'hs-styles.js must avoid hairline 100-300 font weights');

  const hsStyles = browserCtx.HS_STYLES;
  for (const [k, def] of Object.entries(hsStyles)) {
    const st = def.styles;
    assert.match(
      st.container,
      /PingFang SC|Songti SC|Noto Sans|Noto Serif/,
      `Curated theme ${k} container must include CJK font fallback`
    );
    assert.equal(/padding-left\s*:/.test(st.li || ''), false, `Curated theme ${k} li must not add bullet-gap padding-left`);
    assert.equal(/text-indent\s*:/.test(st.p || ''), false, `Curated theme ${k} p must not hardcode text-indent`);
    assert.equal(/#86868b/i.test(st.p || ''), false, `Curated theme ${k} p must not use low-contrast #86868b`);
  }

  for (const [k, t] of allEntries) {
    const s14 = engine.styles({ ...engine.DEFAULTS, theme: k, color: t.color, fontSize: '14', indent: false });
    const s17 = engine.styles({ ...engine.DEFAULTS, theme: k, color: t.color, fontSize: '17', indent: true });
    assert.equal(s14.f, 14, `Theme ${k} should compute S.f = 14`);
    assert.equal(s17.f, 17, `Theme ${k} should compute S.f = 17`);
    assert.match(s14.root, /font-size:\s*14px/, `Theme ${k} root should scale to 14px`);
    assert.match(s17.root, /font-size:\s*17px/, `Theme ${k} root should scale to 17px`);
    const h1Size14 = parseInt((s14.h1.match(/font-size:\s*(\d+)px/) || [])[1], 10);
    const h1Size17 = parseInt((s17.h1.match(/font-size:\s*(\d+)px/) || [])[1], 10);
    assert.ok(h1Size17 > h1Size14, `Theme ${k} h1 should scale up from 14px (${h1Size14}) to 17px (${h1Size17})`);
    assert.equal(/text-indent/.test(s14.p), false, `Theme ${k} p must not indent when indent=false`);
    assert.match(s17.p, /text-indent:\s*2em/, `Theme ${k} p must indent when indent=true`);
    assert.equal(/max-height/i.test(s14.img), false, `Theme ${k} runtime img must not clamp max-height`);
    assert.equal(/padding-left/i.test(s14.li), false, `Theme ${k} runtime li must not add padding-left`);
    for (const alignKey of ['h1', 'h2', 'h3', 'blockquote', 'li', 'th', 'td']) {
      assert.match(s14[alignKey], /text-align\s*:/i, `Theme ${k} ${alignKey} must set explicit text-align`);
    }
    assert.equal(s14.h3Inner, undefined, `Theme ${k} must not use inline h3Inner span that slices multi-line headings`);
    for (const hk of ['h1', 'h2', 'h3']) {
      const lh = parseFloat((s14[hk].match(/line-height:\s*(\d+(?:\.\d+)?)/i) || [])[1] || '0');
      assert.ok(lh >= 1.45, `Theme ${k} ${hk} line-height (${lh}) should be >= 1.45 for multi-line CJK readability`);
    }
    for (const [prop, val] of Object.entries(s14)) {
      if (typeof val === 'string') {
        assert.equal(val.includes('"'), false, `Theme ${k} style.${prop} must not contain double quotes: ${val}`);
      }
    }
  }
  assert.equal(engine.styles({ ...engine.DEFAULTS, theme: 'gaudi-organic' }).dark, true, 'gaudi-organic pre should be detected as dark');
});

test('normalizeTablesForMd expands rowspan and colspan without shifting columns', () => {
  // Minimal DOM mock sufficient for normalizeTablesForMd
  class MockNode {
    constructor(tagName, text = '') {
      this.tagName = tagName;
      this.nodeType = tagName === '#text' ? 3 : 1;
      this._text = text;
      this.childNodes = [];
      this.attrs = new Map();
      this.parentNode = null;
    }
    get children() { return this.childNodes.filter(c => c.nodeType === 1); }
    get firstChild() { return this.childNodes[0] || null; }
    get textContent() {
      return this.nodeType === 3 ? this._text : this.childNodes.map(c => c.textContent).join('');
    }
    set textContent(v) {
      this.childNodes.forEach(c => { c.parentNode = null; });
      this.childNodes = v ? [new MockNode('#text', String(v))] : [];
    }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    getAttribute(k) { return this.attrs.get(k) || null; }
    appendChild(n) {
      if (n.parentNode) {
        const idx = n.parentNode.childNodes.indexOf(n);
        if (idx !== -1) n.parentNode.childNodes.splice(idx, 1);
      }
      n.parentNode = this;
      this.childNodes.push(n);
      return n;
    }
    remove() {
      if (!this.parentNode) return;
      const idx = this.parentNode.childNodes.indexOf(this);
      if (idx !== -1) this.parentNode.childNodes.splice(idx, 1);
      this.parentNode = null;
    }
    querySelectorAll(sel) {
      const want = new Set(sel.split(',').map(s => s.trim().toUpperCase()));
      const out = [];
      const walk = node => {
        for (const c of node.children) {
          if (want.has(c.tagName)) out.push(c);
          walk(c);
        }
      };
      if (sel === 'td p, th p') return [];
      walk(this);
      return out;
    }
  }
  const doc = new MockNode('DOCUMENT');
  doc.createElement = tag => new MockNode(tag.toUpperCase());
  doc.createTextNode = txt => new MockNode('#text', txt);

  const table = doc.createElement('table');
  doc.appendChild(table);
  const mkCell = (tag, txt, attrs = {}) => {
    const c = doc.createElement(tag);
    c.appendChild(doc.createTextNode(txt));
    Object.entries(attrs).forEach(([k, v]) => c.setAttribute(k, v));
    return c;
  };
  const r0 = doc.createElement('tr');
  r0.appendChild(mkCell('th', '大类'));
  r0.appendChild(mkCell('th', '细分'));
  r0.appendChild(mkCell('th', '2026年', { colspan: 2 }));
  const r1 = doc.createElement('tr');
  r1.appendChild(mkCell('td', '营业收入', { rowspan: 2 }));
  r1.appendChild(mkCell('td', '端点芯片'));
  r1.appendChild(mkCell('td', '97.32'));
  r1.appendChild(mkCell('td', '96.43'));
  const r2 = doc.createElement('tr');
  r2.appendChild(mkCell('td', '系统业务'));
  r2.appendChild(mkCell('td', '14.82'));
  r2.appendChild(mkCell('td', '12.06'));
  table.appendChild(r0);
  table.appendChild(r1);
  table.appendChild(r2);

  const res = engine.normalizeTablesForMd(doc);
  assert.equal(res.mergedTables, 1);

  const rows = table.querySelectorAll('tr').map(tr => tr.children.map(c => c.textContent));
  assert.deepEqual(rows, [
    ['大类', '细分', '2026年', ''],
    ['营业收入', '端点芯片', '97.32', '96.43'],
    ['', '系统业务', '14.82', '12.06']
  ]);
});

test('dist build artifacts are content-hashed, complete, and properly split', () => {
  const distDir = join(root, 'dist');
  const required = [
    'index.html',
    'favicon.png',
    'robots.txt',
    'sitemap.xml',
    '_headers',
    'LICENSE',
    'LICENSE-huasheng.txt',
    'THIRD_PARTY_NOTICES.md'
  ];
  for (const rel of required) {
    assert.equal(existsSync(join(distDir, rel)), true, `Missing dist artifact: ${rel}`);
  }
  assert.equal(existsSync(join(distDir, 'standalone.html')), false, 'dist/standalone.html must not be deployed');

  const indexHtml = readFileSync(join(distDir, 'index.html'), 'utf8');
  assert.equal(indexHtml.includes('mammoth.browser.min'), false, 'index.html must not eagerly load mammoth');
  assert.equal(/<script(?![^>]*\bsrc=)[^>]*>/i.test(indexHtml), false, 'index.html must not contain inline scripts');
  assert.match(indexHtml, /<meta name="description"/);
  assert.match(indexHtml, /<meta property="og:title"/);
  assert.match(indexHtml, /id="widthSwitch"/);
  assert.match(indexHtml, /id="resizer"/);

  const assetRefs = [...indexHtml.matchAll(/(?:href|src)="\.\/(assets\/[^"]+)"/g)].map(m => m[1]);
  assert.equal(assetRefs.length, 9, 'index.html should reference 1 hashed CSS + 8 hashed JS assets');
  for (const rel of assetRefs) {
    assert.match(rel, /^assets\/.+\.[0-9a-f]{8}\.(?:css|js)$/, `Asset must carry 8-char hash: ${rel}`);
    assert.equal(existsSync(join(distDir, rel)), true, `Referenced hashed asset missing: ${rel}`);
  }

  const editorRel = assetRefs.find(r => r.startsWith('assets/editor.'));
  const editorBuilt = readFileSync(join(distDir, editorRel), 'utf8');
  const mammothMatch = editorBuilt.match(/\.\/(assets\/mammoth\.browser\.min\.[0-9a-f]{8}\.js)/);
  assert.ok(mammothMatch, 'Hashed editor.js must reference hashed mammoth bundle');
  assert.equal(existsSync(join(distDir, mammothMatch[1])), true, 'Hashed mammoth bundle must exist in dist/assets');

  const standalonePath = join(root, 'release/md2wechat-standalone.html');
  assert.equal(existsSync(standalonePath), true, 'Missing release/md2wechat-standalone.html');
  const standaloneHtml = readFileSync(standalonePath, 'utf8');
  assert.match(standaloneHtml, /lib\/mammoth\.browser\.min\.js/);
  assert.match(standaloneHtml, /data:image\/png;base64,/);
});

test('Chrome MV3 extension package (dist-ext & zip) is valid and CSP-compliant', () => {
  const distExtDir = join(root, 'dist-ext');
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const manifestPath = join(distExtDir, 'manifest.json');
  assert.equal(existsSync(manifestPath), true, 'Missing dist-ext/manifest.json');

  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.version, pkg.version);
  assert.equal(manifest.side_panel.default_path, 'index.html');
  assert.equal(existsSync(join(distExtDir, manifest.side_panel.default_path)), true);
  assert.equal(existsSync(join(distExtDir, manifest.background.service_worker)), true);

  // Verify narrow permissions + optional host permissions
  assert.deepEqual(manifest.host_permissions, ['https://mp.weixin.qq.com/*']);
  assert.equal(manifest.permissions.includes('sidePanel'), true);
  assert.equal(manifest.permissions.includes('unlimitedStorage'), true);
  assert.equal(manifest.permissions.includes('tabs'), false, 'Should avoid broad tabs permission');
  assert.equal(Array.isArray(manifest.optional_host_permissions), true);
  assert.match(manifest.content_security_policy.extension_pages, /script-src 'self'/);

  for (const iconRel of Object.values(manifest.icons)) {
    assert.equal(existsSync(join(distExtDir, iconRel)), true, `Missing extension icon: ${iconRel}`);
  }
  for (const cs of manifest.content_scripts) {
    for (const jsRel of cs.js) {
      assert.equal(existsSync(join(distExtDir, jsRel)), true, `Missing content script: ${jsRel}`);
    }
  }

  const extIndexHtml = readFileSync(join(distExtDir, 'index.html'), 'utf8');
  assert.equal(/<script(?![^>]*\bsrc=)[^>]*>/i.test(extIndexHtml), false, 'Extension index.html must not contain inline scripts');
  const extScriptRefs = [...extIndexHtml.matchAll(/<script[^>]*\bsrc="\.\/([^"]+)"/g)].map(m => m[1]);
  assert.equal(extScriptRefs.length, 8);
  for (const rel of extScriptRefs) {
    assert.equal(existsSync(join(distExtDir, rel)), true, `Missing extension script: ${rel}`);
  }

  const zipPath = join(root, 'release/md2wechat-chrome-ext.zip');
  assert.equal(existsSync(zipPath), true, 'Missing release/md2wechat-chrome-ext.zip');
  const zipBuf = readFileSync(zipPath);
  assert.equal(zipBuf.readUInt32LE(0), 0x04034b50, 'Extension zip must start with PK local header');
  assert.ok(zipBuf.length > 100 * 1024, 'Extension zip should contain bundled assets');
});
