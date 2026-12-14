'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { diff } = require('./load.js');

const render = (lines) => lines.map((l) => ({ same: '  ', add: '+ ', del: '- ' }[l.type] + l.text)).join('\n');

test('diffLines marks added, removed and unchanged lines', () => {
  const d = diff.diffLines('a\nb\nc', 'a\nc\nd');
  assert.equal(render(d), '  a\n- b\n  c\n+ d');
  assert.deepEqual(diff.diffStats(d), { added: 1, removed: 1, changed: true });
});

test('diffLines on identical text reports no change', () => {
  const d = diff.diffLines('x\ny', 'x\ny');
  assert.equal(diff.diffStats(d).changed, false);
  assert.equal(d.length, 2);
});

test('diffLines handles empty inputs', () => {
  assert.equal(render(diff.diffLines('', 'a')), '- \n+ a');
  assert.equal(render(diff.diffLines('a', 'a')), '  a');
});

test('diffLines degrades gracefully on very large inputs', () => {
  const big = Array.from({ length: 800 }, (_, i) => 'line ' + i).join('\n');
  const other = Array.from({ length: 800 }, (_, i) => 'other ' + i).join('\n');
  const d = diff.diffLines(big, other);
  assert.equal(d.length, 1600);
  assert.equal(diff.diffStats(d).added, 800);
});
