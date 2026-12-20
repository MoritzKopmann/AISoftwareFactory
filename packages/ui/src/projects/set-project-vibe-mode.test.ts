import { describe, expect, it } from 'vitest';
import type { ProjectResponse } from '@aisf/app/api-schemas/projects-schemas.js';
import { setProjectVibeMode } from './set-project-vibe-mode.js';

const project: ProjectResponse = {
  id: 'o/n',
  repository: { owner: 'o', name: 'n' },
  checkoutPath: '/checkouts/n',
  addedAt: '2026-01-01T00:00:00Z',
  paused: false,
  vibeMode: true,
  contract: { passed: true, missingSlots: [], missingKeys: [] },
};

describe('setProjectVibeMode', () => {
  it("should patch the project's route with the vibeMode flag as JSON when called", async () => {
    const requests: { url: string; requestInit: RequestInit }[] = [];
    await setProjectVibeMode('o/n', true, (url, requestInit) => {
      requests.push({ url, requestInit });
      return Promise.resolve(Response.json(project));
    });

    expect(requests).toEqual([
      {
        url: '/api/projects/o/n',
        requestInit: {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: '{"vibeMode":true}',
        },
      },
    ]);
  });

  it('should return saved with the returned project when the route answers 200', async () => {
    const outcome = await setProjectVibeMode('o/n', true, () =>
      Promise.resolve(Response.json(project)),
    );

    expect(outcome).toEqual({ kind: 'saved', project });
  });

  it("should return failed with the server's message and the status when the route answers 500", async () => {
    const outcome = await setProjectVibeMode('o/n', true, () =>
      Promise.resolve(Response.json({ message: 'Boom.' }, { status: 500 })),
    );

    expect(outcome).toEqual({ kind: 'failed', message: 'Boom.', status: 500 });
  });

  it('should return failed without a status when the request throws', async () => {
    const outcome = await setProjectVibeMode('o/n', true, () =>
      Promise.reject(new TypeError('offline')),
    );

    expect(outcome).toEqual({ kind: 'failed', message: "Can't reach aisf." });
  });
});
