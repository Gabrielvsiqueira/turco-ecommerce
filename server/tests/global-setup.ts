import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Antes de todos os testes: apaga o banco de teste e aplica as migrations do zero. */
export default function setup(): void {
  const serverDir = fileURLToPath(new URL('..', import.meta.url));

  for (const suffix of ['', '-journal']) {
    rmSync(new URL(`../prisma/test.db${suffix}`, import.meta.url), { force: true });
  }

  execSync('npx prisma migrate deploy', {
    cwd: serverDir,
    env: { ...process.env, DATABASE_URL: 'file:./test.db' },
    stdio: 'pipe',
  });
}
