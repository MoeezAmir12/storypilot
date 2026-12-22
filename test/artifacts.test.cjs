'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { estimateDates, addWorkingDays } = require('../scripts/estimate-dates.cjs');
const { verifyMap } = require('../scripts/verify-map.cjs');
const { verifyDoc } = require('../scripts/verify-models-doc.cjs');
const { parseTaskMap, allTasks } = require('../scripts/task-map-parser.cjs');
const { gather } = require('../scripts/open-questions.cjs');
const { recordPlanned, recordStatus } = require('../scripts/auto-finish.cjs');
const { DEFAULTS } = require('../scripts/config.cjs');

const example = name => fs.readFileSync(path.join(__dirname, '..', 'docs', 'examples', 'refund-request', name), 'utf8');
const map = example('task-map.html'), doc = example('models-doc.md'), story = example('story.md');
const tasks = allTasks(parseTaskMap(map));

test('estimate dates count working days from the start, day 1', () => {
  const e = estimateDates({ start: new Date(2027, 0, 1), best: 1, likely: 2, worst: 6 }); // a Friday
  assert.deepEqual([e.start, e.best.by, e.likely.by, e.worst.by], ['2027-01-01', '2027-01-01', '2027-01-04', '2027-01-08']);
  assert.equal(estimateDates({ start: new Date(2027, 0, 2), best: 1, likely: 1, worst: 1 }).start, '2027-01-04', 'a Saturday starts on Monday');
  assert.equal(addWorkingDays(new Date(2027, 1, 26), 2).getDate(), 1, 'over a month end');
  for (const bad of [0, 1.5, NaN, undefined]) assert.throws(() => estimateDates({ best: bad, likely: 2, worst: 3 }), /whole number/);
});

test('the example map passes its check against the story', () => {
  const r = verifyMap(map, [story]);
  assert.deepEqual(r.results.filter(x => x.status === 'fail'), []);
  assert.equal(tasks.length, 7);
});

test('the map check catches an invented label, a leftover placeholder and a missing build prompt', () => {
  const failing = html => verifyMap(html, [story]).results.filter(x => x.status === 'fail').map(x => x.check);
  assert.deepEqual(failing(map.replace('>Approve<', '>Accept refund<')), ['button']);
  assert.deepEqual(failing(map.replace('<h2>Support decides</h2>', '<h2>{{Section name}}</h2>')), ['placeholders']);
  assert.deepEqual(failing(map.replace('id="buildPrompt1"', 'id="other"')), ['build prompt']);
});

test('the example models doc covers every task, and the check catches one that does not', () => {
  const options = { layers: DEFAULTS.layers, owners: DEFAULTS.owners };
  const fails = md => verifyDoc(md, tasks, options).failures;
  assert.deepEqual(fails(doc), []);
  assert.notEqual(fails(doc.replace('### C3 Retry refund', '### C3 Try again')).length, 0);
  assert.notEqual(fails(doc.replace('**Workflow.** Runs C2 again.', 'Runs C2 again.')).length, 0);
});

test('open questions are gathered with who to ask', () => {
  const r = gather({ html: map, md: doc, key: 'SHOP-142', slug: 'shop-142', blocking: [2] });
  assert.equal(r.questions.length, 9);
  assert.deepEqual(r.questions.find(q => q.id === 'Q4').askOf, ['Product', 'Workflow']);
  assert.equal(r.questions.find(q => q.id === 'Q2').blocking, true);
  assert.equal(r.questions.find(q => q.id === 'BE1').mapRef, 3);
});

test('a finished plan is recorded, keeping everything else in the state file', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const stateFile = path.join(dir, 'state.json');
  const read = () => JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  fs.writeFileSync(stateFile, JSON.stringify({ lastCheck: 'x', pending: ['SHOP-142', 'SHOP-1'], requests: { 'SHOP-142': { kind: 'plan' } } }));
  fs.writeFileSync(path.join(dir, 'task-map.html'), map);
  fs.writeFileSync(path.join(dir, 'models-doc.md'), doc);
  fs.writeFileSync(path.join(dir, 'planned.json'), JSON.stringify({ mapUrl: 'javascript:alert(1)', docUrl: 'https://claude.ai/artifact/abc',
    modules: [{ label: 'The whole story', promptId: 'buildPrompt1' }], estimate: estimateDates({ start: new Date(2027, 0, 4), best: 6, likely: 9, worst: 13 }) }));
  recordPlanned({ stateFile, folder: dir, key: 'SHOP-142', slug: 'shop-142' });
  const s = read();
  assert.deepEqual([s.lastCheck, s.pending, s.requests], ['x', ['SHOP-1'], {}]);
  assert.equal(s.planned['SHOP-142'].mapUrl, '/files/shop-142/task-map.html', 'a link that is not an artifact becomes the local file');
  assert.equal(s.planned['SHOP-142'].docUrl, 'https://claude.ai/artifact/abc');
  assert.deepEqual(s.planned['SHOP-142'].estimate.likely, { days: 9, by: '2027-01-14' });
  recordStatus({ stateFile, key: 'SHOP-1', status: 'needs-inputs', note: 'The issue is\nempty' });
  assert.equal(read().requests['SHOP-1'].note, 'The issue is empty');
  assert.throws(() => recordPlanned({ stateFile, folder: dir, key: 'SHOP-142', slug: '../x' }), /--slug/);
});
