import type { AppRunPressOutcome } from '../domain/types/app-run-press-outcome.js';
import type { AppSession } from '../domain/types/app-session.js';
import { RunNotAvailableError } from '../errors/run-not-available-error.js';
import type { RunPort } from '../port/run/run-port.js';
import type { UsagePort } from '../port/usage/usage-port.js';
import type { SessionStartGate } from './session-start-gate.js';

export type AppRunServiceDependencies = {
  readonly runPort: RunPort;
  readonly gate: SessionStartGate;
  readonly usagePort: UsagePort;
};

const defaultInstruction = 'Run the latest main of this project in its normal mode.';

export class AppRunService {
  constructor(private readonly dependencies: AppRunServiceDependencies) {}

  async press(projectId: string, instruction?: string): Promise<AppRunPressOutcome> {
    const { runPort, gate, usagePort } = this.dependencies;

    await gate.admit(projectId);
    const pausedUntil = await usagePort.pausedUntil();
    if (pausedUntil !== undefined) {
      throw new RunNotAvailableError(`Usage limit reached, resets at ${pausedUntil}`);
    }

    const lastRun = await runPort.latestApplicationRun(projectId);
    const endingKind = lastRun?.ending?.kind;
    if (lastRun === undefined || endingKind === 'stopped' || endingKind === 'crashed') {
      return {
        kind: 'started',
        run: await runPort.startApplication({
          projectId,
          ...(instruction === undefined ? {} : { instruction }),
        }),
      };
    }
    const resumedRun = await runPort.sendMessage(lastRun.id, instruction ?? defaultInstruction);
    return resumedRun === undefined ? { kind: 'pushed' } : { kind: 'started', run: resumedRun };
  }

  async readSession(projectId: string): Promise<AppSession> {
    const { runPort } = this.dependencies;

    const [activeRuns, latestRun] = await Promise.all([
      runPort.activeRuns(projectId),
      runPort.latestApplicationRun(projectId),
    ]);
    const activeRun = activeRuns.find(({ run }) => run.ticketNumber === null);
    return {
      ...(activeRun === undefined
        ? {}
        : {
            activeRun: {
              id: activeRun.run.id,
              startedAt: activeRun.run.startedAt,
              answerHeld: activeRun.run.answerHeld,
              ...(activeRun.run.waitingFor === undefined
                ? {}
                : { waitingFor: activeRun.run.waitingFor }),
              ...(activeRun.run.waitingSince === undefined
                ? {}
                : { waitingSince: activeRun.run.waitingSince }),
            },
          }),
      ...(latestRun?.ending !== undefined && latestRun.endedAt !== undefined
        ? {
            lastRun: {
              id: latestRun.id,
              startedAt: latestRun.startedAt,
              answerHeld: latestRun.answerHeld,
              endedAt: latestRun.endedAt,
              ending: latestRun.ending,
            },
          }
        : {}),
    };
  }
}
