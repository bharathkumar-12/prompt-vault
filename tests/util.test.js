'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { util } = require('./load.js');

test('html`` escapes interpolated values but not nested html`` or raw()', () => {
  const evil = '<img src=x onerror="alert(1)">';
  assert.equal(String(util.html`<p title="${evil}">${evil}</p>`), '<p title="&lt;img src=x onerror=&quot;alert(1)&quot;&gt;">&lt;img src=x onerror=&quot;alert(1)&quot;&gt;</p>');
  assert.equal(String(util.html`<ul>${[1, 2].map((n) => util.html`<li>${n}</li>`)}</ul>`), '<ul><li>1</li><li>2</li></ul>');
  assert.equal(String(util.html`<b>${util.raw('<i>ok</i>')}</b>`), '<b><i>ok</i></b>');
});

test('html`` renders null, undefined and booleans as nothing', () => {
  assert.equal(String(util.html`a${null}b${undefined}c${false}d${true}e`), 'abcde');
  assert.equal(String(util.html`${0}`), '0');
});

test('escapeHtml covers quotes and ampersands', () => {
  assert.equal(util.escapeHtml(`"'&<>`), '&quot;&#39;&amp;&lt;&gt;');
});

test('timeAgo', () => {
  const now = Date.parse('2026-06-10T12:00:00Z');
  assert.equal(util.timeAgo('2026-06-10T11:59:50Z', now), 'just now');
  assert.equal(util.timeAgo('2026-06-10T11:30:00Z', now), '30 min ago');
  assert.equal(util.timeAgo('2026-06-10T10:00:00Z', now), '2 hours ago');
  assert.equal(util.timeAgo('2026-06-09T12:00:00Z', now), '1 day ago');
  assert.equal(util.timeAgo('not a date', now), '');
});

test('uid returns distinct ids', () => {
  assert.notEqual(util.uid(), util.uid());
});

test('plural', () => {
  assert.equal(util.plural(1, 'prompt'), '1 prompt');
  assert.equal(util.plural(2, 'prompt'), '2 prompts');
  assert.equal(util.plural(0, 'match', 'matches'), '0 matches');
});
