#!/usr/bin/env node
'use strict';
/**
 * Records a story's result in the dashboard's state file. A Claude Code session or an automatic run calls it when the
 * planner has finished, so nobody edits the state file by hand.
 *
 *   node auto-finish.cjs planned --key SHOP-142 --slug shop-142
 *     Reads <repo>/.storypilot/<slug>/planned.json {"mapUrl", "docUrl", "modules": [{"label", "promptId"}], "source",
 *     "title", "estimate"} and records the story as planned: the dashboard then shows "Ready". Without links (no artifact
 *     tool), it uses the local task-map.html and models-doc.md, which the dashboard serves itself.
 *
 *   node auto-finish.cjs status --key SHOP-142 --status needs-inputs|failed --note "<one line>"
 *     Records why an automatic run stopped; the dashboard asks for the inputs.
 */
const fs = require('fs');
const path = require('path');
const { KEY_RE, SLUG_RE, URL_KEY_RE } = require('./story-model.cjs');
const { loadConfig, storyHome } = require('./config.cjs');

const PROMPT_ID_RE = /^buildPrompt\d{1,2}$/;
const ARTIFACT_RE = /^https:\/\/claude\.ai\/[^\s"<>]+$/;

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) out[argv[i].slice(2)] = argv[++i]; else out._.push(argv[i]);
  return out;
}

/** Read, change and write the state file in one go (a temp file, then a rename), so other writers' keys survive. */
function updateState(file, change) {
  let state = {};
  try { state = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  change(state);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
  fs.renameSync(tmp, file);
}

/** {start, best, likely, worst}, each case {days, by} with a yyyy-mm-dd date, as estimate-dates.cjs prints them; else null. */
function cleanEstimate(e) {
  const DATE = /^\d{4}-\d{2}-\d{2}$/;
  if (!e || typeof e !== 'object') return null;
  const out = { start: DATE.test(e.start || '') ? e.start : null };
  for (const k of ['best', 'likely', 'worst']) {
    const c = e[k];
    if (!c || !Number.isInteger(c.days) || c.days < 1 || !DATE.test(c.by || '')) return null;
    out[k] = { days: c.days, by: c.by };
  }
  return out;
}

const localDate = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function recordPlanned({ stateFile, folder, key, slug }) {
  if (!KEY_RE.test(key || '')) throw new Error('--key must be the story key, for example SHOP-142.');
  if (!SLUG_RE.test(slug || '')) throw new Error('--slug must be the story folder, for example shop-142.');
  const info = JSON.parse(fs.readFileSync(path.join(folder, 'planned.json'), 'utf8'));
  if (!fs.existsSync(path.join(folder, 'task-map.html'))) throw new Error(`${folder} has no task-map.html.`);
  const local = name => (fs.existsSync(path.join(folder, name)) ? `/files/${slug}/${name}` : null);
  const mapUrl = ARTIFACT_RE.test(info.mapUrl || '') ? info.mapUrl : local('task-map.html');
  const docUrl = ARTIFACT_RE.test(info.docUrl || '') ? info.docUrl : local('models-doc.md');
  const modules = (Array.isArray(info.modules) ? info.modules : []).filter(m => m && typeof m.label === 'string' && PROMPT_ID_RE.test(m.promptId || ''))
    .map(m => ({ label: m.label.slice(0, 120), promptId: m.promptId }));
  if (!modules.length) throw new Error('planned.json: modules must list the build prompt, {"label": "The whole story", "promptId": "buildPrompt1"}.');

  updateState(stateFile, state => {
    const run = (state.requests && state.requests[key]) || {};
    const before = state.planned && state.planned[key];
    state.planned = state.planned || {};
    state.planned[key] = {
      ...(before || {}), slug, mapUrl, docUrl, modules,
      plannedOn: (before && before.plannedOn) || localDate(), ...(before ? { regeneratedOn: localDate() } : {}),
      source: typeof info.source === 'string' ? info.source.slice(0, 1000) : null, estimate: cleanEstimate(info.estimate),
      ...(run.kind === 'auto' ? { autoRun: { sessionId: run.sessionId || null, pid: run.pid || null, log: run.log || null, startedAt: run.at || null, finishedAt: new Date().toISOString() } } : {}),
    };
    if (URL_KEY_RE.test(key) && state.urlStories && state.urlStories[key] && typeof info.title === 'string' && info.title.trim()) state.urlStories[key].title = info.title.trim().slice(0, 300);
    state.pending = (state.pending || []).filter(k => k !== key);
    if (state.requests) delete state.requests[key];
  });
  return { mapUrl, docUrl, modules };
}

function recordStatus({ stateFile, key, status, note }) {
  if (!KEY_RE.test(key || '')) throw new Error('--key must be the story key, for example SHOP-142.');
  if (!['needs-inputs', 'failed'].includes(status)) throw new Error('--status must be needs-inputs or failed.');
  updateState(stateFile, state => {
    state.requests = state.requests || {};
    state.requests[key] = { kind: 'auto', ...(state.requests[key] || {}), status, note: String(note || '').replace(/\s+/g, ' ').slice(0, 300), stoppedAt: new Date().toISOString() };
    state.pending = state.pending || [];
    if (!state.pending.includes(key)) state.pending.push(key);
  });
}

if (require.main === module) {
  try {
    const a = parseArgs(process.argv.slice(2));
    const home = storyHome();
    const config = loadConfig(home);
    const stateFile = path.join(home, 'state', 'state.json');
    if (a._[0] === 'planned') {
      const r = recordPlanned({ stateFile, folder: path.join(config.repo || path.join(home, 'state'), config.projectsDir, a.slug || ''), key: a.key, slug: a.slug });
      console.log(`${a.key} is planned. Map: ${r.mapUrl}`);
    } else if (a._[0] === 'status') { recordStatus({ stateFile, key: a.key, status: a.status, note: a.note }); console.log(`${a.key}: ${a.status}`); }
    else throw new Error('Usage: node auto-finish.cjs planned --key <key> --slug <slug> | status --key <key> --status needs-inputs|failed --note "<line>"');
  } catch (e) { console.error(e.message); process.exitCode = 1; }
} else module.exports = { recordPlanned, recordStatus, cleanEstimate, updateState };
