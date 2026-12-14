/*
 * search.js — query parsing, filtering, sorting and match highlighting.
 *
 * Plain words must all appear somewhere in the prompt (title, text, model,
 * tags or notes). A few operators narrow the search further:
 *   tag:code   model:gpt   rating:>=4   rating:none   is:favorite   is:template
 * "Quoted phrases" match as a unit.
 */
(function (root) {
  'use strict';
  const PV = (root.PV = root.PV || {});
  const { raw, escapeHtml } = PV.util;
  const { extractVariables } = PV.template;

  function parseQuery(input) {
    const q = { terms: [], tags: [], models: [], rating: null, flags: [] };
    const re = /(?:([a-z]+):)?(?:"([^"]*)"|(\S+))/gi;
    const source = String(input || '');
    let m;
    while ((m = re.exec(source))) {
      const key = m[1] ? m[1].toLowerCase() : '';
      const value = (m[2] != null ? m[2] : m[3] || '').trim();
      if (!value) continue;
      const lower = value.toLowerCase();
      if (key === 'tag') q.tags.push(lower.replace(/^#/, ''));
      else if (key === 'model') q.models.push(lower);
      else if (key === 'rating') {
        const r = /^(>=|<=|>|<|=)?(\d|none)$/.exec(lower);
        if (r) q.rating = { op: r[1] || '=', value: r[2] === 'none' ? 0 : Number(r[2]) };
        else q.terms.push(key + ':' + lower);
      } else if (key === 'is' && ['favorite', 'fav', 'template', 'unrated'].includes(lower)) {
        q.flags.push(lower === 'fav' ? 'favorite' : lower);
      } else {
        // Unknown "key:" prefixes are just text (for example a time like 10:30).
        q.terms.push(key ? key + ':' + lower : lower);
      }
    }
    q.active = !!(q.terms.length || q.tags.length || q.models.length || q.rating || q.flags.length);
    return q;
  }

  function haystack(p) {
    return [p.title, p.content, p.model, p.tags.join(' '), p.notes.map((n) => n.text).join(' ')].join('\n').toLowerCase();
  }

  function ratingMatches(rating, cond) {
    switch (cond.op) {
      case '>=': return rating >= cond.value;
      case '<=': return rating <= cond.value;
      case '>': return rating > cond.value;
      case '<': return rating < cond.value;
      default: return rating === cond.value;
    }
  }

  function matchesQuery(p, q) {
    if (!q || !q.active) return true;
    if (q.tags.some((t) => !p.tags.includes(t))) return false;
    if (q.models.some((mod) => !p.model.toLowerCase().includes(mod))) return false;
    if (q.rating && !ratingMatches(p.rating, q.rating)) return false;
    for (const f of q.flags) {
      if (f === 'favorite' && !p.favorite) return false;
      if (f === 'template' && extractVariables(p.content).length === 0) return false;
      if (f === 'unrated' && p.rating !== 0) return false;
    }
    if (q.terms.length) {
      const hay = haystack(p);
      if (q.terms.some((t) => !hay.includes(t))) return false;
    }
    return true;
  }

  /** The most recent moment a prompt was edited or copied. */
  function touchedAt(p) {
    return Math.max(Date.parse(p.updatedAt) || 0, p.lastUsedAt ? Date.parse(p.lastUsedAt) || 0 : 0);
  }

  const RECENT_LIMIT = 8;

  function recentIds(prompts) {
    return new Set(
      prompts
        .slice()
        .sort((a, b) => touchedAt(b) - touchedAt(a))
        .slice(0, RECENT_LIMIT)
        .map((p) => p.id),
    );
  }

  /** filter: { type: 'all' | 'favorites' | 'recent' | 'model' | 'tag', value?: string } */
  function matchesFilter(p, filter, recent) {
    switch (filter && filter.type) {
      case 'favorites': return p.favorite;
      case 'recent': return recent.has(p.id);
      case 'model': return p.model === filter.value;
      case 'tag': return p.tags.includes(filter.value);
      default: return true;
    }
  }

  const SORTS = {
    updated: (a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
    created: (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt),
    rating: (a, b) => b.rating - a.rating || Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
    used: (a, b) => b.uses - a.uses || Date.parse(b.updatedAt) - Date.parse(a.updatedAt),
    title: (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true }),
  };

  function selectPrompts(prompts, { filter, query, sort }) {
    const q = typeof query === 'string' ? parseQuery(query) : query;
    const recent = filter && filter.type === 'recent' ? recentIds(prompts) : new Set();
    const compare = SORTS[sort] || SORTS.updated;
    return prompts.filter((p) => matchesFilter(p, filter, recent) && matchesQuery(p, q)).sort(compare);
  }

  /** Escape text and wrap each search term in <mark>. Returns trusted markup. */
  function highlight(text, terms) {
    const src = String(text == null ? '' : text);
    const list = (terms || []).filter(Boolean);
    if (!list.length) return raw(escapeHtml(src));
    const pattern = list
      .slice()
      .sort((a, b) => b.length - a.length)
      .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('|');
    const re = new RegExp(pattern, 'gi');
    let out = '';
    let last = 0;
    let m;
    while ((m = re.exec(src))) {
      if (m[0].length === 0) {
        re.lastIndex++;
        continue;
      }
      out += escapeHtml(src.slice(last, m.index)) + '<mark>' + escapeHtml(m[0]) + '</mark>';
      last = m.index + m[0].length;
    }
    return raw(out + escapeHtml(src.slice(last)));
  }

  PV.search = { parseQuery, matchesQuery, selectPrompts, highlight, recentIds, touchedAt, SORTS, RECENT_LIMIT };
})(globalThis);
