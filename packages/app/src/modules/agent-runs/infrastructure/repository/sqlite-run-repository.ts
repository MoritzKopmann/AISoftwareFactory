import type { DatabaseSync } from 'node:sqlite';
import type { Run } from '../../business/domain/types/run.js';
import type { RunAnswer } from '../../business/domain/types/run-answer.js';
import type { RunEnding } from '../../business/domain/types/run-ending.js';
import type { RunMode } from '../../business/domain/types/run-mode.js';
import type { RunStage } from '../../business/domain/types/run-stage.js';
import type { RunWait } from '../../business/domain/types/run-wait.js';
import { RunAlreadyActiveError } from '../../business/errors/run-already-active-error.js';
import type { RunRepository } from '../../business/port/repository/run-repository.js';

type RunRow = {
  readonly id: string;
  readonly project_id: string;
  readonly ticket_number: number | null;
  readonly stage: string;
  readonly skill: string | null;
  readonly mode: string;
  readonly session_id: string;
  readonly worktree_path: string;
  readonly branch_name: string;
  readonly state: string;
  readonly ending_kind: string | null;
  readonly ending_reason: string | null;
  readonly escalation_kind: string | null;
  readonly blocker_number: number | null;
  readonly tool_name: string | null;
  readonly tool_input: string | null;
  readonly waiting_kind: string | null;
  readonly waiting_request: string | null;
  readonly waiting_since: string | null;
  readonly checkpoint_artifact_id: string | null;
  readonly checkpoint_page_title: string | null;
  readonly checkpoint_page_url: string | null;
  readonly started_at: string;
  readonly ended_at: string | null;
  readonly held_answer: string | null;
};

const selectRunColumns = `
  SELECT
    id,
    project_id,
    ticket_number,
    stage,
    skill,
    mode,
    session_id,
    worktree_path,
    branch_name,
    state,
    ending_kind,
    ending_reason,
    escalation_kind,
    blocker_number,
    tool_name,
    tool_input,
    waiting_kind,
    waiting_request,
    waiting_since,
    checkpoint_artifact_id,
    checkpoint_page_title,
    checkpoint_page_url,
    started_at,
    ended_at,
    held_answer
  FROM runs
`;

function toPage(row: RunRow): { readonly page?: { readonly title: string; readonly url: string } } {
  return row.checkpoint_page_title === null || row.checkpoint_page_url === null
    ? {}
    : { page: { title: row.checkpoint_page_title, url: row.checkpoint_page_url } };
}

function toEnding(row: RunRow): RunEnding | undefined {
  switch (row.ending_kind) {
    case 'escalated':
      return {
        kind: 'escalated',
        escalation: row.escalation_kind as 'red' | 'spec' | 'denied',
        reason: String(row.ending_reason),
      };
    case 'permission-needed':
      return {
        kind: 'permission-needed',
        toolName: String(row.tool_name),
        toolInput: JSON.parse(String(row.tool_input)) as Record<string, unknown>,
        ...(row.ending_reason === null ? {} : { reason: row.ending_reason }),
      };
    case 'parked':
      return { kind: 'parked', blockerNumber: Number(row.blocker_number) };
    case 'checkpoint':
      return {
        kind: 'checkpoint',
        request: String(row.ending_reason),
        ...(row.checkpoint_artifact_id === null ? {} : { artifactId: row.checkpoint_artifact_id }),
        ...toPage(row),
      };
    case 'crashed':
      return { kind: 'crashed', reason: String(row.ending_reason) };
    case 'usage-limit':
      return { kind: 'usage-limit', reason: String(row.ending_reason) };
    case 'finished':
    case 'stopped':
    case 'app-restarted':
      return { kind: row.ending_kind };
    default:
      return undefined;
  }
}

function endingReason(ending: RunEnding): string | null {
  if ('reason' in ending) return ending.reason ?? null;
  return ending.kind === 'checkpoint' ? ending.request : null;
}

function toWait(row: RunRow): RunWait | undefined {
  if (row.waiting_kind === null) {
    return undefined;
  }
  if (row.waiting_kind === 'permission-needed') {
    return {
      kind: 'permission-needed',
      toolName: String(row.tool_name),
      toolInput: JSON.parse(String(row.tool_input)) as Record<string, unknown>,
      ...(row.waiting_request === null ? {} : { reason: row.waiting_request }),
    };
  }
  return {
    kind: 'checkpoint',
    request: String(row.waiting_request),
    ...(row.checkpoint_artifact_id === null ? {} : { artifactId: row.checkpoint_artifact_id }),
    ...toPage(row),
  };
}

function toRun(row: RunRow): Run {
  const ending = toEnding(row);
  const waitingFor = toWait(row);
  return {
    id: row.id,
    projectId: row.project_id,
    ticketNumber: row.ticket_number,
    stage: row.stage as RunStage,
    ...(row.skill === null ? {} : { skill: row.skill }),
    mode: row.mode as RunMode,
    sessionId: row.session_id,
    worktreePath: row.worktree_path,
    branchName: row.branch_name,
    state: row.state as Run['state'],
    ...(waitingFor === undefined ? {} : { waitingFor }),
    ...(row.waiting_since === null ? {} : { waitingSince: row.waiting_since }),
    ...(ending === undefined ? {} : { ending }),
    startedAt: row.started_at,
    ...(row.ended_at === null ? {} : { endedAt: row.ended_at }),
    ...(row.held_answer === null ? {} : { heldAnswer: JSON.parse(row.held_answer) as RunAnswer }),
  };
}

function isUniqueConstraintViolation(error: unknown): boolean {
  return error instanceof Error && error.message.includes('UNIQUE constraint failed');
}

export class SqliteRunRepository implements RunRepository {
  constructor(private readonly database: DatabaseSync) {}

  async insert(run: Run): Promise<void> {
    try {
      this.database
        .prepare(
          `
          INSERT INTO runs (
            id,
            project_id,
            ticket_number,
            stage,
            skill,
            mode,
            session_id,
            worktree_path,
            branch_name,
            state,
            started_at
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `,
        )
        .run(
          run.id,
          run.projectId,
          run.ticketNumber,
          run.stage,
          run.skill ?? null,
          run.mode,
          run.sessionId,
          run.worktreePath,
          run.branchName,
          run.state,
          run.startedAt,
        );
    } catch (error) {
      if (isUniqueConstraintViolation(error)) {
        throw new RunAlreadyActiveError(
          run.ticketNumber === null
            ? `${run.projectId} already has a running application session`
            : `${run.projectId} already has a running run for #${run.ticketNumber}`,
        );
      }
      throw error;
    }
  }

  async findById(runId: string): Promise<Run | undefined> {
    const row = this.database
      .prepare(
        `
        ${selectRunColumns}
        WHERE id = ?
      `,
      )
      .get(runId) as unknown as RunRow | undefined;

    return row === undefined ? undefined : toRun(row);
  }

  async listActive(projectId: string): Promise<ReadonlyArray<Run>> {
    const rows = this.database
      .prepare(
        `
        ${selectRunColumns}
        WHERE project_id = ?
          AND state = 'running'
        ORDER BY started_at
      `,
      )
      .all(projectId) as unknown as ReadonlyArray<RunRow>;

    return rows.map(toRun);
  }

  async findLatest(projectId: string, ticketNumber: number): Promise<Run | undefined> {
    const row = this.database
      .prepare(
        `
        ${selectRunColumns}
        WHERE project_id = ?
          AND ticket_number = ?
        ORDER BY started_at DESC
        LIMIT 1
      `,
      )
      .get(projectId, ticketNumber) as unknown as RunRow | undefined;

    return row === undefined ? undefined : toRun(row);
  }

  async findLatestApplication(projectId: string): Promise<Run | undefined> {
    const row = this.database
      .prepare(
        `
        ${selectRunColumns}
        WHERE project_id = ?
          AND ticket_number IS NULL
        ORDER BY started_at DESC
        LIMIT 1
      `,
      )
      .get(projectId) as unknown as RunRow | undefined;

    return row === undefined ? undefined : toRun(row);
  }

  async listByState(state: Run['state']): Promise<ReadonlyArray<Run>> {
    const rows = this.database
      .prepare(
        `
        ${selectRunColumns}
        WHERE state = ?
        ORDER BY started_at
      `,
      )
      .all(state) as unknown as ReadonlyArray<RunRow>;

    return rows.map(toRun);
  }

  async recordEnding(
    runId: string,
    ending: RunEnding,
    endedAt: string,
  ): Promise<'recorded' | 'already-ended'> {
    const result = this.database
      .prepare(
        `
        UPDATE runs
        SET state = 'ended',
          ending_kind = ?,
          ending_reason = ?,
          escalation_kind = ?,
          blocker_number = ?,
          tool_name = ?,
          tool_input = ?,
          waiting_kind = NULL,
          waiting_request = NULL,
          waiting_since = NULL,
          checkpoint_artifact_id = ?,
          checkpoint_page_title = ?,
          checkpoint_page_url = ?,
          ended_at = ?
        WHERE id = ?
          AND state = 'running'
      `,
      )
      .run(
        ending.kind,
        endingReason(ending),
        ending.kind === 'escalated' ? ending.escalation : null,
        ending.kind === 'parked' ? ending.blockerNumber : null,
        ending.kind === 'permission-needed' ? ending.toolName : null,
        ending.kind === 'permission-needed' ? JSON.stringify(ending.toolInput) : null,
        ending.kind === 'checkpoint' ? (ending.artifactId ?? null) : null,
        ending.kind === 'checkpoint' ? (ending.page?.title ?? null) : null,
        ending.kind === 'checkpoint' ? (ending.page?.url ?? null) : null,
        endedAt,
        runId,
      );

    return result.changes === 0 ? 'already-ended' : 'recorded';
  }

  async recordWait(
    runId: string,
    wait: RunWait,
    waitingSince: string,
  ): Promise<'recorded' | 'refused'> {
    const result = this.database
      .prepare(
        `
        UPDATE runs
        SET waiting_kind = ?,
          waiting_request = ?,
          waiting_since = ?,
          checkpoint_artifact_id = ?,
          checkpoint_page_title = ?,
          checkpoint_page_url = ?,
          tool_name = ?,
          tool_input = ?
        WHERE id = ?
          AND state = 'running'
          AND waiting_kind IS NULL
      `,
      )
      .run(
        wait.kind,
        wait.kind === 'checkpoint' ? wait.request : (wait.reason ?? null),
        waitingSince,
        wait.kind === 'checkpoint' ? (wait.artifactId ?? null) : null,
        wait.kind === 'checkpoint' ? (wait.page?.title ?? null) : null,
        wait.kind === 'checkpoint' ? (wait.page?.url ?? null) : null,
        wait.kind === 'permission-needed' ? wait.toolName : null,
        wait.kind === 'permission-needed' ? JSON.stringify(wait.toolInput) : null,
        runId,
      );

    return result.changes === 0 ? 'refused' : 'recorded';
  }

  async clearWait(runId: string): Promise<void> {
    this.database
      .prepare(
        `
        UPDATE runs
        SET waiting_kind = NULL,
          waiting_request = NULL,
          waiting_since = NULL,
          checkpoint_artifact_id = NULL,
          checkpoint_page_title = NULL,
          checkpoint_page_url = NULL,
          tool_name = NULL,
          tool_input = NULL
        WHERE id = ?
          AND state = 'running'
      `,
      )
      .run(runId);
  }

  async recordHeldAnswer(runId: string, answer: RunAnswer): Promise<void> {
    this.database
      .prepare(
        `
        UPDATE runs
        SET held_answer = ?
        WHERE id = ?
      `,
      )
      .run(JSON.stringify(answer), runId);
  }

  async clearHeldAnswer(runId: string): Promise<void> {
    this.database
      .prepare(
        `
        UPDATE runs
        SET held_answer = NULL
        WHERE id = ?
      `,
      )
      .run(runId);
  }

  async listPaused(projectId: string): Promise<ReadonlyArray<Run>> {
    const rows = this.database
      .prepare(
        `
        ${selectRunColumns}
        WHERE project_id = ?
          AND (ending_kind = 'usage-limit' OR held_answer IS NOT NULL)
          AND id = (
            SELECT latest.id
            FROM runs AS latest
            WHERE latest.project_id = runs.project_id
              AND latest.ticket_number IS runs.ticket_number
            ORDER BY latest.started_at DESC
            LIMIT 1
          )
        ORDER BY started_at
      `,
      )
      .all(projectId) as unknown as ReadonlyArray<RunRow>;

    return rows.map(toRun);
  }

  async markSettled(runId: string, settledAt: string): Promise<void> {
    this.database
      .prepare(
        `
        UPDATE runs
        SET state = 'settled',
          settled_at = ?
        WHERE id = ?
          AND state = 'ended'
      `,
      )
      .run(settledAt, runId);
  }
}
