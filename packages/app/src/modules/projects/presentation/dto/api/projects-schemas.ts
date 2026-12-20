import { z } from 'zod';

export const addProjectRequestSchema = z.object({
  checkoutPath: z.string().min(1),
});
export type AddProjectRequest = z.infer<typeof addProjectRequestSchema>;

export const patchProjectRequestSchema = z.union([
  z.object({ paused: z.boolean(), vibeMode: z.boolean().optional() }),
  z.object({ paused: z.boolean().optional(), vibeMode: z.boolean() }),
]);
export type PatchProjectRequest = z.infer<typeof patchProjectRequestSchema>;

export const contractPreflightReportSchema = z.object({
  passed: z.boolean(),
  missingSlots: z.array(z.string()),
  missingKeys: z.array(z.string()),
});
export type ContractPreflightReportResponse = z.infer<typeof contractPreflightReportSchema>;

export const projectResponseSchema = z.object({
  id: z.string(),
  repository: z.object({ owner: z.string(), name: z.string() }),
  checkoutPath: z.string(),
  addedAt: z.string(),
  paused: z.boolean(),
  vibeMode: z.boolean(),
  contract: contractPreflightReportSchema,
});
export type ProjectResponse = z.infer<typeof projectResponseSchema>;

/** The 201 answer of adding a project: the project, before any contract check. */
export const projectAddedResponseSchema = projectResponseSchema.omit({ contract: true });
export type ProjectAddedResponse = z.infer<typeof projectAddedResponseSchema>;

export const projectListResponseSchema = z.array(projectResponseSchema);
export type ProjectListResponse = z.infer<typeof projectListResponseSchema>;

export const errorResponseSchema = z.object({ message: z.string() });
export type ErrorResponse = z.infer<typeof errorResponseSchema>;
