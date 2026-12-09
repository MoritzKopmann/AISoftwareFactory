import { isRequestFailure } from '../shared/is-request-failure.js';

export type PressRunAppOutcome =
  | { readonly kind: 'opened' }
  | { readonly kind: 'failed'; readonly message: string; readonly status?: number };

/** Starts or continues the project's application session, then opens its route in a new tab. */
export async function pressRunApp(
  projectId: string,
  instruction: string,
  request: (url: string, requestInit: RequestInit) => Promise<Response>,
  openTab: (url: string) => void,
): Promise<PressRunAppOutcome> {
  const trimmed = instruction.trim();
  let response: Response;
  try {
    response = await request(`/api/projects/${projectId}/app-session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(trimmed === '' ? {} : { instruction: trimmed }),
    });
  } catch (error) {
    if (!isRequestFailure(error)) throw error;
    return { kind: 'failed', message: "Can't reach aisf." };
  }
  if (response.status === 201 || response.status === 202) {
    openTab(`#/projects/${projectId}/app`);
    return { kind: 'opened' };
  }
  const body = (await response.json().catch((error: unknown) => {
    if (!(error instanceof SyntaxError)) throw error;
    return {};
  })) as { message?: unknown };
  return {
    kind: 'failed',
    message: typeof body.message === 'string' ? body.message : '',
    status: response.status,
  };
}
