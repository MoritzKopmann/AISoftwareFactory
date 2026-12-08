import type { AppSessionResponse } from '@aisf/app/api-schemas/app-session-schemas.js';
import type { TicketRunOutcome } from '../tickets/fetch-ticket-run.js';
import { isRequestFailure } from '../shared/is-request-failure.js';

export async function fetchAppSession(
  projectId: string,
  request: (url: string) => Promise<Response>,
): Promise<TicketRunOutcome<AppSessionResponse>> {
  try {
    const response = await request(`/api/projects/${projectId}/app-session`);
    if (!response.ok) {
      return { kind: 'request-failed' };
    }
    return { kind: 'answer', response: (await response.json()) as AppSessionResponse };
  } catch (error) {
    if (!isRequestFailure(error)) throw error;
    return { kind: 'request-failed' };
  }
}
