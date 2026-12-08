import type { TicketRunResponse } from '@aisf/app/api-schemas/runs-schemas.js';
import type { TicketRunOutcome } from './fetch-ticket-run.js';

/** The part of a run read that a ticket and the application session share. */
export type SessionRunsResponse = Pick<TicketRunResponse, 'activeRun' | 'lastRun'>;

export type TicketRunPoll<Response extends SessionRunsResponse = TicketRunResponse> = {
  readonly response?: Response;
  readonly answeredAt?: string;
  readonly lastPollFailed: boolean;
};

export const initialTicketRunPoll: TicketRunPoll = { lastPollFailed: false };

export function foldTicketRunPoll<Response extends SessionRunsResponse = TicketRunResponse>(
  poll: TicketRunPoll<Response>,
  outcome: TicketRunOutcome<Response>,
  now: string,
): TicketRunPoll<Response> {
  if (outcome.kind === 'request-failed') {
    return { ...poll, lastPollFailed: true };
  }
  return { response: outcome.response, answeredAt: now, lastPollFailed: false };
}
