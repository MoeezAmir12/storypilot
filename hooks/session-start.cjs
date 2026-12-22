#!/usr/bin/env node
'use strict';
/**
 * Claude Code SessionStart hook, installed with "node install.cjs --hook". It reads the hook's JSON on stdin. Outside
 * the repo in config.json it prints nothing. Inside, it starts the dashboard when its port is closed (set
 * STORYPILOT_NO_DASHBOARD=1 to skip that) and adds hooks/main-session.md, filled in, to the session's context.
 * It never blocks a session: whatever goes wrong, it ends quietly.
 */
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { loadConfig, storyHome } = require('../scripts/config.cjs');

const CODE = path.resolve(__dirname, '..');

/** A path to compare: resolved through links when it exists, in lower case on Windows (its file system ignores case). */
function comparable(p) {
  let full = path.resolve(p);
  try { full = fs.realpathSync.native(full); } catch { /* it does not exist: compare it as written */ }
  return process.platform === 'win32' ? full.toLowerCase() : full;
}
function isInside(folder, repo) {
  if (!folder || !repo) return false;
  const rel = path.relative(comparable(repo), comparable(folder));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

const spanText = n => (n % 1440 === 0 ? (n === 1440 ? '24 hours' : `${n / 1440} days`) : n % 60 === 0 ? `${n / 60} hours` : `${n} minutes`);

/** hooks/main-session.md with this project's values. */
function contextFor(config, home) {
  const port = Number(process.env.STORYPILOT_PORT || config.dashboardPort);
  const jira = config.jira || {};
  const skill = config.build && config.build.skill ? String(config.build.skill).replace(/^\//, '') : null;
  const values = {
    HOME: CODE,
    STATE: path.join(home, 'state', 'state.json'),
    CONFIG: path.join(home, 'config.json'),
    DASHBOARD: `http://127.0.0.1:${port}`,
    REPO: config.repo,
    BASE: config.baseBranch || 'main',
    PROJECTS: config.projectsDir || '.storypilot',
    EDITION: config.edition === 'product' ? 'product' : 'dev',
    EVERY_TEXT: spanText(Number(config.checkEveryMinutes) || 1440),
    JQL: jira.storyJql || (jira.projects && jira.projects.length ? `project in (${jira.projects.join(', ')})` : 'the issues of config jira'),
    IN_PROGRESS: jira.inProgressStatus || 'In Progress',
    USING: skill ? ` using the ${skill} skill` : '',
    BUILD: skill ? `invoke the ${skill} skill with it, word for word` : 'follow it, word for word',
    STASH_BACK: config.git && config.git.autostashHook === true
      ? 'the repo\'s post-checkout hook brings it back when that branch is checked out again.'
      : 'git switch <its branch>, then git stash pop of the stash with that name.',
    VIDEOS: (config.walkthroughs && config.walkthroughs.root) || path.join(os.homedir(), 'StoryPilot', 'walkthroughs'),
  };
  return fs.readFileSync(path.join(__dirname, 'main-session.md'), 'utf8')
    .replace(/{{([A-Z_]+)}}/g, (m, name) => (Object.hasOwn(values, name) ? String(values[name]) : m));
}

function portOpen(port) {
  return new Promise(resolve => {
    const socket = net.connect({ host: '127.0.0.1', port });
    const done = open => { socket.destroy(); resolve(open); };
    socket.setTimeout(400);
    socket.on('connect', () => done(true));
    socket.on('timeout', () => done(false));
    socket.on('error', () => done(false));
  });
}

async function main() {
  let input = {};
  try { input = JSON.parse(fs.readFileSync(0, 'utf8') || '{}'); } catch { /* not JSON: no folder, so nothing to do */ }
  const home = storyHome();
  const config = loadConfig(home);
  if (!isInside(input.cwd, config.repo)) return;
  const port = Number(process.env.STORYPILOT_PORT || config.dashboardPort);
  if (!process.env.STORYPILOT_NO_DASHBOARD && !(await portOpen(port))) {
    // Detached: the dashboard outlives this hook and this session.
    spawn(process.execPath, [path.join(CODE, 'dashboard', 'server.cjs')],
      { detached: true, stdio: 'ignore', windowsHide: true, cwd: path.join(CODE, 'dashboard') }).on('error', () => {}).unref();
  }
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: contextFor(config, home) } }));
}

if (require.main === module) main().catch(() => { /* no config yet, or a broken one: the dashboard says so */ });
module.exports = { isInside, contextFor };
