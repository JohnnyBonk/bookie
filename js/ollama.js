/**
 * Ollama API integration - handles connection checking and folder suggestions
 * Uses streaming to avoid empty response / timeout issues in Chrome extensions
 */

const OLLAMA_URLS = ['http://localhost:11434', 'http://127.0.0.1:11434'];

let _base = null;

export async function checkOllama() {
  for (const url of OLLAMA_URLS) {
    try {
      const res = await fetch(`${url}/api/tags`, { signal: AbortSignal.timeout(3000) });
      if (res.ok) {
        _base = url;
        console.log('Ollama connected:', url);
        return true;
      }
    } catch (e) {
      console.log('Ollama not at', url, '-', e.message);
    }
  }
  _base = null;
  return false;
}

export async function suggestFolders(folderNames, bookmark) {
  if (!_base) return [];

  const prompt = `You are a bookmark organizer. Given existing bookmark folders and a new bookmark, suggest the top 3 best folders to file it in.

Return ONLY a JSON array of folder names from the list. No other text.

Folders: ${JSON.stringify(folderNames)}

Bookmark title: ${bookmark.title}
Bookmark URL: ${bookmark.url}

JSON array of 3 best-matching folder names:`;

  try {
    const res = await fetch(`${_base}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'llama3.2:3b',
        messages: [{ role: 'user', content: prompt }],
        stream: true,
        options: { temperature: 0.2, num_predict: 100 }
      }),
      signal: AbortSignal.timeout(60000)
    });

    if (!res.ok) {
      console.error('Ollama response:', res.status, res.statusText);
      return [];
    }

    // Read streaming NDJSON response and accumulate content
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let fullText = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const chunk = decoder.decode(value, { stream: true });
      for (const line of chunk.split('\n')) {
        if (!line.trim()) continue;
        try {
          const parsed = JSON.parse(line);
          fullText += parsed.message?.content || '';
        } catch {
          // Skip malformed lines
        }
      }
    }

    console.log('Ollama full response:', fullText);

    // Extract JSON array from response
    const match = fullText.match(/\[[\s\S]*?\]/);
    if (!match) return [];

    const suggestions = JSON.parse(match[0]);
    return suggestions.filter(s => folderNames.includes(s)).slice(0, 3);
  } catch (err) {
    console.error('Ollama suggestion error:', err);
    return [];
  }
}
