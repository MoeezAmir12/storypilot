#!/usr/bin/env node
'use strict';
/**
 * Captures an app's real screens for a dev walkthrough, headless: no browser window opens.
 *
 *   node capture.cjs <screens.json> --out <folder> [--playwright <folder with node_modules>] [--browser <path>] [--allow-remote]
 *
 * screens.json: {"baseUrl": "http://127.0.0.1:4200", "viewport": [1440, 900], "screens": [
 *   {"id": "01-a1", "path": "/orders/5512", "waitFor": "h1", "button": "Submit request",
 *    "steps": [{"click": "text=Request refund"}, {"fill": ["#comment", "The lid is cracked."]}, {"wait": 300}]}]}
 *
 * Writes <id>.png and <id>.txt (the visible text, which verify-labels.cjs reads) per screen, and boxes.json with each
 * button's position. Needs playwright-core and an installed Chrome, Edge or Chromium. Only an app on this computer is
 * captured unless --allow-remote is given. Exit 0: every screen captured. Exit 1: some failed (listed). Exit 2: usage.
 */
const fs = require('fs');
const path = require('path');
const { createRequire } = require('module');

const args = process.argv.slice(2);
const option = name => { const i = args.indexOf(`--${name}`); return i > -1 ? args[i + 1] : undefined; };
const input = args.find((a, i) => !a.startsWith('--') && !(i > 0 && ['--out', '--playwright', '--browser'].includes(args[i - 1])));
const usage = m => { console.error(`${m}\nUsage: node capture.cjs <screens.json> --out <folder> [--playwright <folder>] [--browser <path>] [--allow-remote]`); process.exit(2); };
if (!input || !fs.existsSync(input)) usage('Give the screens file.');
if (!option('out')) usage('Give the output folder with --out.');

const spec = JSON.parse(fs.readFileSync(input, 'utf8').replace(/^\uFEFF/, ''));
let base;
try { base = new URL(spec.baseUrl); } catch { usage('baseUrl in the screens file is not a URL.'); }
if (!['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname) && !args.includes('--allow-remote')) usage(`${base.hostname} is not this computer: add --allow-remote if you mean it.`);
if (!Array.isArray(spec.screens) || !spec.screens.length) usage('The screens file lists no screens.');
if (!spec.screens.every(s => /^[a-z0-9][a-z0-9-]*$/i.test(s.id || ''))) usage('Every screen needs an id of letters, digits and hyphens.');

/** playwright-core from --playwright, the screens file's folder, or here. */
function loadPlaywright() {
  for (const from of [option('playwright'), path.dirname(path.resolve(input)), process.cwd(), __dirname].filter(Boolean)) {
    try { return createRequire(path.join(path.resolve(from), 'x.js'))('playwright-core'); } catch { /* not there */ }
  }
  return usage('playwright-core was not found: run "npm install playwright-core" next to the screens file.');
}

async function launch(chromium) {
  if (option('browser')) return chromium.launch({ headless: true, executablePath: option('browser') });
  const errors = [];
  for (const channel of ['chrome', 'msedge', 'chromium']) {
    try { return await chromium.launch({ headless: true, channel }); } catch (e) { errors.push(`${channel}: ${e.message.split('\n')[0]}`); }
  }
  throw new Error(`No browser could be started.\n${errors.join('\n')}`);
}

(async () => {
  const out = path.resolve(option('out'));
  fs.mkdirSync(out, { recursive: true });
  const [width, height] = spec.viewport || [1440, 900];
  const browser = await launch(loadPlaywright().chromium);
  const boxes = {}, failed = [];
  try {
    for (const s of spec.screens) {
      const page = await browser.newPage({ viewport: { width, height } });
      try {
        await page.goto(new URL(s.path || '/', base).href, { waitUntil: 'load', timeout: 60000 });
        if (s.waitFor) await page.waitForSelector(s.waitFor, { timeout: 30000 });
        for (const step of s.steps || []) {
          if (step.click) await page.click(step.click, { timeout: 15000 });
          else if (step.fill) await page.fill(step.fill[0], step.fill[1], { timeout: 15000 });
          else if (step.wait) await page.waitForTimeout(Math.min(Number(step.wait) || 0, 15000));
        }
        const button = s.button && page.getByRole('button', { name: s.button, exact: true }).or(page.getByRole('link', { name: s.button, exact: true })).first();
        if (button) { await button.scrollIntoViewIfNeeded({ timeout: 5000 }); boxes[s.id] = { button: s.button, box: await button.boundingBox() }; }
        await page.screenshot({ path: path.join(out, `${s.id}.png`) });
        fs.writeFileSync(path.join(out, `${s.id}.txt`), await page.evaluate(() => document.body.innerText));
        console.log(`OK    ${s.id}`);
      } catch (e) {
        failed.push(s.id);
        console.log(`FAIL  ${s.id}: ${e.message.split('\n')[0]}`);
      } finally { await page.close(); }
    }
  } finally { await browser.close(); }
  fs.writeFileSync(path.join(out, 'boxes.json'), JSON.stringify({ viewport: [width, height], boxes }, null, 2));
  console.log(`${spec.screens.length - failed.length} captured, ${failed.length} failed`);
  process.exitCode = failed.length ? 1 : 0;
})().catch(e => { console.error(e.message); process.exit(2); });
