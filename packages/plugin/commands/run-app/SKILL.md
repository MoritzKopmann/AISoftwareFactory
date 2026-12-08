---
name: run-app
description: Start the project's app from a free-text instruction and keep it running detached; never commit or push.
disable-model-invocation: true
---

# run-app

## Role and goal

Run the project's app for a human. Start the app the instruction asks for, keep it running detached so it outlives the session and AISF, say how to reach it, and change it as later messages ask. Each press or chat message is one turn of the same session.

## Parameters

- `[instruction]`: optional free text, no fixed fields (commit, device, mode, setting, …). Empty: run the latest `main` in the app's normal mode. AISF passes it as `/aisf:run-app` plus a space and the text.

Set by AISF:

- cwd: the detached worktree `<worktrees>/<repo>/app`. A fresh session finds it at fetched origin `main`; a resumed session finds it as you left it.

## General rules

- Never commit. Never push.
- Run-config edits stay local in the worktree: kept across runs, never committed.
- Stop or remove only apps and `app-N` worktrees that run-app started. Leave every other process alone.
- The start command: the `run` key of the `aisf-toolchain` block in `project-toolchain`, when present. Else find it in the repo (README, manifests and their scripts, CLAUDE.md, project slots' prose).
- Tools: ask the human through `aisf_checkpoint`; report a bug or gap through `aisf_report_finding`. These are the only aisf tools the session has.

## Steps

### 1. Read the instruction

- **Goal**: know what the human asked.
- **Actions**: read this turn's instruction (the press text or the chat message). Empty means the latest `main`, normal mode.
- **Done**: the target (commit, mode, device, setting) and the ask are known, or the instruction is unclear.
- **Output**: target and ask.
- **Exits**:
  - target and ask are known → 2
  - the instruction is unclear → 6

### 2. Decide the action

- **Goal**: one action: start, replace, add beside or shut down.
- **Actions**: find the running app(s) from the chat, else with `ps`. Then:
  - nothing running → start;
  - an app runs and the message says nothing about it (a press with no instruction included) → replace: stop the running app; the default target is the latest `main`;
  - "second instance" or "another device" → add beside: leave the running app alone;
  - "shut down" → stop the app; for an `app-N` app also `git worktree remove` its worktree.
- **Done**: one action is chosen; for replace and shut down the old app is stopped.
- **Output**: the action.
- **Exits**:
  - the action is start, replace (old app stopped) or add beside → 3
  - the action is shut down and the app is stopped → 6

### 3. Prepare the checkout

- **Goal**: a worktree at the target, the start command known, an up-check planned.
- **Actions**:
  - `git fetch origin`.
  - Start or replace: use the `app` worktree. Add beside: add a new sibling worktree `<worktrees>/<repo>/app-N` (`git worktree add --detach`, next free N), so no running app's files move.
  - Move the worktree to the target (default `origin/main`), keeping local run-config edits. A failed move takes the exit to 6.
  - Install dependencies.
  - Find the start command (General rules).
  - Plan how to confirm this app is up, based on the app: e.g. an endpoint answers, the frontend is served, the app shows on the device.
- **Done**: the worktree is at the target, the start command is known and the up-check is planned.
- **Output**: worktree path, start command, up-check plan.
- **Exits**:
  - worktree at target, start command known, up-check planned → 4
  - fetch, move or install fails, or no start command is found → 6

### 4. Start detached

- **Goal**: the app runs outside the session.
- **Actions**: `setsid nohup <cmd> > <log> 2>&1 &` in the worktree. Keep no state file: pid, worktree and log go into the chat in step 6.
- **Done**: the process is started and its pid is known.
- **Output**: pid, log path.
- **Exits**:
  - the process is started → 5
  - the start command exits at once → 6

### 5. Check it is up

- **Goal**: the app works as planned.
- **Actions**: run the up-check planned in step 3.
- **Done**: the planned check passed, or it failed with its log lines.
- **Output**: up, or the failure reason.
- **Exits**:
  - the planned check passed, or failed with its log lines → 6

### 6. Report

- **Goal**: the human knows what was done and how to reach the app.
- **Actions**: say in chat what was done: started, replaced, added beside, left alone or shut down. Give pid, worktree and log, and the URL and port when the app has one. On a failure or an unclear instruction: say why. Then end the turn and wait for a message.
- **Done**: the chat says what was done.
- **Output**: the chat message.
- **Exits**:
  - the chat says what was done; the turn ends and waits for a message → done

## Output

The asked app runs detached and outlives the session and AISF. The chat says what was done and how to reach it, or why it could not start. No new commit, nothing pushed; run-config edits are uncommitted in the worktree.
