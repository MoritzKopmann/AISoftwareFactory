import type { ProjectsApi } from '../../projects/index.js';
import type {
  ActiveRunDto,
  AnswerRunResultDto,
  PausedRunDto,
  RunAnswerDto,
  RunDto,
  AgentRunsApi,
  SendMessageResultDto,
  StartApplicationRequestDto,
  StartRunRequestDto,
  StartRunResultDto,
} from '../../agent-runs/index.js';
import type { UsageApi, UsageStatusDto } from '../../usage/index.js';
import type { SkillsApi } from '../../skills/index.js';
import type { ClosingPullRequestDto, TicketDto, TicketsApi } from '../../tickets/index.js';

export function buildRunDto(overrides: Partial<RunDto> = {}): RunDto {
  return {
    id: 'run-1',
    projectId: 'moritz/aisf',
    ticketNumber: 138,
    stage: 'implement',
    mode: 'afk',
    sessionId: 'session-1',
    worktreePath: '/worktree',
    branchName: 'aisf/138-add-login',
    state: 'running',
    answerHeld: false,
    startedAt: '2026-09-29T09:00:00.000Z',
    ...overrides,
  };
}

export function buildTicketDto(overrides: Partial<TicketDto> = {}): TicketDto {
  return {
    number: 138,
    title: 'Add login',
    url: 'https://github.com/moritz/aisf/issues/138',
    body: '',
    status: 'ready',
    conflictingStatuses: [],
    hitl: false,
    waiting: false,
    stuck: false,
    types: [],
    subIssueNumbers: [],
    blockedBy: [],
    closingPullRequests: [],
    updatedAt: '2026-09-29T08:00:00.000Z',
    ...overrides,
  };
}

export function buildClosingPullRequestDto(
  overrides: Partial<ClosingPullRequestDto> = {},
): ClosingPullRequestDto {
  return {
    number: 1,
    url: 'https://github.com/moritz/aisf/pull/1',
    state: 'OPEN',
    approved: false,
    checks: 'none',
    mergeable: 'mergeable',
    canBeRebased: true,
    headCommit: 'abc123',
    ...overrides,
  };
}

export function fakeProjectsApi(paused = false, vibeMode = false): Pick<ProjectsApi, 'list'> {
  return {
    list: async () => [
      {
        id: 'moritz/aisf',
        repository: { owner: 'moritz', name: 'aisf' },
        checkoutPath: '/checkout',
        addedAt: '2026-09-29T08:00:00.000Z',
        paused,
        vibeMode,
        contract: { passed: true, missingSlots: [], missingKeys: [] },
      },
    ],
  };
}

export class FakeUsageApi implements Pick<UsageApi, 'status'> {
  pausedUntil: string | null = null;

  async status(): Promise<UsageStatusDto> {
    return { pausedUntil: this.pausedUntil, observedAt: null, fiveHour: null, sevenDay: null };
  }
}

export function fakeSkillsApi(): Pick<SkillsApi, 'runsBlocked'> {
  return { runsBlocked: () => ({ blocked: false }) };
}

export class FakeTicketsApi implements Pick<
  TicketsApi,
  | 'ticket'
  | 'openTickets'
  | 'beginAnswer'
  | 'revertAnswer'
  | 'createIdea'
  | 'flagStuck'
  | 'pullRequestChecks'
> {
  readonly calls: string[] = [];
  openTicketDtos: ReadonlyArray<TicketDto> = [];
  beginFailure: Error | undefined;
  syncState: 'ok' | 'failed' = 'ok';
  checks: 'passing' | 'failing' | 'pending' | 'none' = 'none';

  constructor(private readonly ticketDto: TicketDto | undefined = buildTicketDto()) {}

  async ticket(_projectId: string, number: number) {
    return this.ticketDto === undefined || this.ticketDto.number !== number
      ? undefined
      : {
          projectId: 'moritz/aisf',
          sync:
            this.syncState === 'failed'
              ? {
                  state: 'failed' as const,
                  cause: 'unavailable' as const,
                  message: 'down',
                  failedAt: '2026-09-29T10:00:00.000Z',
                }
              : {
                  state: 'ok' as const,
                  checkedAt: '2026-09-29T10:00:00.000Z',
                  snapshotTakenAt: '2026-09-29T10:00:00.000Z',
                },
          ticket: this.ticketDto,
        };
  }

  openTickets(): ReadonlyArray<TicketDto> {
    return this.openTicketDtos;
  }

  async beginAnswer(projectId: string, ticketNumber: number): Promise<void> {
    this.calls.push(`begin ${projectId} #${ticketNumber}`);
    if (this.beginFailure !== undefined) {
      throw this.beginFailure;
    }
  }

  async revertAnswer(projectId: string, ticketNumber: number): Promise<void> {
    this.calls.push(`revert ${projectId} #${ticketNumber}`);
  }

  async flagStuck(projectId: string, ticketNumber: number, reason: string): Promise<void> {
    this.calls.push(`flagStuck ${projectId} #${ticketNumber} ${reason}`);
  }

  async pullRequestChecks(): Promise<'passing' | 'failing' | 'pending' | 'none'> {
    return this.checks;
  }

  async createIdea(
    _repository: { readonly owner: string; readonly name: string },
    idea: { readonly title: string; readonly body: string },
  ): Promise<number> {
    this.calls.push(`create ${JSON.stringify(idea)}`);
    return 501;
  }
}

export class FakeAgentRunsApi implements Pick<
  AgentRunsApi,
  | 'start'
  | 'answer'
  | 'findRun'
  | 'activeRuns'
  | 'latestRun'
  | 'pausedRuns'
  | 'holdAnswer'
  | 'resumePaused'
  | 'sendMessage'
  | 'holdMessage'
  | 'heldMessage'
  | 'startApplication'
  | 'latestApplicationRun'
> {
  readonly calls: string[] = [];
  sendMessageResult: SendMessageResultDto = { kind: 'pushed' };
  held: string | null = null;
  readonly startRequests: StartRunRequestDto[] = [];
  paused: ReadonlyArray<PausedRunDto> = [];
  resumeResult: AnswerRunResultDto = {
    kind: 'answered',
    run: buildRunDto({ id: 'run-2', startedAt: '2026-09-29T11:00:00.000Z' }),
  };
  activeTicketNumbers: ReadonlyArray<number> = [];
  activeRunDtos: ReadonlyArray<RunDto> = [];
  record: RunDto | undefined;
  latest: RunDto | undefined;
  latestApplication: RunDto | undefined;
  readonly startApplicationRequests: StartApplicationRequestDto[] = [];
  startApplicationResult: StartRunResultDto = { kind: 'started', run: buildRunDto() };
  startResult: StartRunResultDto = { kind: 'started', run: buildRunDto() };
  answerResult: AnswerRunResultDto = {
    kind: 'answered',
    run: buildRunDto({ id: 'run-2', startedAt: '2026-09-29T11:00:00.000Z' }),
  };

  async start(request: StartRunRequestDto): Promise<StartRunResultDto> {
    this.calls.push(`start ${request.projectId} #${request.ticketNumber}`);
    this.startRequests.push(request);
    return this.startResult;
  }

  async answer(runId: string, answer: RunAnswerDto): Promise<AnswerRunResultDto> {
    this.calls.push(`answer ${runId} ${JSON.stringify(answer)}`);
    return this.answerResult;
  }

  async pausedRuns(): Promise<ReadonlyArray<PausedRunDto>> {
    return this.paused;
  }

  async holdAnswer(runId: string, answer: RunAnswerDto): Promise<void> {
    this.calls.push(`holdAnswer ${runId} ${JSON.stringify(answer)}`);
  }

  async resumePaused(runId: string): Promise<AnswerRunResultDto> {
    this.calls.push(`resumePaused ${runId}`);
    return this.resumeResult;
  }

  async sendMessage(runId: string, text: string): Promise<SendMessageResultDto> {
    this.calls.push(`sendMessage ${runId} ${text}`);
    return this.sendMessageResult;
  }

  async holdMessage(runId: string, text: string): Promise<void> {
    this.calls.push(`holdMessage ${runId} ${text}`);
  }

  async heldMessage(): Promise<string | null> {
    return this.held;
  }

  async findRun(): Promise<RunDto | undefined> {
    return this.record;
  }

  async activeRuns(): Promise<ReadonlyArray<ActiveRunDto>> {
    return [
      ...this.activeTicketNumbers.map((ticketNumber) => ({ run: buildRunDto({ ticketNumber }) })),
      ...this.activeRunDtos.map((run) => ({ run })),
    ];
  }

  async latestRun(): Promise<RunDto | undefined> {
    return this.latest;
  }

  async startApplication(request: StartApplicationRequestDto): Promise<StartRunResultDto> {
    this.startApplicationRequests.push(request);
    return this.startApplicationResult;
  }

  async latestApplicationRun(): Promise<RunDto | undefined> {
    return this.latestApplication;
  }
}
