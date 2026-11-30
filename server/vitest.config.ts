import { defineConfig } from 'vitest/config';

/**
 * Testes de feature: sobem o app Express em memória (supertest) contra um
 * SQLite só de teste (prisma/test.db), recriado do zero a cada execução.
 */
export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    env: {
      // Relativo a prisma/schema.prisma. O .env do desenvolvimento não sobrescreve.
      DATABASE_URL: 'file:./test.db',
      NODE_ENV: 'test',
    },
    globalSetup: ['tests/global-setup.ts'],
    setupFiles: ['tests/setup.ts'],
    // Um banco só: os arquivos rodam um de cada vez.
    fileParallelism: false,
    testTimeout: 20_000,
  },
});
