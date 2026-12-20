export type MergeablePullRequest = {
  readonly ticketNumber: number;
  readonly pullRequestNumber: number;
  readonly headCommit: string;
  readonly approved: boolean;
  readonly checks: 'passing' | 'failing' | 'pending' | 'none';
};
