import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative base so the build works on GitHub Pages under /<repo>/ and locally.
  base: './',
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    // tests/safari.test.ts reads the style sheets as text; without this Vitest hands out empty ones.
    css: { include: [/\?raw/] },
  },
});
