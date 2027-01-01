# AISoftwareFactory

AISoftwareFactory (`aisf`) is a local web app that turns GitHub issues into pull requests by running Claude Code agents through a fixed pipeline. It watches the issues of the repositories you register, starts an agent session for each ticket that is due, and stops at defined points where a human has to decide. The human writes ideas, answers questions and reviews pull requests; the agents do the writing in between.

It is a single-user tool that runs on your own machine, against your own checkouts, with your own `gh` and `claude` logins.

## How a ticket moves

The ticket's state lives on GitHub as labels (`status: plan`, `status: ready`, `status: in-review`, …). The app reads them every 30 seconds and picks the stage from the ticket's status and type. Each stage is one skill of the `aisf` Claude Code plugin in [`packages/plugin`](packages/plugin).

```mermaid
flowchart LR
  idea([Issue: idea]) -->|create| plan[status: plan]
  plan -->|plan| ready[status: ready<br/>one leaf per PR]
  ready -->|implement| review[status: in-review<br/>PR open]
  review -->|review comments,<br/>conflict| ready2[rework run]
  ready2 --> review
  review -->|human sets approved| merged([rebase-merged,<br/>issue closed])
```

| Stage       | Skill                    | What the agent does                                                                |
| ----------- | ------------------------ | ---------------------------------------------------------------------------------- |
| `create`    | `/aisf:create-ticket`    | Interviews the human on what and why, writes the ticket                            |
| `design`    | `/aisf:design`           | For `type: ui` ideas: draws design boards and revises them until the human accepts |
| `plan`      | `/aisf:plan-ticket`      | Writes a technical plan and one spec per sub-issue                                 |
| `spike`     | `/aisf:spike`            | Answers a research question with throwaway code                                    |
| `implement` | `/aisf:implement-ticket` | Builds one ready leaf test-first, runs a review agent, verifies, opens the PR      |
| `onboard`   | `/aisf:onboard-project`  | Writes the project-specific skills a repository needs before agents may work       |

Bug, UI and skill tickets use their own variants of these skills (for example `/aisf:implement-bug-ticket`). The mapping is in [`run-stage-for.ts`](packages/app/src/modules/agent-runs/business/domain/functions/run-stage-for.ts) and [`skill-for.ts`](packages/app/src/modules/agent-runs/business/domain/functions/skill-for.ts).

What the app does around the agent:

- **Isolated worktrees.** Every implementation run gets its own git worktree and branch (`aisf/<number>-<slug>`) under `~/.aisf/worktrees/`, created from the default branch of the registered checkout. Your working copy is not touched.
- **Human checkpoints.** An agent can pause its run with the `aisf_checkpoint` tool, or show an HTML page with `aisf_show_artifact`, and wait. The ticket gets the `waiting` label, the question appears in the app, and the answer resumes the same session. A plain idea never starts by itself: a human starts it.
- **Permission hooks.** Sessions run in Claude Code's `auto` permission mode. A tool call that the mode denies is not dropped: a hook turns it into a question for the human. On "allow", exactly that call is pre-approved once and the session resumes ([`create-permission-hooks.ts`](packages/app/src/modules/agent-runs/infrastructure/session/create-permission-hooks.ts)).
- **Giving up in the open.** `aisf_escalate` ends a run and labels the ticket `stuck` with the reason. `aisf_park` returns a ticket to `ready` behind a blocking ticket.
- **Usage limits.** When a session is refused because the subscription's 5-hour or 7-day window is used up, the run is paused, no new runs start, and the paused runs continue in their own session and worktree after the reset time.
- **Findings.** A bug or gap the agent notices outside its ticket's scope is stored with `aisf_report_finding` instead of being fixed on the side. The human turns each finding into a ticket or dismisses it.
- **Review and merge.** A review comment on the PR triggers a rework run. The app rebase-merges a PR once the human has put the `approved` label on it and its checks pass. A per-project "vibe mode" merges without the label when checks are not failing; it is off by default.
- **Restart recovery.** A run cut off by a restart of the app is ended on the next start and its ticket is labelled `stuck`, so it is not silently lost.

## Architecture

An npm workspaces monorepo with three packages:

| Package                              | What it is                                                                                                                                                                                     |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`packages/app`](packages/app)       | The server. Node 22, TypeScript, [Hono](https://hono.dev), SQLite through `node:sqlite`, the Claude Agent SDK for sessions, zod for every API schema. GitHub through GraphQL and the `gh` CLI. |
| [`packages/ui`](packages/ui)         | The browser app. React 19 and Vite. It imports the server's zod schemas, and nothing else, from `@aisf/app`.                                                                                   |
| [`packages/plugin`](packages/plugin) | The `aisf` Claude Code plugin: the stage skills, shared skills (`tdd`, `commit`, `pr`, `github-issue`, …) and the `review-code` agent. Markdown, plus a few tested scripts.                    |

The server is a modular monolith. [`composition-root.ts`](packages/app/src/composition-root.ts) is the one place where modules are wired together:

| Module       | Responsibility                                                                               |
| ------------ | -------------------------------------------------------------------------------------------- |
| `projects`   | Registered repositories, their labels on GitHub, pause and vibe-mode switches                |
| `tickets`    | Polls GitHub, derives ticket status from labels, builds the board, writes status changes     |
| `scheduler`  | Decides on every poll which runs to continue, start or merge                                 |
| `agent-runs` | Worktrees, Claude Agent SDK sessions, permission hooks, the live session stream, run records |
| `artifacts`  | HTML pages an agent shows to the human, and the answers that come back                       |
| `findings`   | The findings store                                                                           |
| `usage`      | Subscription usage windows and the pause that follows a refusal                              |
| `skills`     | Start-up checks: mirrors the plugin, runs a smoke probe, checks a project's skill contract   |
| `live`       | Server-sent events to the browser                                                            |

Each module has three layers, `presentation` (ways in), `business` (rules and the interfaces it needs) and `infrastructure` (ways out), with constructor injection and no container. A module reaches another module only through that module's `index.ts`, behind a port and an adapter of its own. These rules are not conventions: [`.dependency-cruiser.cjs`](.dependency-cruiser.cjs) enforces about 25 import rules, and a breach fails `npm run analyze`.

The rules are written down as skills that both the agents and the reviewer agent load: [`project-architecture`](.claude/skills/project-architecture/SKILL.md), [`code-rules`](.claude/skills/code-rules/SKILL.md), [`project-testing`](.claude/skills/project-testing/SKILL.md) and [`project-toolchain`](.claude/skills/project-toolchain/SKILL.md). A registered repository must provide the same four before agents may implement in it; the `onboard` stage writes them with the owner.

Further reading: [`docs/module-map`](docs/module-map/README.md) describes an interactive map of modules, use cases and the calls between them (a hand-made snapshot from October 2026, older than the current module split), and [`docs/design`](docs/design) holds the HTML design mocks the UI was built from.

## Running it

Prerequisites, checked at start-up:

- Linux. Nothing else has been tried.
- Node 22 or newer.
- `git`, the GitHub CLI `gh` (logged in) and the Claude Code CLI `claude` (logged in with a Claude subscription) on `PATH`.

Runs are meant to bill the subscription login. The app refuses to start runs while `ANTHROPIC_API_KEY` or another non-subscription credential is set.

```sh
npm ci
npm run build -w @aisf/ui
npm run build -w @aisf/app
node packages/app/dist/main.js        # add --no-open to keep the browser closed
```

The app serves on `http://localhost:4317` and accepts requests from the local machine only. In the browser, add a project by the path of a local checkout whose `origin` is on GitHub. State is kept under `~/.aisf` (SQLite database, worktrees, a mirror of the plugin); `AISF_HOME` and `AISF_PORT` change the location and the port.

Two things to know before starting it:

- On start the app registers a Claude Code plugin marketplace named `aisf` in your user settings, pointing at `~/.aisf/plugins/aisf`.
- Adding a project creates the `type:`, `status:` and `priority:` labels the pipeline uses in that GitHub repository.

[`scripts/redeploy.sh`](scripts/redeploy.sh) does the build, stops a running instance and starts the new one in the background.

## How this repository is developed

The app builds itself. Changes to this repository are tickets in its own issue tracker, run through the pipeline above (the `(#number)` in each commit subject is the pull request); [CONTRIBUTING.md](CONTRIBUTING.md) explains how to load the plugin in a hand-run session.

Most of the code here was written by agents. The author's part is the design of the pipeline, the architecture and its rules, the skills, the answers in the plan interviews that the specs come from, and the review of pull requests. What keeps agent-written code in check:

- **A spec per pull request.** The `plan` stage splits work into leaves with scope, landing zone and acceptance criteria. The implementing agent gets that spec as its whole brief.
- **Test first.** The `tdd` skill requires a failing test before production code. A change that cannot be unit-tested needs a named proof instead ([`project-testing`](.claude/skills/project-testing/SKILL.md) lists them).
- **A second agent reviews.** Before committing, the run starts the [`review-code`](packages/plugin/agents/review-code.md) agent with the spec only. It fixes breaches of the architecture and code rules and reports suspected bugs; each suspected bug then needs a failing test before it is fixed.
- **Mechanical gates.** A run may only open a PR when `npm run analyze` (TypeScript strict, ESLint with `typescript-eslint` strict, dependency-cruiser) and `npm test` are clean. After five failed fix attempts on one check it must escalate instead of weakening a test.
- **Evidence in the PR.** Every acceptance criterion is listed in the PR body with the test or command output that proves it, next to a "Merge danger" section for decisions the agent made on its own.
- **A human approves.** The app merges a pull request only after a human has put the `approved` label on it, unless vibe mode was switched on for the project.

## Testing and CI

```sh
npm run format:check   # prettier
npm run analyze        # tsc per workspace, eslint, dependency-cruiser
npm test               # vitest, all three packages
```

Tests sit next to their subject: 318 test files with about 3,400 tests at the time of writing. Business services are tested against hand-written fakes, repositories against a real SQLite database in a temp directory, HTTP routes through Hono's `app.request()`, and each module once through its `index.ts`. Module mocking (`vi.mock`) is not used. Unit tests make no network calls and start no `gh` or `claude` process.

[`ci.yml`](.github/workflows/ci.yml) runs the three commands above. Since October 2026 it is triggered manually (`workflow_dispatch`), not on every push: the same checks run locally inside each agent run before a PR is opened.

## Status and limitations

This is a personal tool under active development, not a product.

- Single user, one machine, Linux only. There is no authentication; the server only checks that requests come from `localhost`.
- It needs a Claude subscription login and is built around that login's usage windows. API-key billing is blocked on purpose.
- GitHub only. Ticket state is kept in issue labels, so the repository's labels are part of the system.
- A repository has to be onboarded (four project skills) before agents implement in it. Those skills decide much of the output quality.
- No packaged release and no versioning: it runs from a checkout, and the versions in `package.json` are `0.0.0`.
- Unit tests cover the logic; the thin adapters around `gh`, `git` and the Agent SDK are covered by a start-up smoke probe and by use, not by automated end-to-end tests.
- The module map in `docs/` is a manual snapshot and is out of date.
