import { describe, expect, it } from 'vitest';
import { FakeAgentRunsApi } from '../../testing/fake-agent-runs-api.js';
import { AgentRunsAdapter } from './agent-runs-adapter.js';

describe('AgentRunsAdapter', () => {
  describe('activeRunTicketNumbers', () => {
    it('should leave out the application run when ticket numbers are listed', async () => {
      const adapter = new AgentRunsAdapter(new FakeAgentRunsApi([141, null]));

      const ticketNumbers = await adapter.activeRunTicketNumbers('moritz/aisf');

      expect(ticketNumbers).toEqual([141]);
    });
  });

  describe('waitsOf', () => {
    it('should leave out the wait of the application run when waits are listed', async () => {
      const adapter = new AgentRunsAdapter(new FakeAgentRunsApi([141, null]));

      const waits = await adapter.waitsOf('moritz/aisf');

      expect(waits).toEqual([
        { ticketNumber: 141, kind: 'question', since: '2026-10-06T10:00:00.000Z' },
      ]);
    });
  });
});
