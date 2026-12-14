'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { storage } = require('./load.js');

function fakeBackend({ failWrites = false, quota = false } = {}) {
  const map = new Map();
  return {
    map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem(k, v) {
      if (failWrites) throw Object.assign(new Error('no'), { name: quota ? 'QuotaExceededError' : 'SecurityError' });
      map.set(k, String(v));
    },
    removeItem: (k) => map.delete(k),
  };
}

test('namespaced get / set / remove', () => {
  const b = fakeBackend();
  const s = storage.createStore(b);
  assert.equal(s.persistent, true);
  assert.deepEqual(s.set('library', [1]), { ok: true });
  assert.ok(b.map.has('prompt-vault:v2:library'));
  assert.deepEqual(s.get('library', null), [1]);
  s.remove('library');
  assert.equal(s.get('library', 'fallback'), 'fallback');
});

test('corrupt JSON falls back instead of throwing, and the raw text stays readable', () => {
  const b = fakeBackend();
  b.map.set('prompt-vault:v2:library', '{broken');
  const s = storage.createStore(b);
  assert.equal(s.get('library', 'fallback'), 'fallback');
  assert.equal(s.getRaw('library'), '{broken');
});

test('blocked storage degrades to memory and says so', () => {
  const s = storage.createStore(fakeBackend({ failWrites: true }));
  assert.equal(s.persistent, false);
  assert.deepEqual(s.set('k', 1), { ok: true });
  assert.equal(s.get('k', null), 1);
});

test('quota errors are reported to the caller', () => {
  const b = fakeBackend();
  const s = storage.createStore(b);
  b.setItem = () => {
    throw Object.assign(new Error('full'), { name: 'QuotaExceededError' });
  };
  assert.deepEqual(s.set('k', 1), { ok: false, error: 'quota' });
});

test('legacy key is readable but never written', () => {
  const b = fakeBackend();
  b.map.set('prompts', JSON.stringify([{ id: 1 }]));
  const s = storage.createStore(b);
  assert.deepEqual(s.readLegacy(), [{ id: 1 }]);
  b.map.set('prompts', 'not json');
  assert.equal(s.readLegacy(), null);
});
