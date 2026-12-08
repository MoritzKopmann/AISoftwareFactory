import type { TicketRun } from './ticket-run.js';

export type AppSession = Omit<TicketRun, 'availability'>;
