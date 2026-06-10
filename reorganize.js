#!/usr/bin/env node
/**
 * Reorganize Chrome bookmarks: renames "Global Dev Tools" (id 2339) to "Dev",
 * creates a nested subfolder hierarchy, splits/merges categories, removes
 * duplicates, and moves bookmarks into the correct subfolders.
 *
 * IMPORTANT: Close Chrome before running this script!
 * Usage: node reorganize.js
 */

const fs = require('fs');
const path = require('path');

const BOOKMARKS_PATH = path.join(
  process.env.HOME,
  'Library/Application Support/Google/Chrome/Default/Bookmarks'
);
const PARENT_FOLDER_ID = '2339'; // Global Dev Tools -> rename to "Dev"

// Duplicate IDs to remove (keep the first, remove the second)
const DUPLICATE_IDS_TO_REMOVE = new Set([
  '2412',  // localhost:3000 dupe of 2409
  '2455',  // Multimodal-RAG-Survey dupe of 2454
  '2474',  // Way of Code dupe of 2473
  '2653',  // SkillRegistry dupe of 2652
  '3341',  // commutometer dupe of 3340
  '9061',  // openscreen dupe of 9052
]);

// ------------------------------------------------------------------
// Split "AI - LLMs & Platforms" into two new categories
// ------------------------------------------------------------------
const LLM_MODELS_IDS = new Set([
  '2400', // DeepSeek Platform
  '2666', // distil-whisper/distil-large-v3.5
  '9044', // Gemma 4
  '9047', // GLM-5V-Turbo
  '9045', // Holo3
  '2665', // NVIDIA/personaplex
  '2618', // NVlabs/instant-ngp (NeRF)
  '2704', // OAT
  '2657', // Qwen (TTS)
  '9046', // Qwen (3.6)
  '2384', // NanoGPT
  '3297', // NVIDIA NIM
  '9054', // microsoft/VibeVoice
  '3344', // awesome-whisper
  '2655', // World Labs
  '3281', // llmfit
  '2614', // multimodal sleep foundation model
  '9050', // AI Discovery Award
]);

// Everything else in "AI - LLMs & Platforms" goes to "AI Platforms & APIs"

// ------------------------------------------------------------------
// The nested folder structure to create inside Dev/ (id 2339)
// Maps: [path] -> category keys from the categorized JSON that feed into it
// ------------------------------------------------------------------
// Category key in JSON -> target subfolder path
const CATEGORY_TO_PATH = {
  'AI - Agents & Frameworks':   'AI/Agents & Frameworks',
  'LLM Models':                 'AI/LLM Models',        // new split
  'AI Platforms & APIs':        'AI/Platforms & APIs',   // new split
  'AI - RAG & Knowledge':      'AI/RAG & Knowledge',
  'AI - Document & OCR':       'AI/Document & OCR',
  'AI - MCP & Claude Code':    'AI/MCP & Claude Code',
  'AI - Browser Automation':   'AI/Browser Automation',
  'AI - Apps & Tools':         'AI/Apps & Tools',
  'CSS & Animation':           'Frontend/CSS & Animation',
  'UI Libraries':              'Frontend/UI Libraries',
  'Icons & Assets':            'Frontend/Icons & Assets',
  'Data Viz':                  'Frontend/Data Viz',
  'Backend & APIs':            'Backend/APIs & Databases',
  'Frameworks & Langs':        'Backend/Frameworks',
  'DevOps & Infra':            'DevOps & Infra',
  'CLI & Utilities':           'CLI & Utilities',
  'Security':                  'Security',
  'GIS & Geospatial':          'GIS & Geospatial',
  'Hardware & Physical':       'Hardware & Physical',
  'Learning':                  'Reading',       // renamed from Learning
  'Marketing':                 'Reading',       // merged into Reading
  'Productivity':              'Productivity',
  'Other':                     'Other',
};

// Existing subfolders to relocate
const EXISTING_SUBFOLDER_MOVES = {
  '2340': 'Frontend/UI Libraries',  // "Shadcn Extra Components"
  '2348': 'Reading',                // "Marketing"
};

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------

function getMaxId(bookmarks) {
  let maxId = 0;
  function walk(node) {
    const id = parseInt(node.id, 10);
    if (!isNaN(id) && id > maxId) maxId = id;
    if (node.children) node.children.forEach(walk);
  }
  Object.values(bookmarks.roots).forEach(walk);
  return maxId;
}

function findNode(node, id) {
  if (node.id === id) return node;
  if (node.children) {
    for (const child of node.children) {
      const found = findNode(child, id);
      if (found) return found;
    }
  }
  return null;
}

function chromeTimestamp() {
  // Chrome uses microseconds since 1601-01-01
  const epoch = Date.UTC(1601, 0, 1);
  return String((Date.now() - epoch) * 1000);
}

/**
 * Recursively find a subfolder by path like "AI/LLM Models".
 * Returns null if not found.
 */
function findSubfolderByPath(parentFolder, folderPath) {
  const parts = folderPath.split('/');
  let current = parentFolder;
  for (const part of parts) {
    if (!current.children) return null;
    const child = current.children.find(
      c => c.type === 'folder' && c.name === part
    );
    if (!child) return null;
    current = child;
  }
  return current;
}

/**
 * Ensure a nested folder path exists under parentFolder.
 * Creates intermediate folders as needed. Returns the leaf folder.
 */
function ensureFolderPath(parentFolder, folderPath, idCounter, now) {
  const parts = folderPath.split('/');
  let current = parentFolder;
  for (const part of parts) {
    if (!current.children) current.children = [];
    let child = current.children.find(
      c => c.type === 'folder' && c.name === part
    );
    if (!child) {
      child = {
        children: [],
        date_added: now,
        date_last_used: '0',
        date_modified: now,
        guid: crypto.randomUUID(),
        id: String(idCounter.value++),
        name: part,
        type: 'folder',
      };
      current.children.push(child);
    }
    current = child;
  }
  return current;
}

/**
 * Remove a child (by id) from anywhere inside a folder tree.
 * Returns the removed node, or null.
 */
function removeChildById(root, targetId) {
  if (!root.children) return null;
  for (let i = 0; i < root.children.length; i++) {
    if (root.children[i].id === targetId) {
      return root.children.splice(i, 1)[0];
    }
    const found = removeChildById(root.children[i], targetId);
    if (found) return found;
  }
  return null;
}

// ------------------------------------------------------------------
// Prepare the full categorized data (with the split applied)
// ------------------------------------------------------------------
function buildCategorizedData() {
  // We read the categorized JSON to get the bookmark lists.
  const CATEGORIZED_PATH = path.join(
    __dirname, '..', 'coax-climate/apps/web/bookmarks_categorized.json'
  );
  let categorizedPath = CATEGORIZED_PATH;
  if (!fs.existsSync(categorizedPath)) {
    categorizedPath = '/tmp/bookmarks_final.json';
  }
  console.log('Reading categorization from:', categorizedPath);
  const raw = JSON.parse(fs.readFileSync(categorizedPath, 'utf8'));

  const categories = { ...raw.categories };

  // Split "AI - LLMs & Platforms" into "LLM Models" and "AI Platforms & APIs"
  const llmAll = categories['AI - LLMs & Platforms'] || [];
  const llmModels = [];
  const aiPlatforms = [];
  for (const bm of llmAll) {
    if (LLM_MODELS_IDS.has(bm.id)) {
      llmModels.push(bm);
    } else {
      aiPlatforms.push(bm);
    }
  }
  delete categories['AI - LLMs & Platforms'];
  categories['LLM Models'] = llmModels;
  categories['AI Platforms & APIs'] = aiPlatforms;

  return categories;
}

// ------------------------------------------------------------------
// Main
// ------------------------------------------------------------------
function run() {
  console.log('=== Chrome Bookmarks Reorganizer ===\n');

  // 1. Read Chrome bookmarks
  console.log('Reading bookmarks file...');
  const bookmarks = JSON.parse(fs.readFileSync(BOOKMARKS_PATH, 'utf8'));

  // 2. Backup
  const backupPath = BOOKMARKS_PATH + '.backup.' + Date.now();
  fs.writeFileSync(backupPath, JSON.stringify(bookmarks, null, 3));
  console.log('Backup saved to:', backupPath);

  // 3. Find the parent folder
  let parentFolder = null;
  for (const root of Object.values(bookmarks.roots)) {
    parentFolder = findNode(root, PARENT_FOLDER_ID);
    if (parentFolder) break;
  }
  if (!parentFolder) {
    console.error('Could not find folder with id', PARENT_FOLDER_ID);
    process.exit(1);
  }
  const oldName = parentFolder.name;
  console.log(`Found "${oldName}" (id ${PARENT_FOLDER_ID}) with ${parentFolder.children.length} children`);

  // 4. Rename folder to "Dev"
  parentFolder.name = 'Dev';
  console.log(`Renamed "${oldName}" -> "Dev"`);

  // 5. Remove duplicates from the entire parent tree
  let removedCount = 0;
  function removeDuplicates(node) {
    if (!node.children) return;
    const before = node.children.length;
    node.children = node.children.filter(c => !DUPLICATE_IDS_TO_REMOVE.has(c.id));
    removedCount += before - node.children.length;
    node.children.forEach(removeDuplicates);
  }
  removeDuplicates(parentFolder);
  console.log(`Removed ${removedCount} duplicates`);

  // 6. Build categorized data with the split
  const categories = buildCategorizedData();

  // 7. Build a lookup of all bookmarks by ID inside the parent folder
  const bookmarkById = new Map();
  function indexBookmarks(node) {
    if (node.type === 'url') {
      bookmarkById.set(node.id, node);
    }
    if (node.children) node.children.forEach(indexBookmarks);
  }
  indexBookmarks(parentFolder);
  console.log(`Indexed ${bookmarkById.size} bookmarks by ID`);

  // 8. Setup ID counter & timestamp
  const idCounter = { value: getMaxId(bookmarks) + 1 };
  const now = chromeTimestamp();

  // 9. Ensure all target subfolder paths exist (creates the nested structure)
  const allPaths = new Set(Object.values(CATEGORY_TO_PATH));
  const targetFolders = {};
  for (const p of allPaths) {
    targetFolders[p] = ensureFolderPath(parentFolder, p, idCounter, now);
  }
  console.log(`\nEnsured ${allPaths.size} subfolder paths exist`);

  // 10. Move each categorized bookmark into its target subfolder
  let movedCount = 0;
  const categorySummary = {};

  for (const [categoryKey, bookmarkList] of Object.entries(categories)) {
    const targetPath = CATEGORY_TO_PATH[categoryKey];
    if (!targetPath) {
      console.warn(`  WARNING: No target path mapped for category "${categoryKey}"`);
      continue;
    }
    const folder = targetFolders[targetPath];
    let count = 0;

    for (const entry of bookmarkList) {
      if (DUPLICATE_IDS_TO_REMOVE.has(entry.id)) continue; // skip removed dupes
      const node = bookmarkById.get(entry.id);
      if (node) {
        // Remove from its current parent first
        removeChildById(parentFolder, entry.id);
        // Add to target subfolder
        folder.children.push(node);
        bookmarkById.delete(entry.id);
        movedCount++;
        count++;
      }
    }
    categorySummary[categoryKey] = { targetPath, count };
  }

  // 11. Move existing subfolders to their new homes
  let subfoldersMoved = 0;
  for (const [folderId, targetPath] of Object.entries(EXISTING_SUBFOLDER_MOVES)) {
    const folder = removeChildById(parentFolder, folderId);
    if (folder) {
      const target = targetFolders[targetPath];
      target.children.push(folder);
      subfoldersMoved++;
      console.log(`  Moved existing subfolder "${folder.name}" (id ${folderId}) -> ${targetPath}`);
    } else {
      console.log(`  Existing subfolder id ${folderId} not found (may already be moved)`);
    }
  }

  // 12. Collect any remaining uncategorized items at the top level of Dev/
  //     (items that weren't matched to any category)
  const uncategorized = [];
  const nestedFolderNames = new Set(
    parentFolder.children.filter(c => c.type === 'folder').map(c => c.name)
  );

  // Any loose URLs still directly under Dev/ are uncategorized
  const looseUrls = parentFolder.children.filter(c => c.type === 'url');
  if (looseUrls.length > 0) {
    const otherFolder = targetFolders['Other'];
    for (const url of looseUrls) {
      otherFolder.children.push(url);
    }
    console.log(`  Moved ${looseUrls.length} loose URLs into Other/`);
  }

  // Remove loose URLs from Dev/ top level (they're now in Other/)
  parentFolder.children = parentFolder.children.filter(c => c.type === 'folder');

  // 13. Reorder the top-level subfolders of Dev/ in the desired order
  const FOLDER_ORDER = [
    'AI',
    'Frontend',
    'Backend',
    'DevOps & Infra',
    'CLI & Utilities',
    'Security',
    'GIS & Geospatial',
    'Hardware & Physical',
    'Reading',
    'Productivity',
    'Other',
  ];

  const foldersByName = new Map();
  for (const child of parentFolder.children) {
    foldersByName.set(child.name, child);
  }
  const ordered = [];
  for (const name of FOLDER_ORDER) {
    const f = foldersByName.get(name);
    if (f) {
      ordered.push(f);
      foldersByName.delete(name);
    }
  }
  // Append any remaining folders not in the order list
  for (const f of foldersByName.values()) {
    ordered.push(f);
  }
  parentFolder.children = ordered;
  parentFolder.date_modified = now;

  // 14. Print summary
  console.log('\n=== Summary ===');
  console.log(`  Folder renamed: "${oldName}" -> "Dev"`);
  console.log(`  Duplicates removed: ${removedCount}`);
  console.log(`  Bookmarks moved into subfolders: ${movedCount}`);
  console.log(`  Existing subfolders relocated: ${subfoldersMoved}`);
  console.log(`  IDs allocated: ${idCounter.value - getMaxId(bookmarks)}`);
  console.log('');
  console.log('  Category breakdown:');
  for (const [cat, info] of Object.entries(categorySummary)) {
    console.log(`    ${cat} -> ${info.targetPath}: ${info.count} bookmarks`);
  }

  // Count total items in the tree
  let totalUrls = 0;
  let totalFolders = 0;
  function countAll(node) {
    if (node.type === 'url') totalUrls++;
    if (node.type === 'folder') totalFolders++;
    if (node.children) node.children.forEach(countAll);
  }
  countAll(parentFolder);
  console.log(`\n  Final Dev/ structure: ${totalFolders} folders, ${totalUrls} bookmarks`);

  // Print the folder tree
  console.log('\n  Folder tree:');
  function printTree(node, indent) {
    if (node.type === 'folder') {
      const urlCount = (node.children || []).filter(c => c.type === 'url').length;
      const folderCount = (node.children || []).filter(c => c.type === 'folder').length;
      const parts = [];
      if (urlCount > 0) parts.push(`${urlCount} bookmarks`);
      if (folderCount > 0) parts.push(`${folderCount} subfolders`);
      console.log(`${indent}${node.name}/ (${parts.join(', ')})`);
      if (node.children) {
        for (const child of node.children) {
          if (child.type === 'folder') {
            printTree(child, indent + '  ');
          }
        }
      }
    }
  }
  printTree(parentFolder, '    ');

  // 15. Update checksum & write back
  delete bookmarks.checksum;
  fs.writeFileSync(BOOKMARKS_PATH, JSON.stringify(bookmarks, null, 3));
  console.log('\nBookmarks file updated! Restart Chrome to see the changes.');
}

run();
