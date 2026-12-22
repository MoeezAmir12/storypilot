'use strict';
/**
 * Reads the tasks out of a task plan map (assets/task-map-template.html):
 * { sections: [{ code, title, tasks: [{ code, title, inStory }] }] }.
 */
const { decodeEntities } = require('./story-url.cjs');

const plain = html => decodeEntities(String(html || '').replace(/<!--[\s\S]*?-->/g, '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ''))
  .replace(/\s+/g, ' ').trim();

function parseTaskMap(html) {
  const body = String(html || '').replace(/<!--[\s\S]*?-->/g, '');
  const sections = [];
  for (const part of body.split(/<section\b/i).slice(1)) {
    const inner = part.split(/<\/section>/i)[0];
    const code = plain((/<span class="stage-code">([\s\S]*?)<\/span>/.exec(inner) || [])[1]);
    const tasks = [];
    for (const step of inner.split(/<span class="step-code">/).slice(1)) {
      const id = plain(step.split('</span>')[0]);
      const raw = (/<p class="step-task">([\s\S]*?)<\/p>/.exec(step) || [])[1];
      if (!/^[A-Z]{1,2}\d{1,2}$/.test(id) || raw == null) continue;
      tasks.push({ code: id, title: plain(raw.replace(/<span class="flag[^"]*">[\s\S]*?<\/span>/g, '')), inStory: /class="flag story"/.test(raw) });
    }
    if (tasks.length) sections.push({ code, title: plain((/<h2[^>]*>([\s\S]*?)<\/h2>/.exec(inner) || [])[1]), tasks });
  }
  return { sections };
}

const allTasks = map => (map.sections || []).flatMap(s => (s.tasks || []).map(t => ({ ...t, section: s.code })));

module.exports = { parseTaskMap, allTasks, plain };
