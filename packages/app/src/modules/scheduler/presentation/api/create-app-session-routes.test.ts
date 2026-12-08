import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';
import type { AppRunPressOutcome } from '../../business/domain/types/app-run-press-outcome.js';
import type { AppSession } from '../../business/domain/types/app-session.js';
import { ProjectNotFoundError } from '../../business/errors/project-not-found-error.js';
import { RunNotAvailableError } from '../../business/errors/run-not-available-error.js';
import type { AppRunService } from '../../business/service/app-run-service.js';
import {
  appSessionPushedResponseSchema,
  appSessionResponseSchema,
} from '../dto/api/app-session-schemas.js';
import { startedRunResponseSchema } from '../dto/api/runs-schemas.js';
import { createAppSessionRoutes } from './create-app-session-routes.js';

type AppSessions = Pick<AppRunService, 'press' | 'readSession'>;

class FakeAppSessions implements AppSessions {
  outcome: AppRunPressOutcome = { kind: 'pushed' };
  session: AppSession = {};
  failure: Error | undefined;
  readonly presses: unknown[][] = [];

  async press(...args: [string, string?]): Promise<AppRunPressOutcome> {
    this.presses.push(args);
    if (this.failure !== undefined) {
      throw this.failure;
    }
    return this.outcome;
  }

  async readSession(): Promise<AppSession> {
    return this.session;
  }
}

function app(sessions: AppSessions): Hono {
  return new Hono().route('/projects', createAppSessionRoutes(sessions));
}

function post(sessions: AppSessions, body: string, path = 'octo/app'): Promise<Response> {
  return Promise.resolve(
    app(sessions).request(`/projects/${path}/app-session`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
    }),
  );
}

describe('createAppSessionRoutes', () => {
  describe('POST', () => {
    it('should answer 201 with the run when the press starts a run', async () => {
      const sessions = new FakeAppSessions();
      sessions.outcome = {
        kind: 'started',
        run: { id: 'run-1', startedAt: '2026-12-02T10:00:00Z' },
      };

      const response = await post(sessions, '{"instruction":"use the iPhone simulator"}');

      expect(response.status).toBe(201);
      expect(startedRunResponseSchema.parse(await response.json())).toEqual({
        id: 'run-1',
        startedAt: '2026-12-02T10:00:00Z',
      });
      expect(sessions.presses).toEqual([['octo/app', 'use the iPhone simulator']]);
    });

    it('should answer 202 pushed when a live session took the message', async () => {
      const sessions = new FakeAppSessions();

      const response = await post(sessions, '{}');

      expect(response.status).toBe(202);
      expect(appSessionPushedResponseSchema.parse(await response.json())).toEqual({
        kind: 'pushed',
      });
    });

    it('should trim the instruction when it has surrounding spaces', async () => {
      const sessions = new FakeAppSessions();

      await post(sessions, '{"instruction":"  run on Android  "}');

      expect(sessions.presses).toEqual([['octo/app', 'run on Android']]);
    });

    it.each(['{}', '{"instruction":""}', '{"instruction":"   "}'])(
      'should press without an instruction when the body is %s',
      async (body) => {
        const sessions = new FakeAppSessions();

        await post(sessions, body);

        expect(sessions.presses).toEqual([['octo/app']]);
      },
    );

    it('should press when the instruction is at the limit', async () => {
      const sessions = new FakeAppSessions();

      const response = await post(sessions, JSON.stringify({ instruction: 'x'.repeat(10_000) }));

      expect(response.status).toBe(202);
      expect(sessions.presses).toHaveLength(1);
    });

    it.each([JSON.stringify({ instruction: 'x'.repeat(10_001) }), '{"instruction":5}', 'not json'])(
      'should answer 400 and not press when the body is bad',
      async (body) => {
        const sessions = new FakeAppSessions();

        const response = await post(sessions, body);

        expect(response.status).toBe(400);
        expect(await response.json()).toEqual({ message: expect.any(String) });
        expect(sessions.presses).toEqual([]);
      },
    );

    it('should answer 404 when the project is unknown', async () => {
      const sessions = new FakeAppSessions();
      sessions.failure = new ProjectNotFoundError('Project octo/none is not registered');

      const response = await post(sessions, '{}', 'octo/none');

      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ message: 'Project octo/none is not registered' });
    });

    it('should answer 409 when the project is not available', async () => {
      const sessions = new FakeAppSessions();
      sessions.failure = new RunNotAvailableError('The project is not onboarded');

      const response = await post(sessions, '{}');

      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({ message: 'The project is not onboarded' });
    });

    it('should rethrow when the error is not a domain error', async () => {
      const sessions = new FakeAppSessions();
      sessions.failure = new Error('boom');

      const response = await post(sessions, '{}');

      expect(response.status).toBe(500);
    });
  });

  describe('GET', () => {
    function get(sessions: AppSessions): Promise<Response> {
      return Promise.resolve(app(sessions).request('/projects/octo/app/app-session'));
    }

    it('should answer the active run with its wait when a live run waits', async () => {
      const sessions = new FakeAppSessions();
      sessions.session = {
        activeRun: {
          id: 'run-7',
          startedAt: '2026-12-02T10:00:00Z',
          answerHeld: false,
          waitingFor: { kind: 'permission-needed', toolName: 'Bash', toolInput: { command: 'ls' } },
        },
      };

      const response = await get(sessions);

      expect(response.status).toBe(200);
      const body = appSessionResponseSchema.parse(await response.json());
      expect(body.activeRun?.id).toBe('run-7');
      expect(body.activeRun?.waitingFor).toEqual({
        kind: 'permission-needed',
        toolName: 'Bash',
        toolInput: { command: 'ls' },
      });
    });

    it('should answer the ending when the last run crashed', async () => {
      const sessions = new FakeAppSessions();
      sessions.session = {
        lastRun: {
          id: 'run-7',
          startedAt: '2026-12-02T10:00:00Z',
          answerHeld: false,
          endedAt: '2026-12-02T10:05:00Z',
          ending: { kind: 'crashed', reason: 'build failed' },
        },
      };

      const body = appSessionResponseSchema.parse(await (await get(sessions)).json());

      expect(body.lastRun?.ending).toEqual({ kind: 'crashed', reason: 'build failed' });
    });

    it('should answer an empty object when there is no application run', async () => {
      const response = await get(new FakeAppSessions());

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({});
    });
  });
});
