---
name: create-ticket
disable-model-invocation: true
description: Turn an idea issue into a backlog or plan ticket through a what/why interview.
---

# create-ticket

## Role and goal

Turn an idea issue into a ticket through a what/why interview. How is `aisf:plan-ticket`'s. A bug idea is marked `type: bug` and left for `aisf:create-bug-ticket`.

## Parameters

- `<n>`: the idea issue. Required.

## General rules

- Every issue read and write goes through `aisf:github-issue`.
- Ask what and why, never how.
- **Core first** (enhancement, ui and skill tracks):
  - Ask the core first: the happy path.
  - Data loss and security cases go into the ticket unasked.
  - Every other edge or error case gets no question of its own.
  - Once the core is settled, at most one **pick list** question holds every other case:
    - the cases numbered in a figure;
    - cards `All` and `None`;
    - the text field takes the picked numbers and any case the human names.
  - No other case → no pick list.
  - A case the human names goes in.
  - An other case found after the list was answered (later round, Reopen) → a second pick list next round.
  - A case not picked: named in the final report only. The ticket does not mention it. No issue is created for it.

## Steps

### 1. Read

- **Goal**: an open idea in view, and the project slots loaded.
- **Actions**: read issue `<n>` (title, body, labels, state, comments). Open and no `status:` label → go on. A gaps comment from `aisf:plan-ticket` (a spec sent back to idea) is ordinary input: it seeds the first rounds. Load `project-toolchain` and `project-architecture` with the Skill tool (bare names).
- **Uses**: `aisf:github-issue`, Skill tool.
- **Done**: the issue text and comments are in view; toolchain and architecture loaded.
- **Exits**:
  - open idea, slots loaded → 2
  - any `status:` label or closed → stop (name its state, write nothing)
  - Unknown skill → stop ("project not onboarded")

### 2. Type

- **Goal**: one ticket type set; a bug idea marked.
- **Actions**: infer the type from the issue text and the gaps comment: `bug`, `enhancement`, `task` (a spike is a task whose deliverable is an answer), `skill`, or `ui` only when the skill `project-design` loads (try it; skip silently if absent). No pick-the-type and no confirm-the-summary question. Inferred `bug` → mark it through `aisf:github-issue`'s Mark a bug idea (adds `type: bug` only), with no question. Report the issue number and that the app starts `aisf:create-bug-ticket`. Entered from a Reopen: take the type the note names.
- **Uses**: `aisf:github-issue`, Skill tool (`project-design`).
- **Done**: a bug idea is marked `type: bug`; or one other type is set, and its track is the one step 3 asks.
- **Exits**:
  - type `bug`, `type: bug` written → stop
  - another type set, its track picked → 3

### 3. Interview

- **Goal**: the drafted ticket passes the cold-read test, and a non-ui ticket has a Plan next answer.
- **Actions**: ask the track's areas in rounds, in the track's order. Cover every area; skip one an earlier answer settled. Rough options come from the issue text. When answers show the idea is several tickets, propose the split as a question in a round: the first part (this ticket) and each other part with a one-line summary. An unknown the human cannot settle goes into the ticket as an open question; never omit it. Tracks:
  - **Enhancement or feature**: 1. User and goal. 2. Trigger or entry point: where in the app the flow starts; only when the feature has a surface a human sees. 3. Core behaviour: the happy path, step by step. 4. Pick list of the other edge and error cases (Core first): its own round once areas 1–3 are settled; no other case → no pick list. Data loss and security cases go into the ticket unasked; a case the human names goes in. 5. Non-goals: out of scope, explicitly. 6. Persistence: what must survive the next launch. 7. Constraints the user would notice: offline, instant, one platform. 8. Design or UX reference; only when the feature has UI. 9. Dependencies: blocked-by or related.
  - **UI**: the enhancement areas. Nothing about layout: the design run settles it.
  - **Skill**: the enhancement areas. Nothing about wording or structure of the text: the skill run settles it.
  - **Task or spike**: 1. Deliverable. 2. Why now: what it unblocks. 3. Constraints: time-box, output format. 4. Definition of done.
  - **Plan next**: the last area of the enhancement, skill and task tracks. The ui track has none. Ask it in the round that closes the interview, as one question card named `plan-next`, heading "Plan next". Two cards: value `plan` (plan this ticket next) and value `backlog` (park it in the backlog). No suggested card: no default. The answer is the Submit payload entry `answers[question="plan-next"].choice`: `plan` or `backlog`. A free-text answer that is not clearly one of the two: ask it again next round. Entered from a Reopen: keep the Plan next answer in the ledger unless the note names Plan next.
- **Uses**: `aisf:questionnaire` with page id `create-<n>`; stance "what is to be built only; no more technical than the requirement; effects in ticket terms (scope, criteria), never module or layer; cards never offer an implementation choice"; ledger line `area · answer · round N`, plus open questions. Pick list ledger line: `Cases · picked: <numbers and named cases> · not picked: <cases> · round N`. Plan next ledger line: `Plan next · plan|backlog · round N`.
- **Done**: the drafted ticket passes `aisf:github-issue`'s cold-read test and, when non-ui, has a Plan next answer in the ledger; on the enhancement, ui and skill tracks the pick list is answered or no other case exists. Or a split was confirmed.
- **Output**: ledger lines, including Plan next and `Cases`; the drafted ticket.
- **Exits**:
  - split confirmed → 4
  - split denied → 3 (the interview goes on; no later step ran, so nothing carries over or is void)
  - cold-read test passes (a non-ui ticket only with a Plan next answer) and, on the enhancement, ui and skill tracks, the pick list is answered or no other case exists → 5

### 4. Split

- **Goal**: this ticket holds the first part only.
- **Actions**: narrow the drafted ticket to the first part. Note each other part with its one-line summary for step 6. No umbrella, no sub-issue link.
- **Done**: the draft covers the first part only; every other part is noted.
- **Output**: the list of spin-off parts.
- **Exits**:
  - draft covers the first part only, every other part noted → 5

### 5. Summary

- **Goal**: the human confirms the drafted ticket.
- **Actions**: write `.aisf/artifacts/create-<n>/summary.html`: title, context, scope, acceptance criteria; the inferred `type:` and a proposed `priority:` based on the impact and why-now answers; any split; the Plan next answer and the status it leads to, `Plan next: plan → status: plan` or `Plan next: backlog → status: backlog` (a `type: ui` ticket shows no Plan next line). The Confirm round has no task. A Reopen note can change Plan next: it goes back to 3 like any other Reopen. The round runs as the Confirm round of `aisf:questionnaire` (its step 10). The Reopen exits below are this step's own: a Reopen goes back to this step, not to the questionnaire's step 2.
- **Uses**: `aisf:questionnaire` with page id `create-<n>`.
- **Done**: a Confirm or a Reopen with a note is back.
- **Output**: `summary.html`.
- **Exits**:
  - Confirm → 6
  - Reopen note names another type → 2 (a note naming bug is marked in 2 and the run stops; else steps 3, 5 run again, and 4 when a split is confirmed again; the ledger lines carry over; the drafted ticket, the spin-off list and `summary.html` are void)
  - Reopen with a note → 3 (step 5 runs again, and 4 when a split is confirmed again; the ledger lines and the type carry over; the drafted ticket is revised; the spin-off list and `summary.html` are void)

### 6. Write

- **Goal**: the issue is the ticket.
- **Actions**: through `aisf:github-issue`'s Edit an idea in place: the guard comes from the Plan next answer in the ledger: `backlog` → `idea → backlog`, `plan` → `idea → plan`, `type: ui` → `idea → idea`; rewrite title and body; one `type:` and one `priority:`. Each dependency the interview found becomes a blocked-by. Post each noted part as a bare idea. Report the issue number, its status, each spin-off number and each case not picked, from the `Cases` ledger lines.
- **Uses**: `aisf:github-issue`.
- **Done**: title, body and labels are written; every spin-off has a number; every case not picked is in the report.
- **Exits**:
  - guard mismatch → stop
  - issue written, numbers and cases not picked reported → done

## Output

Issue `<n>` rewritten in place with `type:`, `priority:` and `status: backlog` or `status: plan` (a `type: ui` idea stays an idea, no `status:`). Each spin-off posted as a bare idea. The report names the issue number, its status, each spin-off number and each case not picked. Or: a bug idea marked `type: bug` (no title, body or other label changed), with the report naming its number and `aisf:create-bug-ticket`.
