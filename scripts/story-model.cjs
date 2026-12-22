'use strict';
/**
 * How StoryPilot names things, from config.json: which Jira tickets are stories, how tickets group into one story,
 * the story's label and slug (its folder name), and the branch a story is developed on. Shared by the dashboard,
 * auto-finish.cjs, confluence-index.cjs and the tests.
 *
 * By default every ticket the story JQL returns is its own story: SHOP-142 has the label "SHOP-142" and the slug
 * "shop-142". A team whose ticket titles carry a story number can set config jira.titlePattern, a regular expression
 * with the named groups area, number and title; then tickets with the same area and number are one story (a story and
 * its sub-tickets, say), labelled "<area> <storyWord> <nn>". Stories planned from a pasted URL have keys URL-1, URL-2, …
 */

const KEY_RE = /^[A-Z][A-Z0-9_]{0,19}-\d{1,7}$/;
const URL_KEY_RE = /^URL-\d{1,6}$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
// A branch name git accepts, kept simple: letters, digits, . _ / -, no "..", "//", "@{", no leading or trailing / or .
const BRANCH_RE = /^(?!.*\.\.)(?!.*\/\/)(?!.*@\{)(?![/.-])(?!.*[/.]$)(?!.*\.lock$)[A-Za-z0-9._/-]{1,150}$/;

const pad2 = n => String(n).padStart(2, '0');
const slugPart = s => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const projectOf = key => String(key || '').split('-')[0];
const numberOf = key => Number(String(key || '').split('-').pop()) || 0;

function titleRegex(config) {
  const p = config && config.jira && config.jira.titlePattern;
  if (!p) return null;
  try { return new RegExp(p, 'i'); } catch { return null; }
}

/**
 * One ticket (or URL story) → its story, or null when the ticket is not a story (a title pattern is set and the
 * ticket's summary does not match it).
 * Returns { id, area, number, title, badge, label, slug, grouped }.
 */
function storyInfo(issue, config = {}) {
  const key = String(issue && issue.key || '');
  const summary = String(issue && issue.summary || '');
  if ((issue && issue.source === 'url') || URL_KEY_RE.test(key)) {
    const n = numberOf(key);
    return { id: key.toLowerCase(), area: 'From a story URL', number: n, title: summary || (issue && issue.url) || key,
      badge: key, label: key, slug: `url-${n}`, grouped: false };
  }
  const re = titleRegex(config);
  if (re) {
    const m = re.exec(summary);
    if (!m || !m.groups || m.groups.number == null || !/^\d+$/.test(String(m.groups.number).trim())) return null;
    const area = String(m.groups.area || '').trim() || projectOf(key);
    const number = Number(m.groups.number);
    const title = String(m.groups.title || '').trim() || summary;
    const word = (config.jira && config.jira.storyWord) || 'Story';
    return { id: `${slugPart(area)}-${number}`, area, number, title, badge: `${word} ${pad2(number)}`,
      label: `${area} ${word} ${pad2(number)}`, slug: `${slugPart(area)}-${slugPart(word)}${pad2(number)}`, grouped: true };
  }
  return { id: key.toLowerCase(), area: projectOf(key), number: numberOf(key), title: summary, badge: key, label: key,
    slug: key.toLowerCase(), grouped: false };
}

/** The story's own ticket among its tickets: not a sub-ticket whose title starts with "Module", "Part" or "Sub-task". */
function mainTicket(issues, config = {}) {
  const re = titleRegex(config);
  const titleOf = i => { const m = re && re.exec(i.summary || ''); return (m && m.groups && m.groups.title) || i.summary || ''; };
  return issues.find(i => !/^(module|part|sub-?task)\b/i.test(String(titleOf(i)).trim())) || issues[0];
}

const STOP_TAIL = new Set(['and', 'the', 'of', 'to', 'for', 'by', 'a', 'an', 'in', 'on', 'with']);
/** Up to six words of a title as a branch-safe slug. */
function branchSlug(text) {
  const words = slugPart(text).split('-').filter(Boolean).slice(0, 6);
  while (words.length > 1 && STOP_TAIL.has(words[words.length - 1])) words.pop();
  return words.join('-') || 'story';
}

/** The branch Start development suggests: config.branchPattern ("feature/{key}-{title}" by default). */
function suggestedBranch(key, title, config = {}) {
  const pattern = config.branchPattern || 'feature/{key}-{title}';
  return pattern.replace(/\{key\}/g, String(key).toLowerCase()).replace(/\{KEY\}/g, String(key)).replace(/\{title\}/g, branchSlug(title));
}

/** A regular expression that matches the branches of a story's tickets (local or origin/), by key anywhere in the name. */
function branchMatcher(keys) {
  const alt = keys.filter(k => KEY_RE.test(k)).map(k => k.toLowerCase()).join('|');
  return alt ? new RegExp(`(^|/)(${alt})([-_/.]|$)`, 'i') : /$^/;
}

module.exports = { KEY_RE, URL_KEY_RE, SLUG_RE, BRANCH_RE, pad2, slugPart, projectOf, storyInfo, mainTicket, branchSlug,
  suggestedBranch, branchMatcher, titleRegex };
