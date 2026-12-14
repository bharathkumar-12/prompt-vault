/*
 * detail.js — the prompt sheet: read the prompt, fill its variables, rate it,
 * run the structure checklist, keep notes and browse / restore older versions.
 */
(function (root) {
  'use strict';
  const PV = (root.PV = root.PV || {});
  const { html, raw, plural, timeAgo, formatDateTime, formatNumber } = PV.util;
  const { icon } = PV.ui;
  const { extractVariables, renderTemplate, highlightVariables, lintPrompt, estimateTokens } = PV.template;
  const { diffLines, diffStats } = PV.diff;
  const { modelChip } = PV.views;
  const { LIMITS } = PV.data;

  function renderChecks(p, app) {
    const res = lintPrompt(p.content);
    const iconFor = { pass: 'circle-check', warn: 'circle-alert', na: 'circle-minus' };
    const word = { pass: 'Passed', warn: 'Could be improved', na: 'Not applicable' };
    return html`
      <details class="fold" data-section="checks" ${app.state.detailOpen.checks ? raw('open') : ''}>
        <summary><span class="fold-title">${icon('list-check')}Structure checklist</span><span class="fold-meta mono">${res.passed}/${res.total}</span></summary>
        <div class="fold-body">
          <p class="muted">Simple wording checks. They cannot tell you whether a model will answer well, only whether the prompt leaves common gaps.</p>
          <ul class="checks">${res.checks.map((c) => html`
            <li class="check check-${c.status}">${icon(iconFor[c.status])}
              <div><p class="check-label">${c.label}<span class="sr-only"> — ${word[c.status]}</span></p>${c.status === 'warn' ? html`<p class="muted">${c.hint}</p>` : ''}</div></li>`)}
          </ul>
        </div>
      </details>`;
  }

  function renderNotes(p, app) {
    const editing = app.state.editingNote;
    return html`
      <details class="fold" data-section="notes" ${app.state.detailOpen.notes ? raw('open') : ''}>
        <summary><span class="fold-title">${icon('note')}Notes</span><span class="fold-meta mono">${p.notes.length}</span></summary>
        <div class="fold-body">
          <form data-form="note-add" class="note-form">
            <label for="note-new" class="sr-only">New note</label>
            <textarea id="note-new" name="text" rows="2" maxlength="${LIMITS.note}" placeholder="What worked, what did not, which model quirks to remember…" data-key="note-new" data-counter="note-new-count"></textarea>
            <div class="note-form-foot"><span class="muted mono" id="note-new-count">${LIMITS.note} left</span><button type="submit" class="btn btn-sm">${icon('plus')}Add note</button></div>
          </form>
          ${p.notes.length
            ? html`<ul class="notes">${p.notes.map((n) =>
                editing === n.id
                  ? html`<li class="note"><form data-form="note-edit" data-note="${n.id}">
                      <label for="note-edit-${n.id}" class="sr-only">Edit note</label>
                      <textarea id="note-edit-${n.id}" name="text" rows="3" maxlength="${LIMITS.note}" data-key="note-edit" data-counter="note-edit-count">${n.text}</textarea>
                      <div class="note-form-foot"><span class="muted mono" id="note-edit-count">${LIMITS.note - n.text.length} left</span>
                      <span class="btn-row"><button type="submit" class="btn btn-sm btn-primary">Save</button><button type="button" class="btn btn-sm btn-quiet" data-action="note-cancel">Cancel</button></span></div></form></li>`
                  : html`<li class="note"><p class="note-text">${n.text}</p>
                      <div class="note-foot"><time class="muted" datetime="${n.createdAt}">${formatDateTime(n.createdAt)}</time>
                      ${app.state.confirmNote === n.id
                        ? html`<span class="btn-row confirm-row"><span class="muted">Delete this note?</span>
                            <button type="button" class="btn btn-sm btn-danger" data-action="note-confirm" data-note="${n.id}" data-key="note-confirm">Delete</button>
                            <button type="button" class="btn btn-sm btn-quiet" data-action="note-keep">Keep</button></span>`
                        : html`<span class="btn-row"><button type="button" class="btn btn-sm btn-quiet" data-action="note-edit" data-note="${n.id}" data-key="note-edit-${n.id}" aria-label="Edit note from ${formatDateTime(n.createdAt)}">Edit</button>
                            <button type="button" class="btn btn-sm btn-quiet btn-danger-text" data-action="note-delete" data-note="${n.id}" data-key="note-del-${n.id}" aria-label="Delete note from ${formatDateTime(n.createdAt)}">Delete</button></span>`}
                      </div></li>`)}</ul>`
            : html`<p class="muted">No notes yet.</p>`}
        </div>
      </details>`;
  }

  function renderDiff(p, v) {
    const lines = diffLines(v.content, p.content);
    const st = diffStats(lines);
    if (!st.changed) return html`<p class="muted diff-note">Identical to the current text (only the title, model or tags differ).</p>`;
    return html`<div class="diff" role="group" aria-label="Changes since this version">
      <p class="muted diff-note">Changes since this version: <strong>${plural(st.added, 'line')} added</strong>, <strong>${plural(st.removed, 'line')} removed</strong>.</p>
      <pre class="diff-body">${lines.map((l) => html`<span class="diff-line diff-${l.type}"><span class="diff-mark" aria-hidden="true">${l.type === 'add' ? '+' : l.type === 'del' ? '−' : ' '}</span><span class="sr-only">${l.type === 'add' ? 'Added: ' : l.type === 'del' ? 'Removed: ' : ''}</span>${l.text || ' '}</span>`)}</pre></div>`;
  }

  function renderHistory(p, app) {
    const compare = app.state.compare;
    return html`
      <details class="fold" data-section="history" ${app.state.detailOpen.history ? raw('open') : ''}>
        <summary><span class="fold-title">${icon('history')}Version history</span><span class="fold-meta mono">${p.versions.length}</span></summary>
        <div class="fold-body">
          ${p.versions.length
            ? html`<p class="muted">Every edit to the title, text, model or tags keeps the previous version (the latest ${LIMITS.versions}). Restoring is an edit too, so you can always go back.</p>
              <ol class="versions">${p.versions.map((v, i) => html`
                <li class="version">
                  <div class="version-head">
                    <div><p class="version-title">${i === 0 ? 'Previous version' : 'Version ' + (p.versions.length - i)}<span class="muted"> · ${formatDateTime(v.savedAt)}</span></p>
                    <p class="muted version-sum">${v.model} · ≈ ${formatNumber(estimateTokens(v.content).tokens)} tokens${v.title !== p.title ? ' · titled “' + v.title + '”' : ''}</p></div>
                    <span class="btn-row">
                      <button type="button" class="btn btn-sm btn-quiet" data-action="compare" data-version="${v.id}" data-key="cmp-${v.id}" aria-expanded="${String(compare === v.id)}">${compare === v.id ? 'Hide changes' : 'Compare'}</button>
                      <button type="button" class="btn btn-sm" data-action="restore" data-version="${v.id}" data-key="res-${v.id}">${icon('undo')}Restore</button>
                    </span>
                  </div>
                  ${compare === v.id ? renderDiff(p, v) : ''}
                </li>`)}</ol>`
            : html`<p class="muted">No earlier versions yet. Edit this prompt and the previous text is kept here.</p>`}
        </div>
      </details>`;
  }

  function renderVariables(p, vars, values) {
    const result = renderTemplate(p.content, values);
    return html`
      <section class="panel" aria-labelledby="d-fill">
        <div class="section-head"><h3 id="d-fill">${icon('braces')}Fill in the variables</h3></div>
        <p class="muted">Values stay in this tab while the page is open. They are never written to the prompt or to storage.</p>
        <div class="var-fields">${vars.map((name, i) => html`
          <div class="field"><label for="var-${i}"><span class="var">{{${name}}}</span></label>
          <textarea id="var-${i}" rows="2" data-var="${name}" data-key="var-${i}" spellcheck="false">${values[name] || ''}</textarea></div>`)}</div>
        <div class="section-head result-head"><h4>Result</h4>
          <button type="button" class="btn btn-primary" data-action="copy-result" data-key="copy-result">${icon('copy')}Copy result</button></div>
        <pre class="prompt-text" id="resultText" tabindex="0" aria-label="Filled-in prompt">${highlightVariables(result.text)}</pre>
        <p class="muted" id="resultStatus">${result.missing.length ? plural(result.missing.length, 'variable') + ' still empty: ' + result.missing.map((m) => '{{' + m + '}}').join(', ') : 'All variables filled.'}</p>
      </section>`;
  }

  function render(app, p) {
    const vars = extractVariables(p.content);
    const values = app.state.vars[p.id] || {};
    const tokens = estimateTokens(p.content);
    return html`
      <div class="sheet-inner" data-id="${p.id}">
        <header class="sheet-head">
          <div class="sheet-title">
            <p class="eyebrow">${modelChip(p.model)}${p.sample ? html`<span class="badge">Sample</span>` : ''}</p>
            <h2 id="detailTitle" tabindex="-1">${p.title}</h2>
            <p class="muted">Edited <time datetime="${p.updatedAt}" title="${formatDateTime(p.updatedAt)}">${timeAgo(p.updatedAt)}</time> · ≈ ${formatNumber(tokens.tokens)} tokens · ${plural(vars.length, 'variable')}</p>
            ${p.tags.length ? html`<ul class="tag-list" aria-label="Tags">${p.tags.map((t) => html`<li><a class="tag" href="#/tag/${encodeURIComponent(t)}" data-action="close-detail">#${t}</a></li>`)}</ul>` : ''}
          </div>
          <div class="sheet-tools">
            <button type="button" class="icon-btn fav ${p.favorite ? 'on' : ''}" data-action="fav" data-id="${p.id}" data-key="d-fav" aria-pressed="${String(p.favorite)}" aria-label="Favorite">${icon('star', p.favorite ? 'filled' : '')}</button>
            <button type="button" class="icon-btn" data-action="close-detail" data-key="d-close" aria-label="Close">${icon('x')}</button>
          </div>
        </header>

        <div class="sheet-body">
          <section class="panel" aria-labelledby="d-prompt">
            <div class="section-head"><h3 id="d-prompt">Prompt</h3>
              <div class="btn-row">
                <button type="button" class="btn ${vars.length ? '' : 'btn-primary'}" data-action="copy" data-id="${p.id}" data-key="d-copy">${icon('copy')}Copy${vars.length ? ' template' : ''}</button>
                <button type="button" class="btn" data-action="edit" data-id="${p.id}" data-key="d-edit">${icon('edit')}Edit</button>
                <button type="button" class="btn" data-action="duplicate" data-id="${p.id}" data-key="d-dup">${icon('copy-plus')}Duplicate</button>
                <button type="button" class="btn btn-danger" data-action="delete" data-id="${p.id}" data-key="d-del">${icon('trash')}Delete</button>
              </div></div>
            <pre class="prompt-text" tabindex="0" aria-label="Prompt text">${highlightVariables(p.content)}</pre>
          </section>

          ${vars.length ? renderVariables(p, vars, values) : ''}

          <section class="panel" aria-labelledby="d-rate">
            <h3 id="d-rate">How well does it work?</h3>
            <div class="rate-row">
              <fieldset class="rating"><legend class="sr-only">Rating</legend>
                ${[1, 2, 3, 4, 5].map((n) => html`<input type="radio" name="rating" id="rate-${n}" value="${n}" data-key="rate-${n}" ${p.rating === n ? raw('checked') : ''}><label for="rate-${n}" title="${n} out of 5">${icon('star', n <= p.rating ? 'filled' : '')}<span class="sr-only">${n} ${n === 1 ? 'star' : 'stars'}</span></label>`)}
              </fieldset>
              ${p.rating ? html`<button type="button" class="btn btn-sm btn-quiet" data-action="clear-rating" data-key="clear-rating">Clear rating</button>` : html`<span class="muted">Not rated</span>`}
            </div>
            <p class="muted">${p.uses ? 'Copied ' + plural(p.uses, 'time') + (p.lastUsedAt ? ', last ' + timeAgo(p.lastUsedAt) : '') + '.' : 'Not copied yet.'}</p>
          </section>

          ${renderChecks(p, app)}
          ${renderNotes(p, app)}
          ${renderHistory(p, app)}
        </div>
        <p class="sr-only live" aria-live="polite"></p>
      </div>`;
  }

  PV.detail = { render };
})(globalThis);
