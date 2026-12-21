import { describe, expect, it, vi } from 'vitest';
import { PollService } from './poll-service.js';
import type { MergeService } from './merge-service.js';
import type { TicketRunService } from './ticket-run-service.js';

function buildSubject(
  startDue: TicketRunService['startDue'] = async () => [],
  continuePaused: TicketRunService['continuePaused'] = async () => undefined,
  mergeApproved: MergeService['mergeApproved'] = async () => undefined,
) {
  const startDueSpy = vi.fn(startDue);
  const continuePausedSpy = vi.fn(continuePaused);
  const mergeApprovedSpy = vi.fn(mergeApproved);
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const pollService = new PollService({
    ticketRunService: { startDue: startDueSpy, continuePaused: continuePausedSpy },
    mergeService: { mergeApproved: mergeApprovedSpy },
    logger,
  });
  return { pollService, startDueSpy, continuePausedSpy, mergeApprovedSpy, logger };
}

describe('PollService', () => {
  it('should start the due tickets of the project when a poll is processed', async () => {
    const { pollService, startDueSpy } = buildSubject();

    await pollService.processPoll('owner/name');

    expect(startDueSpy).toHaveBeenCalledWith('owner/name');
  });

  it('should log the failure and not reject when startDue rejects', async () => {
    const { pollService, logger } = buildSubject(async () => {
      throw new Error('boom');
    });

    await expect(pollService.processPoll('owner/name')).resolves.toBeUndefined();

    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('boom'));
  });

  it('should continue the paused runs before it starts the due tickets when a poll is processed', async () => {
    const calledSteps: string[] = [];
    const { pollService, startDueSpy } = buildSubject(
      async () => {
        calledSteps.push('startDue');
        return [];
      },
      async () => {
        calledSteps.push('continuePaused');
      },
    );

    await pollService.processPoll('owner/name');

    expect(startDueSpy).toHaveBeenCalled();
    expect(calledSteps).toEqual(['continuePaused', 'startDue']);
  });

  it('should log the failure and still start the due tickets when continuePaused rejects', async () => {
    const { pollService, startDueSpy, logger } = buildSubject(undefined, async () => {
      throw new Error('stuck-boom');
    });

    await pollService.processPoll('owner/name');

    expect(startDueSpy).toHaveBeenCalledWith('owner/name');
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('stuck-boom'));
  });

  it('should merge the approved pull requests after the other steps when a poll is processed', async () => {
    const calledSteps: string[] = [];
    const { pollService, mergeApprovedSpy } = buildSubject(
      async () => {
        calledSteps.push('startDue');
        return [];
      },
      async () => {
        calledSteps.push('continuePaused');
      },
      async () => {
        calledSteps.push('mergeApproved');
      },
    );

    await pollService.processPoll('owner/name');

    expect(mergeApprovedSpy).toHaveBeenCalledWith('owner/name');
    expect(calledSteps).toEqual(['continuePaused', 'startDue', 'mergeApproved']);
  });

  it('should log the failure and not reject when mergeApproved rejects', async () => {
    const { pollService, logger } = buildSubject(undefined, undefined, async () => {
      throw new Error('merge-boom');
    });

    await expect(pollService.processPoll('owner/name')).resolves.toBeUndefined();

    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('merge-boom'));
  });
});
