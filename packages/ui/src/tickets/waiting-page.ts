import type { SessionRunsResponse } from './fold-ticket-run-poll.js';

export function waitingPage(response: SessionRunsResponse | undefined) {
  if (response?.activeRun !== undefined) {
    const waitingFor = response.activeRun.waitingFor;
    return waitingFor?.kind === 'checkpoint' ? waitingFor.page : undefined;
  }
  const ending = response?.lastRun?.ending;
  return ending?.kind === 'checkpoint' ? ending.page : undefined;
}
