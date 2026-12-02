import type { AgentRunsApi } from '../../agent-runs/index.js';

type UsedAgentRunsApi = Pick<AgentRunsApi, 'activeRuns' | 'activeWaits' | 'settle'>;

/** One active, waiting run per ticket number; `null` is the application run. */
export class FakeAgentRunsApi implements UsedAgentRunsApi {
  constructor(private readonly ticketNumbers: ReadonlyArray<number | null>) {}

  async activeRuns(projectId: string): ReturnType<UsedAgentRunsApi['activeRuns']> {
    return this.ticketNumbers.map((ticketNumber, index) => ({
      run: {
        id: `run-${index}`,
        projectId,
        ticketNumber,
        stage: ticketNumber === null ? 'run-app' : 'implement',
        mode: 'afk',
        sessionId: `session-${index}`,
        worktreePath: '/worktree',
        branchName: '',
        state: 'running',
        answerHeld: false,
        startedAt: '2026-10-06T09:00:00.000Z',
      },
    }));
  }

  async activeWaits(): ReturnType<UsedAgentRunsApi['activeWaits']> {
    return this.ticketNumbers.map((ticketNumber) => ({
      ticketNumber,
      kind: 'question',
      since: '2026-10-06T10:00:00.000Z',
    }));
  }

  async settle(): Promise<void> {}
}
