import { describe, expect, it } from 'vitest';
import { describeFindingIssue } from './describe-finding-issue.js';
import type { Finding } from '../types/finding.js';

const ticketlessFinding: Finding = {
  id: 1,
  projectId: 'moritz/aisf',
  runId: 'run-1',
  kind: 'bug',
  location: 'src/a.ts:12',
  summary: 'Retry loop never stops',
  state: 'open',
  reportedAt: '2026-09-29T10:00:00.000Z',
};

function buildFinding(overrides: Partial<Finding> = {}): Finding {
  return { ...ticketlessFinding, ticketNumber: 141, ...overrides };
}

describe('describeFindingIssue', () => {
  it('should use the summary as the title when describing a finding', () => {
    const issue = describeFindingIssue(buildFinding({ summary: 'Retry loop never stops' }));

    expect(issue.title).toBe('Retry loop never stops');
  });

  it('should list the kind, the location and the source ticket in the body when describing a finding', () => {
    const issue = describeFindingIssue(
      buildFinding({ kind: 'gap', location: 'src/a.ts:12', ticketNumber: 141 }),
    );

    expect(issue.body).toBe('Kind: gap\nLocation: `src/a.ts:12`\n\nFound while implementing #141');
  });

  it('should set types to bug and keep the title and body when the finding is a bug', () => {
    const issue = describeFindingIssue(
      buildFinding({ kind: 'bug', location: 'src/a.ts:12', ticketNumber: 141 }),
    );

    expect(issue).toEqual({
      title: 'Retry loop never stops',
      body: 'Kind: bug\nLocation: `src/a.ts:12`\n\nFound while implementing #141',
      types: ['bug'],
    });
  });

  it('should have no types when the finding is a gap', () => {
    const issue = describeFindingIssue(buildFinding({ kind: 'gap' }));

    expect(issue).not.toHaveProperty('types');
  });

  it('should end the body with the run app line when the finding has no ticket', () => {
    const finding: Finding = { ...ticketlessFinding, kind: 'gap' };

    const issue = describeFindingIssue(finding);

    expect(issue.body).toBe('Kind: gap\nLocation: `src/a.ts:12`\n\nFound while running the app');
  });
});
