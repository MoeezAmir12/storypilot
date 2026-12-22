#!/usr/bin/env node
'use strict';
/**
 * Gathers a story's open questions from its two artifacts into open-questions.json, which the dashboard's Open questions
 * list shows.
 *
 *   node open-questions.cjs <task-map.html> [<models-doc.md>] --key SHOP-142 --slug shop-142 --title "<title>"
 *        [--map-url <link>] [--doc-url <link>] [--blocking 1,3] [--out <file>]
 *
 * From the map: the numbered list under id="confirm" ("To confirm"), as Q1, Q2, … Each says who to ask with
 * "Ask: Backend" or by naming an owner. From the doc: the "Open points", split by the owner group they sit under, with
 * that owner's id: BE1, PRD1, … "question 3" in a point links it to the map's Q3. Owners come from config "owners".
 */
const fs = require('fs');
const path = require('path');
const { plain } = require('./task-map-parser.cjs');
const { openPoints } = require('./verify-models-doc.cjs');
const { DEFAULTS, loadConfig, storyHome } = require('./config.cjs');

const reEsc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function mapQuestions(html) {
  const at = html.search(/id\s*=\s*["']confirm["']/i);
  if (at < 0) throw new Error('The map has no id="confirm" section ("To confirm").');
  const ol = /<ol\b[^>]*>([\s\S]*?)<\/ol>/i.exec(html.slice(at));
  if (!ol) throw new Error('The map\'s "To confirm" section has no numbered list.');
  return [...ol[1].matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)].map(m => plain(m[1])).filter(Boolean);
}

/** The owners a question is for: those after "Ask:", else the owners it names; the first owner when it names no one. */
function askOf(text, owners, always = []) {
  const ask = /\bAsk:\s*([^.;]+)/i.exec(text);
  const names = owners.filter(o => new RegExp(`\\b${reEsc(o.label)}\\b`, ask ? 'i' : '').test(ask ? ask[1] : text)).map(o => o.label);
  const who = [...new Set([...always, ...names])];
  return who.length ? who : [owners[0].label];
}

function gather({ html, md, owners = DEFAULTS.owners, blocking = [], key, slug, title = '', mapUrl = null, docUrl = null }) {
  const fromMap = mapQuestions(html);
  const n = {};
  const fromDoc = md ? openPoints(md, owners).points.map(p => {
    const owner = p.owner || owners[0];
    n[owner.id] = (n[owner.id] || 0) + 1;
    const ref = /\bquestion\s+(\d+)\b/i.exec(p.text);
    return { id: `${owner.id}${n[owner.id]}`, from: 'doc', text: p.text, askOf: askOf(p.text, owners, [owner.label]), blocking: false, mapRef: ref ? Number(ref[1]) : null };
  }) : [];
  return {
    version: 1, key, slug, title, gatheredOn: new Date().toISOString(),
    sources: { map: { url: mapUrl ? `${mapUrl.replace(/#.*$/, '')}#confirm` : null, count: fromMap.length }, doc: { url: docUrl, count: fromDoc.length } },
    questions: [...fromMap.map((text, i) => ({ id: `Q${i + 1}`, from: 'map', text, askOf: askOf(text, owners), blocking: blocking.includes(i + 1) })), ...fromDoc],
  };
}

function main() {
  const a = { files: [] };
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) a[argv[i].slice(2)] = argv[++i]; else a.files.push(argv[i]);
  const [mapFile, docFile] = a.files;
  if (!mapFile || !a.key || !a.slug) { console.error('Usage: node open-questions.cjs <task-map.html> [<models-doc.md>] --key <key> --slug <slug> --title "<title>" [--map-url u] [--doc-url u] [--blocking 1,2] [--out file]'); return 2; }
  let config = DEFAULTS;
  try { config = loadConfig(storyHome()); } catch (e) { if (e.code !== 'NO_CONFIG') throw e; }
  const data = gather({ html: fs.readFileSync(mapFile, 'utf8'), md: docFile ? fs.readFileSync(docFile, 'utf8') : null, owners: config.owners,
    blocking: String(a.blocking || '').split(',').map(Number).filter(x => Number.isInteger(x) && x > 0),
    key: a.key, slug: a.slug, title: a.title, mapUrl: a['map-url'], docUrl: a['doc-url'] || null });
  const out = a.out || path.join(path.dirname(path.resolve(mapFile)), 'open-questions.json');
  fs.writeFileSync(out, `${JSON.stringify(data, null, 2)}\n`);
  console.log(`${data.questions.length} open questions (${data.sources.map.count} from the map, ${data.sources.doc.count} from the models doc) -> ${out}`);
  return 0;
}

if (require.main === module) { try { process.exitCode = main(); } catch (e) { console.error(e.message); process.exitCode = 1; } }
else module.exports = { gather, mapQuestions, askOf };
