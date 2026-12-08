import type { AppRunPressOutcome } from '../../../business/domain/types/app-run-press-outcome.js';
import type { AppSession } from '../../../business/domain/types/app-session.js';
import type { AppSessionPushedResponse, AppSessionResponse } from '../api/app-session-schemas.js';
import type { StartedRunResponse } from '../api/runs-schemas.js';
import { toStartedRunResponse, toTicketRunResponse } from './run-mapper.js';

export function toAppRunPressResponse(
  outcome: AppRunPressOutcome,
): StartedRunResponse | AppSessionPushedResponse {
  return outcome.kind === 'started' ? toStartedRunResponse(outcome.run) : { kind: 'pushed' };
}

export function toAppSessionResponse(session: AppSession): AppSessionResponse {
  const { activeRun, lastRun } = toTicketRunResponse({
    availability: { kind: 'absent' },
    ...session,
  });
  return {
    ...(activeRun === undefined ? {} : { activeRun }),
    ...(lastRun === undefined ? {} : { lastRun }),
  };
}
