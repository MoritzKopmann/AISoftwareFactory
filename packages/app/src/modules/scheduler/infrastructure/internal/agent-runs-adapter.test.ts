import { describe, expect, it } from 'vitest';
import { RunAlreadyActiveError } from '../../business/errors/run-already-active-error.js';
import { RunNotAnswerableError } from '../../business/errors/run-not-answerable-error.js';
import { FakeAgentRunsApi, buildRunDto } from '../../testing/fake-scheduler-apis.js';
import { AgentRunsAdapter } from './agent-runs-adapter.js';

const request = {
  projectId: 'moritz/aisf',
  ticketNumber: 138,
  ticketTitle: 'Add login',
  status: 'ready' as const,
  types: [],
};

describe('AgentRunsAdapter', () => {
  describe('start', () => {
    it('should return the started run when agent runs starts it', async () => {
      const port = new AgentRunsAdapter(new FakeAgentRunsApi());

      expect(await port.start(request)).toMatchObject({ id: 'run-1' });
    });

    it('should pass the parent number and afk mode on when the request carries a parent', async () => {
      const agentRuns = new FakeAgentRunsApi();

      await new AgentRunsAdapter(agentRuns).start({ ...request, parentNumber: 40 });

      expect(agentRuns.startRequests).toEqual([{ ...request, parentNumber: 40, mode: 'afk' }]);
    });

    it('should throw RunAlreadyActiveError when agent runs reports a run already active', async () => {
      const agentRuns = new FakeAgentRunsApi();
      agentRuns.startResult = { kind: 'already-active', message: 'busy' };

      await expect(new AgentRunsAdapter(agentRuns).start(request)).rejects.toThrow(
        new RunAlreadyActiveError('busy'),
      );
    });
  });

  describe('startApplication', () => {
    it('should return the started run when agent runs starts the application run', async () => {
      const agentRuns = new FakeAgentRunsApi();
      agentRuns.startApplicationResult = {
        kind: 'started',
        run: buildRunDto({ id: 'run-7', startedAt: '2026-09-29T12:00:00.000Z' }),
      };

      const started = await new AgentRunsAdapter(agentRuns).startApplication({
        projectId: 'octo/app',
        instruction: 'use the iPhone simulator',
      });

      expect(started).toMatchObject({ id: 'run-7', startedAt: '2026-09-29T12:00:00.000Z' });
      expect(agentRuns.startApplicationRequests).toEqual([
        { projectId: 'octo/app', instruction: 'use the iPhone simulator' },
      ]);
    });

    it('should pass no instruction key on when the request has none', async () => {
      const agentRuns = new FakeAgentRunsApi();

      await new AgentRunsAdapter(agentRuns).startApplication({ projectId: 'octo/app' });

      expect(agentRuns.startApplicationRequests).toEqual([{ projectId: 'octo/app' }]);
      expect('instruction' in (agentRuns.startApplicationRequests[0] ?? {})).toBe(false);
    });

    it('should throw RunAlreadyActiveError when agent runs reports an application run active', async () => {
      const agentRuns = new FakeAgentRunsApi();
      agentRuns.startApplicationResult = {
        kind: 'already-active',
        message: 'The app session is running',
      };

      await expect(
        new AgentRunsAdapter(agentRuns).startApplication({ projectId: 'octo/app' }),
      ).rejects.toThrow(new RunAlreadyActiveError('The app session is running'));
    });
  });

  describe('latestApplicationRun', () => {
    it('should return the latest run when agent runs has an application run', async () => {
      const agentRuns = new FakeAgentRunsApi();
      agentRuns.latestApplication = buildRunDto({
        id: 'run-9',
        answerHeld: false,
        endedAt: '2026-09-29T10:00:00.000Z',
        ending: { kind: 'finished' },
      });

      const latest = await new AgentRunsAdapter(agentRuns).latestApplicationRun('octo/app');

      expect(latest).toMatchObject({
        id: 'run-9',
        startedAt: '2026-09-29T09:00:00.000Z',
        answerHeld: false,
        endedAt: '2026-09-29T10:00:00.000Z',
        ending: { kind: 'finished' },
      });
    });

    it('should return undefined when the project has no application run', async () => {
      const latest = await new AgentRunsAdapter(new FakeAgentRunsApi()).latestApplicationRun(
        'octo/app',
      );

      expect(latest).toBeUndefined();
    });
  });

  describe('answer', () => {
    it('should return the resumed run when agent runs answers it', async () => {
      const port = new AgentRunsAdapter(new FakeAgentRunsApi());

      expect(await port.answer('r1', { kind: 'checkpoint', text: 'A' })).toMatchObject({
        id: 'run-2',
      });
    });

    it('should throw RunAlreadyActiveError when agent runs reports a run already active', async () => {
      const agentRuns = new FakeAgentRunsApi();
      agentRuns.answerResult = { kind: 'already-active', message: 'busy' };

      await expect(
        new AgentRunsAdapter(agentRuns).answer('r1', { kind: 'checkpoint', text: 'A' }),
      ).rejects.toThrow(RunAlreadyActiveError);
    });

    it('should throw RunNotAnswerableError when agent runs finds the run not resumable', async () => {
      const agentRuns = new FakeAgentRunsApi();
      agentRuns.answerResult = { kind: 'not-resumable', message: 'gone' };

      await expect(
        new AgentRunsAdapter(agentRuns).answer('r1', { kind: 'checkpoint', text: 'A' }),
      ).rejects.toThrow(new RunNotAnswerableError('gone'));
    });
  });

  describe('sendMessage', () => {
    it('should return undefined when agent runs pushed the message', async () => {
      const port = new AgentRunsAdapter(new FakeAgentRunsApi());

      expect(await port.sendMessage('run-1', 'x')).toBeUndefined();
    });

    it('should return the started run when agent runs resumed the run', async () => {
      const agentRuns = new FakeAgentRunsApi();
      agentRuns.sendMessageResult = {
        kind: 'resumed',
        run: buildRunDto({ id: 'run-2', startedAt: '2026-09-29T11:00:00.000Z' }),
      };

      expect(await new AgentRunsAdapter(agentRuns).sendMessage('run-1', 'x')).toEqual({
        id: 'run-2',
        startedAt: '2026-09-29T11:00:00.000Z',
      });
    });

    it('should throw RunNotAnswerableError when agent runs finds the run not resumable', async () => {
      const agentRuns = new FakeAgentRunsApi();
      agentRuns.sendMessageResult = { kind: 'not-resumable', message: 'gone' };

      await expect(new AgentRunsAdapter(agentRuns).sendMessage('run-1', 'x')).rejects.toThrow(
        new RunNotAnswerableError('gone'),
      );
    });

    it('should throw RunAlreadyActiveError when agent runs reports a run already active', async () => {
      const agentRuns = new FakeAgentRunsApi();
      agentRuns.sendMessageResult = { kind: 'already-active', message: 'busy' };

      await expect(new AgentRunsAdapter(agentRuns).sendMessage('run-1', 'x')).rejects.toThrow(
        new RunAlreadyActiveError('busy'),
      );
    });
  });

  describe('heldMessage', () => {
    it('should return undefined when agent runs holds no message', async () => {
      const port = new AgentRunsAdapter(new FakeAgentRunsApi());

      expect(await port.heldMessage('run-1')).toBeUndefined();
    });

    it('should return the text when agent runs holds a message', async () => {
      const agentRuns = new FakeAgentRunsApi();
      agentRuns.held = 'hello';

      expect(await new AgentRunsAdapter(agentRuns).heldMessage('run-1')).toBe('hello');
    });
  });

  describe('pausedRuns', () => {
    it('should carry the held answer when the paused run has one', async () => {
      const agentRuns = new FakeAgentRunsApi();
      agentRuns.paused = [
        { runId: 'run-1', ticketNumber: 7, heldAnswer: { kind: 'checkpoint', text: 'yes' } },
      ];

      expect(await new AgentRunsAdapter(agentRuns).pausedRuns('owner/name')).toEqual([
        { runId: 'run-1', ticketNumber: 7, heldAnswer: { kind: 'checkpoint', text: 'yes' } },
      ]);
    });

    it('should leave the held answer out when the paused run has none', async () => {
      const agentRuns = new FakeAgentRunsApi();
      agentRuns.paused = [{ runId: 'run-1', ticketNumber: 7, heldAnswer: null }];

      const [run] = await new AgentRunsAdapter(agentRuns).pausedRuns('owner/name');

      expect(run).toEqual({ runId: 'run-1', ticketNumber: 7 });
      expect(run).not.toHaveProperty('heldAnswer');
    });
  });

  describe('holdAnswer', () => {
    it('should hand the answer to agent runs when an answer is held', async () => {
      const agentRuns = new FakeAgentRunsApi();

      await new AgentRunsAdapter(agentRuns).holdAnswer('run-1', {
        kind: 'permission',
        decision: 'allow',
      });

      expect(agentRuns.calls).toEqual([
        'holdAnswer run-1 {"kind":"permission","decision":"allow"}',
      ]);
    });
  });

  describe('resumePaused', () => {
    it('should return the started run when agent runs resumes it', async () => {
      const port = new AgentRunsAdapter(new FakeAgentRunsApi());

      expect(await port.resumePaused('run-1')).toMatchObject({ id: 'run-2' });
    });

    it('should throw RunAlreadyActiveError when agent runs reports a run already active', async () => {
      const agentRuns = new FakeAgentRunsApi();
      agentRuns.resumeResult = { kind: 'already-active', message: 'busy' };

      await expect(new AgentRunsAdapter(agentRuns).resumePaused('run-1')).rejects.toThrow(
        RunAlreadyActiveError,
      );
    });

    it('should throw RunNotAnswerableError when agent runs finds the run not resumable', async () => {
      const agentRuns = new FakeAgentRunsApi();
      agentRuns.resumeResult = { kind: 'not-resumable', message: 'gone' };

      await expect(new AgentRunsAdapter(agentRuns).resumePaused('run-1')).rejects.toThrow(
        RunNotAnswerableError,
      );
    });
  });

  it('should report the answer held when the latest run has one held', async () => {
    const agentRuns = new FakeAgentRunsApi();
    agentRuns.latest = buildRunDto({ answerHeld: true });

    const latest = await new AgentRunsAdapter(agentRuns).latestRun('owner/name', 7);

    expect(latest?.answerHeld).toBe(true);
  });

  it('should report the answer held when an active run has one held', async () => {
    const agentRuns = new FakeAgentRunsApi();
    agentRuns.activeRunDtos = [buildRunDto({ ticketNumber: 7, answerHeld: true })];

    const [active] = await new AgentRunsAdapter(agentRuns).activeRuns('owner/name');

    expect(active?.run.answerHeld).toBe(true);
  });

  it('should return the run record when agent runs finds the run', async () => {
    const agentRuns = new FakeAgentRunsApi();
    agentRuns.record = buildRunDto({ id: 'r1' });

    expect(await new AgentRunsAdapter(agentRuns).findRun('r1')).toMatchObject({ id: 'r1' });
  });
});
