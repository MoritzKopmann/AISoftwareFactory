import type { TicketResponse } from '@aisf/app/api-schemas/tickets-schemas.js';
import { useEffect, useState, type ReactNode } from 'react';
import type { LiveUpdates } from '../live/live-updates.js';
import { answerCheckpoint } from './answer-checkpoint.js';
import { answerPermissionPrompt } from './answer-permission-prompt.js';
import { CheckpointPrompt } from './checkpoint-prompt.js';
import {
  describeCheckpointPrompt,
  settleCheckpointAnswer,
  type CheckpointAnswer,
} from './describe-checkpoint-prompt.js';
import {
  describePermissionPrompt,
  settlePermissionAnswer,
  type PermissionAnswer,
  type PermissionDecision,
  type PermissionWait,
} from './describe-permission-prompt.js';
import { describeResetAction, settleResetState, type ResetState } from './describe-reset-action.js';
import {
  describeRunBar,
  settleStartState,
  type RunSkill,
  type StartState,
} from './describe-run-bar.js';
import { describeRunPanel, type RunPanelDescription } from './describe-run-panel.js';
import { describeSessionPanel } from './describe-session-panel.js';
import {
  describeMessageField,
  editMessageDraft,
  type MessageDraft,
} from './describe-message-field.js';
import { editCheckpointDraft } from './edit-checkpoint-draft.js';
import { MessageField } from './message-field.js';
import { PermissionPrompt } from './permission-prompt.js';
import { ResetAction } from './reset-action.js';
import { rememberRoundRun } from './remember-round-run.js';
import { resetTicket } from './reset-ticket.js';
import { RoundPanel } from './round-panel.js';
import { RunBar } from './run-bar.js';
import { describeRoundPanel } from './describe-round-panel.js';
import { RunPanel } from './run-panel.js';
import { sendMessage } from './send-message.js';
import { SessionPanel } from './session-panel.js';
import { SessionViewBody } from './session-view.js';
import { startTicketRun } from './start-ticket-run.js';
import { stopTicketRun } from './stop-ticket-run.js';
import { useSessionView } from './use-session-view.js';
import { useTicketRun } from './use-ticket-run.js';

type RunSectionProps = {
  readonly liveUpdates: LiveUpdates;
  readonly projectId: string;
  readonly number: number;
  readonly ticketState: Pick<TicketResponse, 'status' | 'waiting' | 'stuck'>;
  readonly runSkill: RunSkill;
  readonly pausedUntil: string | undefined;
  readonly sessionShown: boolean;
  readonly children: (slots: RunSlots) => ReactNode;
};

export type RunSlots = {
  readonly runBar: ReactNode;
  readonly stack: ReactNode;
  readonly reset: ReactNode;
  readonly lowerPanel: ReactNode | undefined;
  readonly session: ReactNode;
};

export function RunSection({
  liveUpdates,
  projectId,
  number,
  ticketState,
  runSkill,
  pausedUntil,
  sessionShown,
  children,
}: RunSectionProps) {
  const { status: ticketStatus, stuck: ticketStuck } = ticketState;
  const { ticketRun, retry: retryRun } = useTicketRun(liveUpdates, projectId, number);
  const session = useSessionView(
    liveUpdates,
    `/api/projects/${projectId}/tickets/${number}/session`,
    { kind: 'run', projectId, ticketNumber: number },
  );
  const [start, setStart] = useState<StartState>({ kind: 'idle' });
  const [stoppingRunId, setStoppingRunId] = useState<string | undefined>(undefined);
  const [permissionAnswer, setPermissionAnswer] = useState<PermissionAnswer>({ kind: 'idle' });
  const [checkpointAnswer, setCheckpointAnswer] = useState<CheckpointAnswer | undefined>(undefined);
  const [message, setMessage] = useState<MessageDraft | undefined>(undefined);
  const [reset, setReset] = useState<ResetState>({ kind: 'idle' });
  const [roundRunId, setRoundRunId] = useState<string | undefined>(undefined);
  const activeRunId = ticketRun.response?.activeRun?.id;

  useEffect(() => {
    setPermissionAnswer((current) => settlePermissionAnswer(current, ticketRun.response));
  }, [ticketRun.response]);

  useEffect(() => {
    setCheckpointAnswer((current) => settleCheckpointAnswer(current, ticketRun.response));
  }, [ticketRun.response]);

  useEffect(() => {
    setRoundRunId((current) => rememberRoundRun(current, ticketRun.response));
  }, [ticketRun.response]);

  useEffect(() => {
    setStart((current) => settleStartState(current, ticketRun.response));
  }, [ticketRun.response]);

  useEffect(() => {
    setReset((current) =>
      settleResetState(current, ticketRun.response, { status: ticketStatus, stuck: ticketStuck }),
    );
  }, [ticketRun.response, ticketStatus, ticketStuck]);

  const run = async () => {
    setStart({ kind: 'starting' });
    const outcome = await startTicketRun(projectId, number, (url, requestInit) =>
      fetch(url, requestInit),
    );
    if (outcome.kind === 'failed') setStart(outcome);
  };

  const stop = async (runId: string) => {
    setStoppingRunId(runId);
    const outcome = await stopTicketRun(runId, (url, requestInit) => fetch(url, requestInit));
    if (outcome.kind === 'failed') setStoppingRunId(undefined);
  };

  const answer = async (wait: PermissionWait, decision: PermissionDecision) => {
    setPermissionAnswer({ kind: 'answering', wait, decision });
    const outcome = await answerPermissionPrompt(wait.runId, decision, (url, requestInit) =>
      fetch(url, requestInit),
    );
    if (outcome.kind === 'failed') setPermissionAnswer({ ...outcome, wait });
    if (outcome.kind === 'held') {
      setPermissionAnswer({ kind: 'held', wait, pausedUntil: outcome.pausedUntil });
    }
  };

  const sendCheckpointAnswer = async (runId: string, draft: string) => {
    setCheckpointAnswer({ runId, draft, send: { kind: 'sending' } });
    const outcome = await answerCheckpoint(runId, draft, (url, requestInit) =>
      fetch(url, requestInit),
    );
    if (outcome.kind === 'failed') setCheckpointAnswer({ runId, draft, send: outcome });
    if (outcome.kind === 'held') {
      setCheckpointAnswer({
        runId,
        draft,
        send: { kind: 'held', pausedUntil: outcome.pausedUntil },
      });
    }
  };

  const sendDraftMessage = async (runId: string, draft: string) => {
    setMessage({ runId, draft, send: { kind: 'sending' } });
    const outcome = await sendMessage(runId, draft, (url, requestInit) => fetch(url, requestInit));
    if (outcome.kind === 'failed') setMessage({ runId, draft, send: outcome });
    if (outcome.kind === 'held') {
      setMessage({ runId, draft: '', send: { kind: 'held', pausedUntil: outcome.pausedUntil } });
    }
    if (outcome.kind === 'sent') setMessage(undefined);
  };

  const resetToReady = async () => {
    setReset({ kind: 'resetting' });
    const outcome = await resetTicket(projectId, number, (url, requestInit) =>
      fetch(url, requestInit),
    );
    if (outcome.kind === 'failed') setReset(outcome);
  };

  const now = new Date();

  const prompt = describePermissionPrompt(
    ticketRun.response,
    ticketState.waiting,
    permissionAnswer,
    pausedUntil,
    now,
  );

  const checkpointPrompt = describeCheckpointPrompt(
    ticketRun.response,
    ticketState.waiting,
    checkpointAnswer,
    pausedUntil,
    now,
  );

  const messageField = describeMessageField(activeRunId, message, now);

  const stopping = activeRunId !== undefined && activeRunId === stoppingRunId;

  const panel = describeRunPanel(
    { ...ticketRun, ticketStuck: ticketState.stuck, pausedUntil, runSkill, stopping },
    now,
  );

  const roundPanel = describeRoundPanel(ticketRun.response, {
    ticketStatus,
    ticketNumber: number,
    roundRunId,
    stopping,
  });

  // The round panel carries its own Stop and ended note, so the run panel stays out of its way.
  const shownPanel: RunPanelDescription = roundPanel.kind === 'hidden' ? panel : { kind: 'hidden' };

  const stopActiveRun = () => {
    if (activeRunId !== undefined) void stop(activeRunId);
  };

  // A round that is up fills the lower panel. Once it has ended its note joins the stack.
  const roundPanelElement = <RoundPanel description={roundPanel} onStop={stopActiveRun} />;
  const roundEnded = roundPanel.kind === 'ended';

  return children({
    runBar: (
      <RunBar
        description={describeRunBar(ticketRun.response, ticketState, start, number, runSkill)}
        onRun={() => void run()}
      />
    ),
    stack: (
      <>
        <PermissionPrompt
          description={prompt}
          onAnswer={(decision) => {
            if (prompt.kind === 'shown') {
              void answer(
                {
                  runId: prompt.runId,
                  ...(prompt.waitingSince === undefined
                    ? {}
                    : { waitingSince: prompt.waitingSince }),
                },
                decision,
              );
            }
          }}
        />
        {roundEnded && roundPanelElement}
        <CheckpointPrompt
          description={checkpointPrompt}
          onDraftChange={(draft) => {
            if (checkpointPrompt.kind === 'shown') {
              setCheckpointAnswer((current) =>
                editCheckpointDraft(current, checkpointPrompt.runId, draft),
              );
            }
          }}
          onSend={() => {
            if (checkpointPrompt.kind === 'shown') {
              void sendCheckpointAnswer(checkpointPrompt.runId, checkpointPrompt.draft);
            }
          }}
        />
        <RunPanel description={shownPanel} />
      </>
    ),
    reset: (
      <ResetAction
        description={describeResetAction(ticketRun.response, ticketState, reset, number)}
        onReset={() => void resetToReady()}
      />
    ),
    lowerPanel: roundPanel.kind === 'shown' ? roundPanelElement : undefined,
    session: (
      <SessionPanel
        description={describeSessionPanel(shownPanel, session.view, ticketRun.response?.lastRun)}
        onRetry={retryRun}
        onStop={stopActiveRun}
        hidden={!sessionShown}
        footer={
          <MessageField
            {...messageField}
            onDraftChange={(draft) => {
              if (activeRunId !== undefined) setMessage(editMessageDraft(activeRunId, draft));
            }}
            onSend={() => {
              if (activeRunId !== undefined) void sendDraftMessage(activeRunId, messageField.draft);
            }}
          />
        }
        runStartedAt={(ticketRun.response?.activeRun ?? ticketRun.response?.lastRun)?.startedAt}
      >
        <SessionViewBody view={session.view} opened={session.opened} onToggle={session.toggle} />
      </SessionPanel>
    ),
  });
}
