import { ConflictError } from '../../../../shared/errors.js';
import type { ClosingPullRequestDto, TicketsApi } from '../../../tickets/index.js';
import type { IdeaDraft } from '../../business/domain/types/idea-draft.js';
import type { RepositoryReference } from '../../business/domain/types/repository-reference.js';
import type { ReviewedTicket } from '../../business/domain/types/reviewed-ticket.js';
import type {
  OpenPullRequest,
  SchedulableTicket,
} from '../../business/domain/types/schedulable-ticket.js';
import { RunNotAnswerableError } from '../../business/errors/run-not-answerable-error.js';
import type { TicketPort } from '../../business/port/ticket/ticket-port.js';

export class TicketsAdapter implements TicketPort {
  constructor(
    private readonly tickets: Pick<
      TicketsApi,
      | 'ticket'
      | 'openTickets'
      | 'createIdea'
      | 'beginAnswer'
      | 'revertAnswer'
      | 'flagStuck'
      | 'pullRequestChecks'
    >,
  ) {}

  async find(projectId: string, ticketNumber: number): Promise<SchedulableTicket | undefined> {
    const projectTicket = await this.tickets.ticket(projectId, ticketNumber);
    const ticket = projectTicket?.ticket;
    if (projectTicket === undefined || ticket === undefined) {
      return undefined;
    }
    const snapshotTakenAt =
      projectTicket.sync.state === 'pending' ? undefined : projectTicket.sync.snapshotTakenAt;
    const openPullRequest = toOpenPullRequest(ticket.closingPullRequests);
    return {
      number: ticket.number,
      title: ticket.title,
      status: ticket.status,
      types: ticket.types,
      isLeaf: ticket.subIssueNumbers.length === 0,
      hasOpenBlocker: ticket.blockedBy.some((blocker) => blocker.open),
      stuck: ticket.stuck,
      waiting: ticket.waiting,
      syncFailed: projectTicket.sync.state === 'failed',
      subIssueNumbers: ticket.subIssueNumbers,
      ...(ticket.parent === undefined ? {} : { parentNumber: ticket.parent.number }),
      ...(snapshotTakenAt === undefined ? {} : { snapshotTakenAt }),
      ...(openPullRequest === undefined ? {} : { openPullRequest }),
    };
  }

  async list(projectId: string): Promise<ReadonlyArray<ReviewedTicket>> {
    return this.tickets.openTickets(projectId).map((ticket) => ({
      number: ticket.number,
      status: ticket.status,
      types: ticket.types,
      stuck: ticket.stuck,
      closingPullRequests: ticket.closingPullRequests,
    }));
  }

  create(repository: RepositoryReference, idea: IdeaDraft): Promise<number> {
    return this.tickets.createIdea(repository, idea);
  }

  async begin(projectId: string, ticketNumber: number): Promise<void> {
    try {
      await this.tickets.beginAnswer(projectId, ticketNumber);
    } catch (error) {
      if (error instanceof ConflictError) {
        throw new RunNotAnswerableError(error.message);
      }
      throw error;
    }
  }

  revert(projectId: string, ticketNumber: number): Promise<void> {
    return this.tickets.revertAnswer(projectId, ticketNumber);
  }

  flagStuck(projectId: string, ticketNumber: number, reason: string): Promise<void> {
    return this.tickets.flagStuck(projectId, ticketNumber, reason);
  }

  pullRequestChecks(
    projectId: string,
    pullRequestNumber: number,
  ): Promise<'passing' | 'failing' | 'pending' | 'none'> {
    return this.tickets.pullRequestChecks(projectId, pullRequestNumber);
  }
}

function toOpenPullRequest(
  closingPullRequests: ReadonlyArray<ClosingPullRequestDto>,
): OpenPullRequest | undefined {
  const openPullRequests = closingPullRequests.filter(
    (pullRequest) => pullRequest.state === 'OPEN',
  );
  const [pullRequest] = openPullRequests;
  if (pullRequest === undefined || openPullRequests.length > 1) {
    return undefined;
  }
  return {
    approved: pullRequest.approved,
    mergeable: pullRequest.mergeable,
    checks: pullRequest.checks,
    ...(pullRequest.lastReviewActivityAt === undefined
      ? {}
      : { lastReviewActivityAt: pullRequest.lastReviewActivityAt }),
  };
}
