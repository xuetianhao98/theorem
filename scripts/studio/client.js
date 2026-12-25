const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const state = {
  meta: null,
  posts: [],
  mode: 'new', // 'new' | 'edit'
  slug: '',
  frontmatter: {
    title: '',
    date: '',
    updated: '',
    category: 'tech',
    tags: [],
    summary: '',
    draft: true,
    icon: '',
    location: '',
    book: null,
  },
  extraFrontmatter: {},
  body: '',
  dirty: false,
  saving: false,
  savedAt: null,
  viewMode: 'split',
  renderSeq: 0,
  renderTimer: null,
  lastRendered: null,
};

const el = {
  workspace: document.getElementById('workspace'),
  drawer: document.getElementById('post-drawer'),
  drawerBackdrop: document.getElementById('drawer-backdrop'),
  drawerToggle: document.getElementById('drawer-toggle'),
  drawerClose: document.getElementById('drawer-close'),
  drawerNewBtn: document.getElementById('drawer-new-btn'),
  newPostBtn: document.getElementById('new-post-btn'),
  postFilter: document.getElementById('post-filter'),
  postList: document.getElementById('post-list'),
  fileIndicator: document.getElementById('file-indicator'),
  saveStatus: document.getElementById('save-status'),
  saveBtn: document.getElementById('save-btn'),
  openSiteLink: document.getElementById('open-site-link'),
  viewButtons: Array.from(document.querySelectorAll('.seg[data-view]')),
  fmPanel: document.getElementById('fm-panel'),
  fmSummaryMeta: document.getElementById('fm-summary-meta'),
  fmTitle: document.getElementById('fm-title'),
  fmSlug: document.getElementById('fm-slug'),
  slugHint: document.getElementById('slug-hint'),
  fmDraft: document.getElementById('fm-draft'),
  fmCategories: document.getElementById('fm-categories'),
  fmDate: document.getElementById('fm-date'),
  fmUpdated: document.getElementById('fm-updated'),
  fmTags: document.getElementById('fm-tags'),
  fmIcon: document.getElementById('fm-icon'),
  fmIconPreview: document.getElementById('fm-icon-preview'),
  fmSummary: document.getElementById('fm-summary'),
  fmTravelGroup: document.getElementById('fm-travel-group'),
  fmLocation: document.getElementById('fm-location'),
  fmReadingGroup: document.getElementById('fm-reading-group'),
  fmBookTitle: document.getElementById('fm-book-title'),
  fmBookAuthor: document.getElementById('fm-book-author'),
  fmBookFinished: document.getElementById('fm-book-finished'),
  fmFeedback: document.getElementById('fm-feedback'),
  editorBody: document.getElementById('editor-body'),
  previewPane: document.getElementById('preview-pane'),
  previewArticle: document.getElementById('preview-article'),
};

function escapeHtml(str = '') {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getIconViewBox(name) {
  if (!name) return '0 0 120 80';
  const found = state.meta?.icons?.find((i) => i.id === name);
  if (found) return found.viewBox;
  return ['i-mark', 'i-tip', 'i-warn'].includes(name) ? '0 0 48 32' : '0 0 120 80';
}

function renderIconSvg(name, width, height) {
  const vb = getIconViewBox(name);
  return `<svg class="icon" width="${width}" height="${height}" viewBox="${escapeHtml(vb)}" aria-hidden="true"><use href="/icons.svg#${escapeHtml(name)}" /></svg>`;
}

async function apiJson(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `请求失败 (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

function setStatus(text, kind = '') {
  el.saveStatus.textContent = text;
  el.saveStatus.className = 'save-status mono' + (kind ? ` ${kind}` : '');
}

function updateTopBar() {
  if (state.mode === 'new') {
    el.fileIndicator.textContent = state.slug ? `新建：src/content/posts/${state.slug}.md` : '新建文章（未保存）';
    el.openSiteLink.setAttribute('aria-disabled', 'true');
    el.openSiteLink.href = '/posts/';
  } else {
    const target = state.posts.find((p) => p.slug === state.slug)?.filePath || `src/content/posts/${state.slug}.md`;
    el.fileIndicator.textContent = target;
    el.openSiteLink.removeAttribute('aria-disabled');
    el.openSiteLink.href = `/posts/${encodeURIComponent(state.slug)}/`;
  }

  if (state.saving) {
    setStatus('保存中…');
  } else if (state.dirty) {
    setStatus('未保存', 'is-dirty');
  } else if (state.savedAt) {
    const t = new Date(state.savedAt);
    const pad = (n) => String(n).padStart(2, '0');
    setStatus(`已保存 ${pad(t.getHours())}:${pad(t.getMinutes())}:${pad(t.getSeconds())}`);
  } else {
    setStatus(state.mode === 'new' ? '新草稿' : '已加载');
  }

  const catName = state.meta?.categories?.[state.frontmatter.category]?.name || state.frontmatter.category;
  const draftPart = state.frontmatter.draft ? ' · 草稿' : '';
  el.fmSummaryMeta.textContent = `${state.frontmatter.title || '未命名'} · ${catName}${draftPart}`;
}

function syncCategoryUi() {
  const cat = state.frontmatter.category;
  el.fmCategories.querySelectorAll('.cat-pill').forEach((pill) => {
    const input = pill.querySelector('input');
    const selected = input.value === cat;
    input.checked = selected;
    pill.classList.toggle('is-selected', selected);
  });

  el.fmTravelGroup.hidden = cat !== 'travel';
  el.fmReadingGroup.hidden = cat !== 'reading';

  const effectiveIcon = state.frontmatter.icon || state.meta?.categories?.[cat]?.icon || 'i-code';
  el.fmIconPreview.setAttribute('viewBox', getIconViewBox(effectiveIcon));
  el.fmIconPreview.querySelector('use').setAttribute('href', `/icons.svg#${effectiveIcon}`);
}

function populateFormFromState() {
  const fm = state.frontmatter;
  el.fmTitle.value = fm.title;
  el.fmSlug.value = state.slug;
  el.fmSlug.readOnly = state.mode === 'edit';
  el.slugHint.textContent =
    state.mode === 'edit' ? '已保存的文章不能在此修改 slug' : '仅限小写字母、数字和连字符（如 my-new-post）';
  el.fmDraft.checked = Boolean(fm.draft);
  el.fmDate.value = fm.date;
  el.fmUpdated.value = fm.updated || '';
  el.fmTags.value = (fm.tags || []).join(', ');
  el.fmIcon.value = fm.icon || '';
  el.fmSummary.value = fm.summary || '';
  el.fmLocation.value = fm.location || '';
  el.fmBookTitle.value = fm.book?.title || '';
  el.fmBookAuthor.value = fm.book?.author || '';
  el.fmBookFinished.value = fm.book?.finished || '';
  el.editorBody.value = state.body;

  syncCategoryUi();
  updateTopBar();
}

function readFormIntoState() {
  const tags = el.fmTags.value
    .split(/[,，]/)
    .map((t) => t.trim())
    .filter(Boolean);

  const bookTitle = el.fmBookTitle.value.trim();
  const bookAuthor = el.fmBookAuthor.value.trim();
  const bookFinished = el.fmBookFinished.value.trim();
  const book = bookTitle || bookAuthor || bookFinished
    ? { title: bookTitle, author: bookAuthor, finished: bookFinished }
    : null;

  state.slug = el.fmSlug.value.trim();
  state.frontmatter = {
    ...state.frontmatter,
    title: el.fmTitle.value,
    date: el.fmDate.value.trim(),
    updated: el.fmUpdated.value.trim(),
    tags,
    summary: el.fmSummary.value,
    draft: el.fmDraft.checked,
    icon: el.fmIcon.value,
    location: el.fmLocation.value.trim(),
    book,
  };
  state.body = el.editorBody.value;
}

function markDirty() {
  if (!state.dirty) {
    state.dirty = true;
  }
  updateTopBar();
  scheduleRender();
}

function renderFeedback(errors = [], warnings = []) {
  if (errors.length === 0 && warnings.length === 0) {
    el.fmFeedback.hidden = true;
    el.fmFeedback.innerHTML = '';
    el.fmFeedback.classList.remove('has-error');
    return;
  }
  el.fmFeedback.hidden = false;
  el.fmFeedback.classList.toggle('has-error', errors.length > 0);
  el.fmFeedback.innerHTML = [
    ...errors.map((m) => `<div class="msg-error">错误：${escapeHtml(m)}</div>`),
    ...warnings.map((m) => `<div class="msg-warn">提示：${escapeHtml(m)}</div>`),
  ].join('');
}

function enhancePreviewProse(proseEl) {
  proseEl.querySelectorAll('pre').forEach((pre) => {
    const box = document.createElement('div');
    box.className = 'code';
    pre.replaceWith(box);
    box.appendChild(pre);
    const lang = pre.dataset.language;
    if (lang && lang !== 'plaintext') {
      const l = document.createElement('span');
      l.className = 'lang';
      l.textContent = lang.toUpperCase();
      box.appendChild(l);
    }
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'copy';
    btn.textContent = '复制';
    btn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(pre.innerText);
        btn.textContent = '已复制';
      } catch {
        btn.textContent = '复制失败';
      }
      setTimeout(() => {
        btn.textContent = '复制';
      }, 1500);
    });
    box.appendChild(btn);
  });

  proseEl.querySelectorAll('h2[id], h3[id]').forEach((h) => {
    const a = document.createElement('a');
    a.href = `#${h.id}`;
    a.className = 'anchor';
    a.textContent = '#';
    a.setAttribute('aria-label', '复制本节链接');
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const targetUrl = `${location.origin}/posts/${encodeURIComponent(state.slug || 'draft')}/#${h.id}`;
      navigator.clipboard?.writeText(targetUrl).catch(() => {});
    });
    h.appendChild(a);
  });
}

function renderPreviewArticle(result) {
  const fm = state.frontmatter;
  const cat = state.meta?.categories?.[fm.category] || { name: fm.category, icon: 'i-code' };
  const isTrip = fm.category === 'travel';
  const headings = result.headings || [];
  const toc = headings.filter((h) => h.depth === 2);
  const showToc = !isTrip && toc.length >= 3;
  const updated = fm.updated && fm.date && fm.updated > fm.date ? fm.updated : '';
  const kicker = [cat.name, isTrip ? fm.location : fm.tags?.[0]].filter(Boolean).join(' · ');
  const iconName = fm.icon || cat.icon;

  const prevScrollTop = el.previewPane.scrollTop;

  el.previewArticle.className = ['post', isTrip ? 'trip' : '', showToc ? 'has-toc' : ''].filter(Boolean).join(' ');

  const coverNoteHtml = state.extraFrontmatter?.cover
    ? `<p class="preview-cover-note mono">头图：${escapeHtml(String(state.extraFrontmatter.cover))}${state.extraFrontmatter.coverCaption ? ` — ${escapeHtml(String(state.extraFrontmatter.coverCaption))}` : ''}（可在站点真实页查看渲染图）</p>`
    : '';

  const bookHtml =
    fm.book && fm.book.title && fm.book.author
      ? `<aside class="book">
          ${renderIconSvg('i-book', 48, 32)}
          <div>
            <div class="bt">《${escapeHtml(fm.book.title)}》</div>
            <div class="ba">${escapeHtml(fm.book.author)}${fm.book.finished ? `<span class="mono"> · 读完于 ${escapeHtml(fm.book.finished)}</span>` : ''}</div>
          </div>
        </aside>`
      : '';

  const tocHtml = showToc
    ? `<nav class="toc" aria-label="目录">
        <b>目录</b>
        ${toc.map((h) => `<a href="#${escapeHtml(h.slug)}" data-slug="${escapeHtml(h.slug)}">${escapeHtml(h.text)}</a>`).join('')}
      </nav>`
    : '';

  const tagsHtml =
    fm.tags && fm.tags.length > 0
      ? `<footer class="pf"><p class="tags">${fm.tags.map((t) => `<a href="/tags/${encodeURIComponent(t)}/" target="_blank" rel="noopener">#${escapeHtml(t)}</a>`).join('')}</p></footer>`
      : '';

  const bodyHtml = result.html?.trim()
    ? result.html
    : '<p class="preview-empty">在左侧开始写作，这里会实时呈现文章的最终排版效果。</p>';

  el.previewArticle.innerHTML = `
    <header class="ph">
      <div class="kick">${renderIconSvg(iconName, 30, 20)}${escapeHtml(kicker)}</div>
      <h1>${escapeHtml(fm.title || '无标题')}</h1>
      <div class="meta mono">
        <time>${escapeHtml(fm.date || '未设日期')}</time>
        ${updated ? `<time>更新于 ${escapeHtml(updated)}</time>` : ''}
        <span>${isTrip ? `${result.photoCount} 张照片` : `约 ${result.words} 字`}</span>
        <span>${result.readMinutes} 分钟</span>
        ${fm.draft ? '<span class="preview-draft-pill">草稿</span>' : ''}
      </div>
    </header>
    ${coverNoteHtml}
    ${bookHtml}
    <div class="layout">
      <div class="prose">${bodyHtml}</div>
      ${tocHtml}
    </div>
    ${tagsHtml}
  `;

  const proseEl = el.previewArticle.querySelector('.prose');
  if (proseEl) enhancePreviewProse(proseEl);

  el.previewArticle.querySelectorAll('.toc a').forEach((a) => {
    a.addEventListener('click', (e) => {
      e.preventDefault();
      const targetId = a.dataset.slug;
      const target = targetId ? el.previewArticle.querySelector(`#${CSS.escape(targetId)}`) : null;
      target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  el.previewPane.scrollTop = prevScrollTop;
}

async function runRenderNow() {
  const seq = ++state.renderSeq;
  try {
    const result = await apiJson('/__studio/api/render', {
      method: 'POST',
      body: JSON.stringify({
        slug: state.slug,
        checkSlug: state.mode === 'new',
        frontmatter: state.frontmatter,
        extraFrontmatter: state.extraFrontmatter,
        body: state.body,
      }),
    });
    if (seq !== state.renderSeq) return;
    state.lastRendered = result;
    renderFeedback(result.errors, result.warnings);
    renderPreviewArticle(result);
  } catch (err) {
    if (seq !== state.renderSeq) return;
    renderFeedback([err.message || '预览渲染失败'], []);
  }
}

function scheduleRender(delay = 80) {
  clearTimeout(state.renderTimer);
  state.renderTimer = setTimeout(runRenderNow, delay);
}

function renderPostDrawer() {
  const q = el.postFilter.value.trim().toLowerCase();
  const filtered = state.posts.filter((p) => {
    if (!q) return true;
    const hay = [p.title, p.slug, ...(p.tags || [])].join(' ').toLowerCase();
    return hay.includes(q);
  });

  if (filtered.length === 0) {
    el.postList.innerHTML = '<li class="preview-empty">没有匹配的文章</li>';
    return;
  }

  el.postList.innerHTML = filtered
    .map((p) => {
      const catName = state.meta?.categories?.[p.category]?.name || p.category;
      const active = state.mode === 'edit' && state.slug === p.slug;
      return `
        <li>
          <button type="button" class="post-item${active ? ' is-active' : ''}" data-slug="${escapeHtml(p.slug)}">
            <span class="post-item-title">${escapeHtml(p.title || p.slug)}</span>
            <span class="post-item-meta mono">
              <span>${escapeHtml(catName)}</span>
              <span>${escapeHtml(p.date || '')}</span>
              ${p.draft ? '<span class="draft-tag">草稿</span>' : ''}
            </span>
          </button>
        </li>
      `;
    })
    .join('');

  el.postList.querySelectorAll('.post-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetSlug = btn.dataset.slug;
      if (targetSlug) loadPost(targetSlug);
    });
  });
}

function setDrawerOpen(open) {
  el.drawer.hidden = !open;
  el.drawerBackdrop.hidden = !open;
  el.drawerToggle.setAttribute('aria-expanded', String(open));
  if (open) {
    renderPostDrawer();
    el.postFilter.focus();
  }
}

function confirmDiscardIfDirty() {
  if (!state.dirty) return true;
  return window.confirm('当前文章有未保存的修改，确定要放弃吗？');
}

function startNewPost(skipConfirm = false) {
  if (!skipConfirm && !confirmDiscardIfDirty()) return;
  state.mode = 'new';
  state.slug = '';
  state.frontmatter = {
    title: '',
    date: state.meta?.today || '',
    updated: '',
    category: 'tech',
    tags: [],
    summary: '',
    draft: true,
    icon: '',
    location: '',
    book: null,
  };
  state.extraFrontmatter = {};
  state.body = '';
  state.dirty = false;
  state.savedAt = null;

  const url = new URL(location.href);
  url.searchParams.delete('post');
  history.replaceState(null, '', url);

  populateFormFromState();
  setDrawerOpen(false);
  runRenderNow();
  el.fmTitle.focus();
}

async function loadPost(slug, skipConfirm = false) {
  if (!skipConfirm && !confirmDiscardIfDirty()) return;
  try {
    const data = await apiJson(`/__studio/api/posts/${encodeURIComponent(slug)}`);
    state.mode = 'edit';
    state.slug = data.slug;
    state.frontmatter = data.frontmatter;
    state.extraFrontmatter = data.extraFrontmatter || {};
    state.body = data.body || '';
    state.dirty = false;
    state.savedAt = null;

    const url = new URL(location.href);
    url.searchParams.set('post', data.slug);
    history.replaceState(null, '', url);

    populateFormFromState();
    setDrawerOpen(false);
    await runRenderNow();
  } catch (err) {
    setStatus(err.message || '加载失败', 'is-error');
  }
}

async function refreshPostsList() {
  const data = await apiJson('/__studio/api/posts');
  state.posts = data.posts || [];
  renderPostDrawer();
}

async function saveCurrentPost() {
  if (state.saving) return;
  readFormIntoState();

  state.saving = true;
  el.saveBtn.disabled = true;
  updateTopBar();

  try {
    if (state.mode === 'new') {
      const created = await apiJson('/__studio/api/posts', {
        method: 'POST',
        body: JSON.stringify({
          slug: state.slug,
          frontmatter: state.frontmatter,
          extraFrontmatter: state.extraFrontmatter,
          body: state.body,
        }),
      });
      state.mode = 'edit';
      state.slug = created.slug;
      state.dirty = false;
      state.savedAt = created.savedAt || new Date().toISOString();

      const url = new URL(location.href);
      url.searchParams.set('post', created.slug);
      history.replaceState(null, '', url);
      el.fmSlug.readOnly = true;
      el.slugHint.textContent = '已保存的文章不能在此修改 slug';
    } else {
      const updated = await apiJson(`/__studio/api/posts/${encodeURIComponent(state.slug)}`, {
        method: 'PUT',
        body: JSON.stringify({
          frontmatter: state.frontmatter,
          extraFrontmatter: state.extraFrontmatter,
          body: state.body,
        }),
      });
      state.dirty = false;
      state.savedAt = updated.savedAt || new Date().toISOString();
    }

    await refreshPostsList();
    await runRenderNow();
  } catch (err) {
    setStatus(err.message || '保存失败', 'is-error');
    const msgs = err.data?.errors || [err.message || '保存失败'];
    renderFeedback(msgs, state.lastRendered?.warnings || []);
  } finally {
    state.saving = false;
    el.saveBtn.disabled = false;
    updateTopBar();
  }
}

function setViewMode(mode) {
  state.viewMode = mode;
  el.workspace.dataset.mode = mode;
  el.viewButtons.forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.view === mode));
  });
}

function wrapTextareaSelection(before, after, placeholder = '') {
  const ta = el.editorBody;
  const start = ta.selectionStart;
  const end = ta.selectionEnd;
  const selected = ta.value.slice(start, end);
  const inner = selected || placeholder;
  ta.setRangeText(`${before}${inner}${after}`, start, end, 'select');
  if (selected) {
    ta.setSelectionRange(start + before.length, start + before.length + inner.length);
  } else {
    ta.setSelectionRange(start + before.length, start + before.length + inner.length);
  }
  readFormIntoState();
  markDirty();
}

function handleTextareaTab(shiftKey) {
  const ta = el.editorBody;
  const start = ta.selectionStart;
  const end = ta.selectionEnd;
  const val = ta.value;

  if (start === end && !shiftKey) {
    ta.setRangeText('  ', start, end, 'end');
    readFormIntoState();
    markDirty();
    return;
  }

  const lineStart = val.lastIndexOf('\n', start - 1) + 1;
  const lineEndIdx = val.indexOf('\n', end);
  const lineEnd = lineEndIdx === -1 ? val.length : lineEndIdx;
  const block = val.slice(lineStart, lineEnd);
  const lines = block.split('\n');

  let firstDelta = 0;
  let totalDelta = 0;
  const nextLines = lines.map((line, i) => {
    if (!shiftKey) {
      if (i === 0) firstDelta = 2;
      totalDelta += 2;
      return `  ${line}`;
    }
    if (line.startsWith('  ')) {
      if (i === 0) firstDelta = -2;
      totalDelta -= 2;
      return line.slice(2);
    }
    if (line.startsWith('\t') || line.startsWith(' ')) {
      if (i === 0) firstDelta = -1;
      totalDelta -= 1;
      return line.slice(1);
    }
    return line;
  });

  ta.setRangeText(nextLines.join('\n'), lineStart, lineEnd);
  ta.setSelectionRange(Math.max(lineStart, start + firstDelta), Math.max(lineStart, end + totalDelta));
  readFormIntoState();
  markDirty();
}

function bindEvents() {
  el.drawerToggle.addEventListener('click', () => setDrawerOpen(el.drawer.hidden));
  el.drawerClose.addEventListener('click', () => setDrawerOpen(false));
  el.drawerBackdrop.addEventListener('click', () => setDrawerOpen(false));
  el.postFilter.addEventListener('input', renderPostDrawer);

  el.newPostBtn.addEventListener('click', () => startNewPost(false));
  el.drawerNewBtn.addEventListener('click', () => startNewPost(false));
  el.saveBtn.addEventListener('click', saveCurrentPost);

  el.viewButtons.forEach((btn) => {
    btn.addEventListener('click', () => setViewMode(btn.dataset.view));
  });

  const formInputs = [
    el.fmTitle,
    el.fmSlug,
    el.fmDate,
    el.fmUpdated,
    el.fmTags,
    el.fmIcon,
    el.fmSummary,
    el.fmLocation,
    el.fmBookTitle,
    el.fmBookAuthor,
    el.fmBookFinished,
    el.editorBody,
  ];

  formInputs.forEach((input) => {
    input.addEventListener('input', () => {
      readFormIntoState();
      if (input === el.fmIcon) syncCategoryUi();
      markDirty();
    });
  });

  el.fmDraft.addEventListener('change', () => {
    readFormIntoState();
    markDirty();
  });

  el.editorBody.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      handleTextareaTab(e.shiftKey);
      return;
    }
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'b') {
        e.preventDefault();
        wrapTextareaSelection('**', '**', '加粗文字');
      } else if (k === 'k') {
        e.preventDefault();
        wrapTextareaSelection('[', '](https://)', '链接文字');
      } else if (e.key === '`') {
        e.preventDefault();
        wrapTextareaSelection('`', '`', 'code');
      }
    }
  });

  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      saveCurrentPost();
    } else if (e.key === 'Escape' && !el.drawer.hidden) {
      setDrawerOpen(false);
    }
  });

  window.addEventListener('beforeunload', (e) => {
    if (state.dirty) {
      e.preventDefault();
    }
  });
}

function buildCategoryAndIconControls() {
  const categories = state.meta?.categories || {};
  el.fmCategories.innerHTML = Object.entries(categories)
    .map(
      ([key, info]) => `
        <label class="cat-pill">
          <input type="radio" name="fm-category" value="${escapeHtml(key)}" />
          ${renderIconSvg(info.icon, 22, 15)}
          <span>${escapeHtml(info.name)}</span>
        </label>
      `
    )
    .join('');

  el.fmCategories.querySelectorAll('input[name="fm-category"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      state.frontmatter.category = radio.value;
      syncCategoryUi();
      markDirty();
    });
  });

  const icons = (state.meta?.icons || []).filter((i) => i.id !== 'i-mark');
  icons.forEach((icon) => {
    const opt = document.createElement('option');
    opt.value = icon.id;
    opt.textContent = icon.id;
    el.fmIcon.appendChild(opt);
  });
}

async function init() {
  bindEvents();
  try {
    const [meta, list] = await Promise.all([
      apiJson('/__studio/api/meta'),
      apiJson('/__studio/api/posts'),
    ]);
    state.meta = meta;
    state.posts = list.posts || [];
    buildCategoryAndIconControls();

    const params = new URLSearchParams(location.search);
    const requestedSlug = params.get('post');
    if (requestedSlug && state.posts.some((p) => p.slug === requestedSlug)) {
      await loadPost(requestedSlug, true);
    } else if (requestedSlug && SLUG_RE.test(requestedSlug)) {
      startNewPost(true);
      state.slug = requestedSlug;
      el.fmSlug.value = requestedSlug;
      updateTopBar();
    } else if (state.posts.length > 0) {
      await loadPost(state.posts[0].slug, true);
    } else {
      startNewPost(true);
    }
  } catch (err) {
    setStatus(err.message || '初始化失败', 'is-error');
  }
}

init();
