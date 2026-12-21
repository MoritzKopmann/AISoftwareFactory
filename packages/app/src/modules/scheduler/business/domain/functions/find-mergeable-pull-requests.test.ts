import { describe, expect, it } from 'vitest';
import { findMergeablePullRequests } from './find-mergeable-pull-requests.js';
import type { ClosingPullRequest } from '../types/closing-pull-request.js';
import type { ReviewedTicket } from '../types/reviewed-ticket.js';

const mergeablePullRequest: ClosingPullRequest = {
  number: 201,
  state: 'OPEN',
  approved: true,
  checks: 'passing',
  mergeable: 'mergeable',
  canBeRebased: true,
  headCommit: 'abc123',
};

function inReviewTicket(...closingPullRequests: ClosingPullRequest[]): ReviewedTicket {
  return { number: 140, status: 'in-review', types: [], stuck: false, closingPullRequests };
}

const vibeOff = { vibeMode: false, paused: false };
const vibeOn = { vibeMode: true, paused: false };

describe('findMergeablePullRequests', () => {
  it('should select the pull request pinned to its head commit when it is approved, passing, mergeable and rebaseable', () => {
    expect(findMergeablePullRequests([inReviewTicket(mergeablePullRequest)], [], vibeOff)).toEqual([
      {
        ticketNumber: 140,
        pullRequestNumber: 201,
        headCommit: 'abc123',
        approved: true,
        checks: 'passing',
      },
    ]);
  });

  it('should select the pull request when it has no checks', () => {
    const noChecks: ClosingPullRequest = { ...mergeablePullRequest, checks: 'none' };

    expect(findMergeablePullRequests([inReviewTicket(noChecks)], [], vibeOff)).toHaveLength(1);
  });

  it.each<[string, Partial<ClosingPullRequest>]>([
    ['checks are failing', { checks: 'failing' }],
    ['checks are pending', { checks: 'pending' }],
    ['it conflicts', { mergeable: 'conflicting' }],
    ['its mergeability is unknown', { mergeable: 'unknown' }],
    ['it cannot be rebased', { canBeRebased: false }],
    ['it is not approved', { approved: false }],
    ['it is already merged', { state: 'MERGED' }],
  ])('should select nothing when %s', (_reason, override) => {
    const pullRequest: ClosingPullRequest = { ...mergeablePullRequest, ...override };

    expect(findMergeablePullRequests([inReviewTicket(pullRequest)], [], vibeOff)).toEqual([]);
  });

  it('should select nothing when the ticket is not in-review', () => {
    const inProgress: ReviewedTicket = {
      ...inReviewTicket(mergeablePullRequest),
      status: 'in-progress',
    };

    expect(findMergeablePullRequests([inProgress], [], vibeOff)).toEqual([]);
  });

  it('should select nothing when the ticket has an active run', () => {
    expect(
      findMergeablePullRequests(
        [inReviewTicket(mergeablePullRequest)],
        [{ ticketNumber: 140 }],
        vibeOff,
      ),
    ).toEqual([]);
  });

  it('should select nothing when the ticket has more than one open closing pull request', () => {
    const second: ClosingPullRequest = { ...mergeablePullRequest, number: 202 };

    expect(
      findMergeablePullRequests([inReviewTicket(mergeablePullRequest, second)], [], vibeOff),
    ).toEqual([]);
  });

  it('should ignore a closed pull request when one open pull request is mergeable', () => {
    const abandoned: ClosingPullRequest = { ...mergeablePullRequest, number: 199, state: 'CLOSED' };

    expect(
      findMergeablePullRequests([inReviewTicket(abandoned, mergeablePullRequest)], [], vibeOff),
    ).toEqual([
      {
        ticketNumber: 140,
        pullRequestNumber: 201,
        headCommit: 'abc123',
        approved: true,
        checks: 'passing',
      },
    ]);
  });

  describe('with vibe mode on', () => {
    const vibePullRequest: ClosingPullRequest = { ...mergeablePullRequest, approved: false };

    it.each(['passing', 'none', 'pending'] as const)(
      'should select the unapproved pull request with its checks when checks are %s',
      (checks) => {
        const pullRequest: ClosingPullRequest = { ...vibePullRequest, checks };

        expect(findMergeablePullRequests([inReviewTicket(pullRequest)], [], vibeOn)).toEqual([
          {
            ticketNumber: 140,
            pullRequestNumber: 201,
            headCommit: 'abc123',
            approved: false,
            checks,
          },
        ]);
      },
    );

    it('should select nothing when the checks are failing', () => {
      const pullRequest: ClosingPullRequest = { ...vibePullRequest, checks: 'failing' };

      expect(findMergeablePullRequests([inReviewTicket(pullRequest)], [], vibeOn)).toEqual([]);
    });

    it('should select nothing when the project is paused', () => {
      expect(
        findMergeablePullRequests([inReviewTicket(vibePullRequest)], [], {
          vibeMode: true,
          paused: true,
        }),
      ).toEqual([]);
    });

    it('should select nothing when the ticket is stuck', () => {
      const stuck: ReviewedTicket = { ...inReviewTicket(vibePullRequest), stuck: true };

      expect(findMergeablePullRequests([stuck], [], vibeOn)).toEqual([]);
    });

    it.each<[string, Partial<ClosingPullRequest>]>([
      ['it conflicts', { mergeable: 'conflicting' }],
      ['it cannot be rebased', { canBeRebased: false }],
    ])('should select nothing when %s', (_reason, override) => {
      const pullRequest: ClosingPullRequest = { ...vibePullRequest, ...override };

      expect(findMergeablePullRequests([inReviewTicket(pullRequest)], [], vibeOn)).toEqual([]);
    });

    it('should select nothing when the ticket is not in-review', () => {
      const inProgress: ReviewedTicket = {
        ...inReviewTicket(vibePullRequest),
        status: 'in-progress',
      };

      expect(findMergeablePullRequests([inProgress], [], vibeOn)).toEqual([]);
    });

    it('should select an approved pull request even when the project is paused and the ticket stuck', () => {
      const stuck: ReviewedTicket = { ...inReviewTicket(mergeablePullRequest), stuck: true };

      expect(findMergeablePullRequests([stuck], [], { vibeMode: true, paused: true })).toHaveLength(
        1,
      );
    });
  });
});
