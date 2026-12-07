import { Hono } from 'hono';
import type { RunQueryService } from '../../business/service/run-query-service.js';
import { streamSessionFrames } from './create-session-stream-routes.js';

export function createApplicationSessionStreamRoutes(runQueryService: RunQueryService): Hono {
  return new Hono().get('/api/projects/:owner/:name/app-session/session', (context) => {
    const projectId = `${context.req.param('owner')}/${context.req.param('name')}`;
    return streamSessionFrames(context, (send) =>
      runQueryService.watchApplicationSession(projectId, send),
    );
  });
}
