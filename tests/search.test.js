'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { search, data } = require('./load.js');

const make = (over, i) =>
  data.normalizePrompt({ id: 'p' + i, title: 'Title ' + i, content: 'Body text ' + i, model: 'gpt-4o', ...over }, Date.parse('2026-01-01T00:00:00Z'));

const lib = [
  make({ title: 'SQL optimiser', content: 'Tune the query {{q}}', tags: ['data', 'code'], rating: 5, favorite: true, updatedAt: '2026-03-01T00:00:00Z', createdAt: '2026-01-01T00:00:00Z' }, 1),
  make({ title: 'Haiku writer', content: 'Write a haiku', tags: ['writing'], model: 'claude-sonnet-5-5', rating: 2, updatedAt: '2026-04-01T00:00:00Z', createdAt: '2026-02-01T00:00:00Z' }, 2),
  make({ title: 'Code review', content: 'Review this', tags: ['code'], model: 'claude-sonnet-5-5', notes: [{ text: 'great for Flask apps' }], uses: 3, updatedAt: '2026-02-01T00:00:00Z', createdAt: '2026-03-01T00:00:00Z' }, 3),
];

const titles = (list) => list.map((p) => p.title);
const pick = (query, extra) => titles(search.selectPrompts(lib, { filter: { type: 'all' }, query, sort: 'title', ...extra }));

test('plain words must all match, across title, content, model, tags and notes', () => {
  assert.deepEqual(pick('haiku'), ['Haiku writer']);
  assert.deepEqual(pick('flask'), ['Code review']);
  assert.deepEqual(pick('sonnet review'), ['Code review']);
  assert.deepEqual(pick('nothing matches this'), []);
  assert.equal(pick('').length, 3);
});

test('operators: tag, model, rating, is:', () => {
  assert.deepEqual(pick('tag:code'), ['Code review', 'SQL optimiser']);
  assert.deepEqual(pick('tag:#code tag:data'), ['SQL optimiser']);
  assert.deepEqual(pick('model:sonnet'), ['Code review', 'Haiku writer']);
  assert.deepEqual(pick('rating:>=4'), ['SQL optimiser']);
  assert.deepEqual(pick('rating:<3 rating:2'), ['Haiku writer']);
  assert.deepEqual(pick('rating:none'), ['Code review']);
  assert.deepEqual(pick('is:favorite'), ['SQL optimiser']);
  assert.deepEqual(pick('is:template'), ['SQL optimiser']);
  assert.deepEqual(pick('is:unrated'), ['Code review']);
});

test('quoted phrases match as a unit and unknown prefixes stay as text', () => {
  assert.deepEqual(pick('"write a haiku"'), ['Haiku writer']);
  assert.deepEqual(pick('"writer haiku"'), []);
  const q = search.parseQuery('meet at 10:30 foo:bar');
  assert.deepEqual(q.terms, ['meet', 'at', '10:30', 'foo:bar']);
});

test('sorting', () => {
  assert.deepEqual(titles(search.selectPrompts(lib, { filter: { type: 'all' }, query: '', sort: 'updated' })), ['Haiku writer', 'SQL optimiser', 'Code review']);
  assert.deepEqual(titles(search.selectPrompts(lib, { filter: { type: 'all' }, query: '', sort: 'created' })), ['Code review', 'Haiku writer', 'SQL optimiser']);
  assert.deepEqual(titles(search.selectPrompts(lib, { filter: { type: 'all' }, query: '', sort: 'rating' })), ['SQL optimiser', 'Haiku writer', 'Code review']);
  assert.deepEqual(titles(search.selectPrompts(lib, { filter: { type: 'all' }, query: '', sort: 'used' }))[0], 'Code review');
});

test('sidebar filters', () => {
  const sel = (filter) => titles(search.selectPrompts(lib, { filter, query: '', sort: 'title' }));
  assert.deepEqual(sel({ type: 'favorites' }), ['SQL optimiser']);
  assert.deepEqual(sel({ type: 'model', value: 'claude-sonnet-5-5' }), ['Code review', 'Haiku writer']);
  assert.deepEqual(sel({ type: 'tag', value: 'writing' }), ['Haiku writer']);
  assert.equal(sel({ type: 'recent' }).length, 3);
});

test('recent keeps only the most recently touched prompts', () => {
  const many = Array.from({ length: 12 }, (_, i) => make({ updatedAt: new Date(Date.UTC(2026, 0, 1 + i)).toISOString(), createdAt: '2026-01-01T00:00:00Z' }, i));
  const ids = search.recentIds(many);
  assert.equal(ids.size, search.RECENT_LIMIT);
  assert.ok(ids.has('p11') && !ids.has('p0'));
});

test('highlight escapes first and marks matches case-insensitively', () => {
  assert.equal(String(search.highlight('<b>Haiku</b> & more', ['haiku'])), '&lt;b&gt;<mark>Haiku</mark>&lt;/b&gt; &amp; more');
  assert.equal(String(search.highlight('a.b', ['.'])), 'a<mark>.</mark>b');
  assert.equal(String(search.highlight('plain <x>', [])), 'plain &lt;x&gt;');
});
