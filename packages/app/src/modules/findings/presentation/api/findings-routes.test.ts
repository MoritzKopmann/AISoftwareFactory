import { Hono } from 'hono';
import { beforeEach, describe, expect, it } from 'vitest';
import { FindingService } from '../../business/service/finding-service.js';
import { FakeEventPublisher } from '../../../../shared/testing/fake-event-publisher.js';
import { FakeProjectPort, FakeTicketPort } from '../../testing/fake-findings-ports.js';
import { InMemoryFindingRepository } from '../../testing/in-memory-finding-repository.js';
import { findingsResponseSchema } from '../dto/api/findings-schemas.js';
import { createFindingsRoutes } from './findings-routes.js';

const reportedAt = '2026-09-29T10:00:00.000Z';

const ticketlessFinding = {
  projectId: 'moritz/aisf',
  runId: 'run-1',
  kind: 'bug',
  location: 'src/a.ts:12',
  summary: 'Retry loop never stops',
  reportedAt,
} as const;

function newFinding(ticketNumber: number) {
  return { ...ticketlessFinding, ticketNumber };
}

describe('createFindingsRoutes', () => {
  let findingRepository: InMemoryFindingRepository;
  let ticketPort: FakeTicketPort;
  let app: Hono;

  beforeEach(() => {
    findingRepository = new InMemoryFindingRepository();
    ticketPort = new FakeTicketPort();
    const clock = { now: () => '2026-09-29T11:00:00.000Z' };
    app = new Hono().route(
      '/',
      createFindingsRoutes(
        new FindingService({
          findingRepository,
          ticketPort,
          projectPort: new FakeProjectPort(),
          events: new FakeEventPublisher(),
          clock,
        }),
      ),
    );
  });

  describe('GET /:owner/:name/findings', () => {
    it('should answer 200 with the project findings when no ticket is given', async () => {
      await findingRepository.insert(newFinding(141));
      await findingRepository.insert(newFinding(142));

      const response = await app.request('/api/projects/moritz/aisf/findings');

      expect(response.status).toBe(200);
      const body = findingsResponseSchema.parse(await response.json());
      expect(body.findings.map(({ id }) => id)).toEqual([1, 2]);
    });

    it('should list only that ticket when the ticket query is given', async () => {
      await findingRepository.insert(newFinding(141));
      await findingRepository.insert(newFinding(142));

      const response = await app.request('/api/projects/moritz/aisf/findings?ticket=142');

      const body = findingsResponseSchema.parse(await response.json());
      expect(body.findings.map(({ ticketNumber }) => ticketNumber)).toEqual([142]);
    });

    it('should answer 400 when the ticket query is not a positive integer', async () => {
      const response = await app.request('/api/projects/moritz/aisf/findings?ticket=abc');

      expect(response.status).toBe(400);
    });

    it('should carry the created ticket number when a finding is ticketed', async () => {
      await findingRepository.insert(newFinding(141));
      ticketPort.createdNumber = 207;
      await app.request('/api/projects/moritz/aisf/findings/1/ticket', { method: 'POST' });

      const response = await app.request('/api/projects/moritz/aisf/findings');

      expect(findingsResponseSchema.parse(await response.json()).findings).toMatchObject([
        { state: 'ticketed', createdTicketNumber: 207 },
      ]);
    });
  });

  describe('GET /:owner/:name/findings with a finding with no ticket', () => {
    beforeEach(async () => {
      await findingRepository.insert(ticketlessFinding);
    });

    it('should leave the ticket number out when the finding has no ticket', async () => {
      const response = await app.request('/api/projects/moritz/aisf/findings');

      const body = (await response.json()) as { readonly findings: ReadonlyArray<object> };
      expect(findingsResponseSchema.parse(body).findings).toHaveLength(1);
      expect(body.findings[0]).not.toHaveProperty('ticketNumber');
    });

    it('should list no finding when a ticket query is given', async () => {
      const response = await app.request('/api/projects/moritz/aisf/findings?ticket=141');

      expect(findingsResponseSchema.parse(await response.json()).findings).toEqual([]);
    });
  });

  describe('POST /:owner/:name/findings/:id/ticket', () => {
    it('should answer 200 with the ticketed finding when Create ticket is used', async () => {
      await findingRepository.insert(newFinding(141));
      ticketPort.createdNumber = 207;

      const response = await app.request('/api/projects/moritz/aisf/findings/1/ticket', {
        method: 'POST',
      });

      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        id: 1,
        state: 'ticketed',
        createdTicketNumber: 207,
      });
    });

    it('should answer 404 when the finding is unknown', async () => {
      const response = await app.request('/api/projects/moritz/aisf/findings/9/ticket', {
        method: 'POST',
      });

      expect(response.status).toBe(404);
    });

    it('should answer 409 when the finding is not open', async () => {
      await findingRepository.insert(newFinding(141));
      await app.request('/api/projects/moritz/aisf/findings/1/ticket', { method: 'POST' });

      const response = await app.request('/api/projects/moritz/aisf/findings/1/ticket', {
        method: 'POST',
      });

      expect(response.status).toBe(409);
    });

    it('should answer 400 when the finding id is not a positive integer', async () => {
      const response = await app.request('/api/projects/moritz/aisf/findings/abc/ticket', {
        method: 'POST',
      });

      expect(response.status).toBe(400);
    });
  });

  describe('POST /:owner/:name/findings/:id/dismiss', () => {
    it('should answer 200 with the dismissed finding when Dismiss is used', async () => {
      await findingRepository.insert(newFinding(141));

      const response = await app.request('/api/projects/moritz/aisf/findings/1/dismiss', {
        method: 'POST',
      });

      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ id: 1, state: 'dismissed' });
    });

    it('should answer 404 when the finding is unknown', async () => {
      const response = await app.request('/api/projects/moritz/aisf/findings/9/dismiss', {
        method: 'POST',
      });

      expect(response.status).toBe(404);
    });

    it('should answer 409 when the finding is not open', async () => {
      await findingRepository.insert(newFinding(141));
      await app.request('/api/projects/moritz/aisf/findings/1/dismiss', { method: 'POST' });

      const response = await app.request('/api/projects/moritz/aisf/findings/1/dismiss', {
        method: 'POST',
      });

      expect(response.status).toBe(409);
    });
  });
});
