import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SqliteRunRepository } from './sqlite-run-repository.js';
import type { RunEnding } from '../../business/domain/types/run-ending.js';
import { RunAlreadyActiveError } from '../../business/errors/run-already-active-error.js';
import { migrations } from '../../../../shared/db/migrations.js';
import { openDatabase } from '../../../../shared/db/open-database.js';
import { runMigrations } from '../../../../shared/db/run-migrations.js';
import { buildRun } from '../../testing/fake-agent-runs-ports.js';

describe('SqliteRunRepository', () => {
  let homeDirectory: string;
  let database: DatabaseSync;
  let repository: SqliteRunRepository;

  beforeEach(() => {
    homeDirectory = mkdtempSync(join(tmpdir(), 'aisf-runs-'));
    database = openDatabase(join(homeDirectory, 'aisf.db'));
    runMigrations(database, migrations);
    repository = new SqliteRunRepository(database);
  });

  afterEach(() => {
    database.close();
    rmSync(homeDirectory, { recursive: true, force: true });
  });

  describe('insert', () => {
    it('should save a run that can then be found by id', async () => {
      const run = buildRun();

      await repository.insert(run);

      expect(await repository.findById('run-1')).toEqual(run);
    });

    it('should keep the skill when a run is read back', async () => {
      await repository.insert(buildRun({ skill: 'aisf:ui-implement-ticket' }));

      expect((await repository.findById('run-1'))?.skill).toBe('aisf:ui-implement-ticket');
    });

    it('should throw RunAlreadyActiveError when the ticket already has a running run', async () => {
      await repository.insert(buildRun());

      await expect(repository.insert(buildRun({ id: 'run-2' }))).rejects.toThrow(
        RunAlreadyActiveError,
      );
    });

    it('should accept a running run when another ticket in the project is running', async () => {
      await repository.insert(buildRun());

      await repository.insert(buildRun({ id: 'run-2', ticketNumber: 12 }));

      expect(await repository.findById('run-2')).toBeDefined();
    });

    it('should accept a running run when another project has one running', async () => {
      await repository.insert(buildRun());

      await repository.insert(buildRun({ id: 'run-2', projectId: 'moritz/other' }));

      expect(await repository.findById('run-2')).toBeDefined();
    });

    it('should accept a running run when the project has only ended runs', async () => {
      await repository.insert(buildRun());
      await repository.recordEnding('run-1', { kind: 'finished' }, '2026-09-29T11:00:00.000Z');

      await repository.insert(buildRun({ id: 'run-2', ticketNumber: 12 }));

      expect(await repository.listActive('moritz/aisf')).toMatchObject([{ id: 'run-2' }]);
    });
  });

  describe('recordEnding', () => {
    const samples: { readonly [Kind in RunEnding['kind']]: Extract<RunEnding, { kind: Kind }> } = {
      escalated: { kind: 'escalated', escalation: 'spec', reason: 'AC is vague' },
      'permission-needed': {
        kind: 'permission-needed',
        toolName: 'Bash',
        toolInput: { command: 'git config x 1' },
      },
      parked: { kind: 'parked', blockerNumber: 42 },
      checkpoint: { kind: 'checkpoint', request: 'Check the page' },
      finished: { kind: 'finished' },
      stopped: { kind: 'stopped' },
      crashed: { kind: 'crashed', reason: 'Login expired' },
      'usage-limit': { kind: 'usage-limit', reason: 'five_hour limit rejected' },
      'app-restarted': { kind: 'app-restarted' },
    };
    const endings: ReadonlyArray<RunEnding> = Object.values(samples);

    it.each(endings)('should store a $kind ending that reads back the same', async (ending) => {
      await repository.insert(buildRun());

      const outcome = await repository.recordEnding('run-1', ending, '2026-09-29T11:00:00.000Z');

      expect(outcome).toBe('recorded');
      expect(await repository.findById('run-1')).toEqual({
        ...buildRun(),
        state: 'ended',
        ending,
        endedAt: '2026-09-29T11:00:00.000Z',
      });
    });

    it('should read back the reason when a permission ending has one', async () => {
      await repository.insert(buildRun());
      const ending = {
        kind: 'permission-needed',
        toolName: 'Bash',
        toolInput: { command: 'gh issue comment 1' },
        reason: 'Posting to GitHub is hard-denied',
      } as const;

      await repository.recordEnding('run-1', ending, '2026-09-29T11:00:00.000Z');

      expect((await repository.findById('run-1'))?.ending).toEqual(ending);
    });

    it('should keep the first ending and report already-ended when a second one arrives', async () => {
      await repository.insert(buildRun());
      await repository.recordEnding('run-1', { kind: 'parked', blockerNumber: 42 }, 'first');

      const outcome = await repository.recordEnding('run-1', { kind: 'stopped' }, 'second');

      expect(outcome).toBe('already-ended');
      expect((await repository.findById('run-1'))?.ending).toEqual({
        kind: 'parked',
        blockerNumber: 42,
      });
    });
  });

  describe('listActive', () => {
    it('should return nothing when the project has no running run', async () => {
      expect(await repository.listActive('moritz/aisf')).toEqual([]);
    });

    it('should return every running run of the project, oldest first', async () => {
      await repository.insert(
        buildRun({ id: 'run-2', ticketNumber: 12, startedAt: '2026-09-29T10:00:00.000Z' }),
      );
      await repository.insert(buildRun({ startedAt: '2026-09-29T09:00:00.000Z' }));
      await repository.insert(buildRun({ id: 'run-3', projectId: 'moritz/other' }));

      expect(await repository.listActive('moritz/aisf')).toMatchObject([
        { id: 'run-1' },
        { id: 'run-2' },
      ]);
    });
  });

  describe('findLatest', () => {
    it('should return the most recently started run of the ticket when it has several', async () => {
      await repository.insert(buildRun({ startedAt: '2026-09-29T09:00:00.000Z' }));
      await repository.recordEnding('run-1', { kind: 'stopped' }, '2026-09-29T09:30:00.000Z');
      await repository.insert(buildRun({ id: 'run-2', startedAt: '2026-09-29T10:00:00.000Z' }));
      await repository.insert(
        buildRun({ id: 'run-3', ticketNumber: 12, projectId: 'moritz/other' }),
      );

      expect(await repository.findLatest('moritz/aisf', 137)).toMatchObject({ id: 'run-2' });
    });

    it('should return undefined when the ticket has no run', async () => {
      expect(await repository.findLatest('moritz/aisf', 137)).toBeUndefined();
    });
  });

  describe('listByState', () => {
    it('should return only the runs in that state', async () => {
      await repository.insert(buildRun());
      await repository.insert(buildRun({ id: 'run-2', projectId: 'moritz/other' }));
      await repository.recordEnding('run-2', { kind: 'finished' }, 'ended-at');

      const endedRuns = await repository.listByState('ended');

      expect(endedRuns.map((run) => run.id)).toEqual(['run-2']);
    });
  });

  describe('markSettled', () => {
    it('should settle an ended run', async () => {
      await repository.insert(buildRun());
      await repository.recordEnding('run-1', { kind: 'finished' }, 'ended-at');

      await repository.markSettled('run-1', '2026-09-29T12:00:00.000Z');

      expect((await repository.findById('run-1'))?.state).toBe('settled');
    });

    it('should leave a running run running when it is marked settled', async () => {
      await repository.insert(buildRun());

      await repository.markSettled('run-1', '2026-09-29T12:00:00.000Z');

      expect((await repository.findById('run-1'))?.state).toBe('running');
    });
  });

  describe('waiting', () => {
    const since = '2026-09-29T10:05:00.000Z';
    const wait = { kind: 'checkpoint', request: 'Check the page' } as const;

    it('should store the wait and return it on the run when the run has none', async () => {
      await repository.insert(buildRun());

      const outcome = await repository.recordWait('run-1', wait, since);

      expect(outcome).toBe('recorded');
      expect(await repository.findById('run-1')).toEqual(
        buildRun({ waitingFor: wait, waitingSince: since }),
      );
    });

    it('should keep the artifactId on the wait when the wait has one', async () => {
      await repository.insert(buildRun());

      await repository.recordWait('run-1', { ...wait, artifactId: 'confirm-plan' }, since);

      expect((await repository.findById('run-1'))?.waitingFor).toEqual({
        ...wait,
        artifactId: 'confirm-plan',
      });
    });

    it('should refuse and keep the first wait when the run already waits', async () => {
      await repository.insert(buildRun());
      await repository.recordWait('run-1', wait, since);

      const outcome = await repository.recordWait('run-1', { ...wait, request: 'Other' }, since);

      expect(outcome).toBe('refused');
      expect((await repository.findById('run-1'))?.waitingFor).toEqual(wait);
    });

    describe('permission waits', () => {
      const permissionWait = {
        kind: 'permission-needed',
        toolName: 'Bash',
        toolInput: { command: 'ls' },
      } as const;

      it('should store and read back a permission wait with its start', async () => {
        await repository.insert(buildRun());

        const outcome = await repository.recordWait('run-1', permissionWait, since);

        expect(outcome).toBe('recorded');
        const run = await repository.findById('run-1');
        expect(run?.waitingFor).toEqual(permissionWait);
        expect(run?.waitingSince).toBe(since);
      });

      it('should read back the reason when a permission wait has one', async () => {
        await repository.insert(buildRun());
        const withReason = { ...permissionWait, reason: 'Posting to GitHub is hard-denied' };

        await repository.recordWait('run-1', withReason, since);

        expect((await repository.findById('run-1'))?.waitingFor).toEqual(withReason);
      });

      it('should read back no reason key when a permission wait or ending has none', async () => {
        await repository.insert(buildRun());
        await repository.recordWait('run-1', permissionWait, since);
        expect((await repository.findById('run-1'))?.waitingFor).not.toHaveProperty('reason');

        await repository.recordEnding('run-1', permissionWait, '2026-09-29T11:00:00.000Z');

        expect((await repository.findById('run-1'))?.ending).not.toHaveProperty('reason');
      });

      it('should remove the permission wait and its tool columns when cleared', async () => {
        await repository.insert(buildRun());
        await repository.recordWait('run-1', permissionWait, since);

        await repository.clearWait('run-1');

        const run = await repository.findById('run-1');
        expect(run).not.toHaveProperty('waitingFor');
        expect(run).not.toHaveProperty('waitingSince');
        expect(
          database.prepare('SELECT tool_name, tool_input FROM runs WHERE id = ?').get('run-1'),
        ).toEqual({ tool_name: null, tool_input: null });
      });

      it('should refuse a second wait when a permission wait is stored', async () => {
        await repository.insert(buildRun());
        await repository.recordWait('run-1', permissionWait, since);

        expect(await repository.recordWait('run-1', wait, since)).toBe('refused');
      });
    });

    it('should refuse when the run has ended', async () => {
      await repository.insert(buildRun());
      await repository.recordEnding('run-1', { kind: 'finished' }, since);

      expect(await repository.recordWait('run-1', wait, since)).toBe('refused');
    });

    it('should clear the wait and keep the run running when clearWait runs', async () => {
      await repository.insert(buildRun());
      await repository.recordWait('run-1', { ...wait, artifactId: 'confirm-plan' }, since);

      await repository.clearWait('run-1');

      expect(await repository.findById('run-1')).toEqual(buildRun());
    });

    it('should clear the wait and keep the artifactId on a checkpoint ending when the ending carries it', async () => {
      await repository.insert(buildRun());
      await repository.recordWait('run-1', { ...wait, artifactId: 'confirm-plan' }, since);

      await repository.recordEnding(
        'run-1',
        { kind: 'checkpoint', request: 'Check the page', artifactId: 'confirm-plan' },
        since,
      );

      const run = await repository.findById('run-1');
      expect(run?.ending).toEqual({
        kind: 'checkpoint',
        request: 'Check the page',
        artifactId: 'confirm-plan',
      });
      expect(run).not.toHaveProperty('waitingFor');
      expect(run).not.toHaveProperty('waitingSince');
    });

    it('should clear the artifactId when a non-checkpoint ending is recorded', async () => {
      await repository.insert(buildRun());
      await repository.recordWait('run-1', { ...wait, artifactId: 'confirm-plan' }, since);

      await repository.recordEnding('run-1', { kind: 'stopped' }, since);

      const row = database
        .prepare('SELECT checkpoint_artifact_id FROM runs WHERE id = ?')
        .get('run-1');
      expect(row).toEqual({ checkpoint_artifact_id: null });
    });

    it('should return a checkpoint ending without artifactId when none was stored', async () => {
      await repository.insert(buildRun());

      await repository.recordEnding('run-1', { kind: 'checkpoint', request: 'Check' }, since);

      expect((await repository.findById('run-1'))?.ending).toEqual({
        kind: 'checkpoint',
        request: 'Check',
      });
    });

    it('should return the page of a checkpoint wait when the wait was recorded with one', async () => {
      await repository.insert(buildRun());
      const page = { title: 'Round 1', url: '/a/abc/' };

      await repository.recordWait('run-1', { ...wait, artifactId: 'plan-7', page }, since);

      expect((await repository.findById('run-1'))?.waitingFor).toEqual({
        ...wait,
        artifactId: 'plan-7',
        page,
      });
    });

    it('should return a checkpoint wait without a page when none was recorded', async () => {
      await repository.insert(buildRun());

      await repository.recordWait('run-1', wait, since);

      expect((await repository.findById('run-1'))?.waitingFor).not.toHaveProperty('page');
    });

    it('should keep the page on a checkpoint ending when the ending carries it', async () => {
      await repository.insert(buildRun());
      const page = { title: 'Round 1', url: '/a/abc/' };

      await repository.recordEnding(
        'run-1',
        { kind: 'checkpoint', request: 'Check', artifactId: 'plan-7', page },
        since,
      );

      expect((await repository.findById('run-1'))?.ending).toEqual({
        kind: 'checkpoint',
        request: 'Check',
        artifactId: 'plan-7',
        page,
      });
    });

    it('should clear the page when the wait is cleared', async () => {
      await repository.insert(buildRun());
      await repository.recordWait(
        'run-1',
        { ...wait, artifactId: 'plan-7', page: { title: 'Round 1', url: '/a/abc/' } },
        since,
      );

      await repository.clearWait('run-1');

      expect(
        database.prepare('SELECT checkpoint_page_title, checkpoint_page_url FROM runs').get(),
      ).toEqual({ checkpoint_page_title: null, checkpoint_page_url: null });
    });
  });

  describe('held answer', () => {
    it('should return the held answer when one is recorded', async () => {
      await repository.insert(buildRun());

      await repository.recordHeldAnswer('run-1', { kind: 'checkpoint', text: 'yes' });

      expect((await repository.findById('run-1'))?.heldAnswer).toEqual({
        kind: 'checkpoint',
        text: 'yes',
      });
    });

    it('should replace the held answer when a second one is recorded', async () => {
      await repository.insert(buildRun());
      await repository.recordHeldAnswer('run-1', { kind: 'checkpoint', text: 'yes' });

      await repository.recordHeldAnswer('run-1', { kind: 'checkpoint', text: 'no' });

      expect((await repository.findById('run-1'))?.heldAnswer).toEqual({
        kind: 'checkpoint',
        text: 'no',
      });
    });

    it('should have no held answer when it is cleared', async () => {
      await repository.insert(buildRun());
      await repository.recordHeldAnswer('run-1', { kind: 'checkpoint', text: 'yes' });

      await repository.clearHeldAnswer('run-1');

      expect((await repository.findById('run-1'))?.heldAnswer).toBeUndefined();
    });
  });

  describe('listPaused', () => {
    async function insertEnded(
      id: string,
      ticketNumber: number,
      startedAt: string,
      ending: RunEnding,
      projectId = 'moritz/project',
    ): Promise<void> {
      await repository.insert(buildRun({ id, ticketNumber, startedAt, projectId }));
      await repository.recordEnding(id, ending, startedAt);
    }

    it('should list only the latest run of each ticket when it ended usage-limit or holds an answer', async () => {
      await insertEnded('old-7', 7, '2026-10-01T10:00:00.000Z', {
        kind: 'usage-limit',
        reason: 'limit',
      });
      await insertEnded('new-7', 7, '2026-10-02T10:00:00.000Z', { kind: 'finished' });
      await insertEnded('run-8', 8, '2026-10-01T10:00:00.000Z', {
        kind: 'usage-limit',
        reason: 'limit',
      });
      await insertEnded('run-9', 9, '2026-10-01T10:00:00.000Z', {
        kind: 'permission-needed',
        toolName: 'Bash',
        toolInput: {},
      });
      await repository.recordHeldAnswer('run-9', { kind: 'checkpoint', text: 'yes' });

      const paused = await repository.listPaused('moritz/project');

      expect(paused.map((run) => run.id).sort()).toEqual(['run-8', 'run-9']);
    });

    it('should leave out runs of other projects', async () => {
      await insertEnded(
        'run-b',
        7,
        '2026-10-01T10:00:00.000Z',
        { kind: 'usage-limit', reason: 'limit' },
        'b/b',
      );

      expect(await repository.listPaused('a/a')).toEqual([]);
    });
  });

  describe('application runs', () => {
    const applicationRunFields = {
      projectId: 'moritz/aisf',
      ticketNumber: null,
      stage: 'run-app',
    } as const;

    async function insertEndedApplication({
      id,
      startedAt,
      ending = { kind: 'finished' },
    }: {
      readonly id: string;
      readonly startedAt: string;
      readonly ending?: RunEnding;
    }): Promise<void> {
      await repository.insert(buildRun({ ...applicationRunFields, id, startedAt }));
      await repository.recordEnding(id, ending, startedAt);
    }

    it('should throw RunAlreadyActiveError naming the application session when the project already runs one', async () => {
      await repository.insert(buildRun({ ...applicationRunFields, id: 'app-1' }));

      const secondInsert = repository.insert(buildRun({ ...applicationRunFields, id: 'app-2' }));

      await expect(secondInsert).rejects.toThrow(
        new RunAlreadyActiveError('moritz/aisf already has a running application session'),
      );
    });

    it('should store both runs when a ticket run and an application run run side by side', async () => {
      await repository.insert(buildRun({ id: 'ticket', ticketNumber: 141 }));

      await repository.insert(buildRun({ ...applicationRunFields, id: 'app' }));

      expect(await repository.listActive('moritz/aisf')).toHaveLength(2);
    });

    it('should return the newer ticket-less run when findLatestApplication is called', async () => {
      await insertEndedApplication({ id: 'app-old', startedAt: '2026-10-01T10:00:00.000Z' });
      await insertEndedApplication({ id: 'app-new', startedAt: '2026-10-02T10:00:00.000Z' });
      await repository.insert(
        buildRun({ id: 'ticket', ticketNumber: 141, startedAt: '2026-10-03T10:00:00.000Z' }),
      );

      const latestRun = await repository.findLatestApplication('moritz/aisf');

      expect(latestRun?.id).toBe('app-new');
      expect(latestRun?.ticketNumber).toBeNull();
    });

    it('should return undefined from findLatestApplication when the project has only ticket runs', async () => {
      await repository.insert(buildRun({ ticketNumber: 141 }));

      const latestRun = await repository.findLatestApplication('moritz/aisf');

      expect(latestRun).toBeUndefined();
    });

    it('should return undefined from findLatest when the project has only an application run', async () => {
      await repository.insert(buildRun(applicationRunFields));

      const latestRun = await repository.findLatest('moritz/aisf', 141);

      expect(latestRun).toBeUndefined();
    });

    it('should list the application run when the latest one ended usage-limit', async () => {
      await insertEndedApplication({
        id: 'app',
        startedAt: '2026-10-01T10:00:00.000Z',
        ending: { kind: 'usage-limit', reason: 'limit' },
      });

      const pausedRuns = await repository.listPaused('moritz/aisf');

      expect(pausedRuns.map((run) => run.id)).toEqual(['app']);
    });

    it('should leave out an older application run when a newer one exists', async () => {
      await insertEndedApplication({
        id: 'app-old',
        startedAt: '2026-10-01T10:00:00.000Z',
        ending: { kind: 'usage-limit', reason: 'limit' },
      });
      await insertEndedApplication({ id: 'app-new', startedAt: '2026-10-02T10:00:00.000Z' });

      const pausedRuns = await repository.listPaused('moritz/aisf');

      expect(pausedRuns).toEqual([]);
    });
  });
});
