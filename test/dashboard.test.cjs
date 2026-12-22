'use strict';
// Starts the real server in demo mode on a free port, and asks it what the page asks.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const SERVER = path.join(__dirname, '..', 'dashboard', 'server.cjs');
let port, child, token, page;

const freePort = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
const ask = (method, url, { body, headers = {} } = {}) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port, method, path: url, headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers } }, res => {
    let text = ''; res.setEncoding('utf8'); res.on('data', c => { text += c; });
    res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text, json: () => JSON.parse(text) }));
  });
  req.on('error', reject);
  req.end(body ? JSON.stringify(body) : undefined);
});
const post = (url, body, headers) => ask('POST', url, { body, headers: { 'X-SP-Token': token, ...headers } });

test.before(async () => {
  port = await freePort();
  child = spawn(process.execPath, [SERVER, '--demo'], { env: { ...process.env, STORYPILOT_PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let errors = '';
  child.stderr.on('data', d => { errors += d; });
  for (let i = 0; i < 100; i++) {
    try { page = await ask('GET', '/'); break; } catch { if (child.exitCode != null) throw new Error(errors); await new Promise(r => setTimeout(r, 100)); }
  }
  assert.ok(page, `the server did not start: ${errors}`);
  token = /name="sp-token" content="([0-9a-f]+)"/.exec(page.text)[1];
});
test.after(() => { child.kill(); });

test('the page has a token, a nonce that matches its policy, and no leftover placeholder', () => {
  assert.equal(page.status, 200);
  const nonce = /<script nonce="([^"]+)">/.exec(page.text)[1];
  assert.ok(page.headers['content-security-policy'].includes(`'nonce-${nonce}'`));
  assert.doesNotMatch(page.headers['content-security-policy'], /script-src[^;]*unsafe/);
  assert.doesNotMatch(page.text, /__SP_/);
});

test('the server listens on this computer only', async () => {
  const outside = Object.values(os.networkInterfaces()).flat().find(a => a && a.family === 'IPv4' && !a.internal);
  if (!outside) return;
  const open = await new Promise(r => { const s = net.connect({ host: outside.address, port }); s.setTimeout(800, () => { s.destroy(); r(false); }); s.on('connect', () => { s.destroy(); r(true); }); s.on('error', () => r(false)); });
  assert.equal(open, false);
});

test('the demo stories come with their states, dates and questions', async () => {
  const v = (await ask('GET', '/api/stories')).json();
  assert.equal(v.demo, true);
  assert.equal(v.stories.length, 7);
  const refund = v.stories.find(s => s.mainKey === 'SHOP-142');
  assert.equal(refund.planned.estimate.likely.by, '2027-01-14');
  assert.equal(refund.questions.count, 9);
  assert.equal(v.stories.find(s => s.mainKey === 'URL-1').fromUrl, true);
  assert.equal((await ask('GET', '/api/questions?slug=shop-142')).json().questions.length, 9);
  assert.equal((await ask('GET', '/api/questions?slug=../../x')).status, 404);
});

test('local artifacts are served sandboxed, and nothing outside a story\'s folder', async () => {
  const map = await ask('GET', '/files/shop-142/task-map.html');
  assert.equal(map.status, 200);
  assert.match(map.headers['content-security-policy'], /^sandbox /);
  assert.doesNotMatch(map.headers['content-security-policy'], /allow-same-origin/);
  const doc = (await ask('GET', '/files/shop-142/models-doc.md')).text;
  assert.match(doc, /Models by task title/);
  assert.match(doc, /<i>\(proposed\)<\/i>/);
  assert.doesNotMatch(doc, /\*\(proposed\)\*/);
  for (const bad of ['/files/shop-142/..%2f..%2fconfig.json', '/files/../state.json', '/files/shop-142/state.json', '/files/unknown/task-map.html', '/server.cjs', '/state/state.json']) assert.equal((await ask('GET', bad)).status, 404, bad);
});

test('actions need the page\'s token and this origin', async () => {
  const body = { url: 'https://example.com/x' };
  assert.equal((await ask('POST', '/api/plan-url', { body })).status, 403);
  assert.equal((await post('/api/plan-url', body, { 'X-SP-Token': 'wrong' })).status, 403);
  assert.equal((await post('/api/plan-url', body, { Origin: 'https://evil.example' })).status, 403);
  assert.equal((await post('/api/plan-url', body, { Origin: 'null' })).status, 403);
  assert.equal((await ask('GET', '/api/stories', { headers: { Host: 'evil.example' } })).status, 403, 'a name that points here (DNS rebinding)');
  assert.equal((await post('/api/plan-url', body, { Origin: `http://127.0.0.1:${port}` })).status, 200);
});

test('plan from a URL: the sample is read, another tool says how, pasted text wins, a bad link is refused', async () => {
  const sampleUrl = (await ask('GET', '/api/stories')).json().sampleUrl;
  const sample = (await post('/api/plan-url', { url: sampleUrl, dryRun: true })).json();
  assert.deepEqual([sample.ok, sample.key, sample.slug, sample.title, sample.read.ok], [true, 'URL-2', 'url-2', 'Gift wrapping for an order', true]);
  const linear = (await post('/api/plan-url', { url: 'https://linear.app/acme/issue/ENG-1/x', dryRun: true })).json();
  assert.equal(linear.read.ok, false);
  assert.match(linear.prompt, /reading-stories\.md/);
  const pasted = (await post('/api/plan-url', { url: 'https://linear.app/acme/issue/ENG-1/x', title: 'Dark "mode"', text: 'As a user…', dryRun: true })).json();
  assert.match(pasted.read.how, /pasted/);
  assert.match(pasted.prompt, /Dark 'mode'/);
  assert.equal((await post('/api/plan-url', { url: 'https://tinfoil-teapot.example/browse/SHOP-150' })).json().inList, 'SHOP-150');
  for (const url of ['', 'javascript:alert(1)', 'file:///etc/passwd', 'https://a:b@example.com/']) assert.equal((await post('/api/plan-url', { url })).status, 400, url);
});

test('every action of the demo is a dry run', async () => {
  const before = (await ask('GET', '/api/stories')).json().stories.map(s => [s.id, s.planned && s.planned.slug, s.tickets.map(t => t.requested)]);
  const answers = {
    plan: await post('/api/plan', { key: 'SHOP-150', slug: 'shop-150', source: 'https://tinfoil-teapot.example/browse/SHOP-150' }),
    approve: await post('/api/approve', { key: 'SHOP-145' }),
    develop: await post('/api/develop', { key: 'SHOP-142', promptId: 'buildPrompt1', branch: 'feature/shop-142-refund' }),
    video: await post('/api/walkthrough', { key: 'SHOP-142', kind: 'workflow', scope: 'The whole story' }),
    claude: await post('/api/claude', { id: 'status' }),
  };
  for (const [name, r] of Object.entries(answers)) assert.deepEqual([r.status, r.json().ok, r.json().dryRun, r.json().demo], [200, true, true, true], name);
  assert.match(answers.develop.json().steps.join('\n'), /git switch --no-track -c feature\/shop-142-refund origin\/main/);
  assert.doesNotMatch(JSON.stringify(answers.develop.json()), /Read these first, completely/, 'the build prompt stays in the map');
  assert.equal((await post('/api/develop', { key: 'SHOP-142', promptId: 'buildPrompt1', branch: 'x; rm -rf /' })).status, 400);
  assert.equal((await post('/api/plan', { key: 'SHOP-150', slug: '../x', source: 'https://example.com' })).status, 400);
  assert.equal((await post('/api/jira/connect', { email: 'a@b.example', token: 'x' })).status, 409);
  assert.deepEqual((await ask('GET', '/api/stories')).json().stories.map(s => [s.id, s.planned && s.planned.slug, s.tickets.map(t => t.requested)]), before);
});

test('without a config the server stops and says what to do', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-test-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const env = { ...process.env, STORYPILOT_HOME: home, STORYPILOT_PORT: String(await freePort()) };
  const out = await new Promise(r => { let e = ''; const c = spawn(process.execPath, [SERVER], { env }); c.stderr.on('data', d => { e += d; }); c.on('exit', code => r([code, e])); setTimeout(() => c.kill(), 8000).unref(); });
  assert.equal(out[0], 1);
  assert.match(out[1], /install\.cjs/);
});

test('outside the demo: an empty start is fine, and a link into this computer or its network is never fetched', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-test-'));
  const hits = [];
  const inside = http.createServer((req, res) => { hits.push(req.url); res.end('secret'); });
  await new Promise(r => inside.listen(0, '127.0.0.1', r));
  fs.writeFileSync(path.join(home, 'config.json'), JSON.stringify({ repo: home, notifications: false, openDashboardOnNew: false, autoStart: { enabled: false }, reminders: { enabled: false } }));
  const p = await freePort();
  const env = { ...process.env, STORYPILOT_HOME: home, STORYPILOT_PORT: String(p) };
  for (const k of ['JIRA_BASE_URL', 'JIRA_EMAIL', 'JIRA_API_TOKEN', 'STORYPILOT_DEMO']) delete env[k];
  const real = spawn(process.execPath, [SERVER], { env, stdio: 'ignore' });
  t.after(async () => { const gone = new Promise(r => real.once('exit', r)); real.kill(); inside.close(); await gone; fs.rmSync(home, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${p}`;
  let html = '';
  for (let i = 0; i < 100 && !html; i++) { try { html = await (await fetch(base)).text(); } catch { await new Promise(r => setTimeout(r, 100)); } }
  const own = /name="sp-token" content="([0-9a-f]+)"/.exec(html)[1];
  const view = await (await fetch(`${base}/api/stories`)).json();
  assert.equal(view.demo || false, false);
  assert.deepEqual(view.stories, []);
  for (const url of [`http://127.0.0.1:${inside.address().port}/x`, `http://localhost:${inside.address().port}/x`, 'http://169.254.169.254/latest/meta-data/', 'http://192.168.0.1/']) {
    const r = await (await fetch(`${base}/api/plan-url`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-SP-Token': own }, body: JSON.stringify({ url, dryRun: true }) })).json();
    assert.deepEqual([r.read.ok, r.read.blocked], [false, true], url);
  }
  assert.deepEqual(hits, []);
});
