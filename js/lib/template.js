/*
 * template.js — everything that looks *inside* a prompt's text:
 * {{variables}}, token estimates, the structure checklist and tag suggestions.
 * All heuristics, all local, all deterministic.
 */
(function (root) {
  'use strict';
  const PV = (root.PV = root.PV || {});
  const { raw, escapeHtml } = PV.util;

  const VAR_SOURCE = '\\{\\{\\s*([A-Za-z_][\\w.-]*)\\s*\\}\\}';

  /** Unique variable names in order of first appearance. */
  function extractVariables(content) {
    const seen = new Set();
    const re = new RegExp(VAR_SOURCE, 'g');
    let m;
    while ((m = re.exec(String(content || '')))) seen.add(m[1]);
    return Array.from(seen);
  }

  /**
   * Fill {{variables}} in one pass, so a value that itself contains "{{x}}" is
   * never substituted again. Empty values leave the placeholder in place.
   */
  function renderTemplate(content, values) {
    const vals = values || {};
    const missing = new Set();
    const text = String(content || '').replace(new RegExp(VAR_SOURCE, 'g'), (match, name) => {
      const v = vals[name];
      if (v == null || v === '') {
        missing.add(name);
        return match;
      }
      return String(v);
    });
    return { text, missing: Array.from(missing) };
  }

  /** Escaped HTML in which each {{variable}} is wrapped in <span class="var">. */
  function highlightVariables(text) {
    const src = String(text || '');
    const re = new RegExp(VAR_SOURCE, 'g');
    let out = '';
    let last = 0;
    let m;
    while ((m = re.exec(src))) {
      out += escapeHtml(src.slice(last, m.index));
      out += '<span class="var">' + escapeHtml(m[0]) + '</span>';
      last = m.index + m[0].length;
    }
    out += escapeHtml(src.slice(last));
    return raw(out);
  }

  /**
   * Rough token count: about four characters per token for English text. It is a
   * planning aid, not a tokenizer; real counts differ by model and by language.
   */
  function estimateTokens(text) {
    const s = String(text || '');
    const trimmed = s.trim();
    return {
      tokens: trimmed ? Math.max(1, Math.ceil(s.length / 4)) : 0,
      words: trimmed ? trimmed.split(/\s+/).length : 0,
      chars: s.length,
    };
  }

  function isInsideFence(content, index) {
    const before = content.slice(0, index);
    const fences = before.match(/```/g);
    return !!fences && fences.length % 2 === 1;
  }

  /**
   * Only variables that stand alone on a line, or follow a "Label:", are where
   * pasted free text usually goes. A short value mid-sentence ("using {{framework}}")
   * is a parameter, not a data block, so it is not judged.
   */
  function isBlockInsert(content, start, end) {
    const lineStart = content.lastIndexOf('\n', start - 1) + 1;
    let lineEnd = content.indexOf('\n', end);
    if (lineEnd === -1) lineEnd = content.length;
    const prefix = content.slice(lineStart, start);
    const suffix = content.slice(end, lineEnd);
    if (suffix.trim() !== '') return false;
    return prefix.trim() === '' || /^[\w\s()/-]{1,40}:\s*$/.test(prefix);
  }

  function variableIsDelimited(content, start, end) {
    if (!isBlockInsert(content, start, end)) return true;
    if (isInsideFence(content, start)) return true;
    const before = content.slice(Math.max(0, start - 40), start);
    const after = content.slice(end, end + 40);
    const tagged = /<[a-z_][\w-]*>\s*$/i.test(before) && /^\s*<\/[a-z_][\w-]*>/i.test(after);
    const quoted = /["“`]\s*$/.test(before) && /^\s*["”`]/.test(after);
    return tagged || quoted;
  }

  /**
   * Structure checklist for a prompt. Each check is a plain regex or counting
   * rule, so a result is always explainable. It says nothing about whether the
   * prompt will work well with a particular model.
   */
  function lintPrompt(content) {
    const text = String(content || '');
    const variables = extractVariables(text);
    const checks = [];
    const add = (id, label, ok, hint, na) => checks.push({ id, label, status: na ? 'na' : ok ? 'pass' : 'warn', hint });

    add(
      'role',
      'Sets a role',
      /\b(you are|act as|your role|you['’]re an?|as an? (?:expert|senior|experienced))\b/i.test(text),
      'Open with who the model should be, for example "You are a senior security engineer."',
    );
    add(
      'format',
      'Specifies the output format',
      /\b(format|json|yaml|markdown|table|bullets?|numbered|sections?|schema|return only|respond with|output)\b/i.test(text),
      'Say what the answer should look like: a list, a table, JSON, a word limit.',
    );
    add(
      'constraints',
      'States constraints',
      /\b(exactly|at most|at least|no more than|under \d+|within \d+|max(?:imum)?|min(?:imum)?|must|do not|don['’]t|never|avoid|only)\b/i.test(text),
      'Add limits the answer has to respect: length, scope, things to avoid.',
    );
    add(
      'examples',
      'Shows an example',
      /\b(example|e\.g\.|for instance|such as|sample)\b|\b(input|output):/i.test(text),
      'One short input and output example often beats a paragraph of description.',
    );

    let delimited = true;
    if (variables.length) {
      const re = new RegExp(VAR_SOURCE, 'g');
      let m;
      while ((m = re.exec(text))) {
        if (!variableIsDelimited(text, m.index, m.index + m[0].length)) {
          delimited = false;
          break;
        }
      }
    }
    add(
      'delimit',
      'Separates instructions from inserted text',
      delimited,
      'Wrap {{variables}} in ``` fences, quotes or <tags> so pasted text cannot be mistaken for instructions.',
      variables.length === 0,
    );

    const normalized = variables.map((v) => v.toLowerCase().replace(/[-_.]/g, ''));
    const consistent = new Set(normalized).size === normalized.length;
    add(
      'names',
      'Variable names are distinct',
      consistent,
      'Two variables differ only by case or punctuation (for example {{userName}} and {{user_name}}). Pick one spelling.',
      variables.length < 2,
    );

    const { tokens } = estimateTokens(text);
    add('length', 'Reasonable length', tokens <= 1500, 'About ' + tokens + ' tokens. Consider trimming it or splitting it into steps.');

    const applicable = checks.filter((c) => c.status !== 'na');
    const passed = applicable.filter((c) => c.status === 'pass').length;
    return { checks, passed, total: applicable.length };
  }

  const TAG_RULES = [
    ['code', /\b(code|function|refactor|bug|typescript|javascript|python|class|method|snippet|compile)\b/gi],
    ['testing', /\b(unit tests?|test cases?|jest|pytest|coverage|assertions?)\b/gi],
    ['security', /\b(security|vulnerabilit\w*|xss|injection|owasp|threat)\b/gi],
    ['writing', /\b(write|rewrite|email|copywriter|blog|tone|draft)\b/gi],
    ['summarization', /\b(summari[sz]e|summary|tl;?dr|key points?)\b/gi],
    ['data', /\b(sql|json|csv|schema|database|query|table)\b/gi],
    ['product', /\b(prd|requirements|user stor\w*|roadmap|stakeholders?|success metrics?)\b/gi],
    ['design', /\b(design system|component|accessib\w*|aria|ui|ux)\b/gi],
    ['career', /\b(interview\w*|resume|candidate|hiring)\b/gi],
    ['analysis', /\b(analy[sz]e|analysis|compare|matrix|root cause|trade-?offs?)\b/gi],
    ['docs', /\b(documentation|openapi|readme|docstring|technical writer)\b/gi],
    ['devops', /\b(commit|git|deploy\w*|incident|post-?mortem|reliability)\b/gi],
  ];

  /** Up to four tags whose keywords appear most often. Never repeats tags already present. */
  function suggestTags(text, existing) {
    const have = new Set((existing || []).map((t) => t.toLowerCase()));
    const src = String(text || '');
    return TAG_RULES.map(([tag, re]) => [tag, (src.match(re) || []).length])
      .filter(([tag, n]) => n > 0 && !have.has(tag))
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 4)
      .map(([tag]) => tag);
  }

  PV.template = { extractVariables, renderTemplate, highlightVariables, estimateTokens, lintPrompt, suggestTags, VAR_SOURCE };
})(globalThis);
