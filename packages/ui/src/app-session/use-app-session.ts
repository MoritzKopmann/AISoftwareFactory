import { useState } from 'react';
import type { AppSessionResponse } from '@aisf/app/api-schemas/app-session-schemas.js';
import type { LiveUpdates } from '../live/live-updates.js';
import { useLiveRead } from '../live/use-live-read.js';
import { foldTicketRunPoll, type TicketRunPoll } from '../tickets/fold-ticket-run-poll.js';
import { fetchAppSession } from './fetch-app-session.js';

const initialPoll: TicketRunPoll<AppSessionResponse> = { lastPollFailed: false };

export function useAppSession(
  liveUpdates: LiveUpdates,
  projectId: string,
): { readonly poll: TicketRunPoll<AppSessionResponse>; readonly retry: () => void } {
  const [poll, setPoll] = useState<TicketRunPoll<AppSessionResponse>>(initialPoll);

  const { retry } = useLiveRead(
    liveUpdates,
    { kind: 'app-session', projectId },
    () => fetchAppSession(projectId, (url) => fetch(url)),
    (outcome) => {
      setPoll((previous) => foldTicketRunPoll(previous, outcome, new Date().toISOString()));
    },
  );

  return { poll, retry };
}
