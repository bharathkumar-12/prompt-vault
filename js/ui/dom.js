/*
 * dom.js — browser-only helpers: icons, clipboard, downloads, dialogs, toasts
 * and screen-reader announcements.
 */
(function (root) {
  'use strict';
  const PV = (root.PV = root.PV || {});
  const { html } = PV.util;

  const $ = (selector, ctx) => (ctx || document).querySelector(selector);
  const $$ = (selector, ctx) => Array.from((ctx || document).querySelectorAll(selector));

  /** Inline SVG icon from the sprite in index.html. */
  function icon(name, cls) {
    return html`<svg class="icon ${cls || ''}" aria-hidden="true" focusable="false"><use href="#i-${name}"></use></svg>`;
  }

  /** Put focus back on the element carrying data-key="key" (elements are rebuilt on every render). */
  function focusKey(container, key) {
    if (!key) return false;
    const el = $$('[data-key]', container).find((n) => n.dataset.key === key);
    if (el && !el.disabled) {
      el.focus({ preventScroll: true });
      return true;
    }
    return false;
  }

  function activeKey(container) {
    const a = document.activeElement;
    return a && container.contains(a) && a.dataset ? a.dataset.key || null : null;
  }

  async function copyText(text) {
    try {
      if (root.navigator && navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      /* fall through to the legacy path */
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    ta.remove();
    return ok;
  }

  function download(filename, text, type) {
    const blob = new Blob([text], { type: type || 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** Tell assistive tech something happened. Uses the open dialog's live region when there is one, because a modal dialog hides the rest of the page. */
  function announce(message) {
    const target = $('dialog[open] .live') || $('#live');
    if (!target) return;
    target.textContent = '';
    setTimeout(() => {
      target.textContent = message;
    }, 30);
  }

  // ── Dialogs ──────────────────────────────────────────────────────────────

  /**
   * Wire a <dialog>: restore focus on close, close on backdrop click, and let
   * `guard()` veto Escape / backdrop dismissal (used for unsaved edits).
   */
  function setupDialog(dialog, guard) {
    dialog.addEventListener('cancel', (e) => {
      if (guard && guard() === false) e.preventDefault();
    });
    dialog.addEventListener('mousedown', (e) => {
      dialog._downOnBackdrop = e.target === dialog;
    });
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog && dialog._downOnBackdrop) {
        if (!guard || guard() !== false) dialog.close();
      }
    });
    dialog.addEventListener('close', () => {
      const el = dialog._opener;
      const key = dialog._openerKey;
      dialog._opener = dialog._openerKey = null;
      if (dialog._skipRestore) {
        dialog._skipRestore = false;
        return;
      }
      if (el && document.contains(el) && !el.disabled) el.focus({ preventScroll: true });
      else if (!focusKey(document, key)) {
        const main = $('#main');
        if (main) main.focus({ preventScroll: true });
      }
    });
  }

  function openDialog(dialog) {
    if (dialog.open) return;
    const a = document.activeElement;
    dialog._opener = a && a !== document.body ? a : null;
    dialog._openerKey = a && a.dataset ? a.dataset.key || null : null;
    dialog.showModal();
  }

  /** Close without moving focus (the caller is about to open another dialog or focus something itself). */
  function closeDialogQuietly(dialog) {
    if (!dialog.open) return;
    dialog._skipRestore = true;
    dialog.close();
  }

  // ── Toasts ───────────────────────────────────────────────────────────────

  function toast(message, options) {
    const opts = options || {};
    const host = $('#toasts');
    if (!host) return;
    const el = document.createElement('div');
    el.className = 'toast' + (opts.tone ? ' toast-' + opts.tone : '');
    el.innerHTML = String(html`
      <span class="toast-icon">${icon(opts.tone === 'error' ? 'alert' : 'check-circle')}</span>
      <p class="toast-text">${message}</p>
      ${opts.action ? html`<button type="button" class="toast-action">${opts.action}</button>` : ''}
      <button type="button" class="toast-close" aria-label="Dismiss notification">${icon('x')}</button>`);
    host.appendChild(el);
    while (host.children.length > 3) host.firstElementChild.remove();

    let timer;
    const remove = () => {
      clearTimeout(timer);
      el.remove();
    };
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(remove, opts.timeout == null ? 6000 : opts.timeout);
    };
    el.addEventListener('mouseenter', () => clearTimeout(timer));
    el.addEventListener('mouseleave', arm);
    el.addEventListener('focusin', () => clearTimeout(timer));
    el.addEventListener('focusout', arm);
    el.querySelector('.toast-close').addEventListener('click', remove);
    const actionBtn = el.querySelector('.toast-action');
    if (actionBtn) {
      actionBtn.addEventListener('click', () => {
        remove();
        if (opts.onAction) opts.onAction();
      });
    }
    arm();
    announce(message);
    return remove;
  }

  PV.ui = Object.assign(PV.ui || {}, { $, $$, icon, focusKey, activeKey, copyText, download, announce, setupDialog, openDialog, closeDialogQuietly, toast });
})(globalThis);
