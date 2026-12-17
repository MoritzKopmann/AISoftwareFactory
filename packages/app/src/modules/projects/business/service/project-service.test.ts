import { describe, expect, it } from 'vitest';
import { GitHubCliError } from '../errors/github-cli-error.js';
import { PluginInstallFailedError } from '../errors/plugin-install-failed-error.js';
import { ProjectAlreadyAddedError } from '../errors/project-already-added-error.js';
import { ProjectNotFoundError } from '../errors/project-not-found-error.js';
import { ProjectService } from './project-service.js';
import { FakeClock } from '../../../../shared/testing/fake-clock.js';
import { FakeEventPublisher } from '../../../../shared/testing/fake-event-publisher.js';
import {
  FakeCheckoutFetcher,
  FakeLabelSync,
  FakeSkillPort,
  FakeProjectRepository,
  FakeRepositoryResolver,
} from '../../testing/fake-projects-ports.js';

const checkoutPath = '/home/user/repo';
const reference = { owner: 'moritz', name: 'aisf' };
const addedAt = '2026-09-27T00:00:00.000Z';

function createSubject() {
  const repositoryResolver = new FakeRepositoryResolver(reference);
  const projectRepository = new FakeProjectRepository();
  const labelSync = new FakeLabelSync();
  const skillPort = new FakeSkillPort();
  const checkoutFetcher = new FakeCheckoutFetcher();
  const clock = new FakeClock(addedAt);
  const events = new FakeEventPublisher();
  const service = new ProjectService({
    repositoryResolver,
    projectRepository,
    labelSync,
    skillPort,
    checkoutFetcher,
    clock,
    events,
  });
  return {
    service,
    repositoryResolver,
    projectRepository,
    labelSync,
    skillPort,
    checkoutFetcher,
    clock,
    events,
  };
}

describe('ProjectService', () => {
  describe('add', () => {
    it('should fetch the checkout before saving the project and announcing it', async () => {
      const { service, checkoutFetcher, projectRepository, events } = createSubject();
      let savedAtFetch: unknown = 'not fetched';
      let announcedAtFetch: number = -1;
      checkoutFetcher.fetch = async (path) => {
        checkoutFetcher.fetchCalls.push(path);
        savedAtFetch = await projectRepository.findById('moritz/aisf');
        announcedAtFetch = events.emittedEvents.length;
      };

      await service.add(checkoutPath);

      expect(checkoutFetcher.fetchCalls).toEqual([checkoutPath]);
      expect(savedAtFetch).toBeUndefined();
      expect(announcedAtFetch).toBe(0);
    });

    it('should save nothing and announce nothing when the fetch fails', async () => {
      const { service, checkoutFetcher, projectRepository, events } = createSubject();
      checkoutFetcher.failure = new GitHubCliError('fetch failed');

      await expect(service.add(checkoutPath)).rejects.toBeInstanceOf(GitHubCliError);

      expect(await projectRepository.list()).toEqual([]);
      expect(events.emittedEvents).toEqual([]);
    });

    it('should save the project with an id from the resolved repository', async () => {
      const { service, projectRepository } = createSubject();

      const project = await service.add(checkoutPath);

      expect(project).toEqual({
        id: 'moritz/aisf',
        repository: reference,
        checkoutPath,
        addedAt,
        paused: false,
        vibeMode: false,
      });
      expect(await projectRepository.findById('moritz/aisf')).toEqual(project);
    });

    it('should emit project.added when the project is saved', async () => {
      const { service, events } = createSubject();

      const project = await service.add(checkoutPath);

      expect(events.emittedEvents).toEqual([
        {
          name: 'project.added',
          payload: {
            projectId: project.id,
            repository: project.repository,
            checkoutPath: project.checkoutPath,
          },
        },
      ]);
    });

    it('should sync labels for the resolved repository before saving', async () => {
      const { service, labelSync } = createSubject();

      await service.add(checkoutPath);

      expect(labelSync.syncCalls).toEqual([reference]);
    });

    it('should throw the label sync failure without saving or emitting', async () => {
      const { service, labelSync, projectRepository, events } = createSubject();
      labelSync.failure = new Error('gh label create failed');

      await expect(service.add(checkoutPath)).rejects.toThrow('gh label create failed');

      expect(await projectRepository.list()).toEqual([]);
      expect(events.emittedEvents).toEqual([]);
    });

    it('should not sync labels when the repository is already added', async () => {
      const { service, labelSync, projectRepository } = createSubject();
      await projectRepository.save({
        id: 'moritz/aisf',
        repository: reference,
        checkoutPath: '/some/other/path',
        addedAt,
        paused: false,
        vibeMode: false,
      });

      await expect(service.add(checkoutPath)).rejects.toThrow(ProjectAlreadyAddedError);

      expect(labelSync.syncCalls).toEqual([]);
    });

    it('should throw ProjectAlreadyAddedError when the resolved repository is already saved', async () => {
      const { service, projectRepository } = createSubject();
      await projectRepository.save({
        id: 'moritz/aisf',
        repository: reference,
        checkoutPath: '/some/other/path',
        addedAt,
        paused: false,
        vibeMode: false,
      });

      await expect(service.add(checkoutPath)).rejects.toThrow(ProjectAlreadyAddedError);
    });

    it('should leave the project list unchanged when the repository is already added', async () => {
      const { service, projectRepository } = createSubject();
      await projectRepository.save({
        id: 'moritz/aisf',
        repository: reference,
        checkoutPath: '/some/other/path',
        addedAt,
        paused: false,
        vibeMode: false,
      });

      await expect(service.add(checkoutPath)).rejects.toThrow(ProjectAlreadyAddedError);

      expect(await projectRepository.list()).toHaveLength(1);
    });

    it('should install the plugin at the checkout path after syncing labels', async () => {
      const { service, skillPort } = createSubject();

      await service.add(checkoutPath);

      expect(skillPort.installCalls).toEqual([checkoutPath]);
    });

    it('should throw PluginInstallFailedError with the reason and not save when install fails', async () => {
      const { service, skillPort, projectRepository, events } = createSubject();
      skillPort.result = { state: 'failed', reason: 'claude plugin install failed' };

      await expect(service.add(checkoutPath)).rejects.toThrow(PluginInstallFailedError);
      await expect(service.add(checkoutPath)).rejects.toThrow('claude plugin install failed');

      expect(await projectRepository.list()).toEqual([]);
      expect(events.emittedEvents).toEqual([]);
    });

    it('should not install the plugin when the repository is already added', async () => {
      const { service, skillPort, projectRepository } = createSubject();
      await projectRepository.save({
        id: 'moritz/aisf',
        repository: reference,
        checkoutPath: '/some/other/path',
        addedAt,
        paused: false,
        vibeMode: false,
      });

      await expect(service.add(checkoutPath)).rejects.toThrow(ProjectAlreadyAddedError);

      expect(skillPort.installCalls).toEqual([]);
    });

    it('should propagate a resolver failure without saving or emitting', async () => {
      const { service, repositoryResolver, projectRepository, events } = createSubject();
      repositoryResolver.failure = new Error('not a checkout');

      await expect(service.add(checkoutPath)).rejects.toThrow('not a checkout');

      expect(await projectRepository.list()).toEqual([]);
      expect(events.emittedEvents).toEqual([]);
    });
  });

  describe('list', () => {
    const failingReport = {
      passed: false,
      missingSlots: ['project-architecture'],
      missingKeys: [],
    };
    const savedProject = {
      id: 'moritz/aisf',
      repository: reference,
      checkoutPath,
      addedAt,
      paused: false,
      vibeMode: false,
    };

    it('should return every saved project with its freshly computed contract report when listing', async () => {
      const { service, projectRepository, skillPort } = createSubject();
      await projectRepository.save(savedProject);
      skillPort.setReport(checkoutPath, failingReport);

      expect(await service.list()).toEqual([{ ...savedProject, contract: failingReport }]);
      expect(skillPort.checkCalls).toEqual([checkoutPath]);
    });

    it('should return an empty list when nothing has been saved', async () => {
      const { service } = createSubject();

      expect(await service.list()).toEqual([]);
    });

    it('should recompute the contract report on every call when listing again', async () => {
      const { service, projectRepository, skillPort } = createSubject();
      await projectRepository.save(savedProject);
      skillPort.setReport(checkoutPath, failingReport);

      const [firstListing] = await service.list();
      skillPort.setReport(checkoutPath, {
        passed: true,
        missingSlots: [],
        missingKeys: [],
      });
      const [secondListing] = await service.list();

      expect(firstListing?.contract).toEqual(failingReport);
      expect(secondListing?.contract.passed).toBe(true);
    });
  });

  describe('setPaused', () => {
    const savedProject = {
      id: 'moritz/aisf',
      repository: reference,
      checkoutPath,
      addedAt,
      paused: false,
      vibeMode: false,
    };

    it('should return the project paused and list it paused when pausing', async () => {
      const { service, projectRepository } = createSubject();
      await projectRepository.save(savedProject);

      const paused = await service.setPaused('moritz/aisf', true);

      expect(paused).toMatchObject({ id: 'moritz/aisf', paused: true });
      expect(await service.list()).toEqual([expect.objectContaining({ paused: true })]);
    });

    it('should list the project unpaused when unpausing', async () => {
      const { service, projectRepository } = createSubject();
      await projectRepository.save({ ...savedProject, paused: true });

      await service.setPaused('moritz/aisf', false);

      expect(await service.list()).toEqual([expect.objectContaining({ paused: false })]);
    });

    it('should throw ProjectNotFoundError when the project is unknown', async () => {
      const { service } = createSubject();

      await expect(service.setPaused('owner/missing', true)).rejects.toThrow(ProjectNotFoundError);
    });
  });

  describe('setVibeMode', () => {
    const savedProject = {
      id: 'moritz/aisf',
      repository: reference,
      checkoutPath,
      addedAt,
      paused: false,
      vibeMode: false,
    };

    it('should return the project with vibe mode on and its contract when switching it on', async () => {
      const { service, projectRepository } = createSubject();
      await projectRepository.save(savedProject);

      const result = await service.setVibeMode('moritz/aisf', true);

      expect(result).toMatchObject({ id: 'moritz/aisf', vibeMode: true });
      expect(result.contract).toBeDefined();
      expect((await projectRepository.findById('moritz/aisf'))?.vibeMode).toBe(true);
    });

    it('should throw ProjectNotFoundError when the project is unknown', async () => {
      const { service } = createSubject();

      await expect(service.setVibeMode('a/b', true)).rejects.toThrow(ProjectNotFoundError);
    });
  });

  describe('refreshCheckout', () => {
    it('should fetch the checkout of the project when it is registered', async () => {
      const { service, checkoutFetcher } = createSubject();
      await service.add(checkoutPath);
      checkoutFetcher.fetchCalls = [];

      await service.refreshCheckout('moritz/aisf');

      expect(checkoutFetcher.fetchCalls).toEqual([checkoutPath]);
    });

    it('should fetch nothing when the project is unknown', async () => {
      const { service, checkoutFetcher } = createSubject();

      await service.refreshCheckout('x/y');

      expect(checkoutFetcher.fetchCalls).toEqual([]);
    });

    it('should emit project.checkout-refreshed after the fetch when it succeeds', async () => {
      const { service, checkoutFetcher, events } = createSubject();
      await service.add(checkoutPath);
      events.emittedEvents.length = 0;
      let announcedAtFetch = -1;
      checkoutFetcher.fetch = async () => {
        announcedAtFetch = events.emittedEvents.length;
      };

      await service.refreshCheckout('moritz/aisf');

      expect(announcedAtFetch).toBe(0);
      expect(events.emittedEvents).toEqual([
        { name: 'project.checkout-refreshed', payload: { projectId: 'moritz/aisf' } },
      ]);
    });

    it('should emit nothing and reject when the fetch fails', async () => {
      const { service, checkoutFetcher, events } = createSubject();
      await service.add(checkoutPath);
      events.emittedEvents.length = 0;
      checkoutFetcher.failure = new Error('offline');

      await expect(service.refreshCheckout('moritz/aisf')).rejects.toThrow('offline');

      expect(events.emittedEvents).toEqual([]);
    });

    it('should emit nothing when the project is unknown', async () => {
      const { service, events } = createSubject();

      await service.refreshCheckout('x/y');

      expect(events.emittedEvents).toEqual([]);
    });
  });
});
