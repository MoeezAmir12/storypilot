#!/usr/bin/env node
'use strict';
/**
 * Sets StoryPilot up from this folder. It changes nothing without saying so.
 *
 *   node install.cjs --repo <path to your project>   make config.json and copy the three agents into ~/.claude/agents
 *   node install.cjs --hook                          also load StoryPilot's steps in every Claude Code session in that repo
 *   node install.cjs --dry-run                       show what would change, change nothing
 *   node install.cjs --uninstall                     remove the agents and the hook (config.json and state/ stay)
 *
 * --claude-home <folder> uses another folder instead of ~/.claude. --force replaces an agent file of the same name that
 * StoryPilot did not write, after a backup. settings.json is backed up before the hook is added or removed.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { readJsonFile, checkConfig, merge, DEFAULTS, storyHome } = require('./scripts/config.cjs');

const HERE = __dirname;
const MARK = '<!-- installed by StoryPilot: edit the copy in its agents/ folder, then run install.cjs again -->';
const AGENTS = ['storypilot-planner.md', 'workflow-walkthrough.md', 'dev-walkthrough.md'];
const HOOK_FILE = path.join(HERE, 'hooks', 'session-start.cjs');
const slashes = p => p.replace(/\\/g, '/');

function parse(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--repo' || a === '--claude-home') {
      if (!argv[i + 1] || argv[i + 1].startsWith('--')) throw new Error(`${a} needs a path.`);
      o[a === '--repo' ? 'repo' : 'claudeHome'] = path.resolve(argv[++i]);
    } else if (['--hook', '--dry-run', '--uninstall', '--force'].includes(a)) o[a.slice(2).replace(/-r/, 'R')] = true;
    else throw new Error(`Unknown option ${a}. See the top of install.cjs.`);
  }
  return o;
}

function install(argv = [], { home = storyHome(), print = console.log } = {}) {
  const o = parse(argv);
  const claude = o.claudeHome || process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  const agentsDir = path.join(claude, 'agents');
  const settingsFile = path.join(claude, 'settings.json');
  const act = (text, fn) => { print(`${o.dryRun ? 'would ' : ''}${text}`); if (!o.dryRun) fn(); };
  const backup = file => { const b = `${file}.storypilot-backup-${new Date().toISOString().replace(/[:.]/g, '-')}`; fs.copyFileSync(file, b); return b; };
  const isHook = h => typeof (h && h.command) === 'string' && /hooks[\\/]session-start\.cjs/.test(h.command) && h.command.includes(slashes(HERE));
  const readSettings = () => (fs.existsSync(settingsFile) ? readJsonFile(settingsFile) : {});
  /** The settings without StoryPilot's hook; other hooks, also in the same entry, stay as they are. */
  const withoutHook = settings => {
    const list = ((settings.hooks && settings.hooks.SessionStart) || [])
      .map(e => (Array.isArray(e.hooks) && e.hooks.some(isHook) ? { ...e, hooks: e.hooks.filter(h => !isHook(h)) } : e))
      .filter(e => !Array.isArray(e.hooks) || e.hooks.length);
    const hooks = { ...(settings.hooks || {}), SessionStart: list };
    if (!list.length) delete hooks.SessionStart;
    const out = { ...settings, hooks };
    if (!Object.keys(hooks).length) delete out.hooks;
    return out;
  };
  const saveSettings = settings => {
    fs.mkdirSync(claude, { recursive: true });
    if (fs.existsSync(settingsFile)) print(`  (backup: ${backup(settingsFile)})`);
    fs.writeFileSync(settingsFile, `${JSON.stringify(settings, null, 2)}\n`);
  };

  if (o.uninstall) {
    for (const name of AGENTS) {
      const file = path.join(agentsDir, name);
      if (fs.existsSync(file) && fs.readFileSync(file, 'utf8').includes(MARK)) act(`remove ${file}`, () => fs.rmSync(file));
    }
    const settings = readSettings();
    const next = withoutHook(settings);
    if (JSON.stringify(next) !== JSON.stringify(settings)) act(`remove the SessionStart hook from ${settingsFile}`, () => saveSettings(next));
    print('config.json, config.local.json and state/ stay in this folder.');
    return { ok: true };
  }

  // 1. config.json: made from the example once, never overwritten.
  const configFile = path.join(home, 'config.json');
  let config;
  if (fs.existsSync(configFile)) {
    config = readJsonFile(configFile);
    if (o.repo && slashes(o.repo) !== slashes(String(config.repo || ''))) {
      const next = { ...config, repo: slashes(o.repo) };
      act(`set repo in ${configFile} to ${next.repo}`, () => fs.writeFileSync(configFile, `${JSON.stringify(next, null, 2)}\n`));
      config = next;
    } else print(`keep ${configFile}`);
  } else {
    config = { ...readJsonFile(path.join(HERE, 'config.example.json')), repo: o.repo ? slashes(o.repo) : '' };
    act(`create ${configFile}`, () => { fs.mkdirSync(home, { recursive: true }); fs.writeFileSync(configFile, `${JSON.stringify(config, null, 2)}\n`); });
  }

  // 2. The agents, with this folder's path filled in.
  const skipped = [];
  for (const name of AGENTS) {
    const file = path.join(agentsDir, name);
    const text = `${fs.readFileSync(path.join(HERE, 'agents', name), 'utf8').replace(/\r\n/g, '\n').replace(/{{STORYPILOT_HOME}}/g, () => slashes(HERE)).trimEnd()}\n\n${MARK}\n`;
    const have = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
    if (have === text) { print(`keep ${file}`); continue; }
    const foreign = have != null && !have.includes(MARK);
    if (foreign && !o.force) { skipped.push(name); print(`SKIP ${file}: another agent has this name. Use --force to replace it (a backup is made).`); continue; }
    act(`${have == null ? 'create' : 'update'} ${file}`, () => {
      fs.mkdirSync(agentsDir, { recursive: true });
      if (foreign) print(`  (backup: ${backup(file)})`);
      fs.writeFileSync(file, text);
    });
  }

  // 3. The SessionStart hook, only when asked for.
  if (o.hook) {
    const settings = readSettings();
    const next = withoutHook(settings);
    next.hooks = { ...(next.hooks || {}) };
    next.hooks.SessionStart = [...(next.hooks.SessionStart || []), { hooks: [{ type: 'command', command: `node "${slashes(HOOK_FILE)}"`, timeout: 15 }] }];
    if (JSON.stringify(next) === JSON.stringify(settings)) print(`keep the SessionStart hook in ${settingsFile}`);
    else act(`add the SessionStart hook to ${settingsFile}`, () => saveSettings(next));
  }

  const problems = checkConfig(merge(DEFAULTS, config));
  if (!config.repo) problems.unshift('repo is empty: run node install.cjs --repo <path to your project>.');
  else if (!fs.existsSync(config.repo)) problems.unshift(`repo ${config.repo} does not exist.`);
  if (problems.length) print(`\nStill to fix in config.json:\n${problems.map(p => `- ${p}`).join('\n')}`);
  print(`\nNext: set your Jira and Confluence in ${configFile}, then start the dashboard with "npm start".${o.hook ? '' : ' Add --hook to load StoryPilot\'s steps in Claude Code sessions.'}`);
  return { ok: !skipped.length, problems, skipped };
}

if (require.main === module) {
  try { process.exitCode = install(process.argv.slice(2)).ok ? 0 : 1; } catch (e) { console.error(e.message); process.exit(2); }
}
module.exports = { install, MARK };
