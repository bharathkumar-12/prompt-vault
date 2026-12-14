'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { data, samples, template } = require('./load.js');

const T0 = Date.parse('2026-05-01T10:00:00Z');
const mk = (over) => data.createPrompt({ title: 'T', content: 'Hello {{name}}', model: 'gpt-4o', tags: ['a'], ...over }, T0);

test('normalizePrompt rejects entries without a title or text, and coerces odd types', () => {
  assert.equal(data.normalizePrompt(null), null);
  assert.equal(data.normalizePrompt({ title: 'x' }), null);
  assert.equal(data.normalizePrompt({ title: '', content: 'x' }), null);
  const p = data.normalizePrompt({ id: 7, title: ' A ', content: ' B\r\nC ', rating: '9', favorite: 'yes', tags: 'One Two, #three, <script>', notes: 'nope', uses: -3 }, T0);
  assert.equal(p.id, '7');
  assert.equal(p.title, 'A');
  assert.equal(p.content, 'B\nC');
  assert.equal(p.rating, 5);
  assert.equal(p.favorite, false);
  assert.deepEqual(p.tags, ['one-two', 'three', 'script']);
  assert.deepEqual(p.notes, []);
  assert.equal(p.uses, 0);
  assert.equal(p.model, data.DEFAULT_MODEL);
});

test('normalizePrompt enforces limits and keeps updatedAt >= createdAt', () => {
  const p = data.normalizePrompt({ title: 'x'.repeat(500), content: 'y'.repeat(30000), model: 'm'.repeat(300), tags: Array.from({ length: 20 }, (_, i) => 't' + i), createdAt: '2026-02-01T00:00:00Z', updatedAt: '2025-01-01T00:00:00Z' }, T0);
  assert.equal(p.title.length, data.LIMITS.title);
  assert.equal(p.content.length, data.LIMITS.content);
  assert.equal(p.model.length, data.LIMITS.model);
  assert.equal(p.tags.length, data.LIMITS.tags);
  assert.equal(p.updatedAt, p.createdAt);
});

test('legacy v1 prompts migrate: numeric ids, metadata block, numeric note timestamps', () => {
  const legacy = [{
    id: 1700000002000, title: 'Code Review', content: 'Review {{code}}', rating: 5,
    notes: [{ id: 1700000002100, text: 'Reliable', createdAt: 1700000002100 }],
    metadata: { model: 'claude-sonnet-4-6', createdAt: '2025-11-15T10:30:00.000Z', updatedAt: '2025-11-15T11:00:00.000Z', tokenEstimate: { min: 1, max: 2, confidence: 'high' } },
  }];
  const { prompts, dropped } = data.normalizeLibrary(legacy, T0);
  assert.equal(dropped, 0);
  const p = prompts[0];
  assert.equal(p.id, '1700000002000');
  assert.equal(p.model, 'claude-sonnet-4-6');
  assert.equal(p.createdAt, '2025-11-15T10:30:00.000Z');
  assert.equal(p.updatedAt, '2025-11-15T11:00:00.000Z');
  assert.equal(p.notes[0].createdAt, new Date(1700000002100).toISOString());
  assert.equal(p.notes[0].id, '1700000002100');
  assert.ok(!('metadata' in p));
});

test('normalizeLibrary makes duplicate ids unique and counts dropped entries', () => {
  const { prompts, dropped } = data.normalizeLibrary([{ id: 'a', title: 'x', content: 'y' }, { id: 'a', title: 'z', content: 'w' }, { nope: 1 }, 5], T0);
  assert.equal(prompts.length, 2);
  assert.notEqual(prompts[0].id, prompts[1].id);
  assert.equal(dropped, 2);
});

test('validateFields', () => {
  assert.deepEqual(data.validateFields({ title: 'a', content: 'b', model: 'c' }), {});
  assert.deepEqual(Object.keys(data.validateFields({ title: ' ', content: '', model: '' })).sort(), ['content', 'model', 'title']);
  assert.ok(data.validateFields({ title: 'a', content: 'x'.repeat(20001), model: 'c' }).content);
});

test('editPrompt snapshots the previous state and bumps updatedAt only for real changes', () => {
  const p = mk();
  assert.equal(data.editPrompt(p, { title: 'T', content: 'Hello {{name}}', model: 'gpt-4o', tags: ['a'] }, T0 + 1000), p);
  const e1 = data.editPrompt(p, { content: 'Hello again {{name}}' }, T0 + 1000);
  assert.equal(e1.versions.length, 1);
  assert.equal(e1.versions[0].content, 'Hello {{name}}');
  assert.equal(e1.versions[0].savedAt, p.updatedAt);
  assert.equal(e1.updatedAt, new Date(T0 + 1000).toISOString());
  const e2 = data.editPrompt(e1, { tags: ['a', 'b'] }, T0 + 2000);
  assert.equal(e2.versions.length, 2);
  assert.equal(e2.versions[0].content, 'Hello again {{name}}');
});

test('editPrompt caps history, ignores invalid edits and clears the sample flag', () => {
  let p = mk();
  for (let i = 0; i < 30; i++) p = data.editPrompt(p, { content: 'v' + i }, T0 + i * 1000);
  assert.equal(p.versions.length, data.LIMITS.versions);
  assert.equal(data.editPrompt(p, { content: '   ' }, T0), p);
  const s = { ...mk(), sample: true };
  assert.equal(data.editPrompt(s, { title: 'Mine' }, T0 + 5).sample, undefined);
});

test('restoreVersion is itself undoable', () => {
  const p = data.editPrompt(mk(), { content: 'second' }, T0 + 1);
  const original = p.versions[0];
  const restored = data.restoreVersion(p, original.id, T0 + 2);
  assert.equal(restored.content, 'Hello {{name}}');
  assert.equal(restored.versions[0].content, 'second');
  assert.equal(data.restoreVersion(p, 'missing', T0), p);
});

test('rating, favourite, usage and notes', () => {
  let p = mk();
  assert.equal(data.setRating(p, 9).rating, 5);
  assert.equal(data.setRating(p, -2).rating, 0);
  assert.equal(data.toggleFavorite(p).favorite, true);
  const used = data.markUsed(p, T0 + 5);
  assert.equal(used.uses, 1);
  assert.equal(used.lastUsedAt, new Date(T0 + 5).toISOString());
  let n = data.addNote(p, '  first  ', T0);
  n = data.addNote(n, 'second', T0 + 1);
  assert.deepEqual(n.notes.map((x) => x.text), ['second', 'first']);
  assert.equal(data.addNote(n, '   ', T0), n);
  const id = n.notes[1].id;
  assert.equal(data.updateNote(n, id, 'edited').notes[1].text, 'edited');
  assert.equal(data.updateNote(n, id, ' ').notes[1].text, 'first');
  assert.equal(data.removeNote(n, id).notes.length, 1);
  assert.equal(data.addNote(p, 'x'.repeat(900), T0).notes[0].text.length, data.LIMITS.note);
});

test('duplicatePrompt starts fresh', () => {
  const p = data.setRating(data.editPrompt(mk(), { content: 'changed' }, T0 + 1), 4);
  const d = data.duplicatePrompt(p, T0 + 9);
  assert.notEqual(d.id, p.id);
  assert.equal(d.title, 'T (copy)');
  assert.equal(d.rating, 0);
  assert.equal(d.versions.length, 0);
  assert.equal(d.content, 'changed');
});

test('export then import round-trips', () => {
  const lib = [mk({ title: 'One' }), data.setRating(mk({ title: 'Two' }), 3)];
  const file = JSON.stringify(data.buildExport(lib, T0));
  const res = data.parseImport(file, T0);
  assert.ok(res.ok);
  assert.equal(res.format, 'v2');
  assert.deepEqual(res.prompts, lib);
});

test('parseImport reads v1 files and bare arrays, and rejects bad input with a reason', () => {
  const v1 = JSON.stringify({ version: 1, timestamp: '2025-01-01T00:00:00Z', stats: {}, prompts: [{ id: 1, title: 'a', content: 'b', metadata: { model: 'm', createdAt: '2025-01-01T00:00:00.000Z' } }, { id: 2, title: '' }] });
  const r1 = data.parseImport(v1, T0);
  assert.ok(r1.ok && r1.prompts.length === 1 && r1.dropped === 1 && r1.format === 'v1');
  assert.ok(data.parseImport(JSON.stringify([{ title: 'a', content: 'b' }]), T0).ok);
  assert.match(data.parseImport('{oops', T0).error, /not valid JSON/);
  assert.match(data.parseImport('{"hello":1}', T0).error, /no "prompts" list/);
  assert.match(data.parseImport('{"version":9,"prompts":[]}', T0).error, /newer version/);
  assert.match(data.parseImport('[]', T0).error, /no prompts/);
  assert.match(data.parseImport('[{"a":1}]', T0).error, /None of the 1 entries/);
  assert.match(data.parseImport(JSON.stringify(Array(1001).fill({ title: 'a', content: 'b' })), T0).error, /limit/);
});

test('hostile import values stay inert data', () => {
  const evil = '"><img src=x onerror=alert(1)>';
  const res = data.parseImport(JSON.stringify({ version: 2, prompts: [{ id: evil, title: evil, content: evil, model: evil, tags: [evil], notes: [{ id: evil, text: evil }] }] }), T0);
  const p = res.prompts[0];
  assert.equal(p.title, evil); // stored as text; the UI escapes it
  assert.deepEqual(p.tags, ['img-srcx-onerroralert1']);
});

test('applyImport honours the chosen conflict strategy', () => {
  const a = mk({ title: 'A' });
  const b = mk({ title: 'B' });
  const existing = [a];
  const incoming = [{ ...a, title: 'A (imported)' }, b];
  const plan = data.planImport(existing, incoming);
  assert.equal(plan.fresh.length, 1);
  assert.equal(plan.conflicts.length, 1);

  const skip = data.applyImport(existing, incoming, 'skip');
  assert.deepEqual([skip.added, skip.skipped, skip.prompts.length, skip.prompts[0].title], [1, 1, 2, 'A']);
  const replace = data.applyImport(existing, incoming, 'replace');
  assert.deepEqual([replace.added, replace.replaced, replace.prompts[0].title], [1, 1, 'A (imported)']);
  const copy = data.applyImport(existing, incoming, 'copy');
  assert.deepEqual([copy.added, copy.copied, copy.prompts.length], [1, 1, 3]);
  assert.equal(new Set(copy.prompts.map((p) => p.id)).size, 3);
  assert.equal(existing.length, 1); // inputs untouched
});

test('facets and insights', () => {
  const lib = [
    data.setRating(mk({ model: 'm1', tags: ['x', 'y'] }), 5),
    data.setRating(mk({ model: 'm1', tags: ['x'], content: 'plain' }), 2),
    mk({ model: 'm2', tags: [] }),
  ];
  lib[2] = data.markUsed(lib[2], T0);
  const f = data.facets(lib);
  assert.deepEqual(f.models, [{ name: 'm1', count: 2 }, { name: 'm2', count: 1 }]);
  assert.deepEqual(f.tags, [{ name: 'x', count: 2 }, { name: 'y', count: 1 }]);
  const s = data.insights(lib);
  assert.equal(s.total, 3);
  assert.equal(s.ratedCount, 2);
  assert.equal(s.avgRating, 3.5);
  assert.equal(s.templates, 2);
  assert.deepEqual(s.ratingDist, [1, 0, 1, 0, 0, 1]);
  assert.equal(s.models[0].avgRating, 3.5);
  assert.equal(s.models[1].avgRating, null);
  assert.equal(s.lowRated.length, 1);
  assert.equal(s.unrated.length, 1);
  assert.equal(s.mostUsed.length, 1);
  assert.equal(data.insights([]).avgRating, null);
});

test('sample prompts are valid, unique, and mostly lint-clean templates', () => {
  const list = samples.buildSamples(T0);
  assert.equal(list.length, samples.COUNT);
  const { prompts, dropped } = data.normalizeLibrary(list, T0);
  assert.equal(dropped, 0);
  assert.equal(new Set(prompts.map((p) => p.id)).size, prompts.length);
  assert.ok(prompts.every((p) => p.sample === true && p.tags.length > 0));
  assert.ok(prompts.every((p) => Date.parse(p.updatedAt) <= T0));
  // Variables should be delimited in the starter set, since it models good practice.
  const undelimited = prompts.filter((p) => template.lintPrompt(p.content).checks.find((c) => c.id === 'delimit').status === 'warn');
  assert.deepEqual(undelimited.map((p) => p.title), []);
});
