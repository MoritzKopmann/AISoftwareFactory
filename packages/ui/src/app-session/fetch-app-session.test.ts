import { describe, expect, it } from 'vitest';
import { fetchAppSession } from './fetch-app-session.js';

describe('fetchAppSession', () => {
  it('should return the answer when the read answers 200', async () => {
    const body = {
      activeRun: { id: 'r2', startedAt: '2026-12-08T10:00:00Z', answerHeld: false },
      lastRun: {
        id: 'r1',
        startedAt: '2026-12-08T09:00:00Z',
        endedAt: '2026-12-08T09:30:00Z',
        answerHeld: false,
        ending: { kind: 'finished' },
      },
    };
    const urls: string[] = [];

    const outcome = await fetchAppSession('acme/shop', (url) => {
      urls.push(url);
      return Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
    });

    expect(outcome).toEqual({ kind: 'answer', response: body });
    expect(urls).toEqual(['/api/projects/acme/shop/app-session']);
  });

  it('should return request-failed when the read answers not ok', async () => {
    const outcome = await fetchAppSession('acme/shop', () =>
      Promise.resolve(new Response('{}', { status: 500 })),
    );

    expect(outcome).toEqual({ kind: 'request-failed' });
  });

  it('should return request-failed when the request fails', async () => {
    const outcome = await fetchAppSession('acme/shop', () =>
      Promise.reject(new TypeError('Failed to fetch')),
    );

    expect(outcome).toEqual({ kind: 'request-failed' });
  });
});
