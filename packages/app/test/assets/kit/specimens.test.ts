// @vitest-environment jsdom
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registry } from '../../../assets/kit/kit.js';
import { $$, mount, startPage } from './fakes/fake-aisf.js';

const source = readFileSync(
  resolve(import.meta.dirname, '../../../assets/kit/specimens.html'),
  'utf8',
);

describe('specimens page', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    startPage(undefined);
  });
  afterEach(() => vi.useRealTimers());

  it('should load kit.css and kit.js but not bridge.js when read', () => {
    expect(source).toContain('href="/aisf/kit.css"');
    expect(source).toContain('src="/aisf/kit.js"');
    expect(source).not.toContain('bridge.js');
    expect(source).toContain('data-theme');
  });

  it('should keep the chip rules in context.css and the playback shapes in figures.css when read', () => {
    const styles = resolve(import.meta.dirname, '../../../assets/kit');
    const context = readFileSync(resolve(styles, 'styles/context.css'), 'utf8');
    const kitCss = readFileSync(resolve(styles, 'kit.css'), 'utf8');

    for (const chip of ['lane', 'node', 'node-new', 'node-changed', 'node-untouched', 'arrow']) {
      expect(context).toContain(`.aisf-${chip}`);
    }
    for (const chip of ['stop', 'switch', 'readout']) {
      expect(context).toContain(`.aisf-${chip}`);
    }
    expect(kitCss).toContain("@import './styles/figures.css';");
    expect(kitCss).toContain('--figure-grid');
  });

  it('should show every element, figure class and state when mounted', async () => {
    await mount(
      source.slice(
        source.indexOf('<body>') + 6,
        source.indexOf('<script type="module">', source.indexOf('<body>')),
      ),
    );

    for (const tag of Object.keys(registry)) {
      expect($$(tag).length, tag).toBeGreaterThan(0);
    }
    for (const figureClass of [
      'aisf-lane',
      'aisf-node',
      'aisf-node-new',
      'aisf-node-changed',
      'aisf-node-untouched',
      'aisf-arrow',
      'aisf-stop',
      'aisf-switch',
      'aisf-readout',
    ]) {
      expect($$(`.${figureClass}`).length, figureClass).toBeGreaterThan(0);
    }
    // The playback map brings its own switches; these two count the static specimen.
    const staticSwitches = $$('.aisf-switch').filter(
      (entry) => entry.closest('aisf-playback') === null,
    );
    expect(
      staticSwitches.filter((entry) => entry.getAttribute('aria-pressed') === 'true'),
    ).toHaveLength(1);
    expect(
      staticSwitches.filter((entry) => entry.getAttribute('aria-pressed') === 'false'),
    ).toHaveLength(1);
    expect($$('aisf-playback .aisf-switch[aria-pressed="true"]')).toHaveLength(1);
    expect($$('aisf-card[gain][cost]').length).toBeGreaterThan(0);
    expect($$('aisf-card[effect] .aisf-card-effect').length).toBeGreaterThan(0);
    expect($$('aisf-question aisf-definitions .aisf-definitions-toggle').length).toBeGreaterThan(0);
    expect($$('aisf-precedent .aisf-precedent-toggle').length).toBeGreaterThan(0);
    expect($$('.aisf-text-answer').length).toBeGreaterThan(0);
    expect(source).not.toMatch(/aisf-other|aisf-discuss/);
    expect($$('aisf-question[problem]').length).toBeGreaterThan(0);
    expect($$('aisf-round[saving]').length).toBeGreaterThan(0);
    expect($$('[data-aisf-status="busy"] .aisf-notice-busy').length).toBeGreaterThan(0);
    expect($$('[data-aisf-status="closed"] .aisf-notice-closed').length).toBeGreaterThan(0);
    expect($$('.aisf-notice-unsaved').length).toBeGreaterThan(0);
    expect($$('aisf-round[frozen] aisf-question .aisf-frozen-summary').length).toBeGreaterThan(0);
    expect($$('aisf-round[frozen] aisf-confirm .aisf-frozen-summary').length).toBeGreaterThan(0);
    expect($$('aisf-question[name="full"] aisf-figure .aisf-figure-frame')).toHaveLength(2);
    expect(
      $$('aisf-question[name="bare"] aisf-definitions, aisf-question[name="bare"] aisf-figure'),
    ).toHaveLength(0);
    expect($$('aisf-round[frozen] aisf-question[name="own"] .aisf-summary-assumes')).toHaveLength(
      1,
    );
    expect($$('aisf-question').length).toBeGreaterThanOrEqual(10);
    expect($$('aisf-task').length).toBeGreaterThanOrEqual(12);
  });

  it('should name no deleted prefab piece anywhere in the kit, its tests or the skills when scanned', () => {
    const root = resolve(import.meta.dirname, '../../../../..');
    const deleted =
      /aisf-(sequence|actor|step|state|modmap|unit|compare|panel|diff|table|scope|label|edge|lifeline|arrowhead)\b/;
    const folders = [
      'packages/app/assets/kit',
      'packages/plugin/skills',
      'packages/plugin/commands',
    ].filter((folder) => existsSync(resolve(root, folder)));
    const hits = folders
      .flatMap((folder) =>
        readdirSync(resolve(root, folder), { recursive: true, withFileTypes: true })
          .filter((entry) => entry.isFile() && /\.(js|css|html|md)$/.test(entry.name))
          .map((entry) => resolve(entry.parentPath, entry.name)),
      )
      .filter((file) => deleted.test(readFileSync(file, 'utf8')));

    expect(hits).toEqual([]);
  });

  it('should hold exactly the thirteen command folders in commands and none in skills when listed', () => {
    const plugin = resolve(import.meta.dirname, '../../../../plugin');
    const commands = [
      'create-ticket',
      'create-bug-ticket',
      'plan-ticket',
      'spike',
      'onboard-project',
      'design',
      'ui-ticket',
      'ui-implement-ticket',
      'implement-ticket',
      'implement-bug-ticket',
      'run-app',
      'skill-ticket',
      'skill-implement-ticket',
    ];

    const inCommands = readdirSync(resolve(plugin, 'commands'));
    const inSkills = readdirSync(resolve(plugin, 'skills'));

    expect(inCommands.toSorted()).toEqual(commands.toSorted());
    expect(
      inCommands.every((name) => existsSync(resolve(plugin, 'commands', name, 'SKILL.md'))),
    ).toBe(true);
    expect(inSkills.filter((name) => commands.includes(name))).toEqual([]);
  });
});
