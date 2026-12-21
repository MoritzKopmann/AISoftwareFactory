import type { Logger } from '../../../../shared/logger/create-logger.js';
import type { MergeService } from './merge-service.js';
import type { TicketRunService } from './ticket-run-service.js';

export type PollServiceDependencies = {
  readonly ticketRunService: Pick<TicketRunService, 'continuePaused' | 'startDue'>;
  readonly mergeService: Pick<MergeService, 'mergeApproved'>;
  readonly logger: Logger;
};

export class PollService {
  constructor(private readonly dependencies: PollServiceDependencies) {}

  // Never rejects: each step logs its own failure, and work left undone is retried on the next poll.
  async processPoll(projectId: string): Promise<void> {
    const { ticketRunService, mergeService, logger } = this.dependencies;
    try {
      await ticketRunService.continuePaused(projectId);
    } catch (error) {
      logger.error(`Continuing paused runs of ${projectId} failed: ${describeError(error)}`);
    }
    try {
      await ticketRunService.startDue(projectId);
    } catch (error) {
      logger.error(`Starting due tickets of ${projectId} failed: ${describeError(error)}`);
    }
    try {
      await mergeService.mergeApproved(projectId);
    } catch (error) {
      logger.error(
        `Merging approved pull requests of ${projectId} failed: ${describeError(error)}`,
      );
    }
  }
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
