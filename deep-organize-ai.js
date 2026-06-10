#!/usr/bin/env node
/**
 * Deep organize AI subfolders and other Dev subfolders into granular sub-subfolders.
 * IMPORTANT: Close Chrome before running!
 */

const fs = require('fs');
const path = require('path');

const BM = path.join(process.env.HOME, 'Library/Application Support/Google/Chrome/Default/Bookmarks');

function getMaxId(bookmarks) {
  let maxId = 0;
  (function walk(n) { const id = parseInt(n.id, 10); if (!isNaN(id) && id > maxId) maxId = id; if (n.children) n.children.forEach(walk); })(bookmarks.roots.bookmark_bar);
  (function walk(n) { const id = parseInt(n.id, 10); if (!isNaN(id) && id > maxId) maxId = id; if (n.children) n.children.forEach(walk); })(bookmarks.roots.other);
  return maxId;
}

function chromeTs() { return String((Date.now() - Date.UTC(1601, 0, 1)) * 1000); }

function findFolder(root, name) {
  if (root.name === name && root.type === 'folder') return root;
  if (root.children) for (const c of root.children) { const f = findFolder(c, name); if (f) return f; }
  return null;
}

function removeById(parent, id) {
  if (!parent.children) return null;
  const idx = parent.children.findIndex(c => c.id === id);
  return idx !== -1 ? parent.children.splice(idx, 1)[0] : null;
}

function makeFolder(name, idCounter, now) {
  return { children: [], date_added: now, date_last_used: '0', date_modified: now, guid: crypto.randomUUID(), id: String(idCounter.value++), name, type: 'folder' };
}

function moveItems(sourceFolder, ids, targetFolder) {
  let moved = 0;
  for (const id of ids) {
    const node = removeById(sourceFolder, id);
    if (node) { targetFolder.children.push(node); moved++; }
  }
  return moved;
}

function run() {
  console.log('=== Deep AI & Dev Organization ===\n');
  const bookmarks = JSON.parse(fs.readFileSync(BM, 'utf8'));
  fs.writeFileSync(BM + '.backup.' + Date.now(), JSON.stringify(bookmarks, null, 3));

  const idC = { value: getMaxId(bookmarks) + 1 };
  const now = chromeTs();
  const dev = findFolder(bookmarks.roots.bookmark_bar, 'Dev');
  const ai = findFolder(dev, 'AI');

  // ═══════════════════════════════════════════
  // AI / Agents & Frameworks
  // ═══════════════════════════════════════════
  const agents = findFolder(ai, 'Agents & Frameworks');
  const agLibs = makeFolder('Libraries', idC, now);
  const agCoding = makeFolder('Coding Agents', idC, now);
  const agReading = makeFolder('Reading', idC, now);
  const agLeaderboards = makeFolder('Leaderboards', idC, now);
  const agProtocols = makeFolder('Protocols & Infra', idC, now);

  moveItems(agents, [
    '2375', '2376', // AG2
    '2439', '2440', // PydanticAI llms.txt
    '2415',         // PydanticAI podcast
    '2481',         // smolagents
    '2430',         // HumanLayer
    '2482',         // BAML examples
    '2465', '2464', // pixelagent
    '2713',         // hive
    '2377',         // LARS
    '3229',         // huggingface/skills
    '2469',         // airweave
    '2709',         // kw-sdk
    '2692',         // pi-mono/ai
    '2710',         // rowboat
  ], agLibs);

  moveItems(agents, [
    '3227',         // AsyncReview
    '3223',         // proliferate
    '2716',         // seedbot
    '2693',         // sandbox-agent
    '3211',         // promptscout
    '3212',         // trekker
    '2483',         // bobby discord BA
    '2642',         // gastown
    '3233',         // hermes-agent
    '3259',         // tilth
    '3220',         // pixel-agents
    '2484',         // just-prompt
  ], agCoding);

  moveItems(agents, [
    '2381',         // Agents Kaggle whitepaper
    '2382',         // Google Blueprint Agents YouTube
    '2446',         // Stanford webinar
    '2565',         // How I'm using coding agents
    '2639',         // Welcome to Gas Town (Yegge)
    '3255',         // Wasteland Gas Towns (Yegge)
    '2609',         // awesome-agentic-patterns
    '2607',         // ai-that-works
    '2437',         // ruvnet
    '2491',         // Genspark Super Agent
    '2597',         // Google Workspace agents
  ], agReading);

  moveItems(agents, ['3080'], agLeaderboards); // Aider

  moveItems(agents, [
    '2557',         // Agent Client Protocol
    '3251',         // schelling-protocol
    '3240',         // Agent Graph Database
    '2438',         // Langfuse
    '3237',         // Agent Commune
  ], agProtocols);

  // Anything remaining stays in Agents & Frameworks as uncategorized
  const agRemaining = agents.children.filter(c => c.type === 'url');
  agents.children = [agLibs, agCoding, agProtocols, agReading, agLeaderboards];
  if (agRemaining.length > 0) agents.children.push(...agRemaining);
  console.log(`Agents & Frameworks: ${agLibs.children.length} libs, ${agCoding.children.length} coding, ${agProtocols.children.length} protocols, ${agReading.children.length} reading, ${agLeaderboards.children.length} leaderboards, ${agRemaining.length} remaining`);

  // ═══════════════════════════════════════════
  // AI / LLM Models
  // ═══════════════════════════════════════════
  const llm = findFolder(ai, 'LLM Models');
  const llmModels = makeFolder('Models', idC, now);
  const llmLeaderboards = makeFolder('Leaderboards & Benchmarks', idC, now);

  moveItems(llm, [
    '2400',         // DeepSeek
    '2666',         // distil-whisper
    '9044',         // Gemma 4
    '9047',         // GLM-5V
    '9045',         // Holo3
    '9054',         // VibeVoice
    '2384',         // NanoGPT
    '2665',         // PersonaPlex
    '2618',         // instant-ngp NeRF
    '2704',         // OAT
    '2657', '9046', // Qwen
    '3344',         // awesome-whisper
    '2655',         // World Labs
    '2614',         // multimodal sleep model
    '3297',         // NVIDIA NIM
    '9050',         // AI Discovery Award
  ], llmModels);

  moveItems(llm, [
    '3079',         // GPT Arena
    '3281',         // llmfit
  ], llmLeaderboards);

  const llmRemaining = llm.children.filter(c => c.type === 'url');
  llm.children = [llmModels, llmLeaderboards];
  if (llmRemaining.length > 0) llm.children.push(...llmRemaining);
  console.log(`LLM Models: ${llmModels.children.length} models, ${llmLeaderboards.children.length} leaderboards, ${llmRemaining.length} remaining`);

  // ═══════════════════════════════════════════
  // AI / Platforms & APIs
  // ═══════════════════════════════════════════
  const plat = findFolder(ai, 'Platforms & APIs');
  const platDocs = makeFolder('Docs & Guides', idC, now);
  const platResearch = makeFolder('Research', idC, now);

  moveItems(plat, [
    '2531',         // Anthropic Academy
    '2396',         // Few-Shot Prompting
    '2616',         // advanced tool use Anthropic
    '2670',         // Agentic Vision Gemini
    '2418',         // Speechmatics
    '2426',         // Mistral API
    '2427',         // Requesty
    '2637',         // Structured LLM outputs
    '2588',         // Structured outputs Claude
    '2367',         // AI Engineering Reading List
    '3298',         // Google Cloud billing
  ], platDocs);

  moveItems(plat, [
    '2453',         // arxiv paper
    '2403',         // AI Alignment Forum
    '3289',         // LLM Architecture Gallery
    '3303',         // Measuring Progress AGI
    '2452',         // Google AI Futures Fund
    '3078',         // ARC Prize
  ], platResearch);

  const platRemaining = plat.children.filter(c => c.type === 'url');
  plat.children = [platDocs, platResearch];
  if (platRemaining.length > 0) plat.children.push(...platRemaining);
  console.log(`Platforms & APIs: ${platDocs.children.length} docs, ${platResearch.children.length} research, ${platRemaining.length} remaining`);

  // ═══════════════════════════════════════════
  // AI / MCP & Claude Code
  // ═══════════════════════════════════════════
  const mcp = findFolder(ai, 'MCP & Claude Code');
  const mcpServers = makeFolder('MCP Servers', idC, now);
  const mcpClaude = makeFolder('Claude Code', idC, now);
  const mcpSkills = makeFolder('Skills & Marketplaces', idC, now);

  moveItems(mcp, [
    '2379',         // awesome-mcp-servers
    '2383',         // MCP servers repo
    '2364',         // MCP intro
    '2369',         // cline MCP quickstart
    '2417',         // Experimental MCP quick start
    '2402',         // researcher-mcp
    '2505',         // zen-mcp-server
    '2459',         // Canva MCP
    '2527',         // extension-tools
    '2386',         // @modelcontextprotocol npm
    '2388',         // mcp-openai
    '2389',         // llmling
    '2390',         // bamboo-server
    '2387',         // PyPI search
    '2528',         // WebMCP
    '2715',         // WebMCP preview
    '2513',         // supermemory-mcp
    '2546',         // mcp-google-map (if present)
    '3246',         // open-source-postman-for-mcp
    '3225',         // Wolfram MCP
    '2647',         // MCP-CLI speedup HN
    '9060',         // travel-hacking-toolkit
    '3253',         // claudeclaw
  ], mcpServers);

  moveItems(mcp, [
    '2535',         // awesome-claude-code
    '2536',         // claude-hooks
    '2537',         // claude-code-hooks-multi-agent
    '2538',         // tdd-guard
    '2523',         // Claude Code Config Guide
    '2633',         // Claude Code Mastery
    '2510',         // ccusage
    '2511',         // Claude-Code-Usage-Monitor
    '2654',         // claude-chill
    '3236',         // openpaw
    '3218',         // reddit claude code setup
    '3351',         // Anatomy of .claude/ folder
  ], mcpClaude);

  moveItems(mcp, [
    '2652',         // SkillRegistry
    '2650',         // Agent Skills Directory
    '2601',         // SkillsMP
    '2622',         // Claude Marketplace
    '2696',         // skillfish
    '2623',         // claude-scientific-skills
  ], mcpSkills);

  const mcpRemaining = mcp.children.filter(c => c.type === 'url');
  mcp.children = [mcpServers, mcpClaude, mcpSkills];
  if (mcpRemaining.length > 0) mcp.children.push(...mcpRemaining);
  console.log(`MCP & Claude Code: ${mcpServers.children.length} servers, ${mcpClaude.children.length} claude, ${mcpSkills.children.length} skills, ${mcpRemaining.length} remaining`);

  // ═══════════════════════════════════════════
  // AI / Apps & Tools
  // ═══════════════════════════════════════════
  const apps = findFolder(ai, 'Apps & Tools');
  const appsWriting = makeFolder('Writing & Docs', idC, now);
  const appsProductivity = makeFolder('Productivity', idC, now);
  const appsCoding = makeFolder('Coding Tools', idC, now);
  const appsVoice = makeFolder('Voice & Media', idC, now);
  const appsIndustry = makeFolder('Industry', idC, now);

  moveItems(apps, [
    '2411',         // Writesonic
    '2596',         // PaperDebugger
    '2668',         // Prism LaTeX
    '2586',         // Supadocs
    '2643',         // DeepWiki
    '2444',         // deepwiki-open
    '2542',         // Halluminate
  ], appsWriting);

  moveItems(apps, [
    '2463',         // Carousel Excel
    '2493',         // Melder Excel
    '2574',         // NotebookLM
    '2550',         // Epicenter
    '2549',         // epicenter/whispering
    '2526',         // Dash AI Chat
    '2712',         // Livedocs
    '2462',         // DataSci.pro
    '2457',         // ContextualAI
    '3262',         // claude-tax-filing
  ], appsProductivity);

  moveItems(apps, [
    '2368',         // Repo Prompt
    '2472',         // prompt-kit
    '2695',         // react-grab
    '3216',         // React Grab site
    '2585',         // Oversteer
    '2423',         // Top Vibe Coding Tools
    '3347',         // Vibe Coding XR
    '2636',         // Impeccable
    '2696',         // skillfish (might already be moved)
    '9040',         // cushion
    '3284',         // Clam
    '3252',         // TinyFish
    '2674',         // Project Genie
  ], appsCoding);

  moveItems(apps, [
    '2419',         // superwhisper
    '2504',         // Willow Voice
    '2407',         // Gulp
    '3285',         // GladeKit
  ], appsVoice);

  moveItems(apps, [
    '2678',         // Harvey legal
    '3247',         // Vesence law
    '2477',         // Nomi sales
    '2711',         // Clawe marketing
    '2416',         // Reworkd
    '3257',         // Exa API
  ], appsIndustry);

  const appsRemaining = apps.children.filter(c => c.type === 'url');
  apps.children = [appsCoding, appsWriting, appsProductivity, appsVoice, appsIndustry];
  if (appsRemaining.length > 0) apps.children.push(...appsRemaining);
  console.log(`Apps & Tools: ${appsCoding.children.length} coding, ${appsWriting.children.length} writing, ${appsProductivity.children.length} productivity, ${appsVoice.children.length} voice, ${appsIndustry.children.length} industry, ${appsRemaining.length} remaining`);

  // ═══════════════════════════════════════════
  // AI / Browser Automation - already tight, add leaderboard subfolder
  // ═══════════════════════════════════════════
  const browser = findFolder(ai, 'Browser Automation');
  const browserLeaderboards = makeFolder('Leaderboards', idC, now);
  moveItems(browser, ['2606'], browserLeaderboards); // Steel leaderboard
  const browserLibs = browser.children.filter(c => c.type === 'url');
  browser.children = [browserLeaderboards, ...browserLibs];
  console.log(`Browser Automation: 1 leaderboard, ${browserLibs.length} libraries`);

  // ═══════════════════════════════════════════
  // AI / Document & OCR - split into tools vs research
  // ═══════════════════════════════════════════
  const docOcr = findFolder(ai, 'Document & OCR');
  const docTools = makeFolder('Tools & Libraries', idC, now);
  const docResearch = makeFolder('Research & Benchmarks', idC, now);

  moveItems(docOcr, [
    '2460',         // marker PDF->MD
    '2644',         // MinerU
    '2461',         // chonkie
    '2605',         // zpdf
    '2649',         // ocrbase
    '2662',         // GutenOCR
    '2671',         // DeepSeek-OCR-2
    '2663',         // Fox multi-page
    '2664',         // synthdog
    '2398',         // DocIngest
    '2572',         // extend
    '2515',         // Reducto
    '2507',         // Nanonets OCR
    '2518',         // V7
    '3238',         // words-to-data
    '2378',         // Datalab
  ], docTools);

  moveItems(docOcr, [
    '2667',         // OmniDocBench
    '2408',         // PDFs to Insights Gemini
  ], docResearch);

  const docRemaining = docOcr.children.filter(c => c.type === 'url');
  docOcr.children = [docTools, docResearch];
  if (docRemaining.length > 0) docOcr.children.push(...docRemaining);
  console.log(`Document & OCR: ${docTools.children.length} tools, ${docResearch.children.length} research, ${docRemaining.length} remaining`);

  // ═══════════════════════════════════════════
  // AI / RAG & Knowledge - split into tools vs research
  // ═══════════════════════════════════════════
  const rag = findFolder(ai, 'RAG & Knowledge');
  const ragTools = makeFolder('Tools & Databases', idC, now);
  const ragResearch = makeFolder('Research & Tutorials', idC, now);

  moveItems(rag, [
    '2568',         // pgvector
    '2571',         // turbopuffer
    '2475',         // HelixDB
    '3286',         // Cortex/HydraDB
    '3241',         // graphiti knowledge graphs
    '3266',         // Graph-Oriented Generation
    '2566',         // Ragie
    '2569', '2567', // SciPhi/R2R
    '2380',         // ZeroEntropy
    '2457',         // ContextualAI (might already be moved)
    '3226',         // LEANN
    '2428',         // RAG_Techniques
    '2443',         // all-rag-techniques
    '2410',         // weaviate recipes
  ], ragTools);

  moveItems(rag, [
    '2454',         // Multimodal-RAG-Survey
    '2456',         // Multimodal RAG Survey site
    '2441',         // mRAG Gemini notebook
    '2442',         // Intro multimodal RAG YouTube
    '2372',         // Multimodal VDR Demo
    '2373',         // Visual Document Retrieval
  ], ragResearch);

  const ragRemaining = rag.children.filter(c => c.type === 'url');
  rag.children = [ragTools, ragResearch];
  if (ragRemaining.length > 0) rag.children.push(...ragRemaining);
  console.log(`RAG & Knowledge: ${ragTools.children.length} tools, ${ragResearch.children.length} research, ${ragRemaining.length} remaining`);

  // ═══════════════════════════════════════════
  // Print final AI tree
  // ═══════════════════════════════════════════
  console.log('\n=== Final AI/ Structure ===');
  function printTree(node, indent = '') {
    const kids = (node.children || []).filter(c => c.type === 'folder');
    const urls = (node.children || []).filter(c => c.type === 'url');
    console.log(`${indent}${node.name}/ (${urls.length} bookmarks${kids.length ? ', ' + kids.length + ' subfolders' : ''})`);
    kids.forEach(k => printTree(k, indent + '  '));
  }
  printTree(ai);

  delete bookmarks.checksum;
  fs.writeFileSync(BM, JSON.stringify(bookmarks, null, 3));
  console.log('\nSaved! Restart Chrome to see changes.');
}

run();
