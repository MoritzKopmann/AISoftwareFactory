import { describe, expect, it } from 'vitest';
import { appWorktreePathFor } from './app-worktree-path-for.js';

describe('appWorktreePathFor', () => {
  it('should return the app folder of the repository when given the worktrees directory', () => {
    expect(appWorktreePathFor('/w', 'shop')).toBe('/w/shop/app');
  });
});
