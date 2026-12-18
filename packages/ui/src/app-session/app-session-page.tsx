import { useEffect, useState, type ReactNode } from 'react';
import type { LiveUpdates } from '../live/live-updates.js';
import { answerCheckpoint } from '../tickets/answer-checkpoint.js';
import { answerPermissionPrompt } from '../tickets/answer-permission-prompt.js';
import { CheckpointPrompt } from '../tickets/checkpoint-prompt.js';
import {
  describeCheckpointPrompt,
  type CheckpointPromptDescription,
  settleCheckpointAnswer,
  type CheckpointAnswer,
} from '../tickets/describe-checkpoint-prompt.js';
import {
  describeMessageField,
  type MessageFieldDescription,
  editMessageDraft,
  type MessageDraft,
} from '../tickets/describe-message-field.js';
import {
  describePermissionPrompt,
  type PermissionPromptDescription,
  settlePermissionAnswer,
  type PermissionAnswer,
  type PermissionDecision,
  type PermissionWait,
} from '../tickets/describe-permission-prompt.js';
import { describeRunPanel } from '../tickets/describe-run-panel.js';
import { describeSessionPanel } from '../tickets/describe-session-panel.js';
import { editCheckpointDraft } from '../tickets/edit-checkpoint-draft.js';
import type { SessionView } from '../tickets/fold-session-view.js';
import { MessageField, type MessageFieldCopy } from '../tickets/message-field.js';
import { PermissionPrompt } from '../tickets/permission-prompt.js';
import { RunPanel } from '../tickets/run-panel.js';
import { sendMessage } from '../tickets/send-message.js';
import { SessionPanel } from '../tickets/session-panel.js';
import { SessionViewBody } from '../tickets/session-view.js';
import { stopTicketRun } from '../tickets/stop-ticket-run.js';
import { useSessionView } from '../tickets/use-session-view.js';
import type { SessionRunsResponse, TicketRunPoll } from '../tickets/fold-ticket-run-poll.js';
import { useAppSession } from './use-app-session.js';

type AppSessionPageProps = {
  readonly liveUpdates: LiveUpdates;
  readonly projectId: string;
  readonly pausedUntil: string | undefined;
};

export function AppSessionPage({ liveUpdates, projectId, pausedUntil }: AppSessionPageProps) {
  const { poll, retry } = useAppSession(liveUpdates, projectId);
  const session = useSessionView(liveUpdates, `/api/projects/${projectId}/app-session/session`, {
    kind: 'app-session',
    projectId,
  });
  const [stoppingRunId, setStoppingRunId] = useState<string | undefined>(undefined);
  const [permissionAnswer, setPermissionAnswer] = useState<PermissionAnswer>({ kind: 'idle' });
  const [checkpointAnswer, setCheckpointAnswer] = useState<CheckpointAnswer | undefined>(undefined);
  const [message, setMessage] = useState<MessageDraft | undefined>(undefined);
  const activeRunId = poll.response?.activeRun?.id;
  // A message goes to the live run, else resumes the last one, whatever its ending.
  const messageRunId = activeRunId ?? poll.response?.lastRun?.id;

  useEffect(() => {
    setPermissionAnswer((current) => settlePermissionAnswer(current, poll.response));
  }, [poll.response]);

  useEffect(() => {
    setCheckpointAnswer((current) => settleCheckpointAnswer(current, poll.response));
  }, [poll.response]);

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

  const now = new Date();
  const checkpointPrompt = describeCheckpointPrompt(
    poll.response,
    true,
    checkpointAnswer,
    pausedUntil,
    now,
  );

  return (
    <AppSessionView
      projectId={projectId}
      poll={poll}
      sessionView={session.view}
      opened={session.opened}
      stopping={activeRunId !== undefined && activeRunId === stoppingRunId}
      pausedUntil={pausedUntil}
      permission={describePermissionPrompt(poll.response, true, permissionAnswer, pausedUntil, now)}
      checkpoint={checkpointPrompt}
      messageField={describeMessageField(messageRunId, message, now)}
      now={now}
      onToggle={session.toggle}
      onRetry={retry}
      onStop={() => {
        if (activeRunId !== undefined) void stop(activeRunId);
      }}
      onPermissionAnswer={(wait, decision) => void answer(wait, decision)}
      onCheckpointDraftChange={(runId, draft) =>
        setCheckpointAnswer((current) => editCheckpointDraft(current, runId, draft))
      }
      onCheckpointSend={(runId, draft) => void sendCheckpointAnswer(runId, draft)}
      onMessageDraftChange={(draft) => {
        if (messageRunId !== undefined) setMessage(editMessageDraft(messageRunId, draft));
      }}
      onMessageSend={() => {
        if (messageRunId !== undefined) void sendDraftMessage(messageRunId, messageDraft(message));
      }}
    />
  );
}

function messageDraft(message: MessageDraft | undefined): string {
  return message?.draft ?? '';
}

type AppSessionViewProps = {
  readonly projectId: string;
  readonly poll: TicketRunPoll<SessionRunsResponse>;
  readonly sessionView: SessionView;
  readonly opened: ReadonlySet<string>;
  readonly stopping: boolean;
  readonly pausedUntil: string | undefined;
  readonly permission: PermissionPromptDescription;
  readonly checkpoint: CheckpointPromptDescription;
  readonly messageField: MessageFieldDescription;
  readonly now: Date;
  readonly onToggle: (key: string) => void;
  readonly onRetry: () => void;
  readonly onStop: () => void;
  readonly onPermissionAnswer: (wait: PermissionWait, decision: PermissionDecision) => void;
  readonly onCheckpointDraftChange: (runId: string, draft: string) => void;
  readonly onCheckpointSend: (runId: string, draft: string) => void;
  readonly onMessageDraftChange: (draft: string) => void;
  readonly onMessageSend: () => void;
};

const messageFieldCopy: MessageFieldCopy = {
  noRunPlaceholder: 'No session yet',
  noRunHint: 'No session yet. Run app on the project page starts one.',
  endedHint: 'Sending resumes the session.',
};

function hasEndedRun(response: SessionRunsResponse | undefined): boolean {
  return response?.activeRun === undefined && response?.lastRun !== undefined;
}

/** The application session page: head bar, then one column of prompts, ended note and the session panel with its message field. */
export function AppSessionView(props: AppSessionViewProps): ReactNode {
  const { poll, permission, checkpoint } = props;
  const panel = describeRunPanel(
    { ...poll, stopping: props.stopping, pausedUntil: props.pausedUntil },
    props.now,
  );
  const repoName = props.projectId.split('/').at(-1);
  const runStartedAt = (poll.response?.activeRun ?? poll.response?.lastRun)?.startedAt;
  return (
    <main className="page ticket-page">
      <header className="app-bar">
        <a className="app-bar-back" href={`#/projects/${props.projectId}`}>
          ← {repoName}
        </a>
        <div className="app-bar-title">
          <h1>Application session</h1>
          <span className="app-bar-repo">{props.projectId}</span>
        </div>
      </header>
      <div className="as-stack">
        <PermissionPrompt
          description={permission}
          onAnswer={(decision) => {
            if (permission.kind === 'shown') {
              props.onPermissionAnswer(
                {
                  runId: permission.runId,
                  ...(permission.waitingSince === undefined
                    ? {}
                    : { waitingSince: permission.waitingSince }),
                },
                decision,
              );
            }
          }}
        />
        <CheckpointPrompt
          description={checkpoint}
          onDraftChange={(draft) => {
            if (checkpoint.kind === 'shown') props.onCheckpointDraftChange(checkpoint.runId, draft);
          }}
          onSend={() => {
            if (checkpoint.kind === 'shown') {
              props.onCheckpointSend(checkpoint.runId, checkpoint.draft);
            }
          }}
        />
        <RunPanel description={panel} />
        <SessionPanel
          description={describeSessionPanel(panel, props.sessionView, poll.response?.lastRun)}
          onRetry={props.onRetry}
          onStop={props.onStop}
          runStartedAt={runStartedAt}
          footer={
            <MessageField
              {...props.messageField}
              ended={hasEndedRun(poll.response)}
              copy={messageFieldCopy}
              onDraftChange={props.onMessageDraftChange}
              onSend={props.onMessageSend}
            />
          }
        >
          <SessionViewBody
            view={props.sessionView}
            opened={props.opened}
            onToggle={props.onToggle}
            noSession={
              <div className="as-none">
                <p className="sv-line">No application session yet</p>
                <p className="sm">Press Run app on the project page to start one. It opens here.</p>
                <a className="btn as-none-link" href={`#/projects/${props.projectId}`}>
                  Go to {repoName}
                </a>
              </div>
            }
          />
        </SessionPanel>
      </div>
    </main>
  );
}
