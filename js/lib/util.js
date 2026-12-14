/*
 * util.js — small, dependency-free helpers shared by the app and the tests.
 *
 * Every file under js/lib is a classic script that attaches itself to the PV
 * namespace. That keeps the "open index.html and it works" promise (ES modules
 * do not load from file:// in Chrome) and lets Node's built-in test runner
 * require() the same files.
 */
(function (root) {
  'use strict';
  const PV = (root.PV = root.PV || {});

  const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  function escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ESCAPES[c]);
  }

  /** Markup that has already been escaped (or built by html``) and must not be escaped again. */
  class SafeHtml {
    constructor(value) {
      this.value = value;
    }
    toString() {
      return this.value;
    }
  }

  function raw(value) {
    return new SafeHtml(String(value));
  }

  function renderValue(value) {
    if (value == null || value === false || value === true) return '';
    if (value instanceof SafeHtml) return value.value;
    if (Array.isArray(value)) return value.map(renderValue).join('');
    return escapeHtml(value);
  }

  /**
   * Tagged template that escapes every interpolated value unless it is itself
   * the result of html`` or raw(). Always quote attributes: html`<a title="${x}">`.
   */
  function html(strings, ...values) {
    let out = strings[0];
    for (let i = 0; i < values.length; i++) out += renderValue(values[i]) + strings[i + 1];
    return new SafeHtml(out);
  }

  function uid() {
    const c = root.crypto;
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
    return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  function debounce(fn, ms) {
    let t;
    const wrapped = (...args) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...args), ms);
    };
    wrapped.cancel = () => clearTimeout(t);
    return wrapped;
  }

  function plural(n, one, many) {
    return n + ' ' + (n === 1 ? one : many || one + 's');
  }

  function isIsoDate(value) {
    return typeof value === 'string' && value.length >= 10 && !Number.isNaN(Date.parse(value));
  }

  /** "just now", "5 min ago", "3 days ago", or a short date for anything older than ~a month. */
  function timeAgo(iso, now) {
    const then = Date.parse(iso);
    if (Number.isNaN(then)) return '';
    const current = now == null ? Date.now() : typeof now === 'number' ? now : Date.parse(now);
    const sec = Math.round((current - then) / 1000);
    if (sec < 45) return 'just now';
    const min = Math.round(sec / 60);
    if (min < 60) return min + ' min ago';
    const hr = Math.round(min / 60);
    if (hr < 24) return hr + (hr === 1 ? ' hour ago' : ' hours ago');
    const day = Math.round(hr / 24);
    if (day < 31) return day + (day === 1 ? ' day ago' : ' days ago');
    return formatDate(iso);
  }

  function formatDate(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  }

  function formatDateTime(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  }

  function formatNumber(n) {
    return new Intl.NumberFormat('en-US').format(n);
  }

  PV.util = { escapeHtml, html, raw, SafeHtml, uid, clamp, debounce, plural, isIsoDate, timeAgo, formatDate, formatDateTime, formatNumber };
})(globalThis);
