import { describe, expect, it, vi } from 'vitest';
import { subscribeToWatchUpdated } from './subscribe-to-watch-updated.js';
import type { DomainEvents } from '../../../../shared/event-bus.js';
import { InMemoryEventBus } from '../../../../shared/in-memory-event-bus.js';

const watchUpdated: DomainEvents['watch.updated'] = {
  projectId: 'owner/name',
  changed: false,
  polledAt: '2026-10-17T10:00:00.000Z',
};

function buildSubject() {
  const bus = new InMemoryEventBus<DomainEvents>();
  const processPollSpy = vi.fn(async () => undefined);
  const unsubscribe = subscribeToWatchUpdated(bus, { processPoll: processPollSpy });
  return { bus, processPollSpy, unsubscribe };
}

describe('subscribeToWatchUpdated', () => {
  it('should process the poll of the project when watch.updated is emitted without changes', async () => {
    const { bus, processPollSpy } = buildSubject();

    bus.emit('watch.updated', watchUpdated);

    await vi.waitFor(() => expect(processPollSpy).toHaveBeenCalledWith('owner/name'));
  });

  it('should stop processing polls when the returned unsubscribe is called', async () => {
    const { bus, processPollSpy, unsubscribe } = buildSubject();

    unsubscribe();
    bus.emit('watch.updated', watchUpdated);
    await Promise.resolve();

    expect(processPollSpy).not.toHaveBeenCalled();
  });
});
