'use strict';

const MENU_ID = 'md2wechat-import-selection';

function setupExtension() {
  if (chrome.sidePanel && chrome.sidePanel.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  }
  if (chrome.contextMenus) {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: MENU_ID,
        title: '发送到公众号排版器',
        contexts: ['selection']
      }, () => { void chrome.runtime.lastError; });
    });
  }
}

chrome.runtime.onInstalled.addListener(setupExtension);
chrome.runtime.onStartup.addListener(setupExtension);

function extractSelectionInPage() {
  const sel = window.getSelection();
  if (!sel || !sel.rangeCount || sel.isCollapsed) {
    return { html: '', text: '' };
  }
  const wrap = document.createElement('div');
  for (let i = 0; i < sel.rangeCount; i++) {
    wrap.appendChild(sel.getRangeAt(i).cloneContents());
  }
  wrap.querySelectorAll('a[href]').forEach(a => {
    try { a.setAttribute('href', new URL(a.getAttribute('href'), location.href).href); } catch {}
  });
  wrap.querySelectorAll('img[src]').forEach(img => {
    try { img.setAttribute('src', new URL(img.getAttribute('src'), location.href).href); } catch {}
  });
  return {
    html: wrap.innerHTML,
    text: sel.toString(),
    title: document.title || '',
    url: location.href || ''
  };
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== MENU_ID) return;
  if (chrome.sidePanel && chrome.sidePanel.open && tab && tab.id) {
    chrome.sidePanel.open({ tabId: tab.id }).catch(() => {});
  }
  (async () => {
    let extracted = { html: '', text: info.selectionText || '', title: '', url: info.pageUrl || '' };
    if (tab && tab.id) {
      try {
        const res = await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          func: extractSelectionInPage
        });
        if (res && res[0] && res[0].result && (res[0].result.html || res[0].result.text)) {
          extracted = res[0].result;
        }
      } catch {
        // Restricted page or frame; fall back to plain selectionText
      }
    }
    if (!extracted.html && !extracted.text) return;
    const payload = { ...extracted, ts: Date.now() };
    await chrome.storage.local.set({ wxPendingImport: payload }).catch(() => {});
    chrome.runtime.sendMessage({ type: 'WX_IMPORT_SELECTION', payload }).catch(() => {});
  })();
});

async function findTargetMpTab() {
  const activeTabs = await chrome.tabs.query({ active: true, lastFocusedWindow: true }).catch(() => []);
  const direct = activeTabs.find(t => /^https:\/\/mp\.weixin\.qq\.com\//i.test(t.url || ''));
  if (direct) return direct;
  const allMp = await chrome.tabs.query({ url: 'https://mp.weixin.qq.com/*' }).catch(() => []);
  return allMp.find(t => t.active) || allMp[0] || null;
}

async function broadcastMpState() {
  const mpTab = await findTargetMpTab();
  chrome.runtime.sendMessage({
    type: 'WX_ACTIVE_MP_STATE',
    hasMpTab: !!mpTab,
    tabId: mpTab ? mpTab.id : null
  }).catch(() => {});
}

chrome.tabs.onActivated.addListener(() => { broadcastMpState(); });
chrome.tabs.onUpdated.addListener((_id, changeInfo) => {
  if (changeInfo.status === 'complete' || changeInfo.url) broadcastMpState();
});
chrome.tabs.onRemoved.addListener(() => { broadcastMpState(); });

function arrayBufferToBase64(buf) {
  const bytes = new Uint8Array(buf);
  const chunk = 0x8000;
  const parts = [];
  for (let i = 0; i < bytes.length; i += chunk) {
    parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + chunk)));
  }
  return btoa(parts.join(''));
}

async function fetchImageAsDataUrl(url, timeoutMs = 5000) {
  if (!/^https?:\/\//i.test(String(url || ''))) {
    throw new Error('Unsupported URL scheme');
  }
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const resp = await fetch(url, { signal: ctl.signal, credentials: 'omit' });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const mime = (resp.headers.get('content-type') || 'image/png').split(';')[0].trim();
    if (!mime.startsWith('image/')) throw new Error(`Non-image content-type: ${mime}`);
    const b64 = arrayBufferToBase64(await resp.arrayBuffer());
    return `data:${mime};base64,${b64}`;
  } finally {
    clearTimeout(timer);
  }
}

async function sendPasteToMpTab(tabId, html, text) {
  try {
    return await chrome.tabs.sendMessage(tabId, { type: 'WX_PASTE_HTML', html, text });
  } catch {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content-mp.js'] });
    return await chrome.tabs.sendMessage(tabId, { type: 'WX_PASTE_HTML', html, text });
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return false;

  if (msg.type === 'WX_CHECK_ACTIVE_TAB') {
    findTargetMpTab()
      .then(mpTab => sendResponse({ ok: true, hasMpTab: !!mpTab, tabId: mpTab ? mpTab.id : null }))
      .catch(() => sendResponse({ ok: false, hasMpTab: false }));
    return true;
  }

  if (msg.type === 'WX_FILL_MP') {
    (async () => {
      const mpTab = await findTargetMpTab();
      if (!mpTab || !mpTab.id) {
        sendResponse({ ok: false, reason: '未找到已打开的微信公众号后台标签页（mp.weixin.qq.com）' });
        return;
      }
      try {
        const res = await sendPasteToMpTab(mpTab.id, msg.html || '', msg.text || '');
        if (res && res.ok) {
          await chrome.tabs.update(mpTab.id, { active: true }).catch(() => {});
        }
        sendResponse(res || { ok: false, reason: '公众号页面未响应' });
      } catch (err) {
        sendResponse({ ok: false, reason: err && err.message ? err.message : '注入失败' });
      }
    })();
    return true;
  }

  if (msg.type === 'WX_FETCH_IMAGE') {
    fetchImageAsDataUrl(msg.url)
      .then(dataUrl => sendResponse({ ok: true, dataUrl }))
      .catch(err => sendResponse({ ok: false, error: err && err.message ? err.message : 'fetch failed' }));
    return true;
  }

  return false;
});
