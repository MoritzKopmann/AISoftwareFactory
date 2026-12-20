import { describe, expect, it } from 'vitest';
import { ConflictError } from '../../../../shared/errors.js';
import { RunNotAnswerableError } from '../../business/errors/run-not-answerable-error.js';
import {
  FakeTicketsApi,
  buildClosingPullRequestDto,
  buildTicketDto,
} from '../../testing/fake-scheduler-apis.js';
import { TicketsAdapter } from './tickets-adapter.js';

describe('TicketsAdapter', () => {
  describe('find', () => {
    it('should describe a ticket without sub-issues as a leaf with the snapshot time when it is found', async () => {
      const adapter = new TicketsAdapter(new FakeTicketsApi(buildTicketDto({ types: ['task'] })));

      expect(await adapter.find('moritz/aisf', 138)).toEqual({
        number: 138,
        title: 'Add login',
        status: 'ready',
        types: ['task'],
        isLeaf: true,
        hasOpenBlocker: false,
        stuck: false,
        waiting: false,
        syncFailed: false,
        subIssueNumbers: [],
        snapshotTakenAt: '2026-09-29T10:00:00.000Z',
      });
    });

    it('should carry the parent number when the ticket has a parent', async () => {
      const adapter = new TicketsAdapter(
        new FakeTicketsApi(buildTicketDto({ number: 41, parent: { number: 40, title: 'Epic' } })),
      );

      expect(await adapter.find('moritz/aisf', 41)).toMatchObject({ parentNumber: 40 });
    });

    it('should leave out the parent number when the ticket has no parent', async () => {
      const adapter = new TicketsAdapter(new FakeTicketsApi(buildTicketDto({ number: 40 })));

      expect(await adapter.find('moritz/aisf', 40)).not.toHaveProperty('parentNumber');
    });

    it('should flag an open blocker and sub-issues when the ticket has them', async () => {
      const ticket = buildTicketDto({
        subIssueNumbers: [9],
        blockedBy: [{ repository: 'moritz/aisf', number: 3, open: true }],
      });

      expect(
        await new TicketsAdapter(new FakeTicketsApi(ticket)).find('moritz/aisf', 138),
      ).toMatchObject({
        isLeaf: false,
        hasOpenBlocker: true,
        subIssueNumbers: [9],
      });
    });

    it('should flag stuck and not waiting when the ticket is stuck', async () => {
      const adapter = new TicketsAdapter(
        new FakeTicketsApi(buildTicketDto({ number: 7, stuck: true, waiting: false })),
      );

      expect(await adapter.find('moritz/aisf', 7)).toMatchObject({ stuck: true, waiting: false });
    });

    it('should flag syncFailed when the sync state is failed', async () => {
      const tickets = new FakeTicketsApi();
      tickets.syncState = 'failed';

      expect(await new TicketsAdapter(tickets).find('moritz/aisf', 138)).toMatchObject({
        syncFailed: true,
      });
    });

    it('should not flag syncFailed when the sync state is ok', async () => {
      const adapter = new TicketsAdapter(new FakeTicketsApi());

      expect(await adapter.find('moritz/aisf', 138)).toMatchObject({ syncFailed: false });
    });

    it('should map the open pull request when the ticket has one', async () => {
      const ticket = buildTicketDto({
        number: 7,
        closingPullRequests: [
          buildClosingPullRequestDto({
            state: 'OPEN',
            approved: false,
            mergeable: 'conflicting',
            lastReviewActivityAt: '2026-10-18T10:00:00Z',
          }),
        ],
      });

      const found = await new TicketsAdapter(new FakeTicketsApi(ticket)).find('moritz/aisf', 7);

      expect(found?.openPullRequest).toEqual({
        approved: false,
        mergeable: 'conflicting',
        checks: 'none',
        lastReviewActivityAt: '2026-10-18T10:00:00Z',
      });
    });

    it('should leave out lastReviewActivityAt when the open pull request has none', async () => {
      const ticket = buildTicketDto({
        number: 7,
        closingPullRequests: [buildClosingPullRequestDto({ state: 'OPEN' })],
      });

      const found = await new TicketsAdapter(new FakeTicketsApi(ticket)).find('moritz/aisf', 7);

      expect(found?.openPullRequest).toEqual({
        approved: false,
        mergeable: 'mergeable',
        checks: 'none',
      });
    });

    it('should take the open pull request when another one is merged', async () => {
      const ticket = buildTicketDto({
        number: 7,
        closingPullRequests: [
          buildClosingPullRequestDto({ number: 1, state: 'MERGED', approved: true }),
          buildClosingPullRequestDto({ number: 2, state: 'OPEN', approved: false }),
        ],
      });

      const found = await new TicketsAdapter(new FakeTicketsApi(ticket)).find('moritz/aisf', 7);

      expect(found?.openPullRequest).toMatchObject({ approved: false });
    });

    it('should have no open pull request when none is open', async () => {
      const ticket = buildTicketDto({
        number: 7,
        closingPullRequests: [buildClosingPullRequestDto({ state: 'MERGED' })],
      });

      const found = await new TicketsAdapter(new FakeTicketsApi(ticket)).find('moritz/aisf', 7);

      expect(found).not.toHaveProperty('openPullRequest');
    });

    it('should have no open pull request when two are open', async () => {
      const ticket = buildTicketDto({
        number: 7,
        closingPullRequests: [
          buildClosingPullRequestDto({ number: 1, state: 'OPEN' }),
          buildClosingPullRequestDto({ number: 2, state: 'OPEN' }),
        ],
      });

      const found = await new TicketsAdapter(new FakeTicketsApi(ticket)).find('moritz/aisf', 7);

      expect(found).not.toHaveProperty('openPullRequest');
    });

    it('should carry the checks of the open pull request when it has them', async () => {
      const ticket = buildTicketDto({
        number: 5,
        closingPullRequests: [buildClosingPullRequestDto({ state: 'OPEN', checks: 'failing' })],
      });

      const found = await new TicketsAdapter(new FakeTicketsApi(ticket)).find('p', 5);

      expect(found?.openPullRequest?.checks).toBe('failing');
    });

    it('should return undefined when the ticket is unknown', async () => {
      const adapter = new TicketsAdapter(new FakeTicketsApi());

      expect(await adapter.find('moritz/aisf', 999)).toBeUndefined();
    });
  });

  describe('list', () => {
    it('should carry stuck when the open ticket is stuck', async () => {
      const tickets = new FakeTicketsApi();
      tickets.openTicketDtos = [buildTicketDto({ number: 5, stuck: true })];

      const listed = await new TicketsAdapter(tickets).list('p');

      expect(listed.find(({ number }) => number === 5)?.stuck).toBe(true);
    });

    it('should not carry stuck when the open ticket is not stuck', async () => {
      const tickets = new FakeTicketsApi();
      tickets.openTicketDtos = [buildTicketDto({ number: 5 })];

      const listed = await new TicketsAdapter(tickets).list('p');

      expect(listed[0]?.stuck).toBe(false);
    });
  });

  describe('flagStuck', () => {
    it('should pass the flag to tickets when called', async () => {
      const tickets = new FakeTicketsApi();

      await new TicketsAdapter(tickets).flagStuck('p', 5, 'r');

      expect(tickets.calls).toEqual(['flagStuck p #5 r']);
    });
  });

  describe('pullRequestChecks', () => {
    it('should return the checks tickets reports when called', async () => {
      const tickets = new FakeTicketsApi();
      tickets.checks = 'pending';

      expect(await new TicketsAdapter(tickets).pullRequestChecks('p', 7)).toBe('pending');
    });
  });

  describe('begin', () => {
    it('should throw RunNotAnswerableError with the message when tickets refuses the answer with a conflict', async () => {
      const tickets = new FakeTicketsApi();
      tickets.beginFailure = new ConflictError('#7 is not waiting');

      await expect(new TicketsAdapter(tickets).begin('moritz/aisf', 7)).rejects.toThrow(
        new RunNotAnswerableError('#7 is not waiting'),
      );
    });

    it('should rethrow the failure when tickets fails with anything else', async () => {
      const tickets = new FakeTicketsApi();
      const failure = new Error('boom');
      tickets.beginFailure = failure;

      await expect(new TicketsAdapter(tickets).begin('moritz/aisf', 7)).rejects.toBe(failure);
    });
  });
});
