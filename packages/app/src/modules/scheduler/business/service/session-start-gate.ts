import type { ProjectPort, SchedulerProject } from '../port/project/project-port.js';
import type { SkillPort } from '../port/skill/skill-port.js';
import { ProjectNotFoundError } from '../errors/project-not-found-error.js';
import { RunNotAvailableError } from '../errors/run-not-available-error.js';

/** The gates every ticket-less session start passes: project, onboarding, skill check. */
export class SessionStartGate {
  constructor(
    private readonly projectPort: ProjectPort,
    private readonly skillPort: SkillPort,
  ) {}

  async admit(projectId: string): Promise<SchedulerProject> {
    const project = await this.projectPort.find(projectId);
    if (project === undefined) {
      throw new ProjectNotFoundError(`Project ${projectId} is not registered`);
    }
    if (!project.onboarded) {
      throw new RunNotAvailableError('The project is not onboarded');
    }
    const runsBlocked = this.skillPort.check();
    if (runsBlocked.blocked) {
      throw new RunNotAvailableError(runsBlocked.reason);
    }
    return project;
  }
}
