import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { RunAppFormDescription } from './describe-run-app-form.js';
import { RunAppFormView } from './run-app-form.js';

function render(text: string, description: RunAppFormDescription): string {
  return renderToStaticMarkup(
    <RunAppFormView
      text={text}
      description={description}
      onTextChange={() => undefined}
      onSubmit={() => undefined}
    />,
  );
}

describe('RunAppFormView', () => {
  it('should render a 3-row textarea with the placeholder, the hint and a plain Run app button when idle', () => {
    const markup = render('', { busy: false });

    expect(markup).toMatch(
      /<textarea[^>]*rows="3"[^>]*placeholder="Instruction, optional: device, commit, setting, mode"/,
    );
    expect(markup).toContain('maxLength="10000"');
    expect(markup).toContain('Empty runs latest main in normal mode.');
    expect(markup).toMatch(/<button class="btn" type="submit">Run app<\/button>/);
  });

  it('should keep the field read-only and show Starting… on an aria-disabled button when busy', () => {
    const markup = render('go', { busy: true });

    expect(markup).toMatch(/<textarea[^>]*readOnly=""/);
    expect(markup).toMatch(/<button[^>]*aria-disabled="true"[^>]*>.*Starting…<\/button>/);
  });

  it('should render no error box and no session link when nothing failed and no session exists', () => {
    const markup = render('', { busy: false });

    expect(markup).not.toContain('role="alert"');
    expect(markup).not.toContain('Open session');
  });

  it('should render the message and the status line in an alert when the press failed with a status', () => {
    const markup = render('', {
      busy: false,
      error: { message: "Couldn't run the app. Usage limit reached.", status: '409' },
    });

    expect(markup).toContain('role="alert"');
    expect(markup).toContain('Couldn&#x27;t run the app. Usage limit reached.');
    expect(markup).toMatch(/<p class="sm mono">409<\/p>/);
  });

  it('should render no status line when the error has none', () => {
    const markup = render('', {
      busy: false,
      error: { message: "Couldn't run the app. Can't reach aisf." },
    });

    expect(markup).not.toContain('sm mono');
  });

  it('should render the Open session link to the named tab when a session exists', () => {
    const markup = render('', { busy: false, sessionHref: '#/projects/acme/shop/app' });

    expect(markup).toMatch(
      /<a[^>]*href="#\/projects\/acme\/shop\/app"[^>]*target="aisf-app-session"[^>]*>Open session/,
    );
  });
});
