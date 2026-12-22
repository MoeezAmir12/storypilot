'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const SM = require('../scripts/story-model.cjs');
const { buildIndex } = require('../scripts/confluence-index.cjs');

const PATTERN = '^(?<area>[^|]+?)\\s*\\|\\s*Story\\s*(?<number>\\d+)\\s*\\|\\s*(?<title>.+)$';
const grouped = { jira: { titlePattern: PATTERN, storyWord: 'Story' } };

test('without a title pattern every ticket is its own story', () => {
  assert.deepEqual(SM.storyInfo({ key: 'SHOP-142', summary: 'Request a refund' }), {
    id: 'shop-142', area: 'SHOP', number: 142, title: 'Request a refund', badge: 'SHOP-142', label: 'SHOP-142', slug: 'shop-142', grouped: false });
});

test('a title pattern groups tickets into one story by area and number', () => {
  const main = { key: 'SHOP-7', summary: 'Checkout | Story 4 | Gift cards' }, sub = { key: 'SHOP-9', summary: 'Checkout | Story 04 | Part 2: refunds' };
  const a = SM.storyInfo(main, grouped), b = SM.storyInfo(sub, grouped);
  assert.equal(a.label, 'Checkout Story 04');
  assert.equal(a.slug, 'checkout-story04');
  assert.equal(a.title, 'Gift cards');
  assert.equal(a.id, b.id);
  assert.equal(SM.mainTicket([sub, main], grouped), main);
  assert.equal(SM.storyInfo({ key: 'SHOP-10', summary: 'Upgrade the build server' }, grouped), null, 'not a story: the title does not match');
});

test('a story planned from a URL has its own key, label and slug, with or without a pattern', () => {
  for (const config of [{}, grouped]) {
    const s = SM.storyInfo({ key: 'URL-3', source: 'url', summary: 'Dark mode', url: 'https://example.com/3' }, config);
    assert.deepEqual([s.label, s.slug, s.title, s.area], ['URL-3', 'url-3', 'Dark mode', 'From a story URL']);
  }
});

test('the suggested branch follows config.branchPattern and is one git accepts', () => {
  assert.equal(SM.suggestedBranch('SHOP-142', 'Request a refund for an order'), 'feature/shop-142-request-a-refund-for-an-order');
  assert.equal(SM.suggestedBranch('SHOP-142', 'Refunds: "fast" & easy', { branchPattern: '{KEY}/{title}' }), 'SHOP-142/refunds-fast-and-easy');
  assert.match(SM.suggestedBranch('SHOP-1', 'ß — ü'), SM.BRANCH_RE);
  for (const bad of ['../x', 'a..b', '-x', 'x.lock', 'a b', 'x;rm', '/x', 'x/']) assert.doesNotMatch(bad, SM.BRANCH_RE);
});

test('branches are matched by the whole key', () => {
  const m = SM.branchMatcher(['SHOP-14']);
  assert.equal(m.test('feature/shop-14-refunds'), true);
  assert.equal(m.test('feature/shop-142-refunds'), false);
  assert.equal(SM.branchMatcher([]).test('anything'), false);
});

test('a table of contents page gives each story its own page', () => {
  const md = '| Story | Page |\n|---|---|\n| SHOP-142: Request a refund | [open](https://shop.atlassian.net/wiki/spaces/S/pages/11/Refund?atlOrigin=abc) |\n';
  const fromMd = buildIndex(md);
  assert.equal(fromMd.byKey['SHOP-142'].url, 'https://shop.atlassian.net/wiki/spaces/S/pages/11/Refund');
  assert.equal(fromMd.byTitle['request a refund'].id, '11');
  const html = '<table><tr><td>Checkout | Story 4 | Gift cards</td><td><a href="https://shop.atlassian.net/wiki/spaces/S/folder/22">x</a></td></tr></table>';
  assert.equal(buildIndex(html, grouped).byStory['checkout-4'].kind, 'folder');
});
