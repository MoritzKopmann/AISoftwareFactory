import type { PressRunAppOutcome } from './press-run-app.js';

export type RunAppPress =
  | { readonly kind: 'idle' }
  | { readonly kind: 'pressing' }
  | Extract<PressRunAppOutcome, { kind: 'failed' }>;

export type RunAppFormDescription = {
  readonly busy: boolean;
  readonly error?: { readonly message: string; readonly status?: string };
  readonly sessionHref?: string;
};

export function describeRunAppForm(
  press: RunAppPress,
  sessionExists: boolean,
  projectId: string,
): RunAppFormDescription {
  return {
    busy: press.kind === 'pressing',
    ...(press.kind === 'failed' && {
      error: {
        message: `Couldn't run the app. ${press.message}`.trim(),
        ...(press.status !== undefined && { status: String(press.status) }),
      },
    }),
    ...(sessionExists && { sessionHref: `#/projects/${projectId}/app` }),
  };
}
