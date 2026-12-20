import type { Clock } from '../../../../shared/clock/clock.js';
import type { Logger } from '../../../../shared/logger/create-logger.js';
import { UpstreamError } from '../../../../shared/errors.js';
import { findMergeablePullRequests } from '../domain/functions/find-mergeable-pull-requests.js';
import { PullRequestMergeFailedError } from '../errors/pull-request-merge-failed-error.js';
import type { MergeablePullRequest } from '../domain/types/mergeable-pull-request.js';
import type { PullRequestMerges } from '../port/github/pull-request-merges.js';
import type { ProjectPort } from '../port/project/project-port.js';
import type { RunPort } from '../port/run/run-port.js';
import type { TicketPort } from '../port/ticket/ticket-port.js';

export type MergeServiceDependencies = {
  readonly pullRequestMerges: PullRequestMerges;
  readonly runPort: Pick<RunPort, 'activeRuns'>;
  readonly ticketPort: Pick<TicketPort, 'list' | 'flagStuck' | 'pullRequestChecks'>;
  readonly projectPort: ProjectPort;
  readonly clock: Clock;
  readonly logger: Logger;
};

const pendingLimitMilliseconds = 60 * 60 * 1000;

function isMergeableChecks(checks: MergeablePullRequest['checks']): boolean {
  return checks === 'none' || checks === 'passing';
}

export class MergeService {
  private readonly pullRequestsBeingMerged = new Set<string>();
  private readonly seenHeads = new Set<string>();
  private readonly pendingSince = new Map<string, number>();
  private readonly flaggedHeads = new Set<string>();

  constructor(private readonly dependencies: MergeServiceDependencies) {}

  async mergeApproved(projectId: string): Promise<void> {
    const { pullRequestMerges, runPort, ticketPort, projectPort, logger } = this.dependencies;

    const project = await projectPort.find(projectId);
    if (project === undefined) {
      return;
    }
    const tickets = await ticketPort.list(projectId);
    const activeRuns = await runPort.activeRuns(projectId);
    const mergeablePullRequests = findMergeablePullRequests(
      tickets,
      activeRuns.map(({ run }) => run),
      project,
    );

    for (const pullRequest of mergeablePullRequests) {
      const { ticketNumber, pullRequestNumber, headCommit, approved } = pullRequest;
      const mergeKey = `${projectId}#${pullRequestNumber}`;
      if (this.pullRequestsBeingMerged.has(mergeKey)) {
        continue;
      }
      this.pullRequestsBeingMerged.add(mergeKey);
      try {
        if (await this.isHeldBack(projectId, pullRequest)) {
          continue;
        }
        await pullRequestMerges.merge(project.repository, pullRequestNumber, headCommit);
        logger.info(`Rebase-merged PR #${pullRequestNumber} for #${ticketNumber}`);
      } catch (error) {
        if (!(error instanceof PullRequestMergeFailedError)) {
          throw error;
        }
        logger.warn(
          `Merging PR #${pullRequestNumber} for #${ticketNumber} failed: ${error.message}`,
        );
        if (!approved) {
          await this.flagOnce(
            projectId,
            pullRequest,
            `GitHub rejected the merge: ${error.message}`,
          );
        }
      } finally {
        this.pullRequestsBeingMerged.delete(mergeKey);
      }
    }
  }

  private async isHeldBack(projectId: string, pullRequest: MergeablePullRequest): Promise<boolean> {
    return !pullRequest.approved && !(await this.isVibeMergeReady(projectId, pullRequest));
  }

  private async isVibeMergeReady(
    projectId: string,
    pullRequest: MergeablePullRequest,
  ): Promise<boolean> {
    const { projectPort, logger } = this.dependencies;
    const { pullRequestNumber, headCommit, checks } = pullRequest;
    const headKey = `${projectId}#${pullRequestNumber}@${headCommit}`;

    if (checks === 'pending') {
      await this.flagWhenPendingTooLong(projectId, pullRequest, headKey);
      return false;
    }
    if (checks === 'none') {
      if (!this.seenHeads.has(headKey)) {
        this.seenHeads.add(headKey);
        return false;
      }
      const freshChecks = await this.readFreshChecks(projectId, pullRequestNumber);
      if (!isMergeableChecks(freshChecks)) {
        return false;
      }
    }
    const project = await projectPort.find(projectId);
    if (project?.vibeMode !== true) {
      logger.info(`Skipped PR #${pullRequestNumber}: vibe mode is off`);
      return false;
    }
    return true;
  }

  private async readFreshChecks(projectId: string, pullRequestNumber: number) {
    const { ticketPort, logger } = this.dependencies;
    try {
      return await ticketPort.pullRequestChecks(projectId, pullRequestNumber);
    } catch (error) {
      if (!(error instanceof UpstreamError)) {
        throw error;
      }
      logger.warn(`Reading the checks of PR #${pullRequestNumber} failed: ${error.message}`);
      return 'failing';
    }
  }

  private async flagWhenPendingTooLong(
    projectId: string,
    pullRequest: MergeablePullRequest,
    headKey: string,
  ): Promise<void> {
    const now = Date.parse(this.dependencies.clock.now());
    const since = this.pendingSince.get(headKey) ?? now;
    this.pendingSince.set(headKey, since);
    if (now - since >= pendingLimitMilliseconds) {
      await this.flagOnce(
        projectId,
        pullRequest,
        `The checks of PR #${pullRequest.pullRequestNumber} stayed pending for 1 h.`,
      );
    }
  }

  private async flagOnce(
    projectId: string,
    { ticketNumber, pullRequestNumber, headCommit }: MergeablePullRequest,
    reason: string,
  ): Promise<void> {
    const flagKey = `${projectId}#${pullRequestNumber}@${headCommit}`;
    if (this.flaggedHeads.has(flagKey)) {
      return;
    }
    await this.dependencies.ticketPort.flagStuck(projectId, ticketNumber, reason);
    this.flaggedHeads.add(flagKey);
  }
}
