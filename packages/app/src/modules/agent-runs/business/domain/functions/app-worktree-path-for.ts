// `app` names the application session's own checkout of the whole repository, beside the
// ticket worktrees. It is not a folder inside the project: the agent finds out how to start the app.
export function appWorktreePathFor(worktreesDirectory: string, repositoryName: string): string {
  return `${worktreesDirectory}/${repositoryName}/app`;
}
