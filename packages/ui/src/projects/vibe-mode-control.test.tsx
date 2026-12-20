import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { VibeModeDescription } from './describe-project-settings.js';
import { VibeModeControl } from './vibe-mode-control.js';

const off: VibeModeDescription = {
  on: false,
  statusLabel: 'Off',
  action: { label: 'Turn on vibe mode', saving: false },
};

function render(description: VibeModeDescription): string {
  return renderToStaticMarkup(<VibeModeControl description={description} onToggle={() => {}} />);
}

describe('VibeModeControl', () => {
  it('should render an unchecked switch named Vibe mode reading Off when vibe mode is off', () => {
    const markup = render(off);

    expect(markup).toMatch(
      /<button[^>]*type="button"[^>]*role="switch"[^>]*aria-label="Vibe mode"/,
    );
    expect(markup).toContain('aria-checked="false"');
    expect(markup).toContain('>Off</span>');
    expect(markup).not.toContain('aria-disabled');
  });

  it('should render a checked switch reading On when vibe mode is on', () => {
    const markup = render({ ...off, on: true, statusLabel: 'On' });

    expect(markup).toContain('aria-checked="true"');
    expect(markup).toContain('>On</span>');
  });

  it('should hide the track from assistive tech and render parts in order', () => {
    const markup = render(off);

    expect(markup).toMatch(
      /<span class="switch-track" aria-hidden="true"><\/span><span>Vibe mode<\/span><span class="switch-state">Off<\/span>/,
    );
  });

  it('should show the saving label with a pulsing dot and stay focusable when saving', () => {
    const markup = render({ ...off, action: { label: 'Turning on…', saving: true } });

    expect(markup).toContain('aria-disabled="true"');
    expect(markup).not.toMatch(/\sdisabled=""/);
    expect(markup).toContain('aria-checked="false"');
    expect(markup).toMatch(/<span class="shape pulse acc" aria-hidden="true">●<\/span>/);
    expect(markup).toContain('Turning on…');
    expect(markup).not.toContain('>Off</span>');
  });

  it('should show no error box when there is no error', () => {
    expect(render(off)).not.toContain('role="alert"');
  });

  it('should show the error in an alert box below the switch with the saved state when it failed', () => {
    const markup = render({ ...off, error: "Can't reach aisf." });

    expect(markup).toMatch(/role="alert"[^>]*>.*■.*Can(?:'|&#x27;)t reach aisf\./);
    expect(markup).toContain('aria-checked="false"');
    expect(markup).toContain('>Off</span>');
    expect(markup.indexOf('role="switch"')).toBeLessThan(markup.indexOf('role="alert"'));
  });

  it('should call onToggle when pressed and idle', () => {
    const onToggle = vi.fn();
    const element = VibeModeControl({ description: off, onToggle });

    const button = findSwitch(element);
    button.props.onClick();

    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('should not call onToggle when pressed while saving', () => {
    const onToggle = vi.fn();
    const element = VibeModeControl({
      description: { ...off, action: { label: 'Turning on…', saving: true } },
      onToggle,
    });

    findSwitch(element).props.onClick();

    expect(onToggle).not.toHaveBeenCalled();
  });
});

type Node = { props: { role?: string; onClick: () => void; children?: unknown } };

function findSwitch(root: unknown): Node {
  const children = (root as Node).props.children;
  const list = Array.isArray(children) ? (children as unknown[]) : [children];
  return list.find((child) => (child as Node | undefined)?.props?.role === 'switch') as Node;
}
