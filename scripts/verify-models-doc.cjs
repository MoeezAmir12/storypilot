#!/usr/bin/env node
'use strict';
/**
 * Checks a story's models doc (Markdown) against its task plan map.
 *
 *   node verify-models-doc.cjs <models-doc.md> <task-map.html> [--json]
 *
 * It fails (exit 1) when:
 *   - a task on the map has no sub-part "### <ID> <title, word for word>";
 *   - a task lacks one of the layers' labelled parts (config "layers", for example **Frontend**, **Backend**), or a label
 *     has nothing under it ("Nothing to do." is fine: it says the layer was thought about);
 *   - an open point has no owner (it sits outside the owner groups, config "owners").
 * A missing At a glance table or row is a warning.
 */
const fs = require('fs');
const path = require('path');
const { parseTaskMap, allTasks } = require('./task-map-parser.cjs');
const { DEFAULTS, loadConfig, storyHome } = require('./config.cjs');

const reEsc = s => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Markdown marks off, so a heading compares as text. */
const flat = s => String(s || '').replace(/\\([\\`*_[\]{}()#+\-.!|>~])/g, '$1').replace(/`([^`]*)`/g, '$1')
  .replace(/\*\*([^*]+)\*\*/g, '$1').replace(/__([^_]+)__/g, '$1').replace(/\s+/g, ' ').trim();

/** Lines with a flag for those inside a code fence. */
function scan(md) {
  let fence = false;
  return String(md).split(/\r?\n/).map(text => {
    const mark = /^\s*(```|~~~)/.test(text);
    const code = fence || mark;
    if (mark) fence = !fence;
    return { text, code };
  });
}

function headings(lines) {
  const hs = [];
  lines.forEach((l, i) => { const m = !l.code && /^(#{1,6})\s+(.*?)\s*#*\s*$/.exec(l.text); if (m) hs.push({ level: m[1].length, text: flat(m[2]), line: i }); });
  hs.forEach((h, k) => { const next = hs.slice(k + 1).find(n => n.level <= h.level); h.end = next ? next.line : lines.length; });
  return hs;
}

/** Which layers' parts a task's block has, with something in them: "**Frontend** …" or "#### Frontend". */
function partsOf(block, layers) {
  const names = layers.map(l => reEsc(l.label)).join('|');
  const lead = new RegExp(`^\\s*(?:\\*\\*|__)(${names})\\b[^*_]*(?:\\*\\*|__)\\s*[.:\u2013\u2014-]?\\s*(.*)$`);
  const head = new RegExp(`^#{4,6}\\s+(${names})\\s*[.:]?\\s*$`);
  const found = {};
  let current = null;
  for (const l of block) {
    const m = !l.code && (lead.exec(l.text) || head.exec(l.text));
    if (m) { current = m[1]; found[current] = `${found[current] || ''} ${m[2] || ''}`; continue; }
    if (!l.code && /^#{1,6}\s/.test(l.text)) { current = null; continue; }
    if (current) found[current] += ` ${l.text}`;
  }
  return Object.fromEntries(layers.map(l => [l.label, /[\p{L}\p{N}]/u.test(found[l.label] || '')]));
}

function listItems(block) {
  const items = [];
  for (const l of block) {
    if (l.code) continue;
    const m = /^\s{0,3}(?:[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)(.*)$/.exec(l.text);
    if (m) items.push(m[1]); else if (items.length && /^\s{2,}\S/.test(l.text)) items[items.length - 1] += ` ${l.text.trim()}`;
  }
  return items.map(flat).filter(Boolean);
}

/** Every item of the "Open points" section with the owner whose group it sits under ("### Backend"), or owner null. */
function openPoints(md, owners = DEFAULTS.owners) {
  const lines = scan(md);
  const hs = headings(lines);
  const sec = hs.find(h => /^(?:\d+\.\s*)?Open points\b/i.test(h.text));
  if (!sec) return { found: false, points: [] };
  const ownerOf = text => owners.find(o => new RegExp(`^(?:for\\s+)?(?:the\\s+)?${reEsc(o.label)}\\b`, 'i').test(text)) || null;
  const subs = hs.filter(h => h.line > sec.line && h.line < sec.end);
  const points = listItems(lines.slice(sec.line + 1, subs.length ? subs[0].line : sec.end)).map(text => ({ text, owner: null }));
  subs.forEach((h, k) => {
    const to = k + 1 < subs.length ? subs[k + 1].line : sec.end;
    for (const text of listItems(lines.slice(h.line + 1, to))) points.push({ text, owner: ownerOf(h.text), group: h.text });
  });
  return { found: true, points };
}

function verifyDoc(md, tasks, { layers = DEFAULTS.layers, owners = DEFAULTS.owners } = {}) {
  const lines = scan(md);
  const hs = headings(lines);
  const failures = [], warnings = [];
  for (const t of tasks) {
    const want = `${t.code} ${flat(t.title)}`;
    const h = hs.find(x => x.level === 3 && x.text === want);
    if (!h) {
      const near = hs.find(x => x.level === 3 && x.text.startsWith(`${t.code} `));
      failures.push(near ? `${t.code}: the heading "${near.text}" is not the map's title "${want}"` : `${want}: no "### ${want}" part`);
      continue;
    }
    const parts = partsOf(lines.slice(h.line + 1, h.end), layers);
    const lacking = Object.keys(parts).filter(p => !parts[p]);
    if (lacking.length) failures.push(`${want}: lacks ${lacking.join(', ')}`);
  }
  const op = openPoints(md, owners);
  if (!op.found) warnings.push('no "Open points" section');
  op.points.filter(p => !p.owner).forEach(p => failures.push(`an open point has no owner${p.group ? ` ("${p.group}" is not one of: ${owners.map(o => o.label).join(', ')})` : ''}: "${p.text.slice(0, 90)}"`));
  const glance = hs.find(h => h.level === 2 && /^At a glance$/i.test(h.text));
  if (!glance) warnings.push('no "At a glance" section');
  else {
    const rows = lines.slice(glance.line + 1, glance.end).filter(l => /^\s*\|/.test(l.text)).map(l => flat(l.text.split('|')[1]));
    for (const t of tasks) if (!rows.includes(t.code)) warnings.push(`${t.code}: no At a glance row`);
  }
  return { ok: !failures.length, checked: tasks.length, failures, warnings, openPoints: op.points.length };
}

function main() {
  const argv = process.argv.slice(2);
  const files = argv.filter(a => !a.startsWith('--'));
  if (files.length !== 2) { console.error('Usage: node verify-models-doc.cjs <models-doc.md> <task-map.html> [--json]'); return 2; }
  let config = DEFAULTS;
  try { config = loadConfig(storyHome()); } catch (e) { if (e.code !== 'NO_CONFIG') throw e; }
  const tasks = allTasks(parseTaskMap(fs.readFileSync(files[1], 'utf8')));
  if (!tasks.length) { console.error(`No tasks found in ${files[1]}.`); return 2; }
  const r = verifyDoc(fs.readFileSync(files[0], 'utf8'), tasks, config);
  if (argv.includes('--json')) console.log(JSON.stringify(r, null, 2));
  else {
    r.failures.forEach(f => console.log(`FAIL ${f}`));
    r.warnings.forEach(w => console.log(`warn ${w}`));
    console.log(`${r.ok ? 'PASS' : 'FAIL'}: ${r.checked} tasks checked, ${r.failures.length} failures, ${r.warnings.length} warnings, ${r.openPoints} open points`);
  }
  return r.ok ? 0 : 1;
}

if (require.main === module) { try { process.exitCode = main(); } catch (e) { console.error(e.message); process.exitCode = 2; } }
else module.exports = { verifyDoc, openPoints, partsOf, headings, scan };
