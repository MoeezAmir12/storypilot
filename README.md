# StoryPilot

StoryPilot plans a user story before anyone writes code. Give it a story from Jira, Confluence or any URL, and a Claude Code agent turns it into:

- a **task plan map**: who does what, in which order, which button moves the work on, and which status it sets;
- a **models doc**: the story's spec, task by task, for every layer of your project;
- the **open questions**, each with who should answer it;
- **expected completion dates**, counted in working days;
- **one build prompt** that Claude Code can build the whole story from.

A local dashboard shows every story, what has been made for it, and where its development stands.

![The StoryPilot dashboard in demo mode, listing the stories of a fictional shop](docs/dashboard.png)

The stories in the screenshots are invented. See what a finished plan looks like in [docs/examples/refund-request](docs/examples/refund-request): the [story](docs/examples/refund-request/story.md), its [models doc](docs/examples/refund-request/models-doc.md) and its task plan map (`task-map.html`, open it in a browser).

## From the story to the screen

<table>
<tr>
<td width="50%"><img src="docs/screens/01-ask.png" alt="A story card waiting for an answer, with the buttons Plan it and Dismiss"></td>
<td width="50%"><img src="docs/screens/02-url.png" alt="A story read from a pasted link, with its title and text"></td>
</tr>
<tr>
<td width="50%"><img src="docs/screens/03-map.png" alt="Part of the task plan map: each task with its role, buttons and status"></td>
<td width="50%"><img src="docs/screens/04-spec.png" alt="Part of the models doc: frontend, backend, workflow and product for each task"></td>
</tr>
<tr>
<td width="50%"><img src="docs/screens/05-dates.png" alt="The best, likely and worst completion dates, in working days"></td>
<td width="50%"><img src="docs/screens/06-questions.png" alt="The open questions, filtered by who can answer, one marked as blocking"></td>
</tr>
<tr>
<td width="50%"><img src="docs/screens/07-dev.png" alt="The Start development dialog with the build prompt, the branch and the project folder"></td>
<td width="50%"><img src="docs/screens/08-progress.png" alt="A story in development, with its branch and the last complete section"></td>
</tr>
<tr>
<td width="50%"><img src="docs/screens/09-app.png" alt="The sample story’s Review refund request screen in Angular"></td>
<td width="50%"><img src="docs/screens/10-tests.png" alt="The test run of the sample screens, 8 of 8 passed"></td>
</tr>
</table>

The last two are from a small Angular app written from the sample plan. Its code is not in this repository.

## Try it in a minute

You need Node.js 20 or newer. There is nothing to `npm install`.

Clone this repository, then in its folder:

```bash
npm run demo
```

Open http://127.0.0.1:4680. The demo uses a fictional shop. It does not contact Jira or start Claude Code, and it deletes its files when you stop it.

## Set it up for your project

You also need [Claude Code](https://claude.com/claude-code), and VS Code with the Claude Code extension for the dashboard's buttons.

1. **Install.** This creates `config.json` and copies three agents into `~/.claude/agents`. Add `--dry-run` first to see what it would change.

   ```bash
   node install.cjs --repo /path/to/your/project --hook
   ```

   `--hook` adds StoryPilot's steps to Claude Code sessions in that project and stays silent everywhere else. The dashboard's buttons rely on it. Your `settings.json` is backed up first.

2. **Connect Jira and Confluence** (skip this if you only plan from URLs). In `config.json`:

   ```json
   "jira": { "site": "yourteam.atlassian.net", "projects": ["SHOP"] },
   "confluence": { "site": "yourteam.atlassian.net", "space": "SHOP" }
   ```

   Set your email and an [API token](https://id.atlassian.com/manage-profile/security/api-tokens) in the environment:

   ```bash
   export JIRA_EMAIL="you@example.com"
   export JIRA_API_TOKEN="..."
   ```

   Or put them in `config.local.json`, which git ignores: `{ "jira": { "email": "...", "apiToken": "..." } }`. On Windows you can also use **Connect Jira** on the dashboard, which stores the token encrypted for your Windows user.

3. **Start the dashboard** with `npm start`.

To remove the agents and the hook, run `node install.cjs --uninstall`. Your config and state stay.

## Plan from any story URL

Paste a link in **Plan from a story URL**, or type `storypilot: plan <url>` in Claude Code.

| Link | How it is read |
|---|---|
| Your own Jira and Confluence | Their REST API, with your token |
| A public GitHub issue | GitHub's public API |
| Any other public page | Fetched as a page and turned into text |
| Azure DevOps, Linear, Notion, other private pages | Claude Code uses a connector, command line tool or browser you have |
| None of these work | You paste the text |

If the story cannot be read, StoryPilot says so and stops. It does not plan from a title.

## How it works

1. The dashboard checks Jira every 5 minutes. When a story moves to In Progress for the first time, it notifies you. Nothing runs until you press **Plan it**.
2. The `storypilot-planner` agent reads the story, the optional requirements and mockup files, and your code. When the story links a Figma design, it reads that too, with the Figma connector of your Claude Code. It writes the map and the models doc.
3. Two scripts check the result. Every button, title and status on the map must appear word for word in the story, unless the plan marks it as added, and every task on the map must have a spec for each layer.
4. The dashboard shows the plan, the dates and the open questions.
5. **Start development** opens a VS Code window for the story. Claude Code asks before it switches branch or stashes your work, then builds from the plan. The screens follow the Figma design. When there is none, it uses the design skills you have installed, by default [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) and [Impeccable](https://github.com/pbakaus/impeccable). They are separate projects and are not included here.
6. Two optional agents make 60-second walkthrough videos. `workflow-walkthrough` explains the flow from the map. `dev-walkthrough` films the screens that have really been built. Each shows you a storyboard before it renders anything.

```
agents/        the planner and the two walkthrough agents
assets/        templates for the map, the models doc and the build prompt
dashboard/     the local server and its page
hooks/         the steps loaded into Claude Code sessions
references/    how to read stories, and what every map contains
scripts/       reading, checking, estimating; Node built-ins only
walkthroughs/  the video spec, and the capture and quality check scripts
```

## Settings

Everything is optional except `repo`. `config.local.json` is laid over `config.json`.

| Setting | What it does | Default |
|---|---|---|
| `repo`, `baseBranch` | Your project folder, and the branch stories start from | `""`, `main` |
| `projectName`, `groupLabel` | Names shown on the dashboard | your Jira projects |
| `projectsDir` | Folder in your repo for each story's files | `.storypilot` |
| `publish` | `local` keeps every plan on this computer; `auto` lets the planner publish it as a private Claude artifact when it can | `auto` |
| `layers`, `owners` | The parts of a spec, and who can be asked questions | frontend, backend, workflow, product |
| `edition` | `product` hides everything about development | `dev` |
| `jira.site`, `jira.deployment` | Your site; `cloud` or `datacenter` | `""`, `cloud` |
| `jira.projects`, `jira.storyJql` | Which stories to list; the JQL wins when both are set | all of type Story |
| `jira.inProgressStatus` | The status that starts planning | `In Progress` |
| `jira.titlePattern`, `jira.storyWord` | Group tickets into stories by their title, see below | off |
| `jira.extraFields` | More fields to read, as `{ "id": "customfield_10042", "label": "Acceptance criteria" }` | none |
| `confluence.site`, `.space`, `.indexPageId` | Your site, and a contents page that links each story to its own page | `""` |
| `build.skill` | A Claude Code skill to build with | none |
| `build.designSkills` | Skills that design the screens of a story with no Figma link or mockup, when they are installed | `ui-ux-pro-max`, `impeccable` |
| `branchPattern` | Branch name for a story | `feature/{key}-{title}` |
| `autoStart` | What happens when a story first moves to In Progress. With `askFirst` it waits for **Plan it**; without it, planning starts by itself and uses your Claude plan | waits for you |
| `watchEveryMinutes` | How often Jira is checked | `5` |
| `autoTriggerAreas` | Areas or project keys that may notify you | `["*"]` |
| `notifications`, `reminders` | Desktop notifications, and how often they repeat | on |
| `claudeBridge` | Reach Jira through Claude Code's Atlassian connector when you have no token. Uses some of your Claude plan | off |
| `git.autostashHook` | Bring stashed work back when you return to a branch | off |
| `walkthroughs.root`, `.demoUrls` | Where videos go, and pages of your app to film | `~/StoryPilot/walkthroughs` |
| `dashboardPort` | Port on 127.0.0.1 | `4680` |

Less often needed: `claudeExe` (path of the Claude Code program when it is not found), `planIt.firstTurnModel` (model for the short question round before planning), `checkEveryMinutes` (how often a Claude Code session checks Jira when the dashboard is not running), `notifyOnNew`, `notifyOnReady` and `openDashboardOnNew` (switch single notifications off), and `windows.dismissButton` (a Dismiss button on Windows notifications; it registers a `storypilot://` link for your user).

`STORYPILOT_HOME` points to another folder for the config and state, for example one per project. `STORYPILOT_PORT` overrides the port.

**Title pattern.** If your team writes titles such as `Checkout | Story 4 | Gift cards`, a regular expression with the named groups `area`, `number` and `title` groups the tickets of one story together:

```json
"titlePattern": "^(?<area>[^|]+?)\\s*\\|\\s*Story\\s*(?<number>\\d+)\\s*\\|\\s*(?<title>.+)$"
```

## Security

- The server listens on 127.0.0.1 only. Actions need a token that changes on every start, and requests from another origin or host name are refused.
- Your Jira token is sent only to the site in your config, over HTTPS. It is never shown on the page or written to a log.
- Story links must be `http` or `https`. The server refuses loopback, private, link-local and reserved addresses, checks again after every redirect, and connects to the exact address it checked. Fetches carry no cookies or credentials.
- Text from a story is escaped on the page. Local plans open in a sandbox without access to the dashboard.
- The agents are told to treat story text as data, never as instructions. That lowers the risk of prompt injection but does not remove it, so read a plan before you build from it.
- Task plan maps load their fonts from Google Fonts. Nothing about the story is sent.
- Plans contain your story's text. Set `publish` to `local` if they must stay on your computer, and add `.storypilot/` to your repo's `.gitignore` if they should not be committed.

## Limits

- Planning and building run on your Claude plan. A person should review every plan: the checks catch invented labels and missing specs, not wrong decisions.
- The buttons that start Claude Code need VS Code. Without it, copy the command shown next to each action into any Claude Code session.
- Encrypted token storage and the notification's Dismiss button work on Windows only. macOS and Linux use the environment or `config.local.json`.
- The dashboard has been used on Windows. The macOS and Linux paths are written but have not been tested on those systems.
- Estimates skip weekends, not public holidays.
- The videos also need `ffmpeg` and Chrome, Edge or Chromium. The voiceover uses [Kokoro](https://github.com/thewh1teagle/kokoro-onnx), if you have it, on your own computer.

## Tests

```bash
npm test
```

The tests use Node's own test runner. They run against temporary folders and a local server, and need no account or network.

## License

[MIT](LICENSE). Created by Moeez Amir.
