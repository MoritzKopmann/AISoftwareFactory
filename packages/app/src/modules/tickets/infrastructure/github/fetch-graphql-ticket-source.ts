import { deriveSecondaryStates } from '../../business/domain/functions/derive-secondary-states.js';
import { deriveTicketStatus } from '../../business/domain/functions/derive-ticket-status.js';
import { deriveTicketTypes } from '../../business/domain/functions/derive-ticket-types.js';
import type { ClosingPullRequest } from '../../business/domain/types/closing-pull-request.js';
import type { RepositoryReference } from '../../business/domain/types/repository-reference.js';
import type { Ticket } from '../../business/domain/types/ticket.js';
import type { TicketSnapshot } from '../../business/domain/types/ticket-snapshot.js';
import { GitHubRequestError } from '../../business/errors/github-request-error.js';
import type { GitHubToken } from '../../business/port/github/github-token.js';
import type { TicketSource } from '../../business/port/github/ticket-source.js';
import { requestGitHub } from './request-github.js';

const graphQlUrl = 'https://api.github.com/graphql';
const requestTimeoutMilliseconds = 30_000;

const ticketFields = `
  number
  title
  body
  url
  updatedAt
  labels(first: 20) { nodes { name } }
  parent { number title }
  subIssues(first: 100) { nodes { number } }
  blockedBy(first: 20) { nodes { number state repository { nameWithOwner } } }
  closedByPullRequestsReferences(first: 5, includeClosedPrs: true) {
    nodes {
      number
      url
      state
      labels(first: 20) { nodes { name } }
      mergeable
      canBeRebased
      headRefOid
      reviews(last: 20) { nodes { state body submittedAt } }
      comments(last: 20) { nodes { createdAt } }
      commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
    }
  }
`;

const openTicketsQuery = `
  query ($owner: String!, $name: String!, $after: String) {
    rateLimit { resetAt }
    repository(owner: $owner, name: $name) {
      issues(states: OPEN, first: 100, after: $after) {
        pageInfo { hasNextPage endCursor }
        nodes { ${ticketFields} }
      }
    }
  }
`;

const closedTicketsQuery = `
  query ($owner: String!, $name: String!) {
    rateLimit { resetAt }
    repository(owner: $owner, name: $name) {
      issues(states: CLOSED, first: 50, orderBy: { field: UPDATED_AT, direction: DESC }) {
        totalCount
        nodes { ${ticketFields} }
      }
    }
  }
`;

const ticketQuery = `
  query ($owner: String!, $name: String!, $number: Int!) {
    rateLimit { resetAt }
    repository(owner: $owner, name: $name) {
      issueOrPullRequest(number: $number) {
        __typename
        ... on Issue {
          state
          ${ticketFields}
        }
      }
    }
  }
`;

const pullRequestChecksQuery = `
  query ($owner: String!, $name: String!, $number: Int!) {
    rateLimit { resetAt }
    repository(owner: $owner, name: $name) {
      pullRequest(number: $number) {
        commits(last: 1) { nodes { commit { statusCheckRollup { state } } } }
      }
    }
  }
`;

type ReviewNode = {
  readonly state: string;
  readonly body: string;
  readonly submittedAt: string | null;
};

type IssueNode = {
  readonly number: number;
  readonly title: string;
  readonly body: string;
  readonly url: string;
  readonly updatedAt: string;
  readonly labels: { readonly nodes: ReadonlyArray<{ readonly name: string }> };
  readonly parent: { readonly number: number; readonly title: string } | null;
  readonly subIssues: { readonly nodes: ReadonlyArray<{ readonly number: number }> };
  readonly blockedBy: {
    readonly nodes: ReadonlyArray<{
      readonly number: number;
      readonly state: string;
      readonly repository: { readonly nameWithOwner: string };
    }>;
  };
  readonly closedByPullRequestsReferences: {
    readonly nodes: ReadonlyArray<{
      readonly number: number;
      readonly url: string;
      readonly state: string;
      readonly labels: { readonly nodes: ReadonlyArray<{ readonly name: string }> };
      readonly mergeable: string;
      readonly canBeRebased: boolean;
      readonly headRefOid: string;
      readonly reviews: { readonly nodes: ReadonlyArray<ReviewNode> };
      readonly comments: { readonly nodes: ReadonlyArray<{ readonly createdAt: string }> };
      readonly commits: {
        readonly nodes: ReadonlyArray<{
          readonly commit: { readonly statusCheckRollup: { readonly state: string } | null };
        }>;
      };
    }>;
  };
};

type OpenTicketsAnswer = {
  readonly data: {
    readonly repository: {
      readonly issues: {
        readonly pageInfo: { readonly hasNextPage: boolean; readonly endCursor: string | null };
        readonly nodes: ReadonlyArray<IssueNode>;
      };
    };
  };
};

type ClosedTicketsAnswer = {
  readonly data: {
    readonly repository: {
      readonly issues: {
        readonly totalCount: number;
        readonly nodes: ReadonlyArray<IssueNode>;
      };
    };
  };
};

type PullRequestChecksAnswer = {
  readonly data: {
    readonly repository: {
      readonly pullRequest: {
        readonly commits: {
          readonly nodes: ReadonlyArray<{
            readonly commit: { readonly statusCheckRollup: { readonly state: string } | null };
          }>;
        };
      } | null;
    };
  };
};

type TicketAnswer = {
  readonly data: {
    readonly repository: {
      readonly issueOrPullRequest:
        | (IssueNode & { readonly __typename: 'Issue'; readonly state: string })
        | { readonly __typename: 'PullRequest' }
        | null;
    };
  };
};

export type FetchGraphQLTicketSourceDependencies = {
  readonly fetch: typeof fetch;
  readonly token: GitHubToken;
  readonly now: () => Date;
};

export class FetchGraphQLTicketSource implements TicketSource {
  constructor(private readonly dependencies: FetchGraphQLTicketSourceDependencies) {}

  async snapshot(repository: RepositoryReference): Promise<TicketSnapshot> {
    const openTickets: Ticket[] = [];
    let after: string | undefined;
    for (;;) {
      const page = await this.query<OpenTicketsAnswer>(openTicketsQuery, {
        ...repositoryVariables(repository),
        after,
      });
      const { pageInfo, nodes } = page.data.repository.issues;
      openTickets.push(...nodes.map((node) => toTicket(node, 'open')));
      if (!pageInfo.hasNextPage || pageInfo.endCursor === null) {
        break;
      }
      after = pageInfo.endCursor;
    }

    const closed = await this.query<ClosedTicketsAnswer>(
      closedTicketsQuery,
      repositoryVariables(repository),
    );
    const { totalCount, nodes } = closed.data.repository.issues;
    return {
      takenAt: this.dependencies.now().toISOString(),
      openTickets,
      recentlyClosedTickets: nodes.map((node) => toTicket(node, 'closed')),
      closedTotalCount: totalCount,
    };
  }

  async ticket(repository: RepositoryReference, number: number): Promise<Ticket | undefined> {
    const answer = await this.query<TicketAnswer>(ticketQuery, {
      ...repositoryVariables(repository),
      number,
    });
    const found = answer.data.repository.issueOrPullRequest;
    if (found === null || found.__typename !== 'Issue') {
      return undefined;
    }
    return toTicket(found, found.state === 'CLOSED' ? 'closed' : 'open');
  }

  async pullRequestChecks(
    repository: RepositoryReference,
    pullRequestNumber: number,
  ): Promise<ClosingPullRequest['checks']> {
    const answer = await this.query<PullRequestChecksAnswer>(pullRequestChecksQuery, {
      ...repositoryVariables(repository),
      number: pullRequestNumber,
    });
    const rollup = answer.data.repository.pullRequest?.commits.nodes[0]?.commit.statusCheckRollup;
    return toChecks(rollup?.state);
  }

  private async query<Answer>(
    query: string,
    variables: Readonly<Record<string, unknown>>,
  ): Promise<Answer> {
    const response = await requestGitHub(
      { ...this.dependencies, timeoutMilliseconds: requestTimeoutMilliseconds },
      graphQlUrl,
      {},
      JSON.stringify({ query, variables }),
    );
    const answer = (await response.json()) as GraphQlEnvelope & Answer;
    if (answer.data?.repository == null) {
      const message = answer.errors?.[0]?.message ?? 'no repository in the answer';
      throw new GitHubRequestError(`GitHub GraphQL query failed: ${message}`);
    }
    return answer;
  }
}

type GraphQlEnvelope = {
  readonly data?: { readonly repository?: unknown } | null;
  readonly errors?: ReadonlyArray<{ readonly message?: string }>;
};

function repositoryVariables(repository: RepositoryReference): { owner: string; name: string } {
  return { owner: repository.owner, name: repository.name };
}

function toTicket(node: IssueNode, state: 'open' | 'closed'): Ticket {
  const labelNames = node.labels.nodes.map((label) => label.name);
  const { status, conflictingStatuses } = deriveTicketStatus({ state, labelNames });
  return {
    number: node.number,
    title: node.title,
    url: node.url,
    body: node.body,
    status,
    conflictingStatuses,
    hitl: labelNames.includes('hitl'),
    ...deriveSecondaryStates({ labelNames }),
    types: deriveTicketTypes(labelNames),
    ...(node.parent === null ? {} : { parent: node.parent }),
    subIssueNumbers: node.subIssues.nodes.map((subIssue) => subIssue.number),
    blockedBy: node.blockedBy.nodes.map((blocker) => ({
      repository: blocker.repository.nameWithOwner,
      number: blocker.number,
      open: blocker.state === 'OPEN',
    })),
    closingPullRequests: node.closedByPullRequestsReferences.nodes.map((pullRequest) => ({
      number: pullRequest.number,
      url: pullRequest.url,
      state: pullRequest.state,
      approved: pullRequest.labels.nodes.some((label) => label.name === 'approved'),
      checks: toChecks(pullRequest.commits.nodes[0]?.commit.statusCheckRollup?.state),
      mergeable: toMergeable(pullRequest.mergeable),
      canBeRebased: pullRequest.canBeRebased,
      headCommit: pullRequest.headRefOid,
      ...toLastReviewActivity(pullRequest),
    })),
    updatedAt: node.updatedAt,
  };
}

function toLastReviewActivity(pullRequest: {
  readonly reviews: { readonly nodes: ReadonlyArray<ReviewNode> };
  readonly comments: { readonly nodes: ReadonlyArray<{ readonly createdAt: string }> };
}): { lastReviewActivityAt?: string } {
  const times = [
    ...pullRequest.reviews.nodes.flatMap((review) =>
      review.submittedAt !== null && countsAsFeedback(review) ? [review.submittedAt] : [],
    ),
    ...pullRequest.comments.nodes.map((comment) => comment.createdAt),
  ];
  const latest = times.reduce<string | undefined>(
    (best, time) => (best === undefined || Date.parse(time) > Date.parse(best) ? time : best),
    undefined,
  );
  return latest === undefined ? {} : { lastReviewActivityAt: latest };
}

function countsAsFeedback(review: ReviewNode): boolean {
  return review.state === 'COMMENTED' || review.state === 'CHANGES_REQUESTED' || review.body !== '';
}

function toChecks(rollupState: string | undefined): ClosingPullRequest['checks'] {
  switch (rollupState) {
    case 'SUCCESS':
      return 'passing';
    case 'FAILURE':
    case 'ERROR':
      return 'failing';
    case 'PENDING':
    case 'EXPECTED':
      return 'pending';
    default:
      return 'none';
  }
}

function toMergeable(mergeable: string): ClosingPullRequest['mergeable'] {
  switch (mergeable) {
    case 'MERGEABLE':
      return 'mergeable';
    case 'CONFLICTING':
      return 'conflicting';
    default:
      return 'unknown';
  }
}
