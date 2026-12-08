import type { StartedRun } from './started-run.js';

export type AppRunPressOutcome =
  { readonly kind: 'started'; readonly run: StartedRun } | { readonly kind: 'pushed' };
