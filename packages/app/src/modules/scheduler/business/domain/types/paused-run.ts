import type { RunAnswer } from './run-answer.js';

export type PausedRun = {
  readonly runId: string;
  readonly ticketNumber: number | null;
  readonly heldAnswer?: RunAnswer;
};
