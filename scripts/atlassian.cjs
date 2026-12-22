'use strict';
/**
 * Jira and Confluence over their REST APIs, and the credentials for them. Cloud signs in with an email and an API token;
 * Data Center (jira.deployment "datacenter") with a personal access token.
 *
 * Credentials, first found wins:
 *   1. JIRA_BASE_URL (or jira.site), JIRA_EMAIL and JIRA_API_TOKEN in the environment;
 *   2. jira.email and jira.apiToken in config.local.json or config.json (both git-ignored);
 *   3. the token saved with the dashboard's Connect Jira form (Windows only: encrypted with DPAPI for this Windows user).
 * They are sent only to the configured site, over https.
 */
const fs = require('fs');
const https = require('https');
const path = require('path');
const { spawnSync } = require('child_process');
const { siteHost } = require('./config.cjs');

// ---------------------------------------------------------------- credentials

// Windows DPAPI through PowerShell; the secret travels in an environment variable, never on a command line or in a log.
const DPAPI_PS = {
  protect: '$s = ConvertTo-SecureString $env:SP_DPAPI_IN -AsPlainText -Force; [Console]::Out.Write((ConvertFrom-SecureString $s))',
  unprotect: '$s = ConvertTo-SecureString $env:SP_DPAPI_IN; $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($s); '
    + 'try { [Console]::Out.Write([Runtime.InteropServices.Marshal]::PtrToStringBSTR($b)) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }',
};
function dpapi(mode, input) {
  if (process.platform !== 'win32') throw new Error('Saving a token from this page needs Windows. Set JIRA_EMAIL and JIRA_API_TOKEN, or use config.local.json.');
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(DPAPI_PS[mode], 'utf16le').toString('base64')],
    { encoding: 'utf8', windowsHide: true, timeout: 30000, env: { ...process.env, SP_DPAPI_IN: input } });
  if (r.status !== 0 || !r.stdout) throw new Error(`Windows could not ${mode} the Jira token.`);
  return r.stdout.trim();
}

const credsFile = stateDir => path.join(stateDir, 'jira-credentials.json');
let cache = { file: null, mtimeMs: -1, stored: null };

/** The token saved with Connect Jira, decrypted once and kept until the file changes. */
function storedCredentials(stateDir) {
  const file = credsFile(stateDir);
  let st;
  try { st = fs.statSync(file); } catch { cache = { file: null, mtimeMs: -1, stored: null }; return null; }
  if (cache.file !== file || st.mtimeMs !== cache.mtimeMs) {
    let stored = null;
    try {
      const f = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (f.email && f.tokenDpapi) stored = { site: f.site, email: f.email, token: dpapi('unprotect', f.tokenDpapi) };
    } catch { /* unreadable: treated as not connected */ }
    cache = { file, mtimeMs: st.mtimeMs, stored };
  }
  return cache.stored;
}

/** { via: 'env' | 'config' | 'dashboard' | null, creds: { host, email, token, deployment } | null } */
function credentials(config, stateDir, env = process.env) {
  const jira = config.jira || {};
  const deployment = jira.deployment === 'datacenter' ? 'datacenter' : 'cloud';
  const make = (via, host, email, token) => {
    // A Data Center personal access token stands alone; Cloud needs the email it belongs to.
    if (!host || !token || (deployment === 'cloud' && !email)) return null;
    return { via, creds: { host, email: email || null, token, deployment } };
  };
  const site = siteHost(jira.site);
  const stored = () => {
    const s = stateDir ? storedCredentials(stateDir) : null;
    return s && (!site || s.site === site) ? make('dashboard', s.site || site, s.email, s.token) : null; // saved for another site: not used
  };
  return (env.JIRA_API_TOKEN && make('env', siteHost(env.JIRA_BASE_URL) || site, env.JIRA_EMAIL, env.JIRA_API_TOKEN))
    || (jira.apiToken && make('config', site, jira.email, jira.apiToken))
    || stored()
    || { via: null, creds: null };
}

function saveStored(stateDir, { site, email, token }) {
  const file = credsFile(stateDir);
  fs.mkdirSync(stateDir, { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ site, email, tokenDpapi: dpapi('protect', token), savedAt: new Date().toISOString() }, null, 2), { mode: 0o600 });
  cache = { file: null, mtimeMs: -1, stored: null };
}
function deleteStored(stateDir) {
  try { fs.unlinkSync(credsFile(stateDir)); } catch { /* already gone */ }
  cache = { file: null, mtimeMs: -1, stored: null };
}

// ---------------------------------------------------------------- REST

const MAX_REPLY = 32 * 1024 * 1024;

/** One JSON request to the credentials' own site. Redirects are not followed, so the token never goes anywhere else. */
function httpsJson(creds, method, apiPath, payload) {
  return new Promise((resolve, reject) => {
    const url = new URL(apiPath, `https://${creds.host}`);
    if (url.host !== creds.host) return reject(new Error('That address is not on the Jira site.'));
    const body = payload ? JSON.stringify(payload) : '';
    const headers = {
      Accept: 'application/json',
      Authorization: creds.deployment === 'datacenter' ? `Bearer ${creds.token}`
        : `Basic ${Buffer.from(`${creds.email}:${creds.token}`).toString('base64')}`,
    };
    if (payload) Object.assign(headers, { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) });
    const req = https.request(url, { method, timeout: 15000, headers }, res => {
      const chunks = [];
      let size = 0;
      res.on('data', c => { size += c.length; if (size > MAX_REPLY) req.destroy(new Error(`${creds.host} sent too much data`)); else chunks.push(c); });
      res.on('end', () => {
        if (res.statusCode !== 200) {
          const e = new Error(`${creds.host} answered ${res.statusCode}`); e.status = res.statusCode; return reject(e);
        }
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(new Error(`${creds.host} did not answer with JSON`)); }
      });
    });
    req.on('timeout', () => req.destroy(new Error(`${creds.host} timed out`)));
    req.on('error', reject);
    req.end(body || undefined);
  });
}

const issueRow = i => ({
  key: i.key, summary: i.fields?.summary || '', status: i.fields?.status?.name || 'Unknown',
  statusCategory: i.fields?.status?.statusCategory?.name || null, updated: i.fields?.updated || null,
});

/** Every issue a JQL search returns (up to 1,000), as {key, summary, status, statusCategory, updated}. */
async function searchIssues(creds, jql, request = httpsJson) {
  const out = [];
  const fields = ['summary', 'status', 'updated'];
  if (creds.deployment === 'datacenter') {
    for (let startAt = 0; startAt < 1000;) {
      const data = await request(creds, 'POST', '/rest/api/2/search', { jql, fields, startAt, maxResults: 100 });
      const issues = data.issues || [];
      out.push(...issues.map(issueRow));
      startAt += issues.length;
      if (!issues.length || startAt >= (data.total || 0)) break;
    }
    return out;
  }
  let nextPageToken;
  for (let page = 0; page < 10; page++) {
    const data = await request(creds, 'POST', '/rest/api/3/search/jql', { jql, fields, maxResults: 100, ...(nextPageToken ? { nextPageToken } : {}) });
    out.push(...(data.issues || []).map(issueRow));
    if (!data.nextPageToken || data.isLast) break;
    nextPageToken = data.nextPageToken;
  }
  return out;
}

const whoAmI = (creds, request = httpsJson) => request(creds, 'GET', '/rest/api/2/myself');

const fieldText = v => (v == null ? '' : typeof v === 'string' ? v : Array.isArray(v) ? v.map(fieldText).filter(Boolean).join(', ')
  : typeof v === 'object' ? String(v.value || v.name || v.key || '') : String(v));

/** A Jira issue as readable text: description, the extra fields in jira.extraFields, sub-tasks, linked issues and pages. */
async function readIssue(creds, key, config = {}, request = httpsJson) {
  const extra = ((config.jira || {}).extraFields || []).filter(f => /^customfield_\d+$/.test(f && f.id || ''));
  const fields = ['summary', 'status', 'issuetype', 'description', 'subtasks', 'issuelinks', 'attachment', ...extra.map(f => f.id)];
  const i = await request(creds, 'GET', `/rest/api/2/issue/${encodeURIComponent(key)}?fields=${fields.join(',')}`);
  const f = i.fields || {};
  const parts = [f.description ? String(f.description).trim() : '(The issue has no description.)'];
  for (const x of extra) if (fieldText(f[x.id])) parts.push(`## ${x.label || x.id}\n\n${fieldText(f[x.id])}`);
  if ((f.subtasks || []).length) parts.push(`## Sub-tasks\n\n${f.subtasks.map(s => `- ${s.key}: ${s.fields?.summary || ''}`).join('\n')}`);
  const links = (f.issuelinks || []).map(l => {
    const o = l.outwardIssue || l.inwardIssue;
    return o ? `- ${l.outwardIssue ? l.type?.outward : l.type?.inward} ${o.key}: ${o.fields?.summary || ''}` : null;
  }).filter(Boolean);
  if (links.length) parts.push(`## Linked issues\n\n${links.join('\n')}`);
  if ((f.attachment || []).length) parts.push(`## Attachments (not downloaded)\n\n${f.attachment.map(a => `- ${a.filename}`).join('\n')}`);
  try {
    const remote = await request(creds, 'GET', `/rest/api/2/issue/${encodeURIComponent(key)}/remotelink`);
    const pages = (Array.isArray(remote) ? remote : []).map(r => r.object).filter(o => o && /^https?:\/\//.test(o.url || ''));
    if (pages.length) parts.push(`## Linked pages\n\n${pages.map(p => `- ${p.title || 'Page'}: ${p.url}`).join('\n')}`);
  } catch { /* remote links are a bonus */ }
  return { title: f.summary || key, text: parts.join('\n\n') };
}

/** A Confluence page: { title, html } with its body as storage HTML ("view" gives real links, for an index page). */
async function readPage(creds, id, request = httpsJson, format = 'storage') {
  if (!/^\d+$/.test(String(id))) throw new Error('That is not a Confluence page id.');
  if (creds.deployment === 'datacenter') {
    const p = await request(creds, 'GET', `/rest/api/content/${id}?expand=body.${format}`);
    return { title: p.title || '', html: p.body?.[format]?.value || '' };
  }
  const p = await request(creds, 'GET', `/wiki/api/v2/pages/${id}?body-format=${format}`);
  return { title: p.title || '', html: p.body?.[format]?.value || '' };
}

module.exports = { credentials, saveStored, deleteStored, dpapi, httpsJson, searchIssues, whoAmI, readIssue, readPage };
