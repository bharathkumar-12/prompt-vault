/*
 * app.js — state, persistence, routing and event wiring.
 *
 * The library lives in `state.prompts` (plain data, see js/lib/data.js). Every
 * change goes through commit(), which saves it and re-renders. Destructive
 * actions are undoable with a toast instead of a confirm() dialog.
 */
(function (root) {
  'use strict';
  const PV = root.PV;
  const { data, search, samples, storage, template, views, detail, editor, importer } = PV;
  const { plural, formatDate, debounce } = PV.util;
  const ui = PV.ui;
  const { $, toast, announce, copyText, download, openDialog, closeDialogQuietly, setupDialog } = ui;

  const store = storage.createStore();

  const state = {
    prompts: [],
    filter: { type: 'all' },
    view: 'library',
    query: '',
    sort: 'updated',
    vars: {}, // per-prompt values for {{variables}}; memory only
    openId: null,
    editingNote: null,
    confirmNote: null,
    compare: null,
    detailOpen: { checks: true, notes: true, history: false },
    hasBackup: false,
    navOpen: false,
    notice: '', // one-off message that stays until dismissed (e.g. unreadable saved data)
    storageIssue: '', // set while saving is failing; clears itself once saving works
  };

  const app = { state, store, get, commit, savePrompt, openDetail, applyImport, storageBytes };
  PV.app = app;

  let els = {};
  const mobileQuery = root.matchMedia ? root.matchMedia('(max-width: 900px)') : { matches: false, addEventListener() {} };

  // ── Data ───────────────────────────────────────────────────────────────

  function get(id) {
    return state.prompts.find((p) => p.id === id) || null;
  }

  function storageBytes() {
    const raw = store.getRaw('library');
    const kb = raw ? raw.length / 1024 : 0;
    return kb < 10 ? kb.toFixed(1) + ' KB' : Math.round(kb) + ' KB';
  }

  /** Read the saved library, migrating the first version's data or seeding samples when there is none. */
  function load() {
    const saved = store.get('library', null);
    if (saved && Array.isArray(saved.prompts)) return { prompts: data.normalizeLibrary(saved.prompts).prompts, notices: [] };

    if (store.getRaw('library') != null) {
      // Present but unreadable: keep the bytes for recovery and start clean.
      store.setRaw('corrupt-' + Date.now(), store.getRaw('library'));
      return { prompts: [], notices: [{ kind: 'corrupt' }], save: true };
    }

    const legacy = store.readLegacy();
    if (Array.isArray(legacy) && legacy.length) {
      const { prompts, dropped } = data.normalizeLibrary(legacy);
      if (prompts.length) return { prompts, notices: [{ kind: 'migrated', count: prompts.length, dropped }], save: true };
    }
    return { prompts: samples.buildSamples(), notices: [], save: true };
  }

  function persist() {
    const res = store.set('library', { version: data.EXPORT_VERSION, prompts: state.prompts });
    state.storageIssue = res.ok
      ? store.persistent ? '' : 'Your browser is blocking local storage, so changes will be lost when this tab closes. Use Export to keep a copy.'
      : res.error === 'quota'
        ? 'Your browser’s storage is full, so the latest change was not saved. Export your library to keep a copy, then remove some prompts.'
        : 'The latest change could not be saved. Export your library to keep a copy.';
    showBanner();
  }

  function showBanner() {
    const message = state.storageIssue || state.notice;
    els.banner.hidden = !message;
    $('.banner-text', els.banner).textContent = message;
  }

  function commit(next) {
    state.prompts = next;
    persist();
    render();
  }

  function replace(id, fn) {
    return state.prompts.map((p) => (p.id === id ? fn(p) : p));
  }

  function undoable(message, previous) {
    toast(message, {
      action: 'Undo',
      timeout: 9000,
      onAction() {
        commit(previous);
        announce('Undone.');
      },
    });
  }

  // ── Actions ────────────────────────────────────────────────────────────

  function savePrompt(id, fields) {
    if (!id) {
      const created = data.createPrompt(fields);
      commit([created].concat(state.prompts));
      return created;
    }
    const current = get(id);
    const next = data.editPrompt(current, fields);
    if (next === current) {
      toast('No changes to save.');
      return current;
    }
    commit(replace(id, () => next));
    toast('Changes saved. The previous version is in History.');
    return next;
  }

  function toggleFavorite(id) {
    const p = get(id);
    if (!p) return;
    commit(replace(id, data.toggleFavorite));
    announce(p.favorite ? 'Removed from favorites.' : 'Added to favorites.');
  }

  async function copyPrompt(id) {
    const p = get(id);
    if (!p) return;
    const ok = await copyText(p.content);
    if (!ok) return toast('Copy failed. Select the text and copy it manually.', { tone: 'error' });
    commit(replace(id, (x) => data.markUsed(x)));
    toast('Copied “' + p.title + '”.');
  }

  async function copyResult(id) {
    const p = get(id);
    if (!p) return;
    const { text, missing } = template.renderTemplate(p.content, state.vars[id] || {});
    const ok = await copyText(text);
    if (!ok) return toast('Copy failed. Select the result and copy it manually.', { tone: 'error' });
    commit(replace(id, (x) => data.markUsed(x)));
    toast(missing.length ? 'Copied, but ' + plural(missing.length, 'variable') + ' still empty.' : 'Copied the filled-in prompt.');
  }

  function deletePrompt(id) {
    const p = get(id);
    if (!p) return;
    const before = state.prompts;
    closeDetailQuietly();
    commit(state.prompts.filter((x) => x.id !== id));
    delete state.vars[id];
    const heading = $('#pageTitle');
    if (heading) heading.focus({ preventScroll: true });
    undoable('Deleted “' + p.title + '”.', before);
  }

  function duplicatePrompt(id) {
    const p = get(id);
    if (!p) return;
    const copy = data.duplicatePrompt(p);
    commit([copy].concat(state.prompts));
    closeDetailQuietly();
    toast('Duplicated as “' + copy.title + '”.', { action: 'Open', onAction: () => openDetail(copy.id) });
  }

  function addSamples() {
    const before = state.prompts;
    const res = data.applyImport(before, samples.buildSamples(), 'skip');
    if (!res.added) return toast('The sample prompts are already in your library.');
    commit(res.prompts);
    undoable('Added ' + plural(res.added, 'sample prompt') + '.', before);
  }

  function applyImport(job, strategy) {
    const before = state.prompts;
    const res = data.applyImport(before, job.prompts, strategy);
    if (!res.added && !res.replaced && !res.copied) {
      toast('Nothing new to import: every prompt in “' + job.fileName + '” is already in your library.');
      return;
    }
    store.set('backup', { savedAt: new Date().toISOString(), prompts: before });
    state.hasBackup = true;
    commit(res.prompts);
    const parts = [];
    if (res.added) parts.push(res.added + ' added');
    if (res.replaced) parts.push(res.replaced + ' replaced');
    if (res.copied) parts.push(res.copied + ' added as copies');
    if (res.skipped) parts.push(res.skipped + ' kept as they were');
    if (job.dropped) parts.push(job.dropped + ' skipped (no title or text)');
    undoable('Imported from “' + job.fileName + '”: ' + parts.join(', ') + '.', before);
  }

  function restoreBackup() {
    const backup = store.get('backup', null);
    if (!backup || !Array.isArray(backup.prompts)) return;
    const before = state.prompts;
    store.set('backup', { savedAt: new Date().toISOString(), prompts: before });
    commit(data.normalizeLibrary(backup.prompts).prompts);
    undoable('Restored the backup from ' + formatDate(backup.savedAt) + '.', before);
  }

  function exportLibrary() {
    if (!state.prompts.length) return toast('There is nothing to export yet.');
    const d = new Date();
    const stamp = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    download('prompt-vault-' + stamp + '.json', JSON.stringify(data.buildExport(state.prompts), null, 2));
    toast('Exported ' + plural(state.prompts.length, 'prompt') + '.');
  }

  // ── Rendering ──────────────────────────────────────────────────────────

  function rerender(container, markup) {
    const key = ui.activeKey(container);
    container.innerHTML = String(markup);
    if (key) ui.focusKey(container, key);
  }

  function selection() {
    const q = search.parseQuery(state.query);
    const list = search.selectPrompts(state.prompts, { filter: state.filter, query: q, sort: state.sort });
    return { q, list };
  }

  function render() {
    rerender(els.sidebar, views.renderSidebar(app));
    if (state.view === 'insights') rerender(els.view, views.renderInsights(app));
    else {
      const { q, list } = selection();
      rerender(els.view, views.renderLibrary(app, list, q));
    }
    syncDetail();
  }

  function syncDetail() {
    if (!state.openId) return;
    const p = get(state.openId);
    if (!p) {
      closeDetailQuietly();
      return;
    }
    const body = $('.sheet-body', els.detail);
    const top = body ? body.scrollTop : 0;
    rerender(els.detail, detail.render(app, p));
    const next = $('.sheet-body', els.detail);
    if (next) next.scrollTop = top;
  }

  function openDetail(id) {
    if (!get(id)) return;
    state.openId = id;
    state.editingNote = state.confirmNote = state.compare = null;
    state.detailOpen = { checks: true, notes: true, history: false };
    els.detail.innerHTML = String(detail.render(app, get(id)));
    openDialog(els.detail);
    $('#detailTitle', els.detail).focus({ preventScroll: true });
  }

  function closeDetailQuietly() {
    state.openId = null;
    closeDialogQuietly(els.detail);
  }

  function pageName() {
    if (state.view === 'insights') return 'Insights';
    return views.pageTitle(state.filter).title;
  }

  // ── Routing ────────────────────────────────────────────────────────────

  function route(fromUser) {
    const [a, b] = location.hash.replace(/^#\/?/, '').split('/');
    let value = '';
    try {
      value = decodeURIComponent(b || '');
    } catch {
      value = '';
    }
    state.view = 'library';
    state.filter = { type: 'all' };
    if (a === 'insights') state.view = 'insights';
    else if (a === 'favorites' || a === 'recent') state.filter = { type: a };
    else if ((a === 'model' || a === 'tag') && value) state.filter = { type: a, value };

    setNav(false, false);
    render();
    document.title = pageName() + ' · Prompt Vault';
    if (fromUser) {
      window.scrollTo(0, 0);
      const h = $('#pageTitle');
      if (h) h.focus({ preventScroll: true });
      announce(pageName());
    }
  }

  // ── Mobile navigation ──────────────────────────────────────────────────

  function setNav(open, moveFocus) {
    const mobile = mobileQuery.matches;
    state.navOpen = open && mobile;
    document.body.classList.toggle('nav-open', state.navOpen);
    els.navToggle.setAttribute('aria-expanded', String(state.navOpen));
    els.navToggle.setAttribute('aria-label', state.navOpen ? 'Close menu' : 'Open menu');
    els.sidebar.inert = mobile && !state.navOpen;
    els.mainCol.inert = state.navOpen;
    els.scrim.hidden = !state.navOpen;
    if (moveFocus !== false) {
      if (state.navOpen) $('a, button', els.sidebar).focus();
      else if (mobile) els.navToggle.focus();
    }
  }

  // ── Events ─────────────────────────────────────────────────────────────

  const actions = {
    new: () => editor.open(null),
    open: (el) => openDetail(el.dataset.id),
    fav: (el) => toggleFavorite(el.dataset.id || state.openId),
    copy: (el) => copyPrompt(el.dataset.id),
    'copy-result': () => copyResult(state.openId),
    edit: (el) => {
      const id = el.dataset.id;
      closeDetailQuietly();
      editor.open(id);
    },
    duplicate: (el) => duplicatePrompt(el.dataset.id),
    delete: (el) => deletePrompt(el.dataset.id),
    'close-detail': () => $('#detailDialog').close(),
    'clear-rating': () => {
      commit(replace(state.openId, (p) => data.setRating(p, 0)));
      announce('Rating cleared.');
    },
    'note-edit': (el) => {
      state.editingNote = el.dataset.note;
      state.confirmNote = null;
      syncDetail();
      ui.focusKey(els.detail, 'note-edit');
    },
    'note-cancel': () => {
      const id = state.editingNote;
      state.editingNote = null;
      syncDetail();
      ui.focusKey(els.detail, 'note-edit-' + id);
    },
    'note-delete': (el) => {
      state.confirmNote = el.dataset.note;
      state.editingNote = null;
      syncDetail();
      ui.focusKey(els.detail, 'note-confirm');
    },
    'note-keep': () => {
      const id = state.confirmNote;
      state.confirmNote = null;
      syncDetail();
      ui.focusKey(els.detail, 'note-del-' + id);
    },
    'note-confirm': (el) => {
      state.confirmNote = null;
      commit(replace(state.openId, (p) => data.removeNote(p, el.dataset.note)));
      ui.focusKey(els.detail, 'note-new');
      announce('Note deleted.');
    },
    compare: (el) => {
      state.compare = state.compare === el.dataset.version ? null : el.dataset.version;
      syncDetail();
    },
    restore: (el) => {
      commit(replace(state.openId, (p) => data.restoreVersion(p, el.dataset.version)));
      state.compare = null;
      syncDetail();
      announce('Version restored. The text you replaced is now in history.');
    },
    import: () => importer.pick(),
    export: exportLibrary,
    samples: addSamples,
    'restore-backup': restoreBackup,
    shortcuts: () => openDialog(els.shortcuts),
    'close-shortcuts': () => els.shortcuts.close(),
    'clear-search': () => {
      els.search.value = '';
      state.query = '';
      render();
      els.search.focus();
    },
    'nav-toggle': () => setNav(!state.navOpen),
    'dismiss-banner': () => {
      state.notice = state.storageIssue = '';
      showBanner();
    },
  };

  function onClick(e) {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const fn = actions[el.dataset.action];
    if (!fn) return;
    // Tag links navigate on their own; the action only closes the sheet.
    if (el.tagName !== 'A') e.preventDefault();
    fn(el, e);
  }

  function onSubmit(e) {
    if (e.target.matches('.search')) return e.preventDefault();
    const form = e.target.closest('form[data-form]');
    if (!form) return;
    e.preventDefault();
    const text = new FormData(form).get('text');
    if (form.dataset.form === 'note-add') {
      if (!String(text).trim()) return announce('Write something first.');
      commit(replace(state.openId, (p) => data.addNote(p, text)));
      ui.focusKey(els.detail, 'note-new');
      announce('Note added.');
    } else if (form.dataset.form === 'note-edit') {
      commit(replace(state.openId, (p) => data.updateNote(p, form.dataset.note, text)));
      state.editingNote = null;
      syncDetail();
      ui.focusKey(els.detail, 'note-edit-' + form.dataset.note);
      announce('Note saved.');
    }
  }

  function onDetailInput(e) {
    const t = e.target;
    if (t.dataset.var) {
      const id = state.openId;
      state.vars[id] = Object.assign({}, state.vars[id], { [t.dataset.var]: t.value });
      const { text, missing } = template.renderTemplate(get(id).content, state.vars[id]);
      $('#resultText', els.detail).innerHTML = String(template.highlightVariables(text));
      $('#resultStatus', els.detail).textContent = missing.length
        ? plural(missing.length, 'variable') + ' still empty: ' + missing.map((m) => '{{' + m + '}}').join(', ')
        : 'All variables filled.';
    } else if (t.dataset.counter) {
      const max = Number(t.getAttribute('maxlength')) || 500;
      $('#' + t.dataset.counter, els.detail).textContent = max - t.value.length + ' left';
    }
  }

  function onDetailChange(e) {
    if (e.target.name === 'rating') {
      const value = Number(e.target.value);
      commit(replace(state.openId, (p) => data.setRating(p, value)));
      announce('Rated ' + plural(value, 'star') + '.');
    }
  }

  function isTyping(el) {
    return el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));
  }

  function onKey(e) {
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'Escape' && state.navOpen) return setNav(false);
    if (isTyping(document.activeElement) || $('dialog[open]')) return;
    if (e.key === '/') {
      e.preventDefault();
      els.search.focus();
      els.search.select();
    } else if (e.key === 'n') {
      e.preventDefault();
      editor.open(null);
    } else if (e.key === '?') {
      e.preventDefault();
      openDialog(els.shortcuts);
    }
  }

  const onSearch = debounce(() => {
    state.query = els.search.value;
    if (state.view === 'insights') {
      location.hash = '#/';
      return;
    }
    render();
    const { list } = selection();
    announce(state.query.trim() ? plural(list.length, 'prompt') + ' match' + (list.length === 1 ? 'es' : '') + '.' : 'Search cleared.');
  }, 120);

  function init() {
    els = {
      sidebar: $('#sidebar'), view: $('#view'), detail: $('#detailDialog'), shortcuts: $('#shortcutsDialog'),
      search: $('#searchInput'), banner: $('#banner'), navToggle: $('#navToggle'), mainCol: $('#mainCol'), scrim: $('#scrim'),
    };

    const prefs = store.get('prefs', {});
    if (prefs && search.SORTS[prefs.sort]) state.sort = prefs.sort;

    const loaded = load();
    state.prompts = loaded.prompts;
    if (loaded.save) persist();
    else if (!store.persistent) persist();
    state.hasBackup = !!store.get('backup', null);

    setupDialog(els.detail);
    setupDialog(els.shortcuts);
    els.detail.addEventListener('close', () => {
      state.openId = null;
    });
    els.detail.addEventListener('input', onDetailInput);
    els.detail.addEventListener('change', onDetailChange);
    els.detail.addEventListener('toggle', (e) => {
      const key = e.target.dataset && e.target.dataset.section;
      if (key) state.detailOpen[key] = e.target.open;
    }, true);

    editor.init();
    importer.init();

    document.addEventListener('click', onClick);
    document.addEventListener('submit', onSubmit);
    document.addEventListener('keydown', onKey);
    els.scrim.addEventListener('click', () => setNav(false));
    els.search.addEventListener('input', onSearch);
    els.view.addEventListener('change', (e) => {
      if (e.target.id === 'sortSelect') {
        state.sort = e.target.value;
        store.set('prefs', { sort: state.sort });
        render();
      }
    });
    window.addEventListener('hashchange', () => route(true));
    mobileQuery.addEventListener('change', () => setNav(false, false));
    window.addEventListener('storage', (e) => {
      if (e.key !== storage.PREFIX + 'library') return;
      const fresh = store.get('library', null);
      if (fresh && Array.isArray(fresh.prompts)) {
        state.prompts = data.normalizeLibrary(fresh.prompts).prompts;
        render();
      }
    });

    route(false);

    for (const n of loaded.notices) {
      if (n.kind === 'migrated') {
        toast('Moved ' + plural(n.count, 'prompt') + ' over from the previous version of Prompt Vault. The old data was left untouched.', { timeout: 10000 });
      } else if (n.kind === 'corrupt') {
        state.notice = 'Your saved library could not be read, so Prompt Vault started empty. The unreadable data was kept in this browser under a “corrupt-…” key in case it can be recovered.';
        showBanner();
      }
    }
    root.document.documentElement.dataset.ready = 'true';
  }

  init();
})(globalThis);
