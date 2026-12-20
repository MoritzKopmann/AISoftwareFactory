import { describe, expect, it, vi } from 'vitest';
import { UpstreamError } from '../../../../shared/errors.js';
import type { ClosingPullRequest } from '../../business/domain/types/closing-pull-request.js';
import type { ReviewedTicket } from '../../business/domain/types/reviewed-ticket.js';
import { PullRequestMergeFailedError } from '../../business/errors/pull-request-merge-failed-error.js';
import type { ProjectPort, SchedulerProject } from '../port/project/project-port.js';
import { FakeClock } from '../../../../shared/testing/fake-clock.js';
import { MergeService } from './merge-service.js';
import {
  FakePullRequestMerges,
  FakeProjectPort,
  FakeRunPort,
  FakeTicketPort,
} from '../../testing/fake-scheduler-ports.js';

const approvedPullRequest: ClosingPullRequest = {
  number: 201,
  state: 'OPEN',
  approved: true,
  checks: 'passing',
  mergeable: 'mergeable',
  canBeRebased: true,
  headCommit: 'abc123',
};

const approvedTicket: ReviewedTicket = {
  number: 140,
  status: 'in-review',
  types: [],
  stuck: false,
  closingPullRequests: [approvedPullRequest],
};

function buildSubject(
  tickets: ReadonlyArray<ReviewedTicket> = [approvedTicket],
  projectPort: ProjectPort = new FakeProjectPort(),
  clock: FakeClock = new FakeClock('2026-09-29T10:00:00.000Z'),
) {
  const pullRequestMerges = new FakePullRequestMerges();
  const runPort = new FakeRunPort();
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const ticketPort = new FakeTicketPort(undefined, [], tickets);
  const service = new MergeService({
    pullRequestMerges,
    runPort,
    ticketPort,
    projectPort,
    clock,
    logger,
  });
  return { service, pullRequestMerges, runPort, logger, ticketPort, clock };
}

describe('MergeService', () => {
  it('should rebase-merge the pull request pinned to its head commit when it is approved, green and rebaseable', async () => {
    const { service, pullRequestMerges } = buildSubject();

    await service.mergeApproved('moritz/aisf');

    expect(pullRequestMerges.calls).toEqual(['merge #201 abc123']);
  });

  it('should merge nothing when the pull request is not approved', async () => {
    const notApproved: ReviewedTicket = {
      ...approvedTicket,
      closingPullRequests: [{ ...approvedPullRequest, approved: false }],
    };
    const { service, pullRequestMerges } = buildSubject([notApproved]);

    await service.mergeApproved('moritz/aisf');

    expect(pullRequestMerges.calls).toEqual([]);
  });

  it('should merge nothing when the ticket has an active run', async () => {
    const { service, pullRequestMerges, runPort } = buildSubject();
    runPort.activeTicketNumbers = [140];

    await service.mergeApproved('moritz/aisf');

    expect(pullRequestMerges.calls).toEqual([]);
  });

  it('should merge nothing when the project is unknown', async () => {
    const unknownProject: ProjectPort = { find: async () => undefined };
    const { service, pullRequestMerges } = buildSubject([approvedTicket], unknownProject);

    await service.mergeApproved('moritz/aisf');

    expect(pullRequestMerges.calls).toEqual([]);
  });

  it('should merge the pull request once when a second snapshot arrives during the merge', async () => {
    const { service, pullRequestMerges } = buildSubject();
    let finishMerge: () => void = () => undefined;
    pullRequestMerges.mergeGate = new Promise<void>((resolve) => {
      finishMerge = resolve;
    });

    const firstExecution = service.mergeApproved('moritz/aisf');
    await service.mergeApproved('moritz/aisf');
    finishMerge();
    await firstExecution;

    expect(pullRequestMerges.calls).toEqual(['merge #201 abc123']);
  });

  it('should merge the pull request again when an earlier merge attempt failed', async () => {
    const { service, pullRequestMerges, logger } = buildSubject();
    pullRequestMerges.mergeError = new PullRequestMergeFailedError('head moved');

    await service.mergeApproved('moritz/aisf');
    pullRequestMerges.mergeError = undefined;
    await service.mergeApproved('moritz/aisf');

    expect(pullRequestMerges.calls).toEqual(['merge #201 abc123', 'merge #201 abc123']);
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining('head moved'));
  });

  describe('with vibe mode', () => {
    const vibeProject: SchedulerProject = {
      repository: { owner: 'moritz', name: 'aisf' },
      onboarded: true,
      paused: false,
      vibeMode: true,
    };
    const vibePullRequest: ClosingPullRequest = { ...approvedPullRequest, approved: false };

    function vibeTicket(overrides: Partial<ClosingPullRequest> = {}): ReviewedTicket {
      return { ...approvedTicket, closingPullRequests: [{ ...vibePullRequest, ...overrides }] };
    }

    function vibeSubject(
      tickets: ReadonlyArray<ReviewedTicket>,
      project: SchedulerProject = vibeProject,
    ) {
      return buildSubject(tickets, new FakeProjectPort(project));
    }

    it('should merge the approved pull request on the first pass when vibe mode is off and checks are none', async () => {
      const ticket = {
        ...approvedTicket,
        closingPullRequests: [{ ...approvedPullRequest, checks: 'none' as const }],
      };
      const { service, pullRequestMerges } = buildSubject([ticket]);

      await service.mergeApproved('moritz/aisf');

      expect(pullRequestMerges.calls).toEqual(['merge #201 abc123']);
    });

    it('should merge nothing when vibe mode is off and the pull request is not approved', async () => {
      const { service, pullRequestMerges } = buildSubject([vibeTicket()]);

      await service.mergeApproved('moritz/aisf');

      expect(pullRequestMerges.calls).toEqual([]);
    });

    it('should merge the pull request when vibe mode is on and the checks are passing', async () => {
      const { service, pullRequestMerges } = vibeSubject([vibeTicket()]);

      await service.mergeApproved('moritz/aisf');

      expect(pullRequestMerges.calls).toEqual(['merge #201 abc123']);
    });

    it('should merge nothing and read nothing fresh when the checks are none and the head is new', async () => {
      const { service, pullRequestMerges, ticketPort } = vibeSubject([
        vibeTicket({ checks: 'none' }),
      ]);

      await service.mergeApproved('moritz/aisf');

      expect(pullRequestMerges.calls).toEqual([]);
      expect(ticketPort.calls).toEqual([]);
    });

    it('should merge the pull request when the head was seen before and the fresh checks are none', async () => {
      const { service, pullRequestMerges } = vibeSubject([vibeTicket({ checks: 'none' })]);

      await service.mergeApproved('moritz/aisf');
      await service.mergeApproved('moritz/aisf');

      expect(pullRequestMerges.calls).toEqual(['merge #201 abc123']);
    });

    it('should merge the pull request when the head was seen before and the fresh checks are passing', async () => {
      const { service, pullRequestMerges, ticketPort } = vibeSubject([
        vibeTicket({ checks: 'none' }),
      ]);
      ticketPort.freshChecks = 'passing';

      await service.mergeApproved('moritz/aisf');
      await service.mergeApproved('moritz/aisf');

      expect(pullRequestMerges.calls).toEqual(['merge #201 abc123']);
    });

    it('should merge nothing when the fresh checks read pending', async () => {
      const { service, pullRequestMerges, ticketPort } = vibeSubject([
        vibeTicket({ checks: 'none' }),
      ]);
      ticketPort.freshChecks = 'pending';

      await service.mergeApproved('moritz/aisf');
      await service.mergeApproved('moritz/aisf');

      expect(pullRequestMerges.calls).toEqual([]);
    });

    it('should merge nothing when the fresh checks read failing', async () => {
      const { service, pullRequestMerges, ticketPort } = vibeSubject([
        vibeTicket({ checks: 'none' }),
      ]);
      ticketPort.freshChecks = 'failing';

      await service.mergeApproved('moritz/aisf');
      await service.mergeApproved('moritz/aisf');

      expect(pullRequestMerges.calls).toEqual([]);
    });

    it('should merge nothing and go on to the next pull request when the fresh read throws', async () => {
      const other: ReviewedTicket = {
        ...approvedTicket,
        number: 141,
        closingPullRequests: [{ ...vibePullRequest, number: 202, headCommit: 'def456' }],
      };
      const { service, pullRequestMerges, ticketPort } = vibeSubject([
        vibeTicket({ checks: 'none' }),
        other,
      ]);
      ticketPort.freshChecksFailure = new UpstreamError('gh down');

      await service.mergeApproved('moritz/aisf');
      await service.mergeApproved('moritz/aisf');

      expect(pullRequestMerges.calls).toEqual(['merge #202 def456', 'merge #202 def456']);
    });

    it('should merge nothing when the checks are failing', async () => {
      const { service, pullRequestMerges } = vibeSubject([vibeTicket({ checks: 'failing' })]);

      await service.mergeApproved('moritz/aisf');

      expect(pullRequestMerges.calls).toEqual([]);
    });

    it('should flag the ticket stuck once when the checks stay pending for 1 h', async () => {
      const clock = new FakeClock('2026-09-29T10:00:00.000Z');
      const { service, ticketPort } = buildSubject(
        [vibeTicket({ checks: 'pending' })],
        new FakeProjectPort(vibeProject),
        clock,
      );

      await service.mergeApproved('moritz/aisf');
      clock.setNow('2026-09-29T11:00:00.000Z');
      await service.mergeApproved('moritz/aisf');
      await service.mergeApproved('moritz/aisf');

      expect(ticketPort.calls).toEqual([
        expect.stringMatching(/^flagStuck moritz\/aisf #140 .*#201.*1 h/),
      ]);
    });

    it('should not flag the ticket stuck when the checks are pending for under 1 h', async () => {
      const clock = new FakeClock('2026-09-29T10:00:00.000Z');
      const { service, ticketPort } = buildSubject(
        [vibeTicket({ checks: 'pending' })],
        new FakeProjectPort(vibeProject),
        clock,
      );

      await service.mergeApproved('moritz/aisf');
      clock.setNow('2026-09-29T10:59:00.000Z');
      await service.mergeApproved('moritz/aisf');

      expect(ticketPort.calls).toEqual([]);
    });

    it('should flag the ticket stuck once with the gh message when GitHub rejects the merge on the same head', async () => {
      const { service, pullRequestMerges, ticketPort } = vibeSubject([vibeTicket()]);
      pullRequestMerges.mergeError = new PullRequestMergeFailedError('needs review');

      await service.mergeApproved('moritz/aisf');
      await service.mergeApproved('moritz/aisf');

      expect(ticketPort.calls).toEqual([expect.stringContaining('needs review')]);
      expect(ticketPort.calls).toHaveLength(1);
    });

    it('should flag the ticket stuck on the next pass when flagging failed the first time', async () => {
      const { service, pullRequestMerges, ticketPort } = vibeSubject([vibeTicket()]);
      pullRequestMerges.mergeError = new PullRequestMergeFailedError('needs review');
      ticketPort.flagStuckFailure = new Error('network');

      await expect(service.mergeApproved('moritz/aisf')).rejects.toThrow('network');
      await service.mergeApproved('moritz/aisf');

      expect(ticketPort.calls).toEqual([expect.stringContaining('needs review')]);
    });

    it('should merge nothing when the project reads vibe mode off before the merge', async () => {
      const reads = [vibeProject, { ...vibeProject, vibeMode: false }];
      const projectPort: ProjectPort = {
        find: async () => reads.shift() ?? { ...vibeProject, vibeMode: false },
      };
      const { service, pullRequestMerges } = buildSubject([vibeTicket()], projectPort);

      await service.mergeApproved('moritz/aisf');

      expect(pullRequestMerges.calls).toEqual([]);
    });

    it('should merge nothing when the project is paused', async () => {
      const { service, pullRequestMerges } = vibeSubject([vibeTicket()], {
        ...vibeProject,
        paused: true,
      });

      await service.mergeApproved('moritz/aisf');

      expect(pullRequestMerges.calls).toEqual([]);
    });

    it('should merge nothing when the pull request conflicts', async () => {
      const { service, pullRequestMerges } = vibeSubject([
        vibeTicket({ mergeable: 'conflicting' }),
      ]);

      await service.mergeApproved('moritz/aisf');

      expect(pullRequestMerges.calls).toEqual([]);
    });

    it('should merge nothing when the ticket is in-progress', async () => {
      const { service, pullRequestMerges } = vibeSubject([
        { ...vibeTicket(), status: 'in-progress' },
      ]);

      await service.mergeApproved('moritz/aisf');

      expect(pullRequestMerges.calls).toEqual([]);
    });

    it('should merge nothing when the ticket is stuck', async () => {
      const { service, pullRequestMerges } = vibeSubject([{ ...vibeTicket(), stuck: true }]);

      await service.mergeApproved('moritz/aisf');

      expect(pullRequestMerges.calls).toEqual([]);
    });
  });
});
