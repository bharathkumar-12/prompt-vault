'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { template: t } = require('./load.js');

test('extractVariables finds unique names in order, tolerating spaces', () => {
  assert.deepEqual(t.extractVariables('Hi {{name}}, {{ topic }} and {{name}} again {{a.b-c}}'), ['name', 'topic', 'a.b-c']);
  assert.deepEqual(t.extractVariables('no variables, {single} {{ 9bad }} {{}}'), []);
});

test('renderTemplate fills values, reports missing, and never re-substitutes', () => {
  const r = t.renderTemplate('A {{x}} B {{y}} C {{x}}', { x: '{{y}}', y: '' });
  assert.equal(r.text, 'A {{y}} B {{y}} C {{y}}');
  assert.deepEqual(r.missing, ['y']);
  assert.deepEqual(t.renderTemplate('{{a}}', { a: 'ok' }), { text: 'ok', missing: [] });
});

test('renderTemplate treats dollar patterns in values literally', () => {
  assert.equal(t.renderTemplate('{{a}}', { a: '$& $1 $$' }).text, '$& $1 $$');
});

test('highlightVariables escapes text and wraps only variables', () => {
  const out = String(t.highlightVariables('<b>{{x}}</b> & {{ y }}'));
  assert.equal(out, '&lt;b&gt;<span class="var">{{x}}</span>&lt;/b&gt; &amp; <span class="var">{{ y }}</span>');
});

test('estimateTokens is roughly four characters per token and zero for blank text', () => {
  assert.equal(t.estimateTokens('').tokens, 0);
  assert.equal(t.estimateTokens('   \n ').tokens, 0);
  assert.equal(t.estimateTokens('abcd').tokens, 1);
  assert.equal(t.estimateTokens('abcde').tokens, 2);
  assert.deepEqual(t.estimateTokens('one two three'), { tokens: 4, words: 3, chars: 13 });
});

const status = (res, id) => res.checks.find((c) => c.id === id).status;

test('lintPrompt rewards structure', () => {
  const good = t.lintPrompt('You are a reviewer. Return only a JSON list, no more than 5 items. For example: ["a"]\n<doc>\n{{doc}}\n</doc>');
  assert.equal(good.checks.filter((c) => c.status === 'warn').length, 0);
  assert.equal(good.passed, good.total);

  const bad = t.lintPrompt('summarise this:\n{{text}}');
  assert.equal(status(bad, 'role'), 'warn');
  assert.equal(status(bad, 'delimit'), 'warn');
  assert.equal(status(bad, 'names'), 'na');
  assert.ok(bad.passed < bad.total);
});

test('lintPrompt only judges delimiting when there are variables', () => {
  assert.equal(status(t.lintPrompt('Write a haiku.'), 'delimit'), 'na');
});

test('lintPrompt accepts fences, tags and quotes as delimiters', () => {
  assert.equal(status(t.lintPrompt('x\n```\n{{a}}\n```'), 'delimit'), 'pass');
  assert.equal(status(t.lintPrompt('x <in>{{a}}</in>'), 'delimit'), 'pass');
  assert.equal(status(t.lintPrompt('x "{{a}}"'), 'delimit'), 'pass');
  assert.equal(status(t.lintPrompt('x:\n{{a}}\nthen ```\n{{b}}\n```'), 'delimit'), 'warn');
  // Short inline parameters and label lines
  assert.equal(status(t.lintPrompt('Write about {{topic}} in French.'), 'delimit'), 'pass');
  assert.equal(status(t.lintPrompt('Text: {{t}}'), 'delimit'), 'warn');
  assert.equal(status(t.lintPrompt('Text: "{{t}}"'), 'delimit'), 'pass');
});

test('lintPrompt flags near-duplicate variable names and long prompts', () => {
  assert.equal(status(t.lintPrompt('{{userName}} {{user_name}}'), 'names'), 'warn');
  assert.equal(status(t.lintPrompt('{{a}} {{b}}'), 'names'), 'pass');
  assert.equal(status(t.lintPrompt('word '.repeat(2000)), 'length'), 'warn');
});

test('suggestTags ranks by keyword hits and skips existing tags', () => {
  const text = 'Write a SQL query and review the schema for security vulnerabilities (SQL injection).';
  const tags = t.suggestTags(text, ['security']);
  assert.ok(tags.includes('data'));
  assert.ok(!tags.includes('security'));
  assert.ok(tags.length <= 4);
  assert.deepEqual(t.suggestTags('hello there', []), []);
});
