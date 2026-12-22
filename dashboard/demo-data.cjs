'use strict';
/**
 * The demo's stories: an invented shop, "Tinfoil Teapot". No Jira, no real project, no real people. The dashboard's
 * --demo mode seeds a throwaway state folder from this file, and the tests use it too. SHOP-142's artifacts are the
 * worked example in docs/examples/refund-request, made in the format the planner writes.
 */
const fs = require('fs');
const path = require('path');
const { estimateDates } = require('../scripts/estimate-dates.cjs');

const EXAMPLE = path.join(__dirname, '..', 'docs', 'examples', 'refund-request');
const read = name => fs.readFileSync(path.join(EXAMPLE, name), 'utf8');
const DAY = 24 * 3600 * 1000;
const at = (days, hours = 0) => new Date(Date.now() - days * DAY - hours * 3600 * 1000).toISOString();
/** Local "yyyy/MM/dd HH:mm", the format state.json keeps lastCheck in. */
const stamp = ms => {
  const d = new Date(ms);
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
/** SHOP-142's dates are fixed, the same as on its example map. */
const estimate = (start, best, likely, worst) => {
  const e = estimateDates({ start, best, likely, worst });
  return { start: e.start, best: e.best, likely: e.likely, worst: e.worst };
};

const issue = (key, summary, status, statusCategory, days) => ({ key, summary, status, statusCategory, updated: at(days) });
const issues = [
  issue('SHOP-142', 'Request a refund for an order', 'In Progress', 'In Progress', 0.4),
  issue('SHOP-145', 'Save a delivery address at checkout', 'In Progress', 'In Progress', 0.03),
  issue('SHOP-147', 'Gift cards at checkout', 'In Progress', 'In Progress', 1.2),
  issue('SHOP-150', 'Compare two teapots side by side', 'To Do', 'To Do', 3),
  issue('SHOP-153', 'Loyalty points on every order', 'To Do', 'To Do', 5),
  issue('SHOP-155', 'Back-in-stock email alerts', 'Done', 'Done', 9),
];

const example = JSON.parse(read('open-questions.json'));
const map = slug => `/files/${slug}/task-map.html`;
const doc = slug => `/files/${slug}/models-doc.md`;
const buildPrompt = [{ label: 'The whole story', promptId: 'buildPrompt1' }];
const seen = ['SHOP-142', 'SHOP-145', 'SHOP-147', 'SHOP-155'];

const state = {
  lastCheck: stamp(Date.now() - 42 * 60000),
  seen,
  seenAt: { 'SHOP-142': at(3), 'SHOP-145': at(0, 0.7), 'SHOP-147': at(12), 'SHOP-155': at(30) },
  pending: ['SHOP-145'],
  requests: { 'SHOP-145': { kind: 'approval', at: at(0, 0.7), slug: 'shop-145' } }, // moved to In Progress: waits for Plan it
  planned: {
    'SHOP-142': { slug: 'shop-142', mapUrl: map('shop-142'), docUrl: doc('shop-142'), plannedOn: at(2), modules: buildPrompt,
      estimate: estimate(new Date(2027, 0, 4), 6, 9, 13) },
    'SHOP-147': { slug: 'shop-147', mapUrl: map('shop-147'), docUrl: doc('shop-147'), plannedOn: at(11), modules: buildPrompt,
      estimate: estimate(new Date(Date.now() - 8 * DAY), 5, 8, 11) },
    'SHOP-155': { slug: 'shop-155', mapUrl: map('shop-155'), docUrl: doc('shop-155'), plannedOn: at(29), modules: buildPrompt,
      estimate: estimate(new Date(Date.now() - 27 * DAY), 4, 6, 9) },
  },
  development: {
    'SHOP-147': { branch: 'feature/shop-147-gift-cards-at-checkout', worktree: null, previousBranch: 'main', stash: null,
      module: 'The whole story', promptId: 'buildPrompt1', startedOn: at(8) },
    'SHOP-155': { branch: 'feature/shop-155-back-in-stock-email-alerts', worktree: null, previousBranch: 'main', stash: null,
      module: 'The whole story', promptId: 'buildPrompt1', startedOn: at(27) },
  },
  urlStories: {
    'URL-1': { url: 'https://github.com/tinfoil-teapot/shop/issues/87', tool: 'GitHub issue', title: 'Show the delivery cost before checkout', addedAt: at(0, 5) },
  },
};

/** The other planned stories get a one-page stand-in for a map and a doc: only SHOP-142 has the full example. */
const shortMap = (key, title) => `<title>${key} ${title}: Task Map</title>
<style>body{font:16px/1.6 system-ui,sans-serif;max-width:640px;margin:64px auto;padding:0 24px}</style>
<h1>${title}</h1>
<p>The demo has one full example: open the task map of SHOP-142. This story is invented and has no map of its own.</p>
`;
const shortDoc = (key, title) => `# ${key} — Models by task title\n\n${title}. The demo has one full example: open the models doc of SHOP-142.\n`;

module.exports = {
  config: {
    projectName: 'Tinfoil Teapot',
    repo: '/work/tinfoil-teapot',
    baseBranch: 'main',
    jira: { site: 'tinfoil-teapot.example', projects: ['SHOP'], inProgressStatus: 'In Progress' },
    autoStart: { enabled: true, askFirst: true },
    confluence: { site: 'tinfoil-teapot.example', space: 'SHOP' },
  },
  state,
  issues,
  branches: ['main', 'feature/shop-147-gift-cards-at-checkout', 'origin/main', 'origin/feature/shop-147-gift-cards-at-checkout',
    'origin/feature/shop-155-back-in-stock-email-alerts'],
  currentBranch: 'feature/shop-147-gift-cards-at-checkout',
  questions: {
    'shop-142': example,
    'shop-147': { gatheredOn: at(11), sources: { map: { url: `${map('shop-147')}#confirm` }, doc: { url: doc('shop-147') } }, questions: [
      { id: 'Q1', from: 'map', text: 'Can a gift card pay for the delivery cost too? Ask: Product.', askOf: ['Product'], blocking: false, mapRef: null },
      { id: 'BE1', from: 'doc', text: 'Confirm that the balance is reserved when checkout starts, not when the order is paid.', askOf: ['Backend'], blocking: false, mapRef: null },
    ] },
  },
  progress: {
    'shop-147': ['Section A complete', 'Section B complete'],
    'shop-155': ['Section A complete', 'Section B complete', 'Whole story complete'],
  },
  files: {
    'shop-142': { 'task-map.html': read('task-map.html'), 'models-doc.md': read('models-doc.md') },
    'shop-147': { 'task-map.html': shortMap('SHOP-147', 'Gift cards at checkout'), 'models-doc.md': shortDoc('SHOP-147', 'Gift cards at checkout') },
    'shop-155': { 'task-map.html': shortMap('SHOP-155', 'Back-in-stock email alerts'), 'models-doc.md': shortDoc('SHOP-155', 'Back-in-stock email alerts') },
  },
  sampleUrl: 'https://ideas.teapot-club.example/gift-wrapping',
  sampleRead: {
    ok: true, kind: 'web', label: 'Web page', url: 'https://ideas.teapot-club.example/gift-wrapping', how: 'Sample page, built into the demo',
    title: 'Gift wrapping for an order',
    text: 'As a customer, I want to add gift wrapping to an order, so that it arrives ready to give.\n\n'
      + '1. The cart shows "Add gift wrapping" for 3 EUR per item.\n2. A gift note of up to 200 characters is printed on the card.\n'
      + '3. The packing list shows "Gift wrap" next to each wrapped item.\n4. Gift wrapping is refunded with the item it belongs to.',
  },
};
