(() => {
'use strict';
const E = window.WXEngine, esc = E.esc;
const $ = s => document.querySelector(s);
const OPT_KEYS = ['footnote', 'caption', 'grid', 'macCode', 'highlight', 'justify', 'indent', 'breaks', 'skipH1'];
const els = {
  md: $('#md'), preview: $('#preview'), phone: $('#phone'), empty: $('#empty'), notes: $('#notes'), stats: $('#stats'), charCount: $('#charCount'),
  color: $('#color'), fontSize: $('#fontSize'), file: $('#file'), drop: $('#drop'), toast: $('#toast'), includeGif: $('#includeGif'),
  styleBtn: $('#styleBtn'), stylePop: $('#stylePop'), styleName: $('#styleName'), optBtn: $('#optBtn'), optPop: $('#optPop'),
  drawer: $('#drawer'), drawerBackdrop: $('#drawerBackdrop'), histList: $('#histList'), histCount: $('#histCount'),
  tabEdit: $('#tabEdit'), tabPreview: $('#tabPreview'),
  openTabBtn: $('#openTabBtn'), fillMpBtn: $('#fillMpBtn'),
  researchBar: $('#researchBar'), tplSelect: $('#tplSelect'), applyTplBtn: $('#applyTplBtn'),
  panePreview: $('#panePreview'), resizer: $('#resizer'), widthSwitch: $('#widthSwitch')
};
OPT_KEYS.forEach(k => { els[k] = $('#' + k); });
const LS = { state: 'wxfmt:v3', history: 'wxfmt:history', stars: 'wxfmt:stars' };
const PREVIEW_PRESETS = { mobile: 430, std: 600, pc: 720 };
const hasChrome = typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local;
const isExt = typeof chrome !== 'undefined' && !!(chrome.runtime && chrome.runtime.id);
const state = { md: null, docId: null, includeGif: true, previewPreset: 'std', previewWidth: 600, ...E.DEFAULTS };
const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { toast('本地存储空间不足', 'error'); return false; } };
let toastTimer;
function toast(msg, type = '') { els.toast.textContent = msg; els.toast.className = 'show ' + type; clearTimeout(toastTimer); toastTimer = setTimeout(() => { els.toast.className = ''; }, 2800); }
const settings = () => { const o = {}; Object.keys(E.DEFAULTS).forEach(k => { o[k] = state[k]; }); return o; };
const theme = () => E.THEMES[state.theme] || E.THEMES['wechat-default'];

function setPop(btn, pop, open) {
  pop.hidden = !open;
  if (btn) btn.setAttribute('aria-expanded', String(open));
}
function setDrawer(open) {
  const wasOpen = !els.drawer.hidden;
  els.drawer.hidden = !open;
  if (els.drawerBackdrop) els.drawerBackdrop.hidden = !open;
  if (open) {
    const closeBtn = $('#histClose');
    if (closeBtn) closeBtn.focus();
  } else if (wasOpen) {
    const histBtn = $('#histBtn');
    if (histBtn) histBtn.focus();
  }
}
function setMobileView(view) {
  const v = view === 'preview' ? 'preview' : 'edit';
  document.body.dataset.mobileView = v;
  if (els.tabEdit && els.tabPreview) {
    const isEdit = v === 'edit';
    els.tabEdit.classList.toggle('active', isEdit);
    els.tabEdit.setAttribute('aria-selected', String(isEdit));
    els.tabPreview.classList.toggle('active', !isEdit);
    els.tabPreview.setAttribute('aria-selected', String(!isEdit));
  }
  if (v === 'preview') render();
}

/* ================= lazy-load mammoth for .docx ================= */
let mammothPromise = null;
function loadMammoth() {
  if (window.mammoth) return Promise.resolve(window.mammoth);
  if (mammothPromise) return mammothPromise;
  mammothPromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = './lib/mammoth.browser.min.js';
    s.onload = () => window.mammoth ? resolve(window.mammoth) : reject(new Error('Word 解析组件初始化失败'));
    s.onerror = () => { mammothPromise = null; reject(new Error('无法加载 Word 解析组件')); };
    document.head.appendChild(s);
  });
  return mammothPromise;
}

/* ================= images: compress -> IndexedDB -> img://id + GC ================= */
const IDB = (() => {
  let dbp;
  const open = () => dbp || (dbp = new Promise((res, rej) => {
    const r = indexedDB.open('wxfmt-images', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('images');
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  }));
  const run = async (mode, fn) => {
    const db = await open();
    return new Promise((res, rej) => {
      const t = db.transaction('images', mode);
      const q = fn(t.objectStore('images'));
      t.oncomplete = () => res(q && q.result);
      t.onerror = () => rej(t.error);
    });
  };
  return {
    put: (id, blob) => run('readwrite', s => s.put(blob, id)),
    get: id => run('readonly', s => s.get(id)),
    del: id => run('readwrite', s => s.delete(id)),
    keys: () => run('readonly', s => s.getAllKeys())
  };
})();
const urlCache = new Map(); // id -> objectURL
const blobCache = new Map(); // objectURL -> blob
const inFlightImgIds = new Set();

async function compressImage(file) {
  if (/gif|svg/.test(file.type)) return file;
  let bmp = null;
  try {
    bmp = await createImageBitmap(file);
    let w = bmp.width, h = bmp.height; const max = 1920;
    if (w > max || h > max) { const k = max / Math.max(w, h); w = Math.round(w * k); h = Math.round(h * k); }
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const ctx = cv.getContext('2d');
    const type = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const draw = t => {
      if (t === 'image/jpeg') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h); } else ctx.clearRect(0, 0, w, h);
      ctx.drawImage(bmp, 0, 0, w, h);
      return new Promise(r => cv.toBlob(r, t, 0.85));
    };
    let blob = await draw(type);
    if (!blob) return file;
    if (type === 'image/png' && blob.size > 600 * 1024) {
      const j = await draw('image/jpeg');
      if (j && j.size < blob.size) blob = j;
    }
    return blob.size < file.size ? blob : file;
  } catch (e) {
    return file;
  } finally {
    if (bmp && typeof bmp.close === 'function') bmp.close();
  }
}
async function addImage(file) {
  const blob = await compressImage(file);
  const id = 'img-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6).padEnd(4, '0');
  inFlightImgIds.add(id);
  await IDB.put(id, blob);
  const url = URL.createObjectURL(blob); urlCache.set(id, url); blobCache.set(url, blob);
  return { id, saved: Math.max(0, Math.round((1 - blob.size / file.size) * 100)) };
}
async function ensureImages(md) {
  const ids = [...new Set((String(md || '').match(/img:\/\/(img-[\w-]+)/g) || []).map(s => s.slice(6)))].filter(id => !urlCache.has(id));
  if (!ids.length) return false;
  await Promise.all(ids.map(async id => {
    const b = await IDB.get(id).catch(() => null);
    if (b) { const u = URL.createObjectURL(b); urlCache.set(id, u); blobCache.set(u, b); }
    else urlCache.set(id, '');
  }));
  return true;
}
const GC_MIN_AGE_MS = 24 * 60 * 60 * 1000;
async function gcImages() {
  try {
    const allKeys = await IDB.keys();
    if (!allKeys || !allKeys.length) return 0;
    const used = new Set(inFlightImgIds);
    const collect = text => {
      const m = String(text || '').match(/img:\/\/(img-[\w-]+)/g);
      if (m) m.forEach(s => used.add(s.slice(6)));
    };
    collect(els.md.value);
    const persisted = read(LS.state, null);
    if (persisted && persisted.md) collect(persisted.md);
    history().forEach(item => collect(item.content));
    const now = Date.now();
    let removed = 0;
    for (const id of allKeys) {
      if (used.has(id) || E.parseImgAgeMs(id, now) < GC_MIN_AGE_MS) continue;
      await IDB.del(id);
      const u = urlCache.get(id);
      if (u) { URL.revokeObjectURL(u); blobCache.delete(u); }
      urlCache.delete(id);
      removed++;
    }
    return removed;
  } catch (e) {
    return 0;
  }
}
const PIXEL = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const resolveImgs = html => html.replace(/(<img\b[^>]*?\bsrc=["'])img:\/\/(img-[\w-]+)(["'])/gi, (m, p1, id, p2) => p1 + (urlCache.get(id) || PIXEL) + p2);
function dataUrlToBlob(u) {
  const [h, d] = u.split(','); const bin = atob(d); const a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return new Blob([a], { type: (h.match(/data:([^;]+)/) || [])[1] || 'image/png' });
}
const blobToDataUrl = b => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(b); });

/* ================= render ================= */
let lastNotes = {};
let renderSeq = 0;
function render() {
  const seq = ++renderSeq;
  const md = els.md.value;
  els.charCount.textContent = `${md.length} 字符`;
  els.empty.hidden = !!md.trim(); els.preview.hidden = !md.trim();
  ensureImages(md).then(changed => { if (changed && seq === renderSeq) render(); });
  const { html, notes } = E.convert(resolveImgs(E.mdToHtml(md, settings())), settings());
  els.preview.innerHTML = html; lastNotes = notes;
  const count = E.countWords(els.preview.innerText);
  els.stats.textContent = count ? `· ${count} 字` : ''; els.stats.title = `约 ${count} 字，阅读约 ${Math.max(1, Math.round(count / 400))} 分钟`;
  const msgs = [];
  if (notes.localImg) msgs.push(['warn', `${notes.localImg} 张图片是本地/相对路径，无法显示。请直接把图片文件拖进编辑器，或改用网络地址。`]);
  if (notes.links && !state.footnote) msgs.push(['warn', `${notes.links} 个外部链接：公众号正文不支持点击外链，建议在「选项」中开启「链接转脚注」。`]);
  if (notes.managedImg + notes.dataImg) msgs.push(['info', `${notes.managedImg + notes.dataImg} 张本地图片会在复制或导出时自动内嵌，公众号粘贴后会自动上传。`]);
  els.notes.innerHTML = msgs.map(([k, m]) => `<div class="${k}">${esc(m)}</div>`).join('');
}
let timer;
function schedule() { clearTimeout(timer); timer = setTimeout(() => { render(); saveState(); }, 120); }

/* ================= state, history, favourites ================= */
function saveState() {
  state.md = els.md.value; write(LS.state, state);
  if (hasChrome) chrome.storage.local.set({ wxSettings: { ...settings(), previewPreset: state.previewPreset, previewWidth: state.previewWidth } }).catch(() => {});
}

function applyPreviewWidth(preset, customPx, persist = true) {
  let mode = preset;
  let px = customPx;
  if (PREVIEW_PRESETS[mode]) {
    px = PREVIEW_PRESETS[mode];
  } else {
    mode = 'custom';
    px = Math.max(380, Math.min(920, Math.round(Number(px) || PREVIEW_PRESETS.std)));
    for (const [k, v] of Object.entries(PREVIEW_PRESETS)) {
      if (Math.abs(px - v) <= 8) { mode = k; px = v; break; }
    }
  }
  state.previewPreset = mode;
  state.previewWidth = px;
  if (els.panePreview) els.panePreview.style.setProperty('--preview-w', px + 'px');
  if (els.widthSwitch) {
    els.widthSwitch.querySelectorAll('[data-w]').forEach(btn => {
      const on = btn.dataset.w === mode;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    });
  }
  if (persist) saveState();
}
function extractTitle(md) {
  const h = md.match(/^#{1,3}\s+(.+)$/m); let t = h ? h[1] : (md.split('\n').find(l => l.trim()) || '');
  t = t.replace(/[*_`~#>\[\]!]|\(.*?\)/g, '').trim();
  return (t || '无标题').slice(0, 40);
}
function sanitizeFilename(name) {
  return String(name || '').replace(/[\/\\:*?"<>|\x00-\x1f]/g, '-').replace(/^[\s.]+|[\s.]+$/g, '').slice(0, 80) || '无标题';
}
const history = () => read(LS.history, []);
function saveToHistory(silent) {
  const md = els.md.value; if (!md.trim()) { if (!silent) toast('没有内容可保存', 'error'); return; }
  const list = history(); const now = Date.now();
  let item = state.docId && list.find(a => a.id === state.docId);
  if (item) Object.assign(item, { title: extractTitle(md), content: md, style: state.theme, updatedAt: now });
  else { item = { id: 'a' + now.toString(36), title: extractTitle(md), content: md, style: state.theme, createdAt: now, updatedAt: now }; list.unshift(item); state.docId = item.id; }
  list.sort((a, b) => b.updatedAt - a.updatedAt);
  const trimmed = list.length > 20;
  if (write(LS.history, list.slice(0, 20))) {
    saveState(); renderHistory();
    if (!silent) toast('✓ 已保存到历史记录');
    if (trimmed) gcImages().catch(() => {});
  }
}
function fmtDate(t) { const d = new Date(t), n = new Date(); const p = x => String(x).padStart(2, '0'); return (d.toDateString() === n.toDateString() ? '今天 ' : `${d.getMonth() + 1}-${d.getDate()} `) + `${p(d.getHours())}:${p(d.getMinutes())}`; }
function renderHistory() {
  const list = history(); els.histCount.textContent = `${list.length}/20`;
  els.histList.innerHTML = list.length ? list.map(a => `<div class="hitem${a.id === state.docId ? ' on' : ''}" data-id="${a.id}"><div class="t">${esc(a.title)}</div><div class="m"><span>${fmtDate(a.updatedAt)} · ${esc((E.THEMES[a.style] || {}).name || a.style)}</span><button type="button" class="del" data-del="${a.id}">删除</button></div></div>`).join('')
    : '<div class="hempty">暂无历史记录<br><small>复制文章或点击「保存」后自动记录</small></div>';
}
els.histList.addEventListener('click', e => {
  const del = e.target.closest('[data-del]');
  if (del) {
    e.stopPropagation();
    if (!confirm('删除这篇文章的历史记录？')) return;
    write(LS.history, history().filter(a => a.id !== del.dataset.del));
    if (state.docId === del.dataset.del) state.docId = null;
    renderHistory(); gcImages().catch(() => {});
    return;
  }
  const it = e.target.closest('.hitem'); if (!it) return;
  const a = history().find(x => x.id === it.dataset.id); if (!a) return;
  if (els.md.value.trim() && state.docId !== a.id) saveToHistory(true);
  els.md.value = a.content; state.docId = a.id; if (E.THEMES[a.style]) setTheme(a.style, true);
  render(); saveState(); renderHistory(); setDrawer(false); toast(`已打开：${a.title}`);
});
$('#histBtn').addEventListener('click', () => { renderHistory(); setDrawer(els.drawer.hidden); });
$('#histClose').addEventListener('click', () => setDrawer(false));
if (els.drawerBackdrop) els.drawerBackdrop.addEventListener('click', () => setDrawer(false));
$('#saveBtn').addEventListener('click', () => saveToHistory(false));
$('#newDoc').addEventListener('click', () => { if (els.md.value.trim()) saveToHistory(true); els.md.value = ''; state.docId = null; schedule(); setPop(els.optBtn, els.optPop, false); els.md.focus(); toast('已新建空白文章'); });
const RESEARCH_SNIPPETS = {
  meta: '文｜物联网 RFID 研究 · 产业深度 ｜ 覆盖领域：UHF RFID / 边缘智能',
  key: '> [!要点] 核心判断速览\n> - **核心结论**：在此填写一句话判断。\n> - **关键逻辑**：在此补充支撑依据。',
  metrics: '> [!指标] 核心数据看板\n> - 效率提升：20 倍（对比人工扫码）\n> - 账实准确率：99.5%（试点均值）\n> - 投资回收期：11.5 个月（含软硬件）',
  model: '> [!测算] 模型核心假设\n> - **样本基准**：单店面积 300㎡，年流转量 3.6 万件；\n> - **成本与收益**：单标签均价 ¥0.20，盘点工时节省 85%。',
  delta: '> [!预期差] 边际变化与市场分歧\n> - **市场分歧**：担忧短期指引回落；\n> - **核心跟踪**：下游渠道库存周转与新品渗透率。',
  case: '> [!案例] 标杆落地实践\n> 某头部客户上线后，串读误报率从 6.8% 降至 0.4%，补货周期缩短至 36 小时。',
  conclusion: '> [!结论] 三点核心判断\n> 1. **判断一**：写核心拐点；\n> 2. **判断二**：写技术或成本驱动力；\n> 3. **判断三**：写竞争格局与商业建议。',
  table: '表 1：核心指标对比（示例数据）\n\n| 指标科目 | 方案 A | 方案 B | 同比/备注 |\n| :--- | ---: | ---: | :--- |\n| 核心指标一 | 112.11 | 96.11 | +16.6% |\n| 核心指标二 | 52.8% | 50.4% | +2.4pp |\n\n数据来源：公开资料整理，作者测算。',
  disclaimer: '> [!免责] 口径与免责声明\n> 本文数据基于公开资料与典型样本模型推演，仅作产业研究交流，不构成任何投资建议。'
};

function applyResearchTemplate(tplKey) {
  const allTpls = window.WX_TEMPLATES || {};
  const key = allTpls[tplKey] ? tplKey : 'rfid';
  const t = allTpls[key];
  if (!t) return;
  if (els.md.value.trim() && els.md.value !== t.md) {
    if (!confirm(`载入「${t.name}」模板？当前内容会先保存到历史记录。`)) return;
    saveToHistory(true);
  }
  els.md.value = t.md;
  state.docId = null;
  if (els.tplSelect) els.tplSelect.value = key;
  setPop(els.optBtn, els.optPop, false);
  if (E.THEMES[t.theme]) setTheme(t.theme);
  schedule();
  toast(`✓ 已载入「${t.name}」模板`);
}

function insertBlockSnippet(snipKey) {
  const raw = RESEARCH_SNIPPETS[snipKey];
  if (!raw) return;
  const v = els.md.value;
  const s = els.md.selectionStart || 0;
  const e2 = els.md.selectionEnd || 0;
  const before = v.slice(0, s);
  const after = v.slice(e2);
  const lead = !before ? '' : (before.endsWith('\n\n') ? '' : (before.endsWith('\n') ? '\n' : '\n\n'));
  const trail = !after ? '\n' : (after.startsWith('\n\n') ? '' : (after.startsWith('\n') ? '\n' : '\n\n'));
  insertAtCursor(lead + raw + trail);
  toast('✓ 已插入研究积木');
}

$('#tplBtn').addEventListener('click', () => applyResearchTemplate(els.tplSelect ? els.tplSelect.value : 'rfid'));
if (els.applyTplBtn) els.applyTplBtn.addEventListener('click', () => applyResearchTemplate(els.tplSelect ? els.tplSelect.value : 'rfid'));
if (els.researchBar) {
  els.researchBar.addEventListener('click', e => {
    const btn = e.target.closest('[data-snip]');
    if (btn) insertBlockSnippet(btn.dataset.snip);
  });
}
$('#loadDemo').addEventListener('click', () => { if (els.md.value.trim()) saveToHistory(true); els.md.value = DEMO; state.docId = null; schedule(); setPop(els.optBtn, els.optPop, false); });

/* ================= style picker ================= */
const stars = () => read(LS.stars, []);
function renderStylePicker() {
  const st = stars(); const all = Object.entries(E.THEMES);
  const item = ([k, t]) => {
    const on = st.includes(k);
    return `<div class="sitem${k === state.theme ? ' on' : ''}" data-k="${k}"><span>${esc(t.name)}${t.recommended ? '<span class="rec" title="推荐">✨</span>' : ''}</span><button type="button" class="star${on ? ' on' : ''}" data-star="${k}" title="${on ? '取消收藏' : '收藏'}" aria-label="${on ? '取消收藏' : '收藏'} ${esc(t.name)}" aria-pressed="${on}">${on ? '★' : '☆'}</button></div>`;
  };
  const groups = {}; all.forEach(e => { (groups[e[1].group] = groups[e[1].group] || []).push(e); });
  let h = '';
  const fav = all.filter(([k]) => st.includes(k)); if (fav.length) h += `<h4>⭐ 我的收藏</h4><div class="grid">${fav.map(item).join('')}</div>`;
  Object.entries(groups).forEach(([g, list]) => { h += `<h4>${g}（${list.length}）</h4><div class="grid">${list.map(item).join('')}</div>`; });
  els.stylePop.innerHTML = h;
}
function setTheme(k, silent) {
  state.theme = k; const t = theme();
  if (!t.fixed && !t.fixedColor && t.color && !silent) state.color = t.color;
  els.styleName.textContent = t.name;
  els.color.value = t.fixedColor ? t.color : state.color;
  $('#tuneRow').classList.toggle('disabled', !!t.fixed);
  const colorItem = $('#colorItem');
  if (colorItem) colorItem.classList.toggle('disabled', !!t.fixedColor);
  const note = $('#tuneNote');
  note.hidden = !(t.fixed || t.fixedColor);
  if (t.fixedColor) note.textContent = '当前样式固定使用品牌配色，支持自由调节字号。';
  else if (t.fixed) note.textContent = '当前样式为固定配色与字号；「可调配色」组的样式支持自定义主题色和字号。';
  if (els.researchBar) els.researchBar.hidden = !t.research;
  if (!silent) schedule();
}
els.styleBtn.addEventListener('click', e => { e.stopPropagation(); renderStylePicker(); setPop(els.styleBtn, els.stylePop, els.stylePop.hidden); setPop(els.optBtn, els.optPop, false); });
els.stylePop.addEventListener('click', e => {
  e.stopPropagation();
  const s = e.target.closest('[data-star]');
  if (s) { const k = s.dataset.star; const st = stars(); write(LS.stars, st.includes(k) ? st.filter(x => x !== k) : [...st, k]); renderStylePicker(); return; }
  const it = e.target.closest('.sitem'); if (!it) return;
  setTheme(it.dataset.k); renderStylePicker(); setPop(els.styleBtn, els.stylePop, false);
});
els.optBtn.addEventListener('click', e => { e.stopPropagation(); setPop(els.optBtn, els.optPop, els.optPop.hidden); setPop(els.styleBtn, els.stylePop, false); });
els.optPop.addEventListener('click', e => e.stopPropagation());
document.addEventListener('click', () => { setPop(els.styleBtn, els.stylePop, false); setPop(els.optBtn, els.optPop, false); });
['color', 'fontSize'].forEach(k => els[k].addEventListener('input', () => { state[k] = els[k].value; schedule(); }));
OPT_KEYS.forEach(k => els[k].addEventListener('change', () => { state[k] = els[k].checked; schedule(); }));
els.includeGif.addEventListener('change', () => { state.includeGif = els.includeGif.checked; saveState(); toast(state.includeGif ? '复制时将包含 GIF 动图' : '复制时 GIF 将替换为提示'); });
if (els.tabEdit) els.tabEdit.addEventListener('click', () => setMobileView('edit'));
if (els.tabPreview) els.tabPreview.addEventListener('click', () => setMobileView('preview'));
if (els.widthSwitch) {
  els.widthSwitch.addEventListener('click', e => {
    const btn = e.target.closest('[data-w]');
    if (btn) applyPreviewWidth(btn.dataset.w);
  });
}
if (els.resizer && els.panePreview) {
  els.resizer.addEventListener('dblclick', () => {
    applyPreviewWidth('std');
    toast('已恢复默认预览宽度（600px）');
  });
  els.resizer.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault();
    const mainEl = els.panePreview.parentElement;
    els.resizer.setPointerCapture(e.pointerId);
    els.resizer.classList.add('dragging');
    document.body.classList.add('resizing');
    const onMove = ev => {
      const rect = mainEl.getBoundingClientRect();
      const maxW = Math.min(920, Math.round(rect.width * 0.62));
      const rawW = rect.right - 14 - ev.clientX;
      applyPreviewWidth('custom', Math.max(380, Math.min(maxW, Math.round(rawW))), false);
    };
    const onEnd = ev => {
      els.resizer.classList.remove('dragging');
      document.body.classList.remove('resizing');
      els.resizer.removeEventListener('pointermove', onMove);
      els.resizer.removeEventListener('pointerup', onEnd);
      els.resizer.removeEventListener('pointercancel', onEnd);
      if (els.resizer.hasPointerCapture(ev.pointerId)) els.resizer.releasePointerCapture(ev.pointerId);
      saveState();
    };
    els.resizer.addEventListener('pointermove', onMove);
    els.resizer.addEventListener('pointerup', onEnd);
    els.resizer.addEventListener('pointercancel', onEnd);
  });
}

/* ================= smart paste: rich text -> Markdown ================= */
let td;
function turndown() {
  if (td) return td;
  td = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-', emDelimiter: '*', strongDelimiter: '**', hr: '---' });
  if (window.turndownPluginGfm) td.use(window.turndownPluginGfm.gfm);
  td.addRule('gfmTableCellSafe', {
    filter: ['th', 'td'],
    replacement: (content, node) => {
      const cells = [...node.parentNode.children].filter(el => el.tagName === 'TH' || el.tagName === 'TD');
      const idx = cells.indexOf(node);
      const clean = content.replace(/\s*\n+\s*/g, ' ').replace(/\|/g, '\\|').trim();
      return (idx === 0 ? '| ' : ' ') + clean + ' |';
    }
  });
  td.addRule('fencedLang', {
    filter: n => n.nodeName === 'PRE',
    replacement: (c, n) => { const lang = n.getAttribute('data-lang') || ''; const code = n.textContent.replace(/\n$/, ''); const fence = code.includes('```') ? '````' : '```'; return `\n\n${fence}${lang}\n${code}\n${fence}\n\n`; }
  });
  td.addRule('mark', { filter: ['mark'], replacement: c => `==${c}==` });
  td.addRule('underline', { filter: ['u'], replacement: c => `<u>${c}</u>` });
  td.addRule('sup', { filter: ['sup'], replacement: c => c ? `<sup>${c}</sup>` : '' });
  td.addRule('sub', { filter: ['sub'], replacement: c => c ? `<sub>${c}</sub>` : '' });
  return td;
}
const isIDE = html => /white-space:\s*pre|vscode|monaco|jetbrains|data-mprt|class="?(?:hljs|highlight|syntax)/i.test(html) && !/<(h[1-6]|li|table|img)\b/i.test(html);
async function htmlToMarkdown(html, meta) {
  const doc = E.sanitize(html);
  const newIds = [];
  let droppedImgs = 0;
  try {
    for (const img of doc.querySelectorAll('img')) {
      const src = img.getAttribute('src') || '';
      if (/^data:image\//i.test(src)) {
        try { const { id } = await addImage(dataUrlToBlob(src)); newIds.push(id); img.setAttribute('src', `img://${id}`); }
        catch (e) { img.remove(); droppedImgs++; }
      } else if (/^(file:|blob:|cid:)/i.test(src) || !/^(https?:|img:)/i.test(src)) {
        img.remove();
      }
    }
    const norm = E.normalizeTablesForMd(doc);
    if (meta && norm) meta.mergedTables = norm.mergedTables || 0;
    if (droppedImgs) toast(`${droppedImgs} 张内嵌图片解析失败，已跳过`, 'warning');
    return turndown().turndown(doc.body.innerHTML).replace(/\u200B/g, '')
      .replace(/^(\s*)([-*+]|\d+\.)[ ]{2,}/gm, '$1$2 ').replace(/\n{3,}/g, '\n\n').trim();
  } finally {
    setTimeout(() => newIds.forEach(id => inFlightImgIds.delete(id)), 500);
  }
}
function insertAtCursor(text) {
  els.md.focus();
  if (!document.execCommand('insertText', false, text)) { const { selectionStart: s, selectionEnd: e2, value: v } = els.md; els.md.value = v.slice(0, s) + text + v.slice(e2); els.md.selectionStart = els.md.selectionEnd = s + text.length; }
  schedule();
}
async function insertImageFiles(files) {
  const imgs = [...files].filter(f => f.type.startsWith('image/')); if (!imgs.length) return false;
  toast(`正在处理 ${imgs.length} 张图片…`);
  let out = '', saved = [];
  const addedIds = [];
  try {
    for (const f of imgs) {
      const r = await addImage(f);
      addedIds.push(r.id);
      saved.push(r.saved);
      const name = (f.name || '图片').replace(/\.\w+$/, '').replace(/^image$/, '图片').replace(/[\[\]]/g, '');
      out += `![${name}](img://${r.id})\n`;
    }
    const pre = els.md.value.slice(0, els.md.selectionStart);
    insertAtCursor((pre && !pre.endsWith('\n') ? '\n' : '') + out);
    const avg = Math.round(saved.reduce((a, b) => a + b, 0) / saved.length);
    toast(`✓ 已插入 ${imgs.length} 张图片${avg > 0 ? `（平均压缩 ${avg}%）` : ''}`);
  } finally {
    addedIds.forEach(id => inFlightImgIds.delete(id));
  }
  return true;
}
els.md.addEventListener('paste', async e => {
  const cd = e.clipboardData; const html = cd.getData('text/html'); const text = cd.getData('text/plain');
  const files = [...cd.files].filter(f => f.type.startsWith('image/'));
  if (files.length && (!html || /^\s*(<meta[^>]*>)?\s*<img[^>]*>\s*$/i.test(html.replace(/<\/?(html|body)[^>]*>|<!--.*?-->/gs, '')))) { e.preventDefault(); await insertImageFiles(files); return; }
  if (!html || isIDE(html)) return;
  if (E.looksLikeMarkdown(text) && !/urn:schemas-microsoft-com|docs-internal-guid|<(h[1-6]|table)\b/i.test(html)) return;
  e.preventDefault();
  try {
    const meta = {};
    const md = await htmlToMarkdown(html, meta);
    insertAtCursor(md);
    toast(`✓ 已将富文本转换为 Markdown${meta.mergedTables ? '（表格含合并单元格，已自动展开对齐）' : ''}`);
  } catch (err) { console.error(err); insertAtCursor(text); toast('格式转换失败，已按纯文本粘贴', 'warning'); }
});
els.md.addEventListener('input', schedule);
els.md.addEventListener('keydown', e => { if (e.key === 'Tab') { e.preventDefault(); document.execCommand('insertText', false, '  '); } });

/* ================= files & drag-drop ================= */
async function importFile(file) {
  if (!file) return;
  try {
    let md;
    const meta = {};
    if (/\.docx$/i.test(file.name)) {
      toast('正在加载组件并解析 Word 文档…');
      const mammoth = await loadMammoth();
      const r = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() }, { styleMap: ["p[style-name='Title'] => h1:fresh", "p[style-name='Subtitle'] => h2:fresh", "p[style-name='Quote'] => blockquote:fresh", "r[style-name='Code'] => code"] });
      md = await htmlToMarkdown(r.value, meta);
    } else {
      const text = await file.text();
      md = (/\.html?$/i.test(file.name) || /^\s*<(!doctype|html)/i.test(text)) ? await htmlToMarkdown(text, meta) : text;
    }
    if (els.md.value.trim()) saveToHistory(true);
    els.md.value = md; state.docId = null; render(); saveToHistory(true);
    toast(`✓ 已导入 ${file.name}${meta.mergedTables ? '（表格含合并单元格，已自动展开对齐）' : ''}`);
  } catch (err) { console.error(err); toast(`导入失败：${err.message || err}`, 'error'); }
}
els.file.addEventListener('change', () => { importFile(els.file.files[0]); els.file.value = ''; });
let dragDepth = 0;
window.addEventListener('dragenter', e => { if ([...e.dataTransfer.types].includes('Files')) { dragDepth++; els.drop.hidden = false; } });
window.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; els.drop.hidden = true; } });
window.addEventListener('dragover', e => { if ([...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
window.addEventListener('drop', async e => {
  if (!e.dataTransfer.files.length) return;
  e.preventDefault(); dragDepth = 0; els.drop.hidden = true;
  const files = [...e.dataTransfer.files];
  if (await insertImageFiles(files)) return;
  const f = files.find(f => /\.(md|markdown|mdown|txt|html?|docx)$/i.test(f.name));
  if (f) importFile(f); else toast('支持 .md / .docx / .html 文件和图片（旧版 .doc 请先另存为 .docx）', 'warning');
});

/* ================= scroll sync ================= */
let syncing = null;
const syncScroll = (from, to) => () => {
  if (syncing && syncing !== from) return; syncing = from;
  const r = from.scrollTop / Math.max(1, from.scrollHeight - from.clientHeight);
  to.scrollTop = r * (to.scrollHeight - to.clientHeight);
  clearTimeout(syncScroll.t); syncScroll.t = setTimeout(() => { syncing = null; }, 80);
};
els.md.addEventListener('scroll', syncScroll(els.md, els.phone));
els.phone.addEventListener('scroll', syncScroll(els.phone, els.md));

/* ================= copy to WeChat / X / Export ================= */
async function mapLimit(items, limit, fn) {
  const res = new Array(items.length);
  let idx = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (idx < items.length) {
      const i = idx++;
      res[i] = await fn(items[i], i);
    }
  });
  await Promise.all(workers);
  return res;
}
async function isGif(img) {
  const src = img.getAttribute('src') || '';
  if (/^data:image\/gif/i.test(src) || /\.gif(\?|#|$)/i.test(src)) return true;
  const b = blobCache.get(src); return !!(b && b.type === 'image/gif');
}
async function requestOptionalImgPerms() {
  if (!isExt || !chrome.permissions || !chrome.permissions.request) return;
  const urls = [...els.preview.querySelectorAll('img')]
    .map(img => img.getAttribute('src') || '')
    .filter(u => /^https?:\/\//i.test(u));
  const origins = [...new Set(urls.map(u => {
    try { const p = new URL(u); return `${p.protocol}//${p.hostname}/*`; } catch { return null; }
  }).filter(Boolean))];
  if (!origins.length) return;
  try {
    const has = await chrome.permissions.contains({ origins });
    if (!has) await chrome.permissions.request({ origins });
  } catch {
    // User declined or gesture expired; direct fetch will still be attempted
  }
}
async function toDataUrl(src, timeoutMs = 4000) {
  if (/^data:/i.test(src)) {
    if (!E.isSafeImgUrl(src)) throw new Error('unsafe data url');
    return src;
  }
  let blob = blobCache.get(src);
  if (!blob) {
    if (!/^https?:\/\//i.test(src)) throw new Error('unsupported image url');
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), timeoutMs);
    try {
      const r = await fetch(src, { signal: ctl.signal });
      if (!r.ok) throw new Error(r.status);
      blob = await r.blob();
    } catch (fetchErr) {
      if (isExt && chrome.runtime && chrome.runtime.sendMessage) {
        const bgRes = await chrome.runtime.sendMessage({ type: 'WX_FETCH_IMAGE', url: src }).catch(() => null);
        if (bgRes && bgRes.ok && bgRes.dataUrl && E.isSafeImgUrl(bgRes.dataUrl)) {
          blob = dataUrlToBlob(bgRes.dataUrl);
        } else {
          throw fetchErr;
        }
      } else {
        throw fetchErr;
      }
    } finally {
      clearTimeout(t);
    }
  }
  if (blob.size > 1.5 * 1024 * 1024 && !/gif/.test(blob.type)) blob = await compressImage(new File([blob], 'x', { type: blob.type }));
  return blobToDataUrl(blob);
}
async function embedImagesInHtml(rawHtml, { embedWeb = true, includeGif = true } = {}) {
  const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
  const imgs = [...doc.querySelectorAll('img')];
  let ok = 0, fail = 0, gifs = 0;
  await mapLimit(imgs, 4, async img => {
    if (!includeGif && await isGif(img)) {
      const p = doc.createElement('p');
      p.setAttribute('style', 'background:#fff3cd;border:1px solid #ffc107;border-radius:6px;padding:12px 16px;color:#856404;font-size:14px;text-align:center;margin:16px 0;line-height:1.6;');
      p.textContent = '⚠️ 此处为 GIF 动图，请在公众号编辑器中重新上传。';
      (img.closest('[data-wxfmt="fig"]') || img).replaceWith(p);
      gifs++;
      return;
    }
    const src = img.getAttribute('src') || '';
    if (!embedWeb && /^https?:\/\//i.test(src)) return;
    try { img.setAttribute('src', await toDataUrl(src)); ok++; } catch (e) { fail++; }
  });
  return { html: doc.body.innerHTML, text: doc.body.textContent, ok, fail, gifs, total: imgs.length };
}
async function writeClipboard(html, text) {
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
    return true;
  } catch (e) {
    const box = document.createElement('div'); box.innerHTML = html; box.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.appendChild(box);
    const r = document.createRange(); r.selectNodeContents(box); const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    const ok = document.execCommand('copy'); s.removeAllRanges(); box.remove(); return ok;
  }
}
async function prepareWechatPayload() {
  render();
  await requestOptionalImgPerms();
  await ensureImages(els.md.value);
  render();
  const totalImgs = els.preview.querySelectorAll('img').length;
  if (totalImgs) toast(`正在处理 ${totalImgs} 张图片…`);
  const { html, text, ok, fail, gifs } = await embedImagesInHtml(els.preview.innerHTML, { embedWeb: true, includeGif: state.includeGif });
  const copied = await writeClipboard(html, text);
  if (copied) saveToHistory(true);
  return { copied, html, text, ok, fail, gifs };
}
async function copyWechat() {
  if (!els.md.value.trim()) return toast('没有内容可复制', 'error');
  const { copied, ok, fail, gifs } = await prepareWechatPayload();
  if (!copied) return toast('复制失败，请重试', 'error');
  const extra = [ok && `${ok} 张图片已内嵌`, fail && `${fail} 张保留原链接`, gifs && `${gifs} 张 GIF 已替换为提示`].filter(Boolean).join('，');
  toast(`✓ 已复制到剪贴板${extra ? '（' + extra + '）' : ''}，去公众号编辑器粘贴吧`, fail ? 'warning' : '');
}
async function fillWechatMp() {
  if (!els.md.value.trim()) return toast('没有内容可填入', 'error');
  const { copied, html, text, fail } = await prepareWechatPayload();
  if (!isExt || !chrome.runtime || !chrome.runtime.sendMessage) {
    return toast(copied ? '✓ 已复制到剪贴板，去公众号编辑器粘贴吧' : '复制失败，请重试', copied ? '' : 'error');
  }
  const res = await chrome.runtime.sendMessage({ type: 'WX_FILL_MP', html, text }).catch(() => null);
  if (res && res.ok) {
    toast(`✓ 已填入公众号编辑器${fail ? `（${fail} 张外链图保留原链接）` : ''}`, fail ? 'warning' : '');
  } else {
    toast((res && res.reason) || (copied ? '已复制到剪贴板，请切到公众号正文按 Cmd/Ctrl+V 粘贴' : '填入失败，请重试'), copied ? 'warning' : 'error');
  }
}
function toXHtml() {
  const doc = E.sanitize(resolveImgs(E.mdToHtml(els.md.value, settings())));
  const D = doc, swap = (el, tag) => { const n = D.createElement(tag); n.innerHTML = el.innerHTML; el.replaceWith(n); return n; };
  D.querySelectorAll('h1').forEach(h => swap(h, 'h2'));
  D.querySelectorAll('h4,h5,h6').forEach(h => swap(h, 'h3'));
  D.querySelectorAll('pre').forEach(pre => { const bq = D.createElement('blockquote'); pre.textContent.split('\n').forEach((l, i) => { if (i) bq.appendChild(D.createElement('br')); bq.appendChild(D.createTextNode(l || '\u00a0')); }); pre.replaceWith(bq); });
  D.querySelectorAll('table').forEach(t => { const bq = D.createElement('blockquote'); [...t.querySelectorAll('tr')].forEach((tr, i) => { if (i) bq.appendChild(D.createElement('br')); bq.appendChild(D.createTextNode('| ' + [...tr.children].map(c => c.textContent.trim()).join(' | ') + ' |')); }); t.replaceWith(bq); });
  D.querySelectorAll('img').forEach(img => { const t = D.createTextNode(`[${img.getAttribute('alt') || '图片'}]`); img.replaceWith(t); });
  D.querySelectorAll('p').forEach(p => { p.innerHTML = p.innerHTML.replace(/\u200B/g, ''); });
  D.querySelectorAll('hr').forEach(hr => { const p = D.createElement('p'); p.textContent = '———'; hr.replaceWith(p); });
  const ALLOWED = new Set(['H2', 'H3', 'P', 'STRONG', 'EM', 'S', 'A', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'BR']);
  [...D.body.querySelectorAll('*')].reverse().forEach(n => {
    const href = n.tagName === 'A' ? n.getAttribute('href') : null;
    [...n.attributes].forEach(a => n.removeAttribute(a.name)); if (href) n.setAttribute('href', href);
    if (!ALLOWED.has(n.tagName)) n.replaceWith(...n.childNodes);
  });
  return D.body.innerHTML;
}
async function copyX() {
  if (!els.md.value.trim()) return toast('没有内容可复制', 'error');
  const html = toXHtml(); const tmp = document.createElement('div'); tmp.innerHTML = html;
  const ok = await writeClipboard(html, tmp.innerText);
  if (ok) saveToHistory(true);
  toast(ok ? '✓ 已复制为 X Articles 格式（图片需在 X 中单独插入）' : '复制失败，请重试', ok ? '' : 'error');
}
$('#copy').addEventListener('click', copyWechat);
if (els.fillMpBtn) els.fillMpBtn.addEventListener('click', fillWechatMp);
$('#copyX').addEventListener('click', copyX);
$('#export').addEventListener('click', async () => {
  if (!els.md.value.trim()) return toast('没有内容可导出', 'error');
  await ensureImages(els.md.value);
  render();
  const { html } = await embedImagesInHtml(els.preview.innerHTML, { embedWeb: false, includeGif: true });
  const title = extractTitle(els.md.value);
  const doc = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head><body style="margin:0;background:#f5f5f5"><div style="max-width:677px;margin:0 auto;padding:24px 16px;background:#fff">${html}</div></body></html>`;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([doc], { type: 'text/html' }));
  a.download = sanitizeFilename(title) + '.html'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
});
document.addEventListener('keydown', e => {
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.shiftKey && e.key.toLowerCase() === 'c') { e.preventDefault(); copyWechat(); }
  else if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); saveToHistory(false); }
  else if (e.key === 'Escape') { setPop(els.styleBtn, els.stylePop, false); setPop(els.optBtn, els.optPop, false); setDrawer(false); }
});

const DEMO = `# 公众号排版器

把写好的 **Markdown**，或者从飞书、Notion、Word 复制的内容粘贴进来，右侧实时预览。选一个样式，点「复制到公众号」，再粘贴进公众号后台就完成了。

## 能做什么

- **29 种样式**：1 套专属研究模板 + 20 种精选样式 + 8 种可调配色样式，常用的可以收藏 ⭐
- **智能粘贴**：飞书、Notion、Word、Google 文档的富文本，粘贴时自动转成 Markdown
- **图片**：截图直接粘贴、图片直接拖入，自动压缩并保存在浏览器里
- **多图网格**：连续多张图片自动排成两到三列
- **历史记录**：最近 20 篇文章保存在本地，随时继续编辑

> 公众号正文不支持外链点击，开启「链接转脚注」后，[链接](https://github.com/alchaincyf/huasheng_editor) 会整理到文末。

### 代码块

\`\`\`javascript
function greet(name) {
  return \`你好，\${name}！\`;
}
\`\`\`

### 表格

| 功能 | 说明 |
| --- | --- |
| 复制到公众号 | 样式全部内联，图片自动内嵌 |
| 复制到 X | 转换为 X Articles 支持的格式 |

---

**开始写作吧！**`;

/* ================= Chrome Extension bridge ================= */
let lastImportedTs = 0;
async function consumeSelectionPayload(payload) {
  if (!payload || (!payload.html && !payload.text)) return;
  if (payload.ts && payload.ts <= lastImportedTs) return;
  lastImportedTs = payload.ts || Date.now();
  if (hasChrome) chrome.storage.local.remove('wxPendingImport').catch(() => {});
  try {
    const meta = {};
    let md = payload.html ? await htmlToMarkdown(payload.html, meta) : '';
    if (!md.trim() && payload.text) md = String(payload.text).trim();
    if (!md.trim()) return;
    if (payload.url && /^https?:\/\//i.test(payload.url)) {
      const srcTitle = (payload.title || payload.url).replace(/[\[\]]/g, '').trim();
      md += `\n\n> 来源：[${srcTitle}](${payload.url})`;
    }
    if (els.md.value.trim()) saveToHistory(true);
    els.md.value = md;
    state.docId = null;
    render();
    saveToHistory(true);
    if (window.innerWidth <= 960) setMobileView('preview');
    toast(`✓ 已导入网页选中内容${meta.mergedTables ? '（含合并单元格，已自动展开）' : ''}`);
  } catch (err) {
    console.error(err);
    toast('导入选中内容失败', 'error');
  }
}

function setupExtensionBridge() {
  if (!isExt) return;
  const isFullTab = new URLSearchParams(location.search).get('view') === 'tab';
  if (els.openTabBtn && !isFullTab) {
    els.openTabBtn.hidden = false;
    els.openTabBtn.addEventListener('click', () => {
      chrome.tabs.create({ url: chrome.runtime.getURL('index.html?view=tab') });
    });
  }
  const syncMpState = () => {
    chrome.runtime.sendMessage({ type: 'WX_CHECK_ACTIVE_TAB' })
      .then(res => { if (els.fillMpBtn) els.fillMpBtn.hidden = !(res && res.hasMpTab); })
      .catch(() => {});
  };
  syncMpState();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncMpState(); });

  chrome.runtime.onMessage.addListener(msg => {
    if (!msg || typeof msg !== 'object') return;
    if (msg.type === 'WX_ACTIVE_MP_STATE' && els.fillMpBtn) {
      els.fillMpBtn.hidden = !msg.hasMpTab;
    } else if (msg.type === 'WX_IMPORT_SELECTION') {
      consumeSelectionPayload(msg.payload);
    }
  });

  if (hasChrome) {
    chrome.storage.local.get('wxPendingImport')
      .then(r => { if (r && r.wxPendingImport) consumeSelectionPayload(r.wxPendingImport); })
      .catch(() => {});
  }
}

/* ================= init ================= */
function init() {
  Object.assign(state, read(LS.state, {}));
  if (!state.fs16) { if (state.fontSize === '15') state.fontSize = '16'; state.fs16 = true; }
  if (!state.wd29) { if (state.theme === 'wechat-default') state.color = '#07c160'; state.wd29 = true; }
  const boot = () => {
    if (!E.THEMES[state.theme]) state.theme = 'wechat-default';
    els.md.value = state.md == null ? DEMO : state.md;
    els.fontSize.value = state.fontSize; els.includeGif.checked = !!state.includeGif;
    OPT_KEYS.forEach(k => { els[k].checked = !!state[k]; });
    applyPreviewWidth(state.previewPreset || 'std', state.previewWidth, false);
    setTheme(state.theme, true);
    render();
    setupExtensionBridge();
    setTimeout(() => { gcImages().catch(() => {}); }, 3000);
  };
  if (hasChrome) chrome.storage.local.get('wxSettings').then(r => { if (r.wxSettings) Object.assign(state, r.wxSettings); boot(); }).catch(boot); else boot();
}
init();
})();
