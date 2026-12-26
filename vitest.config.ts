import { defineConfig } from 'vitest/config';

// The pack tests open tens of thousands of packs to check the odds: quick on the Mac, slow on
// GitHub's shared machines. Worktrees hold their own copies of the tests and are left out.
export default defineConfig({
  test: { testTimeout: 60_000, exclude: ['**/node_modules/**', '**/dist/**', '.worktrees/**'] },
});
