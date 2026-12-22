# Models doc: outline

The models doc is the story's spec for every layer of the project. The build follows it, and each team reads its own
part. `docs/examples/refund-request/models-doc.md` shows a complete one.

Rules:

- It covers the WHOLE story: every task on the map, in the map's order, one part each.
- Titles, statuses and labels are the map's, word for word. What neither the map nor the sources say is an open point, never a guess.
- Every task has one bold part per layer in `config.layers`, by its label. A layer with nothing to do says so in one line.
- Every open point sits under the owner who answers it (`config.owners`).
- `node scripts/verify-models-doc.cjs <models-doc.md> <task-map.html>` fails on a missing task, a title that differs, a missing layer part, or an open point without an owner.

Everything below the line is the skeleton.

---

# {{KEY}} — Models by task title

{{One paragraph: the story, what this document binds, and which document wins when the map differs. Names the story does
not give are marked *(proposed)*.}}

## At a glance

| Task | Title | Role | {{one column per layer}} |
|---|---|---|---|
| {{A1}} | {{title}} | {{role}} | {{the main thing this layer builds}} |

## Keys every task shares

```js
{{record}}: {
  {{key}}: {{example}},   // {{who writes it, when}}
}
```

## {{A}}. {{Section name}}

### {{A1}} {{Task title, exactly as on the map}}

**{{Layer 1}}.** {{The screen, its fields with their rules, its buttons and what each sends, its empty, loading and error states.}}

```js
{{record}}.{{key}}: {{example}},   // {{criterion, required, limits}}
```

**{{Layer 2}}.** {{The endpoints, the checks it repeats, the statuses it sets, what it refuses and how.}}

**{{Layer 3}}.** {{What starts, what waits, where each branch goes, timers and messages.}}

**{{Layer 4}}.** {{What the user sees and decides, in plain words, and the rule behind it.}}

## Open points

### {{Owner label}}

- {{One question that stands alone, naming the task or criterion, and "(question n)" when it is on the map's list too.}}
