import type { Finding } from '../types/finding.js';
import type { FindingIssue } from '../types/finding-issue.js';

export function describeFindingIssue(finding: Finding): FindingIssue {
  const issue = {
    title: finding.summary,
    body: [
      `Kind: ${finding.kind}`,
      `Location: \`${finding.location}\``,
      '',
      describeProvenance(finding.ticketNumber),
    ].join('\n'),
  };

  return finding.kind === 'bug' ? { ...issue, types: ['bug'] } : issue;
}

function describeProvenance(ticketNumber: number | undefined): string {
  return ticketNumber === undefined
    ? 'Found while running the app'
    : `Found while implementing #${ticketNumber}`;
}
