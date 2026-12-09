import { describe, expect, it } from 'vitest';
import { pressRunApp } from './press-run-app.js';

const answer = (status: number, body: unknown) => () =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

function build() {
  const opened: string[] = [];
  const posted: { url: string; method: string | undefined; body: unknown }[] = [];
  const request =
    (respond: () => Promise<Response>) =>
    (url: string, init: RequestInit): Promise<Response> => {
      posted.push({ url, method: init.method, body: init.body });
      return respond();
    };
  return { opened, posted, request, openTab: (url: string) => void opened.push(url) };
}

describe('pressRunApp', () => {
  it('should post the trimmed instruction and open the session when the press starts a run', async () => {
    const { opened, posted, request, openTab } = build();

    const outcome = await pressRunApp(
      'acme/shop',
      '  device: pixel  ',
      request(answer(201, { id: 'r1', startedAt: '2026-12-08T10:00:00Z' })),
      openTab,
    );

    expect(outcome).toEqual({ kind: 'opened' });
    expect(posted).toEqual([
      {
        url: '/api/projects/acme/shop/app-session',
        method: 'POST',
        body: JSON.stringify({ instruction: 'device: pixel' }),
      },
    ]);
    expect(opened).toEqual(['#/projects/acme/shop/app']);
  });

  it('should post an empty body when the field holds only spaces', async () => {
    const { posted, request, openTab } = build();

    await pressRunApp('acme/shop', '   ', request(answer(201, { id: 'r1' })), openTab);

    expect(posted[0]?.body).toBe('{}');
  });

  it('should open the session when a live session took the message', async () => {
    const { opened, request, openTab } = build();

    const outcome = await pressRunApp(
      'acme/shop',
      'x',
      request(answer(202, { kind: 'pushed' })),
      openTab,
    );

    expect(outcome).toEqual({ kind: 'opened' });
    expect(opened).toEqual(['#/projects/acme/shop/app']);
  });

  it('should open no tab and carry the message and status when the press is refused', async () => {
    const { opened, request, openTab } = build();

    const outcome = await pressRunApp(
      'acme/shop',
      '',
      request(answer(409, { message: 'Usage is paused.' })),
      openTab,
    );

    expect(outcome).toEqual({ kind: 'failed', message: 'Usage is paused.', status: 409 });
    expect(opened).toEqual([]);
  });

  it("should open no tab and say it can't reach aisf when the request fails", async () => {
    const { opened, request, openTab } = build();

    const outcome = await pressRunApp(
      'acme/shop',
      '',
      request(() => Promise.reject(new TypeError('Failed to fetch'))),
      openTab,
    );

    expect(outcome).toEqual({ kind: 'failed', message: "Can't reach aisf." });
    expect(opened).toEqual([]);
  });
});
