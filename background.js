/**
 * Bookie - Background Service Worker
 * Handles Ollama API communication for bookmark auto-categorization
 */

const OLLAMA_URLS = [
  'http://localhost:11434',
  'http://127.0.0.1:11434'
];

async function getOllamaBase() {
  for (const url of OLLAMA_URLS) {
    try {
      const res = await fetch(`${url}/api/tags`, { signal: AbortSignal.timeout(2000) });
      if (res.ok) return url;
    } catch {
      // Try next URL
    }
  }
  return null;
}

function normalizeText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function resolveSuggestedFolderIds(parsed, folders) {
  const validIds = new Set(folders.map((folder) => folder.id));
  const byName = new Map();
  const byPath = new Map();

  for (const folder of folders) {
    const normalizedName = normalizeText(folder.name);
    const normalizedPath = normalizeText(folder.path);
    if (normalizedName && !byName.has(normalizedName)) byName.set(normalizedName, folder.id);
    if (normalizedPath && !byPath.has(normalizedPath)) byPath.set(normalizedPath, folder.id);
  }

  const resolved = [];
  for (const value of Array.isArray(parsed) ? parsed : []) {
    if (typeof value !== 'string') continue;

    if (validIds.has(value)) {
      resolved.push(value);
      continue;
    }

    const normalized = normalizeText(value);
    const matchedId = byPath.get(normalized) || byName.get(normalized);
    if (matchedId) resolved.push(matchedId);
  }

  return [...new Set(resolved)].slice(0, 3);
}

/**
 * Extract topic keywords from a URL and title to help pre-filter folders.
 * e.g. "https://github.com/user/openscreen" → ["github", "openscreen", "dev", "code", "tools"]
 */
function extractKeywords(title, url) {
  const keywords = new Set();

  // Domain-based category hints
  const domainHints = {
    'github.com': ['dev', 'code', 'tools', 'programming', 'software', 'open source'],
    'gitlab.com': ['dev', 'code', 'tools', 'programming', 'software'],
    'stackoverflow.com': ['dev', 'code', 'programming', 'reference'],
    'npmjs.com': ['dev', 'tools', 'javascript', 'programming'],
    'pypi.org': ['dev', 'tools', 'python', 'programming'],
    'medium.com': ['articles', 'reading', 'blog'],
    'youtube.com': ['video', 'media', 'entertainment'],
    'arxiv.org': ['research', 'papers', 'academic', 'science'],
    'docs.google.com': ['documents', 'google', 'productivity'],
    'figma.com': ['design', 'ui', 'tools'],
    'dribbble.com': ['design', 'ui', 'inspiration'],
    'notion.so': ['productivity', 'notes', 'tools'],
    'linkedin.com': ['career', 'jobs', 'networking', 'professional'],
    'reddit.com': ['community', 'discussion', 'forum'],
    'twitter.com': ['social', 'news'],
    'x.com': ['social', 'news'],
    'news.ycombinator.com': ['tech', 'news', 'dev', 'startups'],
  };

  try {
    const parsed = new URL(url);
    const domain = parsed.hostname.replace('www.', '');

    // Add domain hints
    for (const [pattern, hints] of Object.entries(domainHints)) {
      if (domain.includes(pattern)) hints.forEach(h => keywords.add(h));
    }

    // Add path segments as keywords (skip short ones)
    parsed.pathname.split('/').filter(s => s.length > 2).forEach(s => {
      keywords.add(s.toLowerCase().replace(/[^a-z0-9]/g, ''));
    });
  } catch { /* invalid URL */ }

  // Add title words (skip common short words)
  const stopWords = new Set(['the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'has', 'have', 'not', 'but', 'its']);
  (title || '').toLowerCase().split(/\W+/).filter(w => w.length > 2 && !stopWords.has(w)).forEach(w => keywords.add(w));

  return [...keywords];
}

/**
 * Score and pre-filter folders based on keyword overlap with the bookmark.
 * Returns top ~15 candidates so the LLM has a manageable, relevant set.
 */
function preFilterFolders(folders, keywords) {
  if (folders.length <= 15) return folders;

  const scored = folders.map(folder => {
    const folderText = normalizeText(`${folder.name} ${folder.path}`);
    let score = 0;
    for (const kw of keywords) {
      if (folderText.includes(kw)) score += 2;
      // Partial match (keyword is substring of folder word or vice versa)
      for (const word of folderText.split(' ')) {
        if (word.length > 2 && kw.length > 2 && (word.includes(kw) || kw.includes(word))) {
          score += 1;
        }
      }
    }
    return { folder, score };
  });

  // Sort by score descending, take top 15 (always include at least some even with 0 score)
  scored.sort((a, b) => b.score - a.score);
  const candidates = scored.slice(0, 15).map(s => s.folder);
  return candidates;
}

async function suggestFolders(folders, bookmark) {
  const base = await getOllamaBase();
  if (!base) return { error: 'ollama_not_running' };

  // Extract keywords and pre-filter folders for better LLM accuracy
  const keywords = extractKeywords(bookmark.title, bookmark.url);
  const candidates = preFilterFolders(folders, keywords);

  // Build a concise folder list (just id and name, no noise)
  const folderList = candidates.map(f => `${f.id}: ${f.name}`).join('\n');

  const prompt = `Categorize this bookmark into the best matching folders.

Bookmark: "${bookmark.title}"
URL: ${bookmark.url}
${keywords.length ? `Topics: ${keywords.slice(0, 8).join(', ')}` : ''}

Available folders:
${folderList}

Pick the 3 folders that best match this bookmark's topic. Return ONLY a JSON array of folder IDs (the numbers before the colon). Example: ["123","456","789"]

Answer:`;

  try {
    const res = await fetch(`${base}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'llama3.2:3b',
        prompt,
        stream: false,
        options: { temperature: 0.1, num_predict: 60 }
      }),
      signal: AbortSignal.timeout(60000)
    });

    if (!res.ok) {
      const body = await res.text().catch(() => '');
      return { error: `ollama_http_${res.status}`, details: body || res.statusText };
    }

    const data = await res.json();
    const text = (data.response || '').trim();

    const match = text.match(/\[[\s\S]*?\]/);
    if (match) {
      try {
        const parsed = JSON.parse(match[0]);
        const valid = resolveSuggestedFolderIds(parsed, folders);
        return { suggestions: valid, raw: text, keywords, candidateCount: candidates.length };
      } catch (err) {
        return { error: 'invalid_json', details: err.message, raw: text };
      }
    }
    return { suggestions: [], raw: text, keywords };
  } catch (err) {
    return { error: err.message };
  }
}

async function checkOllamaStatus() {
  const base = await getOllamaBase();
  if (!base) return { running: false, models: [] };

  try {
    const res = await fetch(`${base}/api/tags`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      return { running: false, models: [], error: `ollama_http_${res.status}`, details: body || res.statusText };
    }
    const data = await res.json();
    const models = (data.models || []).map(m => m.name);
    return { running: true, models };
  } catch (err) {
    return { running: false, models: [], error: err.message };
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === 'SUGGEST_FOLDERS') {
    suggestFolders(message.folderNames, message.bookmark).then(sendResponse);
    return true; // Keep channel open for async response
  }
  if (message.type === 'CHECK_OLLAMA') {
    checkOllamaStatus().then(sendResponse);
    return true;
  }
});
