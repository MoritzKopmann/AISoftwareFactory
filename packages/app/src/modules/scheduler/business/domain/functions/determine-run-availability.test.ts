import { describe, expect, it } from 'vitest';
import { determineRunAvailability } from './determine-run-availability.js';
import type { RunAvailabilityInput } from '../types/run-availability-input.js';
import type { SchedulableTicket } from '../types/schedulable-ticket.js';
import type { TicketType } from '../../../../../shared/ticket-type/ticket-type.js';

const readyLeaf: SchedulableTicket = {
  number: 42,
  title: 'Add login',
  status: 'ready',
  types: [],
  isLeaf: true,
  hasOpenBlocker: false,
  stuck: false,
  waiting: false,
  syncFailed: false,
  subIssueNumbers: [],
  snapshotTakenAt: '2026-09-29T10:00:00.000Z',
};

function buildInput(overrides: Partial<RunAvailabilityInput> = {}): RunAvailabilityInput {
  return {
    ticket: readyLeaf,
    subIssues: [],
    ticketIsRunning: false,
    runsBlocked: { blocked: false },
    projectOnboarded: true,
    trigger: 'manual',
    projectPaused: false,
    projectVibeMode: false,
    ...overrides,
  };
}

describe('determineRunAvailability', () => {
  it.each(['manual', 'auto'] as const)(
    'should be disabled with the reset time when usage is paused and the trigger is %s',
    (trigger) => {
      const input = buildInput({ trigger, usagePausedUntil: '2026-10-18T15:00:00.000Z' });

      expect(determineRunAvailability(input)).toEqual({
        kind: 'disabled',
        reason: 'Usage limit reached, resets at 2026-10-18T15:00:00.000Z',
      });
    },
  );

  it('should be available when the ticket is an unblocked ready leaf and nothing prevents a run', () => {
    expect(determineRunAvailability(buildInput())).toEqual({ kind: 'available' });
  });

  it('should be absent when the ticket is unknown', () => {
    const input: RunAvailabilityInput = {
      subIssues: [],
      ticketIsRunning: false,
      runsBlocked: { blocked: false },
      projectOnboarded: true,
      trigger: 'manual',
      projectPaused: false,
      projectVibeMode: false,
    };

    expect(determineRunAvailability(input)).toEqual({ kind: 'absent' });
  });

  it.each<[string, Partial<SchedulableTicket>]>([
    ['has an open blocker', { hasOpenBlocker: true }],
    ['is not a leaf', { isLeaf: false }],
    ['is in-progress', { status: 'in-progress' }],
    ['is planned', { status: 'planned' }],
  ])('should be absent when the ticket %s', (_description, ticketOverrides) => {
    const ticket = { ...readyLeaf, ...ticketOverrides };

    expect(determineRunAvailability(buildInput({ ticket }))).toEqual({ kind: 'absent' });
  });

  it('should be available when the ticket is labelled both ui and spike', () => {
    const ticket: SchedulableTicket = { ...readyLeaf, types: ['ui', 'spike'] };

    expect(determineRunAvailability(buildInput({ ticket }))).toEqual({ kind: 'available' });
  });

  it('should be disabled naming the ticket when it already has a run active', () => {
    const input = buildInput({ ticketIsRunning: true });

    expect(determineRunAvailability(input)).toEqual({
      kind: 'disabled',
      reason: '#42 is running',
    });
  });

  it('should be disabled with the reason when runs are blocked', () => {
    const input = buildInput({
      runsBlocked: { blocked: true, reason: 'ANTHROPIC_API_KEY is set' },
    });

    expect(determineRunAvailability(input)).toEqual({
      kind: 'disabled',
      reason: 'ANTHROPIC_API_KEY is set',
    });
  });

  it('should be disabled when the project is not onboarded', () => {
    expect(determineRunAvailability(buildInput({ projectOnboarded: false }))).toEqual({
      kind: 'disabled',
      reason: 'The project is not onboarded',
    });
  });

  it('should be available when the project is not onboarded and the ticket is an onboard leaf', () => {
    const ticket: SchedulableTicket = { ...readyLeaf, types: ['onboard'] };

    expect(determineRunAvailability(buildInput({ ticket, projectOnboarded: false }))).toEqual({
      kind: 'available',
    });
  });

  it('should be disabled when the project is not onboarded and the ticket is a task', () => {
    const ticket: SchedulableTicket = { ...readyLeaf, types: ['task'] };

    expect(determineRunAvailability(buildInput({ ticket, projectOnboarded: false }))).toEqual({
      kind: 'disabled',
      reason: 'The project is not onboarded',
    });
  });

  it("should be disabled when the snapshot is older than the ticket's last run end", () => {
    const input = buildInput({ lastRunEndedAt: '2026-09-29T10:00:01.000Z' });

    expect(determineRunAvailability(input)).toEqual({
      kind: 'disabled',
      reason: 'Waiting for GitHub to catch up',
    });
  });

  it("should be available when the snapshot is at least as new as the ticket's last run end", () => {
    const input = buildInput({ lastRunEndedAt: '2026-09-29T10:00:00.000Z' });

    expect(determineRunAvailability(input)).toEqual({ kind: 'available' });
  });

  it('should be disabled naming the running ticket when a hitl leaf has a run active', () => {
    const input = buildInput({ ticket: { ...readyLeaf, number: 7 }, ticketIsRunning: true });

    expect(determineRunAvailability(input)).toEqual({ kind: 'disabled', reason: '#7 is running' });
  });

  it('should be absent rather than disabled when an ineligible ticket has a run active', () => {
    const input = buildInput({
      ticket: { ...readyLeaf, hasOpenBlocker: true },
      ticketIsRunning: true,
    });

    expect(determineRunAvailability(input)).toEqual({ kind: 'absent' });
  });

  it.each<[string, Partial<SchedulableTicket>]>([
    ['an idea', { status: 'idea' }],
    ['a plan ticket', { status: 'plan' }],
    ['a plan ticket with sub-issues', { status: 'plan', isLeaf: false }],
    ['a ui idea', { status: 'idea', types: ['ui'] }],
  ])('should be available when the ticket is %s', (_description, ticketOverrides) => {
    const ticket = { ...readyLeaf, ...ticketOverrides };

    expect(determineRunAvailability(buildInput({ ticket }))).toEqual({ kind: 'available' });
  });

  it.each<[string, Partial<SchedulableTicket>]>([
    ['an idea', { status: 'idea', hasOpenBlocker: true }],
    ['a plan ticket', { status: 'plan', hasOpenBlocker: true }],
  ])('should be absent when %s has an open blocker', (_description, ticketOverrides) => {
    const ticket = { ...readyLeaf, ...ticketOverrides };

    expect(determineRunAvailability(buildInput({ ticket }))).toEqual({ kind: 'absent' });
  });

  it('should be disabled naming the spike when a plan ticket has an open spike sub-issue', () => {
    const ticket: SchedulableTicket = {
      ...readyLeaf,
      number: 7,
      status: 'plan',
      isLeaf: false,
      subIssueNumbers: [8, 9],
    };
    const subIssues: ReadonlyArray<SchedulableTicket> = [
      { ...readyLeaf, number: 8, status: 'closed', types: ['spike'] },
      { ...readyLeaf, number: 9, types: ['spike'] },
    ];

    expect(determineRunAvailability(buildInput({ ticket, subIssues }))).toEqual({
      kind: 'disabled',
      reason: 'Waiting for spike #9',
    });
  });

  it('should be available when a plan ticket has no open spike sub-issue', () => {
    const ticket: SchedulableTicket = {
      ...readyLeaf,
      number: 7,
      status: 'plan',
      isLeaf: false,
      subIssueNumbers: [8, 9],
    };
    const subIssues: ReadonlyArray<SchedulableTicket> = [
      { ...readyLeaf, number: 8, status: 'closed', types: ['spike'] },
      { ...readyLeaf, number: 9, types: ['task'] },
    ];

    expect(determineRunAvailability(buildInput({ ticket, subIssues }))).toEqual({
      kind: 'available',
    });
  });

  describe('manual trigger', () => {
    it('should be available when the project is paused', () => {
      expect(determineRunAvailability(buildInput({ projectPaused: true }))).toEqual({
        kind: 'available',
      });
    });
  });

  describe('auto trigger', () => {
    it('should be available when the ticket is an unblocked ready leaf', () => {
      expect(determineRunAvailability(buildInput({ trigger: 'auto' }))).toEqual({
        kind: 'available',
      });
    });

    it('should be available when the ticket is a ready spike', () => {
      const ticket: SchedulableTicket = { ...readyLeaf, types: ['spike'] };

      expect(determineRunAvailability(buildInput({ trigger: 'auto', ticket }))).toEqual({
        kind: 'available',
      });
    });

    it('should be available when the ticket is a ui idea', () => {
      const ticket: SchedulableTicket = { ...readyLeaf, status: 'idea', types: ['ui'] };

      expect(determineRunAvailability(buildInput({ trigger: 'auto', ticket }))).toEqual({
        kind: 'available',
      });
    });

    describe('bug idea', () => {
      const bugIdea: SchedulableTicket = { ...readyLeaf, status: 'idea', types: ['bug'] };

      it('should be available when nothing holds the bug idea back', () => {
        expect(determineRunAvailability(buildInput({ trigger: 'auto', ticket: bugIdea }))).toEqual({
          kind: 'available',
        });
      });

      it.each<[string, Partial<RunAvailabilityInput>, string]>([
        ['the project is paused', { projectPaused: true }, 'The project is paused'],
        ['the idea is stuck', { ticket: { ...bugIdea, stuck: true } }, '#42 is stuck'],
        [
          'the idea is waiting',
          { ticket: { ...bugIdea, waiting: true } },
          '#42 is waiting for a human',
        ],
        [
          'the usage limit is reached',
          { usagePausedUntil: '2026-10-18T15:00:00.000Z' },
          'Usage limit reached, resets at 2026-10-18T15:00:00.000Z',
        ],
      ])('should be disabled with the reason when %s', (_description, overrides, reason) => {
        const input = buildInput({ trigger: 'auto', ticket: bugIdea, ...overrides });

        expect(determineRunAvailability(input)).toEqual({ kind: 'disabled', reason });
      });

      it('should be absent when the bug idea has an open blocker', () => {
        const ticket: SchedulableTicket = { ...bugIdea, hasOpenBlocker: true };

        expect(determineRunAvailability(buildInput({ trigger: 'auto', ticket }))).toEqual({
          kind: 'absent',
        });
      });
    });

    it.each<[string, ReadonlyArray<TicketType>]>([
      ['no type', []],
      ['type skill', ['skill']],
    ])('should be absent when the ticket is an idea with %s', (_description, types) => {
      const ticket: SchedulableTicket = { ...readyLeaf, status: 'idea', types };

      expect(determineRunAvailability(buildInput({ trigger: 'auto', ticket }))).toEqual({
        kind: 'absent',
      });
    });

    it('should be absent when the ticket is an idea', () => {
      const ticket: SchedulableTicket = { ...readyLeaf, status: 'idea' };

      expect(determineRunAvailability(buildInput({ trigger: 'auto', ticket }))).toEqual({
        kind: 'absent',
      });
    });

    it.each<[string, Partial<SchedulableTicket>]>([
      ['is stuck', { stuck: true }],
      ['is waiting', { waiting: true }],
      ['failed to sync', { syncFailed: true }],
    ])('should be disabled when the ticket %s', (_description, ticketOverrides) => {
      const ticket = { ...readyLeaf, ...ticketOverrides };

      expect(determineRunAvailability(buildInput({ trigger: 'auto', ticket })).kind).toBe(
        'disabled',
      );
    });

    it('should be disabled when the project is paused', () => {
      expect(
        determineRunAvailability(buildInput({ trigger: 'auto', projectPaused: true })).kind,
      ).toBe('disabled');
    });
  });

  describe('rework of an in-review ticket', () => {
    const reviewedTicket: SchedulableTicket = {
      ...readyLeaf,
      number: 7,
      status: 'in-review',
      openPullRequest: {
        approved: false,
        checks: 'none' as const,
        mergeable: 'mergeable',
        lastReviewActivityAt: '2026-10-18T10:00:00Z',
      },
      snapshotTakenAt: '2026-10-18T11:00:00.000Z',
    };
    const lastRunEndedAt = '2026-10-18T09:00:00.000Z';

    function reworkInput(
      ticketOverrides: Partial<SchedulableTicket> = {},
      inputOverrides: Partial<RunAvailabilityInput> = {},
    ): RunAvailabilityInput {
      return buildInput({
        ticket: { ...reviewedTicket, ...ticketOverrides },
        lastRunEndedAt,
        trigger: 'auto',
        ...inputOverrides,
      });
    }

    it('should be available when review activity came after the last run ended', () => {
      expect(determineRunAvailability(reworkInput())).toEqual({ kind: 'available' });
    });

    it('should be absent when the ticket is an onboard ticket with review activity', () => {
      expect(determineRunAvailability(reworkInput({ types: ['onboard'] }))).toEqual({
        kind: 'absent',
      });
    });

    it('should be absent when the review activity came before the last run ended', () => {
      const openPullRequest = {
        approved: false,
        checks: 'none' as const,
        mergeable: 'mergeable' as const,
        lastReviewActivityAt: '2026-10-18T08:59:59Z',
      };

      expect(determineRunAvailability(reworkInput({ openPullRequest }))).toEqual({
        kind: 'absent',
      });
    });

    it('should be absent when the activity is in the same second as the run end but earlier', () => {
      const openPullRequest = {
        approved: false,
        checks: 'none' as const,
        mergeable: 'mergeable' as const,
        lastReviewActivityAt: '2026-10-18T09:00:00Z',
      };

      expect(
        determineRunAvailability(
          reworkInput({ openPullRequest }, { lastRunEndedAt: '2026-10-18T09:00:00.500Z' }),
        ),
      ).toEqual({ kind: 'absent' });
    });

    it('should be available when review activity exists and no run ever ended', () => {
      const input = buildInput({ ticket: reviewedTicket, trigger: 'auto' });

      expect(determineRunAvailability(input)).toEqual({ kind: 'available' });
    });

    it('should be absent when the pull request is approved and has no conflict', () => {
      const openPullRequest = {
        approved: true,
        checks: 'none' as const,
        mergeable: 'mergeable' as const,
        lastReviewActivityAt: '2026-10-18T10:00:00Z',
      };

      expect(determineRunAvailability(reworkInput({ openPullRequest }))).toEqual({
        kind: 'absent',
      });
    });

    it('should be available when the pull request conflicts, also when approved', () => {
      const openPullRequest = {
        approved: true,
        mergeable: 'conflicting' as const,
        checks: 'none' as const,
      };

      expect(determineRunAvailability(reworkInput({ openPullRequest }))).toEqual({
        kind: 'available',
      });
    });

    it('should be available when vibe mode is on and the pull request checks are failing', () => {
      const openPullRequest = {
        approved: false,
        mergeable: 'mergeable' as const,
        checks: 'failing' as const,
      };

      expect(
        determineRunAvailability(reworkInput({ openPullRequest }, { projectVibeMode: true })),
      ).toEqual({ kind: 'available' });
    });

    it('should be absent when vibe mode is off and the pull request checks are failing', () => {
      const openPullRequest = {
        approved: false,
        mergeable: 'mergeable' as const,
        checks: 'failing' as const,
      };

      expect(determineRunAvailability(reworkInput({ openPullRequest }))).toEqual({
        kind: 'absent',
      });
    });

    it('should be absent when the ticket has no open pull request', () => {
      const ticket: SchedulableTicket = { ...readyLeaf, number: 7, status: 'in-review' };

      expect(determineRunAvailability(reworkInput({}, { ticket }))).toEqual({
        kind: 'absent',
      });
    });

    it('should be disabled as stuck when a stuck ticket has a conflicting pull request', () => {
      const openPullRequest = {
        approved: false,
        mergeable: 'conflicting' as const,
        checks: 'none' as const,
      };

      expect(determineRunAvailability(reworkInput({ openPullRequest, stuck: true }))).toEqual({
        kind: 'disabled',
        reason: '#7 is stuck',
      });
    });

    it('should be available for a manual trigger by the same rule', () => {
      expect(determineRunAvailability(reworkInput({}, { trigger: 'manual' }))).toEqual({
        kind: 'available',
      });
    });
  });

  it.each(['auto', 'manual'] as const)(
    'should be available when a ui ticket is at plan and the trigger is %s',
    (trigger) => {
      const ticket: SchedulableTicket = { ...readyLeaf, status: 'plan', types: ['ui'] };

      expect(determineRunAvailability(buildInput({ trigger, ticket }))).toEqual({
        kind: 'available',
      });
    },
  );

  it('should be available when a ui leaf is ready with no open blocker', () => {
    const ticket: SchedulableTicket = { ...readyLeaf, types: ['ui'] };

    expect(determineRunAvailability(buildInput({ ticket }))).toEqual({ kind: 'available' });
  });

  it('should be available for rework when a ui leaf is in review with new review activity', () => {
    const ticket: SchedulableTicket = {
      ...readyLeaf,
      status: 'in-review',
      types: ['ui'],
      openPullRequest: {
        approved: false,
        checks: 'none' as const,
        mergeable: 'mergeable',
        lastReviewActivityAt: '2026-10-18T10:00:00Z',
      },
      snapshotTakenAt: '2026-10-18T11:00:00.000Z',
    };

    expect(
      determineRunAvailability(
        buildInput({ ticket, lastRunEndedAt: '2026-10-18T09:00:00.000Z', trigger: 'auto' }),
      ),
    ).toEqual({ kind: 'available' });
  });
});
