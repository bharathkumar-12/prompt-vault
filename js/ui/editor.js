/*
 * editor.js — the create / edit dialog.
 * Validates inline, warns before discarding unsaved changes (without
 * window.confirm) and suggests tags from the prompt text as you type.
 */
(function (root) {
  'use strict';
  const PV = (root.PV = root.PV || {});
  const { html, plural, formatNumber, debounce } = PV.util;
  const { $, icon, openDialog, setupDialog, announce } = PV.ui;
  const { extractVariables, estimateTokens, suggestTags } = PV.template;
  const { validateFields, normalizeTags, LIMITS } = PV.data;

  const DEFAULT_MODELS = ['gpt-4o', 'gpt-4o-mini', 'claude-sonnet-5-5', 'claude-opus-5-5', 'claude-haiku-5-5'];

  const state = { id: null, initial: null, confirming: false };
  let dialog;

  const fields = () => ({
    title: $('#ed-title', dialog).value,
    model: $('#ed-model', dialog).value,
    tags: $('#ed-tags', dialog).value,
    content: $('#ed-content', dialog).value,
  });

  function isDirty() {
    return JSON.stringify(fields()) !== state.initial;
  }

  function field(id, label, control, hint) {
    return html`<div class="field">
      <label for="ed-${id}">${label}</label>
      ${control}
      ${hint ? html`<p class="muted field-hint" id="ed-${id}-hint">${hint}</p>` : ''}
      <p class="field-error" id="ed-${id}-error" hidden></p>
    </div>`;
  }

  function render(p, app) {
    const known = Array.from(new Set(app.state.prompts.map((x) => x.model).concat(DEFAULT_MODELS))).sort();
    const editing = !!p;
    return html`
      <form id="editorForm" novalidate>
        <header class="sheet-head">
          <div class="sheet-title"><p class="eyebrow">${editing ? 'Edit prompt' : 'New prompt'}</p>
          <h2 id="editorTitle" tabindex="-1">${editing ? p.title : 'Write a prompt'}</h2></div>
          <div class="sheet-tools"><button type="button" class="icon-btn" data-action="editor-cancel" aria-label="Close editor">${icon('x')}</button></div>
        </header>
        <div class="sheet-body">
          ${field('title', 'Title', html`<input id="ed-title" name="title" type="text" maxlength="${LIMITS.title + 40}" autocomplete="off" placeholder="e.g. SQL query optimiser" value="${editing ? p.title : ''}" required aria-describedby="ed-title-error">`)}
          ${field('model', 'Target model', html`<input id="ed-model" name="model" type="text" list="model-options" autocomplete="off" placeholder="e.g. gpt-4o or claude-sonnet-5-5" value="${editing ? p.model : ''}" required aria-describedby="ed-model-error">
            <datalist id="model-options">${known.map((m) => html`<option value="${m}"></option>`)}</datalist>`)}
          ${field('content', 'Prompt',
            html`<textarea id="ed-content" name="content" rows="12" class="mono" spellcheck="false" placeholder="You are …&#10;&#10;Wrap inserted text, for example:&#10;&lt;article&gt;&#10;{{article}}&#10;&lt;/article&gt;" required aria-describedby="ed-content-hint ed-content-error">${editing ? p.content : ''}</textarea>`,
            html`Use <code>{{name}}</code> for parts you fill in each time. <span id="ed-meta" class="mono"></span>`)}
          ${field('tags', 'Tags', html`<input id="ed-tags" name="tags" type="text" autocomplete="off" placeholder="code, review, security" value="${editing ? p.tags.join(', ') : ''}" aria-describedby="ed-tags-hint ed-tags-error">`,
            html`Comma separated, up to ${LIMITS.tags}. Letters, numbers and dashes only.`)}
          <div id="ed-suggest" class="suggest" aria-live="polite"></div>
          ${editing ? html`<p class="muted notice">${icon('history')}Saving keeps the current text in this prompt’s version history.</p>` : ''}
        </div>
        <footer class="sheet-foot">
          <div class="discard" id="ed-discard" hidden role="alert">
            <p>Discard your changes?</p>
            <span class="btn-row"><button type="button" class="btn btn-sm" data-action="editor-keep" data-key="ed-keep">Keep editing</button>
            <button type="button" class="btn btn-sm btn-danger" data-action="editor-discard">Discard</button></span>
          </div>
          <div class="btn-row foot-actions" id="ed-actions"><button type="button" class="btn btn-quiet" data-action="editor-cancel">Cancel</button>
          <button type="submit" class="btn btn-primary">${icon('check')}${editing ? 'Save changes' : 'Save prompt'}</button></div>
        </footer>
        <p class="sr-only live" aria-live="polite"></p>
      </form>`;
  }

  function updateMeta() {
    const content = $('#ed-content', dialog).value;
    const t = estimateTokens(content);
    const vars = extractVariables(content);
    $('#ed-meta', dialog).textContent = ' ≈ ' + formatNumber(t.tokens) + ' tokens · ' + plural(vars.length, 'variable') + ' · ' + formatNumber(content.length) + ' / ' + formatNumber(LIMITS.content);
    updateSuggestions();
  }

  const updateSuggestions = debounce(() => {
    if (!dialog || !dialog.open) return;
    const box = $('#ed-suggest', dialog);
    const tagsNow = normalizeTags($('#ed-tags', dialog).value);
    const text = $('#ed-title', dialog).value + '\n' + $('#ed-content', dialog).value;
    const ideas = tagsNow.length >= LIMITS.tags ? [] : suggestTags(text, tagsNow);
    box.innerHTML = ideas.length
      ? String(html`<span class="muted">Suggested tags:</span> ${ideas.map((t) => html`<button type="button" class="tag tag-btn" data-action="add-tag" data-tag="${t}">${icon('plus')}${t}</button>`)}`)
      : '';
  }, 150);

  function setError(id, message) {
    const input = $('#ed-' + id, dialog);
    const el = $('#ed-' + id + '-error', dialog);
    if (message) {
      el.textContent = message;
      el.hidden = false;
      input.setAttribute('aria-invalid', 'true');
    } else {
      el.hidden = true;
      el.textContent = '';
      input.removeAttribute('aria-invalid');
    }
  }

  function showDiscard(show) {
    state.confirming = show;
    $('#ed-discard', dialog).hidden = !show;
    $('#ed-actions', dialog).hidden = show;
    if (show) $('[data-key="ed-keep"]', dialog).focus();
  }

  /** Called for Esc, backdrop clicks and the Cancel / close buttons. Returns false to veto closing. */
  function requestClose() {
    if (!isDirty()) return true;
    showDiscard(!state.confirming);
    return false;
  }

  function onSubmit(e) {
    e.preventDefault();
    const app = PV.app;
    const values = fields();
    const errors = validateFields(values);
    ['title', 'model', 'content'].forEach((k) => setError(k, errors[k]));
    const first = ['title', 'model', 'content'].find((k) => errors[k]);
    if (first) {
      $('#ed-' + first, dialog).focus();
      announce(errors[first]);
      return;
    }
    const saved = app.savePrompt(state.id, values);
    state.initial = JSON.stringify(fields());
    dialog.close();
    if (!state.id && saved) {
      PV.ui.toast('Saved “' + saved.title + '”.', { action: 'View', onAction: () => app.openDetail(saved.id) });
    }
  }

  function onClick(e) {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    switch (btn.dataset.action) {
      case 'editor-cancel':
        if (requestClose()) dialog.close();
        break;
      case 'editor-keep':
        showDiscard(false);
        $('#ed-title', dialog).focus();
        break;
      case 'editor-discard':
        state.initial = JSON.stringify(fields());
        dialog.close();
        break;
      case 'add-tag': {
        const input = $('#ed-tags', dialog);
        const next = normalizeTags(input.value).concat(btn.dataset.tag);
        input.value = normalizeTags(next).join(', ');
        updateSuggestions();
        input.focus();
        break;
      }
    }
  }

  function open(id, opts) {
    const app = PV.app;
    const p = id ? app.get(id) : null;
    if (id && !p) return;
    state.id = p ? p.id : null;
    state.confirming = false;
    dialog.innerHTML = String(render(p, app));
    state.initial = JSON.stringify(fields());
    openDialog(dialog);
    updateMeta();
    if (opts && opts.focus) $('#ed-' + opts.focus, dialog).focus();
    else $('#ed-title', dialog).focus();
  }

  function init() {
    dialog = $('#editorDialog');
    setupDialog(dialog, requestClose);
    dialog.addEventListener('submit', onSubmit);
    dialog.addEventListener('click', onClick);
    dialog.addEventListener('input', (e) => {
      if (e.target.id === 'ed-content' || e.target.id === 'ed-title') updateMeta();
      else if (e.target.id === 'ed-tags') updateSuggestions();
      if (e.target.matches('[aria-invalid]')) setError(e.target.id.replace('ed-', ''), '');
    });
    // Editing starts from the detail sheet, so closing the editor returns to it.
    dialog.addEventListener('close', () => {
      state.confirming = false;
      if (state.id && PV.app.get(state.id)) PV.app.openDetail(state.id);
    });
  }

  PV.editor = { init, open, DEFAULT_MODELS };
})(globalThis);
