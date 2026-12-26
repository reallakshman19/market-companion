import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: { environment: 'node', globals: true, include: ['{web,desk/page,shared,db-jobs}/**/*.test.{js,jsx}'], exclude: ['**/node_modules/**', '**/dist/**'], testTimeout: 30_000 },
});
