import type { RunEndingResponse } from '@aisf/app/api-schemas/runs-schemas.js';
import { describeTimeAgo } from '../board/describe-time-ago.js';
import { formatClockTime } from '../board/format-clock-time.js';
import { formatResetTime } from '../usage/format-reset-time.js';
import { isIdeaOrPlanSkill, type RunSkill } from './describe-run-bar.js';
import { countRunMinutes } from './count-run-minutes.js';
import { describeStopAction, type StopActionDescription } from './describe-stop-action.js';
import type { SessionRunsResponse, TicketRunPoll } from './fold-ticket-run-poll.js';

type ActiveRun = NonNullable<SessionRunsResponse['activeRun']>;
type LastRun = NonNullable<SessionRunsResponse['lastRun']>;

/** A ticket gives `ticketStuck` and `runSkill`. The application session gives neither. */
export type RunPanelInput = TicketRunPoll<SessionRunsResponse> & {
  readonly ticketStuck?: boolean;
  readonly stopping: boolean;
  readonly pausedUntil: string | undefined;
  readonly runSkill?: RunSkill;
};

function describeStartedLabel(
  startedAt: string,
  runSkill: RunSkill | undefined,
  now: Date,
): string {
  const timeAgo = describeTimeAgo(startedAt, now);
  return runSkill !== undefined && isIdeaOrPlanSkill(runSkill)
    ? `${runSkill} · started ${timeAgo}`
    : `Started ${timeAgo}`;
}

export type LiveRunDescription = {
  readonly kind: 'live';
  readonly waiting: boolean;
  readonly startedLabel: string;
  readonly stop: StopActionDescription;
  readonly banner?: string;
};

type EndedRunDescription = {
  readonly kind: 'ended';
  readonly endedLabel: string;
  readonly note: string;
};

type PausedRunDescription = {
  readonly kind: 'paused';
  readonly pausedLabel: string;
  readonly endedLabel: string;
};

export type RunPanelDescription =
  { readonly kind: 'hidden' } | LiveRunDescription | EndedRunDescription | PausedRunDescription;

function describeLiveRun(
  activeRun: ActiveRun,
  input: RunPanelInput,
  now: Date,
): LiveRunDescription {
  return {
    kind: 'live',
    waiting: activeRun.waitingFor !== undefined,
    startedLabel: describeStartedLabel(activeRun.startedAt, input.runSkill, now),
    stop: describeStopAction(input.stopping),
    ...(input.lastPollFailed && input.answeredAt !== undefined
      ? {
          banner: `Can't reach aisf. Showing the run from ${formatClockTime(input.answeredAt, 'minutes')}. Loads again on the next change, or on Retry.`,
        }
      : {}),
  };
}

function endingNote(ending: RunEndingResponse, isTicket: boolean): string | undefined {
  switch (ending.kind) {
    case 'permission-needed':
    case 'checkpoint':
    case 'usage-limit':
      return undefined;
    case 'stopped':
      return isTicket
        ? 'Run ended: you pressed Stop. The worktree and branch are left as they are.'
        : 'Run ended: you pressed Stop. A running app is left as it is.';
    case 'crashed':
      return `Run ended: the session crashed. ${ending.reason}`;
    case 'app-restarted':
      return 'Run ended: aisf restarted during the run.';
    case 'escalated':
      return `Run ended: ${ending.reason}`;
    case 'finished':
      // Every application turn ends finished: it is no news.
      return isTicket
        ? 'Run ended: the session finished without completing the ticket.'
        : undefined;
    case 'parked':
      return `Run ended: parked until #${ending.blockerNumber} is done.`;
  }
}

function describeRunLength(lastRun: LastRun): string {
  const ranMinutes = countRunMinutes(lastRun);
  return ranMinutes < 1 ? 'ran under 1 min' : `ran ${ranMinutes} min`;
}

export function describeRunPanel(input: RunPanelInput, now: Date): RunPanelDescription {
  const activeRun = input.response?.activeRun;
  if (activeRun !== undefined) {
    return describeLiveRun(activeRun, input, now);
  }
  const lastRun = input.response?.lastRun;
  if (lastRun === undefined) {
    return { kind: 'hidden' };
  }
  if (isPausedByUsageLimit(lastRun, input.pausedUntil)) {
    return {
      kind: 'paused',
      pausedLabel: `Paused until ${formatResetTime(input.pausedUntil, now)}`,
      endedLabel: describeEndedLabel(lastRun),
    };
  }
  if (input.ticketStuck === false) {
    return { kind: 'hidden' };
  }
  const note = endingNote(lastRun.ending, input.ticketStuck !== undefined);
  if (note === undefined) {
    return { kind: 'hidden' };
  }
  return { kind: 'ended', endedLabel: describeEndedLabel(lastRun), note };
}

function describeEndedLabel(lastRun: LastRun): string {
  return `Ended ${formatClockTime(lastRun.endedAt, 'minutes')} · ${describeRunLength(lastRun)}`;
}

function isPausedByUsageLimit(
  lastRun: LastRun,
  pausedUntil: string | undefined,
): pausedUntil is string {
  return lastRun.ending.kind === 'usage-limit' && pausedUntil !== undefined;
}
