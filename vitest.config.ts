import { defineConfig } from 'vitest/config';

export default defineConfig({
  // No @vitejs/plugin-react here: vitest transforms JSX via esbuild, and adding the plugin pulls
  // in a second copy of vite's types (Plugin type clash). `esbuild.jsx: 'automatic'` is all the
  // component tests need.
  esbuild: { jsx: 'automatic' },
  test: {
    globals: true,
    // Default to Node for server/unit tests; component tests opt into jsdom via a
    // `// @vitest-environment jsdom` docblock at the top of the file.
    environment: 'node',
    setupFiles: ['./tests/setup.ts'],
    include: ['tests/**/*.test.{ts,tsx}'],
    exclude: ['tests/e2e/**', 'node_modules', 'dist'],
    coverage: {
      provider: 'v8',
      include: ['server/**/*.ts', 'shared/**/*.ts'],
      // Correctness-critical modules must stay well covered (spec §19.5).
      thresholds: {
        'server/frontmatter.ts': { lines: 95, functions: 95, statements: 95 },
        'server/progress.ts': { lines: 95, functions: 95, statements: 95 },
      },
    },
  },
});
