import { z } from 'zod';
import { activeRunResponseSchema, lastRunResponseSchema } from './runs-schemas.js';

export const appSessionPressRequestSchema = z.object({
  instruction: z.string().trim().max(10_000).optional(),
});
export type AppSessionPressRequest = z.infer<typeof appSessionPressRequestSchema>;

export const appSessionPushedResponseSchema = z.object({ kind: z.literal('pushed') });
export type AppSessionPushedResponse = z.infer<typeof appSessionPushedResponseSchema>;

export const appSessionResponseSchema = z.object({
  activeRun: activeRunResponseSchema.optional(),
  lastRun: lastRunResponseSchema.optional(),
});
export type AppSessionResponse = z.infer<typeof appSessionResponseSchema>;
