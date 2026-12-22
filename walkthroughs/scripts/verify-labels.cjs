#!/usr/bin/env node
// Checks that every on-screen label appears verbatim in the source.
//
// Usage:
//   node verify-labels.cjs <labels> <source> [<source> ...] [--ignore-case] [--json <out.json>]
//
// <labels>  plan.md (every ```labels fenced block, one label per line, "#" lines ignored), or a .json file
//           (the video project's config) with a "labels" array of strings or { "text": "..." } objects.
// <source>  an .html/.htm file (scripts and styles dropped, tags stripped, entities decoded), a .txt/.md file,
//           a .json file (every string value), or a folder (every .txt, .html, .htm and .json file in it).
//
// Matching is exact after the same normalisation on both sides: entities decoded, non-breaking spaces and
// runs of whitespace become one space, curly quotes become straight quotes. Case counts unless --ignore-case.
// Exit 0: every label found. Exit 1: misses (listed). Exit 2: usage error or no labels.

'use strict';
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2);
const flag = name => args.includes(`--${name}`);
const option = name => {
  const i = args.indexOf(`--${name}`);
  return i > -1 ? args[i + 1] : undefined;
};
const positional = args.filter((arg, i) => !arg.startsWith('--') && !(i > 0 && args[i - 1] === '--json'));
if (positional.length < 2) {
  console.error('Usage: node verify-labels.cjs <plan.md | config.json> <source> [<source> ...] [--ignore-case] [--json out.json]');
  process.exit(2);
}
const ignoreCase = flag('ignore-case');
const [labelsPath, ...sourcePaths] = positional;

const NAMED = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: "'", lsquo: "'", rdquo: '"', ldquo: '"',
  mdash: '—', ndash: '–', middot: '·', hellip: '…', rarr: '→', larr: '←', bull: '•', times: '×', copy: '©',
};
function decodeEntities(text) {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&([a-z]+);/gi, (match, name) => NAMED[name.toLowerCase()] ?? match);
}
function normalise(text) {
  let value = decodeEntities(String(text))
    .replace(/[   ]/g, ' ')
    .replace(/[‘’‛]/g, "'")
    .replace(/[“”‟]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
  return ignoreCase ? value.toLowerCase() : value;
}
function htmlToText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|tr|td|th|h\d|div|pre|section|button|span|a|label|dt|dd|code)>/gi, ' $&')
    .replace(/<[^>]+>/g, ' ');
}
function jsonStrings(value, out = []) {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) value.forEach(item => jsonStrings(item, out));
  else if (value && typeof value === 'object') Object.values(value).forEach(item => jsonStrings(item, out));
  return out;
}
function readSource(file) {
  const stat = fs.statSync(file);
  if (stat.isDirectory()) {
    return fs.readdirSync(file)
      .filter(name => /\.(txt|html?|json)$/i.test(name))
      .map(name => readSource(path.join(file, name)))
      .join('\n');
  }
  const raw = fs.readFileSync(file, 'utf8');
  if (/\.html?$/i.test(file)) return htmlToText(raw);
  if (/\.json$/i.test(file)) return jsonStrings(JSON.parse(raw)).join('\n');
  return raw;
}
function readLabels(file) {
  const raw = fs.readFileSync(file, 'utf8');
  if (/\.json$/i.test(file)) {
    const config = JSON.parse(raw);
    const list = Array.isArray(config) ? config : config.labels;
    if (!Array.isArray(list)) throw new Error(`${file} has no "labels" array`);
    return list.map(item => (typeof item === 'string' ? item : item?.text)).filter(Boolean);
  }
  const labels = [];
  for (const block of raw.matchAll(/```labels\s*\n([\s\S]*?)```/g)) {
    for (const line of block[1].split(/\r?\n/)) {
      const text = line.trim();
      if (text && !text.startsWith('#')) labels.push(text);
    }
  }
  return labels;
}

let labels;
try {
  labels = readLabels(labelsPath);
} catch (error) {
  console.error(`Cannot read labels: ${error.message}`);
  process.exit(2);
}
if (!labels.length) {
  console.error(`No labels found in ${labelsPath}`);
  process.exit(2);
}
const source = normalise(sourcePaths.map(readSource).join('\n'));
const results = labels.map(label => ({ label, found: source.includes(normalise(label)) }));
const misses = results.filter(result => !result.found);

const report = { labels: labels.length, found: labels.length - misses.length, misses: misses.map(m => m.label), sources: sourcePaths };
const out = option('json');
if (out) fs.writeFileSync(out, JSON.stringify(report, null, 2));

if (misses.length) {
  console.log(`FAIL  ${misses.length} of ${labels.length} labels are not in the source:`);
  misses.forEach(miss => console.log(`  - ${miss.label}`));
  process.exit(1);
}
console.log(`PASS  all ${labels.length} labels appear verbatim in the source`);
