import type { Project } from '../../domain/types/project.js';

export interface ProjectRepository {
  findById(id: string): Promise<Project | undefined>;
  list(): Promise<ReadonlyArray<Project>>;
  save(project: Project): Promise<void>;
  setPaused(id: string, paused: boolean): Promise<void>;
  setVibeMode(id: string, vibeMode: boolean): Promise<void>;
}
