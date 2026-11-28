/* ---- engine.js ---- */
/* 公众号排版引擎：清洗 Word / Google 文档 / Notion / Markdown HTML，并输出全内联样式的公众号 HTML */
(function (global) {
'use strict';
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function rgba(hex, a) {
  let h = String(hex || '#07c160').replace('#', ''); if (h.length === 3) h = [...h].map(c => c + c).join('');
  const n = parseInt(h, 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
}
const DEFAULTS = { theme: 'wechat-default', color: '#07c160', fontSize: '16', footnote: true, caption: true, justify: true, breaks: true, highlight: true, indent: false, macCode: true, grid: true, skipH1: false };

/* ---------------- themes ---------------- */
const FONT = `-apple-system,BlinkMacSystemFont,'Helvetica Neue','PingFang SC','Hiragino Sans GB','Microsoft YaHei UI','Microsoft YaHei',Arial,sans-serif`;
const SERIF = `'Songti SC','Noto Serif SC','Source Han Serif SC',STSong,SimSun,Georgia,serif`;
const CLAUDE_SERIF = `Georgia,'Noto Serif SC','Source Han Serif SC','Songti SC',STSong,SimSun,serif`;
const MONO = `Menlo,Monaco,Consolas,'Courier New',monospace`;
const LIGHT_PRE = `background:#f6f8fa;color:#383a42;border:1px solid #eaecef;`;
const DARK_PRE = `background:#282c34;color:#abb2bf;`;
const inlineCode = (bg, fg) => `padding:2px 5px;margin:0 2px;border-radius:3px;background:${bg};color:${fg};font-size:90%;font-family:${MONO};`;
const THEMES = {
  classic: { name: '经典绿框', color: '#07c160', build: (c, f) => ({
    h1: `margin:1.4em 0 1em;font-size:${f + 7}px;font-weight:bold;text-align:center;color:#222;line-height:1.4;`,
    h2: `margin:1.8em 0 1em;padding-left:10px;border-left:4px solid ${c};font-size:${f + 4}px;font-weight:bold;color:#222;line-height:1.4;`,
    h3: `margin:1.5em 0 .8em;font-size:${f + 2}px;font-weight:bold;color:${c};line-height:1.4;`,
    strong: `font-weight:bold;color:${c};`,
    blockquote: `margin:1.2em 0;padding:10px 14px;border-left:3px solid ${c};background:${rgba(c, .06)};color:#666;border-radius:0 4px 4px 0;`,
    code: inlineCode(rgba(c, .1), c), pre: LIGHT_PRE, th: `background:${rgba(c, .1)};`
  }) },
  elegant: { name: '优雅居中', color: '#e07a5f', build: (c, f) => ({
    h1: `margin:1.4em 0 1em;font-size:${f + 7}px;font-weight:bold;text-align:center;color:${c};line-height:1.4;`,
    h2: `margin:2em 0 1.2em;text-align:center;font-size:${f + 3}px;font-weight:bold;line-height:1.4;`,
    h2Inner: `display:inline-block;padding:0 8px 6px;border-bottom:2px solid ${c};color:#222;`,
    h3: `margin:1.5em 0 .8em;font-size:${f + 1}px;font-weight:bold;color:#222;line-height:1.4;`,
    h3Inner: `padding:0 2px 2px;border-bottom:2px solid ${rgba(c, .35)};background:linear-gradient(transparent 62%,${rgba(c, .22)} 0);`,
    strong: `font-weight:bold;color:#222;border-bottom:2px solid ${rgba(c, .45)};`,
    blockquote: `margin:1.4em 0;padding:12px 16px;border:1px dashed ${rgba(c, .5)};background:#fafafa;color:#666;border-radius:6px;`,
    code: inlineCode('#f3f3f3', '#c7254e'), pre: `background:#fafafa;color:#383a42;border:1px solid #eee;`,
    hr: `border:0;border-top:1px dashed ${rgba(c, .6)};margin:2.2em 0;height:0;`, th: `background:#fafafa;`
  }) },
  minimal: { name: '极简黑白', color: '#333333', build: (c, f) => ({
    h1: `margin:1.4em 0 1em;font-size:${f + 7}px;font-weight:bold;color:#111;line-height:1.4;`,
    h2: `margin:1.8em 0 1em;padding-bottom:6px;border-bottom:1px solid #eee;font-size:${f + 4}px;font-weight:bold;color:#111;line-height:1.4;`,
    h3: `margin:1.5em 0 .8em;font-size:${f + 2}px;font-weight:bold;color:#111;line-height:1.4;`,
    strong: `font-weight:bold;color:#000;`,
    blockquote: `margin:1.2em 0;padding:4px 14px;border-left:3px solid #ddd;color:#666;`,
    code: inlineCode('#f2f2f2', '#333'), pre: `background:#f7f7f7;color:#333;`,
    hr: `border:0;border-top:1px solid #e5e5e5;margin:2em 0;height:0;`, th: `background:#f7f7f7;`
  }) },
  tech: { name: '科技色块', color: '#3370ff', dark: true, build: (c, f) => ({
    h1: `margin:1.4em 0 1em;font-size:${f + 7}px;font-weight:bold;text-align:center;color:${c};line-height:1.4;`,
    h2: `margin:1.8em 0 1em;font-size:${f + 3}px;font-weight:bold;line-height:1.5;`,
    h2Inner: `display:inline-block;padding:3px 12px;background-color:${c};color:#fff;border-radius:4px;`,
    h3: `margin:1.5em 0 .8em;padding-left:8px;border-left:3px solid ${c};font-size:${f + 1}px;font-weight:bold;color:${c};line-height:1.4;`,
    strong: `font-weight:bold;color:${c};`,
    blockquote: `margin:1.2em 0;padding:10px 14px;background:${rgba(c, .08)};color:#555;border-radius:6px;`,
    code: inlineCode(rgba(c, .1), c), pre: DARK_PRE, th: `background-color:${c};color:#fff;border-color:${c};`
  }) },
  warm: { name: '暖橙卡片', color: '#ff7a45', build: (c, f) => ({
    h1: `margin:1.4em 0 1em;font-size:${f + 7}px;font-weight:bold;text-align:center;color:${c};line-height:1.4;`,
    h2: `margin:1.8em 0 1em;padding:8px 14px;background:${rgba(c, .1)};border-radius:8px;font-size:${f + 3}px;font-weight:bold;color:${c};line-height:1.5;`,
    h3: `margin:1.5em 0 .8em;font-size:${f + 1}px;font-weight:bold;color:#333;line-height:1.4;`,
    h3Inner: `padding-bottom:3px;border-bottom:2px solid ${rgba(c, .45)};`,
    strong: `font-weight:bold;color:${c};`,
    blockquote: `margin:1.2em 0;padding:12px 16px;background:#fff8f3;border-left:4px solid ${c};color:#6b5a4e;border-radius:8px;`,
    code: inlineCode(rgba(c, .1), c), pre: `background:#fffaf5;color:#383a42;border:1px solid ${rgba(c, .18)};`,
    hr: `border:0;border-top:2px dotted ${rgba(c, .5)};margin:2em 0;height:0;`, th: `background:${rgba(c, .12)};`
  }) },
  purple: { name: '紫韵胶囊', color: '#7c4dff', build: (c, f) => ({
    h1: `margin:1.4em 0 1em;font-size:${f + 7}px;font-weight:bold;text-align:center;color:${c};line-height:1.4;`,
    h2: `margin:2em 0 1.2em;text-align:center;font-size:${f + 3}px;font-weight:bold;line-height:1.5;`,
    h2Inner: `display:inline-block;padding:5px 16px;border-radius:8px;color:#fff;background-color:${c};background:linear-gradient(90deg,${c},${rgba(c, .72)});`,
    h3: `margin:1.5em 0 .8em;padding-left:8px;border-left:3px solid ${c};font-size:${f + 1}px;font-weight:bold;color:${c};line-height:1.4;`,
    strong: `font-weight:bold;color:${c};`,
    blockquote: `margin:1.2em 0;padding:12px 16px;background:${rgba(c, .06)};color:#666;border-radius:8px;`,
    code: inlineCode(rgba(c, .1), c), pre: DARK_PRE, th: `background:${rgba(c, .12)};`
  }), dark: true },
  ink: { name: '书卷墨韵', color: '#8c6e4a', build: (c, f) => ({
    rootExtra: `font-family:${SERIF};color:#3a3a3a;letter-spacing:1px;`,
    h1: `margin:1.4em 0 1.2em;font-size:${f + 7}px;font-weight:bold;text-align:center;color:#2b2b2b;line-height:1.4;letter-spacing:3px;`,
    h2: `margin:2.2em 0 1.2em;text-align:center;font-size:${f + 3}px;font-weight:bold;color:#2b2b2b;line-height:1.6;letter-spacing:2px;`,
    h2Inner: `display:inline-block;padding:2px 12px;border-top:1px solid ${c};border-bottom:1px solid ${c};`,
    h3: `margin:1.6em 0 .8em;font-size:${f + 1}px;font-weight:bold;color:${c};line-height:1.5;`,
    strong: `font-weight:bold;color:#2b2b2b;`,
    blockquote: `margin:1.4em 0;padding:4px 16px;border-left:2px solid ${c};color:#6b5c4c;`,
    code: inlineCode('#f5f0e8', c), pre: `background:#faf7f2;color:#4a4036;border:1px solid #eee4d6;`,
    hr: `border:0;border-top:1px solid ${rgba(c, .4)};margin:2.4em 30%;height:0;`, th: `background:#faf7f2;`
  }) },
  magazine: { name: '杂志编号', color: '#e63946', build: (c, f) => ({
    h1: `margin:1.4em 0 1em;font-size:${f + 8}px;font-weight:900;color:#111;line-height:1.35;`,
    h2: `margin:2.2em 0 1em;padding-bottom:8px;border-bottom:1px solid #eee;font-size:${f + 4}px;font-weight:bold;color:#111;line-height:1.4;`,
    h2Num: `display:block;margin-bottom:4px;font-family:Georgia,'Times New Roman',serif;font-size:${f + 11}px;font-weight:900;font-style:italic;color:${c};line-height:1;`,
    h3: `margin:1.5em 0 .8em;font-size:${f + 1}px;font-weight:bold;color:#111;line-height:1.4;`,
    h3Inner: `padding-left:8px;border-left:4px solid ${c};`,
    strong: `font-weight:bold;color:#111;border-bottom:2px solid ${rgba(c, .5)};`,
    blockquote: `margin:1.4em 0;padding:14px 18px;background:#f8f8f8;border-top:3px solid ${c};color:#555;`,
    code: inlineCode('#f4f4f4', c), pre: DARK_PRE, th: `background-color:#111;color:#fff;border-color:#222;`
  }), dark: true },
  'rfid-research': { name: 'RFID·AI 产业研究', color: '#0b5cd5', research: true, build: (c, f) => ({
    rootExtra: 'color:#2b2f36;',
    h1: `margin:1.2em 0 1.1em;padding-bottom:12px;border-bottom:2px solid ${c};font-size:${f + 7}px;font-weight:bold;color:#0f1d33;line-height:1.4;`,
    h2: `margin:2.2em 0 1.1em;padding:9px 12px;background:${rgba(c, .06)};border-left:4px solid ${c};border-radius:0 4px 4px 0;font-size:${f + 3}px;font-weight:bold;color:#0f1d33;line-height:1.45;`,
    h2Num: `display:inline-block;margin-right:10px;padding:0 7px;border-radius:3px;background:${c};color:#fff;font-family:${MONO};font-size:${f - 1}px;font-weight:bold;line-height:1.7;vertical-align:1px;`,
    h3: `margin:1.6em 0 .8em;font-size:${f + 1}px;font-weight:bold;color:${c};line-height:1.45;`,
    h3Inner: `padding-left:9px;border-left:3px solid ${rgba(c, .45)};`,
    h4: `margin:1.3em 0 .6em;font-size:${f}px;font-weight:bold;color:#0f1d33;line-height:1.45;`,
    strong: `font-weight:bold;color:${c};`,
    blockquote: `margin:1.3em 0;padding:10px 14px;background:#f5f7fa;border-left:3px solid #c7d0dd;color:#5b6472;border-radius:0 4px 4px 0;`,
    code: inlineCode(rgba(c, .08), c), pre: `background:#1e2633;color:#abb2bf;`,
    table: `border-collapse:collapse;width:100%;font-size:${f - 2}px;line-height:1.55;font-variant-numeric:tabular-nums;`,
    th: `background:${c};color:#fff;border-color:${c};`,
    td: `border:1px solid #dde3ec;padding:7px 10px;text-align:left;`,
    tdFirst: `font-weight:bold;color:#0f1d33;background:${rgba(c, .04)};`,
    zebra: `background:#f7f9fc;`,
    hr: `border:0;height:1px;background:linear-gradient(90deg,transparent,${rgba(c, .5)},transparent);margin:2.2em 0;`
  }), dark: true },
  'latepost-depth': { name: '晚点风格', color: '#c8161d', fixedColor: true, dark: true, build: (c, f) => ({
    rootExtra: 'color:#1f2329;line-height:1.82;letter-spacing:.4px;',
    p: `margin:0 0 1.2em;color:#1f2329;line-height:1.82;`,
    h1: `margin:1.3em 0 1em;padding-bottom:12px;border-bottom:2px solid ${c};font-size:${f + 7}px;font-weight:700;color:#111;line-height:1.35;letter-spacing:.2px;text-align:left;`,
    h2: `margin:2.1em 0 1em;padding:2px 0 8px 12px;border-left:4px solid ${c};border-bottom:1px solid #eef0f3;font-size:${f + 4}px;font-weight:700;color:#111;line-height:1.4;text-align:left;`,
    h3: `margin:1.6em 0 .75em;font-size:${f + 2}px;font-weight:700;color:#111;line-height:1.45;text-align:left;`,
    h3Inner: `padding-bottom:3px;border-bottom:2px solid ${rgba(c, .55)};`,
    h4: `margin:1.3em 0 .6em;padding-left:8px;border-left:2px solid ${rgba(c, .6)};font-size:${f}px;font-weight:700;color:#2b2f36;line-height:1.45;text-align:left;`,
    strong: `font-weight:700;color:${c};`,
    em: `font-style:italic;color:#4e5969;`,
    blockquote: `margin:1.4em 0;padding:12px 16px;background:#f8f9fa;border-left:3px solid ${c};border-radius:0 4px 4px 0;color:#4e5969;font-size:${f - 1}px;line-height:1.75;text-align:left;`,
    code: inlineCode('#f4f5f7', '#b42318'),
    pre: `background:#1f2329;color:#e5e7eb;`,
    img: `display:block;max-width:100%;height:auto;margin:0 auto;border-radius:4px;`,
    caption: `margin-top:8px;font-size:${f - 3}px;color:#86909c;text-align:center;line-height:1.5;`,
    table: `border-collapse:collapse;width:100%;font-size:${f - 1}px;line-height:1.55;font-variant-numeric:tabular-nums;border-top:2px solid ${c};border-bottom:1.5px solid #1f2329;`,
    th: `background:#f7f8fa;color:#111;font-weight:700;border:none;border-bottom:1px solid #dcdfe6;padding:9px 10px;text-align:left;`,
    td: `border:none;border-bottom:1px solid #eef0f3;padding:8px 10px;color:#1f2329;text-align:left;`,
    zebra: `background:#fafbfc;`,
    hr: `border:0;height:2px;background:${c};width:48px;margin:2.4em auto;`
  }) },
  'wechat-anthropic': { name: 'Claude', color: '#d97757', fixedColor: true, dark: true, build: (c, f) => ({
    rootExtra: `font-family:${CLAUDE_SERIF};color:#141413;background-color:#faf9f5;padding:16px 14px 32px;border-radius:8px;line-height:1.85;letter-spacing:.3px;`,
    p: `margin:0 0 1.2em;color:#141413;line-height:1.85;`,
    h1: `margin:1.3em 0 1em;padding-bottom:12px;border-bottom:1.5px solid #e6e4d9;font-size:${f + 7}px;font-weight:700;color:#141413;line-height:1.35;letter-spacing:.2px;text-align:left;`,
    h2: `margin:2em 0 .95em;padding-left:11px;border-left:3.5px solid ${c};font-size:${f + 4}px;font-weight:700;color:#141413;line-height:1.4;letter-spacing:.2px;text-align:left;`,
    h3: `margin:1.55em 0 .7em;font-size:${f + 2}px;font-weight:700;color:#c6613f;line-height:1.45;text-align:left;`,
    h4: `margin:1.25em 0 .55em;font-size:${f}px;font-weight:700;color:#3d3d3a;line-height:1.45;text-align:left;`,
    strong: `font-weight:700;color:#c6613f;`,
    em: `font-style:italic;color:#575651;`,
    a: `color:#c6613f;text-decoration:none;border-bottom:1px solid rgba(217,119,87,.5);`,
    linkText: `color:#c6613f;`,
    blockquote: `margin:1.4em 0;padding:12px 16px;background-color:#f2f0e6;border-left:3px solid ${c};border-radius:0 6px 6px 0;color:#4a4945;font-size:${f - 1}px;line-height:1.78;font-style:normal;text-align:left;`,
    code: `padding:2px 6px;margin:0 2px;border-radius:4px;background-color:#f0eee4;border:1px solid #e3e0d3;color:#b85435;font-size:88%;font-family:${MONO};`,
    pre: `background-color:#191918;color:#e8e6dc;`,
    preCode: `display:block;white-space:pre;font-family:${MONO};font-size:13px;color:#e8e6dc;background:none;padding:0;margin:0;`,
    img: `display:block;max-width:100%;height:auto;margin:0 auto;border-radius:6px;border:1px solid #e8e6dc;`,
    caption: `margin-top:8px;font-size:${f - 3}px;color:#87867f;text-align:center;line-height:1.5;`,
    table: `border-collapse:collapse;width:100%;font-family:${FONT};font-size:${f - 1}px;line-height:1.55;font-variant-numeric:tabular-nums;background-color:#fcfbf8;border-top:2px solid ${c};border-bottom:1.5px solid #d5d2c4;`,
    th: `background-color:#f2f0e6;color:#141413;font-weight:700;border:none;border-bottom:1px solid #dedbc9;padding:8px 10px;text-align:left;`,
    td: `border:none;border-bottom:1px solid #ebe8dc;padding:8px 10px;color:#262624;text-align:left;`,
    zebra: `background-color:#f7f5ec;`,
    hr: `border:0;height:1px;background:#dedbc9;width:72px;margin:2.4em auto;`
  }) },
  'wechat-default': { name: '默认公众号风格', color: '#07c160', dark: true, build: (c, f) => ({
    rootExtra: 'color:#2b2f36;line-height:1.8;letter-spacing:.4px;',
    p: `margin:0 0 1.15em;color:#2b2f36;line-height:1.8;`,
    h1: `margin:1.3em 0 1em;padding-bottom:10px;border-bottom:2px solid ${c};font-size:${f + 7}px;font-weight:700;color:#111;line-height:1.38;text-align:left;`,
    h2: `margin:1.95em 0 .95em;padding-left:11px;border-left:4px solid ${c};font-size:${f + 4}px;font-weight:700;color:#111;line-height:1.42;text-align:left;`,
    h3: `margin:1.55em 0 .75em;font-size:${f + 2}px;font-weight:700;color:#1f2329;line-height:1.45;text-align:left;`,
    h3Inner: `padding-bottom:2px;border-bottom:2px solid ${rgba(c, .4)};`,
    h4: `margin:1.25em 0 .55em;font-size:${f}px;font-weight:700;color:#2b2f36;line-height:1.45;text-align:left;`,
    strong: `font-weight:700;color:#111;`,
    em: `font-style:italic;color:#5b6472;`,
    blockquote: `margin:1.3em 0;padding:12px 15px;background-color:#f7f8fa;border-left:3px solid ${c};border-radius:0 6px 6px 0;color:#5b6472;font-size:${f - 1}px;line-height:1.75;text-align:left;`,
    code: inlineCode('#f3f4f6', '#c92a2a'),
    pre: `background-color:#24292f;color:#e6edf3;`,
    preCode: `display:block;white-space:pre;font-family:${MONO};font-size:13px;color:#e6edf3;background:none;padding:0;margin:0;`,
    img: `display:block;max-width:100%;height:auto;margin:0 auto;border-radius:6px;`,
    table: `border-collapse:collapse;width:100%;font-size:${f - 1}px;line-height:1.55;font-variant-numeric:tabular-nums;`,
    th: `background-color:${rgba(c, .08)};color:#111;font-weight:700;border:1px solid #e5e7eb;padding:8px 10px;text-align:left;`,
    td: `border:1px solid #e5e7eb;padding:8px 10px;color:#2b2f36;text-align:left;`,
    zebra: `background-color:#fafbfc;`,
    hr: `border:0;height:1px;background:#e5e7eb;margin:2.2em 0;`
  }) },
  'wechat-tech': { name: '技术风格', color: '#0969da', fixedColor: true, dark: true, build: (c, f) => ({
    rootExtra: 'color:#1f2328;line-height:1.78;letter-spacing:.3px;',
    p: `margin:0 0 1.15em;color:#1f2328;line-height:1.78;`,
    h1: `margin:1.3em 0 1em;padding-bottom:11px;border-bottom:1.5px solid #d0d7de;font-size:${f + 7}px;font-weight:700;color:#0f172a;line-height:1.35;text-align:left;`,
    h2: `margin:2em 0 .95em;padding:6px 12px;border-left:4px solid ${c};background-color:#f4f8fe;background:linear-gradient(90deg,#f0f6ff 0%,rgba(240,246,255,0) 90%);border-radius:0 4px 4px 0;font-size:${f + 4}px;font-weight:700;color:#0f172a;line-height:1.4;text-align:left;`,
    h3: `margin:1.55em 0 .7em;padding-left:9px;border-left:3px solid ${rgba(c, .55)};font-size:${f + 2}px;font-weight:700;color:#0f172a;line-height:1.45;text-align:left;`,
    h4: `margin:1.25em 0 .55em;font-size:${f}px;font-weight:700;color:#1e293b;line-height:1.45;text-align:left;`,
    strong: `font-weight:700;color:#0f172a;`,
    em: `font-style:italic;color:#475569;`,
    blockquote: `margin:1.35em 0;padding:11px 15px;background-color:#f6f8fa;border-left:3.5px solid ${c};border-radius:0 6px 6px 0;color:#475569;font-size:${f - 1}px;line-height:1.75;text-align:left;`,
    code: `padding:2px 6px;margin:0 2px;border-radius:4px;background-color:#eff2f6;border:1px solid #d8dee4;color:#0550ae;font-size:88%;font-family:${MONO};`,
    pre: `background-color:#161b22;color:#e6edf3;`,
    preCode: `display:block;white-space:pre;font-family:${MONO};font-size:13px;color:#e6edf3;background:none;padding:0;margin:0;`,
    img: `display:block;max-width:100%;height:auto;margin:0 auto;border-radius:6px;border:1px solid #e5e7eb;`,
    table: `border-collapse:collapse;width:100%;font-size:${f - 1}px;line-height:1.55;font-variant-numeric:tabular-nums;`,
    th: `background-color:#f6f8fa;color:#0f172a;font-weight:700;border:1px solid #d8dee4;padding:8px 10px;text-align:left;`,
    td: `border:1px solid #d8dee4;padding:8px 10px;color:#1f2328;text-align:left;`,
    zebra: `background-color:#f9fbfd;`,
    hr: `border:0;height:1px;background:#d8dee4;margin:2.2em 0;`
  }) }
};
Object.values(THEMES).forEach(t => { t.group = '可调配色'; });
THEMES['rfid-research'].group = '专属模板'; THEMES['rfid-research'].recommended = true;
THEMES['wechat-default'].group = '精选样式';
THEMES['latepost-depth'].group = '精选样式'; THEMES['latepost-depth'].recommended = true;
THEMES['wechat-anthropic'].group = '精选样式'; THEMES['wechat-anthropic'].recommended = true;
THEMES['wechat-tech'].group = '精选样式'; THEMES['wechat-tech'].recommended = true;
const HS_RECOMMENDED = ['nikkei', 'wechat-anthropic', 'wechat-ft', 'wechat-nyt', 'latepost-depth', 'wechat-tech'];
const HS = global.HS_STYLES || {};

function cssVal(st, prop) { const m = (st || '').match(new RegExp('(?:^|[;\\s])' + prop + ':\\s*([^;!]+)')); return m ? m[1].trim() : null; }
function parseColor(c) {
  if (!c) return null; let m = c.match(/#([0-9a-f]{3,8})\b/i);
  if (m) { let x = m[1].slice(0, 6); if (x.length === 3) x = [...x].map(y => y + y).join(''); const n = parseInt(x, 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  m = c.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/); return m ? m.slice(1, 4).map(Number) : null;
}
function isDarkBg(st) { const rgb = parseColor(cssVal(st, 'background-color') || cssVal(st, 'background')); return !!rgb && (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) < 120; }
function toHex(rgb) { return '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join(''); }
const ensureLeft = s => (!s || /text-align\s*:/i.test(s)) ? s : 'text-align:left;' + s;

const ALL_THEMES = { 'rfid-research': THEMES['rfid-research'] };
Object.entries(HS).forEach(([k, v]) => {
  const accentRgb = parseColor(cssVal(v.styles && v.styles.a, 'color')) || [52, 152, 219];
  ALL_THEMES[k] = { name: v.name, sheet: v.styles, color: toHex(accentRgb), fixedColor: true, group: '精选样式', recommended: HS_RECOMMENDED.includes(k) };
});
Object.assign(ALL_THEMES, THEMES);

function sheetStyles(sh, o) {
  const targetF = Math.max(12, Math.min(22, +o.fontSize || 16));
  const baseF = parseFloat(cssVal(sh.container, 'font-size')) || 16;
  const scale = targetF / baseF;
  const norm = s => String(s || '')
    .replace(/"/g, "'")
    .replace(/position\s*:\s*relative\s*;?\s*/gi, '')
    .replace(/font-size\s*:\s*(\d+(?:\.\d+)?)px/gi, (_, n) => `font-size:${Math.max(12, Math.round(parseFloat(n) * scale))}px`);
  const left = s => ensureLeft(norm(s));
  const accentRgb = parseColor(cssVal(sh.a, 'color')) || [52, 152, 219];
  const accentHex = toHex(accentRgb);
  const base = baseStyles({ ...o, color: accentHex, fontSize: String(targetF) });
  const dark = isDarkBg(sh.pre);
  const pClean = norm(sh.p).replace(/text-indent\s*:\s*[^;]+;?\s*/gi, '');
  const liClean = left(sh.li).replace(/padding-left\s*:\s*[^;]+;?\s*/gi, '');
  const imgClean = norm(sh.img).replace(/max-height\s*:\s*[^;]+;?\s*/gi, '');
  let hrClean = norm(sh.hr);
  if (/gradient\(/i.test(hrClean) && !/background-color\s*:/i.test(hrClean)) {
    const hrRgb = parseColor(hrClean) || accentRgb;
    hrClean = `background-color:${toHex(hrRgb)};` + hrClean;
  }
  return { ...base,
    root: norm(sh.container) + (o.justify ? 'text-align:justify;' : ''),
    p: pClean + (o.indent ? 'text-indent:2em;' : ''),
    h1: left(sh.h1), h2: left(sh.h2), h3: left(sh.h3), h4: left(sh.h4), h5: left(sh.h5), h6: left(sh.h6),
    strong: norm(sh.strong), em: norm(sh.em), a: norm(sh.a), ul: norm(sh.ul), ol: norm(sh.ol), list: '', li: liClean,
    blockquote: left(sh.blockquote), code: norm(sh.code), hr: hrClean, img: imgClean, figure: 'margin:0;text-align:center;text-indent:0;',
    caption: `margin:-8px 0 18px;font-size:${Math.max(12, targetF - 3)}px;color:#86909c;text-align:center;line-height:1.5;`,
    tableWrap: 'overflow-x:auto;-webkit-overflow-scrolling:touch;', table: norm(sh.table) + 'font-variant-numeric:tabular-nums;', th: left(sh.th), td: left(sh.td), tr: norm(sh.tr), zebra: norm(sh.zebra),
    pre: norm(sh.pre), preBase: 'overflow-x:auto;text-align:left;text-indent:0;letter-spacing:0;',
    preCode: `display:block;white-space:pre;font-family:${MONO};font-size:${Math.max(12, targetF - 3)}px;line-height:1.65;background:none;padding:0;margin:0;border:none;color:${cssVal(sh.pre, 'color') || (dark ? '#abb2bf' : '#383a42')};`,
    dark, accent: accentHex, f: targetF };
}
function baseStyles(o) {
  const c = o.color, f = +o.fontSize;
  return {
    root: `font-family:${FONT};font-size:${f}px;color:#333;line-height:1.75;letter-spacing:.5px;word-break:break-word;overflow-wrap:break-word;${o.justify ? 'text-align:justify;' : ''}`,
    p: `margin:0 0 1.1em;${o.indent ? 'text-indent:2em;' : ''}`,
    h4: `margin:1.2em 0 .6em;font-size:${f + 1}px;font-weight:bold;color:#333;line-height:1.4;`,
    em: `font-style:italic;`, u: `text-decoration:underline;`, s: `text-decoration:line-through;color:#999;`,
    mark: `background:${rgba(c, .2)};color:inherit;padding:0 2px;`, sub: `font-size:75%;vertical-align:sub;line-height:0;`, supText: `font-size:75%;vertical-align:super;line-height:0;`,
    a: `color:${c};text-decoration:none;border-bottom:1px solid ${rgba(c, .5)};`, linkText: `color:${c};`,
    sup: `font-size:70%;color:${c};vertical-align:super;line-height:0;margin-left:1px;`,
    list: `margin:.8em 0 1.1em;padding-left:1.6em;`, li: `margin:.35em 0;`, liSection: `margin:0;`,
    img: `display:block;max-width:100%;height:auto;margin:0 auto;border-radius:4px;`,
    imgInline: `display:inline-block;max-width:100%;height:auto;vertical-align:middle;`,
    figure: `margin:1.3em 0;text-align:center;text-indent:0;`,
    caption: `margin-top:6px;font-size:${f - 2}px;color:#999;text-align:center;line-height:1.5;`,
    tableWrap: `margin:1.2em 0;overflow-x:auto;-webkit-overflow-scrolling:touch;`, table: `border-collapse:collapse;width:100%;font-size:${f - 1}px;line-height:1.6;`,
    td: `border:1px solid #dfe2e5;padding:6px 10px;text-align:left;`, th: `border:1px solid #dfe2e5;padding:6px 10px;font-weight:bold;text-align:left;`,
    zebra: `background:#fafafa;`,
    preBase: `margin:1.2em 0;padding:12px 14px;border-radius:6px;overflow-x:auto;font-size:13px;line-height:1.65;text-align:left;letter-spacing:0;text-indent:0;`,
    preCode: `display:block;white-space:pre;font-family:${MONO};font-size:13px;color:inherit;background:none;padding:0;margin:0;`,
    hr: `border:0;height:1px;background:${rgba(c, .35)};margin:2em 0;`,
    fnWrap: `margin-top:2.5em;padding-top:1em;border-top:1px solid #eee;`,
    fnTitle: `margin:0 0 .6em;font-size:${f - 1}px;font-weight:bold;color:#555;text-indent:0;`,
    fnItem: `margin:0 0 .4em;font-size:${f - 3}px;line-height:1.6;color:#888;word-break:break-all;text-align:left;text-indent:0;`,
    fnNum: `color:${c};`, fnUrl: `font-style:italic;color:#999;`
  };
}
function styles(o) {
  const t = ALL_THEMES[o.theme] || ALL_THEMES['wechat-default'] || THEMES.classic;
  if (t.sheet) return sheetStyles(t.sheet, o);
  const c = t.fixedColor ? t.color : (o.color || t.color), f = +o.fontSize;
  const base = baseStyles({ ...o, color: c }), th = t.build(c, f);
  base.ul = base.ol = base.list;
  const S = { ...base, ...th };
  if (th.p && o.indent && !/text-indent/i.test(th.p)) S.p += 'text-indent:2em;';
  S.root = base.root + (th.rootExtra || '');
  S.h5 = th.h5 || S.h4; S.h6 = th.h6 || S.h5;
  S.th = base.th + (th.th || '');
  S.dark = !!t.dark || /#2[0-9a-f]{5}/i.test(th.pre || '');
  S.td = base.td + (th.td || ''); S.accent = c; S.f = f;
  ['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'li', 'th', 'td'].forEach(k => { S[k] = ensureLeft(S[k]); });
  return S;
}

/* ---------------- code highlighting (inline colours) ---------------- */
const HL = {
  light: { comment: 'color:#a0a1a7;font-style:italic;', keyword: 'color:#a626a4;', string: 'color:#50a14f;', number: 'color:#986801;', title: 'color:#4078f2;',
    cls: 'color:#c18401;', built_in: 'color:#c18401;', attr: 'color:#986801;', variable: 'color:#e45649;', tag: 'color:#e45649;', name: 'color:#e45649;',
    literal: 'color:#0184bb;', meta: 'color:#4078f2;', symbol: 'color:#0184bb;', addition: 'color:#50a14f;', deletion: 'color:#e45649;', params: '', property: 'color:#e45649;' },
  dark: { comment: 'color:#7f848e;font-style:italic;', keyword: 'color:#c678dd;', string: 'color:#98c379;', number: 'color:#d19a66;', title: 'color:#61afef;',
    cls: 'color:#e5c07b;', built_in: 'color:#e5c07b;', attr: 'color:#d19a66;', variable: 'color:#e06c75;', tag: 'color:#e06c75;', name: 'color:#e06c75;',
    literal: 'color:#56b6c2;', meta: 'color:#61afef;', symbol: 'color:#56b6c2;', addition: 'color:#98c379;', deletion: 'color:#e06c75;', params: '', property: 'color:#e06c75;' }
};
const HL_ALIAS = { quote: 'comment', doctag: 'keyword', 'selector-tag': 'tag', 'selector-id': 'title', 'selector-class': 'cls', 'selector-attr': 'attr', 'selector-pseudo': 'attr',
  regexp: 'string', 'template-variable': 'variable', 'template-tag': 'keyword', type: 'cls', bullet: 'symbol', link: 'string', section: 'title', subst: 'variable', operator: '', punctuation: '', formula: 'keyword' };
function highlightInto(code, text, lang, dark) {
  const hljs = global.hljs;
  let html = null;
  if (hljs) {
    try {
      if (lang && hljs.getLanguage(lang)) html = hljs.highlight(text, { language: lang, ignoreIllegals: true }).value;
      else if (text.length < 8000) { const r = hljs.highlightAuto(text); if (r.relevance > 2) html = r.value; }
    } catch (e) { html = null; }
  }
  const tmp = code.ownerDocument.createElement('div');
  if (html) tmp.innerHTML = html; else tmp.textContent = text;
  const pal = dark ? HL.dark : HL.light;
  tmp.querySelectorAll('span[class]').forEach(sp => {
    const cls = sp.className.split(/\s+/).map(x => x.replace(/^hljs-/, ''));
    let key = cls[0]; if (cls.includes('class_')) key = 'cls'; if (cls.includes('function_')) key = 'title';
    key = key in HL_ALIAS ? HL_ALIAS[key] : key;
    const st = pal[key];
    sp.removeAttribute('class'); if (st) sp.setAttribute('style', st); else sp.replaceWith(...sp.childNodes);
  });
  // spaces -> &nbsp;, newlines -> <br> (survives WeChat's editor)
  const walker = code.ownerDocument.createTreeWalker(tmp, 4); const texts = [];
  while (walker.nextNode()) texts.push(walker.currentNode);
  texts.forEach(t => {
    const parts = t.nodeValue.replace(/\t/g, '    ').split('\n'); const frag = code.ownerDocument.createDocumentFragment();
    parts.forEach((p, i) => { if (i) frag.appendChild(code.ownerDocument.createElement('br')); if (p) frag.appendChild(code.ownerDocument.createTextNode(p.replace(/ /g, '\u00a0'))); });
    t.replaceWith(frag);
  });
  while (tmp.firstChild) code.appendChild(tmp.firstChild);
}
/* ---------------- sanitizer: Word / Google Docs / Notion / Markdown HTML -> clean semantic HTML ---------------- */
const DROP = new Set(['SCRIPT', 'STYLE', 'META', 'LINK', 'TITLE', 'HEAD', 'NOSCRIPT', 'TEMPLATE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'CANVAS', 'BUTTON', 'SELECT', 'TEXTAREA', 'XML', 'COLGROUP', 'COL', 'CAPTION', 'VIDEO', 'AUDIO']);
const KEEP = { P: 'p', H1: 'h1', H2: 'h2', H3: 'h3', H4: 'h4', H5: 'h5', H6: 'h6', UL: 'ul', OL: 'ol', LI: 'li', BLOCKQUOTE: 'blockquote', PRE: 'pre',
  TABLE: 'table', THEAD: 'thead', TBODY: 'tbody', TFOOT: 'tbody', TR: 'tr', TH: 'th', TD: 'td', STRONG: 'strong', B: 'strong', EM: 'em', I: 'em', CITE: 'em',
  U: 'u', INS: 'u', S: 's', STRIKE: 's', DEL: 's', CODE: 'code', KBD: 'code', TT: 'code', SAMP: 'code', SUP: 'sup', SUB: 'sub', MARK: 'mark', A: 'a',
  FIGCAPTION: 'p', DT: 'p', DD: 'p' };
const CONTAINER = /^(DIV|SECTION|ARTICLE|MAIN|HEADER|FOOTER|ASIDE|NAV|FIGURE|DETAILS|SUMMARY|CENTER|ADDRESS|DL|FORM|FIELDSET|BODY)$/;
const BLOCK_SEL = 'p,div,h1,h2,h3,h4,h5,h6,ul,ol,li,table,pre,blockquote,section,article,figure,hr,dl,details';
const BLOCKS = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'HR', 'SECTION']);
const INLINE_TAGS = new Set(['STRONG', 'EM', 'U', 'S', 'CODE', 'SUP', 'SUB', 'MARK', 'A', 'SPAN']);
const CJK = '\\u2e80-\\u9fff\\uf900-\\ufaff\\uff00-\\uffef\\u3000-\\u303f';
const CJK_NL = new RegExp(`([${CJK}])[ \\t]*[\\r\\n]+[ \\t]*(?=[${CJK}])`, 'g');

function fixWordLists(root) {
  const isList = el => el && el.nodeType === 1 && el.tagName === 'P' && /mso-list:\s*l\d/i.test(el.getAttribute('style') || '');
  const next = el => { let x = el.nextSibling; while (x && x.nodeType !== 1 && !(x.nodeType === 3 && x.nodeValue.trim())) x = x.nextSibling; return x; };
  const done = new Set();
  for (const p of [...root.querySelectorAll('p')].filter(isList)) {
    if (done.has(p)) continue;
    const group = []; let cur = p;
    while (isList(cur)) { group.push(cur); done.add(cur); cur = next(cur); }
    const D = p.ownerDocument; const stack = []; let rootList = null;
    for (const item of group) {
      const lv = +((item.getAttribute('style').match(/level(\d+)/i) || [0, 1])[1]);
      const ign = item.querySelector('[style*="mso-list:ignore" i],[style*="mso-list: ignore" i]');
      const marker = ign ? ign.textContent.replace(/\u00a0/g, ' ').trim() : '';
      const ordered = /^[(（]?([0-9]{1,3}|[a-zA-Z]|[ivxlcIVXLC]{1,5}|[一二三四五六七八九十]{1,3})[.)）、]/.test(marker);
      if (ign) ign.remove();
      const li = D.createElement('li'); while (item.firstChild) li.appendChild(item.firstChild);
      while (stack.length && stack[stack.length - 1].level > lv) stack.pop();
      if (!stack.length || stack[stack.length - 1].level < lv) {
        const list = D.createElement(ordered ? 'ol' : 'ul');
        if (stack.length) { const top = stack[stack.length - 1].list; (top.lastElementChild || top).appendChild(list); } else rootList = list;
        stack.push({ level: lv, list });
      }
      stack[stack.length - 1].list.appendChild(li);
    }
    group[0].replaceWith(rootList); group.slice(1).forEach(g => g.remove());
  }
}

function cleanChildren(parent, D, ctx) {
  const f = D.createDocumentFragment();
  for (const c of [...parent.childNodes]) { const r = cleanNode(c, D, ctx); if (r) f.appendChild(r); }
  return f;
}
const SAFE_IMG_DATA_RE = /^data:image\/(?:png|jpe?g|gif|webp|bmp|avif);base64,[A-Za-z0-9+/=\s]+$/i;
const HAS_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
function isSafeImgUrl(url) {
  const s = String(url || '').trim();
  if (!s) return false;
  if (/^(https?:)?\/\//i.test(s) || /^img:\/\/img-[\w-]+$/i.test(s) || /^blob:/i.test(s)) return true;
  return SAFE_IMG_DATA_RE.test(s);
}
function isLocalRelPath(url) {
  const s = String(url || '').trim();
  if (!s || s.startsWith('//')) return false;
  if (/^[a-zA-Z]:[\\/]/.test(s)) return true;
  return !HAS_SCHEME_RE.test(s);
}
function cleanNode(n, D, ctx) {
  if (n.nodeType === 3) {
    let t = n.nodeValue;
    if (!ctx.pre) t = t.replace(CJK_NL, '$1').replace(/[\t\r\n ]+/g, ' ');
    return t ? D.createTextNode(t) : null;
  }
  if (n.nodeType !== 1) return null;
  const tag = n.tagName.toUpperCase();
  if (DROP.has(tag) || tag.includes(':')) return null; // o:p, v:shape, w:* ...
  const st = (n.getAttribute('style') || '').toLowerCase();
  if (/display:\s*none/.test(st) || /mso-list:\s*ignore/.test(st)) return null;
  // our own output (re-formatting inside the WeChat editor): heading numbers & image figures
  const mark = n.getAttribute('data-wxfmt');
  if (mark === 'num' || (tag === 'SPAN' && /display:\s*block/.test(st) && /^\d{2}$/.test(n.textContent.trim()) && n.parentElement && /^H\d$/.test(n.parentElement.tagName) && !n.previousSibling)) return null;
  if (mark === 'cap' || mark === 'macbar') return null;
  if (mark === 'callout') {
    const bq = D.createElement('blockquote');
    const headEl = n.querySelector(':scope > [data-wxfmt="chead"]');
    const bodyEl = n.querySelector(':scope > [data-wxfmt="cbody"]');
    const headTxt = headEl ? headEl.textContent.replace(/^◆\s*/, '').trim() : '说明';
    const hp = D.createElement('p');
    hp.textContent = `[!${headTxt}]`;
    bq.appendChild(hp);
    const mTable = bodyEl && bodyEl.querySelector(':scope > table[data-wxfmt="metrics"]');
    if (mTable) {
      const ul = D.createElement('ul');
      mTable.querySelectorAll('td').forEach(td => {
        const secs = [...td.querySelectorAll(':scope > section')];
        if (!secs.length) return;
        const val = secs[0].textContent.trim();
        const lbl = secs[1] ? secs[1].textContent.trim() : '';
        const note = secs[2] ? secs[2].textContent.trim() : '';
        const li = D.createElement('li');
        li.textContent = (lbl ? `${lbl}：${val}` : val) + (note ? `（${note}）` : '');
        ul.appendChild(li);
      });
      bq.appendChild(ul);
    } else if (bodyEl) {
      bq.appendChild(cleanChildren(bodyEl, D, ctx));
    }
    return bq;
  }
  if (/^(SECTION|P|DIV)$/.test(tag) && n.textContent.replace(/\s/g, '') === '●●●') return null;
  if (tag === 'TABLE' && (mark === 'grid' || (n.querySelector('img') && [...n.querySelectorAll('td,th')].every(td => !td.textContent.trim())))) {
    const f = D.createDocumentFragment();
    n.querySelectorAll('img').forEach(img => { const p = D.createElement('p'); const im = cleanNode(img, D, ctx); if (im) { p.appendChild(im); f.appendChild(p); } });
    return f;
  }
  if (!ctx.pre && /^(SECTION|DIV|FIGURE|P)$/.test(tag)) {
    const kids = [...n.children];
    const img = kids.length <= 2 && kids[0] && (kids[0].tagName === 'IMG' ? kids[0] : (kids[0].children.length === 1 && kids[0].firstElementChild.tagName === 'IMG' && !kids[0].textContent.trim() ? kids[0].firstElementChild : null));
    const cap = kids[1];
    if (img && (mark === 'fig' || (cap && /color:\s*(#999|rgb\(153, 153, 153\))/.test((cap.getAttribute('style') || '').toLowerCase()) && /text-align:\s*center/.test((cap.getAttribute('style') || '').toLowerCase())))) {
      const p = D.createElement('p'); const im = cleanNode(img, D, ctx);
      if (im) { const t = cap ? cap.textContent.trim() : ''; if (t) im.setAttribute('alt', t); p.appendChild(im); return p; }
    }
  }
  if (tag === 'INPUT') return (n.type || '').toLowerCase() === 'checkbox' ? D.createTextNode(n.checked || n.hasAttribute('checked') ? '☑ ' : '☐ ') : null;
  if (tag === 'BR') return ctx.pre ? D.createTextNode('\n') : D.createElement('br');
  if (tag === 'HR') return D.createElement('hr');
  if (tag === 'IMG') {
    const src = (n.getAttribute('src') || '').trim();
    if (!src || (!isSafeImgUrl(src) && !isLocalRelPath(src))) return null;
    const img = D.createElement('img'); img.setAttribute('src', src);
    const alt = (n.getAttribute('alt') || n.getAttribute('title') || '').trim(); if (alt) img.setAttribute('alt', alt);
    const dsrc = n.getAttribute('data-src'); if (dsrc && isSafeImgUrl(dsrc)) img.setAttribute('data-src', dsrc);
    ['data-ratio', 'data-w', 'data-type'].forEach(k => { const v = n.getAttribute(k); if (v) img.setAttribute(k, v); });
    return img;
  }
  let name = KEEP[tag] || null;
  if (tag === 'B' && /font-weight:\s*(normal|[1-5]00)\b/.test(st)) name = null; // Google Docs wrapper <b id="docs-internal-guid">
  if (name === 'code' && ctx.pre) name = null;
  if (ctx.pre && name && name !== 'pre') name = null;
  if (tag === 'A') {
    const href = (n.getAttribute('href') || '').trim();
    if (/^#footnote-ref-/i.test(href) && /^[↑↩\s]*$/.test(n.textContent)) return null;
    if (!/^(https?:)?\/\//i.test(href) && !/^mailto:/i.test(href)) name = null;
  }
  const isContainer = !name && CONTAINER.test(tag);
  if (isContainer && !ctx.pre && !n.querySelector(BLOCK_SEL) && n.textContent.trim() + (n.querySelector('img') ? 'x' : '')) name = 'p';
  const wraps = [];
  if (!ctx.pre) {
    if (!/^(H\d|TH)$/.test(tag) && /font-weight:\s*(bold|bolder|[6-9]00)\b/.test(st) && name !== 'strong') wraps.push('strong');
    if (tag === 'SUMMARY') wraps.push('strong');
    if (/font-style:\s*italic/.test(st) && name !== 'em') wraps.push('em');
    if (/text-decoration[^;]*underline/.test(st) && name !== 'u' && name !== 'a') wraps.push('u');
    if (/text-decoration[^;]*line-through/.test(st) && name !== 's') wraps.push('s');
    if (/vertical-align:\s*super/.test(st) && name !== 'sup') wraps.push('sup');
    if (/vertical-align:\s*sub/.test(st) && name !== 'sub') wraps.push('sub');
    if (/font-family:[^;]*(courier|consolas|monaco|menlo|mono)/.test(st) && name !== 'code' && name !== 'pre') wraps.push('code');
  }
  const childCtx = tag === 'PRE' ? { ...ctx, pre: true } : ctx;
  const el = name ? D.createElement(name) : D.createDocumentFragment();
  if (name === 'a') el.setAttribute('href', n.getAttribute('href').trim());
  if (name === 'pre') {
    const cls = (n.className || '') + ' ' + ((n.querySelector('code') || {}).className || '') + ' ' + (n.getAttribute('data-lang') || '');
    const m = cls.match(/(?:language-|lang-)([\w+#-]+)/i) || (n.getAttribute('data-lang') ? [0, n.getAttribute('data-lang')] : null);
    if (m) el.setAttribute('data-lang', m[1].toLowerCase());
  }
  if (name === 'td' || name === 'th') {
    ['colspan', 'rowspan'].forEach(k => { const v = n.getAttribute(k); if (v && v !== '1') el.setAttribute(k, v); });
    const al = (n.getAttribute('align') || ((n.getAttribute('style') || '').match(/text-align:\s*(left|center|right)/i) || [])[1] || '').toLowerCase();
    if (/^(center|right)$/.test(al)) el.setAttribute('align', al);
  }
  let inner = el;
  for (const w of wraps) { const x = D.createElement(w); inner.appendChild(x); inner = x; }
  inner.appendChild(cleanChildren(n, D, childCtx));
  if (ctx.pre && (CONTAINER.test(tag) || tag === 'P')) el.appendChild(D.createTextNode('\n'));
  return el;
}
function unwrap(el) { el.replaceWith(...el.childNodes); }
function isBlank(el) { return !el.querySelector('img') && !el.textContent.replace(/[\s\u00a0\u200b\ufeff]/g, ''); }
function wrapInlineRuns(parent, tag, style) {
  const D = parent.ownerDocument; let run = null;
  for (const c of [...parent.childNodes]) {
    const block = c.nodeType === 1 && BLOCKS.has(c.tagName);
    if (block) { run = null; continue; }
    if (!run) {
      if (c.nodeType === 3 && !c.nodeValue.trim()) { c.remove(); continue; }
      run = D.createElement(tag); if (style) run.setAttribute('style', style); c.before(run);
    }
    run.appendChild(c);
  }
}
function tidy(body) {
  // inline elements must not contain blocks
  [...body.querySelectorAll('strong,em,u,s,code,sup,sub,mark,a')].reverse().forEach(el => { if (el.querySelector(BLOCK_SEL)) unwrap(el); });
  // paragraphs / headings must not contain blocks
  [...body.querySelectorAll('p,h1,h2,h3,h4,h5,h6')].reverse().forEach(el => { if (el.querySelector(BLOCK_SEL)) unwrap(el); });
  // nested strong in strong, etc.
  body.querySelectorAll('strong strong, em em, u u, s s, h1 strong, h2 strong, h3 strong, h4 strong, h5 strong, h6 strong, th strong').forEach(unwrap);
  // lists: move stray nested lists into previous <li>, drop text between items
  body.querySelectorAll('ul,ol').forEach(list => {
    for (const c of [...list.childNodes]) {
      if (c.nodeType === 3) { if (!c.nodeValue.trim()) c.remove(); else { const li = list.ownerDocument.createElement('li'); c.replaceWith(li); li.appendChild(c); } continue; }
      if (c.tagName === 'LI') continue;
      const prev = c.previousElementSibling;
      if ((c.tagName === 'UL' || c.tagName === 'OL') && prev && prev.tagName === 'LI') prev.appendChild(c);
      else { const li = list.ownerDocument.createElement('li'); c.replaceWith(li); li.appendChild(c); }
    }
  });
  // single <p> inside <li> -> inline
  body.querySelectorAll('li').forEach(li => { const ps = [...li.children].filter(x => x.tagName === 'P'); if (ps.length === 1 && li.firstElementChild === ps[0]) unwrap(ps[0]); });
  // loose inline content at top level / in blockquote
  wrapInlineRuns(body, 'p');
  body.querySelectorAll('blockquote').forEach(b => wrapInlineRuns(b, 'p'));
  // trim br / whitespace at paragraph edges, drop empty blocks
  body.querySelectorAll('p,h1,h2,h3,h4,h5,h6,li').forEach(el => {
    while (el.lastChild && ((el.lastChild.nodeType === 1 && el.lastChild.tagName === 'BR') || (el.lastChild.nodeType === 3 && !el.lastChild.nodeValue.trim()))) el.lastChild.remove();
    while (el.firstChild && el.firstChild.nodeType === 1 && el.firstChild.tagName === 'BR') el.firstChild.remove();
  });
  body.querySelectorAll('p,h1,h2,h3,h4,h5,h6,blockquote,strong,em,u,s,mark,span').forEach(el => { if (isBlank(el) && !el.querySelector('br')) el.remove(); });
  // normalise code blocks
  body.querySelectorAll('pre').forEach(pre => {
    const t = pre.textContent.replace(/^\n+/, '').replace(/\s+$/, '');
    pre.textContent = ''; const code = pre.ownerDocument.createElement('code'); code.textContent = t; pre.appendChild(code);
  });
}
function sanitize(html) {
  const src = new DOMParser().parseFromString(html, 'text/html');
  fixWordLists(src.body);
  const out = document.implementation.createHTMLDocument('');
  out.body.appendChild(cleanChildren(src.body, out, { pre: false }));
  tidy(out.body);
  return out;
}

/* ---------------- WeChat renderer: inline every style ---------------- */
/* ---------------- research blocks (callouts / metrics / references / captions) ---------------- */
const CALLOUTS = [
  { re: /^(结论|研究结论|核心结论|主要结论|判断|conclusions?)$/i, label: '研究结论', kind: 'conclusion' },
  { re: /^(要点|核心要点|摘要|导读|速览|tl;?dr|summary|abstract|key ?points?)$/i, label: '核心要点', kind: 'key' },
  { re: /^(指标|关键指标|关键数据|核心数据|数据看板|metrics?|kpis?)$/i, label: '关键指标', kind: 'metrics' },
  { re: /^(数据来源|来源|资料来源|数据|sources?|data)$/i, label: '数据来源', kind: 'source', color: '#7a8494' },
  { re: /^(免责|免责声明|声明|口径与免责|disclaimer)$/i, label: '免责与口径声明', kind: 'source', color: '#7a8494' },
  { re: /^(方法|研究方法|方法论|统计口径|口径|methods?|methodology)$/i, label: '研究方法', kind: 'side', color: '#4263eb' },
  { re: /^(测算|假设|核心假设|模型|模型测算|estimates?|assumptions?|model)$/i, label: '测算与假设', kind: 'side', color: '#0284c7' },
  { re: /^(预期差|边际变化|变化|拐点|对比|delta|variant|alpha)$/i, label: '边际与预期差', kind: 'side', color: '#d97706' },
  { re: /^(案例|标杆|标杆案例|实践|落地案例|case|cases)$/i, label: '标杆案例', kind: 'side', color: '#0d9488' },
  { re: /^(定义|术语|名词解释|概念|definitions?|terms?)$/i, label: '术语解释', kind: 'side', color: '#7048e8' },
  { re: /^(风险|注意|风险提示|警告|warning|caution|risks?)$/i, label: '风险提示', kind: 'side', color: '#e8590c' },
  { re: /^(观点|洞察|启示|建议|tip|insights?|important)$/i, label: '观点洞察', kind: 'side', color: '#0c8f6a' },
  { re: /^(说明|备注|注|note)$/i, label: '说明', kind: 'source', color: '#7a8494' }
];
const REF_H = /^([\d一二三四五六七八九十]+[.、．\s]*)?(参考文献|参考资料|引用文献|文献来源|延伸阅读|references?|bibliography)$/i;
const META_BAR = /^(?:文|作者|撰文|研究|出品|分析师)\s*[｜|丨:：]/;
const TAB_CAP = /^(表|table|tab\.?)\s*[\d一二三四五六七八九十]+([-.．]\d+)?\s*([：:.、．]|\s)/i;
const FIG_CAP = /^(图|figure|fig\.?)\s*[\d一二三四五六七八九十]+([-.．]\d+)?\s*([：:.、．]|\s)/i;
const SRC_ANY = /^((数据|资料|信息)来源|来源|source|sources|data source)\s*[：:]/i;
const SRC_NEAR = /^((数据|资料|信息|图片|图表)?来源|出处|注|备注|说明|source|sources|note|notes)\s*[：:]/i;

function splitTrailingNote(rawVal) {
  const s = String(rawVal || '').trim();
  if (!s) return { val: '', note: '' };
  const last = s[s.length - 1];
  if (last !== ')' && last !== '）') return { val: s, note: '' };
  let depth = 0;
  for (let i = s.length - 1; i >= 0; i--) {
    const ch = s[i];
    if (ch === ')' || ch === '）') depth++;
    else if (ch === '(' || ch === '（') {
      depth--;
      if (depth === 0) {
        const prefix = s.slice(0, i).trim();
        const inner = s.slice(i + 1, s.length - 1).trim();
        return prefix ? { val: prefix, note: inner } : { val: s, note: '' };
      }
    }
  }
  return { val: s, note: '' };
}

function researchBlocks(body, D, S, set) {
  const c = S.accent || '#0b5cd5', f = S.f || 15;
  // references: heading + following lists / [n] paragraphs
  let hasRefs = false;
  body.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach(h => {
    if (!REF_H.test(h.textContent.replace(/[\s\u200b]+$/g, '').trim())) return;
    hasRefs = true; h.setAttribute('data-wxfmt', 'refh');
    for (let n = h.nextElementSibling; n && !/^H[1-6]$/.test(n.tagName); n = n.nextElementSibling) {
      if (n.tagName === 'OL' || n.tagName === 'UL') n.setAttribute('data-wxfmt', 'refs');
      else if (n.tagName === 'P' && /^\s*[\[［【]?\d+[\]］】.、]/.test(n.textContent)) n.setAttribute('data-wxfmt', 'refp');
    }
  });
  // callouts:  > [!结论] 可选标题
  body.querySelectorAll('blockquote').forEach(bq => {
    const p = bq.firstElementChild; if (!p || p.tagName !== 'P') return;
    const m = p.textContent.match(/^\s*[\[［]!\s*([^\]］\n]{1,24}?)\s*[\]］]\s*/); if (!m) return;
    const key = m[1].trim(); const def = CALLOUTS.find(d => d.re.test(key)) || { label: key, kind: 'side', color: c };
    // strip marker from the first text node(s)
    let strip = m[0].length;
    const walker = D.createTreeWalker(p, 4); let tn;
    while (strip > 0 && (tn = walker.nextNode())) { const k = Math.min(strip, tn.nodeValue.length); tn.nodeValue = tn.nodeValue.slice(k); strip -= k; }
    // Extract title only if <br> separates title/body OR another block follows p
    let title = '';
    const hasBr = [...p.childNodes].some(n => n.nodeName === 'BR');
    if (hasBr) {
      const titleNodes = [];
      for (const n of [...p.childNodes]) { if (n.nodeName === 'BR') { n.remove(); break; } titleNodes.push(n); }
      title = titleNodes.map(n => n.textContent).join('').replace(/[\u200b]/g, '').trim();
      titleNodes.forEach(n => n.remove());
    } else if (p.nextElementSibling && p.textContent.trim().length <= 64) {
      title = p.textContent.replace(/[\u200b]/g, '').trim();
      p.remove();
    }
    if (p.parentNode && isBlank(p)) p.remove();
    const col = def.color || c, wrap = D.createElement('section'), head = D.createElement('section'), bd = D.createElement('section');
    wrap.setAttribute('data-wxfmt', 'callout'); head.setAttribute('data-wxfmt', 'chead'); bd.setAttribute('data-wxfmt', 'cbody');
    head.textContent = title || def.label;
    const base = 'text-align:left;text-indent:0;';
    if (def.kind === 'conclusion') {
      set(wrap, `margin:1.6em 0;border:1px solid ${rgba(col, .3)};border-radius:6px;overflow:hidden;background:#fff;${base}`);
      set(head, `padding:7px 14px;background:${col};color:#fff;font-size:${f - 1}px;font-weight:bold;letter-spacing:1px;line-height:1.5;`);
      head.textContent = '◆ ' + head.textContent;
      set(bd, `padding:12px 14px;background:${rgba(col, .04)};font-size:${f}px;line-height:1.75;color:#2b2f36;`);
    } else if (def.kind === 'metrics') {
      set(wrap, `margin:1.6em 0;padding:12px 10px 10px;background:${rgba(col, .06)};border-top:3px solid ${col};border-radius:0 0 6px 6px;${base}`);
      set(head, `margin:0 6px 6px;font-size:${f - 1}px;font-weight:bold;color:${col};letter-spacing:1px;line-height:1.5;`);
      set(bd, `font-size:${f}px;line-height:1.75;color:#2b2f36;`);
    } else if (def.kind === 'key') {
      set(wrap, `margin:1.6em 0;padding:12px 16px 14px;background:${rgba(col, .06)};border-top:3px solid ${col};border-radius:0 0 6px 6px;${base}`);
      set(head, `margin-bottom:8px;font-size:${f - 1}px;font-weight:bold;color:${col};letter-spacing:1px;line-height:1.5;`);
      set(bd, `font-size:${f}px;line-height:1.75;color:#2b2f36;`);
    } else if (def.kind === 'source') {
      set(wrap, `margin:1.2em 0;padding:8px 12px;background:#f7f8fa;border-left:3px solid #c9ced6;border-radius:0 4px 4px 0;${base}`);
      set(head, `margin-bottom:2px;font-size:${f - 3}px;font-weight:bold;color:#5b6472;line-height:1.6;`);
      set(bd, `font-size:${f - 3}px;line-height:1.65;color:#7a8494;word-break:break-word;overflow-wrap:anywhere;`);
    } else {
      set(wrap, `margin:1.4em 0;padding:10px 14px;background:${rgba(col, .06)};border-left:4px solid ${col};border-radius:0 6px 6px 0;${base}`);
      set(head, `margin-bottom:4px;font-size:${f - 1}px;font-weight:bold;color:${col};line-height:1.5;`);
      set(bd, `font-size:${f - 1}px;line-height:1.7;color:#3a3f47;`);
    }
    while (bq.firstChild) bd.appendChild(bq.firstChild);
    if (def.kind === 'metrics') {
      const list = bd.querySelector(':scope > ul, :scope > ol');
      if (list) {
        const items = [...list.children].filter(li => li.tagName === 'LI').map(li => {
          const t = li.textContent.replace(/[\u200b]/g, '').trim(); const mm = t.match(/^(.+?)[：:]\s*(.+)$/);
          const label = mm ? mm[1].trim() : '';
          const parsed = splitTrailingNote(mm ? mm[2] : t);
          return { label, val: parsed.val, note: parsed.note };
        });
        const n = items.length, cols = n <= 3 ? n : (n === 4 ? 2 : 3);
        const table = D.createElement('table'); table.setAttribute('data-wxfmt', 'metrics');
        set(table, 'width:100%;border-collapse:separate;border-spacing:6px;table-layout:fixed;margin:0;border:none;background:transparent;');
        const tb = D.createElement('tbody'); table.appendChild(tb);
        for (let i = 0; i < n; i += cols) {
          const tr = D.createElement('tr');
          for (let j = 0; j < cols; j++) {
            const td = D.createElement('td'); const it = items[i + j];
            set(td, `width:${(100 / cols).toFixed(2)}%;padding:10px 6px;border:none;vertical-align:top;text-align:center;` + (it ? `background:#fff;border-radius:6px;box-shadow:0 1px 3px ${rgba(col, .15)};` : 'background:transparent;'));
            if (it) {
              const vSec = D.createElement('section');
              const valLen = it.val.length;
              const vSize = valLen > 12 ? f + 1 : (valLen > 8 ? f + 3 : f + 6);
              const valCol = /^▲/.test(it.val) ? '#0c8f6a' : (/^▼/.test(it.val) ? '#d9534f' : col);
              set(vSec, `font-size:${vSize}px;font-weight:bold;color:${valCol};line-height:1.3;font-family:${FONT};font-variant-numeric:tabular-nums;word-break:keep-all;overflow-wrap:break-word;`);
              vSec.textContent = it.val;
              td.appendChild(vSec);
              if (it.label) {
                const lSec = D.createElement('section');
                set(lSec, `margin-top:4px;font-size:${f - 3}px;color:#5b6472;line-height:1.4;`);
                lSec.textContent = it.label;
                td.appendChild(lSec);
              }
              if (it.note) {
                const nSec = D.createElement('section');
                const noteCol = /^▲/.test(it.note) ? '#0c8f6a' : (/^▼/.test(it.note) ? '#d9534f' : '#9aa1ab');
                const noteWeight = /^[▲▼]/.test(it.note) ? 'font-weight:500;' : '';
                set(nSec, `margin-top:2px;font-size:${f - 4}px;color:${noteCol};${noteWeight}font-variant-numeric:tabular-nums;line-height:1.4;`);
                nSec.textContent = it.note;
                td.appendChild(nSec);
              }
            }
            tr.appendChild(td);
          }
          tb.appendChild(tr);
        }
        list.replaceWith(table);
      }
    }
    wrap.append(head, bd); bq.replaceWith(wrap);
  });
  return hasRefs;
}
function researchFinish(body, D, S, set) {
  const c = S.accent || '#0b5cd5', f = S.f || 15;
  const item = `margin:0 0 .55em;padding-left:2.3em;text-indent:-2.3em;font-size:${f - 3}px;line-height:1.65;color:#5b6472;overflow-wrap:anywhere;word-break:normal;text-align:left;`;
  const num = `color:${c};font-family:${MONO};font-weight:bold;`;
  body.querySelectorAll('[data-wxfmt="refs"]').forEach(list => {
    const wrap = D.createElement('section'); set(wrap, 'margin:.6em 0 1.6em;'); wrap.setAttribute('data-wxfmt', 'refwrap');
    let k = +(list.getAttribute('start') || 1);
    [...list.children].filter(li => li.tagName === 'LI').forEach(li => {
      const row = D.createElement('section'); set(row, item);
      if (!/^\s*[\[［【]\d+[\]］】]/.test(li.textContent)) { const s = D.createElement('span'); set(s, num); s.textContent = `[${k}]`; row.append(s, D.createTextNode('\u00a0')); }
      [...li.children].filter(x => x.tagName === 'P' || x.tagName === 'SECTION').forEach(x => x.replaceWith(...x.childNodes));
      while (li.firstChild) row.appendChild(li.firstChild);
      wrap.appendChild(row); k++;
    });
    list.replaceWith(wrap);
  });
  body.querySelectorAll('p[data-wxfmt="refp"]').forEach(p => p.setAttribute('style', item));
  const isTable = el => el && el.tagName === 'SECTION' && el.firstElementChild && el.firstElementChild.tagName === 'TABLE' && !el.getAttribute('data-wxfmt');
  const isFig = el => el && (el.getAttribute('data-wxfmt') === 'fig' || el.getAttribute('data-wxfmt') === 'grid');
  const isBlock = el => el && (isTable(el) || isFig(el) || /^(mac|callout)$/.test(el.getAttribute('data-wxfmt') || '') || el.tagName === 'PRE');
  const imp = st => st.replace(/;/g, ' !important;');
  [...body.children].forEach((p, idx) => {
    if (p.tagName !== 'P') return; const t = p.textContent.replace(/[\u200b]/g, '').trim(); if (!t || t.length > 220) return;
    const prev = p.previousElementSibling, next = p.nextElementSibling;
    if (idx <= 1 && META_BAR.test(t)) {
      set(p, imp(`margin:0 0 1.4em;padding:6px 10px;background:#f5f7fa;border-left:3px solid ${c};border-radius:0 4px 4px 0;font-size:${f - 3}px;color:#5b6472;line-height:1.6;text-align:left;text-indent:0;`));
      p.setAttribute('data-wxfmt', 'meta');
    } else if (TAB_CAP.test(t) && (isTable(next) || (next && next.tagName === 'P' && SRC_NEAR.test(next.textContent.trim()) === false && isTable(next.nextElementSibling)))) {
      set(p, imp(`margin:1.8em 0 .5em;font-size:${f - 1}px;font-weight:bold;color:#2b2f36;text-align:center;text-indent:0;line-height:1.5;`)); p.setAttribute('data-wxfmt', 'tcap');
      if (isTable(next)) set(next, 'margin-top:.4em !important;');
    } else if (FIG_CAP.test(t) && (isFig(prev) || isFig(next))) {
      set(p, imp(`margin:.2em 0 1.4em;font-size:${f - 3}px;color:#8a919c;text-align:center;text-indent:0;line-height:1.5;`)); p.setAttribute('data-wxfmt', 'fcap');
    } else if (SRC_ANY.test(t) || (SRC_NEAR.test(t) && (isBlock(prev) || /^(tcap|fcap|src)$/.test((prev && prev.getAttribute('data-wxfmt')) || '')))) {
      set(p, imp(`margin:.3em 0 1.4em;font-size:${f - 3}px;color:#9aa1ab;text-align:left;text-indent:0;line-height:1.6;`)); p.setAttribute('data-wxfmt', 'src');
      if (isTable(prev) || isFig(prev)) set(prev, 'margin-bottom:.3em !important;');
    }
  });
}
function beautify(doc, opts) {
  const o = { ...DEFAULTS, ...(opts || {}) };
  const D = doc, body = doc.body, S = styles(o);
  if (o.skipH1 && body.firstElementChild && body.firstElementChild.tagName === 'H1') {
    body.firstElementChild.remove();
  }
  const notes = { dataImg: 0, localImg: 0, webImg: 0, managedImg: 0, links: 0 };
  const set = (el, st) => el.setAttribute('style', (el.getAttribute('style') || '') + st);
  const hasRefs = researchBlocks(body, D, S, set);
  // links
  const refs = [], refMap = new Map();
  body.querySelectorAll('a').forEach(a => {
    const href = a.getAttribute('href'); const text = a.textContent.trim();
    if (a.closest('[data-wxfmt="refs"],[data-wxfmt="refp"]')) {
      const span = D.createElement('span'); while (a.firstChild) span.appendChild(a.firstChild); a.replaceWith(span);
      const bare = (href || '').replace(/^(https?:)?\/\//i, '').replace(/\/$/, '');
      if (href && text.replace(/^(https?:)?\/\//i, '').replace(/\/$/, '') !== bare) { const u = D.createElement('span'); set(u, 'color:#9aa1ab;word-break:break-all;'); u.textContent = ' ' + href; span.after(u); }
      return;
    }
    if (/^https?:\/\/mp\.weixin\.qq\.com\//i.test(href)) { set(a, S.a); return; }
    notes.links++;
    if (!o.footnote) { set(a, S.a); return; }
    const span = D.createElement('span'); set(span, S.linkText);
    while (a.firstChild) span.appendChild(a.firstChild);
    a.replaceWith(span);
    const bare = href.replace(/^(https?:)?\/\//i, '').replace(/^mailto:/i, '').replace(/\/$/, '');
    if (!text || text.replace(/^(https?:)?\/\//i, '').replace(/\/$/, '') === bare) { set(span, 'word-break:break-all;'); return; }
    let n = refMap.get(href);
    if (!n) { refs.push({ href, text }); n = refs.length; refMap.set(href, n); }
    const sup = D.createElement('sup'); set(sup, S.sup); sup.textContent = `[${n}]`; span.after(sup);
  });
  // code
  body.querySelectorAll('pre').forEach(pre => {
    const text = pre.textContent, lang = pre.getAttribute('data-lang'); pre.textContent = '';
    set(pre, S.preBase + S.pre);
    const code = D.createElement('code'); set(code, S.preCode);
    if (o.highlight) highlightInto(code, text, lang, S.dark);
    else code.innerHTML = text.split('\n').map(l => esc(l.replace(/\t/g, '    ')).replace(/ /g, '&nbsp;')).join('<br>');
    pre.appendChild(code);
    if (o.macCode) {
      const rawBg = cssVal(S.pre, 'background-color') || cssVal(S.pre, 'background') || '#f6f8fa';
      const parsedBg = parseColor(rawBg);
      const solidBg = (parsedBg && toHex(parsedBg)) || (S.dark ? '#1f2329' : '#f6f8fa');
      const hasGrad = /gradient\(/i.test(rawBg);
      const wrap = D.createElement('section'); wrap.setAttribute('data-wxfmt', 'mac');
      set(wrap, `margin:20px 0;border-radius:8px;overflow:hidden;background-color:${solidBg};background:${rawBg};${S.dark ? 'box-shadow:0 2px 8px rgba(0,0,0,.15);' : 'border:1px solid rgba(0,0,0,.08);'}`);
      const bar = D.createElement('section'); bar.setAttribute('data-wxfmt', 'macbar');
      set(bar, 'padding:10px 14px 0;line-height:1;font-size:13px;letter-spacing:3px;text-align:left;text-indent:0;');
      if (lang) {
        const ls = D.createElement('span');
        set(ls, `float:right;letter-spacing:0;font-size:12px;line-height:13px;color:${S.dark ? '#7f848e' : '#9aa1ab'};font-family:${MONO};`);
        ls.textContent = lang;
        bar.appendChild(ls);
      }
      ['#ff5f56', '#ffbd2e', '#27c93f'].forEach(dotCol => {
        const dot = D.createElement('span'); set(dot, `color:${dotCol};`); dot.textContent = '●';
        bar.appendChild(dot);
      });
      pre.replaceWith(wrap); wrap.append(bar, pre);
      set(pre, `margin:0 !important;border:none !important;border-radius:0 !important;box-shadow:none !important;background:${hasGrad ? 'transparent' : solidBg} !important;padding:12px 16px 16px !important;`);
    }
  });
  body.querySelectorAll('code').forEach(c => { if (!c.closest('pre')) set(c, S.code); });
  // images
  body.querySelectorAll('img').forEach(img => {
    const src = img.getAttribute('src');
    if (/^data:/i.test(src)) notes.dataImg++; else if (/^(img:|blob:)/i.test(src)) notes.managedImg++; else if (/^https?:\/\//i.test(src) || /^\/\//.test(src)) notes.webImg++; else notes.localImg++;
  });
  const imgOnly = p => p && p.tagName === 'P' && p.querySelector('img') && [...p.childNodes].every(x => (x.nodeType === 1 && (x.tagName === 'IMG' || x.tagName === 'BR')) || (x.nodeType === 3 && !x.nodeValue.trim()));
  const groups = []; let prev = null;
  body.querySelectorAll('p').forEach(p => {
    if (!imgOnly(p)) return;
    if (prev && p.previousElementSibling === prev) groups[groups.length - 1].push(p); else groups.push([p]);
    prev = p;
  });
  const DEFAULT_ALT_RE = /^(?:(?:image|img|图片|pic|picture|photo|screenshot|截图|粘贴的图片|pasted|wechatimg|wx_camera|mmexport|dsc)[\s_\-]*[\w.-]*|[\w-]+\.(?:png|jpe?g|gif|webp|bmp|svg|heic))$/i;
  const figure = img => {
    const fig = D.createElement('section'); set(fig, S.figure); fig.setAttribute('data-wxfmt', 'fig');
    set(img, S.img); fig.appendChild(img);
    const alt = (img.getAttribute('alt') || '').trim();
    if (o.caption && alt && !DEFAULT_ALT_RE.test(alt)) {
      const cap = D.createElement('section'); set(cap, S.caption); cap.setAttribute('data-wxfmt', 'cap'); cap.textContent = alt; fig.appendChild(cap);
    }
    return fig;
  };
  groups.forEach(ps => {
    const imgs = ps.flatMap(p => [...p.querySelectorAll('img')]);
    if (o.grid && imgs.length >= 2) {
      const n = imgs.length, cols = (n === 2 || n === 4) ? 2 : 3;
      const table = D.createElement('table'); table.setAttribute('data-wxfmt', 'grid');
      set(table, 'width:100%;border-collapse:collapse;table-layout:fixed;margin:16px 0;border:none;background:transparent;');
      const tbody = D.createElement('tbody'); table.appendChild(tbody);
      for (let i = 0; i < n; i += cols) {
        const tr = D.createElement('tr');
        for (let j = 0; j < cols; j++) {
          const td = D.createElement('td'); set(td, `padding:3px;border:none;vertical-align:top;width:${(100 / cols).toFixed(2)}%;`);
          const img = imgs[i + j]; if (img) { set(img, 'display:block;width:100%;height:auto;margin:0;border-radius:4px;'); td.appendChild(img); }
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      }
      ps[0].replaceWith(table); ps.slice(1).forEach(p => p.remove());
    } else {
      ps.forEach(p => p.replaceWith(...[...p.querySelectorAll('img')].map(figure)));
    }
  });
  body.querySelectorAll('img').forEach(img => { if (!img.getAttribute('style')) set(img, img.closest('p,li,td,th') ? S.imgInline : S.img); });
  // headings
  ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].forEach(h => body.querySelectorAll(h).forEach(el => {
    set(el, S[h]);
    const inner = S[h + 'Inner'];
    if (inner) { const span = D.createElement('span'); set(span, inner); while (el.firstChild) span.appendChild(el.firstChild); el.appendChild(span); }
  }));
  if (S.h2Num) [...body.querySelectorAll('h2')].filter(h => h.getAttribute('data-wxfmt') !== 'refh').forEach((h, i) => { const n = D.createElement('span'); set(n, S.h2Num); n.setAttribute('data-wxfmt', 'num'); n.textContent = String(i + 1).padStart(2, '0'); h.prepend(n); });
  // lists
  body.querySelectorAll('ul,ol').forEach(l => {
    let depth = 0, x = l.parentElement; while (x) { if (x.tagName === 'UL' || x.tagName === 'OL') depth++; x = x.parentElement; }
    const type = l.tagName === 'OL' ? ['decimal', 'lower-alpha', 'lower-roman'][depth % 3] : ['disc', 'circle', 'square'][depth % 3];
    set(l, (S[l.tagName.toLowerCase()] || S.list) + `list-style-type:${type};` + (depth ? 'margin:.3em 0;' : ''));
  });
  body.querySelectorAll('li').forEach(li => { set(li, S.li); wrapInlineRuns(li, 'section', S.liSection); });
  // tables
  body.querySelectorAll('table').forEach(t => {
    if (/^(grid|metrics)$/.test(t.getAttribute('data-wxfmt') || '')) return;
    if (S.tr) t.querySelectorAll('tr').forEach(tr => set(tr, S.tr));
    set(t, S.table);
    const ncol = Math.max(0, ...[...t.querySelectorAll('tr')].map(tr => tr.children.length));
    const wide = ncol >= 4;
    if (wide) set(t, `font-size:${Math.max(12, (S.f || 15) - (ncol >= 5 ? 3 : 2))}px !important;line-height:1.55 !important;`);
    const w = D.createElement('section'); set(w, S.tableWrap); t.replaceWith(w); w.appendChild(t);
    const bodyRows = [...t.querySelectorAll('tbody tr')];
    const isSerialCol0 = bodyRows.length > 0 && bodyRows.every(r => r.children[0] && /^\s*#?\d+[.)]?\s*$/.test(r.children[0].textContent));
    [...t.querySelectorAll('tr')].forEach((tr, i) => [...tr.querySelectorAll('td,th')].forEach((cell, j) => {
      const al = cell.getAttribute('align'); cell.removeAttribute('align');
      const wideCell = wide ? `padding:6px 8px !important;word-break:normal;overflow-wrap:break-word;vertical-align:top;${ncol >= 5 ? `min-width:${j === 0 && !isSerialCol0 ? 96 : 68}px;max-width:200px;` : ''}` : '';
      const useTdFirst = S.tdFirst && cell.tagName === 'TD' && j === 0 && !isSerialCol0;
      set(cell, (cell.tagName === 'TH' ? S.th : S.td) + 'font-variant-numeric:tabular-nums;' + wideCell + (cell.tagName === 'TD' && i % 2 === 0 && i > 0 ? S.zebra : '') + (useTdFirst ? S.tdFirst : '') + (al ? `text-align:${al} !important;` : ''));
    }));
  });
  // paragraphs & the rest
  body.querySelectorAll('p').forEach(p => {
    const tn = p.firstChild && p.firstChild.nodeType === 3 ? p.firstChild : null;
    if (tn && tn.nodeValue.startsWith('\u2061')) { tn.nodeValue = tn.nodeValue.slice(1); p.setAttribute('data-wxfmt', 'math'); }
  });
  body.querySelectorAll('p').forEach(p => {
    if (p.getAttribute('data-wxfmt') === 'math') set(p, `margin:1em 0 1.2em;text-align:center;text-indent:0;font-family:'Times New Roman',${SERIF};font-size:${(S.f || 15) + 1}px;color:#222;overflow-x:auto;`);
    else if (p.closest('li,td,th')) set(p, 'margin:0 0 .4em;');
    else if (p.parentElement.getAttribute('data-wxfmt') === 'cbody') set(p, p.nextElementSibling ? 'margin:0 0 .5em;' : 'margin:0;');
    else if (p.parentElement.tagName === 'BLOCKQUOTE') set(p, p.nextElementSibling ? 'margin:0 0 .6em;' : 'margin:0;');
    else set(p, S.p);
  });
  body.querySelectorAll('blockquote').forEach(b => set(b, S.blockquote));
  body.querySelectorAll('blockquote blockquote').forEach(b => set(b, 'margin:.6em 0;'));
  body.querySelectorAll('hr').forEach(h => set(h, S.hr));
  ['strong', 'em', 'u', 's', 'mark', 'sub'].forEach(t => body.querySelectorAll(t).forEach(el => set(el, S[t])));
  body.querySelectorAll('sup').forEach(el => { if (!el.getAttribute('style')) set(el, S.supText); });
  body.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach(h => h.querySelectorAll('strong,em,a,code,s,u,mark').forEach(n => {
    const stripBox = /^(CODE|STRONG|MARK)$/.test(n.tagName) ? 'border:none !important;padding:0 !important;border-radius:0 !important;' : '';
    set(n, 'color:inherit !important;background:transparent !important;' + stripBox + (n.tagName === 'A' ? 'border-bottom:1px solid currentColor !important;' : ''));
  }));
  researchFinish(body, D, S, set);
  const first = body.firstElementChild; if (first) set(first, 'margin-top:0 !important;');
  // footnotes
  if (refs.length) {
    const sec = D.createElement('section'); set(sec, S.fnWrap);
    const titleP = D.createElement('p'); set(titleP, S.fnTitle); titleP.textContent = hasRefs ? '文中链接' : '参考资料';
    sec.appendChild(titleP);
    const refRowStyle = hasRefs ? `margin:0 0 .5em;padding-left:2.3em;text-indent:-2.3em;font-size:${(S.f || 15) - 3}px;line-height:1.65;color:#5b6472;overflow-wrap:anywhere;word-break:normal;text-align:left;` : S.fnItem;
    const refNumStyle = hasRefs ? `color:${S.accent || '#0b5cd5'};font-family:${MONO};font-weight:bold;` : S.fnNum;
    refs.forEach((r, i) => {
      const p = D.createElement('p'); set(p, refRowStyle);
      const numSpan = D.createElement('span'); set(numSpan, refNumStyle); numSpan.textContent = `[${i + 1}]`;
      const urlEm = D.createElement('em'); set(urlEm, S.fnUrl); urlEm.textContent = r.href;
      p.append(numSpan, D.createTextNode(`\u00a0${r.text}：`), urlEm);
      sec.appendChild(p);
    });
    body.appendChild(sec);
  }
  return { html: `<section style="${esc(S.root)}">${body.innerHTML}</section>`, notes };
}


// CommonMark 的「左右侧定界」规则会让 **18.27%**；、**（标题）**： 这类紧贴中文标点的粗体失效，
// 这里在代码块/行内代码之外，把成对的 ** 直接转成 <strong>，保证中文排版下粗体稳定生效。
const TEX_SYM = { ne: '≠', neq: '≠', le: '≤', leq: '≤', ge: '≥', geq: '≥', ll: '≪', gg: '≫', approx: '≈', sim: '∼', simeq: '≃', equiv: '≡', propto: '∝',
  times: '×', div: '÷', pm: '±', mp: '∓', cdot: '·', cdots: '⋯', ldots: '…', dots: '…', ast: '∗', circ: '∘', bullet: '•',
  to: '→', rightarrow: '→', leftarrow: '←', leftrightarrow: '↔', Rightarrow: '⇒', Leftarrow: '⇐', Leftrightarrow: '⇔', implies: '⇒', iff: '⇔', mapsto: '↦', uparrow: '↑', downarrow: '↓',
  infty: '∞', partial: '∂', nabla: '∇', forall: '∀', exists: '∃', neg: '¬', lnot: '¬', land: '∧', wedge: '∧', lor: '∨', vee: '∨', oplus: '⊕', otimes: '⊗',
  in: '∈', notin: '∉', ni: '∋', subset: '⊂', subseteq: '⊆', supset: '⊃', supseteq: '⊇', cup: '∪', cap: '∩', emptyset: '∅', varnothing: '∅',
  sum: '∑', prod: '∏', int: '∫', oint: '∮', sqrt: '√', angle: '∠', perp: '⊥', parallel: '∥', degree: '°', checkmark: '✓',
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', varepsilon: 'ε', zeta: 'ζ', eta: 'η', theta: 'θ', lambda: 'λ', mu: 'μ', nu: 'ν', xi: 'ξ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  Gamma: 'Γ', Delta: 'Δ', Theta: 'Θ', Lambda: 'Λ', Xi: 'Ξ', Pi: 'Π', Sigma: 'Σ', Phi: 'Φ', Psi: 'Ψ', Omega: 'Ω',
  quad: '\u2003', qquad: '\u2003\u2003', ',': '\u2009', ';': '\u2005', ' ': ' ', '%': '%', '$': '$', '{': '{', '}': '}', '_': '_', '&': '&', '#': '#', '|': '‖', lvert: '|', rvert: '|', langle: '⟨', rangle: '⟩' };
const SUP_MAP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '+': '⁺', '-': '⁻', n: 'ⁿ', i: 'ⁱ' };
// 公众号不支持公式渲染：把常见的简单 LaTeX（$\ne$、$x^2$、$\alpha_i$、$\frac{a}{b}$ …）转换成 Unicode 文本
function texGroup(x, i) { // 读取 x[i] 开始的 {…}（支持嵌套）或单个字符，返回 [内容, 结束位置]
  while (x[i] === ' ') i++;
  if (x[i] !== '{') { const m = x.slice(i).match(/^(\\[A-Za-z]+|.)/); return m ? [m[0], i + m[0].length] : ['', i]; }
  let d = 0;
  for (let k = i; k < x.length; k++) { if (x[k] === '{') d++; else if (x[k] === '}' && --d === 0) return [x.slice(i + 1, k), k + 1]; }
  return [x.slice(i + 1), x.length];
}
function texStruct(x) {
  let out = '', i = 0;
  while (i < x.length) {
    const m = x.slice(i).match(/^\\(d?frac|tfrac|sqrt)\b/);
    if (!m) { out += x[i++]; continue; }
    i += m[0].length;
    if (m[1] === 'sqrt') { const [a, e] = texGroup(x, i); i = e; const v = texStruct(a).trim(); out += '√' + (/^[\w.]+$/.test(v) ? v : `(${v})`); continue; }
    const [a, e1] = texGroup(x, i), [b, e2] = texGroup(x, e1); i = e2;
    out += [a, b].map(v => { v = texStruct(v).trim(); return /^[\w.]+$/.test(v) ? v : `(${v})`; }).join('/');
  }
  return out;
}
function texToHtml(t) {
  let x = t.trim().replace(/\\limits|\\nolimits|\\displaystyle|\\textstyle/g, '').replace(/\\[lr]?vert\s*\{\s*\}/g, '|').replace(/[_^]\{\s*\}/g, ' ').replace(/\{\s*\}/g, ' ');
  x = x.replace(/\\(?:text|mathrm|mathbf|mathit|mathsf|operatorname|textbf|textit|mbox)\s*\{([^{}]*)\}/g, '$1').replace(/\\(?:left|right|big|Big|bigg|Bigg)\b\.?/g, '');
  x = texStruct(x);
  x = x.replace(/\\([A-Za-z]+|[,;:!% ${}_&#|])/g, (m, k) => TEX_SYM[k] != null ? TEX_SYM[k] : ((k === ':' || k === '!') ? '' : (/^(sin|cos|tan|log|ln|exp|max|min|lim|arg|det|mod)$/.test(k) ? k : m)));
  x = esc(x)
    .replace(/\^\{([^{}]*)\}/g, '<sup>$1</sup>').replace(/\^([0-9+\-ni])/g, (m, c) => SUP_MAP[c]).replace(/\^(.)/g, '<sup>$1</sup>')
    .replace(/_\{([^{}]*)\}/g, '<sub>$1</sub>').replace(/_(.)/g, '<sub>$1</sub>')
    .replace(/[{}]/g, '').replace(/ {2,}/g, ' ').replace(/\( +/g, '(').replace(/ +\)/g, ')');
  return x;
}
const MD_UNESC = s => s.replace(/\\\\/g, '\u0000').replace(/\\([-=+_\[\]*()#.!|{}<>~`^&])/g, '$1').replace(/\u0000/g, '\\');
function fixMath(t) {
  // 富文本 / AI 导出常见的「转义公式」：\$\$ \\frac… \$\$、\$0\\%\$ —— 先还原成普通 TeX
  t = t.replace(/\\\$\\\$([\s\S]+?)\\\$\\\$/g, (m, e) => /\\\\|\\[-=+_\[\]]/.test(e) ? '$$' + MD_UNESC(e) + '$$' : m)
    .replace(/\\\$([^\n$]{1,300}?)\\\$/g, (m, e) => /\\\\[A-Za-z%,;{}]|\\[_\[\]]/.test(e) ? '$' + MD_UNESC(e) + '$' : m);
  return t
    .replace(/^([ \t]*(?:[-*+]\s+|\d+\.\s+|>\s*)?)\$\$([\s\S]+?)\$\$[ \t]*$/gm, (m, pre, e) => `${pre ? pre : '\n'}\u2061<em>${texToHtml(e.replace(/\s*\n\s*/g, ' '))}</em>\n`)
    .replace(/\$\$([^\n]+?)\$\$/g, (m, e) => `<em>${texToHtml(e)}</em>`)
    .replace(/(^|[^\\$])\$(?!\s)([^$\n]{1,300}?)\$(?![\d$])/g, (m, pre, e) => {
      if (/\s$/.test(e)) return m;
      const bs = e.match(/\\+$/);
      if (bs && bs[0].length % 2 === 1) return m;
      return (/[\\^_]/.test(e) || /^[A-Za-z]$/.test(e)) ? pre + texToHtml(e) : m;
    });
}
function splitFencedCode(src) {
  const lines = src.replace(/\r\n?/g, '\n').split('\n');
  const chunks = [];
  let buf = [];
  let fence = null;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!fence) {
      const m = line.match(/^[ ]{0,3}(`{3,}|~{3,})([^\n]*)$/);
      if (m && !(m[1][0] === '`' && m[2].includes('`'))) {
        if (buf.length) { chunks.push({ code: false, text: buf.join('\n') + '\n' }); buf = []; }
        fence = { ch: m[1][0], len: m[1].length };
        buf.push(line);
        continue;
      }
      buf.push(line);
    } else {
      buf.push(line);
      const closeRe = new RegExp(`^[ ]{0,3}${fence.ch}{${fence.len},}[ \\t]*$`);
      if (closeRe.test(line)) {
        chunks.push({ code: true, text: buf.join('\n') + (i < lines.length - 1 ? '\n' : '') });
        buf = [];
        fence = null;
      }
    }
  }
  if (buf.length) chunks.push({ code: !!fence, text: buf.join('\n') });
  return chunks;
}
function preprocessMarkdown(src) {
  const bold = t => t
    .replace(/(^|[^\\*])\*\*\*(?=\S)([^\n*]*?[^\s\\])\*\*\*(?!\*)/g, '$1<strong><em>$2</em></strong>')
    .replace(/(^|[^\\*])\*\*(?=[^\s*])([^\n]*?[^\s\\*])\*\*(?!\*)/g, '$1<strong>$2</strong>')
    .replace(/(^|[^\\*])\*\*(?=[^\s*])([^\n]*?[^\s\\*])\*\*(?!\*)/g, '$1<strong>$2</strong>');
  const cleanInline = c => bold(fixMath(c.replace(/\*\*\s+\*\*/g, ' ').replace(/\*{4,}/g, '')));
  return splitFencedCode(src).map(({ code, text }) => {
    if (code) return text;
    const normHr = text
      .replace(/^([ \t]*>[ \t]*\[![^\]\n]+\][^\n]*)\n([ \t]*>[ \t]*(?!\[!|\n|$)\S)/gm, '$1\n>\n$2')
      .replace(/^[ ]{0,3}(\*[ ]*\*[ ]*\*[* ]*)[ \t]*$/gm, '***')
      .replace(/^[ ]{0,3}(-[ ]*-[ ]*-[- ]*)[ \t]*$/gm, '---');
    return normHr.split(/(`+[^`\n][\s\S]*?`+)/).map((c, j) => j % 2 ? c : cleanInline(c)).join('');
  }).join('');
}
function mdToHtml(src, opts) {
  const o = { ...DEFAULTS, ...(opts || {}) };
  src = String(src).replace(/^\uFEFF/, '').replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, '');
  src = preprocessMarkdown(src);
  return global.marked.parse(src, { gfm: true, breaks: o.breaks });
}
function looksLikeMarkdown(text) {
  const hits = [/^#{1,6}\s+\S/m, /^\s*[-*+]\s+\S/m, /^\s*\d+\.\s+\S/m, /\*\*[^*\n]+\*\*/, /^>\s/m, /^```/m, /\[[^\]]+\]\([^)]+\)/, /^\|.+\|\s*$/m]
    .filter(r => r.test(text)).length;
  return hits >= 2;
}
function parseImgAgeMs(id, now = Date.now()) {
  const s = String(id || '');
  const m = s.match(/^img-([0-9a-z]+)-[0-9a-z]+$/i);
  if (m) {
    const ts = parseInt(m[1], 36);
    if (Number.isFinite(ts) && ts > 1e12 && ts <= now + 86400000) return Math.max(0, now - ts);
  }
  const leg = s.match(/^img-([0-9a-z]{8})[0-9a-z]{1,4}$/i);
  if (leg) {
    const ts = parseInt(leg[1], 36);
    if (Number.isFinite(ts) && ts > 1.5e12 && ts <= now + 86400000) return Math.max(0, now - ts);
  }
  return Infinity;
}
function normalizeTablesForMd(doc) {
  let mergedTables = 0;
  doc.querySelectorAll('td p, th p').forEach(p => { p.after(doc.createTextNode(' ')); p.replaceWith(...p.childNodes); });
  doc.querySelectorAll('table').forEach(t => {
    const allRows = [...t.querySelectorAll('tr')].filter(tr => {
      const cells = [...tr.children].filter(c => c.tagName === 'TH' || c.tagName === 'TD');
      return cells.length && !cells.every(c => /^:?-{3,}:?$/.test(c.textContent.trim()));
    });
    if (!allRows.length) { t.remove(); return; }
    const grid = Array.from({ length: allRows.length }, () => []);
    let hasSpan = false;
    for (let r = 0; r < allRows.length; r++) {
      let col = 0;
      const cells = [...allRows[r].children].filter(c => c.tagName === 'TH' || c.tagName === 'TD');
      for (const c of cells) {
        while (grid[r][col]) col++;
        const cs = Math.min(20, Math.max(1, parseInt(c.getAttribute('colspan') || '1', 10) || 1));
        const rawRs = Math.min(50, Math.max(1, parseInt(c.getAttribute('rowspan') || '1', 10) || 1));
        const rs = Math.max(1, Math.min(rawRs, allRows.length - r));
        if (cs > 1 || rawRs > 1) hasSpan = true;
        const align = c.getAttribute('align') || '';
        const nodes = [...c.childNodes];
        for (let dr = 0; dr < rs; dr++) {
          for (let dc = 0; dc < cs; dc++) {
            grid[r + dr][col + dc] = (dr === 0 && dc === 0) ? { nodes, align } : { nodes: [], align };
          }
        }
        col += cs;
      }
    }
    if (hasSpan) mergedTables++;
    const maxCols = Math.max(1, ...grid.map(row => row.length));
    const buildTr = (rowSlots, tagName) => {
      const tr = doc.createElement('tr');
      for (let c = 0; c < maxCols; c++) {
        const cell = doc.createElement(tagName);
        const slot = rowSlots[c];
        if (slot) {
          if (slot.align) cell.setAttribute('align', slot.align);
          slot.nodes.forEach(n => cell.appendChild(n));
        }
        tr.appendChild(cell);
      }
      return tr;
    };
    const thead = doc.createElement('thead');
    thead.appendChild(buildTr(grid[0], 'th'));
    const tbody = doc.createElement('tbody');
    for (let r = 1; r < grid.length; r++) tbody.appendChild(buildTr(grid[r], 'td'));
    t.textContent = '';
    t.appendChild(thead);
    if (tbody.children.length) t.appendChild(tbody);
  });
  return { mergedTables };
}
function convert(html, opts) { return beautify(sanitize(html), opts); }
function countWords(text) {
  const cjk = (text.match(new RegExp(`[${CJK}]`, 'g')) || []).length;
  const words = (text.replace(new RegExp(`[${CJK}]`, 'g'), ' ').match(/[A-Za-z0-9]+/g) || []).length;
  return cjk + words;
}
const api = { THEMES: ALL_THEMES, DEFAULTS, styles, sanitize, beautify, convert, mdToHtml, looksLikeMarkdown, countWords, esc, isSafeImgUrl, normalizeTablesForMd, parseImgAgeMs, splitTrailingNote };
global.WXEngine = api;
if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);

