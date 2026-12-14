/*
 * importer.js — importing a library file. Clean files are merged straight in
 * (with Undo); files whose IDs clash with existing prompts ask what to do first.
 */
(function (root) {
  'use strict';
  const PV = (root.PV = root.PV || {});
  const { html, plural } = PV.util;
  const { $, icon, openDialog, setupDialog, closeDialogQuietly } = PV.ui;
  const { parseImport, planImport, LIMITS } = PV.data;

  let dialog;
  let input;
  let pending = null;

  function showError(fileName, message) {
    pending = null;
    dialog.innerHTML = String(html`
      <div class="modal-inner">
        <header class="sheet-head"><div class="sheet-title"><p class="eyebrow">Import</p><h2 id="importTitle" tabindex="-1">Couldn’t import${fileName ? ' “' + fileName + '”' : ''}</h2></div>
        <div class="sheet-tools"><button type="button" class="icon-btn" data-action="import-close" aria-label="Close">${icon('x')}</button></div></header>
        <div class="sheet-body"><p class="notice notice-error" role="alert">${icon('alert')}<span>${message}</span></p>
        <p class="muted">Your library was not changed. Prompt Vault reads its own exports (any version), a plain JSON list of prompts, and files from the first version of the app.</p></div>
        <footer class="sheet-foot"><div class="btn-row foot-actions"><button type="button" class="btn" data-action="import-retry">Choose another file</button><button type="button" class="btn btn-primary" data-action="import-close" data-key="import-ok">Close</button></div></footer>
        <p class="sr-only live" aria-live="polite"></p>
      </div>`);
    openDialog(dialog);
    $('[data-key="import-ok"]', dialog).focus();
  }

  function showChoice(app) {
    const { fileName, plan, dropped, prompts } = pending;
    const c = plan.conflicts.length;
    dialog.innerHTML = String(html`
      <form class="modal-inner" id="importForm">
        <header class="sheet-head"><div class="sheet-title"><p class="eyebrow">Import</p><h2 id="importTitle" tabindex="-1">Import “${fileName}”</h2></div>
        <div class="sheet-tools"><button type="button" class="icon-btn" data-action="import-close" aria-label="Close">${icon('x')}</button></div></header>
        <div class="sheet-body">
          <p><strong>${plural(prompts.length, 'prompt')}</strong> found: ${plan.fresh.length} new, ${c} already in your library (same ID).</p>
          ${dropped ? html`<p class="muted">${plural(dropped, 'entry', 'entries')} skipped because they had no title or prompt text.</p>` : ''}
          <fieldset class="choices">
            <legend>What should happen to the ${plural(c, 'prompt')} that already exist${c === 1 ? 's' : ''}?</legend>
            <label class="choice"><input type="radio" name="strategy" value="skip" checked><span><strong>Keep mine</strong><small>Only the ${plan.fresh.length} new prompts are added.</small></span></label>
            <label class="choice"><input type="radio" name="strategy" value="replace"><span><strong>Replace with the imported version</strong><small>The imported text wins. The replaced version is not added to history, but Undo and Restore backup bring it back.</small></span></label>
            <label class="choice"><input type="radio" name="strategy" value="copy"><span><strong>Keep both</strong><small>Imported duplicates are added as separate prompts with new IDs.</small></span></label>
          </fieldset>
          <p class="muted">A backup of your current library is saved first.</p>
        </div>
        <footer class="sheet-foot"><div class="btn-row foot-actions"><button type="button" class="btn btn-quiet" data-action="import-close">Cancel</button><button type="submit" class="btn btn-primary" data-key="import-go">${icon('upload')}Import</button></div></footer>
        <p class="sr-only live" aria-live="polite"></p>
      </form>`);
    openDialog(dialog);
    $('input[name="strategy"]', dialog).focus();
  }

  async function onFile() {
    const file = input.files && input.files[0];
    if (!file) return;
    const app = PV.app;
    if (file.size > LIMITS.importBytes) {
      showError(file.name, 'The file is ' + (file.size / 1048576).toFixed(1) + ' MB; the limit is ' + LIMITS.importBytes / 1048576 + ' MB.');
      input.value = '';
      return;
    }
    let text;
    try {
      text = await file.text();
    } catch {
      showError(file.name, 'The file could not be read.');
      return;
    } finally {
      input.value = '';
    }
    const parsed = parseImport(text);
    if (!parsed.ok) {
      showError(file.name, parsed.error);
      return;
    }
    const plan = planImport(app.state.prompts, parsed.prompts);
    pending = { fileName: file.name, prompts: parsed.prompts, dropped: parsed.dropped, plan };
    if (plan.conflicts.length === 0) {
      app.applyImport(pending, 'skip');
      pending = null;
    } else {
      showChoice(app);
    }
  }

  function init() {
    dialog = $('#importDialog');
    input = $('#importFile');
    setupDialog(dialog);
    input.addEventListener('change', onFile);
    dialog.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action]');
      if (!btn) return;
      if (btn.dataset.action === 'import-close') {
        pending = null;
        dialog.close();
      } else if (btn.dataset.action === 'import-retry') {
        closeDialogQuietly(dialog);
        pick();
      }
    });
    dialog.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!pending) return;
      const strategy = new FormData(e.target).get('strategy') || 'skip';
      const job = pending;
      pending = null;
      closeDialogQuietly(dialog);
      PV.app.applyImport(job, strategy);
    });
  }

  function pick() {
    input.value = '';
    input.click();
  }

  PV.importer = { init, pick };
})(globalThis);
