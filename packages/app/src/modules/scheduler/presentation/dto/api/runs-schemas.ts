import { z } from 'zod';

export const runAvailabilityResponseSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('absent') }),
  z.object({ kind: z.literal('disabled'), reason: z.string() }),
  z.object({ kind: z.literal('available') }),
]);
export type RunAvailabilityResponse = z.infer<typeof runAvailabilityResponseSchema>;

export const runEndingResponseSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('escalated'),
    escalation: z.enum(['red', 'spec', 'denied']),
    reason: z.string(),
  }),
  z.object({
    kind: z.literal('permission-needed'),
    toolName: z.string(),
    toolInput: z.record(z.string(), z.unknown()),
    reason: z.string().optional(),
  }),
  z.object({ kind: z.literal('parked'), blockerNumber: z.number() }),
  z.object({ kind: z.literal('finished') }),
  z.object({ kind: z.literal('stopped') }),
  z.object({ kind: z.literal('crashed'), reason: z.string() }),
  z.object({ kind: z.literal('usage-limit'), reason: z.string() }),
  z.object({ kind: z.literal('app-restarted') }),
  z.object({
    kind: z.literal('checkpoint'),
    request: z.string(),
    page: z.object({ title: z.string(), url: z.string() }).optional(),
  }),
]);
export type RunEndingResponse = z.infer<typeof runEndingResponseSchema>;

export const startedRunResponseSchema = z.object({
  id: z.string(),
  startedAt: z.string(),
});
export type StartedRunResponse = z.infer<typeof startedRunResponseSchema>;

export const heldAnswerResponseSchema = z.object({
  held: z.literal(true),
  pausedUntil: z.string(),
});
export type HeldAnswerResponse = z.infer<typeof heldAnswerResponseSchema>;

export const permissionAnswerRequestSchema = z.object({
  decision: z.enum(['allow', 'deny']),
});
export type PermissionAnswerRequest = z.infer<typeof permissionAnswerRequestSchema>;

export const checkpointAnswerRequestSchema = z.object({
  answer: z.string().trim().min(1).max(10_000),
});
export type CheckpointAnswerRequest = z.infer<typeof checkpointAnswerRequestSchema>;

export const sendMessageBodySchema = z.object({
  text: z.string().trim().min(1).max(10_000),
});
export type SendMessageBody = z.infer<typeof sendMessageBodySchema>;

export const activeRunResponseSchema = startedRunResponseSchema.extend({
  answerHeld: z.boolean(),
  waitingFor: z
    .discriminatedUnion('kind', [
      z.object({
        kind: z.literal('checkpoint'),
        request: z.string(),
        page: z.object({ title: z.string(), url: z.string() }).optional(),
      }),
      z.object({
        kind: z.literal('permission-needed'),
        toolName: z.string(),
        toolInput: z.record(z.string(), z.unknown()),
        reason: z.string().optional(),
      }),
    ])
    .optional(),
  waitingSince: z.string().optional(),
});

export const lastRunResponseSchema = startedRunResponseSchema.extend({
  answerHeld: z.boolean(),
  endedAt: z.string(),
  ending: runEndingResponseSchema,
});

export const ticketRunResponseSchema = z.object({
  availability: runAvailabilityResponseSchema,
  activeRun: activeRunResponseSchema.optional(),
  lastRun: lastRunResponseSchema.optional(),
});
export type TicketRunResponse = z.infer<typeof ticketRunResponseSchema>;
