(() => {
  'use strict';
  if (window.__md2wechatMpLoaded) return;
  window.__md2wechatMpLoaded = true;

  function isVisible(el) {
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 40 && rect.height > 40;
  }

  function findWechatEditor() {
    // 1. Modern WeChat Official Account ProseMirror / mock-iframe editor
    const selectors = [
      '.ProseMirror[contenteditable="true"]',
      '.mock-iframe-body [contenteditable="true"]',
      '#js_editor [contenteditable="true"]',
      '.edui-body-container[contenteditable="true"]'
    ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (isVisible(el)) return { doc: document, win: window, el };
    }

    // 2. Legacy UEditor iframe (#ueditor_0 / #edui1_iframeholder iframe)
    const iframes = document.querySelectorAll('#ueditor_0, #edui1_iframeholder iframe, iframe.edui-body-iframe');
    for (const ifr of iframes) {
      try {
        const doc = ifr.contentDocument;
        const win = ifr.contentWindow;
        if (doc && doc.body && doc.body.isContentEditable && isVisible(ifr)) {
          return { doc, win, el: doc.body };
        }
      } catch {
        // Cross-origin iframe, ignore
      }
    }

    // 3. Fallback: largest visible contenteditable area excluding title/author/summary inputs
    const candidates = [...document.querySelectorAll('[contenteditable="true"]')].filter(el => {
      const meta = `${el.id || ''} ${el.className || ''} ${el.getAttribute('placeholder') || ''}`.toLowerCase();
      if (/title|author|digest|summary|标题|作者|摘要/.test(meta)) return false;
      return isVisible(el);
    });
    if (candidates.length) {
      candidates.sort((a, b) => {
        const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
        return (rb.width * rb.height) - (ra.width * ra.height);
      });
      return { doc: document, win: window, el: candidates[0] };
    }
    return null;
  }

  function ensureCaretInEditor(doc, win, el) {
    el.focus();
    const sel = win.getSelection ? win.getSelection() : doc.getSelection();
    if (!sel) return;
    if (sel.rangeCount > 0 && el.contains(sel.anchorNode)) return;
    const range = doc.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  function injectHtml(html, text) {
    const target = findWechatEditor();
    if (!target) {
      return {
        ok: false,
        reason: '未检测到公众号图文正文编辑区，请先打开新建/编辑图文页面（已复制到剪贴板，可直接按 Cmd/Ctrl+V 粘贴）'
      };
    }
    const { doc, win, el } = target;
    ensureCaretInEditor(doc, win, el);

    try {
      const dt = new DataTransfer();
      dt.setData('text/html', html);
      dt.setData('text/plain', text || '');
      const evt = new ClipboardEvent('paste', {
        clipboardData: dt,
        bubbles: true,
        cancelable: true
      });
      el.dispatchEvent(evt);
      if (evt.defaultPrevented) {
        return { ok: true, mode: 'paste-event' };
      }
    } catch {
      // Fall through to execCommand
    }

    try {
      const inserted = doc.execCommand('insertHTML', false, html);
      if (inserted) return { ok: true, mode: 'exec-command' };
    } catch {
      // Ignore
    }

    return {
      ok: false,
      reason: '微信编辑器拦截了自动填入（内容已复制到剪贴板，请直接在正文区按 Cmd/Ctrl+V 粘贴）'
    };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.type !== 'WX_PASTE_HTML') return false;
    sendResponse(injectHtml(msg.html || '', msg.text || ''));
    return false;
  });
})();
