import type { ClosingPullRequest } from '../types/closing-pull-request.js';
import type { MergeablePullRequest } from '../types/mergeable-pull-request.js';
import type { ReviewedTicket } from '../types/reviewed-ticket.js';

export function findMergeablePullRequests(
  tickets: ReadonlyArray<ReviewedTicket>,
  activeRuns: ReadonlyArray<{ readonly ticketNumber: number | null }>,
  project: { readonly vibeMode: boolean; readonly paused: boolean },
): ReadonlyArray<MergeablePullRequest> {
  const activeTicketNumbers = new Set(activeRuns.map((run) => run.ticketNumber));
  return tickets.flatMap((ticket) => {
    if (ticket.status !== 'in-review' || activeTicketNumbers.has(ticket.number)) {
      return [];
    }
    const openPullRequests = ticket.closingPullRequests.filter(
      (pullRequest) => pullRequest.state === 'OPEN',
    );
    const [pullRequest] = openPullRequests;
    if (
      pullRequest === undefined ||
      openPullRequests.length > 1 ||
      !canMerge(pullRequest, ticket, project)
    ) {
      return [];
    }
    return [
      {
        ticketNumber: ticket.number,
        pullRequestNumber: pullRequest.number,
        headCommit: pullRequest.headCommit,
        approved: pullRequest.approved,
        checks: pullRequest.checks,
      },
    ];
  });
}

function canMerge(
  pullRequest: ClosingPullRequest,
  ticket: ReviewedTicket,
  project: { readonly vibeMode: boolean; readonly paused: boolean },
): boolean {
  if (pullRequest.mergeable !== 'mergeable' || !pullRequest.canBeRebased) {
    return false;
  }
  if (pullRequest.approved) {
    return pullRequest.checks === 'passing' || pullRequest.checks === 'none';
  }
  return isVibeMergeAllowed(pullRequest, ticket, project);
}

function isVibeMergeAllowed(
  pullRequest: ClosingPullRequest,
  ticket: ReviewedTicket,
  project: { readonly vibeMode: boolean; readonly paused: boolean },
): boolean {
  return project.vibeMode && !project.paused && !ticket.stuck && pullRequest.checks !== 'failing';
}
