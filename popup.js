/**
 * Bookie - Smart Bookmark Manager
 * Main entry point - wires up modules and event listeners
 */

import { CONSTANTS } from './js/constants.js';
import { showModal, hideModal, promptModal, confirmModal } from './js/modals.js';
import { createBookmarkElement, createFolderElement } from './js/tree.js';
import { generateHtmlExport, generateCsvExport } from './js/export.js';

document.addEventListener('DOMContentLoaded', async () => {
  // ── DOM refs ──
  const el = {
    titleInput: document.getElementById('title'),
    urlInput: document.getElementById('url'),
    folderTree: document.getElementById('folders'),
    saveButton: document.getElementById('save'),
    addFolderButton: document.getElementById('add-folder'),
    moveToButton: document.getElementById('move-to'),
    searchInput: document.getElementById('search'),
    searchToggle: document.getElementById('search-toggle'),
    themeToggleWrap: document.getElementById('theme-toggle'),
    themeToggle: document.getElementById('theme-icon'),
    exportButton: document.getElementById('export'),
    bulkSelectButton: document.getElementById('select-mode'),
    favFilterButton: document.getElementById('fav-filter'),
    contextMenu: document.getElementById('context-menu'),
    headerStats: document.getElementById('header-stats'),
    suggestions: document.getElementById('suggestions'),
    suggestionChips: document.getElementById('suggestion-chips'),
    suggestionsStatus: document.getElementById('suggestions-status'),
    suggestionsDebug: document.getElementById('suggestions-debug'),
    exportModal: document.getElementById('export-modal'),
    exportConfirm: document.getElementById('export-confirm'),
    exportCancel: document.getElementById('export-cancel'),
    renameModal: document.getElementById('rename-modal'),
    renameInput: document.getElementById('rename-input'),
    renameConfirm: document.getElementById('rename-confirm'),
    renameCancel: document.getElementById('rename-cancel'),
    deleteModal: document.getElementById('delete-modal'),
    deleteConfirm: document.getElementById('delete-confirm'),
    deleteCancel: document.getElementById('delete-cancel'),
    folderModal: document.getElementById('folder-modal'),
    folderNameInput: document.getElementById('folder-name-input'),
    folderConfirm: document.getElementById('folder-confirm'),
    folderCancel: document.getElementById('folder-cancel'),
    moveModal: document.getElementById('move-modal'),
    moveFolderTree: document.getElementById('move-folder-tree'),
    moveConfirm: document.getElementById('move-confirm'),
    moveCancel: document.getElementById('move-cancel'),
  };

  if (!el.folderTree || !el.saveButton || !el.themeToggle) return;

  // ── State ──
  let selectedFolderId = CONSTANTS.DEFAULT_PARENT_FOLDER_ID;
  let isInBulkMode = false;
  let selectedItems = new Set();
  let favorites = new Set();
  let showingFavoritesOnly = false;
  let folderMap = {};

  const stored = await chrome.storage.local.get(['theme', 'scrollPosition', 'favorites']);
  if (stored.theme === 'dark') {
    document.body.setAttribute('data-theme', 'dark');
    el.themeToggle.textContent = 'light_mode';
  }
  if (stored.favorites) favorites = new Set(stored.favorites);

  // Current tab
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (el.titleInput && el.urlInput && tab) {
    el.titleInput.value = tab.title || '';
    el.urlInput.value = tab.url || '';
  }

  // ── Helpers ──
  async function saveFavorites() {
    await chrome.storage.local.set({ favorites: [...favorites] });
  }

  function toggleFavorite(id) {
    favorites.has(id) ? favorites.delete(id) : favorites.add(id);
    saveFavorites();
  }

  function sendRuntimeMessage(message) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(message, (response) => {
        if (chrome.runtime.lastError) {
          resolve({ error: chrome.runtime.lastError.message });
          return;
        }
        resolve(response || {});
      });
    });
  }

  async function checkOllama() {
    return sendRuntimeMessage({ type: 'CHECK_OLLAMA' });
  }

  async function suggestFolders(folderNames, bookmark) {
    return sendRuntimeMessage({ type: 'SUGGEST_FOLDERS', folderNames, bookmark });
  }

  function formatSuggestionError(result) {
    if (!result?.error) return 'No suggestions';
    if (result.error === 'ollama_not_running') return 'Ollama offline';
    if (result.error.startsWith('ollama_http_')) return `Ollama ${result.error.replace('ollama_http_', 'HTTP ')}`;
    if (result.error === 'invalid_json') return 'Model returned invalid JSON';
    return 'Suggestion error';
  }

  function setSuggestionDebug(result, folders = []) {
    if (!el.suggestionsDebug) return;

    const lines = [];
    if (folders.length) lines.push(`folders: ${folders.length}`);
    if (result?.error) lines.push(`error: ${result.error}`);
    if (result?.details) lines.push(`details: ${result.details}`);
    if (Array.isArray(result?.suggestions)) lines.push(`suggestions: ${JSON.stringify(result.suggestions)}`);
    if (result?.raw) lines.push(`raw: ${result.raw}`);

    if (!lines.length) {
      el.suggestionsDebug.textContent = '';
      el.suggestionsDebug.classList.add('hidden');
      return;
    }

    el.suggestionsDebug.textContent = lines.join('\n');
    el.suggestionsDebug.classList.remove('hidden');
  }

  function selectFolderById(folderId) {
    selectedFolderId = folderId;
    el.saveButton.disabled = false;
    const prev = el.folderTree.querySelector('.folder-name.selected');
    if (prev) prev.classList.remove('selected');
    const folderEl = el.folderTree.querySelector(`[data-folder-id="${folderId}"]`);
    if (folderEl) {
      const name = folderEl.querySelector(':scope > .folder-name');
      if (name) name.classList.add('selected');
      let parent = folderEl.parentElement;
      while (parent?.classList.contains('folder-content')) {
        parent.parentElement.classList.add('expanded');
        parent = parent.parentElement.parentElement;
      }
    }
  }

  // Context menu
  let ctxTargetId = null;

  function showContextMenu(x, y, targetId, isBookmark) {
    ctxTargetId = targetId;
    document.documentElement.style.setProperty('--context-menu-top', `${y}px`);
    document.documentElement.style.setProperty('--context-menu-left', `${x}px`);
    const favLabel = el.contextMenu.querySelector('.fav-label');
    if (favLabel) favLabel.textContent = favorites.has(targetId) ? 'Unfavorite' : 'Favorite';
    el.contextMenu.querySelector('[data-action="open"]').style.display = isBookmark ? '' : 'none';
    el.contextMenu.querySelector('[data-action="favorite"]').style.display = isBookmark ? '' : 'none';
    el.contextMenu.classList.add('visible');
  }

  // Tree context - shared callbacks passed to tree.js
  const treeCtx = {
    favorites,
    toggleFavorite,
    showContextMenu,
    folderTree: el.folderTree,
    onSelectFolder: (id) => { selectedFolderId = id; el.saveButton.disabled = false; },
    isInBulkMode: () => isInBulkMode,
    selectedItems: () => selectedItems,
    refreshFolderTree,
  };

  // ── Folder map + tree refresh ──
  function buildFolderMap(node, path = []) {
    if (!node.url) {
      const p = node.title ? [...path, node.title] : path;
      folderMap[node.id] = { name: node.title, path: p.join('/') };
      (node.children || []).forEach(c => buildFolderMap(c, p));
    }
  }

  async function refreshFolderTree() {
    try {
      const topLevel = await chrome.bookmarks.getChildren('0');
      const { expandedFolders = {} } = await chrome.storage.local.get('expandedFolders');
      el.folderTree.innerHTML = '';
      folderMap = {};

      for (const item of topLevel) {
        if (item.url) continue;
        const [subtree] = await chrome.bookmarks.getSubTree(item.id);
        buildFolderMap(subtree);
        el.folderTree.appendChild(createFolderElement(subtree, expandedFolders, treeCtx));
      }

      await updateStats();
      if (showingFavoritesOnly) applyFavoritesFilter();
    } catch (err) {
      console.error('Tree refresh error:', err);
    }
  }

  async function updateStats() {
    const stats = { folders: 0, bookmarks: 0 };
    async function count(folderId) {
      for (const item of await chrome.bookmarks.getChildren(folderId)) {
        if (item.url) stats.bookmarks++;
        else { stats.folders++; await count(item.id); }
      }
    }
    await count('0');
    if (el.headerStats) {
      el.headerStats.textContent = `${stats.folders} folder${stats.folders !== 1 ? 's' : ''} \u00B7 ${stats.bookmarks} bookmark${stats.bookmarks !== 1 ? 's' : ''}`;
    }
  }

  // ── Move-to modal ──
  async function showMoveModal(sourceId) {
    let moveTargetId = null;
    el.moveConfirm.disabled = true;
    el.moveFolderTree.innerHTML = '';

    const tree = await chrome.bookmarks.getTree();
    function build(node, container) {
      if (node.url || node.id === sourceId) return;
      const div = document.createElement('div');
      div.className = 'move-folder-item';
      const span = document.createElement('span');
      span.className = 'move-folder-name';
      span.textContent = node.title || 'Root';
      div.appendChild(span);
      div.addEventListener('click', (e) => {
        e.stopPropagation();
        el.moveFolderTree.querySelectorAll('.selected').forEach(s => s.classList.remove('selected'));
        div.classList.add('selected');
        moveTargetId = node.id;
        el.moveConfirm.disabled = false;
      });
      container.appendChild(div);
      if (node.children) {
        const sub = document.createElement('div');
        sub.className = 'move-folder-children';
        node.children.forEach(c => build(c, sub));
        if (sub.children.length) container.appendChild(sub);
      }
    }
    tree[0].children.forEach(c => build(c, el.moveFolderTree));

    return new Promise((resolve) => {
      showModal(el.moveModal);
      const done = (val) => { cleanup(); hideModal(el.moveModal); resolve(val); };
      const cleanup = () => {
        el.moveConfirm.removeEventListener('click', onOk);
        el.moveCancel.removeEventListener('click', onNo);
        document.removeEventListener('keydown', onKey);
      };
      const onOk = () => done(moveTargetId);
      const onNo = () => done(null);
      const onKey = (e) => { if (e.key === 'Escape') done(null); };
      el.moveConfirm.addEventListener('click', onOk);
      el.moveCancel.addEventListener('click', onNo);
      document.addEventListener('keydown', onKey);
    });
  }

  // ── Ollama suggestions ──
  async function requestSuggestions() {
    const title = el.titleInput?.value || '';
    const url = el.urlInput?.value || '';
    if (!title && !url) return;

    const folders = Object.entries(folderMap)
      .map(([id, folder]) => ({
        id,
        name: folder.name,
        path: folder.path,
      }))
      .filter((folder) => folder.name);

    if (folders.length < 2) return;

    el.suggestions.classList.remove('hidden');
    el.suggestionChips.innerHTML = '';
    el.suggestionsStatus.textContent = 'Thinking...';
    setSuggestionDebug(null);

    const result = await suggestFolders(folders, { title, url });
    const suggestions = result?.suggestions || [];

    if (suggestions.length > 0) {
      el.suggestionsStatus.textContent = '';
      setSuggestionDebug(result, folders);
      suggestions.forEach((folderId) => {
        const folder = folderMap[folderId];
        if (!folder) return;

        const chip = document.createElement('button');
        chip.className = 'suggestion-chip';
        chip.textContent = folder.name;
        chip.title = folder.path || folder.name;
        chip.addEventListener('click', () => {
          selectFolderById(folderId);
          el.suggestionChips.querySelectorAll('.suggestion-chip').forEach(c => c.classList.remove('selected'));
          chip.classList.add('selected');
        });
        el.suggestionChips.appendChild(chip);
      });
    } else {
      el.suggestionsStatus.textContent = formatSuggestionError(result);
      setSuggestionDebug(result, folders);
    }
  }

  // ── Favorites filter ──
  function applyFavoritesFilter() {
    const bookmarks = document.querySelectorAll('.bookmark');
    const folders = document.querySelectorAll('.folder');
    if (!showingFavoritesOnly) {
      bookmarks.forEach(b => b.style.display = '');
      folders.forEach(f => f.style.display = '');
      return;
    }
    bookmarks.forEach(b => {
      b.style.display = favorites.has(b.dataset.bookmarkId) ? '' : 'none';
    });
    [...folders].reverse().forEach(f => {
      const content = f.querySelector(':scope > .folder-content');
      const hasVisible = content && [...content.children].some(c => c.style.display !== 'none');
      f.style.display = hasVisible ? '' : 'none';
      if (hasVisible) f.classList.add('expanded');
    });
  }

  // ══════════════════════════════════════
  // EVENT LISTENERS
  // ══════════════════════════════════════

  // Theme
  (el.themeToggleWrap || el.themeToggle).addEventListener('click', async () => {
    const isDark = document.body.getAttribute('data-theme') === 'dark';
    document.body[isDark ? 'removeAttribute' : 'setAttribute']('data-theme', 'dark');
    el.themeToggle.textContent = isDark ? 'dark_mode' : 'light_mode';
    await chrome.storage.local.set({ theme: isDark ? 'light' : 'dark' });
  });

  // Search
  let searchTimeout;
  el.searchToggle?.addEventListener('click', () => {
    el.searchInput.classList.toggle('expanded');
    if (el.searchInput.classList.contains('expanded')) el.searchInput.focus();
  });
  el.searchInput?.addEventListener('input', (e) => {
    clearTimeout(searchTimeout);
    searchTimeout = setTimeout(() => {
      const term = e.target.value.toLowerCase();
      document.querySelectorAll('.folder, .bookmark').forEach(item => {
        const nameEl = item.querySelector('.folder-name span:last-child, .bookmark-name span:last-child');
        if (!nameEl) return;
        if (!term || nameEl.textContent.toLowerCase().includes(term)) {
          item.style.display = '';
          let p = item.parentElement;
          while (p?.classList.contains('folder-content')) { p.parentElement.classList.add('expanded'); p = p.parentElement.parentElement; }
        } else {
          item.style.display = 'none';
        }
      });
    }, CONSTANTS.SEARCH_DEBOUNCE_MS);
  });

  // Favorites filter
  el.favFilterButton?.addEventListener('click', () => {
    showingFavoritesOnly = !showingFavoritesOnly;
    el.favFilterButton.classList.toggle('active', showingFavoritesOnly);
    el.favFilterButton.querySelector('.material-icons').textContent = showingFavoritesOnly ? 'star' : 'star_border';
    applyFavoritesFilter();
  });

  // Context menu actions
  document.addEventListener('click', () => el.contextMenu.classList.remove('visible'));
  document.querySelectorAll('.menu-item').forEach(item => {
    item.addEventListener('click', async (e) => {
      e.stopPropagation();
      const action = e.currentTarget.dataset.action;
      el.contextMenu.classList.remove('visible');
      if (!ctxTargetId) return;

      if (action === 'open') {
        const [bm] = await chrome.bookmarks.get(ctxTargetId);
        if (bm.url) chrome.tabs.create({ url: bm.url });
      } else if (action === 'favorite') {
        toggleFavorite(ctxTargetId);
        await refreshFolderTree();
      } else if (action === 'rename') {
        const [cur] = await chrome.bookmarks.get(ctxTargetId);
        const name = await promptModal(el.renameModal, el.renameInput, el.renameConfirm, el.renameCancel, cur.title);
        if (name) { await chrome.bookmarks.update(ctxTargetId, { title: name }); await refreshFolderTree(); }
      } else if (action === 'move') {
        const target = await showMoveModal(ctxTargetId);
        if (target) { await chrome.bookmarks.move(ctxTargetId, { parentId: target }); await refreshFolderTree(); }
      } else if (action === 'delete') {
        const [it] = await chrome.bookmarks.get(ctxTargetId);
        if (await confirmModal(el.deleteModal, el.deleteConfirm, el.deleteCancel, `Delete "${it.title}"? This cannot be undone.`)) {
          it.url ? await chrome.bookmarks.remove(ctxTargetId) : await chrome.bookmarks.removeTree(ctxTargetId);
          favorites.delete(ctxTargetId); await saveFavorites(); await refreshFolderTree();
        }
      } else if (action === 'export') {
        showModal(el.exportModal);
        el.exportModal.dataset.targetId = ctxTargetId;
      }
    });
  });

  // Export
  el.exportButton?.addEventListener('click', () => showModal(el.exportModal));
  el.exportCancel?.addEventListener('click', () => hideModal(el.exportModal));
  el.exportConfirm?.addEventListener('click', async () => {
    const fmt = document.querySelector('input[name="format"]:checked').value;
    const [bm] = await chrome.bookmarks.getSubTree(el.exportModal.dataset.targetId || '0');
    let content = fmt === 'html' ? generateHtmlExport(bm) : fmt === 'csv' ? generateCsvExport(bm) : JSON.stringify(bm, null, 2);
    const url = URL.createObjectURL(new Blob([content], { type: 'text/plain' }));
    try { Object.assign(document.createElement('a'), { href: url, download: `bookmarks.${fmt}` }).click(); }
    finally { URL.revokeObjectURL(url); }
    hideModal(el.exportModal);
  });

  // Bulk select
  el.bulkSelectButton?.addEventListener('click', () => {
    isInBulkMode = !isInBulkMode;
    document.querySelectorAll('.folder, .bookmark').forEach(i => i.classList.toggle('selectable', isInBulkMode));
    el.bulkSelectButton.classList.toggle('active', isInBulkMode);
    selectedItems.clear();
  });

  // Move-to toolbar button
  el.moveToButton?.addEventListener('click', async () => {
    if (!isInBulkMode || !selectedItems.size) return;
    const target = await showMoveModal([...selectedItems][0]);
    if (target) {
      for (const id of selectedItems) await chrome.bookmarks.move(id, { parentId: target }).catch(console.error);
      await refreshFolderTree();
    }
  });

  // Add folder
  el.addFolderButton?.addEventListener('click', async () => {
    if (!selectedFolderId) return;
    const name = await promptModal(el.folderModal, el.folderNameInput, el.folderConfirm, el.folderCancel);
    if (name) { await chrome.bookmarks.create({ parentId: selectedFolderId, title: name }); await refreshFolderTree(); }
  });

  // Save bookmark
  el.saveButton.addEventListener('click', async () => {
    if (!selectedFolderId) return;
    await chrome.bookmarks.create({ parentId: selectedFolderId, title: el.titleInput.value, url: el.urlInput.value });
    window.close();
  });

  // ── Init ──
  await refreshFolderTree();

  const { expandedFolders: ef = {} } = await chrome.storage.local.get('expandedFolders');
  if (!Object.keys(ef).length) {
    const expanded = {};
    el.folderTree.querySelectorAll(':scope > .folder').forEach(f => { f.classList.add('expanded'); expanded[f.dataset.folderId] = true; });
    await chrome.storage.local.set({ expandedFolders: expanded });
  }

  if (stored.scrollPosition) el.folderTree.scrollTop = stored.scrollPosition;
  let scrollTimer;
  el.folderTree.addEventListener('scroll', () => {
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => chrome.storage.local.set({ scrollPosition: el.folderTree.scrollTop }), 250);
  });

  // Ollama - check and suggest
  const ollamaStatus = await checkOllama();
  if (ollamaStatus?.running) {
    requestSuggestions();
  } else if (el.suggestionsStatus) {
    el.suggestions.classList.remove('hidden');
    el.suggestionsStatus.textContent = formatSuggestionError(ollamaStatus);
    setSuggestionDebug(ollamaStatus);
  }
});
