import { describe, expect, it } from 'vitest';
import { describeRunAppForm } from './describe-run-app-form.js';

describe('describeRunAppForm', () => {
  it('should describe an idle form with no error when nothing was pressed', () => {
    expect(describeRunAppForm({ kind: 'idle' }, false, 'acme/shop')).toEqual({ busy: false });
  });

  it('should describe a busy form when the press is running', () => {
    expect(describeRunAppForm({ kind: 'pressing' }, false, 'acme/shop')).toEqual({ busy: true });
  });

  it('should carry the API message and the status line when the press failed with a status', () => {
    const description = describeRunAppForm(
      { kind: 'failed', message: 'Usage limit reached.', status: 409 },
      false,
      'acme/shop',
    );

    expect(description.error).toEqual({
      message: "Couldn't run the app. Usage limit reached.",
      status: '409',
    });
  });

  it('should carry no status line when the request failed', () => {
    const description = describeRunAppForm(
      { kind: 'failed', message: "Can't reach aisf." },
      false,
      'acme/shop',
    );

    expect(description.error).toEqual({ message: "Couldn't run the app. Can't reach aisf." });
  });

  it('should drop the trailing space when the API sent no message', () => {
    const description = describeRunAppForm(
      { kind: 'failed', message: '', status: 500 },
      false,
      'acme/shop',
    );

    expect(description.error).toEqual({ message: "Couldn't run the app.", status: '500' });
  });

  it('should point the session link at the app route when a session exists', () => {
    expect(describeRunAppForm({ kind: 'idle' }, true, 'acme/shop').sessionHref).toBe(
      '#/projects/acme/shop/app',
    );
  });

  it('should carry no session link when no session exists', () => {
    expect(describeRunAppForm({ kind: 'idle' }, false, 'acme/shop')).not.toHaveProperty(
      'sessionHref',
    );
  });
});
