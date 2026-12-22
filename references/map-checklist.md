# Task plan map: checklist

Every map has each item below, in this order. Build it from `assets/task-map-template.html`; see
`docs/examples/refund-request/task-map.html` for the depth. Leave a section out only when the story has nothing for it.

## Page

- [ ] `<title>`: "<KEY> <Story title>: Task Map". Eyebrow, h1 (the story's title, word for word), a standfirst that tells the flow in one paragraph.
- [ ] Facts row: sections, tasks, titles from the story, roles, screens or components (new, extended, reused), layers touched, criteria traced, open questions, the estimate and the likely completion date.
- [ ] Timeline: best, likely and worst case with a 30% buffer, each in working days and as a date from `scripts/estimate-dates.cjs`. Say who builds it, and that holidays and leave are not counted.
- [ ] Table of contents and legend.

## Task sections, one per stage of the story, in the order work reaches people

- [ ] Every separate piece of work by one role is its own task. A step the system does alone is a task too when it can fail or needs building.
- [ ] Each task: its id (A1, A2, B1 …), title (flag "in story" when the story names it), role, what it opens or calls, the criteria it covers.
- [ ] Button rows: UI and System. An empty row says "none" with the reason. The button that moves the task on is marked primary.
- [ ] What happens next, for every button that branches.
- [ ] A Model block per section: each field with an example value and where it comes from.

## Contract

- [ ] The main record and who writes each of its top-level keys.
- [ ] Endpoints or events: which task calls each, when, what it returns, exists or new.
- [ ] Every status the story names, with the task and button that sets it.
- [ ] Timers, emails and notifications, with their text word for word.

## Registers

- [ ] Rules the screens and the backend enforce, with their source.
- [ ] Coverage: every acceptance criterion maps to a task. One that maps to none is an open question.
- [ ] Existing code the story reuses or extends, with its path in the repo.
- [ ] Roles and permissions.
- [ ] To confirm (`id="confirm"`): one numbered list. Each item stands alone: what is unclear, the criterion or task, the map's choice in the meantime, and "Ask: <owner>" with an owner from `config.owners`.

## Build prompt (`id="prompt"`)

- [ ] ONE prompt for the whole story, whatever its size, in `<pre class="model prompt" id="buildPrompt1">` with a copy button. It goes section by section and logs each one in PROGRESS.md, so a long story continues in a second session.
- [ ] It names the models doc first, then the map.
- [ ] For a story with screens: the Figma frames, each with its task, or the design skills when the story has no design.

## Fine print

- [ ] The sources, with their dates, and how the labels were checked.

## Default decisions, when the story is silent

- Titles: a verb and its object, in the story's own words ("Review refund request"). Mark them as not in the story.
- A button the story implies but never names is marked "added" and listed under "To confirm".
- A decision is stored with who made it and when. The first decision wins; a second one gets an error.
- A rejection needs a reason when somebody outside the team sees it.
- A call that moves money or sends a message is safe to repeat.
- Names the story does not give (endpoints, fields, events) follow the repo's style, are marked "proposed", and become an open question for the layer that owns them.
