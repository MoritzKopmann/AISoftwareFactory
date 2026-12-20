import { describe, expect, it } from 'vitest';
import type { LatestRun } from '../domain/types/latest-run.js';
import { ProjectNotFoundError } from '../errors/project-not-found-error.js';
import { RunAlreadyActiveError } from '../errors/run-already-active-error.js';
import { RunNotAvailableError } from '../errors/run-not-available-error.js';
import type { SchedulerProject } from '../port/project/project-port.js';
import {
  FakeProjectPort,
  FakeRunPort,
  FakeSkillPort,
  FakeUsagePort,
  repository,
} from '../../testing/fake-scheduler-ports.js';
import { AppRunService } from './app-run-service.js';
import { SessionStartGate } from './session-start-gate.js';

const startedAt = '2026-09-29T09:00:00.000Z';
const endedAt = '2026-09-29T09:30:00.000Z';
const defaultText = 'Run the latest main of this project in its normal mode.';

function buildSubject(
  options: {
    project?: SchedulerProject | undefined;
    runsBlocked?: ConstructorParameters<typeof FakeSkillPort>[0];
    pausedUntil?: string;
  } = {},
) {
  const runPort = new FakeRunPort();
  const usagePort = new FakeUsagePort();
  usagePort.pausedUntilValue = options.pausedUntil;
  const project =
    'project' in options
      ? options.project
      : { repository, onboarded: true, paused: false, vibeMode: false };
  const gate = new SessionStartGate(
    project === undefined ? { find: async () => undefined } : new FakeProjectPort(project),
    new FakeSkillPort(options.runsBlocked),
  );
  return { service: new AppRunService({ runPort, gate, usagePort }), runPort };
}

function latest(run: Partial<LatestRun> = {}): LatestRun {
  return { id: 'run-7', startedAt, answerHeld: false, ...run };
}

describe('AppRunService', () => {
  describe('press', () => {
    it('should start a session with the instruction when there is no application run', async () => {
      const { service, runPort } = buildSubject();

      const outcome = await service.press('octo/app', 'use the iPhone simulator');

      expect(runPort.startApplicationRequests).toEqual([
        { projectId: 'octo/app', instruction: 'use the iPhone simulator' },
      ]);
      expect(outcome).toEqual({ kind: 'started', run: { id: 'run-1', startedAt } });
    });

    it('should start without an instruction when none is given', async () => {
      const { service, runPort } = buildSubject();

      await service.press('octo/app');

      expect(runPort.startApplicationRequests).toEqual([{ projectId: 'octo/app' }]);
    });

    it.each(['stopped', 'crashed'] as const)(
      'should start fresh when the latest run ended %s',
      async (kind) => {
        const { service, runPort } = buildSubject();
        runPort.latestApplication = latest({
          endedAt,
          ending: kind === 'stopped' ? { kind } : { kind, reason: 'x' },
        });

        await service.press('octo/app', 'run it');

        expect(runPort.startApplicationRequests).toHaveLength(1);
        expect(runPort.calls.some((call) => call.startsWith('sendMessage'))).toBe(false);
      },
    );

    it('should push the instruction when the latest run is live', async () => {
      const { service, runPort } = buildSubject();
      runPort.latestApplication = latest();

      const outcome = await service.press('octo/app', 'add a second instance on Android');

      expect(runPort.calls).toContain('sendMessage run-7 add a second instance on Android');
      expect(outcome).toEqual({ kind: 'pushed' });
    });

    it('should return the resumed run when the latest run had ended', async () => {
      const { service, runPort } = buildSubject();
      runPort.latestApplication = latest({ endedAt, ending: { kind: 'finished' } });
      runPort.sentMessageResult = { id: 'run-8', startedAt };

      const outcome = await service.press('octo/app', 'switch to the release build');

      expect(outcome).toEqual({ kind: 'started', run: { id: 'run-8', startedAt } });
    });

    it('should send the default text when an existing session gets an empty press', async () => {
      const { service, runPort } = buildSubject();
      runPort.latestApplication = latest({ endedAt, ending: { kind: 'finished' } });

      await service.press('octo/app');

      expect(runPort.calls).toContain(`sendMessage run-7 ${defaultText}`);
    });

    it('should throw ProjectNotFoundError when the project is unknown', async () => {
      const { service, runPort } = buildSubject({ project: undefined });

      await expect(service.press('octo/none')).rejects.toThrow(ProjectNotFoundError);
      expect(runPort.calls).toEqual([]);
    });

    it.each([
      [
        'not onboarded',
        { project: { repository, onboarded: false, paused: false, vibeMode: false } },
        'The project is not onboarded',
      ],
      ['blocked by the skill check', { runsBlocked: { blocked: true as const, reason: 'X' } }, 'X'],
      ['in a usage pause', { pausedUntil: '14:30' }, 'Usage limit reached, resets at 14:30'],
    ])('should refuse with RunNotAvailableError when %s', async (_name, options, message) => {
      const { service, runPort } = buildSubject(options);

      await expect(service.press('octo/app')).rejects.toThrow(new RunNotAvailableError(message));
      expect(runPort.calls).toEqual([]);
    });

    it('should start when the project is paused', async () => {
      const { service, runPort } = buildSubject({
        project: { repository, onboarded: true, paused: true, vibeMode: false },
      });

      await service.press('octo/app');

      expect(runPort.startApplicationRequests).toHaveLength(1);
    });

    it('should pass RunAlreadyActiveError through when the start is refused', async () => {
      const { service, runPort } = buildSubject();
      runPort.startApplicationFailure = new RunAlreadyActiveError('busy');

      await expect(service.press('octo/app')).rejects.toThrow(RunAlreadyActiveError);
    });
  });

  describe('readSession', () => {
    it('should show the live application run only when ticket runs are active too', async () => {
      const { service, runPort } = buildSubject();
      runPort.activeTicketNumbers = [null, 12];
      runPort.activeRunIds = ['run-7', 'run-9'];
      runPort.activeWaitingFor = { kind: 'checkpoint', request: 'Pick' };
      runPort.activeWaitingSince = endedAt;

      const session = await service.readSession('octo/app');

      expect(session).toEqual({
        activeRun: {
          id: 'run-7',
          startedAt,
          answerHeld: false,
          waitingFor: { kind: 'checkpoint', request: 'Pick' },
          waitingSince: endedAt,
        },
      });
    });

    it('should show the last ended run when no application run is active', async () => {
      const { service, runPort } = buildSubject();
      runPort.latestApplication = latest({
        endedAt,
        ending: { kind: 'crashed', reason: 'build failed' },
      });

      const session = await service.readSession('octo/app');

      expect(session).toEqual({
        lastRun: {
          id: 'run-7',
          startedAt,
          answerHeld: false,
          endedAt,
          ending: { kind: 'crashed', reason: 'build failed' },
        },
      });
    });

    it('should return an empty session when there is no application run', async () => {
      const { service } = buildSubject();

      expect(await service.readSession('octo/app')).toEqual({});
    });
  });
});
