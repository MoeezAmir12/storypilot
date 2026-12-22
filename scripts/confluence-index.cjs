#!/usr/bin/env node
'use strict';
/**
 * Optional: turns a Confluence "table of contents" page, a table that links to every story's own page, into the lookup
 * the dashboard uses to prefill each story's source link: state/confluence-index.json.
 *
 *   node confluence-index.cjs              fetches the page config confluence.indexPageId through the REST API
 *   node confluence-index.cjs <file>       reads a saved copy instead (Markdown or HTML)
 *        [--out <file>]
 *
 * Every table row with a link becomes an entry. A story finds its row by a Jira key in the row, else by the title pattern
 * in config jira.titlePattern, else by its title. Without an index, StoryPilot plans from the Jira issue and the pages it
 * links to.
 */
const fs = require('fs');
const path = require('path');
const SM = require('./story-model.cjs');
const { decodeEntities } = require('./story-url.cjs');

const plain = s => decodeEntities(String(s || '').replace(/<[^>]{0,2000}>/g, ' ')).replace(/\s+/g, ' ').trim();
const normTitle = t => String(t || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** The page's table rows as { cells: [text], url }. */
function rows(source) {
  const out = [];
  if (/<table\b/i.test(source)) {
    for (const tr of source.split(/<\/tr>/i)) {
      const at = tr.search(/<tr\b/i);
      if (at < 0) continue;
      const row = tr.slice(at);
      const href = /<a\b[^>]{0,2000}?\bhref="(https?:\/\/[^"]+)"/i.exec(row);
      if (href) out.push({ cells: row.split(/<\/t[dh]>/i).map(plain).filter(Boolean), url: decodeEntities(href[1]) });
    }
    return out;
  }
  for (const line of source.split(/\r?\n/)) {
    if (!line.trim().startsWith('|') || /^\s*\|[\s:|-]+$/.test(line)) continue;
    const m = /\]\((https?:\/\/[^)\s]+)\)|<(https?:\/\/[^>\s]+)>|(https?:\/\/[^\s|]+)/.exec(line);
    if (m) out.push({ cells: line.split('|').slice(1, -1).map(c => c.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*\*/g, '').trim()).filter(Boolean), url: m[1] || m[2] || m[3] });
  }
  return out;
}

function buildIndex(source, config = {}) {
  const index = { byKey: {}, byStory: {}, byTitle: {} };
  for (const { cells, url: raw } of rows(source)) {
    const url = raw.replace(/[?&]atlOrigin=[^&#]*/, '');
    const id = (/\/(?:folder|pages)\/(\d+)/.exec(url) || [])[1] || null;
    // The story's name is the longest cell that is not the link itself.
    const name = cells.filter(c => !/^https?:\/\//.test(c)).sort((a, b) => b.length - a.length)[0] || '';
    const entry = { url, kind: /\/folder\/\d+/.test(url) ? 'folder' : 'page', id, name };
    const text = cells.join(' ');
    for (const key of text.match(/\b[A-Z][A-Z0-9_]{0,19}-\d{1,7}\b/g) || []) index.byKey[key] = index.byKey[key] || entry;
    for (const cell of cells) {
      const story = SM.titleRegex(config) ? SM.storyInfo({ key: 'X-0', summary: cell }, config) : null;
      if (story) { index.byStory[story.id] = index.byStory[story.id] || entry; index.byTitle[normTitle(story.title)] = entry; }
    }
    const bare = name.replace(/^\s*[A-Z][A-Z0-9_]{0,19}-\d{1,7}\s*[:\u2013\u2014-]?\s*/, '');
    if (normTitle(bare)) index.byTitle[normTitle(bare)] = index.byTitle[normTitle(bare)] || entry;
  }
  return index;
}

async function main() {
  const { loadConfig, storyHome } = require('./config.cjs');
  const atlassian = require('./atlassian.cjs');
  const home = storyHome();
  const config = loadConfig(home);
  const argv = process.argv.slice(2);
  const outAt = argv.indexOf('--out');
  const out = outAt >= 0 ? argv[outAt + 1] : path.join(home, 'state', 'confluence-index.json');
  const file = argv.find((a, i) => !a.startsWith('--') && (outAt < 0 || i !== outAt + 1));
  let source;
  let from = file;
  if (file) source = fs.readFileSync(file, 'utf8');
  else {
    const id = String(config.confluence.indexPageId || '');
    if (!id) throw new Error('Set confluence.indexPageId in config.json, or give a saved copy of the page.');
    const { creds } = atlassian.credentials(config, path.join(home, 'state'));
    if (!creds) throw new Error('No API token: set JIRA_EMAIL and JIRA_API_TOKEN, or give a saved copy of the page.');
    const page = await atlassian.readPage(creds, id, undefined, 'view');
    source = page.html;
    from = `Confluence page ${id}, ${page.title}`;
  }
  const index = buildIndex(source, config);
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ source: from, builtAt: new Date().toISOString(), ...index }, null, 2));
  console.log(`${Object.keys(index.byTitle).length} stories by title, ${Object.keys(index.byKey).length} by Jira key -> ${out}`);
}

if (require.main === module) main().catch(e => { console.error(e.message); process.exitCode = 1; });
else module.exports = { buildIndex, rows };
