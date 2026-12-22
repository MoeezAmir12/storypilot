'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DEFAULTS, loadConfig, checkConfig, siteHost, merge } = require('../scripts/config.cjs');
const { credentials } = require('../scripts/atlassian.cjs');

const temp = t => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-test-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };

test('config.json is laid over the defaults, and config.local.json over both', t => {
  const home = temp(t);
  fs.writeFileSync(path.join(home, 'config.json'), '\uFEFF' + JSON.stringify({ repo: '/work/shop', jira: { site: 'shop.atlassian.net', email: 'a@shop.example' } }));
  fs.writeFileSync(path.join(home, 'config.local.json'), JSON.stringify({ jira: { apiToken: 'secret' } }));
  const c = loadConfig(home);
  assert.equal(c.repo, '/work/shop');
  assert.equal(c.baseBranch, 'main');
  assert.deepEqual(c.jira, { site: 'shop.atlassian.net', email: 'a@shop.example', apiToken: 'secret' });
  assert.deepEqual(c.layers, DEFAULTS.layers);
});

test('a missing config and broken JSON say what to do', t => {
  const home = temp(t);
  assert.throws(() => loadConfig(home), e => e.code === 'NO_CONFIG' && /install\.cjs/.test(e.message));
  fs.writeFileSync(path.join(home, 'config.json'), '{ "repo": ');
  assert.throws(() => loadConfig(home), /config\.json is not valid JSON/);
});

test('config.example.json is valid, holds every top-level setting the code reads, and no site or token', () => {
  const example = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'config.example.json'), 'utf8'));
  assert.deepEqual(checkConfig(merge(DEFAULTS, example)), []);
  assert.equal(example.jira.site, '', 'an example site would receive the token of whoever forgets to change it');
  assert.equal('apiToken' in example.jira, false);
  const code = ['dashboard/server.cjs', 'hooks/session-start.cjs', ...fs.readdirSync(path.join(__dirname, '..', 'scripts')).filter(f => f.endsWith('.cjs')).map(f => `scripts/${f}`)]
    .map(f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')).join('\n');
  const read = new Set([...code.matchAll(/\bconfig\.([a-z][A-Za-z]+)/g)].map(m => m[1]).filter(k => !['json', 'cjs', 'local', 'example'].includes(k)));
  assert.deepEqual([...read].filter(k => !(k in example)), []);
});

test('checkConfig names each wrong value', () => {
  const problems = checkConfig(merge(DEFAULTS, { dashboardPort: 80, projectsDir: '../x', owners: [{ id: 'be', label: 'Backend' }],
    jira: { site: 'not a host', deployment: 'server', titlePattern: '(?<title>.+)' } })).join('\n');
  for (const word of ['dashboardPort', 'projectsDir', 'owners', 'jira.site', 'jira.deployment', 'jira.titlePattern']) assert.match(problems, new RegExp(word.replace('.', '\\.')));
  assert.match(checkConfig(merge(DEFAULTS, { build: { designSkills: ['ok', 'not a name'] } })).join(), /build\.designSkills/);
  assert.match(checkConfig(merge(DEFAULTS, { jira: { titlePattern: '(' } })).join(), /not a valid regular expression/);
});

test('siteHost takes a link or a host, and nothing else', () => {
  assert.equal(siteHost('https://Shop.atlassian.net/wiki'), 'shop.atlassian.net');
  assert.equal(siteHost('jira.shop.example:8443'), 'jira.shop.example:8443');
  for (const bad of ['', 'localhost', 'a b.example', 'x@y.example', null]) assert.equal(siteHost(bad), '');
});

test('merge never touches the prototype', () => {
  merge({}, JSON.parse('{"__proto__": {"polluted": true}, "constructor": {"prototype": {"polluted": true}}}'));
  assert.equal({}.polluted, undefined);
});

test('credentials: environment first, then the config, and none without a site', () => {
  const config = { jira: { site: 'shop.atlassian.net', email: 'c@shop.example', apiToken: 'from-config' } };
  const env = { JIRA_EMAIL: 'e@shop.example', JIRA_API_TOKEN: 'from-env' };
  assert.deepEqual(credentials(config, null, env), { via: 'env', creds: { host: 'shop.atlassian.net', email: 'e@shop.example', token: 'from-env', deployment: 'cloud' } });
  assert.equal(credentials(config, null, {}).creds.token, 'from-config');
  assert.deepEqual(credentials({ jira: {} }, null, env), { via: null, creds: null });
});
