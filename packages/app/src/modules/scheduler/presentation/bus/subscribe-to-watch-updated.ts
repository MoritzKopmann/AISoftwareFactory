import type { EventSubscriber } from '../../../../shared/event-bus.js';
import type { PollService } from '../../business/service/poll-service.js';

export function subscribeToWatchUpdated(
  subscriber: EventSubscriber,
  pollService: Pick<PollService, 'processPoll'>,
): () => void {
  return subscriber.on('watch.updated', ({ projectId }) => {
    void pollService.processPoll(projectId);
  });
}
