import type { RunTarget } from '../../domain/types/run-target.js';

export interface ProjectPort {
  find(projectId: string, ticketNumber: number | null): Promise<RunTarget | undefined>;
}
