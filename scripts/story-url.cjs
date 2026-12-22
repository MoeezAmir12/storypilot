'use strict';
/**
 * A user story's link, from any tool: which tool it is, and a safe way to fetch it when it is a public page.
 *
 * The fetch runs on your machine with a link someone else may have written, so it must not become a way into your
 * network: http and https only, no user:password@ in the link, and the address the name resolves to is checked. Any
 * loopback, private, link-local, carrier or reserved address is refused. The connection goes to the very address that
 * was checked (so a second DNS answer cannot swap it), and every redirect is checked again. No cookies and no
 * credentials are sent. Size, time and redirects are limited.
 */
const dns = require('dns');
const http = require('http');
const https = require('https');
const net = require('net');
const zlib = require('zlib');
const { siteHost } = require('./config.cjs');

// ---------------------------------------------------------------- which tool

/** Hosts whose stories need a sign-in: fetching them as a public page only returns a login screen or an empty shell. */
const TOOLS = [
  { kind: 'linear', label: 'Linear', host: /^linear\.app$/, signIn: true },
  { kind: 'azure-devops', label: 'Azure DevOps', host: /^(dev\.azure\.com|[a-z0-9-]+\.visualstudio\.com)$/, signIn: true },
  { kind: 'notion', label: 'Notion', host: /^((www\.)?notion\.so|[a-z0-9-]+\.notion\.site)$/, signIn: true },
  { kind: 'asana', label: 'Asana', host: /^app\.asana\.com$/, signIn: true },
  { kind: 'clickup', label: 'ClickUp', host: /^(app|sharing)\.clickup\.com$/, signIn: true },
  { kind: 'monday', label: 'monday.com', host: /^[a-z0-9-]+\.monday\.com$/, signIn: true },
  { kind: 'shortcut', label: 'Shortcut', host: /^app\.shortcut\.com$/, signIn: true },
  { kind: 'trello', label: 'Trello', host: /^trello\.com$/, signIn: true },
  { kind: 'google-doc', label: 'Google Docs', host: /^docs\.google\.com$/, signIn: true },
  { kind: 'youtrack', label: 'YouTrack', host: /^([a-z0-9-]+\.youtrack\.cloud|youtrack\.[a-z0-9.-]+)$/, signIn: false },
];

/** A story link checked for shape: a URL object, or null. http(s) only, no credentials in it, at most 2,000 characters. */
function parseStoryUrl(raw) {
  const text = String(raw || '').trim();
  if (!text || text.length > 2000 || /[\s"<>\u0000-\u001f]/.test(text)) return null;
  let u;
  try { u = new URL(text); } catch { return null; }
  if ((u.protocol !== 'https:' && u.protocol !== 'http:') || u.username || u.password || !u.hostname) return null;
  return u;
}

/**
 * What a story link is: { url, host, kind, label, id, signIn, own }.
 * kind: jira, confluence, github, gitlab, azure-devops, linear, notion, …, or web (any other page).
 * own: true when it is on the Jira/Confluence site in config, which the REST API reads with your token.
 */
function classify(raw, config = {}) {
  const u = parseStoryUrl(raw);
  if (!u) return null;
  const host = u.hostname.toLowerCase().replace(/\.$/, '');
  const at = u.pathname;
  const base = { url: u.toString(), host, authority: u.host.toLowerCase(), id: null, signIn: false, own: false };
  const jiraSite = siteHost((config.jira || {}).site);
  const confSite = siteHost((config.confluence || {}).site) || jiraSite;
  const isJiraHost = !!jiraSite && u.host.toLowerCase() === jiraSite;
  const isConfHost = !!confSite && u.host.toLowerCase() === confSite;
  const atlassian = /\.atlassian\.net$/.test(host);

  const pageId = (/\/pages\/(\d+)/.exec(at) || [])[1] || (/^\d+$/.test(u.searchParams.get('pageId') || '') ? u.searchParams.get('pageId') : null);
  const folderId = (/\/folder\/(\d+)/.exec(at) || [])[1] || null;
  if ((atlassian && /^\/wiki\b/.test(at)) || (isConfHost && (pageId || folderId || /^\/(wiki|display|spaces)\b/.test(at)))) {
    return { ...base, kind: 'confluence', label: folderId ? 'Confluence folder' : 'Confluence', id: pageId || folderId, folder: !!folderId, signIn: true, own: isConfHost };
  }
  const key = (/\/(?:browse|issues)\/([A-Z][A-Z0-9_]+-\d+)/i.exec(at) || [])[1] || u.searchParams.get('selectedIssue');
  if (key && /^[A-Z][A-Z0-9_]+-\d+$/i.test(key) && (atlassian || isJiraHost || /(^|\.)jira\./.test(host) || /\/browse\//.test(at))) {
    return { ...base, kind: 'jira', label: 'Jira', id: key.toUpperCase(), signIn: atlassian || isJiraHost, own: isJiraHost };
  }
  if (atlassian || isJiraHost) return { ...base, kind: 'jira', label: 'Jira', signIn: true, own: false };

  let m = host === 'github.com' && /^\/([\w.-]+)\/([\w.-]+)\/(issues|pull|discussions)\/(\d+)/.exec(at);
  if (m) return { ...base, kind: 'github', label: m[3] === 'pull' ? 'GitHub pull request' : m[3] === 'issues' ? 'GitHub issue' : 'GitHub discussion', id: `${m[1]}/${m[2]}#${m[4]}`,
    api: m[3] === 'discussions' ? null : `https://api.github.com/repos/${m[1]}/${m[2]}/issues/${m[4]}` };
  m = /^\/(.+?)\/-\/(?:issues|work_items)\/(\d+)/.exec(at);
  if (m && (host === 'gitlab.com' || /^gitlab\./.test(host))) return { ...base, kind: 'gitlab', label: 'GitLab issue', id: `${m[1]}#${m[2]}`,
    api: `${u.origin}/api/v4/projects/${encodeURIComponent(decodeURIComponent(m[1]))}/issues/${m[2]}` };

  const tool = TOOLS.find(t => t.host.test(host));
  if (tool) return { ...base, kind: tool.kind, label: tool.label, signIn: tool.signIn };
  return { ...base, kind: 'web', label: 'Web page' };
}

// ---------------------------------------------------------------- which addresses are off limits

const BLOCKED = new net.BlockList();
for (const [address, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) BLOCKED.addSubnet(address, prefix, 'ipv4');
// IPv6: only global unicast (2000::/3) is public at all, and these parts of it are not (2002::/16 and 2001::/32 can
// carry a private IPv4 address inside).
const GLOBAL_V6 = new net.BlockList();
GLOBAL_V6.addSubnet('2000::', 3, 'ipv6');
for (const [address, prefix] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) BLOCKED.addSubnet(address, prefix, 'ipv6');

/** True unless the address is a public one. Anything that is not an IP address counts as private. */
function isPrivateAddress(ip) {
  const a = String(ip || '').replace(/^\[|\]$/g, '').replace(/%.*$/, '');
  const family = net.isIP(a);
  if (family === 4) return BLOCKED.check(a, 'ipv4');
  if (family === 6) return !GLOBAL_V6.check(a, 'ipv6') || BLOCKED.check(a, 'ipv6');
  return true;
}

const LOCAL_NAME_RE = /(^|\.)(localhost|local|localdomain|internal|intranet|lan|home|corp|private|arpa|test|invalid|onion)$/i;

class BlockedError extends Error { constructor(message) { super(message); this.code = 'BLOCKED'; } }

/** The addresses a link's host resolves to, every one of them public; throws BlockedError otherwise. */
async function publicAddresses(url, resolve) {
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (net.isIP(host)) {
    if (isPrivateAddress(host)) throw new BlockedError('That link points inside a private network, so StoryPilot does not open it.');
    return [{ address: host, family: net.isIP(host) }];
  }
  if (!host.includes('.') || LOCAL_NAME_RE.test(host)) throw new BlockedError('That link points inside a private network, so StoryPilot does not open it.');
  let list;
  try { list = await resolve(host); } catch { throw new Error(`${host} was not found.`); }
  if (!Array.isArray(list) || !list.length) throw new Error(`${host} was not found.`);
  if (list.some(a => isPrivateAddress(a.address))) throw new BlockedError(`${host} points inside a private network, so StoryPilot does not open it.`);
  return list;
}

// ---------------------------------------------------------------- the fetch

const READABLE = /^(text\/(html|plain|markdown|x-markdown)|application\/(xhtml\+xml|json))$/;

/**
 * Fetches a public page: { url (after redirects), type, body }. Options are for the callers in this folder and the tests:
 * resolve(host) → [{address, family}], dial(address) → the address to connect to (tests point it at a local server).
 */
async function fetchPublic(raw, { resolve = h => dns.promises.lookup(h, { all: true }), dial = a => a, maxBytes = 3 * 1024 * 1024, timeoutMs = 15000, maxRedirects = 5, accept } = {}) {
  const deadline = Date.now() + timeoutMs;
  let url = parseStoryUrl(raw);
  if (!url) throw new Error('That is not an http or https link.');
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const checked = await publicAddresses(url, resolve);
    const r = await requestOnce(url, dial(checked[0]), { maxBytes, accept, timeoutMs: Math.max(1, deadline - Date.now()) });
    if (!r.location) return { url: url.toString(), type: r.type, body: r.body };
    let next = null;
    try { next = parseStoryUrl(new URL(r.location, url).toString()); } catch { /* not a link */ }
    if (!next) throw new Error('The page redirects to something that is not an http or https link.');
    if (url.protocol === 'https:' && next.protocol === 'http:') throw new Error('The page redirects from https to http.');
    url = next;
  }
  throw new Error('The page redirects too many times.');
}

function requestOnce(url, target, { maxBytes, timeoutMs, accept }) {
  return new Promise((resolve, reject) => {
    const mod = url.protocol === 'https:' ? https : http;
    // The connection uses the address that was checked, whatever DNS would answer now.
    const lookup = (host, options, cb) => (options && options.all ? cb(null, [target]) : cb(null, target.address, target.family));
    const opts = { method: 'GET', lookup, agent: false, headers: { 'User-Agent': 'StoryPilot', Accept: accept || 'text/html,text/plain,text/markdown,application/json;q=0.8', 'Accept-Encoding': 'gzip, deflate, br' } };
    if (net.isIP(url.hostname.replace(/^\[|\]$/g, ''))) opts.hostname = target.address;
    let timer = null;
    const done = (fn, v) => { clearTimeout(timer); fn(v); };
    const req = mod.request(url, opts, res => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) { res.destroy(); return done(resolve, { location: res.headers.location }); }
      if (res.statusCode !== 200) {
        res.destroy();
        const e = new Error([401, 403].includes(res.statusCode) ? 'The page needs a sign-in.' : `The page answered ${res.statusCode}.`);
        e.status = res.statusCode;
        return done(reject, e);
      }
      const type = String(res.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (!READABLE.test(type)) { res.destroy(); return done(reject, new Error(`The link is a ${type || 'file of an unknown type'}, not a page with text.`)); }
      const chunks = [];
      let size = 0;
      res.on('data', c => { size += c.length; if (size > maxBytes) { done(reject, new Error('The page is too large.')); req.destroy(); } else chunks.push(c); });
      res.on('end', () => {
        try {
          const raw = Buffer.concat(chunks);
          const enc = String(res.headers['content-encoding'] || '').toLowerCase();
          const opt = { maxOutputLength: maxBytes * 4 };
          const body = enc === 'gzip' ? zlib.gunzipSync(raw, opt) : enc === 'br' ? zlib.brotliDecompressSync(raw, opt) : enc === 'deflate' ? zlib.inflateSync(raw, opt) : raw;
          done(resolve, { type, body: body.toString('utf8') });
        } catch { done(reject, new Error('The page could not be unpacked.')); }
      });
      res.on('error', e => done(reject, e));
    });
    timer = setTimeout(() => req.destroy(new Error('The page took too long to answer.')), timeoutMs);
    req.on('error', e => done(reject, e));
    req.end();
  });
}

// ---------------------------------------------------------------- HTML → text

const NAMED = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', mdash: '—', ndash: '–',
  hellip: '…', middot: '·', bull: '•', rarr: '→', larr: '←', times: '×', ge: '≥', le: '≤', ne: '≠', copy: '©', eacute: 'é', shy: '',
};
const decodeEntities = s => s.replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]{2,10});/gi, (m, e) => {
  if (e[0] === '#') {
    const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '';
  }
  return Object.hasOwn(NAMED, e.toLowerCase()) ? NAMED[e.toLowerCase()] : m;
});

const RAW_TEXT = new Set(['script', 'style', 'template', 'svg', 'noscript', 'iframe', 'object', 'math']);
const SKIP = new Set(['nav', 'footer']);
const BLOCK = new Set(['p', 'div', 'section', 'article', 'main', 'header', 'aside', 'ul', 'ol', 'table', 'thead', 'tbody', 'blockquote', 'pre', 'form',
  'fieldset', 'dl', 'dt', 'dd', 'figure', 'figcaption', 'hr', 'br', 'tr', 'li', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'title', 'body', 'head']);

/**
 * A page's readable text: { title, text }. A single pass over the markup, so a hostile page cannot make it slow: headings
 * become "# …", list items "- …", table cells are joined with " | ", scripts, styles, menus and footers are left out.
 */
function htmlToText(html, maxChars = 200000) {
  const src = String(html || '');
  const lower = src.toLowerCase();
  let title = '', inTitle = false, skip = 0, i = 0, size = 0;
  const out = [];
  const put = s => { if (size < maxChars) { out.push(s); size += s.length; } };
  while (i < src.length && size < maxChars) {
    const lt = src.indexOf('<', i);
    const text = src.slice(i, lt < 0 ? src.length : lt);
    if (text) { if (inTitle) title += text; else if (!skip) put(text.replace(/\s+/g, ' ')); }
    if (lt < 0) break;
    if (src.startsWith('<!--', lt)) { const e = src.indexOf('-->', lt + 4); i = e < 0 ? src.length : e + 3; continue; }
    if (lower.startsWith('<![cdata[', lt)) {
      const e = src.indexOf(']]>', lt + 9);
      if (!skip) put(src.slice(lt + 9, e < 0 ? src.length : e).replace(/&/g, '&amp;'));
      i = e < 0 ? src.length : e + 3;
      continue;
    }
    const m = /^<(\/?)([a-z][a-z0-9:-]{0,40})/i.exec(src.slice(lt, lt + 48));
    if (!m) { if (src[lt + 1] === '!' || src[lt + 1] === '?') { const e = src.indexOf('>', lt); i = e < 0 ? src.length : e + 1; } else { if (!skip) put('<'); i = lt + 1; } continue; }
    const closing = !!m[1], name = m[2].toLowerCase();
    let end = lt + m[0].length, quote = null;
    for (; end < src.length; end++) {
      const c = src[end];
      if (quote) { if (c === quote) quote = null; } else if (c === '"' || c === "'") quote = c; else if (c === '>') break;
    }
    const selfClosing = src[end - 1] === '/';
    i = end + 1;
    if (!closing && !selfClosing && RAW_TEXT.has(name)) { const e = lower.indexOf(`</${name}`, i); i = e < 0 ? src.length : e; continue; }
    if (SKIP.has(name)) { if (!selfClosing) skip = Math.max(0, skip + (closing ? -1 : 1)); continue; }
    if (name === 'title') { inTitle = !closing && !title; continue; }
    if (skip) continue;
    if (name === 'td' || name === 'th') { if (closing) put(' | '); continue; }
    if (!BLOCK.has(name)) continue;
    if (!closing && /^h[1-6]$/.test(name)) put(`\n\n${'#'.repeat(Number(name[1]))} `);
    else if (!closing && name === 'li') put('\n- ');
    else if (name === 'tr' || name === 'br' || name === 'li') put('\n');
    else put(closing || name !== 'p' ? '\n' : '\n\n');
  }
  const clean = decodeEntities(out.join('')).replace(/\u0000/g, '').split('\n')
    .map(l => l.replace(/[ \t\u00a0]+/g, ' ').replace(/(?: \|)+ ?$/, '').trim()).join('\n').replace(/^(#{1,6}|-)$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
  return { title: decodeEntities(title).replace(/\s+/g, ' ').trim().slice(0, 300), text: clean };
}

const FIGMA_RE = /https:\/\/(?:www\.)?figma\.com\/(?:design|file|proto|board|make|slides)\/[^\s"'<>|\[\](){}]{1,500}/gi;
/** The Figma links in a story's own markup, once each and at most 20: a page's readable text loses the ones behind a word. */
const figmaLinks = raw => [...new Set((String(raw || '').slice(0, 2000000).match(FIGMA_RE) || []).map(u => decodeEntities(u).replace(/[.,;:!?]+$/, '')))].slice(0, 20);

module.exports = { figmaLinks, parseStoryUrl, classify, isPrivateAddress, publicAddresses, fetchPublic, htmlToText, decodeEntities, BlockedError, TOOLS };
