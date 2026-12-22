# Build prompt: template

Fill every {{…}} from the map, keep the structure, and drop a line that does not apply. HTML-escape the result inside
`<pre class="model prompt" id="buildPrompt1">` in the map. One prompt builds the whole story, whatever its size. When
`config.build.skill` is set, Start development passes the prompt to that skill; do not name a skill in the prompt.

---

Build the whole story {{KEY}}, {{story title}}, from its task plan map and its models doc.

Read these first, completely:
1. The models doc ({{link or path}}). It is binding: every field, rule, status and endpoint name comes from it.
2. The task plan map ({{link or path}}): who does what, in which order, and the exact button labels.
3. {{projectsDir}}/{{slug}}/PROGRESS.md when it exists: continue from the first section that is not complete.
{{4. The requirements ({{path}}) and the mockup ({{path}}), for the wording and the layout.}}

Rules:
- Follow this repository's own conventions: its CLAUDE.md, its folder layout, its tests. Reuse what is there before adding anything.
- Copy every label, title, status and message word for word. Never invent one.
- Names marked (proposed) are used as they are, and listed in PROGRESS.md as still to confirm.
- The map lists {{n}} open questions. Where one touches your code, build the map's choice and leave a comment "TODO({{KEY}} Q<n>)".
- When the code cannot follow the models doc, write the difference and the reason under "Differences from the models doc" in PROGRESS.md. Never settle one silently.
- Ask before you add a package, delete a file, change a shared component the map does not mark "extend", commit, push or switch branch.

Start from what exists:
- {{path}}: {{what to reuse or extend, and how}}

Build in this order. After each section run its checks, then write "## Section <letter> complete" in PROGRESS.md:
0. {{Shared groundwork: types, statuses, routes, permissions, sample data.}}
{{A}}. {{Section name}}: {{A1 title, A2 title}}.
If you are running out of room, stop at the end of a section and say which one comes next.

For each task: the screen, its validation, its calls, its status changes, its empty and error states, and tests for the rules in the map's Rules table.

Finish by running {{the repo's type check, lint, test and build commands}}. Report what was built, what was tested, and what is still open. Say plainly what failed or was skipped.
