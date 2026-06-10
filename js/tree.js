/**
 * Bookmark and folder tree element creation
 */

import { CONSTANTS } from './constants.js';

/** Creates a bookmark DOM element */
export function createBookmarkElement(bookmark, { favorites, toggleFavorite, showContextMenu }) {
  const div = document.createElement('div');
  div.className = 'bookmark';
  div.dataset.bookmarkId = bookmark.id;
  div.draggable = true;

  const nameDiv = document.createElement('div');
  nameDiv.className = 'bookmark-name';

  // Star
  const star = document.createElement('span');
  star.className = 'material-icons favorite-star';
  star.textContent = favorites.has(bookmark.id) ? 'star' : 'star_border';
  if (favorites.has(bookmark.id)) star.classList.add('is-favorite');
  star.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleFavorite(bookmark.id);
    star.textContent = favorites.has(bookmark.id) ? 'star' : 'star_border';
    star.classList.toggle('is-favorite', favorites.has(bookmark.id));
  });

  const icon = document.createElement('span');
  icon.className = 'material-icons';
  icon.textContent = 'link';

  const title = document.createElement('span');
  title.textContent = bookmark.title || 'Untitled';
  title.title = bookmark.url || '';

  nameDiv.append(star, icon, title);

  nameDiv.addEventListener('click', () => chrome.tabs.create({ url: bookmark.url }));

  // Drag
  div.addEventListener('dragstart', (e) => {
    e.dataTransfer.setData('text/plain', bookmark.id);
    div.classList.add('dragging');
  });
  div.addEventListener('dragend', () => div.classList.remove('dragging'));

  // Context menu
  nameDiv.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    showContextMenu(e.clientX, e.clientY, bookmark.id, true);
  });

  div.appendChild(nameDiv);
  return div;
}

/** Creates a folder DOM element with expand/collapse and drag-drop */
export function createFolderElement(folder, expandedFolders, ctx, depth = 1, parentPath = []) {
  const { favorites, toggleFavorite, showContextMenu, folderTree, onSelectFolder, isInBulkMode, selectedItems } = ctx;
  const fullPath = [...parentPath, folder.title];

  const div = document.createElement('div');
  div.className = 'folder';
  div.dataset.folderId = folder.id;
  div.dataset.depth = depth;
  div.draggable = !CONSTANTS.ROOT_FOLDER_IDS.includes(folder.id);

  const nameDiv = document.createElement('div');
  nameDiv.className = 'folder-name';

  const arrow = document.createElement('span');
  arrow.className = 'material-icons arrow';
  arrow.textContent = 'chevron_right';

  const icon = document.createElement('span');
  icon.className = 'material-icons';
  icon.textContent = 'folder';

  const title = document.createElement('span');
  title.textContent = folder.title;

  // Tooltip
  const tooltip = document.createElement('div');
  tooltip.className = 'folder-tooltip';

  nameDiv.addEventListener('mouseenter', () => {
    let fc = 0, bc = 0;
    const count = (node) => {
      for (const c of node.children || []) {
        if (c.url) bc++; else { fc++; count(c); }
      }
    };
    count(folder);
    tooltip.textContent = `${fc} folder${fc !== 1 ? 's' : ''}, ${bc} bookmark${bc !== 1 ? 's' : ''}`;
    tooltip.classList.add('visible');
    setTimeout(() => {
      const r = tooltip.getBoundingClientRect();
      const p = document.body.getBoundingClientRect();
      tooltip.classList.remove('tooltip-left', 'tooltip-bottom', 'tooltip-top');
      if (r.right > p.right - 8) tooltip.classList.add('tooltip-left');
      if (r.bottom > p.bottom - 8) tooltip.classList.add('tooltip-bottom');
      if (r.top < p.top + 8) tooltip.classList.add('tooltip-top');
    }, 10);
  });
  nameDiv.addEventListener('mouseleave', () => {
    tooltip.classList.remove('visible', 'tooltip-left', 'tooltip-bottom', 'tooltip-top');
  });

  nameDiv.append(tooltip, arrow, icon, title);

  // Click: select + expand
  nameDiv.addEventListener('click', async (e) => {
    e.stopPropagation();

    if (isInBulkMode()) {
      div.classList.toggle('selected');
      const items = selectedItems();
      div.classList.contains('selected') ? items.add(folder.id) : items.delete(folder.id);
      return;
    }

    const prev = folderTree.querySelector('.folder-name.selected');
    if (prev) prev.classList.remove('selected');
    nameDiv.classList.add('selected');
    onSelectFolder(folder.id);

    div.classList.toggle('expanded');
    const { expandedFolders: ef = {} } = await chrome.storage.local.get('expandedFolders');
    ef[folder.id] = div.classList.contains('expanded');
    await chrome.storage.local.set({ expandedFolders: ef });
  });

  // Context menu
  nameDiv.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    showContextMenu(e.clientX, e.clientY, folder.id, false);
  });

  // Drag
  div.addEventListener('dragstart', (e) => {
    if (CONSTANTS.ROOT_FOLDER_IDS.includes(folder.id)) { e.preventDefault(); return; }
    e.dataTransfer.setData('text/plain', folder.id);
    div.classList.add('dragging');
  });
  div.addEventListener('dragend', () => {
    div.classList.remove('dragging');
    document.querySelectorAll('.folder-name').forEach(n => n.classList.remove('drag-over'));
  });

  // Drop target
  nameDiv.addEventListener('dragenter', (e) => {
    e.preventDefault();
    if (!CONSTANTS.ROOT_FOLDER_IDS.includes(folder.id)) nameDiv.classList.add('drag-over');
  });
  nameDiv.addEventListener('dragover', (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = CONSTANTS.ROOT_FOLDER_IDS.includes(folder.id) ? 'none' : 'move';
  });
  nameDiv.addEventListener('dragleave', () => nameDiv.classList.remove('drag-over'));
  nameDiv.addEventListener('drop', async (e) => {
    e.preventDefault();
    nameDiv.classList.remove('drag-over');
    const sourceId = e.dataTransfer.getData('text/plain');
    if (!sourceId || sourceId === folder.id || CONSTANTS.ROOT_FOLDER_IDS.includes(folder.id)) return;
    try {
      await chrome.bookmarks.move(sourceId, { parentId: folder.id });
      ctx.refreshFolderTree();
    } catch (err) {
      console.error('Move error:', err);
    }
  });

  div.appendChild(nameDiv);

  // Children
  if (folder.children?.length > 0) {
    const content = document.createElement('div');
    content.className = 'folder-content';
    for (const item of folder.children) {
      try {
        content.appendChild(
          item.url
            ? createBookmarkElement(item, { favorites, toggleFavorite, showContextMenu })
            : createFolderElement(item, expandedFolders, ctx, depth + 1, fullPath)
        );
      } catch (err) {
        console.error('Child element error:', err);
      }
    }
    div.appendChild(content);
  }

  if (expandedFolders[folder.id]) div.classList.add('expanded');
  return div;
}
