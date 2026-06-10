#!/usr/bin/env node
/**
 * Clean up bookmarks bar top-level structure.
 * IMPORTANT: Close Chrome before running!
 */

const fs = require('fs');
const path = require('path');

const BOOKMARKS_PATH = path.join(
  process.env.HOME,
  'Library/Application Support/Google/Chrome/Default/Bookmarks'
);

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

function chromeTimestamp() {
  const epoch = Date.UTC(1601, 0, 1);
  return String((Date.now() - epoch) * 1000);
}

function removeChildById(parent, id) {
  if (!parent.children) return null;
  const idx = parent.children.findIndex(c => c.id === id);
  if (idx !== -1) return parent.children.splice(idx, 1)[0];
  return null;
}

function findNodeById(node, id) {
  if (node.id === id) return node;
  if (node.children) {
    for (const child of node.children) {
      const found = findNodeById(child, id);
      if (found) return found;
    }
  }
  return null;
}

function makeFolder(name, idCounter, now) {
  return {
    children: [],
    date_added: now,
    date_last_used: '0',
    date_modified: now,
    guid: crypto.randomUUID(),
    id: String(idCounter.value++),
    name,
    type: 'folder',
  };
}

function run() {
  console.log('=== Bookmarks Bar Cleanup ===\n');

  const bookmarks = JSON.parse(fs.readFileSync(BOOKMARKS_PATH, 'utf8'));

  // Backup
  const backupPath = BOOKMARKS_PATH + '.backup.' + Date.now();
  fs.writeFileSync(backupPath, JSON.stringify(bookmarks, null, 3));
  console.log('Backup saved to:', backupPath);

  const bar = bookmarks.roots.bookmark_bar;
  const idCounter = { value: getMaxId(bookmarks) + 1 };
  const now = chromeTimestamp();

  // References to existing folders/items
  const projects = bar.children.find(c => c.id === '2338'); // Projects
  const personal = bar.children.find(c => c.id === '2161'); // Personal
  const dev = findNodeById(projects, '2339');                // Dev (inside Projects)

  if (!projects || !personal || !dev) {
    console.error('Could not find Projects, Personal, or Dev folder');
    process.exit(1);
  }

  // ──────────────────────────────────────────
  // 1. Create "Emails & Cal" folder
  // ──────────────────────────────────────────
  const emailsCal = makeFolder('Emails & Cal', idCounter, now);
  const emailIds = ['2158', '2159', '2160']; // Certain Email, Gmail, Google Cal
  for (const id of emailIds) {
    const node = removeChildById(bar, id);
    if (node) emailsCal.children.push(node);
  }
  console.log(`Created "Emails & Cal" with ${emailsCal.children.length} items`);

  // ──────────────────────────────────────────
  // 2. Create "Quick Reads" folder
  // ──────────────────────────────────────────
  const quickReads = makeFolder('Quick Reads', idCounter, now);

  // Blogosphere from bar
  const blogosphere = removeChildById(bar, '9058');
  if (blogosphere) quickReads.children.push(blogosphere);

  // Pull Lime Reader from Dev/Productivity (id 2638)
  const devProductivity = findNodeById(dev, '2638');
  if (devProductivity) {
    // Find the Productivity folder inside Dev
    for (const child of dev.children) {
      if (child.type === 'folder' && child.name === 'Productivity') {
        const lr = removeChildById(child, '2638');
        if (lr) quickReads.children.push(lr);
        break;
      }
    }
  }

  // Pull Hacker News from Dev/Other (id 2691)
  for (const child of dev.children) {
    if (child.type === 'folder' && child.name === 'Other') {
      const hn = removeChildById(child, '2691');
      if (hn) quickReads.children.push(hn);
      break;
    }
  }

  console.log(`Created "Quick Reads" with ${quickReads.children.length} items`);

  // ──────────────────────────────────────────
  // 3. Move Schwab API into Dev/Backend/APIs & Databases
  // ──────────────────────────────────────────
  const schwab = removeChildById(bar, '3195');
  if (schwab) {
    for (const child of dev.children) {
      if (child.type === 'folder' && child.name === 'Backend') {
        for (const sub of child.children) {
          if (sub.type === 'folder' && sub.name === 'APIs & Databases') {
            sub.children.push(schwab);
            console.log('Moved Schwab API into Dev/Backend/APIs & Databases');
            break;
          }
        }
        break;
      }
    }
  }

  // ──────────────────────────────────────────
  // 4. Move Dev from Projects to top-level bar
  // ──────────────────────────────────────────
  const devNode = removeChildById(projects, '2339');
  if (!devNode) {
    console.error('Could not remove Dev from Projects');
    process.exit(1);
  }
  console.log('Moved Dev to top-level bookmarks bar');

  // ──────────────────────────────────────────
  // 5. Move "The End" into Personal as "Research / Dark Enlightenment"
  // ──────────────────────────────────────────
  const theEnd = removeChildById(bar, '3102');
  if (theEnd) {
    // Check if Personal has a Research folder, create if not
    let research = personal.children.find(c => c.type === 'folder' && c.name === 'Research');
    if (!research) {
      research = makeFolder('Research', idCounter, now);
      personal.children.push(research);
    }
    theEnd.name = 'Dark Enlightenment';
    research.children.push(theEnd);
    console.log('Moved "The End" into Personal/Research/Dark Enlightenment');
  }

  // ──────────────────────────────────────────
  // 6. Move CMGE into Personal/Research
  // ──────────────────────────────────────────
  const cmge = removeChildById(bar, '3115');
  if (cmge) {
    let research = personal.children.find(c => c.type === 'folder' && c.name === 'Research');
    if (!research) {
      research = makeFolder('Research', idCounter, now);
      personal.children.push(research);
    }
    cmge.name = 'Policy & Energy';
    research.children.push(cmge);
    console.log('Moved CMGE into Personal/Research/Policy & Energy');
  }

  // ──────────────────────────────────────────
  // 7. Move Money Tree into Projects as "Fundraising"
  // ──────────────────────────────────────────
  const moneyTree = removeChildById(bar, '3183');
  if (moneyTree) {
    moneyTree.name = 'Fundraising';
    projects.children.push(moneyTree);
    console.log('Moved "Money Tree" into Projects/Fundraising');
  }

  // ──────────────────────────────────────────
  // 8. Move Solacia into Projects
  // ──────────────────────────────────────────
  const solacia = removeChildById(bar, '3132');
  if (solacia) {
    projects.children.push(solacia);
    console.log('Moved Solacia into Projects');
  }

  // ──────────────────────────────────────────
  // 9. Rebuild bookmarks bar in clean order
  // ──────────────────────────────────────────
  // Remove all current children, rebuild in order
  const news = removeChildById(bar, '3074');

  // Remaining items (should be empty now, but just in case)
  const remaining = [...bar.children];
  bar.children = [
    emailsCal,
    quickReads,
    devNode,
    projects,
    personal,
  ];
  if (news) bar.children.push(news);
  bar.children.push(...remaining);

  bar.date_modified = now;

  // ──────────────────────────────────────────
  // Print final structure
  // ──────────────────────────────────────────
  console.log('\n=== Final Bookmarks Bar ===');
  bar.children.forEach((c, i) => {
    const type = c.type === 'folder' ? 'FOLDER' : 'URL';
    const detail = c.type === 'folder' ? `(${c.children.length} children)` : '';
    console.log(`  ${i + 1}. ${type}: ${c.name} ${detail}`);
    if (c.type === 'folder') {
      c.children.forEach(sub => {
        if (sub.type === 'folder') {
          console.log(`      └── ${sub.name} (${sub.children?.length || 0} children)`);
        }
      });
    }
  });

  // Write
  delete bookmarks.checksum;
  fs.writeFileSync(BOOKMARKS_PATH, JSON.stringify(bookmarks, null, 3));
  console.log('\nBookmarks file updated! Restart Chrome to see changes.');
}

run();
