/*
 * storage.js — a thin, failure-tolerant wrapper around localStorage.
 *
 * Private windows, blocked cookies and full quotas all make localStorage throw.
 * Instead of crashing, the store falls back to memory and reports `persistent:
 * false` so the UI can tell people their changes will not survive a reload.
 */
(function (root) {
  'use strict';
  const PV = (root.PV = root.PV || {});

  const PREFIX = 'prompt-vault:v2:';
  const LEGACY_KEY = 'prompts';

  function probe(backend) {
    try {
      const k = PREFIX + 'probe';
      backend.setItem(k, '1');
      backend.removeItem(k);
      return true;
    } catch {
      return false;
    }
  }

  function memoryBackend() {
    const map = new Map();
    return {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => void map.set(k, String(v)),
      removeItem: (k) => void map.delete(k),
    };
  }

  function createStore(backend) {
    let real = backend;
    if (real === undefined) {
      try {
        real = root.localStorage;
      } catch {
        real = null;
      }
    }
    const persistent = !!real && probe(real);
    const mem = memoryBackend();
    const area = persistent ? real : mem;

    return {
      persistent,
      /** Parsed JSON, or `fallback` when the key is missing or unreadable. */
      get(key, fallback) {
        const rawValue = this.getRaw(key);
        if (rawValue == null) return fallback;
        try {
          return JSON.parse(rawValue);
        } catch {
          return fallback;
        }
      },
      getRaw(key) {
        try {
          return area.getItem(PREFIX + key);
        } catch {
          return null;
        }
      },
      set(key, value) {
        try {
          area.setItem(PREFIX + key, JSON.stringify(value));
          return { ok: true };
        } catch (e) {
          return { ok: false, error: e && e.name === 'QuotaExceededError' ? 'quota' : 'blocked' };
        }
      },
      setRaw(key, rawValue) {
        try {
          area.setItem(PREFIX + key, rawValue);
          return { ok: true };
        } catch {
          return { ok: false, error: 'blocked' };
        }
      },
      remove(key) {
        try {
          area.removeItem(PREFIX + key);
        } catch {
          /* nothing to do */
        }
      },
      /** The original app stored a bare array under the key "prompts". Read-only: never written to. */
      readLegacy() {
        try {
          const rawValue = area.getItem(LEGACY_KEY);
          return rawValue ? JSON.parse(rawValue) : null;
        } catch {
          return null;
        }
      },
    };
  }

  PV.storage = { createStore, PREFIX, LEGACY_KEY };
})(globalThis);
