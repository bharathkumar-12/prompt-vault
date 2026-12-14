/*
 * views.js — markup for the sidebar, the library (toolbar + cards) and the
 * Insights page. Every function returns html`` so values are escaped by default.
 */
(function (root) {
  'use strict';
  const PV = (root.PV = root.PV || {});
  const { html, raw, plural, timeAgo, formatDateTime, formatNumber } = PV.util;
  const { icon } = PV.ui;
  const { highlightVariables, extractVariables, estimateTokens } = PV.template;
  const { highlight, RECENT_LIMIT } = PV.search;
  const { facets, insights } = PV.data;

  const SORT_LABELS = {
    updated: 'Last edited',
    created: 'Newest first',
    rating: 'Highest rated',
    used: 'Most copied',
    title: 'Title A–Z',
  };

  // ── Shared bits ──────────────────────────────────────────────────────────

  function hashHue(text) {
    let h = 0;
    for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) >>> 0;
    return h % 360;
  }

  /** Model name with a small colour dot. The dot is decoration; the name is the information. */
  function modelChip(model) {
    return html`<span class="chip chip-model"><span class="dot" style="--hue:${hashHue(model)}" aria-hidden="true"></span>${model}</span>`;
  }

  function stars(rating) {
    if (!rating) return html`<span class="stars stars-empty">Not rated</span>`;
    return html`<span class="stars" role="img" aria-label="Rated ${rating} out of 5">${[1, 2, 3, 4, 5].map((n) => icon('star', n <= rating ? 'filled' : ''))}</span>`;
  }

  function hrefFor(filter, view) {
    if (view === 'insights') return '#/insights';
    switch (filter.type) {
      case 'favorites': return '#/favorites';
      case 'recent': return '#/recent';
      case 'model': return '#/model/' + encodeURIComponent(filter.value);
      case 'tag': return '#/tag/' + encodeURIComponent(filter.value);
      default: return '#/';
    }
  }

  function sameFilter(a, b) {
    return a.type === b.type && (a.value || '') === (b.value || '');
  }

  // ── Sidebar ──────────────────────────────────────────────────────────────

  function navLink(app, label, filter, count, iconName) {
    const { view, filter: current } = app.state;
    const isCurrent = view === 'library' && sameFilter(current, filter);
    return html`<a class="nav-link" href="${hrefFor(filter, 'library')}" data-key="nav-${filter.type}-${filter.value || ''}" aria-current="${isCurrent ? 'page' : 'false'}">
      ${iconName ? icon(iconName) : ''}<span class="nav-label">${label}</span><span class="count">${count}</span></a>`;
  }

  function renderSidebar(app) {
    const { prompts, view, filter } = app.state;
    const f = facets(prompts);
    const favorites = prompts.filter((p) => p.favorite).length;
    const TAG_LIMIT = 10;
    const tagLink = (t) => navLink(app, '#' + t.name, { type: 'tag', value: t.name }, t.count);
    const bytes = app.storageBytes();

    return html`
      <div class="brand">
        <span class="brand-mark" aria-hidden="true">${icon('terminal')}</span>
        <span><span class="brand-name">Prompt Vault</span><span class="brand-sub">Your reusable prompts</span></span>
      </div>
      <button type="button" class="btn btn-primary btn-block" data-action="new" data-key="new-prompt">${icon('plus')}New prompt</button>

      <nav aria-label="Library">
        <ul class="nav-list">
          <li>${navLink(app, 'All prompts', { type: 'all' }, prompts.length, 'library')}</li>
          <li>${navLink(app, 'Favorites', { type: 'favorites' }, favorites, 'star')}</li>
          <li>${navLink(app, 'Recent', { type: 'recent' }, Math.min(prompts.length, RECENT_LIMIT), 'clock')}</li>
          <li><a class="nav-link" href="#/insights" data-key="nav-insights" aria-current="${view === 'insights' ? 'page' : 'false'}">${icon('chart')}<span class="nav-label">Insights</span></a></li>
        </ul>

        ${f.models.length
          ? html`<h2 class="nav-heading">Models</h2>
            <ul class="nav-list">${f.models.map((m) => html`<li>${navLink(app, m.name, { type: 'model', value: m.name }, m.count)}</li>`)}</ul>`
          : ''}

        ${f.tags.length
          ? html`<h2 class="nav-heading">Tags</h2>
            <ul class="nav-list">${f.tags.slice(0, TAG_LIMIT).map((t) => html`<li>${tagLink(t)}</li>`)}</ul>
            ${f.tags.length > TAG_LIMIT
              ? html`<details class="nav-more" ${f.tags.slice(TAG_LIMIT).some((t) => filter.type === 'tag' && filter.value === t.name) ? raw('open') : ''}>
                  <summary>${f.tags.length - TAG_LIMIT} more tags</summary>
                  <ul class="nav-list">${f.tags.slice(TAG_LIMIT).map((t) => html`<li>${tagLink(t)}</li>`)}</ul></details>`
              : ''}`
          : ''}
      </nav>

      <div class="sidebar-foot">
        <button type="button" class="link-btn" data-action="samples" data-key="add-samples">${icon('sparkles')}Add sample prompts</button>
        ${app.state.hasBackup ? html`<button type="button" class="link-btn" data-action="restore-backup" data-key="restore-backup">${icon('undo')}Restore backup</button>` : ''}
        <button type="button" class="link-btn" data-action="shortcuts" data-key="shortcuts">${icon('keyboard')}Shortcuts &amp; search tips</button>
        <p class="storage-note">${app.store.persistent
          ? html`${icon('check-circle')}Saved in this browser · ${bytes}`
          : html`${icon('alert')}Not being saved`}</p>
      </div>`;
  }

  // ── Library ──────────────────────────────────────────────────────────────

  function pageTitle(filter) {
    switch (filter.type) {
      case 'favorites': return { title: 'Favorites', lede: 'Prompts you starred.' };
      case 'recent': return { title: 'Recent', lede: 'The ' + RECENT_LIMIT + ' prompts you edited or copied most recently.' };
      case 'model': return { title: filter.value, lede: 'Prompts written for this model.' };
      case 'tag': return { title: '#' + filter.value, lede: 'Prompts tagged “' + filter.value + '”.' };
      default: return { title: 'All prompts', lede: 'Everything you have saved. Open a prompt to fill in its variables and copy it.' };
    }
  }

  /** Where in the prompt to start the preview so a search hit is visible. */
  function snippet(content, terms, max) {
    const flat = content.replace(/\n{3,}/g, '\n\n');
    let start = 0;
    if (terms.length) {
      const lower = flat.toLowerCase();
      const hits = terms.map((t) => lower.indexOf(t)).filter((i) => i >= 0);
      if (hits.length) {
        const first = Math.min(...hits);
        if (first > max - 60) start = Math.max(0, first - 60);
      }
    }
    return (start > 0 ? '… ' : '') + flat.slice(start, start + max) + (start + max < flat.length ? ' …' : '');
  }

  function renderCard(p, q) {
    const terms = q.terms;
    const vars = extractVariables(p.content);
    const text = snippet(p.content, terms, 260);
    const preview = terms.length ? highlight(text, terms) : highlightVariables(text);
    return html`
      <li>
        <article class="card" data-id="${p.id}">
          <div class="card-top">
            <h2 class="card-title"><button type="button" class="card-open" data-action="open" data-id="${p.id}" data-key="open-${p.id}">${terms.length ? highlight(p.title, terms) : p.title}</button></h2>
            <button type="button" class="icon-btn fav ${p.favorite ? 'on' : ''}" data-action="fav" data-id="${p.id}" data-key="fav-${p.id}" aria-pressed="${String(p.favorite)}" aria-label="Favorite: ${p.title}">${icon('star', p.favorite ? 'filled' : '')}</button>
          </div>
          <p class="card-meta">${modelChip(p.model)}<span class="muted"><time datetime="${p.updatedAt}" title="${formatDateTime(p.updatedAt)}">Edited ${timeAgo(p.updatedAt)}</time></span>${p.sample ? html`<span class="badge">Sample</span>` : ''}</p>
          <pre class="card-preview"><span class="clamp">${preview}</span></pre>
          ${p.tags.length ? html`<ul class="tag-list" aria-label="Tags">${p.tags.map((t) => html`<li><a class="tag" href="#/tag/${encodeURIComponent(t)}">#${t}</a></li>`)}</ul>` : ''}
          <div class="card-foot">
            ${stars(p.rating)}
            <span class="muted mono">≈ ${formatNumber(estimateTokens(p.content).tokens)} tok</span>
            ${vars.length ? html`<span class="muted mono" title="${vars.map((v) => '{{' + v + '}}').join(', ')}">${plural(vars.length, 'variable')}</span>` : ''}
            <button type="button" class="btn btn-quiet btn-sm card-copy" data-action="copy" data-id="${p.id}" data-key="copy-${p.id}" aria-label="Copy prompt: ${p.title}">${icon('copy')}Copy</button>
          </div>
        </article>
      </li>`;
  }

  function emptyState(app, list, q) {
    const { prompts, filter } = app.state;
    if (!prompts.length) {
      return html`<div class="empty">
        <span class="empty-icon" aria-hidden="true">${icon('terminal')}</span>
        <h2>Your vault is empty</h2>
        <p>Save the prompts you keep rewriting: give each one a model, tags and optional {{variables}}, and it will be one click away.</p>
        <div class="btn-row"><button type="button" class="btn btn-primary" data-action="new" data-key="empty-new">${icon('plus')}Write a prompt</button>
        <button type="button" class="btn" data-action="samples" data-key="empty-samples">${icon('sparkles')}Add sample prompts</button></div></div>`;
    }
    if (q.active) {
      return html`<div class="empty">
        <span class="empty-icon" aria-hidden="true">${icon('search')}</span>
        <h2>No prompts match</h2>
        <p>Nothing matches “${app.state.query}”${filter.type !== 'all' ? ' in this view' : ''}.</p>
        <p class="hint">Search looks at titles, prompt text, models, tags and notes. Narrow it down with <code>tag:code</code>, <code>model:gpt</code>, <code>rating:&gt;=4</code> or <code>is:favorite</code>.</p>
        <div class="btn-row"><button type="button" class="btn" data-action="clear-search" data-key="clear-search">Clear search</button></div></div>`;
    }
    const msgs = {
      favorites: ['No favorites yet', 'Star a prompt and it will be pinned here.'],
      recent: ['Nothing recent', 'Prompts you edit or copy will show up here.'],
    };
    const [title, body] = msgs[filter.type] || ['Nothing here', 'No prompts in this view yet.'];
    return html`<div class="empty"><span class="empty-icon" aria-hidden="true">${icon('library')}</span><h2>${title}</h2><p>${body}</p>
      <div class="btn-row"><a class="btn" href="#/">Show all prompts</a></div></div>`;
  }

  function renderLibrary(app, list, q) {
    const { prompts, filter, sort } = app.state;
    const info = pageTitle(filter);
    const s = insights(prompts);
    const showing = list.length;
    const countText = q.active
      ? plural(showing, 'prompt') + ' match' + (showing === 1 ? 'es' : '')
      : filter.type === 'all' ? plural(prompts.length, 'prompt') : showing + ' of ' + plural(prompts.length, 'prompt');

    return html`
      <div class="page-head">
        <div>
          <p class="eyebrow">Library</p>
          <h1 id="pageTitle" tabindex="-1">${info.title}</h1>
          <p class="lede">${info.lede}</p>
        </div>
        <dl class="stats">
          <div><dt>Prompts</dt><dd>${prompts.length}</dd></div>
          <div><dt>Avg rating</dt><dd>${s.avgRating == null ? '—' : s.avgRating.toFixed(1)}</dd></div>
          <div><dt>Templates</dt><dd>${s.templates}</dd></div>
        </dl>
      </div>
      <div class="toolbar">
        <p class="result-count">${countText}</p>
        <label class="sort"><span>Sort by</span>
          <select id="sortSelect" data-key="sort">${Object.entries(SORT_LABELS).map(([value, label]) => html`<option value="${value}" ${sort === value ? raw('selected') : ''}>${label}</option>`)}</select>
        </label>
      </div>
      ${list.length ? html`<ul class="cards" role="list">${list.map((p) => renderCard(p, q))}</ul>` : emptyState(app, list, q)}`;
  }

  // ── Insights ─────────────────────────────────────────────────────────────

  function barRow(label, value, max, valueText, extra) {
    const pct = max > 0 ? Math.round((value / max) * 100) : 0;
    return html`<li class="bar-row"><span class="bar-label">${label}</span>
      <span class="bar-track" aria-hidden="true"><span class="bar-fill" style="width:${pct}%"></span></span>
      <span class="bar-value mono">${valueText == null ? value : valueText}</span>${extra || ''}</li>`;
  }

  function promptLink(p, extra) {
    return html`<li class="list-row"><button type="button" class="link-btn" data-action="open" data-id="${p.id}" data-key="ins-open-${p.id}">${p.title}</button><span class="muted">${extra}</span></li>`;
  }

  function renderInsights(app) {
    const { prompts } = app.state;
    const s = insights(prompts);

    if (!prompts.length) {
      return html`<div class="page-head"><div><p class="eyebrow">Insights</p><h1 id="pageTitle" tabindex="-1">Insights</h1></div></div>
        <div class="empty"><span class="empty-icon" aria-hidden="true">${icon('chart')}</span><h2>Nothing to measure yet</h2>
        <p>Insights are calculated from your own prompts, ratings and copies. Add a few and they will appear here.</p>
        <div class="btn-row"><button type="button" class="btn btn-primary" data-action="new" data-key="empty-new">${icon('plus')}Write a prompt</button>
        <button type="button" class="btn" data-action="samples" data-key="empty-samples">${icon('sparkles')}Add sample prompts</button></div></div>`;
    }

    const maxDist = Math.max(...s.ratingDist);
    const maxModel = Math.max(...s.models.map((m) => m.count));
    const topTags = s.tags.slice(0, 8);
    const maxTag = topTags.length ? topTags[0].count : 0;
    const totalCopies = prompts.reduce((n, p) => n + p.uses, 0);

    return html`
      <div class="page-head">
        <div><p class="eyebrow">Insights</p><h1 id="pageTitle" tabindex="-1">How your library is doing</h1>
        <p class="lede">Calculated in your browser from your own prompts, ratings and copies. Nothing leaves this device.</p></div>
      </div>

      <dl class="tiles">
        <div class="tile"><dt>Prompts</dt><dd>${s.total}</dd><dd class="tile-note">${s.favorites} favorited</dd></div>
        <div class="tile"><dt>Average rating</dt><dd>${s.avgRating == null ? '—' : s.avgRating.toFixed(1)}</dd><dd class="tile-note">${s.ratedCount} of ${s.total} rated</dd></div>
        <div class="tile"><dt>Templates</dt><dd>${s.templates}</dd><dd class="tile-note">have {{variables}}</dd></div>
        <div class="tile"><dt>Typical size</dt><dd>${formatNumber(s.avgTokens)}<small> tok</small></dd><dd class="tile-note">≈ ${formatNumber(s.totalTokens)} in total</dd></div>
        <div class="tile"><dt>Copies</dt><dd>${formatNumber(totalCopies)}</dd><dd class="tile-note">${plural(prompts.filter((p) => p.uses > 0).length, 'prompt')} used</dd></div>
      </dl>

      <div class="insight-grid">
        <section class="panel" aria-labelledby="ins-ratings">
          <h2 id="ins-ratings">Ratings</h2>
          <ul class="bars">${[5, 4, 3, 2, 1].map((r) => barRow(r + ' ' + (r === 1 ? 'star' : 'stars'), s.ratingDist[r], maxDist)).concat([barRow('Not rated', s.ratingDist[0], maxDist)])}</ul>
        </section>

        <section class="panel" aria-labelledby="ins-models">
          <h2 id="ins-models">By model</h2>
          <ul class="bars">${s.models.map((m) =>
            barRow(
              html`<a href="#/model/${encodeURIComponent(m.name)}">${m.name}</a>`,
              m.count, maxModel, m.count,
              html`<span class="bar-extra muted">${m.avgRating == null ? 'unrated' : '★ ' + m.avgRating.toFixed(1)}</span>`,
            ))}</ul>
        </section>

        <section class="panel" aria-labelledby="ins-tags">
          <h2 id="ins-tags">Top tags</h2>
          ${topTags.length
            ? html`<ul class="bars">${topTags.map((t) => barRow(html`<a href="#/tag/${encodeURIComponent(t.name)}">#${t.name}</a>`, t.count, maxTag))}</ul>`
            : html`<p class="muted">No tags yet. Tags make a growing library easy to filter.</p>`}
        </section>

        <section class="panel" aria-labelledby="ins-attention">
          <h2 id="ins-attention">Worth another look</h2>
          ${s.lowRated.length
            ? html`<h3 class="sub">Rated 1–2 stars</h3><ul class="plain-list">${s.lowRated.slice(0, 5).map((p) => promptLink(p, '★ ' + p.rating))}</ul>`
            : ''}
          ${s.unrated.length
            ? html`<h3 class="sub">Not rated yet (${s.unrated.length})</h3><ul class="plain-list">${s.unrated.slice(0, 5).map((p) => promptLink(p, 'edited ' + timeAgo(p.updatedAt)))}</ul>`
            : ''}
          ${!s.lowRated.length && !s.unrated.length ? html`<p class="muted">Everything is rated 3 stars or better.</p>` : ''}
        </section>

        <section class="panel" aria-labelledby="ins-used">
          <h2 id="ins-used">Most copied</h2>
          ${s.mostUsed.length
            ? html`<ul class="plain-list">${s.mostUsed.map((p) => promptLink(p, plural(p.uses, 'copy', 'copies')))}</ul>`
            : html`<p class="muted">Copy a prompt (from its card or its detail view) and it will be counted here.</p>`}
        </section>
      </div>`;
  }

  PV.views = { renderSidebar, renderLibrary, renderInsights, renderCard, modelChip, stars, hrefFor, snippet, pageTitle, SORT_LABELS };
})(globalThis);
