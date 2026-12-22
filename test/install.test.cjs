'use strict';
// Everything here runs in temporary folders: the real ~/.claude is never read or written.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { install, MARK } = require('../install.cjs');
const { isInside, contextFor } = require('../hooks/session-start.cjs');
const { DEFAULTS, merge } = require('../scripts/config.cjs');

const ROOT = path.join(__dirname, '..');
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const claude = path.join(dir, 'claude'), home = path.join(dir, 'home'), repo = path.join(dir, 'repo');
  fs.mkdirSync(repo);
  const lines = [];
  const run = (...args) => install([...args, '--claude-home', claude], { home, print: l => lines.push(l) });
  return { dir, claude, home, repo, run, lines, settings: path.join(claude, 'settings.json'), agents: path.join(claude, 'agents') };
}
const json = f => JSON.parse(fs.readFileSync(f, 'utf8'));

test('a dry run changes nothing', t => {
  const s = setup(t);
  s.run('--repo', s.repo, '--hook', '--dry-run');
  assert.equal(fs.existsSync(s.claude), false);
  assert.equal(fs.existsSync(s.home), false);
  assert.match(s.lines.join('\n'), /would create/);
});

test('install makes the config and the agents, keeps other settings, and uninstall takes it back', t => {
  const s = setup(t);
  fs.mkdirSync(s.claude);
  const mine = { model: 'opus', hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'echo hi' }] }] } };
  fs.writeFileSync(s.settings, JSON.stringify(mine));
  assert.equal(s.run('--repo', s.repo, '--hook').ok, true);
  assert.equal(json(path.join(s.home, 'config.json')).repo, s.repo.replace(/\\/g, '/'));
  assert.deepEqual(fs.readdirSync(s.agents).sort(), ['dev-walkthrough.md', 'storypilot-planner.md', 'workflow-walkthrough.md']);
  for (const f of fs.readdirSync(s.agents)) {
    const text = fs.readFileSync(path.join(s.agents, f), 'utf8');
    assert.match(text, /^---\nname: [a-z-]+\ndescription: .+\n/);
    assert.doesNotMatch(text, /{{STORYPILOT_HOME}}/);
    assert.ok(text.includes(MARK));
    for (const m of text.matchAll(new RegExp(`${ROOT.replace(/\\/g, '/').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/([\\w./-]+\\.(?:cjs|md|html|py))`, 'g'))) {
      assert.ok(fs.existsSync(path.join(ROOT, m[1])), `${f} names ${m[1]}, which exists`);
    }
  }
  assert.equal(json(s.settings).hooks.SessionStart.length, 2);
  s.run('--hook');
  assert.equal(json(s.settings).hooks.SessionStart.length, 2, 'a second run adds nothing');
  assert.ok(fs.readdirSync(s.claude).some(f => f.startsWith('settings.json.storypilot-backup-')));
  s.run('--uninstall');
  assert.deepEqual(json(s.settings), mine);
  assert.deepEqual(fs.readdirSync(s.agents), []);
  assert.ok(fs.existsSync(path.join(s.home, 'config.json')));
});

test('an agent of the same name that is not StoryPilot\'s is left alone', t => {
  const s = setup(t);
  fs.mkdirSync(s.agents, { recursive: true });
  const file = path.join(s.agents, 'dev-walkthrough.md');
  fs.writeFileSync(file, 'mine');
  assert.deepEqual(s.run('--repo', s.repo).skipped, ['dev-walkthrough.md']);
  assert.equal(fs.readFileSync(file, 'utf8'), 'mine');
  s.run('--uninstall');
  assert.equal(fs.readFileSync(file, 'utf8'), 'mine');
  s.run('--force');
  assert.ok(fs.readFileSync(file, 'utf8').includes(MARK));
  assert.ok(fs.readdirSync(s.agents).some(f => f.startsWith('dev-walkthrough.md.storypilot-backup-')));
});

test('the session hook speaks only inside the repo, and fills every value in', t => {
  const s = setup(t);
  s.run('--repo', s.repo);
  fs.mkdirSync(path.join(s.repo, 'src'));
  const hook = cwd => spawnSync(process.execPath, [path.join(ROOT, 'hooks', 'session-start.cjs')],
    { input: JSON.stringify({ cwd }), encoding: 'utf8', env: { ...process.env, STORYPILOT_HOME: s.home, STORYPILOT_NO_DASHBOARD: '1' } });
  assert.deepEqual([hook(s.dir).stdout, hook(`${s.repo}-other`).stdout, hook('').stdout], ['', '', '']);
  const out = hook(path.join(s.repo, 'src'));
  assert.equal(out.status, 0);
  const { hookEventName, additionalContext } = JSON.parse(out.stdout).hookSpecificOutput;
  assert.equal(hookEventName, 'SessionStart');
  assert.match(additionalContext, /storypilot-planner/);
  assert.doesNotMatch(additionalContext, /{{/);
});

test('the hook\'s steps follow the config', () => {
  assert.equal(isInside('/work/shop/src', '/work/shop'), true);
  assert.equal(isInside('/work/shop-two', '/work/shop'), false);
  assert.equal(isInside('/work/shop', ''), false);
  const text = contextFor(merge(DEFAULTS, { repo: '/work/shop', baseBranch: 'trunk', edition: 'product', build: { skill: '/my-coder' }, jira: { projects: ['SHOP'], apiToken: 'secret' } }), '/sp');
  assert.match(text, /base branch trunk/);
  assert.match(text, /Edition: product/);
  assert.match(text, /invoke the my-coder skill/);
  assert.match(text, /project in \(SHOP\)/);
  assert.doesNotMatch(text, /secret/);
});
