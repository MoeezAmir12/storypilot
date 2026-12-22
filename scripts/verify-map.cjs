#!/usr/bin/env node
'use strict';
/**
 * Checks a task plan map against the story it was made from.
 *
 *   node verify-map.cjs <task-map.html> <story.md | requirements.html> [more sources …] [--exempt "Save,Cancel"] [--json]
 *
 * It fails (exit 1) when:
 *   - a button label, a title flagged "in story" or a status in the contract's Statuses table is not in the story's text
 *     word for word (whitespace, quotes and dashes are normalised; a difference in letter case is a warning). Buttons
 *     tagged "added" and the exempt ones (Save, Cancel, Back, Close, Next) are listed, not checked;
 *   - the page mentions a task ID that is not a task on the map, or two tasks have the same title;
 *   - a template placeholder ({{…}} or a SLOT comment) is left in;
 *   - there is not exactly one build prompt, id "buildPrompt1", or it is almost empty.
 */
const fs = require('fs');
const { parseTaskMap, allTasks, plain } = require('./task-map-parser.cjs');
const { htmlToText, decodeEntities } = require('./story-url.cjs');

const STANDARD = ['Save', 'Cancel', 'Back', 'Close', 'Next'];
const norm = s => decodeEntities(String(s)).replace(/[‘’`´]/g, "'").replace(/[“”]/g, '"').replace(/\s*[—–-]\s*/g, ' - ').replace(/\s+/g, ' ').trim();

function verifyMap(html, sources, { exempt = STANDARD } = {}) {
  const results = [];
  const add = (check, item, status, note = '') => results.push({ check, item, status, note });
  const text = norm(sources.join('\n'));
  const lower = text.toLowerCase();
  const verbatim = label => {
    const n = norm(label), bare = n.replace(/[.:]+$/, '');
    return text.includes(n) || text.includes(bare) ? 'pass' : lower.includes(bare.toLowerCase()) ? 'warn' : 'fail';
  };
  const check = (kind, item) => { const v = verbatim(item); add(kind, item, v, v === 'warn' ? 'differs only in letter case' : v === 'fail' ? 'not in the story' : ''); };

  const labels = new Map();
  for (const row of html.matchAll(/<div class="btns">([\s\S]*?)<\/div>/g)) {
    for (const b of row[1].matchAll(/<span class="btn([^"]*)">([\s\S]*?)<\/span>/g)) {
      if (/\bnone\b/.test(b[1])) continue;
      const label = plain(b[2].replace(/<i\b[\s\S]*?<\/i>/g, ''));
      if (label) labels.set(label, /\badd\b/.test(b[1]) ? 'added' : exempt.includes(label) ? 'standard' : '');
    }
  }
  for (const [label, why] of labels) if (why) add('button', label, 'exempt', why); else check('button', label);

  const tasks = allTasks(parseTaskMap(html));
  if (!tasks.length) add('tasks', '(none)', 'fail', 'no <span class="step-code"> with a title was found');
  for (const t of tasks) if (t.inStory) check('title', t.title);

  const at = html.search(/<h3>Statuses/);
  const tbody = at >= 0 ? /<tbody>([\s\S]*?)<\/tbody>/.exec(html.slice(at)) : null;
  if (tbody) for (const r of tbody[1].matchAll(/<tr>\s*<td[^>]*>([\s\S]*?)<\/td>/g)) check('status', plain(r[1]));
  else add('status', '(Statuses table)', 'warn', 'not on the map');

  const known = new Set(tasks.map(t => t.code));
  const letters = [...new Set(tasks.map(t => t.code.replace(/\d+$/, '')))];
  if (letters.length) {
    const body = plain(html.replace(/<(style|script)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<span class="trace">[\s\S]*?<\/span>/g, ' ').replace(/<\/(p|td|li|div|h\d)>/g, ' $&'));
    const unknown = new Set((body.match(new RegExp(`\\b(?:${letters.join('|')})\\d{1,2}\\b`, 'g')) || []).filter(id => !known.has(id)));
    add('task ids', `${known.size} tasks`, unknown.size ? 'fail' : 'pass', unknown.size ? `not tasks on the map: ${[...unknown].join(', ')}` : '');
  }
  const seen = new Map();
  for (const t of tasks) seen.set(t.title, [...(seen.get(t.title) || []), t.code]);
  const twice = [...seen].filter(([, ids]) => ids.length > 1);
  add('unique titles', `${seen.size} titles`, twice.length ? 'fail' : 'pass', twice.map(([t, ids]) => `"${t}" on ${ids.join(' and ')}`).join('; '));

  const prompts = [...html.matchAll(/<pre class="model prompt" id="(buildPrompt\d+)">([\s\S]*?)<\/pre>/g)];
  const outside = html.replace(/<pre class="model prompt"[\s\S]*?<\/pre>/g, ''); // the prompt may quote {{…}} from code
  const left = [...new Set([...(outside.match(/\{\{[^}]{1,80}\}\}/g) || []), ...(outside.match(/<!--\s*SLOT/g) || [])])];
  add('placeholders', left.length ? `${left.length} left` : 'none left', left.length ? 'fail' : 'pass', left.slice(0, 5).join(' '));
  const one = prompts.length === 1 && prompts[0][1] === 'buildPrompt1' && plain(prompts[0][2]).length >= 200;
  add('build prompt', prompts.map(p => p[1]).join(', ') || '(none)', one ? 'pass' : 'fail', one ? '' : 'the map needs exactly one, id "buildPrompt1", with its full text');
  return { ok: !results.some(r => r.status === 'fail'), results };
}

const readSource = file => { const raw = fs.readFileSync(file, 'utf8'); return /\.html?$/i.test(file) ? htmlToText(raw, 5e6).text : raw; };

function main() {
  const argv = process.argv.slice(2);
  const files = [];
  let json = false, exempt = STANDARD;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--json') json = true;
    else if (argv[i] === '--exempt') exempt = STANDARD.concat(String(argv[++i] || '').split(',').map(s => s.trim()).filter(Boolean));
    else files.push(argv[i]);
  }
  if (files.length < 2) { console.error('Usage: node verify-map.cjs <task-map.html> <story.md | requirements.html> [more …] [--exempt "A,B"] [--json]'); return 2; }
  const r = verifyMap(fs.readFileSync(files[0], 'utf8'), files.slice(1).map(readSource), { exempt });
  if (json) console.log(JSON.stringify(r, null, 1));
  else {
    for (const x of r.results) if (x.status !== 'pass' || !['button', 'title', 'status'].includes(x.check)) console.log(`${x.status.toUpperCase().padEnd(7)}${x.check.padEnd(15)}${x.item}${x.note ? `  (${x.note})` : ''}`);
    const n = s => r.results.filter(x => x.status === s).length;
    console.log(`\n${n('pass')} pass, ${n('warn')} warnings, ${n('exempt')} exempt, ${n('fail')} fail`);
  }
  return r.ok ? 0 : 1;
}

if (require.main === module) { try { process.exitCode = main(); } catch (e) { console.error(e.message); process.exitCode = 2; } }
else module.exports = { verifyMap };
