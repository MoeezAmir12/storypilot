'use strict';
/**
 * StoryPilot's settings: config.json, with an optional config.local.json laid over it. Both are git-ignored. Copy
 * config.example.json (or run install.cjs) to make config.json; keep a token out of it by using environment variables
 * or config.local.json. Every value has a default, so a missing key is never an error; checkConfig lists what is wrong
 * with the values that are there.
 */
const fs = require('fs');
const path = require('path');

const DEFAULTS = Object.freeze({
  repo: '',
  baseBranch: 'main',
  projectName: '',
  projectsDir: '.storypilot',
  dashboardPort: 4680,
  edition: 'dev',
  build: { skill: '', designSkills: ['ui-ux-pro-max', 'impeccable'] },
  layers: [
    { id: 'FE', label: 'Frontend' },
    { id: 'BE', label: 'Backend' },
    { id: 'WF', label: 'Workflow' },
    { id: 'PRD', label: 'Product' },
  ],
  owners: [
    { id: 'PRD', label: 'Product' },
    { id: 'FE', label: 'Frontend' },
    { id: 'BE', label: 'Backend' },
    { id: 'WF', label: 'Workflow' },
    { id: 'DES', label: 'Design' },
    { id: 'QA', label: 'QA' },
  ],
});

/** Where config.json and state/ live: this folder, or STORYPILOT_HOME (one folder per project, say). */
const storyHome = () => (process.env.STORYPILOT_HOME ? path.resolve(process.env.STORYPILOT_HOME) : path.resolve(__dirname, '..'));

const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);

/** b laid over a: objects merge key by key, everything else (lists too) is replaced. Prototype keys are ignored. */
function merge(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b || {})) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    out[k] = isObject(v) && isObject(out[k]) ? merge(out[k], v) : v;
  }
  return out;
}

function readJsonFile(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  try { return JSON.parse(text); } catch (e) { throw new Error(`${path.basename(file)} is not valid JSON: ${e.message}`); }
}

/** The settings of a StoryPilot folder. Throws when there is no config.json, or when a file is not valid JSON. */
function loadConfig(home) {
  const main = path.join(home, 'config.json');
  if (!fs.existsSync(main)) {
    const e = new Error(`StoryPilot has no config at ${main}. Run "node install.cjs" in the StoryPilot folder, or try the demo: npm run demo`);
    e.code = 'NO_CONFIG';
    throw e;
  }
  let config = merge(DEFAULTS, readJsonFile(main));
  const local = path.join(home, 'config.local.json');
  if (fs.existsSync(local)) config = merge(config, readJsonFile(local));
  config.jira = config.jira || {};
  config.confluence = config.confluence || {};
  return config;
}

const HOST_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+(?::\d{2,5})?$/i;
/** "https://yourteam.atlassian.net/" → "yourteam.atlassian.net"; '' when it is not a host name. */
function siteHost(site) {
  const host = String(site || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase();
  return HOST_RE.test(host) ? host : '';
}

/** What is wrong with a config, one plain sentence each. An empty list means it can be used. */
function checkConfig(config) {
  const problems = [];
  const jira = config.jira || {};
  if (jira.site && !siteHost(jira.site)) problems.push('jira.site must be a host name, for example yourteam.atlassian.net.');
  if (jira.deployment && !['cloud', 'datacenter'].includes(jira.deployment)) problems.push('jira.deployment must be "cloud" or "datacenter".');
  if (jira.titlePattern) {
    try {
      new RegExp(jira.titlePattern, 'i');
      if (!/\(\?<number>/.test(jira.titlePattern)) problems.push('jira.titlePattern needs a named group "number", for example (?<number>\\d+).');
    } catch (e) { problems.push(`jira.titlePattern is not a valid regular expression: ${e.message}`); }
  }
  const port = Number(config.dashboardPort);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) problems.push('dashboardPort must be a whole number from 1024 to 65535.');
  for (const name of ['layers', 'owners']) {
    const list = config[name];
    if (!Array.isArray(list) || !list.length || !list.every(x => x && /^[A-Z][A-Z0-9]{0,7}$/.test(x.id || '') && typeof x.label === 'string' && x.label.trim())) {
      problems.push(`${name} must be a list of {"id": "BE", "label": "Backend"} entries (ids in capitals).`);
    } else if (new Set(list.map(x => x.id)).size !== list.length) problems.push(`${name} has the same id twice.`);
  }
  const skills = (config.build || {}).designSkills;
  if (skills !== undefined && !(Array.isArray(skills) && skills.every(s => /^[a-z0-9][a-z0-9:_-]{0,63}$/i.test(s)))) {
    problems.push('build.designSkills must be a list of skill names, for example ["ui-ux-pro-max", "impeccable"].');
  }
  if (/^[\\/]|^[a-z]:|\.\./i.test(String(config.projectsDir || ''))) problems.push('projectsDir must be a folder inside the repo, for example .storypilot.');
  return problems;
}

module.exports = { DEFAULTS, storyHome, loadConfig, checkConfig, siteHost, merge, readJsonFile };
