/*
 * data.js — the prompt library as plain data: normalising whatever comes out of
 * storage or an import file, editing with version history, import/export, and
 * the numbers behind the Insights view. No DOM and no storage access in here.
 *
 * Prompt shape (v2):
 *   { id, title, content, model, tags[], rating 0-5, favorite, notes[],
 *     createdAt, updatedAt, lastUsedAt|null, uses, versions[], sample? }
 */
(function (root) {
  'use strict';
  const PV = (root.PV = root.PV || {});
  const { uid, clamp, isIsoDate } = PV.util;
  const { extractVariables, estimateTokens } = PV.template;

  const LIMITS = { title: 120, content: 20000, model: 100, tag: 24, tags: 8, note: 500, notes: 100, versions: 20, prompts: 1000, importBytes: 5 * 1024 * 1024 };
  const DEFAULT_MODEL = 'unspecified';
  const EXPORT_VERSION = 2;
  const EDITABLE = ['title', 'content', 'model', 'tags'];

  const text = (v) => (typeof v === 'string' ? v : v == null ? '' : typeof v === 'object' ? '' : String(v));

  function toIso(value, fallback) {
    if (typeof value === 'number' && Number.isFinite(value)) {
      const d = new Date(value);
      return Number.isNaN(d.getTime()) ? fallback : d.toISOString();
    }
    if (isIsoDate(value)) return new Date(Date.parse(value)).toISOString();
    return fallback;
  }

  function normalizeTag(tag) {
    return text(tag)
      .trim()
      .toLowerCase()
      .replace(/^#+/, '')
      .replace(/\s+/g, '-')
      .replace(/[^a-z0-9\-_+.#]/g, '')
      .replace(/^-+|-+$/g, '')
      .slice(0, LIMITS.tag);
  }

  function normalizeTags(list) {
    const src = Array.isArray(list) ? list : typeof list === 'string' ? list.split(',') : [];
    const out = [];
    for (const t of src) {
      const n = normalizeTag(t);
      if (n && !out.includes(n)) out.push(n);
      if (out.length === LIMITS.tags) break;
    }
    return out;
  }

  function normalizeNote(raw, nowIso) {
    if (!raw || typeof raw !== 'object') return null;
    const body = text(raw.text).trim().slice(0, LIMITS.note);
    if (!body) return null;
    return { id: text(raw.id).slice(0, 80) || uid(), text: body, createdAt: toIso(raw.createdAt, nowIso) };
  }

  function normalizeVersion(raw, fallbackIso) {
    if (!raw || typeof raw !== 'object') return null;
    const content = text(raw.content).trim().slice(0, LIMITS.content);
    const title = text(raw.title).trim().slice(0, LIMITS.title);
    if (!content || !title) return null;
    return {
      id: text(raw.id).slice(0, 80) || uid(),
      savedAt: toIso(raw.savedAt, fallbackIso),
      title,
      content,
      model: text(raw.model).trim().slice(0, LIMITS.model) || DEFAULT_MODEL,
      tags: normalizeTags(raw.tags),
    };
  }

  /** Coerce anything (storage, a v1 export, a hand-edited file) into a valid prompt, or null. */
  function normalizePrompt(raw, now) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const nowIso = new Date(now == null ? Date.now() : now).toISOString();
    const title = text(raw.title).trim().slice(0, LIMITS.title);
    const content = text(raw.content).replace(/\r\n?/g, '\n').trim().slice(0, LIMITS.content);
    if (!title || !content) return null;

    const meta = raw.metadata && typeof raw.metadata === 'object' ? raw.metadata : {};
    const createdAt = toIso(raw.createdAt != null ? raw.createdAt : meta.createdAt, nowIso);
    let updatedAt = toIso(raw.updatedAt != null ? raw.updatedAt : meta.updatedAt, createdAt);
    if (Date.parse(updatedAt) < Date.parse(createdAt)) updatedAt = createdAt;
    const rating = Number(raw.rating);
    const uses = Number(raw.uses);

    const prompt = {
      id: text(raw.id).trim().slice(0, 80) || uid(),
      title,
      content,
      model: text(raw.model != null ? raw.model : meta.model).trim().slice(0, LIMITS.model) || DEFAULT_MODEL,
      tags: normalizeTags(raw.tags),
      rating: Number.isFinite(rating) ? clamp(Math.round(rating), 0, 5) : 0,
      favorite: raw.favorite === true,
      notes: (Array.isArray(raw.notes) ? raw.notes : []).map((n) => normalizeNote(n, nowIso)).filter(Boolean).slice(0, LIMITS.notes),
      createdAt,
      updatedAt,
      lastUsedAt: raw.lastUsedAt ? toIso(raw.lastUsedAt, null) : null,
      uses: Number.isFinite(uses) && uses > 0 ? Math.floor(uses) : 0,
      versions: (Array.isArray(raw.versions) ? raw.versions : []).map((v) => normalizeVersion(v, createdAt)).filter(Boolean).slice(0, LIMITS.versions),
    };
    if (raw.sample === true) prompt.sample = true;
    return prompt;
  }

  /** Normalise a list, keeping ids unique. */
  function normalizeLibrary(list, now) {
    const seen = new Set();
    const prompts = [];
    let dropped = 0;
    for (const raw of Array.isArray(list) ? list : []) {
      const p = normalizePrompt(raw, now);
      if (!p) {
        dropped++;
        continue;
      }
      if (seen.has(p.id)) p.id = uid();
      seen.add(p.id);
      prompts.push(p);
    }
    return { prompts, dropped };
  }

  /** Validation for the editor form. Returns {} when everything is fine. */
  function validateFields(fields) {
    const errors = {};
    const title = text(fields.title).trim();
    const content = text(fields.content).trim();
    const model = text(fields.model).trim();
    if (!title) errors.title = 'Give the prompt a title.';
    else if (title.length > LIMITS.title) errors.title = 'Keep the title under ' + LIMITS.title + ' characters.';
    if (!content) errors.content = 'Write the prompt itself.';
    else if (content.length > LIMITS.content) errors.content = 'Prompts are limited to ' + LIMITS.content.toLocaleString('en-US') + ' characters.';
    if (!model) errors.model = 'Say which model this prompt targets.';
    else if (model.length > LIMITS.model) errors.model = 'Keep the model name under ' + LIMITS.model + ' characters.';
    return errors;
  }

  function createPrompt(fields, now) {
    const t = now == null ? Date.now() : now;
    return normalizePrompt({ ...fields, id: uid(), createdAt: new Date(t).toISOString(), updatedAt: new Date(t).toISOString() }, t);
  }

  function snapshot(p) {
    return { id: uid(), savedAt: p.updatedAt, title: p.title, content: p.content, model: p.model, tags: p.tags.slice() };
  }

  function sameFields(a, b) {
    return EDITABLE.every((k) => (k === 'tags' ? a.tags.join('\n') === b.tags.join('\n') : a[k] === b[k]));
  }

  /**
   * Apply an edit to title / content / model / tags. When something changed, the
   * previous state is pushed onto `versions` (newest first, capped).
   */
  function editPrompt(prompt, fields, now) {
    const t = new Date(now == null ? Date.now() : now).toISOString();
    const merged = normalizePrompt({ ...prompt, ...pick(fields, EDITABLE) }, now);
    if (!merged) return prompt;
    if (sameFields(prompt, merged)) return prompt;
    const versions = [snapshot(prompt), ...prompt.versions].slice(0, LIMITS.versions);
    // Once someone edits a sample prompt it is theirs, so the "sample" flag goes away.
    const own = { ...prompt };
    delete own.sample;
    return { ...own, title: merged.title, content: merged.content, model: merged.model, tags: merged.tags, versions, updatedAt: t };
  }

  function pick(obj, keys) {
    const out = {};
    for (const k of keys) if (obj && k in obj) out[k] = obj[k];
    return out;
  }

  /** Restoring is itself an edit, so it can be undone from the history. */
  function restoreVersion(prompt, versionId, now) {
    const v = prompt.versions.find((x) => x.id === versionId);
    return v ? editPrompt(prompt, { title: v.title, content: v.content, model: v.model, tags: v.tags }, now) : prompt;
  }

  const setRating = (p, value) => ({ ...p, rating: clamp(Math.round(Number(value) || 0), 0, 5) });
  const toggleFavorite = (p) => ({ ...p, favorite: !p.favorite });
  const markUsed = (p, now) => ({ ...p, uses: p.uses + 1, lastUsedAt: new Date(now == null ? Date.now() : now).toISOString() });

  function addNote(p, body, now) {
    const note = normalizeNote({ text: body, createdAt: now == null ? Date.now() : now }, new Date(now == null ? Date.now() : now).toISOString());
    return note ? { ...p, notes: [note, ...p.notes].slice(0, LIMITS.notes) } : p;
  }

  function updateNote(p, noteId, body) {
    const trimmed = text(body).trim().slice(0, LIMITS.note);
    if (!trimmed) return p;
    return { ...p, notes: p.notes.map((n) => (n.id === noteId ? { ...n, text: trimmed } : n)) };
  }

  const removeNote = (p, noteId) => ({ ...p, notes: p.notes.filter((n) => n.id !== noteId) });

  /** A new prompt with the same text, no history, no rating. */
  function duplicatePrompt(p, now) {
    return createPrompt({ title: (p.title + ' (copy)').slice(0, LIMITS.title), content: p.content, model: p.model, tags: p.tags }, now);
  }

  // ── Import / export ────────────────────────────────────────────────────

  function buildExport(prompts, now) {
    return { app: 'prompt-vault', version: EXPORT_VERSION, exportedAt: new Date(now == null ? Date.now() : now).toISOString(), prompts };
  }

  /**
   * Read an export file. Accepts v2 files, v1 files from the original app
   * ({version: 1, prompts: [...]}) and a bare array of prompts.
   */
  function parseImport(source, now) {
    let data;
    try {
      data = JSON.parse(source);
    } catch {
      return { ok: false, error: 'This file is not valid JSON, so nothing was imported.' };
    }
    let list;
    if (Array.isArray(data)) list = data;
    else if (data && typeof data === 'object' && Array.isArray(data.prompts)) {
      if (typeof data.version === 'number' && data.version > EXPORT_VERSION) {
        return { ok: false, error: 'This export was made by a newer version of Prompt Vault (format ' + data.version + ').' };
      }
      list = data.prompts;
    } else {
      return { ok: false, error: 'This does not look like a Prompt Vault export: there is no "prompts" list.' };
    }
    if (list.length > LIMITS.prompts) {
      return { ok: false, error: 'The file contains ' + list.length + ' prompts; the limit is ' + LIMITS.prompts + '.' };
    }
    const { prompts, dropped } = normalizeLibrary(list, now);
    if (!prompts.length) {
      return { ok: false, error: list.length ? 'None of the ' + list.length + ' entries had both a title and prompt text.' : 'The file has no prompts in it.' };
    }
    return { ok: true, prompts, dropped, format: Array.isArray(data) ? 'list' : 'v' + (data.version || 1) };
  }

  function planImport(existing, incoming) {
    const ids = new Set(existing.map((p) => p.id));
    return { fresh: incoming.filter((p) => !ids.has(p.id)), conflicts: incoming.filter((p) => ids.has(p.id)) };
  }

  /** strategy applies to prompts whose id already exists: 'skip' | 'replace' | 'copy'. */
  function applyImport(existing, incoming, strategy) {
    const result = existing.slice();
    const index = new Map(existing.map((p, i) => [p.id, i]));
    const tally = { added: 0, replaced: 0, skipped: 0, copied: 0 };
    for (const p of incoming) {
      if (!index.has(p.id)) {
        index.set(p.id, result.length);
        result.push(p);
        tally.added++;
      } else if (strategy === 'replace') {
        result[index.get(p.id)] = p;
        tally.replaced++;
      } else if (strategy === 'copy') {
        const copy = { ...p, id: uid() };
        index.set(copy.id, result.length);
        result.push(copy);
        tally.copied++;
      } else {
        tally.skipped++;
      }
    }
    return { prompts: result.slice(0, LIMITS.prompts), ...tally };
  }

  // ── Facets and insights ────────────────────────────────────────────────

  function countBy(items, keyFn) {
    const map = new Map();
    for (const item of items) for (const k of [].concat(keyFn(item))) map.set(k, (map.get(k) || 0) + 1);
    return Array.from(map, ([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  }

  function facets(prompts) {
    return { models: countBy(prompts, (p) => p.model), tags: countBy(prompts, (p) => p.tags) };
  }

  function insights(prompts) {
    const rated = prompts.filter((p) => p.rating > 0);
    const dist = [0, 0, 0, 0, 0, 0];
    prompts.forEach((p) => dist[p.rating]++);
    const byModel = new Map();
    for (const p of prompts) {
      const m = byModel.get(p.model) || { name: p.model, count: 0, ratingSum: 0, rated: 0, tokens: 0 };
      m.count++;
      m.tokens += estimateTokens(p.content).tokens;
      if (p.rating) {
        m.ratingSum += p.rating;
        m.rated++;
      }
      byModel.set(p.model, m);
    }
    const models = Array.from(byModel.values())
      .map((m) => ({ name: m.name, count: m.count, tokens: m.tokens, avgRating: m.rated ? m.ratingSum / m.rated : null }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    const totalTokens = prompts.reduce((n, p) => n + estimateTokens(p.content).tokens, 0);
    return {
      total: prompts.length,
      ratedCount: rated.length,
      avgRating: rated.length ? rated.reduce((n, p) => n + p.rating, 0) / rated.length : null,
      templates: prompts.filter((p) => extractVariables(p.content).length > 0).length,
      favorites: prompts.filter((p) => p.favorite).length,
      totalTokens,
      avgTokens: prompts.length ? Math.round(totalTokens / prompts.length) : 0,
      ratingDist: dist,
      models,
      tags: countBy(prompts, (p) => p.tags),
      lowRated: prompts.filter((p) => p.rating > 0 && p.rating <= 2).sort((a, b) => a.rating - b.rating),
      unrated: prompts.filter((p) => p.rating === 0),
      mostUsed: prompts.filter((p) => p.uses > 0).sort((a, b) => b.uses - a.uses).slice(0, 5),
    };
  }

  PV.data = {
    LIMITS, DEFAULT_MODEL, EXPORT_VERSION,
    normalizeTag, normalizeTags, normalizePrompt, normalizeLibrary, validateFields,
    createPrompt, editPrompt, restoreVersion, duplicatePrompt,
    setRating, toggleFavorite, markUsed, addNote, updateNote, removeNote,
    buildExport, parseImport, planImport, applyImport,
    facets, insights,
  };
})(globalThis);
