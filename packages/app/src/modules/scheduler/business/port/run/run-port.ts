import type { TicketStatus } from '../../../../../shared/ticket-status/ticket-status.js';
import type { TicketType } from '../../../../../shared/ticket-type/ticket-type.js';
import type { ActiveTicketRun } from '../../domain/types/active-ticket-run.js';
import type { LatestRun } from '../../domain/types/latest-run.js';
import type { PausedRun } from '../../domain/types/paused-run.js';
import type { RunAnswer } from '../../domain/types/run-answer.js';
import type { RunRecord } from '../../domain/types/run-record.js';
import type { StartedRun } from '../../domain/types/started-run.js';

export interface RunPort {
  start(request: {
    readonly projectId: string;
    readonly ticketNumber: number;
    readonly ticketTitle: string;
    readonly status: TicketStatus;
    readonly types: ReadonlyArray<TicketType>;
    readonly parentNumber?: number;
  }): Promise<StartedRun>;
  startApplication(request: {
    readonly projectId: string;
    readonly instruction?: string;
  }): Promise<StartedRun>;
  latestApplicationRun(projectId: string): Promise<LatestRun | undefined>;
  answer(runId: string, answer: RunAnswer): Promise<StartedRun>;
  sendMessage(runId: string, text: string): Promise<StartedRun | undefined>;
  holdMessage(runId: string, text: string): Promise<void>;
  heldMessage(runId: string): Promise<string | undefined>;
  pausedRuns(projectId: string): Promise<ReadonlyArray<PausedRun>>;
  holdAnswer(runId: string, answer: RunAnswer): Promise<void>;
  resumePaused(runId: string): Promise<StartedRun>;
  findRun(runId: string): Promise<RunRecord | undefined>;
  activeRuns(projectId: string): Promise<ReadonlyArray<ActiveTicketRun>>;
  latestRun(projectId: string, ticketNumber: number): Promise<LatestRun | undefined>;
}
