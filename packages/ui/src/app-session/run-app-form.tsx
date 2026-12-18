import { useState } from 'react';
import type { LiveUpdates } from '../live/live-updates.js';
import {
  describeRunAppForm,
  type RunAppFormDescription,
  type RunAppPress,
} from './describe-run-app-form.js';
import { pressRunApp } from './press-run-app.js';
import { useAppSession } from './use-app-session.js';

const SESSION_TAB = 'aisf-app-session';
const INSTRUCTION_MAX_LENGTH = 10000;

export function RunAppForm({
  liveUpdates,
  projectId,
}: {
  readonly liveUpdates: LiveUpdates;
  readonly projectId: string;
}) {
  const { poll } = useAppSession(liveUpdates, projectId);
  const [text, setText] = useState('');
  const [press, setPress] = useState<RunAppPress>({ kind: 'idle' });
  const description = describeRunAppForm(press, hasSession(poll.response), projectId);

  const submit = async () => {
    if (description.busy) return;
    setPress({ kind: 'pressing' });
    const outcome = await pressRunApp(
      projectId,
      text,
      (url, requestInit) => fetch(url, requestInit),
      (url) => void window.open(url, SESSION_TAB),
    );
    if (outcome.kind === 'opened') setText('');
    setPress(outcome.kind === 'opened' ? { kind: 'idle' } : outcome);
  };

  return (
    <RunAppFormView
      text={text}
      description={description}
      onTextChange={setText}
      onSubmit={() => void submit()}
    />
  );
}

function hasSession(response: { activeRun?: unknown; lastRun?: unknown } | undefined): boolean {
  return response?.activeRun !== undefined || response?.lastRun !== undefined;
}

export function RunAppFormView({
  text,
  description,
  onTextChange,
  onSubmit,
}: {
  readonly text: string;
  readonly description: RunAppFormDescription;
  readonly onTextChange: (text: string) => void;
  readonly onSubmit: () => void;
}) {
  const { busy, error, sessionHref } = description;
  return (
    <form
      className="run-app-form"
      aria-busy={busy ? 'true' : undefined}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <label>
        <span className="label">Run app</span>
        <textarea
          rows={3}
          maxLength={INSTRUCTION_MAX_LENGTH}
          placeholder="Instruction, optional: device, commit, setting, mode"
          value={text}
          readOnly={busy}
          onChange={(event) => onTextChange(event.target.value)}
        />
        <span className="sm">Empty runs latest main in normal mode.</span>
      </label>
      <div className="run-app-actions">
        <button className="btn" type="submit" aria-disabled={busy ? 'true' : undefined}>
          {busy ? (
            <>
              <span className="shape s-flow" aria-hidden="true">
                ●
              </span>
              Starting…
            </>
          ) : (
            'Run app'
          )}
        </button>
        {sessionHref !== undefined && (
          <a className="sm run-app-link" href={sessionHref} target={SESSION_TAB}>
            Open session
            <span className="mono" aria-hidden="true">
              ↗
            </span>
          </a>
        )}
      </div>
      {error !== undefined && (
        <div className="err" role="alert">
          <span className="shape s-danger" aria-hidden="true">
            ■
          </span>
          <p>{error.message}</p>
          {error.status !== undefined && <p className="sm mono">{error.status}</p>}
        </div>
      )}
    </form>
  );
}
