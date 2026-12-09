import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AppSessionResponse } from '@aisf/app/api-schemas/app-session-schemas.js';
import { describeCheckpointPrompt } from '../tickets/describe-checkpoint-prompt.js';
import { describeMessageField } from '../tickets/describe-message-field.js';
import { describePermissionPrompt } from '../tickets/describe-permission-prompt.js';
import { AppSessionView } from './app-session-page.js';

const now = new Date('2026-12-08T10:00:00Z');
const noop = () => undefined;

function render(response: AppSessionResponse): string {
  const message = describeMessageField(
    response.activeRun?.id ?? response.lastRun?.id,
    undefined,
    now,
  );
  return renderToStaticMarkup(
    <AppSessionView
      projectId="acme/shop"
      poll={{ response, lastPollFailed: false }}
      sessionView={{ kind: 'waiting' }}
      opened={new Set()}
      stopping={false}
      pausedUntil={undefined}
      permission={describePermissionPrompt(response, true, { kind: 'idle' }, undefined, now)}
      checkpoint={describeCheckpointPrompt(response, true, undefined, undefined, now)}
      messageField={message}
      now={now}
      onToggle={noop}
      onRetry={noop}
      onStop={noop}
      onPermissionAnswer={noop}
      onCheckpointDraftChange={noop}
      onCheckpointSend={noop}
      onMessageDraftChange={noop}
      onMessageSend={noop}
    />,
  );
}

const live = { id: 'r2', startedAt: '2026-12-08T09:55:00Z', answerHeld: false };
const ended = {
  id: 'r1',
  startedAt: '2026-12-08T09:00:00Z',
  endedAt: '2026-12-08T09:30:00Z',
  answerHeld: false,
  ending: { kind: 'finished' } as const,
};

describe('AppSessionView', () => {
  it('should show Stop when a turn is live', () => {
    expect(render({ activeRun: live })).toContain('>Stop<');
  });

  it('should show no Stop when no turn is live', () => {
    expect(render({ lastRun: ended })).not.toContain('>Stop<');
  });

  it('should take a message when the session has ended', () => {
    expect(render({ lastRun: ended })).toContain('placeholder="Message the agent"');
  });

  it('should show the checkpoint request when the live run waits for one', () => {
    const markup = render({
      activeRun: { ...live, waitingFor: { kind: 'checkpoint', request: 'Which device?' } },
    });

    expect(markup).toContain('Which device?');
  });

  it('should link back to the project page with the repo name when rendered', () => {
    const markup = render({ lastRun: ended });

    expect(markup).toContain('href="#/projects/acme/shop"');
    expect(markup).toContain('shop</a>');
  });

  it('should show the title and the repo id in the head bar when rendered', () => {
    const markup = render({ lastRun: ended });

    expect(markup).toContain('<h1>Application session</h1>');
    expect(markup).toContain('acme/shop</span>');
  });

  it('should put the checkpoint prompt above the session panel when the run waits for one', () => {
    const markup = render({
      activeRun: { ...live, waitingFor: { kind: 'checkpoint', request: 'Which device?' } },
    });

    expect(markup.indexOf('Which device?')).toBeLessThan(markup.indexOf('id="ticket-session"'));
  });
});
