import { Hono } from 'hono';
import { statusForDomainError } from '../../../../shared/http.js';
import type { AppRunService } from '../../business/service/app-run-service.js';
import { appSessionPressRequestSchema } from '../dto/api/app-session-schemas.js';
import { toAppRunPressResponse, toAppSessionResponse } from '../dto/mapper/app-session-mapper.js';
import { readJsonBody } from './read-json-body.js';

export function createAppSessionRoutes(
  appRunService: Pick<AppRunService, 'press' | 'readSession'>,
): Hono {
  return new Hono()
    .post('/:owner/:name/app-session', async (context) => {
      const parsedBody = appSessionPressRequestSchema.safeParse(await readJsonBody(context));
      if (!parsedBody.success) {
        return context.json({ message: parsedBody.error.issues[0]?.message }, 400);
      }

      try {
        const instruction = parsedBody.data.instruction;
        const outcome = await appRunService.press(
          `${context.req.param('owner')}/${context.req.param('name')}`,
          ...(instruction === undefined || instruction === '' ? [] : [instruction]),
        );
        return context.json(toAppRunPressResponse(outcome), outcome.kind === 'started' ? 201 : 202);
      } catch (error) {
        const status = statusForDomainError(error);
        if (status === undefined || !(error instanceof Error)) {
          throw error;
        }
        return context.json({ message: error.message }, status);
      }
    })
    .get('/:owner/:name/app-session', async (context) => {
      const session = await appRunService.readSession(
        `${context.req.param('owner')}/${context.req.param('name')}`,
      );
      return context.json(toAppSessionResponse(session));
    });
}
